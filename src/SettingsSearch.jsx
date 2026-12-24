/* The settings' search (2.458.0): the panel Ctrl+K or 搜尋設定 opens over 系統 › 設定, and what takes the reader to the
   card or the field they picked. What can be found is settings-index.js -- in GRISM Manager, which has the same panel over its
   own 設定 (2.462.0), manager/mgr-settings-index.js: `other` makes its words, `list` and `sections` are its index. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { makeT } from "./i18n.js";
import { searchSettings, settingText } from "./settings-index.js";

export function SettingsSearch({ t, lang, needs, query, setQuery, onClose, onGo, other, list, sections }) {
  const [sel, setSel] = useState(0);
  const inRef = useRef(null), listRef = useRef(null);
  const tOther = useMemo(() => (other ?? makeT)(lang === "en" ? "zh-TW" : "en"), [lang, other]);
  const found = useMemo(() => searchSettings(query, t, tOther, needs, list, sections), [query, t, tOther, needs, list, sections]);
  useEffect(() => { inRef.current?.select(); }, []);
  useEffect(() => { setSel(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector(".srch-item.sel")?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const go = (r) => onGo(r, r.onTitle ? null : r.fields[0]?.key ?? null);
  const onKey = (e) => {
    if (e.nativeEvent.isComposing) return;            // Enter that ends a Chinese word is not a choice
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(found.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && found[sel]) { e.preventDefault(); go(found[sel]); }
  };
  const asked = !!query.trim();
  return (
    // Esc arrives as a click made by the page's own handler for every window (detail 0); a press of the mouse closes at once
    <div className="modal-scrim srch-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && e.detail === 0) onClose(); }}>
      <div className="srch-panel" role="dialog" aria-label={t("ssrch.btn")}>
        <div className="srch-head">
          <span className="srch-icon" aria-hidden="true">⌕</span>
          <input ref={inRef} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} placeholder={t("ssrch.ph")} aria-label={t("ssrch.btn")} />
          <button className="srch-close" onClick={onClose} aria-label={t("common.close")}>✕</button>
        </div>
        <div className="srch-sub">{!asked ? t("ssrch.all") : found.length ? t("ssrch.found").replace("{n}", String(found.length)) : t("ssrch.none").replace("{q}", query.trim())}</div>
        <div className="srch-list" ref={listRef}>
          {found.map((r, i) => (
            <React.Fragment key={r.s + r.t}>
              {!asked && r.s !== found[i - 1]?.s && <div className="srch-kind">{r.section}</div>}
              <div className={"srch-item set-hit" + (i === sel ? " sel" : "")} role="button" tabIndex={-1} onMouseEnter={() => setSel(i)} onClick={() => go(r)}>
                <span className="srch-title">{r.title}{asked && <span className="set-hit-where">{r.section}</span>}</span>
                {r.fields.length > 0
                  ? <span className="set-hit-fields">
                      {r.fields.slice(0, 6).map((f) => (
                        <button key={f.key} className="set-hit-field" tabIndex={-1} title={f.text} onClick={(e) => { e.stopPropagation(); onGo(r, f.key); }}>
                          <span>{f.text}</span>{f.name && <code>{f.name}</code>}</button>))}
                      {r.fields.length > 6 && <span className="srch-more">+{r.fields.length - 6}</span>}
                    </span>
                  : r.note && <span className="set-hit-note">{r.note}</span>}
              </div>
            </React.Fragment>))}
        </div>
      </div>
    </div>);
}

const bare = (s) => String(s ?? "").replace(/^\s*\+/, "").replace(/\s+/g, "").toLowerCase();
/* The element whose text is `want`, else begins with it, else holds it (a label with a value or a unit in it). */
function closest(els, want, textOf) {
  const x = els.map((el) => [el, bare(textOf(el))]);
  return (x.find(([, s]) => s === want) ?? x.find(([, s]) => s.startsWith(want)) ?? x.find(([, s]) => s.includes(want)))?.[0] ?? null;
}
const headText = (h) => { const c = h.cloneNode(true); c.querySelectorAll(".sys-card-metric, .set-role, .dim").forEach((e) => e.remove()); return c.textContent; };
export const FIELD = "label, label > span, .cpss-state > span, .oattr-subhead, .sdw-ports-label, .mail-to-label, .sess-k, .lg-matched-opts *, .portmode *, summary, th, td, button";

/* Bring a card, or a field of it, into view and light it up. The section may still be reading from the device, and what
   stands above the card may grow once it has: the place is looked at again for a while, until the reader does something.
   -> a function that stops it */
export function seekSetting(root, { t: titleKey, key }, t, onMiss, { heads = ".sys-card > .sys-card-title, .set-card > .set-card-head", card: box = ".sys-card, .set-card", fields = FIELD, smooth = false } = {}) {
  const title = bare(settingText(titleKey, t)), label = key ? bare(settingText(key, t)) : "";
  const t0 = Date.now();
  let foundAt = 0, lit = null, shown = false, timer = null, gliding = 0, glided = false;
  const light = (el, cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
  const stop = () => { clearInterval(timer); ["wheel", "touchstart", "pointerdown", "keydown"].forEach((e) => window.removeEventListener(e, stop)); };
  const look = () => {
    const head = closest([...root.querySelectorAll(heads)], title, headText);
    const card = head?.closest(box);
    if (!card) { if (Date.now() - t0 > 12000) { stop(); onMiss?.(); } return; }
    if (!foundAt) { foundAt = Date.now(); if (!label) light(card, "jump-hit", 1200); }
    let field = null;
    if (label) {
      const all = [...card.querySelectorAll(fields)];
      field = closest(all.filter((e) => e.getClientRects().length), label, (e) => e.textContent) ?? null;
      if (!field) { const shut = closest(all, label, (e) => e.textContent)?.closest("details:not([open])"); if (shut) shut.open = true; }
      field = field?.closest("label, .sdw-ports, .mail-to") ?? field;
    }
    const top = root.getBoundingClientRect().top + (root.querySelector(".set-sticky")?.offsetHeight ?? 0) + 20, room = root.getBoundingClientRect().bottom - top;
    const c = card.getBoundingClientRect(), f = field?.getBoundingClientRect();
    const by = f && f.bottom - c.top > room - 24 ? f.top - top - Math.min(120, room / 4) : c.top - top;
    // a jump button glides there, as a GRISM's do: let it arrive before the place is looked at again
    if (Math.abs(by) > 2 && Date.now() > gliding) {
      const glide = smooth && !glided && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      root.scrollTo({ top: root.scrollTop + by, behavior: glide ? "smooth" : "instant" });
      if (glide) { glided = true; gliding = Date.now() + 900; }
    }
    if (field && field !== lit) { lit = field; light(field, "set-spot", 2600); }
    // a table that is read after its card (a switch answers in seconds) brings its fields late; one that never comes -- a
    // collector's, with no collector set -- leaves the card, lit in its place
    const waited = Date.now() - foundAt;
    if (label && !lit && !shown && waited > 1500) { shown = true; light(card, "jump-hit", 1200); }
    if (waited > (label && !lit ? 8000 : 2500)) stop();
  };
  root.querySelectorAll(".set-spot, .jump-hit").forEach((e) => e.classList.remove("set-spot", "jump-hit"));   // the last one gone to
  timer = setInterval(look, 100);
  setTimeout(() => ["wheel", "touchstart", "pointerdown", "keydown"].forEach((e) => timer && window.addEventListener(e, stop, { passive: true })), 0);
  return stop;
}
