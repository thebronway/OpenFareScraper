import type { Page } from 'playwright';
import type { GoogleBaggageCapabilities, ScrapeDegradedFilter, ScrapeRequest } from '@/types';
import { isGoogleStandardEconomyActiveInDom } from './googleFareTierGuard';

export interface GoogleCapabilityEvaluationInput {
  basicExclusionRequested: boolean;
  basicExclusionActive: boolean;
  bagsChipPresent: boolean;
  carryOnControlAvailable: boolean;
  checkedBagControlAvailable: boolean;
  carryOnRequested: number;
  checkedBagsRequested: number;
  carryOnApplied: boolean;
  checkedBagApplied: boolean;
  triggeredUiBagUpdate: boolean;
}

export function evaluateGoogleCapabilities(
  input: GoogleCapabilityEvaluationInput
): GoogleBaggageCapabilities {
  const failbackReasons: string[] = [];
  const degradedFilters: ScrapeDegradedFilter[] = [];

  if (input.basicExclusionRequested && !input.basicExclusionActive) {
    failbackReasons.push(
      'Google Exclude-Basic-Economy unavailable/inactive on route'
    );
    degradedFilters.push('exclude_basic_economy');
  }
  if (input.carryOnRequested > 0 && !input.carryOnApplied) {
    failbackReasons.push(
      `Requested carryOnBags=${input.carryOnRequested} unavailable on Google route`
    );
    degradedFilters.push('carry_on_bags');
  }
  if (input.checkedBagsRequested > 0 && !input.checkedBagApplied) {
    failbackReasons.push(
      `Requested checkedBags=${input.checkedBagsRequested} unavailable on Google route`
    );
    degradedFilters.push('checked_bags');
  }

  return {
    basicExclusionRequested: input.basicExclusionRequested,
    basicExclusionActive: input.basicExclusionActive,
    bagsChipPresent: input.bagsChipPresent,
    carryOnControlAvailable: input.carryOnControlAvailable,
    checkedBagControlAvailable: input.checkedBagControlAvailable,
    carryOnApplied: input.carryOnApplied,
    checkedBagApplied: input.checkedBagApplied,
    triggeredUiBagUpdate: input.triggeredUiBagUpdate,
    requiresFailback: failbackReasons.length > 0,
    failbackReasons,
    degradedFilters,
  };
}

/**
 * Inspects Google Flights' hydrated UI for "Exclude Basic" and the "Bags" popover,
 * clicking carry-on / checked bag steppers when requested so Google dispatches a
 * refreshed GetShoppingResults XHR with baggage fees included.
 */
export async function inspectAndEnsureGoogleBaggageAndCapabilities(
  page: Page,
  req: ScrapeRequest,
  options?: { enforceBasicExclusion?: boolean }
): Promise<GoogleBaggageCapabilities> {
  const basicExclusionRequested =
    options?.enforceBasicExclusion ??
    (req.cabinClass === 'economy' && req.fareTier === 'Standard');
  const carryOnRequested = Math.max(0, Math.min(1, req.carryOnBags ?? 0));
  const checkedBagsRequested = Math.max(0, Math.min(2, req.checkedBags ?? 0));

  const basicExclusionActive = basicExclusionRequested
    ? await isGoogleStandardEconomyActiveInDom(page)
    : false;

  let bagsChipPresent = false;
  let carryOnControlAvailable = false;
  let checkedBagControlAvailable = false;
  let carryOnApplied = carryOnRequested === 0;
  let checkedBagApplied = checkedBagsRequested === 0;
  let triggeredUiBagUpdate = false;

  try {
    const bagsButton = page
      .locator(
        'button[aria-label*="Bag" i], [role="button"][aria-label*="Bag" i], button:has-text("Bags")'
      )
      .first();

    bagsChipPresent = await bagsButton.isVisible().catch(() => false);

    if (bagsChipPresent && (carryOnRequested > 0 || checkedBagsRequested > 0)) {
      await bagsButton.click({ timeout: 2500 }).catch(() => null);
      await page.waitForTimeout(350);

      const dialogSnapshot = await page
        .evaluate(() => {
          const dialogText = Array.from(
            document.querySelectorAll(
              '[role="dialog"], [role="menu"], div[jscontroller]'
            )
          )
            .map((d) => (d instanceof HTMLElement ? d.innerText : ''))
            .join('\n');
          return {
            hasCarryOn: /carry-on\s+bag/i.test(dialogText),
            hasChecked: /checked\s+bag/i.test(dialogText),
          };
        })
        .catch(() => ({ hasCarryOn: false, hasChecked: false }));

      carryOnControlAvailable = dialogSnapshot.hasCarryOn;
      checkedBagControlAvailable = dialogSnapshot.hasChecked;

      const adjustStepper = async (
        labelPattern: string,
        desiredCount: number
      ): Promise<boolean> => {
        if (desiredCount <= 0) return true;
        const incSelector = `button[aria-label*="Add ${labelPattern}" i], button[aria-label*="Increase ${labelPattern}" i]`;
        const incBtn = page.locator(incSelector).first();
        if (!(await incBtn.isVisible().catch(() => false))) {
          return false;
        }

        // Check current stepper value to avoid double-incrementing when tfs already applied it
        const currentVal = await page
          .evaluate((pat: string) => {
            const rx = new RegExp(pat, 'i');
            const labels = Array.from(document.querySelectorAll('[aria-label]'));
            for (const el of labels) {
              const aria = el.getAttribute('aria-label') || '';
              if (rx.test(aria)) {
                const numMatch = aria.match(/(\d+)/);
                if (numMatch) return Number(numMatch[1]);
              }
            }
            return 0;
          }, labelPattern)
          .catch(() => 0);

        const clicksNeeded = Math.max(0, desiredCount - currentVal);
        for (let c = 0; c < clicksNeeded; c++) {
          await incBtn.click({ timeout: 2000 }).catch(() => null);
          triggeredUiBagUpdate = true;
          await page.waitForTimeout(200);
        }
        return true;
      };

      if (carryOnRequested > 0) {
        carryOnApplied =
          carryOnControlAvailable &&
          (await adjustStepper('carry-on', carryOnRequested));
      }
      if (checkedBagsRequested > 0) {
        checkedBagApplied =
          checkedBagControlAvailable &&
          (await adjustStepper('checked', checkedBagsRequested));
      }

      await page.keyboard.press('Escape').catch(() => null);
    } else if (bagsChipPresent) {
      carryOnControlAvailable = true;
    }
  } catch {
    // Best-effort UI bag inspection; unapplied bags deterministically trigger failback flags
  }

  return evaluateGoogleCapabilities({
    basicExclusionRequested,
    basicExclusionActive,
    bagsChipPresent,
    carryOnControlAvailable,
    checkedBagControlAvailable,
    carryOnRequested,
    checkedBagsRequested,
    carryOnApplied,
    checkedBagApplied,
    triggeredUiBagUpdate,
  });
}