/**
 * Track one current IP per user; flag when ≥2 non-exempt `user` accounts
 * share the same public IP (matched on last_ip OR signup_ip).
 *
 * - Temporary clear: ip_flagged=0 + remember cleared IP (no re-flag while still on that IP)
 * - Permanent clear: ip_flag_exempt=1 (never auto-flag again)
 */
import { query } from '../db/index.js';

/** In-memory cache to skip redundant last_ip UPDATEs (flagging still runs). */
const lastKnownIp = new Map();

export function normalizeIp(ip) {
  if (!ip) return null;
  let v = String(ip).replace(/^::ffff:/i, '').trim().toLowerCase();
  if (v === '::1' || v === 'localhost') v = '127.0.0.1';
  return v.slice(0, 45) || null;
}

/** True for LAN / loopback addresses — not the user's public internet IP. */
export function isPrivateIp(ip) {
  const v = normalizeIp(ip);
  if (!v) return true;
  if (v === '127.0.0.1') return true;
  if (v.startsWith('10.')) return true;
  if (v.startsWith('192.168.')) return true;
  if (v.startsWith('169.254.')) return true;
  if (v.startsWith('172.')) {
    const second = Number(v.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (v.includes(':')) {
    if (v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd')) return true;
  }
  return false;
}

function pickBestClientIp(candidates) {
  for (const raw of candidates) {
    const ip = normalizeIp(raw);
    if (ip && !isIgnorableIp(ip) && !isPrivateIp(ip)) return ip;
  }
  for (const raw of candidates) {
    const ip = normalizeIp(raw);
    if (ip && !isIgnorableIp(ip)) return ip;
  }
  return null;
}

/**
 * Public internet IP seen by the server (WAN / ISP exit IP).
 */
export function getClientIp(req) {
  if (!req) return null;

  const candidates = [];
  if (req.ip) candidates.push(req.ip);

  const realIp = req.headers?.['x-real-ip'];
  if (realIp) candidates.push(String(realIp));

  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    forwarded.split(',').forEach((part) => candidates.push(part.trim()));
  } else if (Array.isArray(forwarded)) {
    forwarded.forEach((part) => {
      String(part).split(',').forEach((p) => candidates.push(p.trim()));
    });
  }

  candidates.push(req.socket?.remoteAddress);
  candidates.push(req.connection?.remoteAddress);

  return pickBestClientIp(candidates);
}

/** Validate a client-reported public IP (from automatic browser lookup). */
export function parsePublicIpHint(value) {
  const ip = normalizeIp(value);
  if (!ip || isIgnorableIp(ip) || isPrivateIp(ip)) return null;
  return ip;
}

/**
 * Best public internet IP: prefer what the server sees from the connection/proxy,
 * else use validated client-reported WAN IP (needed when server only sees 127.0.0.1 in dev).
 */
export function resolveInternetIp(req, hintedPublicIp = null) {
  const serverIp = getClientIp(req);
  if (serverIp && !isPrivateIp(serverIp)) return serverIp;
  const hint = parsePublicIpHint(hintedPublicIp);
  if (hint) return hint;
  return serverIp && !isIgnorableIp(serverIp) ? serverIp : null;
}

export function isIgnorableIp(ip) {
  if (!ip) return true;
  const v = String(ip).toLowerCase();
  if (v === 'unknown' || v === 'null' || v === '0.0.0.0') return true;
  return false;
}

export function scheduleUserIpTrack(req) {
  const userId = req?.userId;
  if (!userId) return;
  // Admin "login as" must not stamp the admin's IP onto client accounts
  if (req?.impersonation) return;
  // Prefer public IP; avoid overwriting a good last_ip with LAN/proxy later
  const ip = resolveInternetIp(req, null);
  setImmediate(() => {
    trackUserIp(userId, ip).catch((err) => {
      if (err?.code !== 'ER_BAD_FIELD_ERROR' && err?.code !== 'ER_NO_SUCH_TABLE') {
        console.error('[userIp] track failed:', err?.message || err);
      }
    });
  });
}

async function upsertUserIpSession(userId, ip) {
  const rows = await query(
    'SELECT id FROM user_ip_sessions WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (rows?.[0]) {
    await query('UPDATE user_ip_sessions SET ip = ? WHERE user_id = ?', [ip, userId]);
  } else {
    await query('INSERT INTO user_ip_sessions (user_id, ip) VALUES (?, ?)', [userId, ip]).catch(() => {});
  }
}

export async function trackUserIp(userId, ip) {
  const uid = Number(userId);
  const normalizedIp = normalizeIp(ip);
  if (!uid || !normalizedIp || isIgnorableIp(normalizedIp)) return null;

  try {
    const rows = await query(
      `SELECT last_ip AS lastIp, signup_ip AS signupIp, ip_flag_cleared_ip AS clearedIp
       FROM users WHERE id = ? LIMIT 1`,
      [uid]
    );
    const user = rows?.[0];
    if (!user) return null;

    const prevIp = user.lastIp ? normalizeIp(user.lastIp) : null;
    const signupIp = user.signupIp ? normalizeIp(user.signupIp) : null;

    // Never replace a public last_ip with a private/LAN address from later API calls
    if (isPrivateIp(normalizedIp) && prevIp && !isPrivateIp(prevIp)) {
      await flagUsersSharingIp(prevIp);
      if (signupIp && signupIp !== prevIp) await flagUsersSharingIp(signupIp);
      return { ip: prevIp, prevIp, skipped: 'private_overwrite' };
    }

    if (prevIp === normalizedIp) {
      lastKnownIp.set(uid, normalizedIp);
      // Still re-evaluate flags (fixes race: 2nd signup finished after 1st skipped flagging)
      await flagUsersSharingIp(normalizedIp);
      if (signupIp && signupIp !== normalizedIp) await flagUsersSharingIp(signupIp);
      return { ip: normalizedIp, prevIp, unchanged: true };
    }

    // Memory short-circuit only after we know DB also matches (above)
    if (lastKnownIp.get(uid) === normalizedIp && prevIp === normalizedIp) {
      await flagUsersSharingIp(normalizedIp);
      return { ip: normalizedIp, prevIp, unchanged: true };
    }

    const clearDismiss = user.clearedIp && normalizeIp(user.clearedIp) !== normalizedIp
      ? ', ip_flag_cleared_ip = NULL'
      : '';

    await query(
      `UPDATE users SET last_ip = ?, last_ip_at = CURRENT_TIMESTAMP${clearDismiss} WHERE id = ?`,
      [normalizedIp, uid]
    );

    await upsertUserIpSession(uid, normalizedIp);
    lastKnownIp.set(uid, normalizedIp);

    await flagUsersSharingIp(normalizedIp);
    if (prevIp && !isIgnorableIp(prevIp) && prevIp !== normalizedIp) {
      await flagUsersSharingIp(prevIp);
    }
    if (signupIp && !isIgnorableIp(signupIp) && signupIp !== normalizedIp && signupIp !== prevIp) {
      await flagUsersSharingIp(signupIp);
    }

    return { ip: normalizedIp, prevIp };
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR' || err?.code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }
}

/**
 * Flag all non-exempt role=user accounts that share this public IP
 * via last_ip OR signup_ip.
 */
export async function flagUsersSharingIp(ip) {
  const normalizedIp = normalizeIp(ip);
  if (!normalizedIp || isIgnorableIp(normalizedIp)) return [];
  if (isPrivateIp(normalizedIp)) return [];

  let peers;
  try {
    peers = await query(
      `SELECT id,
              last_ip AS lastIp,
              signup_ip AS signupIp,
              ip_flagged AS ipFlagged,
              ip_flag_exempt AS ipFlagExempt,
              ip_flag_cleared_ip AS clearedIp
       FROM users
       WHERE role = 'user'
         AND (
           last_ip = ? OR signup_ip = ?
           OR last_ip = ? OR signup_ip = ?
         )`,
      [normalizedIp, normalizedIp, ip, String(ip).trim()]
    );
  } catch (err) {
    // signup_ip column may be missing on very old DBs
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      peers = await query(
        `SELECT id, last_ip AS lastIp, NULL AS signupIp,
                ip_flagged AS ipFlagged, ip_flag_exempt AS ipFlagExempt,
                ip_flag_cleared_ip AS clearedIp
         FROM users
         WHERE role = 'user' AND last_ip IS NOT NULL
           AND (last_ip = ? OR last_ip = ?)`,
        [normalizedIp, ip]
      );
    } else {
      throw err;
    }
  }

  const eligible = (peers || []).filter((u) => {
    if (Number(u.ipFlagExempt)) return false;
    const last = normalizeIp(u.lastIp);
    const signup = normalizeIp(u.signupIp);
    const matches = last === normalizedIp || signup === normalizedIp;
    if (!matches) return false;
    // Cleared only suppresses while still on that same IP
    if (normalizeIp(u.clearedIp) === normalizedIp) return false;
    return true;
  });

  if (eligible.length < 2) {
    const toUnflag = eligible.filter((u) => Number(u.ipFlagged)).map((u) => u.id);
    if (toUnflag.length) {
      const placeholders = toUnflag.map(() => '?').join(',');
      await query(
        `UPDATE users
         SET ip_flagged = 0, ip_flagged_at = NULL
         WHERE id IN (${placeholders}) AND ip_flag_exempt = 0`,
        toUnflag
      );
    }
    return [];
  }

  const toFlag = eligible.filter((u) => !Number(u.ipFlagged)).map((u) => u.id);
  if (!toFlag.length) return eligible.map((u) => u.id);

  const placeholders = toFlag.map(() => '?').join(',');
  await query(
    `UPDATE users
     SET ip_flagged = 1, ip_flagged_at = CURRENT_TIMESTAMP
     WHERE id IN (${placeholders}) AND ip_flag_exempt = 0`,
    toFlag
  );

  return eligible.map((u) => u.id);
}

/**
 * One-shot: scan all public IPs and (re)apply flags.
 * Useful after deploying fixes or to backfill historical multi-account IPs.
 */
export async function reconcileAllIpFlags() {
  let rows;
  try {
    rows = await query(
      `SELECT last_ip AS lastIp, signup_ip AS signupIp
       FROM users
       WHERE role = 'user'
         AND (last_ip IS NOT NULL OR signup_ip IS NOT NULL)`
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      rows = await query(
        `SELECT last_ip AS lastIp, NULL AS signupIp
         FROM users WHERE role = 'user' AND last_ip IS NOT NULL`
      );
    } else {
      throw err;
    }
  }

  const ips = new Set();
  for (const r of rows || []) {
    const a = normalizeIp(r.lastIp);
    const b = normalizeIp(r.signupIp);
    if (a && !isPrivateIp(a) && !isIgnorableIp(a)) ips.add(a);
    if (b && !isPrivateIp(b) && !isIgnorableIp(b)) ips.add(b);
  }

  let flaggedGroups = 0;
  let flaggedUsers = 0;
  for (const ip of ips) {
    const ids = await flagUsersSharingIp(ip);
    if (ids.length >= 2) {
      flaggedGroups += 1;
      flaggedUsers += ids.length;
    }
  }
  return { scannedIps: ips.size, flaggedGroups, flaggedUsers };
}

export function normalizeDeviceFp(fp) {
  if (!fp) return null;
  const v = String(fp).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (v.length < 4 || v.length > 64) return null;
  return v;
}

/**
 * Store device fingerprint + user-agent; flag when ≥2 users share the same fingerprint.
 */
export async function trackDeviceFingerprint(userId, deviceFp, userAgent = null) {
  const uid = Number(userId);
  const fp = normalizeDeviceFp(deviceFp);
  if (!uid || !fp) return null;

  const ua = userAgent ? String(userAgent).slice(0, 512) : null;
  try {
    const rows = await query(
      `SELECT signup_device_fp AS signupFp, last_device_fp AS lastFp
       FROM users WHERE id = ? LIMIT 1`,
      [uid]
    );
    const user = rows?.[0];
    if (!user) return null;

    await query(
      `UPDATE users SET
         last_device_fp = ?,
         last_user_agent = COALESCE(?, last_user_agent),
         signup_device_fp = CASE
           WHEN signup_device_fp IS NULL OR TRIM(COALESCE(signup_device_fp, '')) = '' THEN ?
           ELSE signup_device_fp END
       WHERE id = ?`,
      [fp, ua, fp, uid]
    );

    await flagUsersSharingDeviceFp(fp);
    return { fp };
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR' || err?.code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }
}

export async function flagUsersSharingDeviceFp(deviceFp) {
  const fp = normalizeDeviceFp(deviceFp);
  if (!fp) return [];

  let peers;
  try {
    peers = await query(
      `SELECT id, signup_device_fp AS signupFp, last_device_fp AS lastFp,
              ip_flagged AS ipFlagged, ip_flag_exempt AS ipFlagExempt
       FROM users
       WHERE role = 'user'
         AND (last_device_fp = ? OR signup_device_fp = ?)`,
      [fp, fp]
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') return [];
    throw err;
  }

  const eligible = (peers || []).filter((u) => {
    if (Number(u.ipFlagExempt)) return false;
    const a = normalizeDeviceFp(u.lastFp);
    const b = normalizeDeviceFp(u.signupFp);
    return a === fp || b === fp;
  });

  if (eligible.length < 2) return [];

  const toFlag = eligible.filter((u) => !Number(u.ipFlagged)).map((u) => u.id);
  if (toFlag.length) {
    const placeholders = toFlag.map(() => '?').join(',');
    await query(
      `UPDATE users
       SET ip_flagged = 1, ip_flagged_at = CURRENT_TIMESTAMP
       WHERE id IN (${placeholders}) AND ip_flag_exempt = 0`,
      toFlag
    );
  }
  return eligible.map((u) => u.id);
}

export async function clearIpFlagTemporary(userId) {
  await query(
    `UPDATE users
     SET ip_flagged = 0,
         ip_flagged_at = NULL,
         ip_flag_cleared_ip = COALESCE(last_ip, signup_ip)
     WHERE id = ?`,
    [userId]
  );
}

export async function clearIpFlagPermanent(userId) {
  await query(
    `UPDATE users
     SET ip_flagged = 0,
         ip_flagged_at = NULL,
         ip_flag_exempt = 1,
         ip_flag_cleared_ip = NULL
     WHERE id = ?`,
    [userId]
  );
}

export async function revokeIpFlagExempt(userId) {
  await query(
    `UPDATE users SET ip_flag_exempt = 0, ip_flag_cleared_ip = NULL WHERE id = ?`,
    [userId]
  );
}

export async function listUsersOnIp(ip) {
  const normalizedIp = normalizeIp(ip);
  if (!normalizedIp) return [];
  let rows;
  try {
    rows = await query(
      `SELECT id, name, email, phone, status,
              last_ip AS lastIp, last_ip_at AS lastIpAt, signup_ip AS signupIp,
              ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt,
              ip_flag_exempt AS ipFlagExempt
       FROM users
       WHERE role = 'user'
         AND (last_ip IS NOT NULL OR signup_ip IS NOT NULL)
       ORDER BY COALESCE(last_ip_at, created_at) DESC`
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      rows = await query(
        `SELECT id, name, email, phone, status,
                last_ip AS lastIp, last_ip_at AS lastIpAt, NULL AS signupIp,
                ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt,
                ip_flag_exempt AS ipFlagExempt
         FROM users
         WHERE role = 'user' AND last_ip IS NOT NULL
         ORDER BY last_ip_at DESC`
      );
    } else {
      throw err;
    }
  }
  return (rows || [])
    .filter((r) => normalizeIp(r.lastIp) === normalizedIp || normalizeIp(r.signupIp) === normalizedIp)
    .map((r) => ({
      ...r,
      lastIp: normalizeIp(r.lastIp) || normalizeIp(r.signupIp),
      ipFlagged: !!Number(r.ipFlagged),
      ipFlagExempt: !!Number(r.ipFlagExempt),
    }));
}

export async function listFlaggedIpGroups({ search } = {}) {
  let rows;
  try {
    rows = await query(
      `SELECT id, name, email, phone, role, status, kyc_status, client_id AS clientId,
              last_ip AS lastIp, last_ip_at AS lastIpAt, signup_ip AS signupIp,
              signup_state AS signupState, signup_city AS signupCity, signup_country AS signupCountry,
              signup_device_fp AS signupDeviceFp, last_device_fp AS lastDeviceFp,
              last_user_agent AS lastUserAgent,
              ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt,
              ip_flag_exempt AS ipFlagExempt,
              main_wallet_balance, loss_limit_percent,
              policy_profit_exit_hold_minutes AS policyProfitExitHoldMinutes,
              policy_profit_sl_tp_hold_minutes AS policyProfitSlTpHoldMinutes,
              created_at AS createdAt
       FROM users
       WHERE role = 'user'
         AND (
           last_ip IS NOT NULL OR signup_ip IS NOT NULL OR ip_flagged = 1
           OR last_device_fp IS NOT NULL OR signup_device_fp IS NOT NULL
         )
       ORDER BY COALESCE(last_ip_at, created_at) DESC`
    );
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      // Older schema without device columns
      try {
        rows = await query(
          `SELECT id, name, email, phone, role, status, kyc_status, client_id AS clientId,
                  last_ip AS lastIp, last_ip_at AS lastIpAt, signup_ip AS signupIp,
                  signup_state AS signupState, signup_city AS signupCity, signup_country AS signupCountry,
                  NULL AS signupDeviceFp, NULL AS lastDeviceFp, NULL AS lastUserAgent,
                  ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt,
                  ip_flag_exempt AS ipFlagExempt,
                  main_wallet_balance, loss_limit_percent,
                  policy_profit_exit_hold_minutes AS policyProfitExitHoldMinutes,
                  policy_profit_sl_tp_hold_minutes AS policyProfitSlTpHoldMinutes,
                  created_at AS createdAt
           FROM users
           WHERE role = 'user'
             AND (last_ip IS NOT NULL OR signup_ip IS NOT NULL OR ip_flagged = 1)
           ORDER BY COALESCE(last_ip_at, created_at) DESC`
        );
      } catch {
        return { groups: [], totalFlagged: 0, totalGroups: 0 };
      }
    } else {
      throw err;
    }
  }

  const mapUser = (r) => {
    const last = normalizeIp(r.lastIp);
    const signup = normalizeIp(r.signupIp);
    return {
      ...r,
      lastIp: last,
      signupIp: signup,
      signupState: r.signupState || null,
      signupCity: r.signupCity || null,
      signupCountry: r.signupCountry || null,
      signupDeviceFp: normalizeDeviceFp(r.signupDeviceFp),
      lastDeviceFp: normalizeDeviceFp(r.lastDeviceFp),
      lastUserAgent: r.lastUserAgent || null,
      ipFlagged: !!Number(r.ipFlagged),
      ipFlagExempt: !!Number(r.ipFlagExempt),
    };
  };

  const users = (rows || []).map(mapUser);
  const byIp = new Map();
  const byDevice = new Map();

  for (const user of users) {
    const ips = new Set();
    if (user.lastIp && !isPrivateIp(user.lastIp) && !isIgnorableIp(user.lastIp)) ips.add(user.lastIp);
    if (user.signupIp && !isPrivateIp(user.signupIp) && !isIgnorableIp(user.signupIp)) ips.add(user.signupIp);
    for (const ip of ips) {
      if (!byIp.has(ip)) byIp.set(ip, []);
      if (!byIp.get(ip).some((u) => u.id === user.id)) byIp.get(ip).push(user);
    }

    const fps = new Set();
    if (user.lastDeviceFp) fps.add(user.lastDeviceFp);
    if (user.signupDeviceFp) fps.add(user.signupDeviceFp);
    for (const fp of fps) {
      if (!byDevice.has(fp)) byDevice.set(fp, []);
      if (!byDevice.get(fp).some((u) => u.id === user.id)) byDevice.get(fp).push(user);
    }
  }

  const searchLower = search ? String(search).trim().toLowerCase() : '';
  const groups = [];

  const pushGroup = ({ key, type, label, users: groupUsers }) => {
    if (groupUsers.length < 2) return;
    const flaggedCount = groupUsers.filter((u) => u.ipFlagged).length;

    if (searchLower) {
      const matchesGroup =
        String(key).toLowerCase().includes(searchLower) ||
        groupUsers.some(
          (u) =>
            String(u.name || '').toLowerCase().includes(searchLower) ||
            String(u.email || '').toLowerCase().includes(searchLower) ||
            String(u.phone || '').toLowerCase().includes(searchLower) ||
            String(u.signupCity || '').toLowerCase().includes(searchLower) ||
            String(u.signupState || '').toLowerCase().includes(searchLower)
        );
      if (!matchesGroup) return;
    }

    const enriched = groupUsers.map((u) => {
      const matchReasons = [];
      if (type === 'ip') {
        if (normalizeIp(u.signupIp) === key) matchReasons.push('signup_ip');
        if (normalizeIp(u.lastIp) === key) matchReasons.push('last_ip');
      } else if (type === 'device') {
        if (normalizeDeviceFp(u.signupDeviceFp) === key) matchReasons.push('signup_device');
        if (normalizeDeviceFp(u.lastDeviceFp) === key) matchReasons.push('last_device');
      }
      return {
        ...u,
        matchReasons,
        matchedSignupIp: type === 'ip' && normalizeIp(u.signupIp) === key,
        matchedLastIp: type === 'ip' && normalizeIp(u.lastIp) === key,
        matchedDevice: type === 'device',
      };
    });

    const lastSeenMs = enriched.reduce((max, u) => {
      const t = u.lastIpAt
        ? new Date(u.lastIpAt).getTime()
        : (u.createdAt ? new Date(u.createdAt).getTime() : 0);
      return t > max ? t : max;
    }, 0);

    groups.push({
      ip: type === 'ip' ? key : null,
      deviceFp: type === 'device' ? key : null,
      key: `${type}:${key}`,
      type,
      label,
      userCount: enriched.length,
      flaggedCount: flaggedCount || enriched.length,
      lastSeenAt: lastSeenMs ? new Date(lastSeenMs).toISOString() : null,
      users: enriched.sort(
        (a, b) =>
          new Date(b.lastIpAt || b.createdAt || 0).getTime() -
          new Date(a.lastIpAt || a.createdAt || 0).getTime()
      ),
    });
  };

  for (const [ip, list] of byIp) {
    pushGroup({ key: ip, type: 'ip', label: ip, users: list });
  }
  for (const [fp, list] of byDevice) {
    pushGroup({ key: fp, type: 'device', label: `Device ${fp}`, users: list });
  }

  groups.sort((a, b) => {
    const ta = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
    const tb = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
    return tb - ta;
  });

  const totalFlagged = groups.reduce((sum, g) => sum + g.flaggedCount, 0);
  return { groups, totalFlagged, totalGroups: groups.length };
}
