'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type UTCTimestamp,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import type { BacktestTrade, EquityPoint } from '@/domain/backtest/types';
import { fmtPrice } from '@/domain/shared/format';
import {
  buildTvChartOptions,
  fitChartWithPadding,
  normalizeUnixSec,
  observeChartResizeFit,
  useChartThemePalette,
} from './tvTheme';

export function PriceSignalsChart({
  equityCurve,
  trades,
  poolName,
}: {
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
  poolName: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const palette = useChartThemePalette();
  const [hoverPoint, setHoverPoint] = useState<{ price: number; iso: string } | null>(null);

  const normalized = useMemo(() => {
    if (!equityCurve || equityCurve.length < 2) {
      return {
        points: [] as Array<{ time: UTCTimestamp; price: number; iso: string }>,
        tsToTime: new Map<number, UTCTimestamp>(),
      };
    }
    let prev = -1;
    const tsToTime = new Map<number, UTCTimestamp>();
    const points: Array<{ time: UTCTimestamp; price: number; iso: string }> = [];
    for (const pt of equityCurve) {
      const t = normalizeUnixSec(pt.timestamp, prev);
      prev = t;
      tsToTime.set(pt.timestamp, t);
      points.push({ time: t, price: pt.price, iso: pt.iso });
    }
    return { points, tsToTime };
  }, [equityCurve]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || normalized.points.length < 2) return;

    const chart = createChart(
      container,
      buildTvChartOptions(palette, 196, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.14, bottom: 0.14 },
        },
        localization: {
          priceFormatter: (v: number) => fmtPrice(v),
        },
      })
    );

    const series = chart.addSeries(AreaSeries, {
      lineColor: palette.info,
      topColor: palette.infoAreaTop,
      bottomColor: palette.infoAreaBottom,
      lineWidth: 2,
      priceFormat: { type: 'custom', formatter: (v: number) => fmtPrice(v), minMove: 0.000001 },
    });

    series.setData(normalized.points.map((p) => ({ time: p.time, value: p.price })));

    const markers: SeriesMarker<UTCTimestamp>[] = [];
    for (const tr of trades) {
      const et = normalized.tsToTime.get(tr.entryTimestamp);
      if (et !== undefined) {
        markers.push({
          time: et,
          position: 'belowBar',
          shape: 'arrowUp',
          color: palette.pos,
        });
      }
      const xt = normalized.tsToTime.get(tr.exitTimestamp);
      if (xt !== undefined) {
        markers.push({
          time: xt,
          position: 'aboveBar',
          shape: 'arrowDown',
          color: tr.exitReason === 'stop_loss' ? palette.neg : palette.info,
        });
      }
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    if (markers.length > 0) {
      createSeriesMarkers(series, markers);
    }

    fitChartWithPadding(chart, normalized.points.length);
    const disconnectFit = observeChartResizeFit(container, chart, normalized.points.length);

    const byTime = new Map<number, { price: number; iso: string }>();
    normalized.points.forEach((p) => byTime.set(p.time, { price: p.price, iso: p.iso }));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverPoint(null);
        return;
      }
      const match = byTime.get(param.time);
      if (match) setHoverPoint(match);
    });

    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      disconnectFit();
      chartRef.current = null;
      seriesRef.current = null;
      chart.remove();
    };
    // Theme switches are handled live without clearing marker/timeState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, trades]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions(
      buildTvChartOptions(palette, 196, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.14, bottom: 0.14 },
        },
        localization: {
          priceFormatter: (v: number) => fmtPrice(v),
        },
      })
    );
    seriesRef.current?.applyOptions({
      lineColor: palette.info,
      topColor: palette.infoAreaTop,
      bottomColor: palette.infoAreaBottom,
    });
    chart.timeScale().fitContent();
  }, [palette]);

  if (normalized.points.length < 2) return null;

  const latest = normalized.points[normalized.points.length - 1];
  const active = hoverPoint ?? latest;

  return (
    <div className="min-w-0 rounded border border-tq-border bg-tq-surface-alt p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-tq-ink">{poolName} Spot + Signals</span>
          <span className="inline-flex items-center gap-1 text-tq-pos">▲ Entry</span>
          <span className="inline-flex items-center gap-1 text-tq-info">▼ Signal Exit</span>
          <span className="inline-flex items-center gap-1 text-tq-neg">▼ Stop-Loss</span>
        </div>
        <div className="flex items-center gap-2 tnum text-tq-muted">
          <span>
            {active.iso.slice(0, 16).replace('T', ' ')} |{' '}
            <strong className="text-tq-ink">{fmtPrice(active.price)}</strong>
          </span>
          <button
            type="button"
            onClick={() => fitChartWithPadding(chartRef.current, normalized.points.length)}
            aria-label="Fit spot signal chart"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface px-2 py-0.5 text-[10px] font-medium text-tq-muted hover:border-tq-accent hover:text-tq-ink lg:min-h-0"
          >
            <RotateCcw className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      <div ref={containerRef} className="h-[196px] w-full" role="img" aria-label="Interactive Price and Trade Signals Canvas" />
    </div>
  );
}
