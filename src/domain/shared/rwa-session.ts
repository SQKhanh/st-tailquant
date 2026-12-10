export interface UsEquitySessionStatus {
  code: 'REGULAR_OPEN' | 'PRE_MARKET' | 'AFTER_HOURS' | 'OVERNIGHT_CLOSED' | 'WEEKEND_CLOSED' | 'HOLIDAY_CLOSED';
  label: string;
  etTimeFormatted: string;
  isPrimaryTradFiOpen: boolean;
  riskNote: string;
  badgeTone: 'emerald' | 'cyan' | 'amber' | 'rose';
}

const US_MARKET_HOLIDAYS_2026: Record<string, string> = {
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': "Presidents' Day",
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth National Independence Day',
  '2026-07-03': 'Independence Day (Observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',
};

export function getUsEquitySessionStatus(now: Date = new Date()): UsEquitySessionStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const firstTwoDigit = String(1).padStart(2, '0');
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || firstTwoDigit;
  const day = parts.find((p) => p.type === 'day')?.value || firstTwoDigit;
  const etDateStr = `${year}-${month}-${day}`;

  const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  let hour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  if (hour === 24) hour = 0;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const mins = hour * 60 + minute;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const etTimeFormatted = `${weekday} ${hh}:${mm} ET`;

  const holidayName = US_MARKET_HOLIDAYS_2026[etDateStr];
  if (holidayName) {
    return {
      code: 'HOLIDAY_CLOSED',
      label: `NYSE/Nasdaq Closed (${holidayName})`,
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote:
        'US cash equities closed for federal holiday: Solana DEX vs CoinGecko Global Index spreads carry holiday gap risk.',
      badgeTone: 'rose',
    };
  }

  if (weekday === 'Sat' || weekday === 'Sun') {
    return {
      code: 'WEEKEND_CLOSED',
      label: 'US Market Closed (Weekend)',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote:
        'NYSE/Nasdaq closed for weekend: Solana xStocks reflect continuous DEX discovery vs CoinGecko Global Index with Monday-open gap risk.',
      badgeTone: 'rose',
    };
  }

  if (mins >= 9 * 60 + 30 && mins < 16 * 60) {
    return {
      code: 'REGULAR_OPEN',
      label: 'NYSE/Nasdaq Open',
      etTimeFormatted,
      isPrimaryTradFiOpen: true,
      riskNote: 'Primary US equity cash session is open; spreads track CoinGecko Global Index.',
      badgeTone: 'emerald',
    };
  }

  if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
    return {
      code: 'PRE_MARKET',
      label: 'US Pre-Market Session',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote: 'Extended US pre-market hours: thinner reference liquidity vs CoinGecko Global Index.',
      badgeTone: 'cyan',
    };
  }

  if (mins >= 16 * 60 && mins < 20 * 60) {
    return {
      code: 'AFTER_HOURS',
      label: 'US After-Hours Session',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote: 'Primary NYSE/Nasdaq bell closed; extended quotes may diverge vs Solana DEX pools.',
      badgeTone: 'amber',
    };
  }

  return {
    code: 'OVERNIGHT_CLOSED',
    label: 'US Overnight / Extended',
    etTimeFormatted,
    isPrimaryTradFiOpen: false,
    riskNote: 'Overnight US session: compare Solana DEX fill depth carefully against CoinGecko Global Index.',
    badgeTone: 'amber',
  };
}
