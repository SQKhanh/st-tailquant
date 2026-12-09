export type UsEquitySessionCode =
  | 'REGULAR_OPEN'
  | 'PRE_MARKET'
  | 'AFTER_HOURS'
  | 'OVERNIGHT_CLOSED'
  | 'WEEKEND_CLOSED';

export interface UsEquitySessionStatus {
  code: UsEquitySessionCode;
  label: string;
  badgeTone: 'emerald' | 'cyan' | 'amber' | 'rose';
  etTimeFormatted: string;
  riskNote: string;
}

/**
 * Compute live US NYSE/Nasdaq equity market session from Eastern Time (America/New_York).
 * Quantifies why Solana xStocks arbitrage premiums diverge on evenings & weekends.
 */
export function getUsEquitySessionStatus(now: Date = new Date()): UsEquitySessionStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const lookup = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const weekday = lookup('weekday');
  const hour = Number(lookup('hour') || 0) % 24;
  const minute = Number(lookup('minute') || 0);
  const mins = hour * 60 + minute;
  const etTimeFormatted = `${weekday} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ET`;

  if (weekday === 'Sat' || weekday === 'Sun') {
    return {
      code: 'WEEKEND_CLOSED',
      label: 'Weekend Closed — Snap-Back Risk',
      badgeTone: 'rose',
      etTimeFormatted,
      riskNote: 'NYSE/Nasdaq books closed; Solana xStocks price 24/7 with elevated Monday-open gap risk.',
    };
  }

  // Regular session: 09:30 (570m) - 16:00 (960m)
  if (mins >= 570 && mins < 960) {
    return {
      code: 'REGULAR_OPEN',
      label: 'NYSE/Nasdaq Open',
      badgeTone: 'emerald',
      etTimeFormatted,
      riskNote: 'Primary US cash equities open; APs & market makers actively tighten Solana xStocks spreads.',
    };
  }

  // Pre-market: 04:00 (240m) - 09:30 (570m)
  if (mins >= 240 && mins < 570) {
    return {
      code: 'PRE_MARKET',
      label: 'Pre-Market Session',
      badgeTone: 'cyan',
      etTimeFormatted,
      riskNote: 'Thin pre-market US ECN books; Solana xStocks often lead overnight earnings moves.',
    };
  }

  // After-hours: 16:00 (960m) - 20:00 (1200m)
  if (mins >= 960 && mins < 1200) {
    return {
      code: 'AFTER_HOURS',
      label: 'After-Hours Session',
      badgeTone: 'amber',
      etTimeFormatted,
      riskNote: 'Extended US session; wider spreads between primary equity close and Solana DEX fills.',
    };
  }

  return {
    code: 'OVERNIGHT_CLOSED',
    label: 'Overnight Closed — Gap Risk',
    badgeTone: 'amber',
    etTimeFormatted,
    riskNote: 'US primary exchanges closed overnight; watch bps spread against last NYSE close.',
  };
}
