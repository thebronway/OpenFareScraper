'use client';

interface ReturnAirportFieldsProps {
  origin: string;
  destination: string;
  returnOrigin: string;
  onReturnOriginChange: (val: string) => void;
  returnDestination: string;
  onReturnDestinationChange: (val: string) => void;
}

const LABEL_CLASS =
  'block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5';
const INPUT_CLASS =
  'w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase placeholder:normal-case focus:outline-none focus:border-slate-500';

export default function ReturnAirportFields({
  origin,
  destination,
  returnOrigin,
  onReturnOriginChange,
  returnDestination,
  onReturnDestinationChange,
}: ReturnAirportFieldsProps) {
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="test-scrape-return-origin" className={LABEL_CLASS}>
            Return From (Optional)
          </label>
          <input
            id="test-scrape-return-origin"
            type="text"
            value={returnOrigin}
            onChange={(e) => onReturnOriginChange(e.target.value.toUpperCase())}
            placeholder={destination.trim() ? `Same as destination (${destination.trim()})` : 'Same as destination'}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="test-scrape-return-destination" className={LABEL_CLASS}>
            Return To (Optional)
          </label>
          <input
            id="test-scrape-return-destination"
            type="text"
            value={returnDestination}
            onChange={(e) => onReturnDestinationChange(e.target.value.toUpperCase())}
            placeholder={origin.trim() ? `Same as origin (${origin.trim()})` : 'Same as origin'}
            className={INPUT_CLASS}
          />
        </div>
      </div>
      <p className="text-xs text-gunmetal-muted leading-relaxed">
        Only needed when the return flight uses different airports.
      </p>
    </div>
  );
}
