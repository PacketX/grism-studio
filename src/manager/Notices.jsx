/* The manager's bell (manager 0.28.0; the user, 2026-12-17: 新增類似 Grism 上面的通知鈴鐺, 告警之外 NetFlow 行為情資與 syslog
   裡面的告警也可以通知) and its settings. The manager folds what it is told (notices.py): the same thing once a day, counted;
   each account has its own read marks, a mute is everybody's. 設定 › 通知管理 (2.462.0, manager 0.29.0; the user, 2026-12-24:
   新增通知管理 勾選那些事件需要通知) ticks what is told, thing by thing. */
import { useCallback, useEffect, useRef, useState } from "react";
import * as M from "./mgr-core.js";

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
        <button type="button" className="nt-main" onClick={() => { if (!n.read) read([n.id]); setOpen(false); onGo(M.noticeGo(n, running, me.priv)); }}>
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
              {me.priv >= 10 && <button type="button" className="copy-btn" onClick={() => { setOpen(false); onGo({ tab: "notices" }); }}>{t("nt.settings")}</button>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* A tick over several: all of them, none, or a dash for some. */
function GroupTick({ id, state, label, disabled, onChange }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === "some"; }, [state]);
  return <input ref={ref} id={id} type="checkbox" checked={state === "all"} disabled={disabled} aria-label={label} onChange={() => onChange(state !== "all")} />;
}

/* 設定 › 通知管理: every event there is, a tick each, kept as it is ticked; and what was muted at the bell. */
export function NoticesView({ t, L, call, running }) {
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(false);
  const last = useRef(0);                                        // several ticks in a row: the answer to the last one counts
  const load = useCallback(() => call("/api/v1/settings/notices").then(setV).catch((e) => setErr(e.message)), [call]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!msg) return undefined; const h = setTimeout(() => setMsg(""), 2500); return () => clearTimeout(h); }, [msg]);
  if (!v) return <section className="mgr-pane"><div className="sys-card"><p className="mgr-dim">{err || t("app.loading")}</p></div></section>;
  const s = v.settings, cat = v.catalogue || [];
  const send = async (path, method, body) => {
    const my = ++last.current;
    setErr(""); setMsg("");
    try { const r = await call(path, { method, body }); if (my === last.current) { setV(r); setMsg(t("common.saved")); } }
    catch (e) { setErr(e.message); load(); }
  };
  const put = (body) => {
    setV((o) => ({ ...o, settings: { ...o.settings, items: { ...o.settings.items, ...body.items }, levels: { ...o.settings.levels, ...(body.threat && { threat: body.threat }), ...(body.syslog && { syslog: body.syslog }) } } }));
    send("/api/v1/settings/notices", "PUT", { items: {}, ...body });
  };
  const tick = (ids, on) => put({ items: Object.fromEntries(ids.map((i) => [i, on])) });
  const told = cat.filter((c) => s.items[c.id]).length;
  const plain = cat.every((c) => s.items[c.id] === c.default) && s.levels.threat === "medium" && s.levels.syslog === "error";
  const LEVEL_AT = { threat: "threat.out", syslog: "syslog.line" };              // the item a card's level belongs to
  return (
    <section className="mgr-pane mgr-stack nt-page">
      <div className="mgr-toolbar">
        <h3 className="mgr-h3">{t("tab.notices")}</h3>
        <span className="mgr-dim" id="nt-told">{t("nt.told").replace("{n}", told).replace("{all}", cat.length)}</span>
        {msg && <span className="mgr-ok" role="status">{msg}</span>}
        <span className="mgr-spacer" />
        {ask ? <><span className="set-hint">{t("nt.resetAsk")}</span>
          <button type="button" className="sys-refresh" onClick={() => { setAsk(false); put({ items: Object.fromEntries(cat.map((c) => [c.id, c.default])), threat: "medium", syslog: "error" }); }}>{t("nt.reset")}</button>
          <button type="button" className="copy-btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button></>
          : <button type="button" className="copy-btn" disabled={plain} onClick={() => setAsk(true)}>{t("nt.reset")}</button>}
      </div>
      <p className="set-hint">{t("nt.lead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {M.NOTICE_GROUPS.map((g) => {
        const items = g.items.filter((i) => i in s.items), st = M.noticeGroupState({ items }, s.items), n = items.filter((i) => s.items[i]).length;
        const off = g.needs && !g.needs.some(running), title = t("nt.grp." + g.id);
        return (
          <div className={"sys-card nt-card" + (off ? " nt-off" : "")} key={g.id} id={"nt-card-" + g.id}>
            <div className="mgr-toolbar">
              {items.length > 1 && <GroupTick id={"nt-all-" + g.id} state={st} label={title} onChange={(on) => tick(items, on)} />}
              <h3 className="sys-card-title">{title}</h3>
              {items.length > 1 && <span className="mgr-dim nt-n">{n} / {items.length}</span>}
            </div>
            <p className="set-hint dim">{t("nt.grp." + g.id + ".note")}{off && <b className="nt-need"> {t("nt.need." + g.id)}</b>}</p>
            <div className="nt-items">
              {items.map((i) => {
                const tag = M.noticeItemTag(i), lv = g.level && LEVEL_AT[g.level] === i;
                return (
                  <div className="nt-item" key={i}>
                    <label className="mgr-check"><input id={"nt-" + i} type="checkbox" checked={!!s.items[i]} onChange={(e) => tick([i], e.target.checked)} />
                      <span>{t(M.noticeItemKey(i))}{tag && <em className="nt-tag">{tag}</em>}</span></label>
                    {lv && <select id={"nt-level-" + g.level} aria-label={t("nt.level")} disabled={!s.items[i]} value={s.levels[g.level]} onChange={(e) => put({ [g.level]: e.target.value })}>
                      {M.NOTICE_LEVELS[g.level].map((x) => <option key={x} value={x}>{t(`nt.set.${g.level}.${x}`)}</option>)}</select>}
                  </div>);
              })}
            </div>
          </div>);
      })}
      <div className="sys-card" id="sec-mutes">
        <h3 className="sys-card-title">{t("nt.mutes")}</h3>
        <p className="set-hint dim">{t(v.mutes.length ? "nt.mutesLead" : "nt.mutesNone")}</p>
        {v.mutes.length > 0 && <ul className="nt-mutes">{v.mutes.map((m) => (
          <li key={m.key}><span title={t("nt.mutedBy").replace("{u}", m.by).replace("{at}", M.fmtTime(m.ts))}>{M.noticeWords(m, t, {}, L).title}</span>
            <button type="button" className="copy-btn" onClick={() => send("/api/v1/settings/notices/unmute", "POST", { key: m.key })}>{t("nt.unmute")}</button></li>
        ))}</ul>}
      </div>
    </section>
  );
}
