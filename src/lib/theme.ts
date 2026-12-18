export type Theme = "dark" | "light";

export const THEME_KEY = "neurotriage-theme";
const EVENT = "neurotriage-theme-change";

/** The saved choice wins; anything else falls back to the dark theme. */
export function resolveTheme(saved: string | null | undefined): Theme {
  return saved === "light" ? "light" : "dark";
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/** Runs in <head> before first paint so a saved light theme never flashes dark. */
export const themeInitScript = `try{if(localStorage.getItem(${JSON.stringify(THEME_KEY)})==="light")document.documentElement.classList.remove("dark")}catch(e){}`;

export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage blocked: theme still applies for this visit */ }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeTheme(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
