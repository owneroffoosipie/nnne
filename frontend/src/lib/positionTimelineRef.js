/** Map admin position panel kinds to transaction_log ref_type values. */
export function refTypeForPanelKind(kind) {
  const map = {
    option: "option_position",
    stock: "stock_position",
    crypto: "crypto_position",
    international: "international_position",
    us_stock: "us_stock_position",
  };
  return map[String(kind || "").toLowerCase()] || null;
}
