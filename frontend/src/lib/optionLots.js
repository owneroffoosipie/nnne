export const OPTION_LOT_STEP = 0.1;

/** Minimum lots to open a new position (defaults to 0.1). */
export function resolveMinOpenLots(instMinLots) {
  const n = Number(instMinLots);
  if (Number.isFinite(n) && n > 0) return Math.max(OPTION_LOT_STEP, snapToLotStep(n));
  return OPTION_LOT_STEP;
}

export function parseOptionLots(value) {
  const n = parseFloat(value);
  if (value == null || String(value).trim() === "" || Number.isNaN(n)) return 0;
  return n;
}

export function snapToLotStep(value, step = OPTION_LOT_STEP) {
  const n = parseOptionLots(value);
  if (n <= 0) return step;
  const snapped = Math.round(n / step) * step;
  const decimals = String(step).includes(".") ? String(step).split(".")[1].length : 0;
  return Number(Math.max(step, snapped).toFixed(decimals));
}

export function isValidLotStep(value, step = OPTION_LOT_STEP) {
  const n = parseOptionLots(value);
  if (n <= 0) return false;
  return Math.abs(n - snapToLotStep(n, step)) < 1e-6;
}

/** Allow typing lots with at most one decimal place (0.1 step). */
export function isAllowedLotInput(val) {
  return val === "" || /^\d*(\.\d{0,1})?$/.test(val);
}

export function parseIntegerQty(value) {
  const n = parseInt(String(value ?? "").trim(), 10);
  return Number.isNaN(n) ? 0 : n;
}

export function isAllowedQtyInput(val) {
  return val === "" || /^\d+$/.test(val);
}

export function lotsToIntegerQty(lots, lotSize) {
  const l = snapToLotStep(lots);
  return Math.round(l * lotSize);
}

export function integerQtyToLots(qty, lotSize) {
  const q = parseIntegerQty(qty);
  if (q <= 0 || lotSize <= 0) return OPTION_LOT_STEP;
  return snapToLotStep(q / lotSize);
}

export function isPositiveOptionLots(value) {
  return isValidLotStep(value);
}

export function clampOptionLots(value, max) {
  let n = snapToLotStep(value);
  if (n <= 0) return OPTION_LOT_STEP;
  if (max != null && n > max) n = snapToLotStep(max);
  return n;
}

export function formatOptionLots(value) {
  const n = snapToLotStep(value);
  if (n <= 0) return String(OPTION_LOT_STEP);
  return String(n);
}

export function lotsWithinMax(lots, max) {
  const n = parseOptionLots(lots);
  return isValidLotStep(n) && n > 0 && n <= max + 1e-6;
}

export const LOT_STEP_ERROR = `Lots must be in 0.1 steps (e.g. 0.1, 0.2, 1.0 — not 0.15)`;
export const QTY_INTEGER_ERROR = "Quantity must be a whole number (no decimals)";

/** NFO index row (not MCX, not standalone future). */
export function isNfoIndexInstrument(inst) {
  if (!inst) return false;
  const isMcx = !!(inst.isMcx ?? inst.is_mcx);
  const isFuture = !!(inst.isFuture ?? inst.is_future);
  return !isMcx && !isFuture;
}

/** CE/PE vs FUT lot size on NFO indices; single lot_size for MCX/futures. */
export function resolveInstrumentLotSize(inst, optionType) {
  if (!inst) return 1;
  const type = String(optionType || "").toUpperCase();
  const isMcx = !!(inst.isMcx ?? inst.is_mcx);
  const isFutureRow = !!(inst.isFuture ?? inst.is_future);

  if (isMcx || isFutureRow) {
    return Number(inst.lotSize ?? inst.lot_size) || 1;
  }

  if (type === "FUT") {
    return Number(inst.futureLotSize ?? inst.future_lot_size ?? inst.lotSize ?? inst.lot_size) || 1;
  }

  return Number(inst.optionLotSize ?? inst.option_lot_size ?? inst.lotSize ?? inst.lot_size) || 1;
}
