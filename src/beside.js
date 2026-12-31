/* A Studio beside others (2.480.0): in a pane of GRISM Manager's 多節點, or one of several browser tabs. What is not on
   screen asks its device for nothing, what was not submitted is not lost without a word, and language and theme are one
   choice for all of them. In a pane the manager says whether it is seen, through document.hidden itself. */
import { useEffect, useRef } from "react";

export const pageHidden = () => typeof document !== "undefined" && document.hidden === true;

/** fn every `ms` while the page is seen, and at once when it is seen again. Returns what stops it. */
export function everySeen(fn, ms) {
  const tick = () => { if (!pageHidden()) fn(); };
  const h = setInterval(tick, ms);
  document.addEventListener("visibilitychange", tick);
  return () => { clearInterval(h); document.removeEventListener("visibilitychange", tick); };
}

/** The browser asks before the page is left while `unsaved`; whoever frames the page asks window.GRISM_UNSAVED() before it
    closes the frame, which no browser asks about, and says so in GRISM_LEAVE. */
export function useUnsaved(unsaved) {
  const now = useRef(false);
  now.current = !!unsaved;
  useEffect(() => {
    const ask = (e) => { if (now.current && !window.GRISM_LEAVE) { e.preventDefault(); e.returnValue = ""; } };
    window.GRISM_UNSAVED = () => now.current;
    window.addEventListener("beforeunload", ask);
    return () => { delete window.GRISM_UNSAVED; window.removeEventListener("beforeunload", ask); };
  }, []);
}

/** The language and theme another page of the same browser changed to: {lang, theme} of a storage event, null for any other. */
export function lookOf(e, key) {
  if (e?.key !== key || !e.newValue) return null;
  try { const p = JSON.parse(e.newValue); return { lang: ["zh-TW", "en"].includes(p.lang) ? p.lang : null, theme: ["light", "dark"].includes(p.theme) ? p.theme : null }; } catch { return null; }
}
export function useSharedLook(key, setLang, setTheme) {
  useEffect(() => {
    const on = (e) => { const p = lookOf(e, key); if (p?.lang) setLang(p.lang); if (p?.theme) setTheme(p.theme); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [key, setLang, setTheme]);
}
