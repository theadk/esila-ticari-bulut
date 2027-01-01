import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

const round4 = (n: number) => Math.round(n * 10000) / 10000;

export const formatQuantityDisplay = (val: number): string => {
  if (!Number.isFinite(val)) return '1';
  const clean = round4(val);
  return String(clean);
};

export interface QuantityInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  allowZeroOnDecrement?: boolean;
  onStep?: (direction: 1 | -1) => void;
  showButtons?: boolean;
  unit?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
}

export const QuantityInput: React.FC<QuantityInputProps> = ({
  value,
  onChange,
  min = 0.01,
  allowZeroOnDecrement = false,
  onStep,
  showButtons = true,
  unit,
  size = 'sm',
  className = '',
  inputClassName = '',
  ariaLabel = 'Miktar',
  placeholder = '1',
  disabled = false,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatQuantityDisplay(value));

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatQuantityDisplay(value));
    }
  }, [value, isFocused]);

  const computeNextIntegerStep = (dir: 1 | -1): number => {
    const current = Number.isFinite(value) ? round4(value) : 1;
    if (dir === 1) {
      return Number.isInteger(current) ? current + 1 : Math.floor(current) + 1;
    }
    const raw = Number.isInteger(current) ? current - 1 : Math.ceil(current) - 1;
    return allowZeroOnDecrement ? Math.max(0, raw) : Math.max(1, raw);
  };

  const handleStep = (dir: 1 | -1) => {
    if (disabled) return;
    if (onStep) {
      onStep(dir);
      return;
    }
    const next = computeNextIntegerStep(dir);
    setDraft(formatQuantityDisplay(next));
    onChange(next);
  };

  const handleTextChange = (raw: string) => {
    // Allow empty string or valid decimal draft (supports both . and ,)
    const sanitized = raw.replace(/\s+/g, '');
    if (sanitized !== '' && !/^\d*([.,]\d*)?$/.test(sanitized)) {
      return;
    }
    setDraft(sanitized);

    if (sanitized === '' || sanitized === '.' || sanitized === ',') return;
    const normalized = sanitized.replace(',', '.');
    // Wait for digit after trailing separator before committing if user just typed "0."
    if (normalized.endsWith('.')) {
      const base = parseFloat(normalized.slice(0, -1));
      if (Number.isFinite(base) && base >= min) {
        onChange(round4(base));
      }
      return;
    }
    const parsed = parseFloat(normalized);
    if (Number.isFinite(parsed) && parsed >= min) {
      onChange(round4(parsed));
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const normalized = draft.replace(',', '.');
    const parsed = parseFloat(normalized);
    if (Number.isFinite(parsed) && parsed >= min) {
      const clean = round4(parsed);
      onChange(clean);
      setDraft(formatQuantityDisplay(clean));
    } else {
      const fallback = Number.isFinite(value) && value >= min ? round4(value) : 1;
      onChange(fallback);
      setDraft(formatQuantityDisplay(fallback));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleStep(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleStep(-1);
    }
  };

  const heightCls =
    size === 'xs' ? 'h-7' : size === 'md' ? 'h-[38px]' : 'h-8';
  const btnPadCls =
    size === 'xs' ? 'px-1.5' : size === 'md' ? 'px-2.5' : 'px-2';
  const textCls =
    size === 'xs' ? 'text-xs' : size === 'md' ? 'text-sm' : 'text-xs';
  const iconSize = size === 'xs' ? 12 : size === 'md' ? 14 : 13;

  return (
    <div
      className={`inline-flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 ${heightCls} ${className}`}
    >
      {showButtons && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => handleStep(-1)}
          aria-label="Miktarı 1 azalt"
          className={`${btnPadCls} h-full text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors flex items-center justify-center shrink-0`}
        >
          <Minus size={iconSize} />
        </button>
      )}
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={draft}
        onFocus={(e) => {
          setIsFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={`w-14 h-full px-1.5 text-center font-semibold text-slate-900 tabular-nums bg-transparent border-0 outline-none focus:ring-0 ${textCls} ${inputClassName}`}
      />
      {unit && (
        <span className="text-[11px] text-slate-400 pr-2 pl-1.5 border-l border-slate-100 h-full flex items-center select-none whitespace-nowrap shrink-0">
          {unit}
        </span>
      )}
      {showButtons && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => handleStep(1)}
          aria-label="Miktarı 1 artır"
          className={`${btnPadCls} h-full text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors flex items-center justify-center shrink-0`}
        >
          <Plus size={iconSize} />
        </button>
      )}
    </div>
  );
};
