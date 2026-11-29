/** UI interval key → Kite historical interval */
export const KITE_INTERVAL_MAP = {
  1: 'minute',
  5: '5minute',
  15: '15minute',
  60: '60minute',
  D: 'day',
};

export const INTERVAL_MINUTES = {
  1: 1,
  5: 5,
  15: 15,
  60: 60,
  D: 1440,
};

export const SUPPORTED_INTERVALS = ['1', '5', '15', '60', 'D'];

export function parseInterval(interval) {
  const key = interval === 'D' ? 'D' : String(parseInt(interval, 10));
  if (!SUPPORTED_INTERVALS.includes(key)) return null;
  return key;
}

function istParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** yyyy-mm-dd hh:mm:ss in IST for Kite API */
export function formatKiteDateTime(date) {
  const p = istParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Today 9:30 AM IST — chart session start per app market settings */
export function getTodaySessionStart() {
  const p = istParts(new Date());
  return new Date(`${p.year}-${p.month}-${p.day}T09:30:00+05:30`);
}

/** Unix seconds (UTC) for candle bucket start in IST */
export function getBarTimeSeconds(tsMs, intervalKey) {
  const minutes = INTERVAL_MINUTES[intervalKey];
  if (!minutes) return Math.floor(tsMs / 1000);

  if (intervalKey === 'D') {
    const p = istParts(new Date(tsMs));
    return Math.floor(new Date(`${p.year}-${p.month}-${p.day}T00:00:00+05:30`).getTime() / 1000);
  }

  const p = istParts(new Date(tsMs));
  const totalMin = parseInt(p.hour, 10) * 60 + parseInt(p.minute, 10);
  const alignedMin = Math.floor(totalMin / minutes) * minutes;
  const ah = String(Math.floor(alignedMin / 60)).padStart(2, '0');
  const am = String(alignedMin % 60).padStart(2, '0');
  const iso = `${p.year}-${p.month}-${p.day}T${ah}:${am}:00+05:30`;
  return Math.floor(new Date(iso).getTime() / 1000);
}

export function kiteCandleToBar(candle) {
  const t = Math.floor(new Date(candle.date).getTime() / 1000);
  return {
    time: t,
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: candle.volume != null ? Number(candle.volume) : undefined,
  };
}
