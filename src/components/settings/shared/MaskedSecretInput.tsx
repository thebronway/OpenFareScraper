'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

interface MaskedSecretInputProps {
  id?: string;
  type?: 'password' | 'url';
  value: string;
  hasSavedValue: boolean;
  maskedPreview?: string;
  placeholder: string;
  disabled?: boolean;
  className?: string;
  clearLabel?: string;
  onChange: (val: string) => void;
  onCommit: (val: string) => void;
  onClear: () => void;
}

export default function MaskedSecretInput({
  id,
  type = 'password',
  value,
  hasSavedValue,
  maskedPreview = '••••••••••••',
  placeholder,
  disabled = false,
  className = '',
  clearLabel = 'Clear saved value',
  onChange,
  onCommit,
  onClear,
}: MaskedSecretInputProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [pendingMask, setPendingMask] = useState(false);
  const [hadSavedOnFocus, setHadSavedOnFocus] = useState(false);

  const isSaved = hasSavedValue || pendingMask;
  const showMasked = !isEditing && isSaved;
  const canClear = !disabled && (isSaved || Boolean(value));

  const handleFocus = () => {
    if (disabled) return;
    const wasSaved = hasSavedValue || pendingMask;
    setHadSavedOnFocus(wasSaved);
    setIsEditing(true);
    setPendingMask(false);
    if (wasSaved && value) {
      onChange('');
    }
  };

  const handleBlur = () => {
    setIsEditing(false);
    setHadSavedOnFocus(false);
    const trimmed = value.trim();
    if (trimmed) {
      setPendingMask(true);
      onCommit(trimmed);
    } else {
      setPendingMask(false);
    }
  };

  const handleClear = () => {
    if (disabled) return;
    setIsEditing(false);
    setPendingMask(false);
    setHadSavedOnFocus(false);
    onChange('');
    onClear();
  };

  return (
    <div className="relative flex items-center">
      <input
        id={id}
        type={showMasked ? 'text' : type}
        disabled={disabled}
        value={showMasked ? (maskedPreview || '••••••••••••') : value}
        onChange={(e) => {
          if (showMasked) return;
          onChange(e.target.value);
        }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        placeholder={isEditing && hadSavedOnFocus ? 'Enter new value to replace...' : placeholder}
        className={`w-full min-h-[44px] sm:min-h-[38px] border border-gunmetal-border pl-3 ${
          canClear ? 'pr-10' : 'pr-3'
        } py-2 rounded-md bg-gunmetal-canvas ${
          showMasked ? 'text-slate-400' : 'text-slate-200'
        } placeholder-slate-500 focus:outline-none focus:border-slate-500 disabled:opacity-50 text-sm ${className}`.trim()}
      />

      {canClear && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClear}
          title={clearLabel}
          aria-label={clearLabel}
          className="absolute right-0 sm:right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] inline-flex items-center justify-center rounded-md text-gunmetal-muted hover:text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}