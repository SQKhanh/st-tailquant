export interface UsEquitySessionStatus {
  code: 'REGULAR_OPEN' | 'PRE_MARKET' | 'AFTER_HOURS' | 'OVERNIGHT_CLOSED' | 'WEEKEND_CLOSED';
  label: string;
  etTimeFormatted: string;
  isPrimaryTradFiOpen: boolean;
  riskNote: string;
  badgeTone: 'emerald' | 'cyan' | 'amber' | 'rose';
}

export function getUsEquitySessionStatus(now: Date = new Date()): UsEquitySessionStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  let hour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  if (hour === 24) hour = 0;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const mins = hour * 60 + minute;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const etTimeFormatted = `${weekday} ${hh}:${mm} ET`;

  if (weekday === 'Sat' || weekday === 'Sun') {
    return {
      code: 'WEEKEND_CLOSED',
      label: 'US Market Closed (Weekend)',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote:
        'NYSE/Nasdaq closed for weekend: Solana xStocks reflect 24/7 DEX price discovery with Monday-open gap risk.',
      badgeTone: 'rose',
    };
  }

  if (mins >= 9 * 60 + 30 && mins < 16 * 60) {
    return {
      code: 'REGULAR_OPEN',
      label: 'NYSE/Nasdaq Open',
      etTimeFormatted,
      isPrimaryTradFiOpen: true,
      riskNote: 'Primary US equity cash market is open; Solana RWA basis tightly arbitraged.',
      badgeTone: 'emerald',
    };
  }

  if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
    return {
      code: 'PRE_MARKET',
      label: 'US Pre-Market Session',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote: 'Extended US pre-market hours: thinner TradFi primary reference liquidity.',
      badgeTone: 'cyan',
    };
  }

  if (mins >= 16 * 60 && mins < 20 * 60) {
    return {
      code: 'AFTER_HOURS',
      label: 'US After-Hours Session',
      etTimeFormatted,
      isPrimaryTradFiOpen: false,
      riskNote: 'Primary NYSE/Nasdaq bell closed; extended session quotes may widen vs onchain DEX.',
      badgeTone: 'amber',
    };
  }

  return {
    code: 'OVERNIGHT_CLOSED',
    label: 'US Overnight / Extended',
    etTimeFormatted,
    isPrimaryTradFiOpen: false,
    riskNote: 'Overnight US equity session: watch oracle-to-DEX premium/discount dislocations.',
    badgeTone: 'amber',
  };
}
