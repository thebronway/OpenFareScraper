'use client';

import { useEffect, useState } from 'react';
import { type ProgressSegment, segmentFraction } from './searchProgressBarModel';

interface SearchProgressBarProps {
  segment: ProgressSegment;
}

const TICK_MS = 100;

/**
 * The bar of one toast card. A pause card fills exactly over its pause. A search card fills over
 * the engine's usual search time, then creeps instead of stopping if the search runs long.
 */
export default function SearchProgressBar({ segment }: SearchProgressBarProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const percent = Math.round(segmentFraction(segment, now) * 100);
  const label = segment.kind === 'pause' ? 'Pause' : 'Search progress (estimated)';

  return (
    <div
      className="mt-2 h-1.5 rounded-full bg-gunmetal-canvas overflow-hidden"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div
        className="h-full rounded-full bg-sky-500/80 transition-[width] duration-100 ease-linear"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
