'use client';

import { useEffect, useState } from 'react';
import type { CorrelationMatrixResult } from '@/domain/portfolio/correlation';
import { safeFetchJson } from '@/features/shared/fetchClient';

type Days = 30 | 60 | 90;
type Request = { days: Days };
interface CorrelationResponse {
  days: number;
  matrix: CorrelationMatrixResult;
  skippedSymbols: string[];
  stale?: boolean;
  fetchedAt?: number;
  freshUntil?: number;
}
type Result = { owner: Request; data: CorrelationResponse | null; error: string | null };

export function useCorrelation() {
  const [request, setRequest] = useState<Request>({ days: 60 });
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const { days } = request;
    const timer = setTimeout(async () => {
      try {
        const data = await safeFetchJson<CorrelationResponse>(`/api/correlation?days=${days}`, {
          signal: ctrl.signal,
        });
        if (data?.days !== days || data.stale || !data.matrix?.symbols?.length ||
            (data.matrix.benchmarkSymbol !== undefined && data.matrix.benchmarkSymbol !== 'SOL') ||
            (data.freshUntil !== undefined && (!Number.isSafeInteger(data.freshUntil) || Date.now() >= data.freshUntil))) {
          throw new Error(`No current ${days}d correlation matrix. Please reload.`);
        }
        if (!ctrl.signal.aborted) setResult({ owner: request, data, error: null });
      } catch (e) {
        if (!ctrl.signal.aborted) setResult({
          owner: request, data: null, error: e instanceof Error ? e.message : 'Correlation load failed',
        });
      }
    }, 10);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [request]);

  // A reload and a return to the same period both own a new request. Neither
  // may display an earlier result, even before the new effect has started.
  const current = result?.owner === request ? result : null;
  return {
    days: request.days,
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: !current,
    selectDays: (days: Days) => setRequest(prev => prev.days === days ? prev : { days }),
    reload: () => setRequest(prev => ({ days: prev.days })),
  };
}
