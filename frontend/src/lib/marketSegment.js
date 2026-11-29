/** True when instrument is MCX (commodity) options. */
export function isMcxInstrument(instrument) {
  if (!instrument) return false;
  return !!(
    instrument.is_mcx
    || instrument.isMcx
    || String(instrument.instrumentType || "").toLowerCase() === "mcx"
    || String(instrument.segment || "").toUpperCase() === "MCX"
  );
}

export function marketSegmentForInstrument(instrument) {
  return isMcxInstrument(instrument) ? "mcx" : "equity";
}
