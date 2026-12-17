/* The manager's bell (manager 0.28.0; the user, 2026-12-17: 新增類似 Grism 上面的通知鈴鐺, 告警之外 NetFlow 行為情資與 syslog
   裡面的告警也可以通知) and its settings. The manager folds what it is told (notices.py): the same thing once a day, counted;
   each account has its own read marks, a mute is everybody's. */
import { useCallback, useEffect, useRef, useState } from "react";
import * as M from "./mgr-core.js";

const SOURCES = ["node", "host", "behaviour", "matched", "threat", "syslog"];

export function NoticeBell({ t, L, call, me, running, onGo }) {
  const [v, setV] = useState(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const gone = useRef(false);                                    // a manager without the bell
  const load = useCallback(async () => {
    if (gone.current) return;
    try { setV(await call("/api/v1/notices", { background: true })); setErr(""); }
    catch (e) { if (e.status === 404) gone.current = true; else setErr(e.message); }
  }, [call]);
  useEffect(() => {
    load();
    const h = setInterval(() => { if (!document.hidden) load(); }, 15000);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(h); document.removeEventListener("visibilitychange", back); };
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (!v) return null;
  const post = async (path, body) => {
    try { const r = await call(path, { method: "POST", body }); setV((o) => ({ ...o, ...r })); setErr(""); } catch (e) { setErr(e.message); }
  };
  const read = (ids) => post("/api/v1/notices/read", { ids, until: v.now });
  const mute = (n, title) => { if (window.confirm(t("nt.muteConfirm").replace("{x}", title))) post("/api/v1/notices/mute", { id: n.id }); };
  const b = M.bellState(v);
  const row = (n) => {
    const w = M.noticeWords(n, t, v.threat_kinds, L);
    return (
      <li key={n.id} className={`nt-row ${n.severity}${n.read ? " read" : ""}`}>
        <button type="button" className="nt-main" onClick={() => { if (!n.read) read([n.id]); setOpen(false); onGo(M.noticeGo(n, running)); }}>
          <span className="nt-dot" aria-label={t("nt.sev." + n.severity)} title={t("nt.sev." + n.severity)} />
          <span className="nt-body">
            <span className="nt-title">{w.title}</span>
            {w.detail && <span className="nt-detail">{w.detail}</span>}
            <span className="nt-foot">
              <span className="nt-src">{t("nt.src." + n.source)}</span>
              {n.n > 1 && <span>{t(n.source === "matched" ? "nt.hits" : "nt.times").replace("{n}", n.n.toLocaleString())}</span>}
              {n.node && n.source !== "node" && <span>{n.node}</span>}
              {!n.active && n.cleared && <span className="nt-over">{t("nt.over")}</span>}
              <span title={t("nt.when").replace("{a}", M.fmtTime(n.ts)).replace("{b}", M.fmtTime(n.last))}>{M.agoText(n.active ? n.ts : n.last, t)}</span>
            </span>
          </span>
        </button>
        {me.priv >= 10 && <button type="button" className="nt-mute" title={t("nt.muteTip")} onClick={() => mute(n, w.title)}>{t("nt.mute")}</button>}
      </li>
    );
  };
  return (
    <div className="mgr-user nt-bell">
      <button type="button" className={"acct-btn alert-btn" + b.tone + (open ? " on" : "")} onClick={() => { setOpen((x) => !x); if (!open) load(); }}
        title={t("nt.tip").replace("{n}", v.unread).replace("{a}", v.active_n)} aria-label={t("nt.title")} aria-expanded={open}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        {b.count && <span className="alert-count">{b.count}</span>}
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <div className="mgr-menu nt-panel" role="dialog" aria-label={t("nt.title")}>
            <div className="alert-head"><strong>{t("nt.title")}</strong>
              {v.unread > 0 && <button type="button" className="copy-btn" onClick={() => read(null)}>{t("nt.readAll")}</button>}</div>
            {err && <p className="set-hint err">{err}</p>}
            <div className="nt-scroll">
              {!v.active.length && !v.recent.length && <p className="mgr-dim">{t("nt.none")}</p>}
              {v.active.length > 0 && <><div className="alert-sub">{t("nt.active").replace("{n}", v.active_n)}</div><ul className="nt-list">{v.active.map(row)}</ul></>}
              {v.recent.length > 0 && <><div className="alert-sub">{t("nt.recent")}</div><ul className="nt-list">{v.recent.map(row)}</ul></>}
            </div>
            <div className="nt-links">
              <button type="button" className="copy-btn" onClick={() => { setOpen(false); onGo({ tab: "events" }); }}>{t("nt.events")}</button>
              {me.priv >= 10 && <button type="button" className="copy-btn" onClick={() => { setOpen(false); onGo({ tab: "settings", sec: "sec-notices" }); }}>{t("nt.settings")}</button>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* 設定 › 一般: what the bell takes, and what was muted at it. */
export function NoticesCard({ t, L, call, go }) {
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const ref = useRef(null);
  useEffect(() => { call("/api/v1/settings/notices").then(setV).catch((e) => { if (e.status === 404) setGone(true); else setErr(e.message); }); }, [call]);
  const ready = !!v;
  useEffect(() => {                                              // sent here by the bell: the cards above it are still loading
    if (!ready || go?.sec !== "sec-notices") return undefined;
    const show = () => ref.current?.scrollIntoView({ block: "start" });
    show();
    const hs = [300, 900].map((ms) => setTimeout(show, ms));
    return () => hs.forEach(clearTimeout);
  }, [ready, go]);
  if (gone) return null;
  const send = async (path, method, body, done) => {
    setBusy(true); setErr(""); setMsg("");
    try { setV(await call(path, { method, body })); setMsg(done); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const put = (body) => send("/api/v1/settings/notices", "PUT", body, t("common.saved"));
  return (
    <div className="sys-card" id="sec-notices" ref={ref}>
      <h3 className="sys-card-title">{t("nt.title")}</h3>
      <p className="set-hint">{t("nt.set.lead")}</p>
      {!v ? <p className="mgr-dim">{err || t("app.loading")}</p> : <>
        {SOURCES.map((k) => (k === "threat" || k === "syslog" ? (
          <label className="ml" key={k}><span>{t("nt.set." + k)}</span>
            <select id={"nt-" + k} disabled={busy} value={v.settings[k]} onChange={(e) => put({ [k]: e.target.value })}>
              {(k === "threat" ? ["off", "high", "medium", "low"] : ["off", "error", "warning"]).map((x) => <option key={x} value={x}>{t(`nt.set.${k}.${x}`)}</option>)}</select></label>
        ) : (
          <label className="mgr-check nt-opt" key={k}><input id={"nt-" + k} type="checkbox" disabled={busy} checked={!!v.settings[k]} onChange={(e) => put({ [k]: e.target.checked })} /> {t("nt.set." + k)}</label>
        )))}
        <p className="set-hint dim">{t("nt.set.hint")}</p>
        {v.mutes.length > 0 && <>
          <h4 className="mgr-h4">{t("nt.mutes")}</h4>
          <ul className="nt-mutes">{v.mutes.map((m) => (
            <li key={m.key}><span title={t("nt.mutedBy").replace("{u}", m.by).replace("{at}", M.fmtTime(m.ts))}>{M.noticeWords(m, t, {}, L).title}</span>
              <button type="button" className="copy-btn" disabled={busy} onClick={() => send("/api/v1/settings/notices/unmute", "POST", { key: m.key }, t("common.saved"))}>{t("nt.unmute")}</button></li>
          ))}</ul>
        </>}
        {msg && <span className="mgr-ok">{msg}</span>}
        {err && <p className="set-hint err">{err}</p>}
      </>}
    </div>
  );
}
