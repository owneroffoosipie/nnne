const OPEN_SUPPORT_CHAT_KEY = "openSupportChat";
export const OPEN_SUPPORT_CHAT_EVENT = "open-support-chat";

export function markOpenSupportChat() {
  try {
    localStorage.setItem(OPEN_SUPPORT_CHAT_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Ask dashboard layout / LiveChatWidget to open support chat now. */
export function requestOpenSupportChat() {
  markOpenSupportChat();
  try {
    window.dispatchEvent(new Event(OPEN_SUPPORT_CHAT_EVENT));
  } catch {
    /* ignore */
  }
}

/** Returns true once if user requested live chat (e.g. from landing). Clears the flag. */
export function consumeOpenSupportChat() {
  try {
    if (localStorage.getItem(OPEN_SUPPORT_CHAT_KEY) === "1") {
      localStorage.removeItem(OPEN_SUPPORT_CHAT_KEY);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function hasOpenSupportChatIntent() {
  try {
    return localStorage.getItem(OPEN_SUPPORT_CHAT_KEY) === "1";
  } catch {
    return false;
  }
}
