const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const textEncoder = new TextEncoder();

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triplet >> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triplet >> 12) & 0x3f];
    if (hasB1) out += BASE64URL_ALPHABET[(triplet >> 6) & 0x3f];
    if (hasB2) out += BASE64URL_ALPHABET[triplet & 0x3f];
  }
  return out;
}

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v & 0x7f);
  return new Uint8Array(bytes);
}

function fieldVarint(fieldNumber, value) {
  return concatBytes([encodeVarint((fieldNumber << 3) | 0), encodeVarint(value)]);
}

function fieldBytes(fieldNumber, payload) {
  return concatBytes([
    encodeVarint((fieldNumber << 3) | 2),
    encodeVarint(payload.length),
    payload,
  ]);
}

function fieldString(fieldNumber, text) {
  return fieldBytes(fieldNumber, textEncoder.encode(text));
}

function encodeCabinEnum(cabin) {
  switch (cabin) {
    case 'premium_economy':
      return 2;
    case 'business':
      return 3;
    case 'first':
      return 4;
    case 'economy':
    default:
      return 1;
  }
}

export function buildResearchGoogleUrl(opts) {
  const excludeBasic = opts.cabinClass === 'economy' && opts.fareTier === 'Standard';
  const isRoundTrip = Boolean(opts.returnDate);
  // 1 = Round-trip, 2 = One-way, 3 = Multi-city
  const tripTypeEnum = isRoundTrip ? (opts.googleTripType === 'multi-city' ? 3 : 1) : 2;

  const outboundSliceParts = [fieldString(2, opts.departureDate)];
  if (Array.isArray(opts.outboundLegs) && opts.outboundLegs.length > 0) {
    for (const leg of opts.outboundLegs) {
      outboundSliceParts.push(
        fieldBytes(
          4,
          concatBytes([
            fieldString(1, leg.origin),
            fieldString(2, leg.date || opts.departureDate),
            fieldString(3, leg.destination),
            fieldString(5, leg.airline),
            fieldString(6, leg.flightNumber),
          ])
        )
      );
    }
  }
  for (const code of opts.origin) {
    outboundSliceParts.push(
      fieldBytes(13, concatBytes([fieldVarint(1, 1), fieldString(2, code)]))
    );
  }
  for (const code of opts.destination) {
    outboundSliceParts.push(
      fieldBytes(14, concatBytes([fieldVarint(1, 1), fieldString(2, code)]))
    );
  }

  const rootParts = [
    fieldVarint(1, 28),
    fieldVarint(2, 2), // Search request type (always 2; trip type is field 19)
    fieldBytes(3, concatBytes(outboundSliceParts)),
  ];

  if (isRoundTrip) {
    const returnSliceParts = [fieldString(2, opts.returnDate)];
    for (const code of opts.returnOrigin) {
      returnSliceParts.push(
        fieldBytes(13, concatBytes([fieldVarint(1, 1), fieldString(2, code)]))
      );
    }
    for (const code of opts.returnDestination) {
      returnSliceParts.push(
        fieldBytes(14, concatBytes([fieldVarint(1, 1), fieldString(2, code)]))
      );
    }
    rootParts.push(fieldBytes(3, concatBytes(returnSliceParts)));
  }

  // Google Flights tfs field 8 is a repeated Passenger enum (1 = Adult)
  const adultCount = Math.max(1, Math.min(9, opts.adults || 1));
  for (let i = 0; i < adultCount; i++) {
    rootParts.push(fieldVarint(8, 1));
  }

  rootParts.push(fieldVarint(9, encodeCabinEnum(opts.cabinClass)));

  // Google Flights tfs field 13 encodes baggage preferences when supported on the route
  // (field 1 = checked bags, field 2 = carry-on bags — verified below against live UI state)
  if (opts.checkedBags > 0 || opts.carryOnBags > 0) {
    const bagParts = [];
    if (opts.checkedBags > 0) {
      bagParts.push(fieldVarint(1, opts.checkedBags));
    }
    if (opts.carryOnBags > 0) {
      bagParts.push(fieldVarint(2, opts.carryOnBags));
    }
    rootParts.push(fieldBytes(13, concatBytes(bagParts)));
  }

  if (excludeBasic) {
    rootParts.push(fieldVarint(25, 1));
  }
  rootParts.push(fieldVarint(19, tripTypeEnum));

  const url = new URL('https://www.google.com/travel/flights/search');
  url.searchParams.set('tfs', toBase64Url(concatBytes(rootParts)));
  if (excludeBasic) {
    url.searchParams.set('tfu', 'EgYIABAAGAA');
  }
  url.searchParams.set('hl', 'en');
  url.searchParams.set('curr', opts.currency || 'USD');
  return url.toString();
}

export async function inspectAndEnsureGoogleCapabilities(page, opts) {
  const requireBasicExclusion =
    opts.cabinClass === 'economy' && opts.fareTier === 'Standard';

  // 1. Check whether "Exclude Basic" is active in the hydrated Google Flights UI
  const basicExclusionActive = await page
    .evaluate(() => {
      const els = Array.from(
        document.querySelectorAll(
          'button, [role="combobox"], [role="button"], [aria-selected="true"], [aria-checked="true"]'
        )
      );
      return els.some((el) => {
        if (el.getAttribute('aria-selected') === 'false') return false;
        const txt = `${el.textContent || ''} ${el.getAttribute('aria-label') || ''}`;
        return /exclude\s+basic/i.test(txt);
      });
    })
    .catch(() => false);

  // 2. Inspect Google Flights "Bags" filter chip & open it if carry-on or checked bags were requested
  let bagsChipPresent = false;
  let carryOnControlAvailable = false;
  let checkedBagControlAvailable = false;
  let carryOnApplied = opts.carryOnBags === 0;
  let checkedBagApplied = opts.checkedBags === 0;
  let triggeredUiBagUpdate = false;

  const bagsButton = page
    .locator('button[aria-label*="Bag" i], [role="button"][aria-label*="Bag" i], button:has-text("Bags")')
    .first();

  bagsChipPresent = await bagsButton.isVisible().catch(() => false);

  if (bagsChipPresent && (opts.carryOnBags > 0 || opts.checkedBags > 0)) {
    await bagsButton.click({ timeout: 2500 }).catch(() => null);
    await page.waitForTimeout(350);

    const dialogSnapshot = await page
      .evaluate(() => {
        const dialogText = Array.from(
          document.querySelectorAll('[role="dialog"], [role="menu"], div[jscontroller]')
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

    const adjustStepper = async (labelPattern, desiredCount) => {
      if (desiredCount <= 0) return true;
      const incSelector = `button[aria-label*="Add ${labelPattern}" i], button[aria-label*="Increase ${labelPattern}" i]`;
      const incBtn = page.locator(incSelector).first();
      if (!(await incBtn.isVisible().catch(() => false))) {
        return false;
      }

      // Check current value near stepper to avoid double-incrementing if tfs already set it
      const currentVal = await page
        .evaluate((pat) => {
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

    if (opts.carryOnBags > 0) {
      carryOnApplied =
        carryOnControlAvailable && (await adjustStepper('carry-on', opts.carryOnBags));
    }
    if (opts.checkedBags > 0) {
      checkedBagApplied =
        checkedBagControlAvailable && (await adjustStepper('checked', opts.checkedBags));
    }

    await page.keyboard.press('Escape').catch(() => null);
  } else if (bagsChipPresent) {
    carryOnControlAvailable = true;
  }

  // Detect whether Google displays "total for all travelers" or "per person" wording in DOM
  const pricingDisplayHint = await page
    .evaluate(() => {
      const mainText = (document.querySelector('div[role="main"]')?.innerText || '').slice(0, 4000);
      if (/total\s+price|for\s+\d+\s+travelers|all\s+passengers/i.test(mainText)) {
        return 'group_total_hint_in_dom';
      }
      if (/per\s+person|\/person|each/i.test(mainText)) {
        return 'per_person_hint_in_dom';
      }
      return 'unspecified_in_dom';
    })
    .catch(() => 'unknown');

  const failbackReasons = [];
  if (requireBasicExclusion && !basicExclusionActive) {
    failbackReasons.push('Google Exclude-Basic-Economy unavailable/inactive on route');
  }
  if (opts.carryOnBags > 0 && !carryOnApplied) {
    failbackReasons.push(`Requested carryOnBags=${opts.carryOnBags} unavailable on Google route`);
  }
  if (opts.checkedBags > 0 && !checkedBagApplied) {
    failbackReasons.push(`Requested checkedBags=${opts.checkedBags} unavailable on Google route`);
  }

  return {
    basicExclusionRequested: requireBasicExclusion,
    basicExclusionActive,
    bagsChipPresent,
    carryOnControlAvailable,
    checkedBagControlAvailable,
    carryOnApplied,
    checkedBagApplied,
    triggeredUiBagUpdate,
    pricingDisplayHint,
    requiresFailback: failbackReasons.length > 0,
    failbackReasons,
  };
}