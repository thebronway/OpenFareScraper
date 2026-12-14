import type { Page } from 'playwright';

function isFlightPollPayload(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return false;
  }
  const rec = obj as Record<string, unknown>;
  const hasResults =
    Array.isArray(rec.results)
      ? rec.results.length > 0
      : Boolean(
          rec.results &&
            typeof rec.results === 'object' &&
            Object.keys(rec.results as Record<string, unknown>).length > 0
        );
  const hasLegs =
    Array.isArray(rec.legs)
      ? rec.legs.length > 0
      : Boolean(
          rec.legs &&
            typeof rec.legs === 'object' &&
            Object.keys(rec.legs as Record<string, unknown>).length > 0
        );
  return hasResults || hasLegs;
}

/**
 * Extracts KAYAK's SSR-hydrated flight search payload from #jsonData_R9DataStorage JSON
 * (`serverData.searchState.response.apiResponse`), used when KAYAK serves a cached searchId
 * directly in HTML without firing /i/api/search/dynamic/flights/poll XHRs.
 */
export function extractKayakSsrApiResponseFromJson(
  rawJson: string
): Record<string, unknown> | null {
  if (!rawJson || !rawJson.trim()) return null;

  try {
    const root = JSON.parse(rawJson) as Record<string, unknown>;
    const serverData = root?.serverData as Record<string, unknown> | undefined;
    const searchState = serverData?.searchState as
      | Record<string, unknown>
      | undefined;
    const response = searchState?.response as
      | Record<string, unknown>
      | undefined;
    const apiResponse = response?.apiResponse;

    return isFlightPollPayload(apiResponse) ? apiResponse : null;
  } catch {
    return null;
  }
}

export async function extractKayakSsrPollPayload(
  page: Page
): Promise<Record<string, unknown> | null> {
  try {
    const apiResponse = await page.evaluate(() => {
      const el = document.getElementById('jsonData_R9DataStorage');
      if (!el || !el.textContent) return null;
      try {
        const root = JSON.parse(el.textContent);
        return root?.serverData?.searchState?.response?.apiResponse ?? null;
      } catch {
        return null;
      }
    });

    return isFlightPollPayload(apiResponse) ? apiResponse : null;
  } catch {
    return null;
  }
}