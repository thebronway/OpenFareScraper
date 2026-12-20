'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createHeldEventQueue, type HeldEventQueue } from '@/utils/heldEvents';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Returns `value`, except while `held` is true, when it keeps returning the
 * value from before. The page behind a window then does not redraw.
 */
export function useHeldValue<T>(value: T, held: boolean): T {
  const [heldValue, setHeldValue] = useState(value);
  if (!held && heldValue !== value) {
    setHeldValue(value);
  }
  return held ? heldValue : value;
}

/**
 * Returns a dispatcher for window events that queues them while `held` is
 * true and sends each queued event once when `held` turns false.
 */
export function useHeldEvents(held: boolean): HeldEventQueue['dispatch'] {
  const queueRef = useRef<HeldEventQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = createHeldEventQueue();
    queueRef.current.setHeld(held);
  }

  useIsomorphicLayoutEffect(() => {
    queueRef.current?.setHeld(held);
  }, [held]);

  return queueRef.current.dispatch;
}
