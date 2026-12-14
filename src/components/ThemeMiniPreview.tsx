import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  isDark: boolean;
  palette: ThemePreviewPalette;
  clipHalf?: 'left' | 'right';
}

const BASE_PREVIEW_SHADOW_CSS = `
:host {
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  box-sizing: border-box;
}
*, *::before, *::after {
  box-sizing: border-box;
}
.blep-mini-face-wrap {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.blep-mini-face {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  overflow: hidden;
  background-color: var(--blep-bg);
  color: var(--blep-fg);
}
.blep-mini-sidebar {
  width: 15px;
  height: 100%;
  flex-shrink: 0;
  border-right: 1px solid var(--blep-border);
  background-color: var(--blep-surface-subtle);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 3px;
}
.blep-mini-stack {
  display: flex;
  flex-direction: column;
  gap: 2.5px;
}
.blep-mini-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: transparent;
}
.blep-mini-header {
  height: 9px;
  padding: 0 4px;
  border-bottom: 1px solid var(--blep-border);
  background-color: color-mix(in srgb, var(--blep-bg) 88%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.blep-mini-feed {
  flex: 1;
  padding: 3px;
  display: flex;
  flex-direction: column;
  gap: 2.5px;
  overflow: hidden;
}
.blep-mini-card {
  border-radius: min(4px, calc(var(--blep-radius-card, 1rem) * 0.25));
  border: 1px solid var(--blep-border);
  background-color: var(--blep-surface);
  padding: 2.5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}
.blep-mini-card-compact {
  gap: 1.5px;
}
.blep-mini-row {
  display: flex;
  align-items: center;
  gap: 2px;
}
.blep-mini-row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.blep-mini-fg {
  background-color: var(--blep-fg);
}
.blep-mini-muted {
  background-color: var(--blep-fg-muted);
}
.blep-mini-accent {
  background-color: var(--blep-accent);
  color: var(--blep-accent-fg);
}
.blep-mini-dot {
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  flex-shrink: 0;
  display: block;
}
.blep-mini-avatar {
  width: 4px;
  height: 4px;
  border-radius: 9999px;
  flex-shrink: 0;
  display: block;
}
.blep-mini-line {
  height: 2px;
  border-radius: 9999px;
  display: block;
}
.blep-mini-line-sm {
  height: 1.5px;
  border-radius: 9999px;
  display: block;
}
.blep-mini-btn {
  height: 3.5px;
  border-radius: 9999px;
  display: block;
}
.blep-mini-btn-sm {
  width: 9px;
  height: 2.5px;
  border-radius: 9999px;
  display: block;
}
.blep-mini-split-line {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 1px;
  background-color: rgba(148, 163, 184, 0.55);
  pointer-events: none;
  z-index: 2;
}
`;

const MiniScreenFace: React.FC<MiniScreenFaceProps> = ({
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
    '--blep-accent-hover': palette.accent,
    '--blep-accent-fg': palette.accentFg,
    '--blep-accent-soft': palette.accentSoft,
    '--blep-radius-card': '1rem',
  } as React.CSSProperties;

  const clipStyle: React.CSSProperties =
    clipHalf === 'left'
      ? { clipPath: 'inset(0 50% 0 0)' }
      : clipHalf === 'right'
      ? { clipPath: 'inset(0 0 0 50%)' }
      : {};

  return (
    <div
      className="blep-mini-face-wrap"
      style={{ ...fallbackVars, ...clipStyle }}
    >
      <div
        data-custom-theme="true"
        className={`blep-mini-face blep-app-canvas ${isDark ? 'dark' : ''}`}
      >
        {/* Міні-сайдбар */}
        <aside
          className={`blep-mini-sidebar ${
            isDark ? 'dark:bg-slate-950 dark:border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="blep-mini-stack">
            <div className="blep-mini-dot blep-mini-accent bg-sky-500" />
            <div
              className="blep-mini-line blep-mini-fg"
              style={{ width: '100%', opacity: 0.75 }}
            />
            <div
              className="blep-mini-line blep-mini-muted"
              style={{ width: '80%', opacity: 0.45 }}
            />
            <div
              className="blep-mini-line blep-mini-muted"
              style={{ width: '65%', opacity: 0.35 }}
            />
          </div>
          <div
            className="blep-mini-btn blep-mini-accent bg-sky-500"
            style={{ width: '100%', opacity: 0.9 }}
          />
        </aside>

        {/* Міні-стрічка */}
        <main className="blep-mini-main">
          <div className="blep-sticky-bar blep-mini-header">
            <span
              className="blep-mini-line blep-mini-fg"
              style={{ width: '14px', opacity: 0.85 }}
            />
            <span
              className="blep-mini-btn blep-mini-accent bg-sky-500"
              style={{ width: '8px' }}
            />
          </div>

          <div className="blep-mini-feed">
            <article
              className={`blep-mini-card ${
                isDark
                  ? 'dark:bg-slate-900 dark:border-slate-800'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="blep-mini-row">
                <span className="blep-mini-avatar blep-mini-accent bg-sky-500" />
                <span
                  className="blep-mini-line blep-mini-fg"
                  style={{ width: '14px', opacity: 0.8 }}
                />
              </div>
              <div
                className="blep-mini-line-sm blep-mini-muted"
                style={{ width: '88%', opacity: 0.55 }}
              />
              <div className="blep-mini-row-between">
                <span
                  className="blep-mini-line-sm blep-mini-muted"
                  style={{ width: '14px', opacity: 0.4 }}
                />
                <span className="blep-mini-btn-sm blep-mini-accent bg-sky-500" />
              </div>
            </article>

            <article
              className={`blep-mini-card blep-mini-card-compact ${
                isDark
                  ? 'dark:bg-slate-900 dark:border-slate-800'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="blep-mini-row">
                <span
                  className="blep-mini-avatar blep-mini-muted"
                  style={{ opacity: 0.5 }}
                />
                <span
                  className="blep-mini-line blep-mini-fg"
                  style={{ width: '12px', opacity: 0.75 }}
                />
              </div>
              <div
                className="blep-mini-line-sm blep-mini-muted"
                style={{ width: '72%', opacity: 0.45 }}
              />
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

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [shadowRoot, setShadowRoot] = useState<ShadowRoot | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sr = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    setShadowRoot(sr);
  }, []);

  const lightResolved =
    palette ?? getDefaultPreviewPalette('light', accentColor);
  const darkResolved =
    darkPalette ?? getDefaultPreviewPalette('dark', accentColor);

  const fullShadowCss = scopedCss
    ? `${BASE_PREVIEW_SHADOW_CSS}\n${scopedCss}`
    : BASE_PREVIEW_SHADOW_CSS;

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="relative w-16 h-11 rounded-lg border border-slate-300/80 dark:border-slate-700/80 overflow-hidden shrink-0 select-none shadow-xs"
      style={{ contain: 'layout style paint' }}
    >
      {shadowRoot &&
        createPortal(
          <>
            <style>{fullShadowCss}</style>
            {mode === 'system' ? (
              <>
                <MiniScreenFace
                  isDark={false}
                  palette={lightResolved}
                  clipHalf="left"
                />
                <MiniScreenFace
                  isDark={true}
                  palette={darkResolved}
                  clipHalf="right"
                />
                <div className="blep-mini-split-line" />
              </>
            ) : (
              <MiniScreenFace
                isDark={mode === 'dark'}
                palette={mode === 'dark' ? darkResolved : lightResolved}
              />
            )}
          </>,
          shadowRoot
        )}
    </div>
  );
};
