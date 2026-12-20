'use client';

import { useFormatDateTime } from '@/components/common/DateTimeProvider';
import type { ConnectionStatusItem } from '@/types';
import { PILL } from './connectionStyles';

const SCOPE_LABELS: Record<ConnectionStatusItem['rests'][number]['scope'], string> = {
  google: 'Resting for Google',
  kayak: 'Resting for KAYAK',
  offline: 'Offline',
};

/** One pill per rest, e.g. "Resting for Google until 3:42 PM", with the reason on hover. */
export default function RestPills({ rests }: { rests: ConnectionStatusItem['rests'] }) {
  const formatDate = useFormatDateTime();
  return (
    <>
      {rests.map((rest) => (
        <span
          key={rest.scope}
          title={rest.reason ?? undefined}
          className={`${PILL} bg-amber-950/60 text-amber-300 border-amber-800/60`}
        >
          {SCOPE_LABELS[rest.scope]} until {formatDate(rest.until)}
        </span>
      ))}
    </>
  );
}
