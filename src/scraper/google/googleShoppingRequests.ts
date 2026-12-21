/**
 * What each GetShoppingResults request looked like and how Google answered it, to compare
 * "View more flights" requests Google rejects with ones it answers. Security tokens are never
 * stored: only whether they were sent and how long they were.
 */

/** One GetShoppingResults request made during a page load, timed from the start of the attempt. */
export interface GoogleShoppingRequestTrace {
  sentMs: number;
  /** Null when no answer arrived before the attempt ended. */
  doneMs: number | null;
  /** `unfiltered`: answered without the Basic Economy exclusion, so its flights were not used. */
  result: 'pending' | 'ok' | 'error' | 'unfiltered' | 'empty' | 'failed';
  /** Sent before the "View more flights" step started, so it was Google's own request. */
  beforeClick: boolean;
  /** Absent on traces stored before the request details were added. */
  details?: GoogleShoppingRequestDetails;
}

export interface GoogleShoppingRequestDetails {
  /** Length of the `x-goog-batchexecute-bgr` header (Google's in-page browser check), or null when it was not sent. */
  bgrLength: number | null;
  /** Names of the request's `x-` headers, sorted. */
  xHeaders: string[];
  /** Names of the URL's query parameters, sorted. */
  params: string[];
  /** Size of the request body in bytes. */
  bodyBytes: number;
}

/** Requests after this many are not recorded, to keep the trace small. */
export const MAX_TRACED_SHOPPING_REQUESTS = 12;

export function describeShoppingRequest(
  url: string,
  headers: Record<string, string>,
  postData: string | null
): GoogleShoppingRequestDetails {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const bgr = lower['x-goog-batchexecute-bgr'];
  let params: string[] = [];
  try {
    params = Array.from(new Set(new URL(url).searchParams.keys())).sort();
  } catch {
    // Keep an empty list for a URL that cannot be read
  }
  return {
    bgrLength: typeof bgr === 'string' ? bgr.length : null,
    xHeaders: Object.keys(lower).filter((k) => k.startsWith('x-')).sort(),
    params,
    bodyBytes: postData ? Buffer.byteLength(postData, 'utf8') : 0,
  };
}
