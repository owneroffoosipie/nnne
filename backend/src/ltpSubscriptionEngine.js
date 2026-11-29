/**
 * LTP Socket.IO room subscriptions — emit ticks only to clients watching each token.
 */

let io = null;

export function ltpRoom(token) {
  const s = String(token);
  if (s.startsWith('crypto:')) return `ltp:${s}`;
  return `ltp:${Number(token)}`;
}

export function cryptoLtpRoom(symbol) {
  const sym = String(symbol || '').toUpperCase();
  return `ltp:crypto:${sym}`;
}

export function internationalLtpRoom(token) {
  const s = String(token || '');
  if (!/^(forex|comex|indices|stocks):/i.test(s)) return null;
  return `ltp:${s.toLowerCase()}`;
}

export function initLtpSubscriptionEngine(socketIo) {
  io = socketIo;
}

function normalizeInternationalTokens(tokens) {
  const out = new Set();
  if (!Array.isArray(tokens)) return [];
  for (const raw of tokens) {
    const s = String(raw || '').trim();
    if (/^(forex|comex|indices|stocks):/i.test(s)) out.add(s.toLowerCase());
  }
  return [...out];
}

function normalizeNumericTokens(tokens) {
  if (!Array.isArray(tokens)) return [];
  const out = new Set();
  for (const raw of tokens) {
    const s = String(raw);
    if (s.startsWith('crypto:') || /^(forex|comex|indices|stocks):/i.test(s)) continue;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) out.add(n);
  }
  return [...out];
}

function normalizeCryptoTokens(tokens, cryptoSymbols) {
  const out = new Set();
  if (Array.isArray(cryptoSymbols)) {
    for (const raw of cryptoSymbols) {
      const sym = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (sym) out.add(sym);
    }
  }
  if (Array.isArray(tokens)) {
    for (const raw of tokens) {
      const s = String(raw);
      if (s.startsWith('crypto:')) {
        const sym = s.slice(7).toUpperCase();
        if (sym) out.add(sym);
      }
    }
  }
  return [...out];
}

/** Replace this socket's LTP token subscriptions. */
export function setLtpSubscriptions(socket, payload) {
  const tokens = payload?.tokens ?? payload;
  const nextNumeric = new Set(normalizeNumericTokens(tokens));
  const nextCrypto = new Set(normalizeCryptoTokens(tokens, payload?.cryptoSymbols));
  const nextIntl = new Set(normalizeInternationalTokens(tokens));

  const prevNumeric = socket.data.ltpTokens || new Set();
  const prevCrypto = socket.data.ltpCrypto || new Set();
  const prevIntl = socket.data.ltpInternational || new Set();

  for (const t of prevNumeric) {
    if (!nextNumeric.has(t)) socket.leave(ltpRoom(t));
  }
  for (const t of nextNumeric) {
    if (!prevNumeric.has(t)) socket.join(ltpRoom(t));
  }

  for (const sym of prevCrypto) {
    if (!nextCrypto.has(sym)) socket.leave(cryptoLtpRoom(sym));
  }
  for (const sym of nextCrypto) {
    if (!prevCrypto.has(sym)) socket.join(cryptoLtpRoom(sym));
  }

  for (const tok of prevIntl) {
    if (!nextIntl.has(tok)) {
      const room = internationalLtpRoom(tok);
      if (room) socket.leave(room);
    }
  }
  for (const tok of nextIntl) {
    if (!prevIntl.has(tok)) {
      const room = internationalLtpRoom(tok);
      if (room) socket.join(room);
    }
  }

  socket.data.ltpTokens = nextNumeric;
  socket.data.ltpCrypto = nextCrypto;
  socket.data.ltpInternational = nextIntl;

  const newlyJoined = {
    numeric: [...nextNumeric].filter((t) => !prevNumeric.has(t)),
    crypto: [...nextCrypto].filter((sym) => !prevCrypto.has(sym)),
    international: [...nextIntl].filter((tok) => !prevIntl.has(tok)),
  };

  return { ok: true, count: nextNumeric.size + nextCrypto.size + nextIntl.size, newlyJoined };
}

/** Union of numeric Kite tokens all clients are subscribed to. */
export function getUnionSubscribedNumericTokens(socketIo) {
  const union = new Set();
  if (!socketIo) return [];
  for (const sock of socketIo.sockets.sockets.values()) {
    for (const t of sock.data.ltpTokens || []) {
      const n = Number(t);
      if (Number.isFinite(n) && n > 0) union.add(n);
    }
  }
  return [...union];
}

export function unsubscribeAllLtpForSocket(socket) {
  const prevNumeric = socket.data.ltpTokens || new Set();
  const prevCrypto = socket.data.ltpCrypto || new Set();
  const prevIntl = socket.data.ltpInternational || new Set();
  for (const t of prevNumeric) socket.leave(ltpRoom(t));
  for (const sym of prevCrypto) socket.leave(cryptoLtpRoom(sym));
  for (const tok of prevIntl) {
    const room = internationalLtpRoom(tok);
    if (room) socket.leave(room);
  }
  socket.data.ltpTokens = new Set();
  socket.data.ltpCrypto = new Set();
  socket.data.ltpInternational = new Set();
}

/** Emit a tick only to sockets subscribed to this instrument token. */
export function emitLtpTick(payload) {
  if (!io || !payload) return;
  const token = Number(payload.instrument_token);
  if (!Number.isFinite(token) || token <= 0) return;

  const room = ltpRoom(token);
  const roomSet = io.sockets.adapter.rooms.get(room);
  if (!roomSet || roomSet.size === 0) return;

  io.to(room).emit('tick', payload);
}

export function emitCryptoLtpTick(payload) {
  if (!io || !payload) return;
  const sym = String(payload.symbol || '').toUpperCase();
  if (!sym) return;

  const room = cryptoLtpRoom(sym);
  const roomSet = io.sockets.adapter.rooms.get(room);
  if (!roomSet || roomSet.size === 0) return;

  io.to(room).emit('tick', {
    instrument_token: payload.instrument_token || `crypto:${sym}`,
    ltp: payload.ltp,
    bid: payload.bid ?? null,
    ask: payload.ask ?? null,
    bid_qty: payload.bid_qty ?? null,
    ask_qty: payload.ask_qty ?? null,
    change: payload.change ?? null,
    ohlc: payload.ohlc ?? null,
    symbol: sym,
    source: 'crypto',
  });
}

export function emitInternationalLtpTick(payload) {
  if (!io || !payload) return;
  const token = String(payload.instrument_token || '').toLowerCase();
  if (!token) return;

  const room = internationalLtpRoom(token);
  if (!room) return;
  const roomSet = io.sockets.adapter.rooms.get(room);
  if (!roomSet || roomSet.size === 0) return;

  io.to(room).emit('tick', {
    instrument_token: token,
    ltp: payload.ltp,
    bid: payload.bid ?? null,
    ask: payload.ask ?? null,
    change: payload.change ?? null,
    ohlc: payload.ohlc ?? null,
    symbol: payload.symbol ?? null,
    source: payload.market || (token.startsWith('comex:') ? 'comex' : 'forex'),
  });
}
