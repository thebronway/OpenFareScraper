/** Button classes from DESIGN_GUIDE.md section 5.1, compact card action size */
const COMPACT =
  'min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer';

export const SECONDARY_BUTTON = `${COMPACT} bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white font-semibold`;

export const PRIMARY_BUTTON = `${COMPACT} bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold shadow-sm`;

export const ICON_BUTTON =
  'min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';

export const TEXT_INPUT =
  'w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm focus:outline-none focus:border-slate-500 disabled:opacity-50';

export const PILL = 'inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] sm:text-[11px] font-semibold';
