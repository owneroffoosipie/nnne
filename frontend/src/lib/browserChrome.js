/** Dashboard chrome — matches --dash-bg / root layout bootstrap colors. */
export const THEME_STATUS_BAR = {
  light: "#F7F8FA",
  dark: "#0F141C",
};

function upsertThemeColor(content, media) {
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
  let meta = media
    ? metas.find((el) => el.getAttribute("media") === media)
    : metas.find((el) => !el.getAttribute("media"));
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    if (media) meta.setAttribute("media", media);
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", content);
}

/**
 * Keep Android/Chrome status bar + iOS PWA chrome in sync with app theme.
 * Next.js also injects theme-color tags keyed to OS prefers-color-scheme;
 * those must be overwritten or the status bar follows the phone, not the app.
 */
function ensureAppleWebAppCapable() {
  for (const name of ["apple-mobile-web-app-capable", "mobile-web-app-capable"]) {
    let meta = document.querySelector(`meta[name="${name}"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", name);
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", "yes");
  }
}

function syncStandaloneClass() {
  const root = document.documentElement;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
  root.classList.toggle("dashboard-standalone", standalone);
}

export function syncBrowserChrome(mode) {
  if (typeof document === "undefined") return;
  const effective = mode === "dark" ? "dark" : "light";
  const color = THEME_STATUS_BAR[effective];

  upsertThemeColor(color);
  upsertThemeColor(color, "(prefers-color-scheme: light)");
  upsertThemeColor(color, "(prefers-color-scheme: dark)");
  ensureAppleWebAppCapable();
  syncStandaloneClass();

  let apple = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (!apple) {
    apple = document.createElement("meta");
    apple.setAttribute("name", "apple-mobile-web-app-status-bar-style");
    document.head.appendChild(apple);
  }
  apple.setAttribute("content", effective === "dark" ? "black-translucent" : "default");

  const root = document.documentElement;
  root.style.colorScheme = effective;
  root.style.backgroundColor = color;
  if (document.body) document.body.style.backgroundColor = color;
}
