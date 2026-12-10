'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import { sortAndCleanOhlcv } from '@/domain/shared/ohlcv';
import type { OhlcvBar } from '@/domain/shared/types';
import { buildTvChartOptions, normalizeUnixSec, useChartThemePalette } from './tvTheme';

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
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const lowerLineRef = useRef<IPriceLine | null>(null);
  const upperLineRef = useRef<IPriceLine | null>(null);
  const palette = useChartThemePalette();
  const [hoverPoint, setHoverPoint] = useState<{ ratio: number; time: string } | null>(null);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = Math.max(lowerRatio + 0.01, 1 + upperPct / 100);

  const pathStats = useMemo(() => {
    const cleaned = sortAndCleanOhlcv(bars ?? []);
    const sliced = horizonDays <= 7 && cleaned.length > 168 ? cleaned.slice(-168) : cleaned;
    if (sliced.length < 2 || !(sliced[0].close > 0)) {
      return { points: [] as Array<{ time: UTCTimestamp; value: number; iso: string }>, inRangePct: 0 };
    }
    const baseClose = sliced[0].close;
    let prev = -1;
    let inCount = 0;
    const points: Array<{ time: UTCTimestamp; value: number; iso: string }> = [];
    for (const b of sliced) {
      const t = normalizeUnixSec(b.timestamp, prev);
      prev = t;
      const ratio = b.close / baseClose;
      if (ratio >= lowerRatio && ratio <= upperRatio) inCount += 1;
      points.push({
        time: t,
        value: ratio,
        iso: new Date((t as number) * 1000).toISOString(),
      });
    }
    return {
      points,
      inRangePct: points.length > 0 ? (inCount / points.length) * 100 : 0,
    };
  }, [bars, horizonDays, lowerRatio, upperRatio]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || pathStats.points.length < 2) return;

    const chart = createChart(
      container,
      buildTvChartOptions(palette, 232, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.14, bottom: 0.12 },
        },
        localization: {
          priceFormatter: (v: number) => `${v.toFixed(2)}x`,
        },
      })
    );

    const series = chart.addSeries(AreaSeries, {
      lineColor: palette.info,
      topColor: palette.infoAreaTop,
      bottomColor: palette.infoAreaBottom,
      lineWidth: 2,
      priceFormat: { type: 'custom', formatter: (v: number) => `${v.toFixed(2)}x`, minMove: 0.001 },
    });

    series.setData(pathStats.points.map((p) => ({ time: p.time, value: p.value })));

    series.createPriceLine({
      price: 1.0,
      color: palette.muted,
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: false,
      title: 'Entry 1.00x',
    });

    upperLineRef.current = series.createPriceLine({
      price: upperRatio,
      color: palette.pos,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: `Upper +${upperPct}%`,
    });

    lowerLineRef.current = series.createPriceLine({
      price: lowerRatio,
      color: palette.warn,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: `Lower ${lowerPct}%`,
    });

    chart.timeScale().fitContent();

    const byTime = new Map<number, { value: number; iso: string }>();
    pathStats.points.forEach((p) => byTime.set(p.time, { value: p.value, iso: p.iso }));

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
      chartRef.current = null;
      seriesRef.current = null;
      upperLineRef.current = null;
      lowerLineRef.current = null;
      chart.remove();
    };
    // Theme palette updates handled via chart.applyOptions below so range drag stays instantaneous
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathStats.points]);

  useEffect(() => {
    chartRef.current?.applyOptions(buildTvChartOptions(palette, 232));
    seriesRef.current?.applyOptions({
      lineColor: palette.info,
      topColor: palette.infoAreaTop,
      bottomColor: palette.infoAreaBottom,
    });
    upperLineRef.current?.applyOptions({ color: palette.pos });
    lowerLineRef.current?.applyOptions({ color: palette.warn });
  }, [palette]);

  useEffect(() => {
    upperLineRef.current?.applyOptions({
      price: upperRatio,
      title: `Upper ${upperPct >= 0 ? `+${upperPct}%` : `${upperPct}%`}`,
    });
    lowerLineRef.current?.applyOptions({
      price: lowerRatio,
      title: `Lower ${lowerPct >= 0 ? `+${lowerPct}%` : `${lowerPct}%`}`,
    });
  }, [lowerPct, upperPct, lowerRatio, upperRatio]);

  if (pathStats.points.length < 2) return null;

  const latest = pathStats.points[pathStats.points.length - 1];
  const displayRatio = hoverPoint ? hoverPoint.ratio : latest.value;
  const displayTime = hoverPoint ? hoverPoint.time : latest.iso.slice(0, 16).replace('T', ' ');
  const isInRange = displayRatio >= lowerRatio && displayRatio <= upperRatio;

  return (
    <div className="min-w-0 rounded border border-tq-border bg-tq-surface-alt p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-tq-ink">{pairLabel}</span>
          <span className="tnum text-tq-pos">Upper {upperRatio.toFixed(2)}x</span>
          <span className="tnum text-tq-warn">Lower {lowerRatio.toFixed(2)}x</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 tnum">
          <span className="text-tq-muted">{displayTime}</span>
          <span className="font-semibold text-tq-ink">{displayRatio.toFixed(3)}x</span>
          <span className={`font-semibold ${isInRange ? 'text-tq-pos' : 'text-tq-neg'}`}>
            {isInRange ? 'In Range' : 'Out of Range'}
          </span>
          <span className="text-tq-muted">
            Path In-Band: <strong className="text-tq-ink">{pathStats.inRangePct.toFixed(1)}%</strong>
          </span>
          <button
            type="button"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            aria-label="Reset LP path zoom"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2 py-0.5 text-[10px] font-medium text-tq-muted hover:border-tq-accent hover:text-tq-ink lg:min-h-0"
          >
            <RotateCcw className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      <div ref={containerRef} className="h-[232px] w-full" aria-label="Interactive Historical LP Path Canvas" />
    </div>
  );
}
