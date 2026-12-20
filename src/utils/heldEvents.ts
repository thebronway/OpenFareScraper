/**
 * Collects window event names while held, then dispatches each once on release.
 * Used to stop background refreshes behind an open window (such as the setup wizard).
 */
export interface HeldEventQueue {
  dispatch: (eventName: string) => void;
  setHeld: (held: boolean) => void;
  pendingCount: () => number;
}

export function createHeldEventQueue(
  emit: (eventName: string) => void = (eventName) => window.dispatchEvent(new Event(eventName))
): HeldEventQueue {
  let held = false;
  const pending = new Set<string>();

  return {
    dispatch(eventName) {
      if (held) {
        pending.add(eventName);
        return;
      }
      emit(eventName);
    },
    setHeld(nextHeld) {
      held = nextHeld;
      if (held) return;
      const names = Array.from(pending);
      pending.clear();
      names.forEach(emit);
    },
    pendingCount: () => pending.size,
  };
}
