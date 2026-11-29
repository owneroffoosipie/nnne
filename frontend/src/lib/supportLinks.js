/** Build usable URLs from admin support_* app_settings values */

export function telegramHref(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  const u = s.replace(/^@/, "").replace(/^t\.me\//i, "");
  if (!u) return null;
  return `https://t.me/${u}`;
}

export function whatsappHref(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

export function phoneHref(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const cleaned = s.replace(/[^\d+]/g, "");
  return cleaned ? `tel:${cleaned}` : null;
}

export function emailHref(raw) {
  const s = String(raw ?? "").trim();
  if (!s || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return null;
  return `mailto:${s}`;
}

/** @param {Record<string, string>} settings — app settings with support_* keys */
export function getSupportChannels(settings) {
  const out = [];
  const tg = telegramHref(settings?.support_telegram);
  if (tg) {
    out.push({
      id: "telegram",
      label: "Telegram",
      href: tg,
      hint: String(settings.support_telegram).trim(),
      external: true,
    });
  }
  const wa = whatsappHref(settings?.support_whatsapp);
  if (wa) {
    out.push({
      id: "whatsapp",
      label: "WhatsApp",
      href: wa,
      hint: String(settings.support_whatsapp).trim(),
      external: true,
    });
  }
  const ph = phoneHref(settings?.support_phone);
  if (ph) {
    out.push({
      id: "phone",
      label: "Call us",
      href: ph,
      hint: String(settings.support_phone).trim(),
      external: false,
    });
  }
  const em = emailHref(settings?.support_email);
  if (em) {
    const addr = String(settings.support_email).trim();
    out.push({
      id: "email",
      label: "Email",
      href: em,
      hint: addr,
      external: false,
    });
  }
  return out;
}
