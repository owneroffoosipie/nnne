/**
 * Mask a phone number for staff (Sales / RM): keep a few start + end digits.
 * Example: 9876543210 → 987****210
 */
export function maskPhone(phone) {
  if (phone == null) return phone;
  const raw = String(phone).trim();
  if (!raw) return raw;

  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '****';

  if (digits.length <= 4) {
    return `${'*'.repeat(Math.max(digits.length - 1, 1))}${digits.slice(-1)}`;
  }
  if (digits.length <= 7) {
    const start = digits.slice(0, 2);
    const end = digits.slice(-2);
    return `${hasPlus ? '+' : ''}${start}${'*'.repeat(digits.length - 4)}${end}`;
  }

  const start = digits.slice(0, 3);
  const end = digits.slice(-3);
  const midLen = Math.max(digits.length - 6, 3);
  return `${hasPlus ? '+' : ''}${start}${'*'.repeat(midLen)}${end}`;
}

export function withMaskedPhone(row, keys = ['phone', 'userPhone', 'participantPhone']) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  for (const key of keys) {
    if (out[key] != null && out[key] !== '') {
      out[key] = maskPhone(out[key]);
    }
  }
  return out;
}
