/** Append standardized margin-release text to close transaction descriptions. */
export function marginReleasedSuffix(marginRelease, currency = '₹') {
  const n = Number(marginRelease);
  if (!Number.isFinite(n) || n <= 0) return '';
  const sym = currency === '$' ? '$' : '₹';
  return ` Margin released: ${sym}${n.toFixed(2)}.`;
}
