/**
 * In-memory user presence + throttled last_seen_at writes.
 * Online = active socket(s) OR heartbeat within ONLINE_TTL_MS.
 */
import { query } from '../db/index.js';

export const ONLINE_TTL_MS = 90_000;
const DB_WRITE_MIN_MS = 45_000;

/** @type {Map<number, Set<string>>} */
const socketsByUser = new Map();
/** @type {Map<number, number>} */
const lastBeat = new Map();
/** @type {Map<number, number>} */
const lastDbWrite = new Map();

function now() {
  return Date.now();
}

export function touchPresence(userId, { socketId } = {}) {
  const id = Number(userId);
  if (!id) return;
  lastBeat.set(id, now());
  if (socketId) {
    let set = socketsByUser.get(id);
    if (!set) {
      set = new Set();
      socketsByUser.set(id, set);
    }
    set.add(socketId);
  }
  schedulePersist(id);
}

export function detachSocket(userId, socketId) {
  const id = Number(userId);
  if (!id || !socketId) return;
  const set = socketsByUser.get(id);
  if (!set) return;
  set.delete(socketId);
  if (set.size === 0) {
    socketsByUser.delete(id);
    lastBeat.set(id, now());
    schedulePersist(id);
  }
}

export function clearSocketPresence(socketId) {
  if (!socketId) return;
  for (const [userId, set] of socketsByUser.entries()) {
    if (set.has(socketId)) {
      set.delete(socketId);
      if (set.size === 0) {
        socketsByUser.delete(userId);
        lastBeat.set(userId, now());
        schedulePersist(userId);
      }
    }
  }
}

function schedulePersist(userId) {
  const last = lastDbWrite.get(userId) || 0;
  if (now() - last < DB_WRITE_MIN_MS) return;
  lastDbWrite.set(userId, now());
  query('UPDATE users SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?', [userId]).catch(() => {});
}

export function isUserOnline(userId, lastSeenAt) {
  const id = Number(userId);
  if (!id) return false;
  const set = socketsByUser.get(id);
  if (set && set.size > 0) return true;
  const beat = lastBeat.get(id);
  if (beat && now() - beat < ONLINE_TTL_MS) return true;
  if (lastSeenAt) {
    const t = new Date(lastSeenAt).getTime();
    if (Number.isFinite(t) && now() - t < ONLINE_TTL_MS) return true;
  }
  return false;
}

export function getOnlineUserIds() {
  pruneStale();
  const ids = new Set();
  for (const [id, set] of socketsByUser.entries()) {
    if (set.size > 0) ids.add(id);
  }
  const cutoff = now() - ONLINE_TTL_MS;
  for (const [id, ts] of lastBeat.entries()) {
    if (ts >= cutoff) ids.add(id);
  }
  return [...ids];
}

export function getOnlineCount() {
  return getOnlineUserIds().length;
}

function pruneStale() {
  const cutoff = now() - ONLINE_TTL_MS * 2;
  for (const [id, ts] of lastBeat.entries()) {
    const hasSocket = (socketsByUser.get(id)?.size || 0) > 0;
    if (!hasSocket && ts < cutoff) lastBeat.delete(id);
  }
}

export function attachPresenceToUsers(users = []) {
  return (users || []).map((u) => {
    const uid = Number(u.id ?? u.userId);
    const online = isUserOnline(uid, u.lastSeenAt);
    return {
      ...u,
      isOnline: online,
      lastSeenAt: u.lastSeenAt || null,
    };
  });
}
