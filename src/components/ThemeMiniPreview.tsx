import React, { useLayoutEffect, useMemo, useRef } from 'react';
import type { ThemeBaseMode } from '../types';
import {
  buildScopedThemePreviewCss,
  getDefaultPreviewPalette,
  type ThemePreviewPalette,
} from '../utils/themeEngine';

interface ThemeMiniPreviewProps {
  scopeId: string;
  mode: ThemeBaseMode;
  accentColor?: string;
  palette?: ThemePreviewPalette;
  darkPalette?: ThemePreviewPalette;
  customCss?: string | null;
}

interface MiniScreenFaceProps {
  scopeId: string;
  isDark: boolean;
  palette: ThemePreviewPalette;
  clipHalf?: 'left' | 'right';
}

const MiniScreenFace: React.FC<MiniScreenFaceProps> = ({
  scopeId,
  isDark,
  palette,
  clipHalf,
}) => {
  const fallbackVars = {
    '--blep-bg': palette.bg,
    '--blep-surface': palette.surface,
    '--blep-surface-subtle': palette.surfaceSubtle,
    '--blep-fg': palette.fg,
    '--blep-fg-muted': palette.fgMuted,
    '--blep-border': palette.border,
    '--blep-accent': palette.accent,
    '--blep-accent-fg': palette.accentFg,
    '--blep-accent-soft': palette.accentSoft,
  } as React.CSSProperties;

  const clipStyle: React.CSSProperties =
    clipHalf === 'left'
      ? { clipPath: 'inset(0 50% 0 0)' }
      : clipHalf === 'right'
      ? { clipPath: 'inset(0 0 0 50%)' }
      : {};

  return (
    <div
      className="absolute inset-0"
      style={{ ...fallbackVars, ...clipStyle }}
    >
      <div
        data-preview-scope={scopeId}
        data-custom-theme="true"
        className={`absolute inset-0 blep-app-canvas blep-mini-canvas flex overflow-hidden ${
          isDark ? 'dark' : ''
        }`}
      >
        {/* Міні-сайдбар */}
        <aside className="w-[15px] h-full shrink-0 border-r blep-mini-sidebar flex flex-col justify-between p-[3px]">
          <div className="space-y-[2.5px]">
            <div className="w-[5px] h-[5px] rounded-full blep-mini-accent" />
            <div className="w-full h-[2px] rounded-full blep-mini-fg opacity-75" />
            <div className="w-[80%] h-[2px] rounded-full blep-mini-muted opacity-45" />
            <div className="w-[65%] h-[2px] rounded-full blep-mini-muted opacity-35" />
          </div>
          <div className="w-full h-[3.5px] rounded-full blep-mini-accent opacity-90" />
        </aside>

        {/* Міні-стрічка */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="blep-sticky-bar blep-mini-header h-[9px] px-[4px] border-b flex items-center justify-between shrink-0">
            <span className="w-[14px] h-[2px] rounded-full blep-mini-fg opacity-85" />
            <span className="w-[8px] h-[3.5px] rounded-full blep-mini-accent" />
          </div>

          <div className="flex-1 p-[3px] flex flex-col gap-[2.5px] overflow-hidden">
            <article className="blep-mini-card rounded-[3px] border p-[2.5px] flex flex-col gap-[2px]">
              <div className="flex items-center gap-[2px]">
                <span className="w-[4px] h-[4px] rounded-full blep-mini-accent shrink-0" />
                <span className="w-[14px] h-[2px] rounded-full blep-mini-fg opacity-80" />
              </div>
              <div className="w-[88%] h-[1.5px] rounded-full blep-mini-muted opacity-55" />
              <div className="flex items-center justify-between gap-1">
                <span className="w-[14px] h-[1.5px] rounded-full blep-mini-muted opacity-40" />
                <span className="w-[9px] h-[2.5px] rounded-full blep-mini-accent" />
              </div>
            </article>

            <article className="blep-mini-card rounded-[3px] border p-[2.5px] flex flex-col gap-[1.5px]">
              <div className="flex items-center gap-[2px]">
                <span className="w-[4px] h-[4px] rounded-full blep-mini-muted opacity-50 shrink-0" />
                <span className="w-[12px] h-[2px] rounded-full blep-mini-fg opacity-75" />
              </div>
              <div className="w-[72%] h-[1.5px] rounded-full blep-mini-muted opacity-45" />
            </article>
          </div>
        </main>
      </div>
    </div>
  );
};

export const ThemeMiniPreview: React.FC<ThemeMiniPreviewProps> = ({
  scopeId,
  mode,
  accentColor,
  palette,
  darkPalette,
  customCss,
}) => {
  const safeScopeId = useMemo(
    () => scopeId.replace(/[^a-zA-Z0-9_-]/g, '') || 'theme',
    [scopeId]
  );

  const scopedCss = useMemo(
    () => buildScopedThemePreviewCss(customCss, safeScopeId),
    [customCss, safeScopeId]
  );

  const styleRef = useRef<HTMLStyleElement | null>(null);
  useLayoutEffect(() => {
    if (styleRef.current) {
      styleRef.current.textContent = scopedCss;
    }
  }, [scopedCss]);

  const lightResolved =
    palette ?? getDefaultPreviewPalette('light', accentColor);
  const darkResolved =
    darkPalette ?? getDefaultPreviewPalette('dark', accentColor);

  return (
    <div
      aria-hidden="true"
      className="relative w-16 h-11 rounded-lg border border-slate-300/80 dark:border-slate-700/80 overflow-hidden shrink-0 select-none shadow-xs"
      style={{ contain: 'layout style paint' }}
    >
      {scopedCss && <style ref={styleRef} />}

      {mode === 'system' ? (
        <>
          <MiniScreenFace
            scopeId={safeScopeId}
            isDark={false}
            palette={lightResolved}
            clipHalf="left"
          />
          <MiniScreenFace
            scopeId={safeScopeId}
            isDark={true}
            palette={darkResolved}
            clipHalf="right"
          />
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-slate-400/50 pointer-events-none" />
        </>
      ) : (
        <MiniScreenFace
          scopeId={safeScopeId}
          isDark={mode === 'dark'}
          palette={mode === 'dark' ? darkResolved : lightResolved}
        />
      )}
    </div>
  );
};
