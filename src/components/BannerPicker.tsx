import { Check } from 'lucide-react';
import React from 'react';
import {
  BANNER_GROUPS,
  BANNER_PRESETS,
  getBannerPreset,
  resolveBannerId,
} from '../utils/bannerPresets';

interface BannerPickerProps {
  value: number | string | null | undefined;
  onChange: (bannerId: number) => void;
  disabled?: boolean;
}

export const BannerPicker: React.FC<BannerPickerProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const activeId = resolveBannerId(value);
  const activePreset = getBannerPreset(activeId);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          Обрано:{' '}
          <strong className="text-slate-800 dark:text-slate-200">
            {activePreset.label}
          </strong>
        </span>
        <span className="font-mono tabular-nums text-slate-400">
          #{activePreset.id}
        </span>
      </div>

      <div className="space-y-3.5">
        {BANNER_GROUPS.map((group) => {
          const items = BANNER_PRESETS.filter((p) => p.group === group.id);
          return (
            <div key={group.id} className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {group.label}
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {items.map((preset) => {
                  const selected = activeId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange(preset.id)}
                      title={preset.label}
                      aria-label={preset.label}
                      className={`h-9 rounded-xl ${preset.gradientClass} border border-black/10 dark:border-white/10 flex items-center justify-center transition-transform cursor-pointer disabled:opacity-50 ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-sky-500 dark:ring-offset-slate-900 scale-[1.03]'
                          : 'opacity-90 hover:opacity-100'
                      }`}
                    >
                      {selected && (
                        <span className="w-5 h-5 rounded-full bg-slate-950/60 flex items-center justify-center">
                          <Check className="w-3.5 h-3.5 text-white" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
