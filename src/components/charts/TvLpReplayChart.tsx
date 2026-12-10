'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  LineStyle,
  createChart,
  type AutoscaleInfo,
  type CandlestickData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import { sortAndCleanOhlcv } from '@/domain/shared/ohlcv';
import type { OhlcvBar } from '@/domain/shared/types';
import {
  buildTvChartOptions,
  computeAdaptiveRatioPrecision,
  fitChartWithPadding,
  observeChartResizeFit,
  normalizeUnixSec,
  useChartThemePalette,
} from './tvTheme';

interface NormalizedCandle {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  iso: string;
}

export function TvLpReplayChart({
  bars,
  lowerPct,
  upperPct,
  horizonDays,
  pairLabel = 'Pair Ratio (1.00x Entry)',
}: {
  bars?: OhlcvBar[];
  lowerPct: number;
  upperPct: number;
  horizonDays: number;
  pairLabel?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const lowerLineRef = useRef<IPriceLine | null>(null);
  const upperLineRef = useRef<IPriceLine | null>(null);
  const boundsRef = useRef({ lowerRatio: 0.8, upperRatio: 1.25 });
  const palette = useChartThemePalette();
  const [hoverPoint, setHoverPoint] = useState<{ ratio: number; time: string } | null>(null);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = Math.max(lowerRatio + 0.005, 1 + upperPct / 100);

  const basePath = useMemo(() => {
    const cleaned = sortAndCleanOhlcv(bars ?? []);
    const sliced = horizonDays <= 7 && cleaned.length > 168 ? cleaned.slice(-168) : cleaned;
    if (sliced.length < 2 || !(sliced[0].close > 0)) {
      return { candles: [] as NormalizedCandle[], minData: 1, maxData: 1 };
    }
    const baseClose = sliced[0].close;
    let prev = -1;
    let minData = Infinity;
    let maxData = -Infinity;
    const candles: NormalizedCandle[] = [];

    for (const b of sliced) {
      const t = normalizeUnixSec(b.timestamp, prev);
      prev = t;
      const o = (b.open > 0 ? b.open : b.close) / baseClose;
      const c = b.close / baseClose;
      const rawH = (b.high > 0 ? b.high : b.close) / baseClose;
      const rawL = (b.low > 0 ? b.low : b.close) / baseClose;
      const hi = Math.max(o, c, rawH, rawL);
      const lo = Math.min(o, c, rawH, rawL);
      if (lo < minData) minData = lo;
      if (hi > maxData) maxData = hi;
      candles.push({
        time: t,
        open: o,
        high: hi,
        low: lo,
        close: c,
        iso: new Date((t as number) * 1000).toISOString(),
      });
    }
    return { candles, minData, maxData };
  }, [bars, horizonDays]);

  const activeSpan = useMemo(() => {
    if (basePath.candles.length < 2) return 0.2;
    const lo = Math.min(basePath.minData, lowerRatio);
    const hi = Math.max(basePath.maxData, upperRatio);
    return Math.max(1e-4, hi - lo);
  }, [basePath, lowerRatio, upperRatio]);

  const precision = useMemo(() => computeAdaptiveRatioPrecision(activeSpan), [activeSpan]);

  const styledCandles = useMemo(() => {
    let inCount = 0;
    const data: CandlestickData<UTCTimestamp>[] = [];
    for (const c of basePath.candles) {
      const inBand = c.close >= lowerRatio && c.close <= upperRatio;
      if (inBand) inCount += 1;
      const bodyColor = !inBand
        ? palette.oorBody
        : c.close >= c.open
          ? palette.pos
          : palette.neg;
      const wickColor = !inBand ? palette.muted : bodyColor;
      data.push({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        color: bodyColor,
        borderColor: inBand ? bodyColor : palette.muted,
        wickColor,
      });
    }
    return {
      data,
      inRangePct: basePath.candles.length > 0 ? (inCount / basePath.candles.length) * 100 : 0,
    };
  }, [basePath.candles, lowerRatio, upperRatio, palette]);

  useEffect(() => {
    boundsRef.current = { lowerRatio, upperRatio };
  }, [lowerRatio, upperRatio]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || basePath.candles.length < 2) return;
    boundsRef.current = { lowerRatio, upperRatio };

    const chart = createChart(
      container,
      buildTvChartOptions(palette, 304, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.14, bottom: 0.1 },
        },
        localization: {
          priceFormatter: precision.format,
        },
      })
    );

    const series = chart.addSeries(CandlestickSeries, {
      upColor: palette.pos,
      downColor: palette.neg,
      wickUpColor: palette.pos,
      wickDownColor: palette.neg,
      borderVisible: true,
      priceFormat: {
        type: 'custom',
        formatter: precision.format,
        minMove: precision.minMove,
      },
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const res = original();
        const { lowerRatio: lo, upperRatio: hi } = boundsRef.current;
        if (!res || !res.priceRange) {
          return {
            priceRange: { minValue: lo * 0.98, maxValue: hi * 1.02 },
            margins: { above: 16, below: 12 },
          };
        }
        return {
          priceRange: {
            minValue: Math.min(res.priceRange.minValue, lo),
            maxValue: Math.max(res.priceRange.maxValue, hi),
          },
          margins: { above: 18, below: 14 },
        };
      },
    });

    series.setData(styledCandles.data);

    series.createPriceLine({
      price: 1.0,
      color: palette.muted,
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: false,
      title: 'Entry',
    });

    upperLineRef.current = series.createPriceLine({
      price: upperRatio,
      color: palette.pos,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: `Upper ${upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}`,
    });

    lowerLineRef.current = series.createPriceLine({
      price: lowerRatio,
      color: palette.warn,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: `Lower ${lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`}`,
    });

    fitChartWithPadding(chart, basePath.candles.length);
    const disconnectFit = observeChartResizeFit(container, chart, basePath.candles.length);

    const byTime = new Map<number, { value: number; iso: string }>();
    basePath.candles.forEach((p) => byTime.set(p.time, { value: p.close, iso: p.iso }));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverPoint(null);
        return;
      }
      const pt = byTime.get(param.time);
      if (pt) setHoverPoint({ ratio: pt.value, time: pt.iso.slice(0, 16).replace('T', ' ') });
    });

    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      disconnectFit();
      chartRef.current = null;
      seriesRef.current = null;
      upperLineRef.current = null;
      lowerLineRef.current = null;
      chart.remove();
    };
    // Live range bounds, OOR candle styling, and theme tokens update dynamically via applyOptions below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePath]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series || styledCandles.data.length < 2) return;

    boundsRef.current = { lowerRatio, upperRatio };
    chart.applyOptions(
      buildTvChartOptions(palette, 304, {
        localization: { priceFormatter: precision.format },
      })
    );
    series.setData(styledCandles.data);
    series.applyOptions({
      upColor: palette.pos,
      downColor: palette.neg,
      wickUpColor: palette.pos,
      wickDownColor: palette.neg,
      priceFormat: {
        type: 'custom',
        formatter: precision.format,
        minMove: precision.minMove,
      },
    });
    upperLineRef.current?.applyOptions({
      price: upperRatio,
      color: palette.pos,
      title: `Upper ${upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}`,
    });
    lowerLineRef.current?.applyOptions({
      price: lowerRatio,
      color: palette.warn,
      title: `Lower ${lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`}`,
    });
    chart.priceScale('right').applyOptions({ autoScale: true });
  }, [palette, styledCandles.data, lowerPct, upperPct, lowerRatio, upperRatio, precision]);

  if (basePath.candles.length < 2) return null;

  const latest = basePath.candles[basePath.candles.length - 1];
  const displayRatio = hoverPoint ? hoverPoint.ratio : latest.close;
  const displayTime = hoverPoint ? hoverPoint.time : latest.iso.slice(0, 16).replace('T', ' ');
  const isInRange = displayRatio >= lowerRatio && displayRatio <= upperRatio;

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-tq-ink">{pairLabel}</span>
          <span className="tnum text-tq-pos">Upper {precision.format(upperRatio)}</span>
          <span className="tnum text-tq-warn">Lower {precision.format(lowerRatio)}</span>
          <span className="hidden text-tq-muted sm:inline">Dimmed candles = OOR (0% Fees)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 tnum">
          <span className="text-tq-muted">{displayTime}</span>
          <span className="font-semibold text-tq-ink">{precision.format(displayRatio)}</span>
          <span className={`font-semibold ${isInRange ? 'text-tq-pos' : 'text-tq-neg'}`}>
            {isInRange ? 'In Range' : 'Out of Range'}
          </span>
          <span className="text-tq-muted">
            Path In-Band: <strong className="text-tq-ink">{styledCandles.inRangePct.toFixed(1)}%</strong>
          </span>
          <button
            type="button"
            onClick={() => fitChartWithPadding(chartRef.current, basePath.candles.length)}
            aria-label="Reset LP path zoom"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-[10px] font-medium text-tq-muted hover:border-tq-accent hover:text-tq-ink lg:min-h-0"
          >
            <RotateCcw className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="h-[304px] w-full rounded border border-tq-border"
        aria-label="Interactive Historical LP Path Canvas"
      />
    </div>
  );
}
