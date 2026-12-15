'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import { fmtUsd } from '@/domain/shared/format';
import {
  buildTvChartOptions,
  fitChartWithPadding,
  observeChartResizeFit,
  parseLabelToUtcSec,
  useChartThemePalette,
} from './tvTheme';

export interface EquitySeriesPoint {
  label: string;
  grossEquity: number;
  netEquity: number;
  survivorEquity?: number;
  drawdownPct: number;
}

interface NormalizedRow extends EquitySeriesPoint {
  time: UTCTimestamp;
}

export function EquityDrawdownChart({
  data,
  mode,
}: {
  data: EquitySeriesPoint[];
  mode: 'single' | 'basket';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const netRef = useRef<ISeriesApi<'Area'> | null>(null);
  const grossRef = useRef<ISeriesApi<'Line'> | null>(null);
  const survRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ddRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const palette = useChartThemePalette();
  const [hoverPoint, setHoverPoint] = useState<NormalizedRow | null>(null);

  const normalized = useMemo<NormalizedRow[]>(() => {
    if (!data || data.length < 2) return [];
    let prev = -1;
    const rows: NormalizedRow[] = [];
    for (let idx = 0; idx < data.length; idx += 1) {
      const pt = data[idx];
      const time = parseLabelToUtcSec(pt.label, idx, prev);
      prev = time;
      rows.push({ ...pt, time });
    }
    return rows;
  }, [data]);

  const hasSurvivor = mode === 'basket' && normalized.some((d) => d.survivorEquity !== undefined);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || normalized.length < 2) return;

    const chart = createChart(
      container,
      buildTvChartOptions(palette, 304, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.12, bottom: 0.28 },
        },
        localization: {
          priceFormatter: (v: number) => fmtUsd(v, true),
        },
      })
    );

    const netSeries = chart.addSeries(AreaSeries, {
      lineColor: palette.pos,
      topColor: palette.posAreaTop,
      bottomColor: palette.posAreaBottom,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    netSeries.setData(normalized.map((d) => ({ time: d.time, value: d.netEquity })));

    const grossSeries = chart.addSeries(LineSeries, {
      color: palette.muted,
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    grossSeries.setData(normalized.map((d) => ({ time: d.time, value: d.grossEquity })));

    let survSeries: ISeriesApi<'Line'> | null = null;
    if (hasSurvivor) {
      survSeries = chart.addSeries(LineSeries, {
        color: palette.warn,
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      survSeries.setData(
        normalized
          .filter((d) => d.survivorEquity !== undefined)
          .map((d) => ({ time: d.time, value: d.survivorEquity as number }))
      );
    }

    const ddSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'dd',
      color: palette.negFill,
      base: 0,
      priceFormat: {
        type: 'custom',
        formatter: (v: number) => `${v.toFixed(1)}%`,
        minMove: 0.1,
      },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale('dd').applyOptions({
      scaleMargins: { top: 0.76, bottom: 0.02 },
      borderVisible: false,
    });
    ddSeries.setData(normalized.map((d) => ({ time: d.time, value: -Math.max(0, d.drawdownPct) })));

    fitChartWithPadding(chart, normalized.length);
    const disconnectFit = observeChartResizeFit(container, chart, normalized.length);

    const byTime = new Map<number, NormalizedRow>();
    normalized.forEach((row) => byTime.set(row.time, row));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverPoint(null);
        return;
      }
      const match = byTime.get(param.time);
      if (match) setHoverPoint(match);
    });

    chartRef.current = chart;
    netRef.current = netSeries;
    grossRef.current = grossSeries;
    survRef.current = survSeries;
    ddRef.current = ddSeries;

    return () => {
      disconnectFit();
      chartRef.current = null;
      netRef.current = null;
      grossRef.current = null;
      survRef.current = null;
      ddRef.current = null;
      chart.remove();
    };
    // Palette reactions handled below without rebuilding series state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, hasSurvivor]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions(
      buildTvChartOptions(palette, 304, {
        rightPriceScale: {
          borderColor: palette.border,
          scaleMargins: { top: 0.12, bottom: 0.28 },
        },
        localization: {
          priceFormatter: (v: number) => fmtUsd(v, true),
        },
      })
    );
    netRef.current?.applyOptions({
      lineColor: palette.pos,
      topColor: palette.posAreaTop,
      bottomColor: palette.posAreaBottom,
    });
    grossRef.current?.applyOptions({ color: palette.muted });
    survRef.current?.applyOptions({ color: palette.warn });
    ddRef.current?.applyOptions({ color: palette.negFill });
    chart.timeScale().fitContent();
  }, [palette]);

  if (normalized.length < 2) {
    return (
      <div className="flex h-72 items-center justify-center rounded border border-tq-border bg-tq-surface-alt text-xs text-tq-muted">
        Insufficient OHLCV points to render equity curve
      </div>
    );
  }

  const active = hoverPoint ?? normalized[normalized.length - 1];

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-tq-pos">
            <span className="h-0.5 w-3.5 bg-[var(--tq-pos)]" />
            {mode === 'basket' ? 'Sample net' : 'Net Equity'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-tq-muted">
            <span className="h-0.5 w-3.5 border-t border-dotted border-[var(--tq-muted)]" />
            Gross
          </span>
          {hasSurvivor && (
            <span className="inline-flex items-center gap-1.5 font-medium text-tq-warn">
              <span className="h-0.5 w-3.5 border-t border-dashed border-[var(--tq-warn)]" />
              Survivors only
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-tq-neg">
            <span className="h-2 w-2.5 rounded-[1px] bg-[var(--tq-neg)] opacity-75" />
            Drawdown
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 tnum text-tq-muted">
          <span>{active.label.slice(0, 16).replace('T', ' ')}</span>
          <span>
            Net <strong className="text-tq-pos">{fmtUsd(active.netEquity)}</strong>
          </span>
          <span>
            Gross <strong className="text-tq-ink">{fmtUsd(active.grossEquity)}</strong>
          </span>
          <span>
            DD <strong className="text-tq-neg">-{active.drawdownPct.toFixed(2)}%</strong>
          </span>
          <button
            type="button"
            onClick={() => fitChartWithPadding(chartRef.current, normalized.length)}
            aria-label="Fit equity chart view"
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
        role="img" aria-label="Interactive Equity & Drawdown Canvas"
      />
    </div>
  );
}
