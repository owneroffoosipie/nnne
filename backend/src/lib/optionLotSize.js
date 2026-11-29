/** Spot index CFD on NFO index row — no strike/expiry. */
export function isIndexSpotOptionType(optionType) {
  return String(optionType || '').toUpperCase() === 'IDX';
}

/** FUT or IDX — leveraged, no strike required. */
export function isLeveragedNonStrikeOptionType(optionType) {
  const t = String(optionType || '').toUpperCase();
  return t === 'FUT' || t === 'IDX';
}

/** NFO index row (not MCX, not standalone future). */
export function isNfoIndexInstrument(inst) {
  if (!inst) return false;
  const isMcx = !!(inst.isMcx ?? inst.is_mcx);
  const isFuture = !!(inst.isFuture ?? inst.is_future);
  return !isMcx && !isFuture;
}

/** Resolve effective lot size: CE/PE vs FUT on NFO index rows; single lot_size elsewhere. */
export function resolveOptionInstrumentLotSize(inst, optionType) {
  if (!inst) return 1;
  const type = String(optionType || '').toUpperCase();
  const isMcx = !!(inst.isMcx ?? inst.is_mcx);
  const isFutureRow = !!(inst.isFuture ?? inst.is_future);

  if (isMcx || isFutureRow) {
    return Number(inst.lotSize ?? inst.lot_size) || 1;
  }

  if (type === 'FUT' || type === 'IDX') {
    return Number(inst.futureLotSize ?? inst.future_lot_size ?? inst.lotSize ?? inst.lot_size) || 1;
  }

  return Number(inst.optionLotSize ?? inst.option_lot_size ?? inst.lotSize ?? inst.lot_size) || 1;
}
