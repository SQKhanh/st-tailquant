'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { ColorType, type ChartOptions, type DeepPartial, type IChartApi, type UTCTimestamp } from 'lightweight-charts';
import type { ThemeMode } from '@/domain/shared/theme';

export interface TvChartPalette {
  mode: ThemeMode;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  grid: string;
  accent: string;
  pos: string;
  posAreaTop: string;
  posAreaBottom: string;
  neg: string;
  negFill: string;
  oorBody: string;
  warn: string;
  info: string;
  infoAreaTop: string;
  infoAreaBottom: string;
}

const DARK_PALETTE: TvChartPalette = {
  mode: 'dark',
  bg: '#090c10',
  surface: '#0d1117',
  text: '#e6edf3',
  muted: '#8b949e',
  border: '#1f2835',
  grid: '#171f2b',
  accent: '#10e0a8',
  pos: '#10e0a8',
  posAreaTop: 'rgba(16, 224, 168, 0.22)',
  posAreaBottom: 'rgba(16, 224, 168, 0.01)',
  neg: '#f43f5e',
  negFill: 'rgba(244, 63, 94, 0.45)',
  oorBody: 'rgba(139, 148, 158, 0.28)',
  warn: '#eab308',
  info: '#38bdf8',
  infoAreaTop: 'rgba(56, 189, 248, 0.18)',
  infoAreaBottom: 'rgba(56, 189, 248, 0.01)',
};

const LIGHT_PALETTE: TvChartPalette = {
  mode: 'light',
  bg: '#eff2f6',
  surface: '#ffffff',
  text: '#111827',
  muted: '#4b5563',
  border: '#d7dde5',
  grid: '#e2e8f0',
  accent: '#047857',
  pos: '#047857',
  posAreaTop: 'rgba(4, 120, 87, 0.18)',
  posAreaBottom: 'rgba(4, 120, 87, 0.01)',
  neg: '#be123c',
  negFill: 'rgba(190, 18, 60, 0.35)',
  oorBody: 'rgba(107, 114, 128, 0.28)',
  warn: '#a16207',
  info: '#0369a1',
  infoAreaTop: 'rgba(3, 105, 161, 0.14)',
  infoAreaBottom: 'rgba(3, 105, 161, 0.01)',
};

function subscribeTheme(callback: () => void): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  window.addEventListener('tq-theme-change', callback);
  return () => {
    observer.disconnect();
    window.removeEventListener('tq-theme-change', callback);
  };
}

function getThemeSnapshot(): ThemeMode {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function getServerSnapshot(): ThemeMode {
  return 'dark';
}

export function useChartThemePalette(): TvChartPalette {
  const mode = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerSnapshot);
  return useMemo(() => (mode === 'light' ? LIGHT_PALETTE : DARK_PALETTE), [mode]);
}

export function computeAdaptiveRatioPrecision(span: number): {
  decimals: number;
  minMove: number;
  format: (v: number) => string;
} {
  if (span < 0.025) {
    return { decimals: 4, minMove: 0.0001, format: (v: number) => `${v.toFixed(4)}x` };
  }
  if (span < 0.12) {
    return { decimals: 3, minMove: 0.0005, format: (v: number) => `${v.toFixed(3)}x` };
  }
  return { decimals: 2, minMove: 0.001, format: (v: number) => `${v.toFixed(2)}x` };
}

export function fitChartWithPadding(chart: IChartApi | null, pointCount: number): void {
  if (!chart || pointCount < 2) return;
  chart.timeScale().fitContent();
}

export function observeChartResizeFit(
  container: HTMLElement | null,
  chart: IChartApi,
  pointCount: number
): () => void {
  if (!container || pointCount < 2) return () => undefined;
  let cancelled = false;
  let lastW = 0;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;

  const scheduleFit = () => {
    if (settleTimer !== undefined) clearTimeout(settleTimer);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled && container.clientWidth > 100) {
          fitChartWithPadding(chart, pointCount);
        }
      });
    });
    // Wait briefly so lightweight-charts internal autoSize canvas resize completes first.
    settleTimer = setTimeout(() => {
      if (!cancelled && container.clientWidth > 100) {
        fitChartWithPadding(chart, pointCount);
      }
    }, 90);
  };

  scheduleFit();
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', scheduleFit);
  }
  if (typeof ResizeObserver === 'undefined') {
    return () => {
      cancelled = true;
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      if (typeof window !== 'undefined') window.removeEventListener('resize', scheduleFit);
    };
  }

  const ro = new ResizeObserver((entries) => {
    const w = Math.round(entries[0]?.contentRect?.width ?? container.clientWidth);
    if (w <= 100) {
      lastW = 0;
      return;
    }
    if (Math.abs(w - lastW) >= 2) {
      lastW = w;
      scheduleFit();
    }
  });
  ro.observe(container);
  return () => {
    cancelled = true;
    if (settleTimer !== undefined) clearTimeout(settleTimer);
    if (typeof window !== 'undefined') window.removeEventListener('resize', scheduleFit);
    ro.disconnect();
  };
}

export function buildTvChartOptions(
  palette: TvChartPalette,
  height: number,
  extra?: DeepPartial<ChartOptions>
): DeepPartial<ChartOptions> {
  return {
    height,
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: palette.bg },
      textColor: palette.muted,
      fontFamily: 'IBM Plex Sans, ui-sans-serif, system-ui, sans-serif',
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: palette.grid },
      horzLines: { color: palette.grid },
    },
    rightPriceScale: {
      borderColor: palette.border,
    },
    timeScale: {
      borderColor: palette.border,
      timeVisible: true,
      secondsVisible: false,
      fixLeftEdge: true,
      fixRightEdge: true,
      minBarSpacing: 0.05,
    },
    crosshair: {
      vertLine: { color: palette.border, labelBackgroundColor: palette.surface },
      horzLine: { color: palette.border, labelBackgroundColor: palette.surface },
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    ...extra,
  };
}

export function parseLabelToUtcSec(label: string, idx: number, prevSec: number): UTCTimestamp {
  const parsedMs = Date.parse(label);
  const rawSec = Number.isFinite(parsedMs)
    ? Math.floor(parsedMs / 1000)
    : Math.floor(Date.now() / 1000) - (1000 - idx) * 3600;
  const monotonic = rawSec > prevSec ? rawSec : prevSec + 1;
  return monotonic as UTCTimestamp;
}

export function normalizeUnixSec(timestampSecOrMs: number, prevSec: number): UTCTimestamp {
  const sec = timestampSecOrMs > 1e12 ? Math.floor(timestampSecOrMs / 1000) : Math.floor(timestampSecOrMs);
  const monotonic = sec > prevSec ? sec : prevSec + 1;
  return monotonic as UTCTimestamp;
}
