/**
 * Renflair SMS OTP — https://sms.renflair.in/V1.php?API=&PHONE=&OTP=
 */
export async function sendRenflairOtp({ apiKey, phone, otp }) {
  if (!apiKey) {
    return { ok: false, error: 'SMS API key is not configured' };
  }
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length !== 10) {
    return { ok: false, error: 'Invalid phone number' };
  }

  const url = new URL('https://sms.renflair.in/V1.php');
  url.searchParams.set('API', apiKey);
  url.searchParams.set('PHONE', digits);
  url.searchParams.set('OTP', String(otp));

  try {
    const res = await fetch(url.toString(), { method: 'GET' });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text?.slice(0, 200) };
    }
    if (!res.ok) {
      return { ok: false, error: data?.message || data?.error || `SMS gateway error (${res.status})`, data };
    }
    const success =
      data?.status === true ||
      data?.status === 'success' ||
      data?.success === true ||
      /success/i.test(String(data?.message || ''));
    if (!success && data?.status === false) {
      return { ok: false, error: data?.message || 'SMS send failed', data };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err?.message || 'SMS request failed' };
  }
}