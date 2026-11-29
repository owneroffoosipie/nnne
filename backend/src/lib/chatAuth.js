import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

/**
 * @returns {{ role: 'user'|'admin'|'distributor', id: number, email?: string, code?: string } | null}
 */
export function verifyChatJwt(token) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);

    if (payload.role === 'distributor' && (payload.distributorId || payload.userId)) {
      return {
        role: 'distributor',
        id: Number(payload.distributorId || payload.userId),
        email: payload.email,
        code: payload.code,
      };
    }

    if (payload.userId) {
      const id = Number(payload.userId);
      if (!id) return null;
      if (payload.role === 'admin' || payload.role === 'super_admin' || payload.role === 'sales' || payload.role === 'rm') {
        return { role: 'admin', id, email: payload.email };
      }
      return { role: 'user', id, email: payload.email };
    }

    return null;
  } catch {
    return null;
  }
}

/** Map JWT identity to chat participant for the given portal. */
export function toChatParticipant(identity, portal = 'user') {
  if (!identity) return null;
  const p = String(portal || 'user').toLowerCase();

  if (p === 'distributor') {
    return identity.role === 'distributor' ? identity : null;
  }
  if (p === 'admin') {
    return identity.role === 'admin' ? identity : null;
  }
  // User app portal — staff/admin/distributor accounts can also chat as themselves
  if (identity.role === 'admin' || identity.role === 'user' || identity.role === 'distributor') {
    return { role: 'user', id: identity.id, email: identity.email };
  }
  return null;
}

export function chatIdentityFromRequest(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  return verifyChatJwt(token);
}
