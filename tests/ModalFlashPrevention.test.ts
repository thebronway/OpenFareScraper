import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import ModalShell from '@/components/common/ModalShell';
import { acquireModalLock, releaseModalLock, resetModalLockState } from '@/components/common/modalState';
import { formatDateTime, TIME_FIELDS } from '@/utils/formatDateTime';
import { createHeldEventQueue } from '@/utils/heldEvents';

describe('v0.7.11 Held Window Events', () => {
  it('sends events straight away when not held', () => {
    const sent: string[] = [];
    const queue = createHeldEventQueue((name) => sent.push(name));

    queue.dispatch('a');
    queue.dispatch('b');

    expect(sent).toEqual(['a', 'b']);
    expect(queue.pendingCount()).toBe(0);
  });

  it('queues events while held and sends each name once on release', () => {
    const sent: string[] = [];
    const queue = createHeldEventQueue((name) => sent.push(name));

    queue.setHeld(true);
    queue.dispatch('settings');
    queue.dispatch('updates');
    queue.dispatch('settings');
    queue.dispatch('updates');

    expect(sent).toEqual([]);
    expect(queue.pendingCount()).toBe(2);

    queue.setHeld(false);
    expect(sent).toEqual(['settings', 'updates']);
    expect(queue.pendingCount()).toBe(0);

    queue.dispatch('settings');
    expect(sent).toEqual(['settings', 'updates', 'settings']);
  });

  it('sends nothing on release when nothing was queued, and re-holding does not resend', () => {
    const sent: string[] = [];
    const queue = createHeldEventQueue((name) => sent.push(name));

    queue.setHeld(true);
    queue.setHeld(false);
    queue.setHeld(true);
    queue.setHeld(false);

    expect(sent).toEqual([]);
  });
});

describe('v0.7.11 ModalShell Server Render', () => {
  it('renders nothing on the server when closed', () => {
    const html = renderToString(
      createElement(ModalShell, { isOpen: false, children: 'Panel' })
    );
    expect(html).toBe('');
  });

  it('renders a solid scrim in place on the server when open, without blur or panel content', () => {
    const html = renderToString(
      createElement(ModalShell, { isOpen: true, children: 'Panel' })
    );
    expect(html).toContain('bg-black/80');
    expect(html).toContain('[contain:strict]');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('backdrop-blur');
    expect(html).not.toContain('Panel');
  });

  it('uses the lighter scrim for nested windows', () => {
    const html = renderToString(
      createElement(ModalShell, { isOpen: true, zIndexClass: 'z-[60]', children: 'Panel' })
    );
    expect(html).toContain('bg-black/70');
    expect(html).toContain('z-[60]');
  });
});

describe('v0.7.11 Scroll Lock With Stable Scrollbar Gutter', () => {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;

  afterEach(() => {
    resetModalLockState();
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
  });

  function mockPage(scrollbarGutter: string) {
    const bodyStyle = { overflow: 'auto', paddingRight: '' };
    Object.defineProperty(globalThis, 'document', {
      value: { body: { style: bodyStyle }, documentElement: { clientWidth: 1264 } },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        innerWidth: 1280,
        getComputedStyle: () => ({
          paddingRight: '0px',
          getPropertyValue: (name: string) => (name === 'scrollbar-gutter' ? scrollbarGutter : ''),
        }),
      },
      configurable: true,
      writable: true,
    });
    return bodyStyle;
  }

  it('locks scrolling without adding padding when the gutter is stable, so the page does not shift', () => {
    const bodyStyle = mockPage('stable');
    acquireModalLock();
    expect(bodyStyle.overflow).toBe('hidden');
    expect(bodyStyle.paddingRight).toBe('');
    releaseModalLock();
    expect(bodyStyle.overflow).toBe('auto');
  });

  it('still adds scrollbar padding when the gutter is not stable', () => {
    const bodyStyle = mockPage('auto');
    acquireModalLock();
    expect(bodyStyle.paddingRight).toBe('16px');
  });
});

describe('v0.7.11 Dates and Times in the Configured Timezone', () => {
  const iso = '2026-12-20T20:05:09.000Z';

  it('formats in the configured timezone, not the runtime one', () => {
    expect(formatDateTime(iso, { timezone: 'America/New_York' })).toBe('12/20/2026, 3:05:09 PM');
    expect(formatDateTime(iso, { timezone: 'Asia/Tokyo' })).toBe('12/21/2026, 5:05:09 AM');
  });

  it('follows the 12/24-hour setting only when a time is shown', () => {
    expect(formatDateTime(iso, { timezone: 'America/New_York', timeFormat: '24h' })).toBe(
      '12/20/2026, 15:05:09'
    );
    expect(
      formatDateTime(iso, { timezone: 'America/New_York', timeFormat: '24h', ...TIME_FIELDS })
    ).toBe('15:05:09');
    expect(
      formatDateTime(iso, {
        timezone: 'America/New_York',
        timeFormat: '24h',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    ).toBe('Dec 20, 2026');
  });

  it('returns the fallback for missing or invalid dates', () => {
    expect(formatDateTime(null, { timezone: 'UTC' }, 'Never')).toBe('Never');
    expect(formatDateTime('', { timezone: 'UTC' }, 'Never')).toBe('Never');
    expect(formatDateTime('not-a-date', { timezone: 'UTC' }, 'Unknown')).toBe('Unknown');
  });

  it('falls back to UTC for an invalid timezone', () => {
    expect(formatDateTime(iso, { timezone: 'Not/AZone' })).toBe('12/20/2026, 8:05:09 PM');
  });
});
