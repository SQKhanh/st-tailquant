'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  LineStyle,
  createChart,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import type { OhlcvBar } from '@/domain/shared/types';
import {
  buildNormalizedLpCandles,
  styleLpCandlesForBand,
  type HoverCandlePoint,
} from './lpReplayModel';
import {
  buildTvChartOptions,
  computeAdaptiveRatioPrecision,
  fitChartWithPadding,
  observeChartResizeFit,
  useChartThemePalette,
} from './tvTheme';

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
  const [hoverPoint, setHoverPoint] = useState<HoverCandlePoint | null>(null);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = Math.max(lowerRatio + 0.005, 1 + upperPct / 100);

  const basePath = useMemo(() => buildNormalizedLpCandles(bars, horizonDays), [bars, horizonDays]);

  const activeSpan = useMemo(() => {
    if (basePath.candles.length < 2) return 0.2;
    const lo = Math.min(basePath.minData, lowerRatio);
    const hi = Math.max(basePath.maxData, upperRatio);
    return Math.max(1e-4, hi - lo);
  }, [basePath, lowerRatio, upperRatio]);

  const precision = useMemo(() => computeAdaptiveRatioPrecision(activeSpan), [activeSpan]);

  const styledCandles = useMemo(
    () => styleLpCandlesForBand(basePath.candles, lowerRatio, upperRatio, palette),
    [basePath.candles, lowerRatio, upperRatio, palette]
  );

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
      lastValueVisible: false,
      priceLineVisible: false,
      priceFormat: {
        type: 'custom',
        formatter: precision.format,
        minMove: precision.minMove,
      },
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const res = original();
        const { lowerRatio: lo, upperRatio: hi } = boundsRef.current;
        const baseMin = res?.priceRange ? Math.min(res.priceRange.minValue, lo) : lo;
        const baseMax = res?.priceRange ? Math.max(res.priceRange.maxValue, hi) : hi;
        const span = Math.max(0.005, baseMax - baseMin);
        const pad = span * 0.11;
        return {
          priceRange: {
            minValue: Math.max(0.01, baseMin - pad),
            maxValue: baseMax + pad,
          },
          margins: { above: 16, below: 14 },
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

    const byTime = new Map<number, HoverCandlePoint>();
    basePath.candles.forEach((p) =>
      byTime.set(p.time, {
        open: p.open,
        high: p.high,
        low: p.low,
        close: p.close,
        time: p.iso.slice(0, 16).replace('T', ' '),
      })
    );

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverPoint(null);
        return;
      }
      const pt = byTime.get(param.time);
      if (pt) setHoverPoint(pt);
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
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.14, bottom: 0.1 },
        },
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
    chart.timeScale().fitContent();
    const rafId = requestAnimationFrame(() => chart.timeScale().fitContent());
    return () => cancelAnimationFrame(rafId);
  }, [palette, styledCandles.data, lowerPct, upperPct, lowerRatio, upperRatio, precision]);

  if (basePath.candles.length < 2) return null;

  const latest = basePath.candles[basePath.candles.length - 1];
  const activeCandle: HoverCandlePoint = hoverPoint ?? {
    open: latest.open,
    high: latest.high,
    low: latest.low,
    close: latest.close,
    time: latest.iso.slice(0, 16).replace('T', ' '),
  };
  const isInRange = activeCandle.close >= lowerRatio && activeCandle.close <= upperRatio;
  const entryWindowLabel = horizonDays <= 7 ? '7d' : '30d';

  return (
    <div className="min-w-0">
      <div className="mb-1.5 space-y-1 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-tq-ink">{pairLabel}</span>
            <span className="tnum text-tq-pos">Upper {precision.format(upperRatio)}</span>
            <span className="tnum text-tq-warn">Lower {precision.format(lowerRatio)}</span>
            <span className="text-tq-muted">1.00x = {entryWindowLabel}-ago entry</span>
            <span className="hidden text-tq-muted xl:inline">Dimmed candles = OOR (0% Fees)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 tnum">
            <span className="text-tq-muted">
              Path In-Band: <strong className="text-tq-ink">{styledCandles.inRangePct.toFixed(1)}%</strong>
            </span>
            <button
              type="button"
              onClick={() => fitChartWithPadding(chartRef.current, basePath.candles.length)}
              aria-label="Fit LP chart"
              className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2 py-0.5 text-[10px] font-medium text-tq-muted hover:border-tq-accent hover:text-tq-ink lg:min-h-0"
            >
              <RotateCcw className="h-3 w-3" />
              Fit
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tnum text-[11px] text-tq-muted">
          <span>{activeCandle.time}</span>
          <span>
            O <strong className="text-tq-ink">{precision.format(activeCandle.open)}</strong>
          </span>
          <span>
            H <strong className="text-tq-pos">{precision.format(activeCandle.high)}</strong>
          </span>
          <span>
            L <strong className="text-tq-neg">{precision.format(activeCandle.low)}</strong>
          </span>
          <span>
            C <strong className="text-tq-ink-strong">{precision.format(activeCandle.close)}</strong>
          </span>
          <span className={`font-semibold ${isInRange ? 'text-tq-pos' : 'text-tq-neg'}`}>
            {isInRange ? 'In Range' : 'Out of Range'}
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="h-[304px] w-full overflow-hidden border-t border-tq-border pt-1"
        role="img" aria-label="Interactive Historical LP Path Canvas"
      />
    </div>
  );
}
