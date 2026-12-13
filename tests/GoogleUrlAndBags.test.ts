import { describe, expect, it } from 'vitest';
import { evaluateGoogleCapabilities } from '@/scraper/googleBaggageGuard';
import { buildGoogleFlightsUrl } from '@/scraper/urlBuilder';

function decodeTopLevelProtoFields(tfsToken: string): Map<number, Array<{ wireType: number; value?: number; bytes?: Buffer }>> {
  const buf = Buffer.from(tfsToken, 'base64url');
  const fields = new Map<number, Array<{ wireType: number; value?: number; bytes?: Buffer }>>();
  let pos = 0;

  const readVarint = (): number => {
    let val = 0;
    let mult = 1;
    while (pos < buf.length) {
      const b = buf[pos++];
      val += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) return val;
      mult *= 128;
    }
    throw new Error('Unexpected EOF in varint');
  };

  while (pos < buf.length) {
    const key = readVarint();
    const fieldNumber = key >> 3;
    const wireType = key & 0x07;
    const list = fields.get(fieldNumber) ?? [];

    if (wireType === 0) {
      list.push({ wireType, value: readVarint() });
    } else if (wireType === 2) {
      const len = readVarint();
      list.push({ wireType, bytes: buf.subarray(pos, pos + len) });
      pos += len;
    } else {
      throw new Error(`Unsupported wireType ${wireType}`);
    }
    fields.set(fieldNumber, list);
  }

  return fields;
}

describe('v0.6.3 Google Flights URL Builder (Multi-Passenger & Bags)', () => {
  it('encodes 1-9 adult passengers via repeated field 8 = 1', () => {
    const url = new URL(
      buildGoogleFlightsUrl({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
        passengers: 4,
      })
    );

    const fields = decodeTopLevelProtoFields(url.searchParams.get('tfs')!);
    const passengerEntries = fields.get(8) ?? [];
    expect(passengerEntries).toHaveLength(4);
    expect(passengerEntries.every((e) => e.value === 1)).toBe(true);
    expect(fields.get(13)).toBeUndefined();
  });

  it('encodes carry-on (field 2) and checked bags (field 1) inside field 13 and supports departureDateOverride', () => {
    const url = new URL(
      buildGoogleFlightsUrl(
        {
          origin: 'DCA',
          destination: 'LAX',
          departureDate: '2027-04-10',
          cabinClass: 'economy',
          fareTier: 'Standard',
          currency: 'USD',
          passengers: 2,
          carryOnBags: 1,
          checkedBags: 2,
        },
        { departureDateOverride: '2027-04-12' }
      )
    );

    const fields = decodeTopLevelProtoFields(url.searchParams.get('tfs')!);
    expect(fields.get(8)).toHaveLength(2);

    const bagBytes = fields.get(13)?.[0]?.bytes;
    expect(bagBytes).toBeDefined();
    const bagFields = decodeTopLevelProtoFields(bagBytes!.toString('base64url'));
    expect(bagFields.get(1)?.[0]?.value).toBe(2);
    expect(bagFields.get(2)?.[0]?.value).toBe(1);

    const sliceBytes = fields.get(3)?.[0]?.bytes;
    expect(sliceBytes?.toString('utf8')).toContain('2027-04-12');
  });
});

describe('v0.6.3 Google Baggage & Capability Guard Evaluation', () => {
  it('passes without failback when all requested capabilities are active', () => {
    const result = evaluateGoogleCapabilities({
      basicExclusionRequested: true,
      basicExclusionActive: true,
      bagsChipPresent: true,
      carryOnControlAvailable: true,
      checkedBagControlAvailable: true,
      carryOnRequested: 1,
      checkedBagsRequested: 1,
      carryOnApplied: true,
      checkedBagApplied: true,
      triggeredUiBagUpdate: true,
    });

    expect(result.requiresFailback).toBe(false);
    expect(result.failbackReasons).toEqual([]);
  });

  it('emits deterministic failback reasons when exclude-basic or bags cannot be applied', () => {
    const result = evaluateGoogleCapabilities({
      basicExclusionRequested: true,
      basicExclusionActive: false,
      bagsChipPresent: true,
      carryOnControlAvailable: false,
      checkedBagControlAvailable: false,
      carryOnRequested: 1,
      checkedBagsRequested: 2,
      carryOnApplied: false,
      checkedBagApplied: false,
      triggeredUiBagUpdate: false,
    });

    expect(result.requiresFailback).toBe(true);
    expect(result.failbackReasons).toHaveLength(3);
    expect(result.failbackReasons[0]).toContain('Exclude-Basic-Economy');
    expect(result.failbackReasons[1]).toContain('carryOnBags=1');
    expect(result.failbackReasons[2]).toContain('checkedBags=2');
  });
});