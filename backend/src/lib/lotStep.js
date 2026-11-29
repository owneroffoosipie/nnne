/** Lots trade in 0.1 increments; share quantity must be a whole number. */
export const LOT_STEP = 0.1;

export function parseLots(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return n;
}

export function snapLotsToStep(value, step = LOT_STEP) {
  const n = parseLots(value);
  if (n <= 0) return step;
  const snapped = Math.round(n / step) * step;
  const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(Math.max(step, snapped).toFixed(decimals));
}

export function isValidLotStep(value, step = LOT_STEP) {
  const n = parseLots(value);
  if (n <= 0) return false;
  return Math.abs(n - snapLotsToStep(n, step)) < 1e-6;
}

/** Minimum lots to open a new position (defaults to 0.1 step). */
export function resolveMinOpenLots(instMinLots) {
  const n = Number(instMinLots);
  if (Number.isFinite(n) && n > 0) return Math.max(LOT_STEP, snapLotsToStep(n));
  return LOT_STEP;
}

export function assertValidLots(lots, { step = LOT_STEP, min = step, label = 'quantity' } = {}) {
  const n = parseLots(lots);
  if (n <= 0) {
    throw Object.assign(new Error('lots must be a positive number'), { status: 400 });
  }
  if (!isValidLotStep(n, step)) {
    throw Object.assign(new Error(`lots must be in increments of ${step} (e.g. 0.1, 0.2, 1.0)`), { status: 400 });
  }
  if (min > 0 && n < min - 1e-6) {
    throw Object.assign(new Error(`Minimum ${label} is ${min} lots`), { status: 400 });
  }
  return n;
}

/** Close / exit / reduce — always allow down to one lot step (0.1). */
export function assertValidLotsForClose(lots) {
  return assertValidLots(lots, { min: LOT_STEP, label: 'exit quantity' });
}

export function parseIntegerQty(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return 0;
  return n;
}

export function assertValidIntegerQty(quantity, { min = 1 } = {}) {
  const q = parseIntegerQty(quantity);
  if (q <= 0) {
    throw Object.assign(new Error('quantity must be a positive integer'), { status: 400 });
  }
  if (q < min) {
    throw Object.assign(new Error(`Minimum buy quantity is ${min} shares`), { status: 400 });
  }
  return q;
}
