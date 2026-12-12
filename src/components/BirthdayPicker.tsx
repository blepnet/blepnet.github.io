import { X } from 'lucide-react';
import React from 'react';

interface BirthdayPickerProps {
  value: string | null | undefined;
  onChange: (next: string | null) => void;
  disabled?: boolean;
}

const MONTHS = [
  { value: '01', label: 'Січень' },
  { value: '02', label: 'Лютий' },
  { value: '03', label: 'Березень' },
  { value: '04', label: 'Квітень' },
  { value: '05', label: 'Травень' },
  { value: '06', label: 'Червень' },
  { value: '07', label: 'Липень' },
  { value: '08', label: 'Серпень' },
  { value: '09', label: 'Вересень' },
  { value: '10', label: 'Жовтень' },
  { value: '11', label: 'Листопад' },
  { value: '12', label: 'Грудень' },
];

const DAYS_IN_MONTH: Record<string, number> = {
  '01': 31,
  '02': 29,
  '03': 31,
  '04': 30,
  '05': 31,
  '06': 30,
  '07': 31,
  '08': 31,
  '09': 30,
  '10': 31,
  '11': 30,
  '12': 31,
};

function parseBirthday(value?: string | null): {
  day: string;
  month: string;
  year: string;
} {
  if (!value) return { day: '', month: '', year: '' };
  const match = /^(\d{4}|--)-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return { day: '', month: '', year: '' };
  const [, rawYear, rawMonth, rawDay] = match;
  return {
    day: rawDay,
    month: rawMonth,
    year: rawYear === '--' || rawYear === '0004' ? '' : rawYear,
  };
}

export const BirthdayPicker: React.FC<BirthdayPickerProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const currentYear = new Date().getFullYear();
  const parsed = parseBirthday(value);

  const years: number[] = [];
  for (let y = currentYear - 10; y >= 1940; y--) {
    years.push(y);
  }

  const maxDay = parsed.month ? DAYS_IN_MONTH[parsed.month] ?? 31 : 31;
  const days = Array.from({ length: maxDay }, (_, i) =>
    String(i + 1).padStart(2, '0')
  );

  const emit = (nextDay: string, nextMonth: string, nextYear: string) => {
    if (!nextDay && !nextMonth && !nextYear) {
      onChange(null);
      return;
    }
    const safeMonth = nextMonth || '01';
    const limit = DAYS_IN_MONTH[safeMonth] ?? 31;
    const dayNum = nextDay ? Math.min(Number.parseInt(nextDay, 10), limit) : 1;
    const safeDay = String(dayNum).padStart(2, '0');
    const safeYear = nextYear || '--';
    onChange(`${safeYear}-${safeMonth}-${safeDay}`);
  };

  const hasValue = Boolean(parsed.day || parsed.month || parsed.year);

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-2">
        <select
          aria-label="День народження"
          disabled={disabled}
          value={parsed.day}
          onChange={(e) => emit(e.target.value, parsed.month, parsed.year)}
          className="px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
        >
          <option value="">День</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {Number.parseInt(d, 10)}
            </option>
          ))}
        </select>

        <select
          aria-label="Місяць народження"
          disabled={disabled}
          value={parsed.month}
          onChange={(e) => emit(parsed.day, e.target.value, parsed.year)}
          className="px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
        >
          <option value="">Місяць</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Рік народження (необов’язково)"
          disabled={disabled}
          value={parsed.year}
          onChange={(e) => emit(parsed.day, parsed.month, e.target.value)}
          className="px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
        >
          <option value="">Рік (необов’язково)</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {hasValue && !disabled && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Видалити дату народження</span>
          </button>
        </div>
      )}
    </div>
  );
};
