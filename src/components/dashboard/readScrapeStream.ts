import type { ScrapeStreamEvent } from '@/services/scrapeStream/scrapeStreamEvents';

/**
 * Reads a streamed scrape reply (newline-delimited JSON) and calls onEvent for each line.
 * Lines that are not valid JSON events are skipped.
 */
export async function readScrapeStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ScrapeStreamEvent) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const emitLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const parsed = JSON.parse(trimmed) as ScrapeStreamEvent;
      if (parsed && typeof parsed.type === 'string') onEvent(parsed);
    } catch {
      // Ignore a malformed line rather than failing the whole search view
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      emitLine(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
    }
  }
  emitLine(buffer + decoder.decode());
}
