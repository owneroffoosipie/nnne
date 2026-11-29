const KEY = "chat_floating_enabled";

export function getChatFloatingEnabled() {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(KEY) === "1";
}

export function setChatFloatingEnabled(enabled) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, enabled ? "1" : "0");
  window.dispatchEvent(
    new CustomEvent("chat-floating-pref-change", { detail: !!enabled })
  );
}
