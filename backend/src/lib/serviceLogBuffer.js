const MAX_LOGS = 250;

/** @type {Array<{ id: number, ts: string, service: string, level: string, message: string, meta?: object }>} */
const logs = [];
let nextId = 1;

/**
 * @param {string} service
 * @param {'info'|'warn'|'error'} level
 * @param {string} message
 * @param {object} [meta]
 */
export function pushServiceLog(service, level, message, meta) {
  const text = String(message || '').trim();
  if (!text) return;

  const entry = {
    id: nextId++,
    ts: new Date().toISOString(),
    service: String(service || 'system'),
    level: level || 'info',
    message: text.slice(0, 2000),
    ...(meta && typeof meta === 'object' ? { meta } : {}),
  };

  logs.unshift(entry);
  if (logs.length > MAX_LOGS) logs.length = MAX_LOGS;

  const prefix = `[${entry.service}]`;
  if (level === 'error') console.error(prefix, text);
  else if (level === 'warn') console.warn(prefix, text);
}

export function getServiceLogs(limit = 100) {
  const n = Math.min(Math.max(Number(limit) || 100, 1), MAX_LOGS);
  return logs.slice(0, n);
}

export function clearServiceLogs() {
  logs.length = 0;
}
