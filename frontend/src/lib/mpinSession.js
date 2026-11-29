/** App-lock: unlocked state lives in sessionStorage (survives refresh, clears when tab/app closes). */

const UNLOCK_KEY = "mpin_unlocked";
const HAS_MPIN_KEY = "has_mpin";

/** In-memory mirror — synced from sessionStorage on load. */
let memoryUnlocked = false;

function readSessionUnlock() {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}

if (typeof window !== "undefined") {
  memoryUnlocked = readSessionUnlock();
}

export function isMpinUnlocked() {
  if (typeof window === "undefined") return true;
  if (memoryUnlocked) return true;
  memoryUnlocked = readSessionUnlock();
  return memoryUnlocked;
}

export function setMpinUnlocked(unlocked = true) {
  if (typeof window === "undefined") return;
  memoryUnlocked = unlocked;
  try {
    if (unlocked) sessionStorage.setItem(UNLOCK_KEY, "1");
    else sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    /* memory flag still works for this page load */
  }
}

export function clearMpinUnlock() {
  memoryUnlocked = false;
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    /* ignore */
  }
}

/** Cache hasMpin flag locally so lock can show before /me returns. */
export function setHasMpinCache(hasMpin) {
  if (typeof window === "undefined") return;
  try {
    if (hasMpin) localStorage.setItem(HAS_MPIN_KEY, "1");
    else localStorage.removeItem(HAS_MPIN_KEY);
  } catch {
    /* ignore */
  }
}

export function getHasMpinCache() {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(HAS_MPIN_KEY) === "1") return true;
    const raw = localStorage.getItem("user");
    if (!raw) return false;
    const u = JSON.parse(raw);
    return Boolean(Number(u?.hasMpin));
  } catch {
    return false;
  }
}

/** Call on password login so user is not asked for MPIN immediately after signing in. */
export function unlockAfterPasswordLogin(user) {
  if (Boolean(Number(user?.hasMpin))) setHasMpinCache(true);
  else setHasMpinCache(false);
  setMpinUnlocked(true);
}

export function shouldShowMpinLock() {
  return getHasMpinCache() && !isMpinUnlocked();
}
