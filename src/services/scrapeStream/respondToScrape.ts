import { NextResponse } from 'next/server';
import type { ScrapeRunControl } from '@/scraper/cancellation/scrapeAbort';
import { abortScrape, finishScrape, markScrapeRunning, registerScrape, type ScrapeOwner } from '@/scraper/cancellation/scrapeRegistry';
import type { ScrapeProgressEvent } from '@/scraper/progress/scrapeProgress';
import { executeOrchestratedScrape } from '@/scraper/scrapeOrchestrator';
import type { ScrapeExecutionResult, ScrapeRequest } from '@/types';
import { SCRAPE_STREAM_CONTENT_TYPE, SCRAPE_STREAM_HEARTBEAT_MS, type ScrapeStreamEvent } from './scrapeStreamEvents';

export interface RespondToScrapeOptions {
  scrapeRequest: ScrapeRequest;
  owner: ScrapeOwner;
  stream: boolean;
  /** The incoming request's signal: it aborts when the client disconnects. */
  clientSignal?: AbortSignal;
  heartbeatMs?: number;
  execute?: (
    req: ScrapeRequest,
    apiKeyId: number | null,
    control: ScrapeRunControl
  ) => Promise<ScrapeExecutionResult>;
}

const defaultExecute = (
  req: ScrapeRequest,
  apiKeyId: number | null,
  control: ScrapeRunControl
) => executeOrchestratedScrape(req, apiKeyId, undefined, control);

function jsonResult({ httpStatus, response }: ScrapeExecutionResult): NextResponse {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (httpStatus === 429 && response.meta.retryAfter) {
    headers['Retry-After'] = response.meta.retryAfter;
  }
  return NextResponse.json(response, { status: httpStatus, headers });
}

/**
 * Runs one search and answers with a single JSON reply, or with a stream of
 * newline-delimited JSON updates when stream is true. Searches refused before they reach
 * the queue (429, 503) always get the plain JSON reply with its real status code.
 * The search is cancelled if the client disconnects first.
 */
export async function respondToScrape(options: RespondToScrapeOptions): Promise<Response> {
  const { scrapeRequest, owner, stream, clientSignal } = options;
  const execute = options.execute ?? defaultExecute;
  const heartbeatMs = options.heartbeatMs ?? SCRAPE_STREAM_HEARTBEAT_MS;

  const { scrapeId, signal } = registerScrape(owner);
  const onClientGone = () => abortScrape(scrapeId);
  if (clientSignal?.aborted) onClientGone();
  clientSignal?.addEventListener('abort', onClientGone, { once: true });

  // Updates sent before the stream opens are held, then written in order
  const pending: ScrapeProgressEvent[] = [];
  let deliver: ((event: ScrapeProgressEvent) => void) | null = null;
  let signalFirstEvent!: () => void;
  const firstEvent = new Promise<'event'>((resolve) => {
    signalFirstEvent = () => resolve('event');
  });

  const resultPromise = execute(scrapeRequest, owner, {
    signal,
    onStart: () => markScrapeRunning(scrapeId),
    onProgress: stream
      ? (event) => {
          if (deliver) {
            deliver(event);
          } else {
            pending.push(event);
            signalFirstEvent();
          }
        }
      : undefined,
  }).finally(() => {
    finishScrape(scrapeId);
    clientSignal?.removeEventListener('abort', onClientGone);
  });

  if (!stream) {
    return jsonResult(await resultPromise);
  }

  const settled = () => 'result' as const;
  const first = await Promise.race([resultPromise.then(settled, settled), firstEvent]);
  if (first === 'result' && pending.length === 0) {
    // Refused before queueing: nothing to stream, keep the real status code
    return jsonResult(await resultPromise);
  }

  const encoder = new TextEncoder();
  let closed = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (event: Record<string, unknown>) => {
        if (closed) return;
        try {
          const line = { ...event, at: new Date().toISOString() } as ScrapeStreamEvent;
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          closed = true;
        }
      };
      const close = () => {
        if (heartbeat) clearInterval(heartbeat);
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed by the client
        }
      };

      write({ type: 'accepted', scrapeId });
      for (const event of pending.splice(0)) write(event);
      deliver = (event) => write(event);
      heartbeat = setInterval(() => write({ type: 'heartbeat' }), heartbeatMs);

      resultPromise
        .then(({ httpStatus, response }) => write({ type: 'result', httpStatus, response }))
        .catch((err: unknown) =>
          write({
            type: 'error',
            message: err instanceof Error ? err.message : 'Search failed unexpectedly.',
          })
        )
        .finally(close);
    },
    cancel() {
      // The client disconnected or stopped reading
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      abortScrape(scrapeId);
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': `${SCRAPE_STREAM_CONTENT_TYPE}; charset=utf-8`,
      // no-transform stops compression from holding updates back
      'Cache-Control': 'no-store, no-transform',
      // Tells nginx not to buffer this reply
      'X-Accel-Buffering': 'no',
      'X-Scrape-Id': scrapeId,
    },
  });
}
