import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { applyLiveScrapeEvent, INITIAL_LIVE_PROGRESS, liveProgressContext, type LiveScrapeProgress } from '@/components/dashboard/liveScrapeProgress';
import { readScrapeStream } from '@/components/dashboard/readScrapeStream';
import TestScrapeResults from '@/components/dashboard/TestScrapeResults';
import type { ScrapeStreamEvent } from '@/services/scrapeStream/scrapeStreamEvents';
import type { RouteItinerary, ScrapeResponse } from '@/types';

const at = '2026-12-20T21:00:00.000Z';

function itinerary(price: number): RouteItinerary {
  return {
    airline: 'UA',
    airlineName: 'United Airlines',
    flightNumber: `${price}`,
    origin: 'DCA',
    destination: 'LAX',
    price,
    totalPrice: price,
    departureTime: '2027-02-10 08:00',
    arrivalTime: '2027-02-10 11:00',
    duration: '6h',
    durationMinutes: 360,
    stops: 0,
    isNonstop: true,
    layoverAirports: [],
    maxLayoverMinutes: null,
    provider: 'google',
  };
}

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function fold(events: ScrapeStreamEvent[]): LiveScrapeProgress {
  return events.reduce(applyLiveScrapeEvent, INITIAL_LIVE_PROGRESS);
}

describe('v0.7.12 Stream reader', () => {
  it('reassembles lines split across chunks and skips malformed lines', async () => {
    const events: ScrapeStreamEvent[] = [];
    await readScrapeStream(
      streamOf([
        `{"type":"accepted","scrapeId":"abc","at":"${at}"}\n{"type":"que`,
        `ued","position":2,"at":"${at}"}\nnot json\n`,
        `{"type":"heartbeat","at":"${at}"}`,
      ]),
      (event) => events.push(event)
    );
    expect(events.map((e) => e.type)).toEqual(['accepted', 'queued', 'heartbeat']);
  });
});

describe('v0.7.12 Live Test Scrape progress text', () => {
  it('describes queue, days, waits and results, and collects partial itineraries cheapest first', () => {
    expect(fold([{ type: 'queued', position: 3, at }]).detail).toBe(
      'Waiting in the queue · 2 ahead'
    );

    const progress = fold([
      { type: 'engine_started', engine: 'google', totalSteps: 3, at },
      { type: 'step', engine: 'google', step: 1, totalSteps: 3, dates: ['2027-02-09'], at },
      {
        type: 'step_result',
        engine: 'google',
        step: 1,
        totalSteps: 3,
        dates: ['2027-02-09'],
        itineraries: [itinerary(300), itinerary(159)],
        at,
      },
      { type: 'waiting', engine: 'google', reason: 'between_dates', waitMs: 4400, at },
    ]);
    expect(progress.detail).toBe('Waiting 4s before the next day');
    expect(liveProgressContext(progress)).toBe('Tue,\u00a0Feb\u00a09,\u00a02027 · 2 itineraries so far');
    expect(progress.step).toBe(1);
    expect(progress.totalSteps).toBe(3);
    expect(progress.partialItineraries.map((i) => i.price)).toEqual([159, 300]);

    const day2 = applyLiveScrapeEvent(progress, {
      type: 'step',
      engine: 'google',
      step: 2,
      totalSteps: 3,
      dates: ['2027-02-10'],
      at,
    });
    expect(day2.detail).toBe('Searching Google Flights · Day 2 of 3');
    expect(liveProgressContext(day2)).toBe('Wed,\u00a0Feb\u00a010,\u00a02027 · 2 itineraries so far');
  });

  it('labels KAYAK steps as page loads covering a date range', () => {
    const progress = fold([
      { type: 'engine_switch', from: 'google', to: 'kayak', reasons: ['Google 429 cooldown'], at },
      { type: 'engine_started', engine: 'kayak', totalSteps: 1, at },
      {
        type: 'step',
        engine: 'kayak',
        step: 1,
        totalSteps: 1,
        dates: ['2027-02-09', '2027-02-10', '2027-02-11'],
        at,
      },
    ]);
    expect(progress.detail).toBe('Searching KAYAK · Page 1 of 1');
    // A range in one year shows the year once, and each date stays on one line
    expect(liveProgressContext(progress)).toBe('Tue,\u00a0Feb\u00a09 – Thu,\u00a0Feb\u00a011,\u00a02027');
    expect(fold([{ type: 'engine_switch', from: 'google', to: 'kayak', reasons: ['Google 429 cooldown'], at }]).detail).toBe(
      'Switching to KAYAK: Google 429 cooldown'
    );
  });

  it('leaves progress unchanged for heartbeats', () => {
    const before = fold([{ type: 'queued', position: 1, at }]);
    expect(applyLiveScrapeEvent(before, { type: 'heartbeat', at })).toBe(before);
  });
});

describe('v0.7.12 Partial results in Live Test Scrape', () => {
  it('shows finished steps when a cancelled search has no final itineraries', () => {
    const result: ScrapeResponse = {
      status: 'Cancelled',
      price: null,
      totalPrice: null,
      currency: 'USD',
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: 'Search cancelled after 1 page load.',
      meta: {
        durationMs: 5000,
        retryAfter: null,
        rawPayload: null,
        tripType: 'one_way',
        provider: 'google',
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: 0,
        navigationsRun: 1,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-02-09', '2027-02-10', '2027-02-11'],
        returnDate: null,
      },
    };

    const html = renderToStaticMarkup(
      createElement(TestScrapeResults, {
        result,
        lastRequestIncludedRaw: false,
        partialItineraries: [itinerary(159)],
      })
    );
    expect(html).toContain('Showing 1 itinerary from the steps that finished');
    expect(html).toContain('1 partial itineraries');
    expect(html).toContain('text-slate-300');
    expect(html).not.toContain('text-rose-300');

    const without = renderToStaticMarkup(
      createElement(TestScrapeResults, { result, lastRequestIncludedRaw: false })
    );
    expect(without).not.toContain('Showing');
  });
});
