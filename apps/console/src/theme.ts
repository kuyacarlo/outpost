// Theme: dark default, light opt-in, persisted in localStorage on <html data-theme>.

export type Theme = "dark" | "light";
const KEY = "outpost-theme";

export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    /* storage unavailable */
  }
  return "dark";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable */
  }
}

export function initTheme() {
  setTheme(getTheme());
}
