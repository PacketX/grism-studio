/* ============================================================
   GRISM-A web UI -- the third build of this repo (`npm run build:grisma` ->
   dist-grisma/), served by the GRISM-A agent at its own root (port 443; 8443 until agent 0.19.0).
   The switch's configuration is the agent's text (rules, filters, outputs),
   edited here as tables or as text and committed flow by flow; the agent
   checks, plans and applies it (/grisma/config*). Nothing here computes what
   the switch does: the agent is the authority, this page draws and asks.
   ============================================================ */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { makeAT } from "./grisma-i18n.js";
import * as A from "./grisma-core.js";
import { PageFooter } from "../PageFooter.jsx";
import { STUDIO_VERSION } from "../i18n.js";
import { apiUrl, MANAGER } from "../api-base.js";
import { everySeen, useSharedLook, useUnsaved } from "../beside.js";

const PREFS_KEY = "grism-studio-prefs";      // the Studio's: one choice of language and theme for all three builds
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; } };
const writePrefs = (p) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...p })); } catch { /* private mode */ } };
// the version history (#history) and Export / Import (#saved) are the configuration's, pages of the Configuration
// tab (the user, 2026-12-11: 匯入/匯出應該是指設定檔的部分, 版本記錄感覺跟設定檔比較有關); the alerts & events are a
// tab of their own again. #records, an address of the Records tab they shared for a while, opens the events.
// OpenFlow, what the configuration became on the switch, is a page of the tab too (the user, 2026-12-14:
// openflow放到 封包處理裡面); #openflow still opens it.
const CFG_PAGES = ["openflow", "history", "saved"];
// The Ports tab's transceivers are a page of their own, #optics, switched to under the tab like the 系統 pages (the
// user: 光模組 放連結 可以點過去直接看, then 能否做成按鈕的感覺 就像系統內切換設定的感覺).
const PORT_PAGES = ["optics"];
// 告警與事件's other pages: the logs on the switch (the user: 告警與事件是不是少了一些log -> 都做), and the alert
// settings -- rules, SNMP traps, e-mail, webhooks, as GRISM's (the user, 2026-12-12: GRISM-A能否也提供跟GRISM一樣的告警功能?)
const EVT_PAGES = ["alertset", "automation"];
let scrollToRow = null;                               // a port card's 在列表中查看: that module's row, once the page is drawn
// the 系統紀錄 page is gone (agent 0.22.0): a link to it opens the events, which hold what it showed; 系統's 狀態 is
// the 本機狀態 tab (Studio 2.427.0), so an old #system link opens that
const pageOf = (id) => (id === "records" || id === "logs" ? "events" : id === "system" ? "status" : id);
const scrollToId = (id) => {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("ga-flash");
  void el.offsetWidth;                                // restart the highlight
  el.classList.add("ga-flash");
  return true;
};
// the System tab's pages: the switch's settings (the Go console's Configuration pages, read by everyone, changed at
// config) for everyone, then accounts, sign-in, tokens and backup for an administrator (the user, 2026-12-11:
// accounts and TACACS+ too; the switch's settings in System, not a tab of their own); the tab opens the page last
// used there. The status was its first page until Studio 2.427.0, a tab of its own now, 本機狀態, as GRISM
// Manager's (the user, 2026-12-14: 把GRISM-A 系統 狀態 放到最上面 改成本機狀態 就像manager一樣)
const SET_PAGES = ["network", "portcfg", "breakout", "snmp", "icmp"];
const SYS_PAGES = [...SET_PAGES.map((id) => [id, 1]), ["accounts", 15], ["signin", 15], ["tokens", 15], ["backup", 15],
  ["firmware", 15], ["power", 15]];
const SYS_IDS = SYS_PAGES.map(([id]) => id);
// 系統's parts -- 狀態, 告警與事件 (with the alert settings and the automations), 設定 (the pages above) and the
// terminal, still kept open behind the other pages, its session going on -- are the bar's second row while one of
// them is open, as GRISM Studio's pages (2.453.0; from 2.427.0 to then they slid out beside the button and folded)
const SYS_PARTS = ["status", "events", "settings", "terminal"];
const sysPartOf = (tab) => (tab === "status" || tab === "terminal" ? tab : tab === "events" || EVT_PAGES.includes(tab) ? "events"
  : SYS_IDS.includes(tab) ? "settings" : null);
// which of the bar's entries a page belongs to; an entry opens on the page it was left on
const groupOf = (tab) => (sysPartOf(tab) ? "system" : CFG_PAGES.includes(tab) ? "config" : PORT_PAGES.includes(tab) ? "ports" : tab);
const sysPageFor = (priv) => {
  const last = readPrefs().sysTab;
  const p = SYS_PAGES.find(([id]) => id === last);
  return p && priv >= p[1] ? last : SYS_PAGES[0][0];
};
const PORT_TAGS = ["port", "pop", "stripping", "Q", "QinQ"];

class ApiError extends Error {
  constructor(status, body) {
    super((body && typeof body === "object" ? body.error || body.detail : body) || "HTTP " + status);
    this.status = status;
    this.body = body;
  }
}

/* The agent's API. A configuration call says it comes from this page, so the history names it "web". */
async function api(path, { method = "GET", body, raw } = {}) {
  const headers = { "X-Grisma-Via": "web" };
  if (raw !== undefined) headers["Content-Type"] = "application/octet-stream";       // a file, as it is
  else if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, { method, headers, credentials: "same-origin",
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* plain text */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/* A file sent as the body, with progress: the agent streams it to disk (firmware packages, backups). */
function xhrUpload(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", path);
    x.withCredentials = true;
    x.setRequestHeader("X-Grisma-Via", "web");
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => {
      let data = x.responseText;
      try { data = JSON.parse(x.responseText); } catch { /* text */ }
      if (x.status >= 200 && x.status < 300) resolve(data); else reject(new ApiError(x.status, data));
    };
    x.onerror = () => reject(new ApiError(0, "the upload failed"));
    x.send(file);
  });
}

async function sha256Hex(s) {
  if (!globalThis.crypto?.subtle) return "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function useInterval(fn, ms, on = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    const h = setInterval(() => ref.current(), ms);
    return () => clearInterval(h);
  }, [ms, on]);
}
/* what a page reads again and again only to show it: not while nobody sees it */
function useReload(fn, ms, on = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => (on ? everySeen(() => ref.current(), ms) : undefined), [ms, on]);
}

/* ================================================================== the page */
// Held while the firmware page waits: going back to the Go console, the Go www answers 401 to every call the
// pages still make, and the sign-out that follows took the page and its overlay away (.140, 2026-12-14).
const signOutHold = { on: false };

export default function GrismA() {
  const [lang, setLang] = useState(() => readPrefs().lang ?? "zh-TW");
  const [theme, setTheme] = useState(() => readPrefs().theme ?? "light");
  const t = useMemo(() => makeAT(lang), [lang]);
  const [me, setMe] = useState(undefined);          // undefined: asking; null: signed out
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState(() => pageOf((location.hash || "").replace(/^#/, "")) || "overview");
  const [caps, setCaps] = useState(null);
  const [running, setRunning] = useState(null);     // GET /grisma/config
  const [runErr, setRunErr] = useState("");
  // the candidate: the text being edited (null: none) and the running revision it was taken from
  const [cand, setCandState] = useState(null);
  const [base, setBase] = useState(null);
  const undo = useRef({ past: [], future: [] });
  // a saved configuration being edited (the user, 2026-12-15: 匯入匯出的設定檔要可以編輯存檔): { name, cli and sha as it was
  // opened, stash: the candidate that was being edited, put back when the file is left }. The candidate is its text.
  const [file, setFile] = useState(null);
  const fileRef = useRef(null);
  const [leave, setLeave] = useState(null);         // { then }: leaving the file with changes not saved, to be asked
  const [savedNote, setSavedNote] = useState(null); // the answer to the last save of an edited file
  const [, bump] = useState(0);
  const [termOpen, setTermOpen] = useState(false);

  useEffect(() => { document.documentElement.lang = lang === "zh-TW" ? "zh-Hant" : "en"; writePrefs({ lang }); }, [lang]);
  useEffect(() => { writePrefs({ theme }); }, [theme]);
  useSharedLook(PREFS_KEY, setLang, setTheme);
  useEffect(() => { document.title = (MANAGER?.node?.name ? MANAGER.node.name + " · " : "") + t("app.title") + (caps?.device?.model ? " · " + caps.device.model : ""); }, [t, caps]);
  useEffect(() => {
    if (location.hash.replace(/^#/, "") !== tab) history.replaceState(null, "", "#" + tab);
    if (tab === "terminal") setTermOpen(true);
    if (SYS_IDS.includes(tab)) writePrefs({ sysTab: tab });
  }, [tab]);
  useEffect(() => { api("/grism/task/get_current_user").then(setMe).catch(() => setMe(null)); }, []);
  // a link to a page (#history) works while the page is open, not only when it loads
  useEffect(() => {
    const h = () => { const id = location.hash.replace(/^#/, ""); if (id) setTab(pageOf(id)); };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);

  const lost = useCallback((why) => { if (!signOutHold.on) { setMe(null); setNotice(why); } }, []);
  const call = useCallback(async (path, opts) => {
    try { return await api(path, opts); } catch (e) {
      // a session that ended answers 401 to everything; a level too low answers 401 too, so ask who we are
      if (e.status === 401) api("/grism/task/get_current_user").catch(() => lost(t("login.expired")));
      throw e;
    }
  }, [lost, t]);

  const loadRunning = useCallback(async () => {
    try { setRunning(await call("/grisma/config")); setRunErr(""); }
    catch (e) { if (e.status !== 401) setRunErr(e.message); }
  }, [call]);
  useEffect(() => {
    if (!me) return;
    call("/grism/task/get_capabilities").then(setCaps).catch(() => {});
    loadRunning();
  }, [me, call, loadRunning]);
  useReload(loadRunning, 5000, !!me);
  // the alerts in force for the bell in the bar, every 10 s, as GRISM Studio's
  const [alerts, setAlerts] = useState(null);
  const loadAlerts = useCallback(async () => {
    try { setAlerts(await call("/grism/task/get_alerts")); } catch { /* the bell keeps what it last had */ }
  }, [call]);
  useEffect(() => { if (me) loadAlerts(); else setAlerts(null); }, [me, loadAlerts]);
  useReload(loadAlerts, 10000, !!me);
  const ackAlert = useCallback(async (key) => {
    try { await call("/grism/task/ack_alert", { method: "POST", body: { key } }); } catch { /* shown as it stays */ }
    loadAlerts();
  }, [call, loadAlerts]);

  /* The candidate and its undo record live in refs and are computed outside any state updater: StrictMode runs an
     updater twice, and one that pushed onto the record would push twice. */
  const candRef = useRef(null);
  const baseRef = useRef(null);
  const runRef = useRef(null);
  runRef.current = running;
  const commitCand = (next, nextBase) => {
    candRef.current = next; baseRef.current = nextBase;
    setCandState(next); setBase(nextBase);
    bump((x) => x + 1);
  };
  const setCand = useCallback((next, record = true) => {
    const prev = candRef.current;
    if (next === (prev ?? runRef.current?.cli ?? "")) return;
    if (record) {
      const u = undo.current;
      u.past.push(prev); u.future = [];
      if (u.past.length > 200) u.past.shift();
    }
    commitCand(next, baseRef.current ?? runRef.current?.sha ?? null);
  }, []);
  const discard = useCallback(() => { undo.current = { past: [], future: [] }; commitCand(null, null); }, []);
  const doUndo = useCallback(() => {
    const u = undo.current;
    if (!u.past.length) return;
    u.future.push(candRef.current);
    const p = u.past.pop();
    commitCand(p, p === null ? null : baseRef.current);
  }, []);
  const doRedo = useCallback(() => {
    const u = undo.current;
    if (!u.future.length) return;
    u.past.push(candRef.current);
    commitCand(u.future.pop(), baseRef.current ?? runRef.current?.sha ?? null);
  }, []);
  const closeFile = useCallback(() => {
    const f = fileRef.current;
    if (!f) return;
    fileRef.current = null; setFile(null); rulesOpen.set = null;
    undo.current = f.stash.undo;
    commitCand(f.stash.cand, f.stash.base);
  }, []);
  /* Out of the file being edited, then `then`: at once when nothing in it changed, else asked first. */
  const leaveFile = useCallback((then) => {
    const f = fileRef.current;
    if (f && !A.sameText(candRef.current ?? "", f.cli)) { setLeave({ then }); return; }
    closeFile();
    then?.();
  }, [closeFile]);
  const loadIntoEditor = useCallback((text) => leaveFile(() => {
    setCand(text);
    baseRef.current = runRef.current?.sha ?? null;
    setBase(baseRef.current);
    setTab("config");
  }), [setCand, leaveFile]);
  const editFile = useCallback((f) => leaveFile(() => {
    const next = { ...f, stash: { cand: candRef.current, base: baseRef.current, undo: undo.current } };
    fileRef.current = next; setFile(next); setSavedNote(null); rulesOpen.set = null;
    undo.current = { past: [], future: [] };
    commitCand(f.cli, null);
    setTab("config");
  }), [leaveFile]);

  const logout = useCallback(async () => {
    try { await api("/logout", { method: "POST" }); } catch { /* signed out either way */ }
    setMe(null); setNotice(t("login.signedOut"));
    fileRef.current = null; setFile(null); setSavedNote(null); discard();
  }, [t, discard]);

  const priv = me?.priv || 0;
  const dirty = file ? !A.sameText(cand ?? "", file.cli) : cand !== null && running && !A.sameText(cand, running.cli);
  useUnsaved(!!me && dirty);
  const stale = !file && cand !== null && running && base && base !== running.sha;
  // 告警與事件 just left of 系統 (the user: 告警與事件放到系統左邊)
  // the names and the order are GRISM Studio's: 總覽 封包處理 流量統計 系統 (the user: 把連接埠改成流量統計 然後跟封包處理交換位置)
  const TABS = [["overview", 1], ["config", 1], ["ports", 1], ["system", 1]];
  const sysPart = sysPartOf(tab);
  const group = groupOf(tab);
  const lastPage = useRef({});
  useEffect(() => { lastPage.current[group] = tab; }, [group, tab]);
  const goGroup = (id) => { if (id !== group) setTab(lastPage.current[id] || pageOf(id)); };
  const goSysPart = (k) => setTab(k === "settings" ? sysPageFor(priv) : k);
  const [subSlot, setSubSlot] = useState(null);      // the second row, where 封包處理 and 流量統計 put their pages (SubTabs)
  const hasSub = group === "config" || group === "ports";
  const ctx = { subSlot, t, call, me, priv, caps, running, loadRunning, cand, setCand, base, discard, dirty, stale, loadIntoEditor,
                file, editFile, closeFile, leaveFile, savedNote, setSavedNote,
                undo: undo.current, doUndo, doRedo, tab, setTab, lang };

  return (
    <div className={"gs-root mgr ga" + (theme === "light" ? " light" : "")}>
      {me === undefined ? <div className="mgr-center mgr-dim">{t("app.loading")}</div>
        : me === null ? <LoginView t={t} notice={notice} onDone={(u) => { setNotice(""); setMe(u); }} />
        : (
          <>
            <header className={"topbar mgr-top top-main" + (sysPart || hasSub ? "" : " alone")}>
              <Brand caps={caps} onClick={() => setTab("overview")} />
              <nav className="mgr-nav">
                {TABS.filter(([, p]) => priv >= p).map(([id]) => (
                  <button key={id} className={"ws-btn" + (group === id ? " on" : "")} aria-current={group === id ? "true" : undefined}
                    onClick={() => goGroup(id)}>
                    {t("tab." + id)}{id === "config" && dirty ? <span className="ga-dot" title={file ? t("fe.dirtyTip", { name: file.name }) : t("cfg.dirty")} /> : null}</button>
                ))}
              </nav>
              <span className="mgr-spacer" />
              {running?.pending && <PendingPill ctx={ctx} p={running.pending} />}
              {/* Opened through GRISM Manager (the user, 2026-12-14: 從manager開啟GRISM-A Studio 可以像GRISM一樣同頁面直接開啟):
                  which node this is, and the way back to the list -- GRISM Studio's own link */}
              {MANAGER && (
                <a className="mgr-back" href={MANAGER.home || "/"} title={t("mgr.backTip")}>
                  <span className="mgr-back-arrow" aria-hidden="true">←</span>{t("mgr.back")}
                  {MANAGER.node?.name && <span className="mgr-node" title={t("mgr.node") + " · " + t("mgr.via")}>{MANAGER.node.name}</span>}
                </a>
              )}
              <AlertBell t={t} alerts={alerts} canAck={priv >= A.PRIV.operator} onAck={ackAlert}
                onOpenEvents={() => setTab("events")} />
              <UserMenu t={t} me={me} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} onLogout={logout} call={call} />
            </header>
            {hasSub && <div className="subbar" key="sub"><div className="ga-subslot" ref={setSubSlot} /></div>}
            {sysPart && (
              <div className="subbar" key="sys">
                <nav className="tabs ws-tabs ga-systabs" aria-label={t("tab.system")}>
                  {SYS_PARTS.map((k) => (
                    <button key={k} type="button" className={"tab" + (sysPart === k ? " on" : "")} aria-current={sysPart === k ? "page" : undefined}
                      onClick={() => goSysPart(k)}>{t("sys.part." + k)}</button>
                  ))}
                </nav>
              </div>
            )}
            <main className="mgr-main">
              {runErr && <p className="set-hint err">{runErr}</p>}
              {tab === "overview" && <Overview ctx={ctx} />}
              {(tab === "ports" || PORT_PAGES.includes(tab)) && <PortsView ctx={ctx} />}
              {(tab === "config" || CFG_PAGES.includes(tab)) && <ConfigView ctx={ctx} />}
              {(tab === "events" || EVT_PAGES.includes(tab)) && <EventsTab ctx={ctx} />}
              {termOpen && <TerminalView ctx={ctx} hidden={tab !== "terminal"} onChanged={loadRunning} />}
              {tab === "status" && <StatusView ctx={ctx} />}
              {SET_PAGES.includes(tab) && (
                <div className="ga-page">
                  <SysNav ctx={ctx} />
                  {tab === "network" && <NetworkView ctx={ctx} />}
                  {tab === "portcfg" && <PortCfgView ctx={ctx} />}
                  {tab === "breakout" && <BreakoutView ctx={ctx} />}
                  {tab === "snmp" && <SnmpSyslogView ctx={ctx} />}
                  {tab === "icmp" && <IcmpView ctx={ctx} />}
                </div>
              )}
              {SYS_IDS.includes(tab) && !SET_PAGES.includes(tab) && (priv >= A.PRIV.admin ? (
                <div className="ga-page">
                  <SysNav ctx={ctx} />
                  {tab === "accounts" && <AccountsView ctx={ctx} />}
                  {tab === "signin" && <SigninView ctx={ctx} />}
                  {tab === "tokens" && <TokensCard ctx={ctx} />}
                  {tab === "backup" && <BackupView ctx={ctx} />}
                  {tab === "firmware" && <FirmwareView ctx={ctx} />}
                  {tab === "power" && <PowerView ctx={ctx} />}
                </div>) : <div className="ga-page"><SysNav ctx={ctx} /><NetworkView ctx={ctx} /></div>)}
              {tab !== "terminal" && <PageFooter lang={lang} product={"GRISM-A Studio " + STUDIO_VERSION
                + (caps?.device?.firmware ? " · GRISM-A " + caps.device.firmware : "") + (caps?.device?.agent ? " (agent " + caps.device.agent + ")" : "")} />}
              {leave && file && (
                <Modal title={t("fe.leaveTitle", { name: file.name })} warn onClose={() => setLeave(null)}>
                  <div className="mgr-form">
                    <p className="set-hint">{t("fe.leaveHint")}</p>
                    <div className="mgr-buttons">
                      <button className="copy-btn" onClick={() => setLeave(null)}>{t("fe.stay")}</button>
                      <button className="sys-refresh ga-danger" onClick={() => { const then = leave.then; setLeave(null); closeFile(); then?.(); }}>{t("fe.drop")}</button>
                    </div>
                  </div>
                </Modal>
              )}
            </main>
          </>
        )}
    </div>
  );
}

function Brand({ caps, onClick }) {
  return (
    <button className="brand mgr-brand" onClick={onClick} type="button">
      <span className="logo">◇</span><span className="brand-name" title="GRISM-A Studio">GRISM-A</span>
      {caps?.device?.model && <span className="brand-sub">{caps.device.model.replace(/^GRISM-A/, "")}</span>}
    </button>
  );
}

function Modal({ title, children, onClose, warn, wide }) {
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-scrim mgr-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={"modal mgr-modal" + (warn ? " modal-warn" : "") + (wide ? " ga-modal-wide" : "")} role="dialog" aria-modal="true">
        <div className="modal-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ sign-in */
function LoginView({ t, notice, onDone }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api("/direct_login", { method: "POST", body: { Username: u.trim(), Password: p, PasswordHash: await sha256Hex(p) } });
      onDone(await api("/grism/task/get_current_user"));
    } catch (ex) { setErr(ex.status === 429 ? t("login.held") : ex.status === 400 || ex.status === 401 ? t("login.bad") : ex.message); }
    finally { setBusy(false); setP(""); }
  };
  return (
    <div className="mgr-center">
      <form className="mgr-login" onSubmit={submit}>
        <Brand />
        <p className="mgr-dim">{t("login.lead")}</p>
        {notice && <p className="set-hint warn">{notice}</p>}
        <label className="ml"><span>{t("login.user")}</span>
          <input autoFocus autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} /></label>
        <label className="ml"><span>{t("login.password")}</span>
          <input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
        {err && <p className="set-hint err">{err}</p>}
        <button className="sys-refresh mgr-wide" disabled={busy || !u.trim() || !p}>{busy ? t("login.busy") : t("login.go")}</button>
      </form>
    </div>
  );
}

/* The bar's alert bell (the user, 2026-12-14: 也做出右邊小鈴鐺的功能), GRISM Studio's: how many alerts are in force,
   red while any is not acknowledged, amber when all are; a click lists them -- with 確認 for an operator -- and the
   last changes, and leads to 告警與事件. Acknowledging only quiets it: an alert stays until its condition clears. */
function AlertBell({ t, alerts, canAck, onAck, onOpenEvents }) {
  const [open, setOpen] = useState(false);
  const act = A.sortAlerts(alerts?.active);
  const unacked = act.filter((a) => !a.acked).length;
  const recent = (alerts?.events || []).slice(0, 8);
  return (
    <div className="mgr-user ga-bell">
      <button className={"acct-btn alert-btn" + (unacked ? " hot" : act.length ? " warm" : "") + (open ? " on" : "")}
        onClick={() => setOpen((v) => !v)} title={t("bell.tip")} aria-label={t("bell.tip")} aria-expanded={open}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        {act.length > 0 && <span className="alert-count">{act.length}</span>}
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <div className="mgr-menu alert-panel ga-bell-panel">
            <div className="alert-head">
              <strong>{t("ev.alerts")}</strong>
              {canAck && unacked > 1 && <button className="copy-btn" onClick={() => onAck("*")}>{t("ev.ackAll")}</button>}
            </div>
            {!alerts ? <p className="mgr-dim">{t("app.loading")}</p> : act.length === 0 ? <p className="mgr-dim">{t("ev.noAlerts")}</p> : (
              <ul className="alert-list">
                {act.map((a) => (
                  <li key={a.key} className={"alert-row" + (a.acked ? " acked" : "")}>
                    <span className="alert-dot" aria-hidden="true" />
                    <span className="alert-what"><SevTag t={t} s={a.severity} /> {A.alertText(a, t)}</span>
                    <span className="alert-when mgr-dim">{t("bell.since", { t: A.fmtTime(a.since) })}</span>
                    {a.acked ? <span className="alert-acked mgr-dim">{t("ev.acked")}</span>
                      : canAck && <button className="copy-btn alert-ack" title={t("ev.ackTip")} onClick={() => onAck(a.key)}>{t("ev.ack")}</button>}
                  </li>
                ))}
              </ul>
            )}
            {recent.length > 0 && (
              <>
                <div className="alert-sub">{t("bell.recent")}</div>
                <ul className="alert-events">
                  {recent.map((e, i) => (
                    <li key={i}><span className={"alert-kind " + e.kind}>{t(e.kind === "fired" ? "bell.fired" : "bell.cleared")}</span>
                      <span>{A.alertText(e, t)}</span><span className="mgr-dim mono">{A.fmtTime(e.ts)}</span></li>
                  ))}
                </ul>
              </>
            )}
            <div className="ga-bell-foot">
              <button type="button" className="copy-btn" onClick={() => { setOpen(false); onOpenEvents(); }}>{t("bell.all")}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UserMenu({ t, me, lang, setLang, theme, setTheme, onLogout, call }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const [pwDone, setPwDone] = useState(false);
  return (
    <div className="mgr-user">
      <button className={"acct-btn" + (open ? " on" : "")} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="acct-avatar" aria-hidden="true">{String(me.username || "?").slice(0, 1).toUpperCase()}</span>
        <span className="acct-name">{me.username}</span>
        <span className="acct-caret" aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <div className="mgr-menu">
            <div className="mgr-menu-who"><span className="mgr-dim">{t("menu.signedIn")}</span> <b>{me.username}</b>
              <span className="mgr-role">{t("role." + A.roleOf(me.priv))}</span></div>
            {me.source !== "tacacs" && me.auth === "session" && <button className="mgr-menu-item" onClick={() => { setOpen(false); setPw(true); }}>{t("acc.myPassword")}</button>}
            <div className="mgr-menu-row"><span>{t("menu.language")}</span>
              <span className="acct-seg">
                <button className={lang === "zh-TW" ? "on" : ""} onClick={() => setLang("zh-TW")}>中文</button>
                <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
              </span></div>
            <div className="mgr-menu-row"><span>{t("menu.theme")}</span>
              <span className="acct-seg">
                <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}>{t("menu.light")}</button>
                <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}>{t("menu.dark")}</button>
              </span></div>
            <button className="mgr-menu-item" onClick={() => { setOpen(false); onLogout(); }}>{t("menu.logout")}</button>
          </div>
        </>
      )}
      {pw && <PasswordDialog ctx={{ t, call }} name={me.username} own onClose={() => setPw(false)} onDone={() => { setPw(false); setPwDone(true); }} />}
      {pwDone && <Modal title={t("acc.myPassword")} onClose={() => setPwDone(false)}><div className="mgr-form"><p className="set-hint ok">{t("acc.myPasswordDone")}</p>
        <div className="mgr-buttons"><button className="sys-refresh" onClick={() => setPwDone(false)}>{t("common.ok")}</button></div></div></Modal>}
    </div>
  );
}

/* ------------------------------------------------------------------ a commit waiting for its confirmation */
function useCountdown(deadline) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useInterval(() => setNow(Date.now() / 1000), 1000, !!deadline);
  return deadline ? Math.max(0, Math.round(deadline - now)) : 0;
}

function PendingPill({ ctx, p }) {
  const left = useCountdown(p.deadline);
  return (
    <button className="ga-pending-pill" onClick={() => ctx.setTab("config")} title={ctx.t("pend.pillTip")}>
      {ctx.t("pend.pill", { rev: p.rev, s: left })}
    </button>
  );
}

function PendingBanner({ ctx }) {
  const { t, call, running, loadRunning, priv } = ctx;
  const p = running?.pending;
  const left = useCountdown(p?.deadline);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  if (!p) return null;
  const act = async (what, path) => {
    setBusy(what); setErr("");
    try { await call(path, { method: "POST", body: {} }); await loadRunning(); }
    catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  return (
    <div className="ga-pending">
      <div>
        <b>{t("pend.title", { rev: p.rev })}</b>
        <span className="mgr-dim"> · {t("pend.by", { who: p.who || "?", via: p.via || "" })}</span>
        <div className="ga-pending-left">{t("pend.left", { s: left, prev: p.previous })}</div>
        {err && <p className="set-hint err">{err}</p>}
      </div>
      {priv >= A.PRIV.operator && (
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={!!busy} onClick={() => act("rb", "/grisma/config/rollback")}>
            {busy === "rb" ? t("common.working") : t("pend.rollback")}</button>
          <button className="sys-refresh" disabled={!!busy} onClick={() => act("ok", "/grisma/config/confirm")}>
            {busy === "ok" ? t("common.working") : t("pend.confirm")}</button>
        </div>
      )}
    </div>
  );
}

/* ================================================================== overview */
function Card({ label, value, sub, tone, onClick }) {
  return (
    <div className={"mgr-card" + (tone ? " " + tone : "") + (onClick ? " click" : "")} onClick={onClick}>
      <div className="mgr-card-v">{value}</div>
      <div className="mgr-card-k">{label}{sub ? <span className="mgr-dim"> · {sub}</span> : null}</div>
    </div>
  );
}

function Overview({ ctx }) {
  const { t, call, caps, running, setTab } = ctx;
  const [stats, setStats] = useState(null);
  const [sys, setSys] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [events, setEvents] = useState([]);
  /* Each card as soon as its own answer is in: the system status reads the fans, which took up to 1.2 s on an
     AS5835 (agent 0.23.4 keeps the sampler's reading), and every number used to wait for the slowest of the four
     (the user: 首頁總覽進去會卡一陣子上面的數字才會跳出來). */
  const load = useCallback(() => Promise.allSettled([
    call("/grism/task/get_lite_statistics_json").then(setStats),
    call("/grism/task/get_system_status").then(setSys),
    call("/grism/task/get_alerts").then(setAlerts),
    call("/grism/task/get_events?limit=8").then((e) => setEvents((e.events || []).slice().reverse())),
  ]), [call]);
  useEffect(() => { load(); }, [load]);
  useReload(load, 5000);
  const ports = (stats?.statistics || []).filter((p) => p.enable !== false);
  const up = ports.filter((p) => p.linkStatus).length;
  const inM = ports.reduce((s, p) => s + (p.inMbps || 0), 0), outM = ports.reduce((s, p) => s + (p.outMbps || 0), 0);
  const cpu = A.cpuParts(sys?.cpu_usage).total;
  const mem = A.memPct(sys?.mem_usage);
  const temps = Object.values(sys?.Temperature || {}).map((v) => parseFloat(v)).filter((v) => !Number.isNaN(v));
  const ft = A.flowTables(sys)?.[0];                 // the fullest of the chip's rule tables
  const act = A.sortAlerts(alerts?.active);
  const sum = running ? A.readConfig(running.cli) : null;
  const dev = caps?.device || {};
  return (
    <div className="ga-page">
      <PendingBanner ctx={ctx} />
      <div className="mgr-cards">
        <Card label={t("ov.links")} value={stats ? `${up} / ${ports.length}` : "–"} tone={up ? "ok" : ""} onClick={() => setTab("ports")} />
        <Card label={t("ov.traffic")} value={stats ? `${A.fmtRate(inM)} · ${A.fmtRate(outM)}` : "–"} onClick={() => setTab("ports")} />
        <Card label={t("ov.alerts")} value={alerts ? act.length : "–"} tone={act.some((a) => !a.acked) ? "bad" : act.length ? "" : "ok"} onClick={() => setTab("events")} />
        <Card label={t("ov.revision")} value={running ? "#" + running.rev : "–"} sub={running?.by || running?.via || ""} onClick={() => setTab("history")} />
        <Card label={t("ov.cpu")} value={cpu == null ? "–" : cpu + "%"} tone={cpu >= 90 ? "bad" : ""} />
        <Card label={t("ov.mem")} value={mem == null ? "–" : mem + "%"} tone={mem >= 90 ? "bad" : ""} />
        <Card label={t("ov.temp")} value={temps.length ? Math.max(...temps).toFixed(0) + " °C" : "–"} />
        {ft && <Card label={t("ft.title")} sub={ft.name} value={ft.pct + "%"} tone={ft.tone === "ok" ? "" : "bad"} onClick={() => setTab("status")} />}
      </div>
      <div className="sys-grid">
        <div className="sys-card">
          <div className="sys-card-title">{t("ov.device")}</div>
          <dl className="mgr-kv">
            <dt>{t("sys.model")}</dt><dd>{dev.model || "–"} <span className="mgr-dim">{dev.hardware}</span></dd>
            <dt>{t("sys.firmware")}</dt><dd className="mono">{dev.firmware || "–"}</dd>
            <dt>{t("sys.agent")}</dt><dd className="mono">{dev.agent || "–"} <span className="mgr-dim">({(dev.revision || "").slice(0, 8)})</span></dd>
            <dt>PicOS</dt><dd className="mono">{dev.picos || "–"}</dd>
            <dt>{t("sys.uptime")}</dt><dd className="mono">{sys?.uptime || "–"}</dd>
            <dt>{t("sys.serial")}</dt><dd className="mono">{dev.serial || "–"}</dd>
          </dl>
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("ov.config")}
            <button className="copy-btn ga-ml-auto" onClick={() => setTab("config")}>{t("ov.openConfig")}</button></div>
          {running ? (
            <dl className="mgr-kv">
              <dt>{t("ov.revision")}</dt><dd className="mono">#{running.rev} · {A.fmtTime(running.ts)}</dd>
              <dt>{t("hist.who")}</dt><dd>{running.by || "–"} <span className="mgr-dim">{viaText(t, running.via)}</span></dd>
              <dt>{t("cfg.rules")}</dt><dd>{t("ov.rulesSum", A.countRules(sum))}</dd>
              <dt>{t("cfg.filters")}</dt><dd>{sum.filters.length}</dd>
              <dt>{t("cfg.outputs")}</dt><dd>{sum.outputs.length}</dd>
              {sum.macros.length > 0 && <><dt>{t("ov.macros")}</dt><dd className="mono">{sum.macros.map((b) => b.macro).join(", ")}</dd></>}
              {sum.matchMode && <><dt>{t("ov.matchMode")}</dt><dd className="mono">{sum.matchMode}</dd></>}
            </dl>
          ) : <p className="mgr-dim">{t("app.loading")}</p>}
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("ov.activeAlerts")}</div>
          {!alerts ? <p className="mgr-dim">{t("app.loading")}</p> : act.length === 0 ? <p className="mgr-dim">{t("ev.noAlerts")}</p> : (
            <ul className="ga-alerts">{act.map((a) => <li key={a.key} className={"sev-" + a.severity + (a.acked ? " ga-acked" : "")}><SevTag t={t} s={a.severity} /> {A.alertText(a, t)}{a.acked && <span className="mgr-dim"> · {t("ev.acked")}</span>}</li>)}</ul>
          )}
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("ov.recent")}
            <button className="copy-btn ga-ml-auto" onClick={() => setTab("events")}>{t("ov.allEvents")}</button></div>
          {events.length === 0 ? <p className="mgr-dim">{t("ev.none")}</p> : (
            <ul className="mgr-evlist">{events.map((e) => <li key={e.id}><span className="mgr-dim mono">{A.fmtTime(e.ts)}</span> {e.text}</li>)}</ul>
          )}
        </div>
      </div>
    </div>
  );
}

function SevTag({ t, s }) {
  return <span className={"ga-sev " + (s || "")}>{t("sev." + (s || "info"))}</span>;
}

function viaText(t, via) {
  if (!via) return "";
  const k = "via." + via.replace(/\s+/g, "-");
  const s = t(k);
  return s === k ? via : s;
}

/* ================================================================== ports */
function PortsView({ ctx }) {
  const { t, call, caps, priv } = ctx;
  const [stats, setStats] = useState(null);
  const [err, setErr] = useState("");
  // the open port, and where its card is drawn: under the front panel (a tile clicked) or right under its own row
  // (the user: 連接埠點開直接在下方展開細節 再點一下收回) -- a second click on the same tile or row folds it away
  const [open, setOpen] = useState(null);           // { name, at: "panel" | "row" }
  const sel = open?.name || null;
  const toggle = (name, at) => setOpen(open && open.name === name && open.at === at ? null : { name, at });
  const setSel = (name) => setOpen(name ? { name, at: "panel" } : null);
  const [q, setQ] = useState("");
  const [onlyUp, setOnlyUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [optics, setOptics] = useState(null);
  const load = useCallback(async () => {
    try { setStats(await call("/grism/task/get_lite_statistics_json")); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  const loadOptics = useCallback(async () => {
    try { setOptics((await call("/grisma/optics")).ports); } catch { setOptics([]); }
  }, [call]);
  useEffect(() => { load(); loadOptics(); }, [load, loadOptics]);
  const page = PORT_PAGES.includes(ctx.tab) ? ctx.tab : "ports";
  useEffect(() => {
    if (page === "optics" && optics && scrollToRow) { const id = scrollToRow; scrollToRow = null; setTimeout(() => scrollToId(id), 200); }
  }, [page, optics]);
  useReload(load, 5000);
  useReload(loadOptics, 30000);
  const byName = useMemo(() => Object.fromEntries((stats?.statistics || []).map((p) => [p.name, p])), [stats]);
  const detailOf = (name) => <PortDetail t={t} call={call} p={byName[name]} cap={(caps?.ports || []).find((x) => x.name === name)} mod={modOf(name)}
    onClose={() => setOpen(null)} onOptics={(port) => { scrollToRow = "ga-opt-" + port; setOpen(null); ctx.setTab("optics"); }} />;
  const optBad = (optics || []).filter((m) => m.plugged && !m.no_light && (m.state === "alarm" || m.state === "warning")).length;
  // a module is the front port's: P49_1..4 share P49's
  const modOf = (name) => (optics || []).find((m) => m.port === String(name).replace(/_\d+$/, "") && m.plugged);
  const ports = caps?.ports || stats?.statistics || [];
  const groups = A.panelGroups(ports);
  const rows = (stats?.statistics || []).filter((p) => (!onlyUp || p.linkStatus) && (!q || (p.name + " " + p.physical).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => A.comparePorts(a.name, b.name));
  const clear = async () => {
    setBusy(true);
    try { await call("/grism/task/clear_counters", { method: "POST" }); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const tile = (p) => {
    const s = byName[p.name] || {};
    const m = modOf(p.name);
    const cls = "ga-port" + (s.linkStatus ? " up" : "") + (s.enable === false || p.enable === false ? " off" : "") + (sel === p.name ? " sel" : "")
      + ((s.inMbps || s.outMbps) ? " busy" : "") + (m ? " mod" : "") + (m && !m.no_light && (m.state === "alarm" || m.state === "warning") ? " mod-" + m.state : "");
    return (
      <button key={p.name} className={cls} onClick={() => toggle(p.name, "panel")}
        title={`${p.name} · ${p.physical || ""} · ${s.linkStatus ? t("ports.up") + " " + A.fmtSpeed(s.speed) : t("ports.down")}${m ? " · " + [m.standard || m.type, m.vendor, m.part].filter(Boolean).join(" ") : ""}`}>
        <span>{p.name.replace(/^P/, "")}</span>
      </button>
    );
  };
  return (
    <div className="ga-page">
      <div className="mgr-toolbar">
        <span className="mgr-spacer" />
        {page === "ports" && stats && <span className="mgr-dim">{t("ports.sample", { s: stats.sample_seconds || 5 })}</span>}
        {page === "ports" && priv >= A.PRIV.operator && <button className="copy-btn" disabled={busy} onClick={clear}>{t("ports.clear")}</button>}
      </div>
      <SubTabs ctx={ctx} name="ports" on={page} onPick={ctx.setTab} pages={[["ports", t("ports.page")],
        ["optics", <>{t("opt.title")}{optics ? <span className="ga-count">{optics.filter((m) => m.plugged).length}</span> : null}
          {optBad > 0 && <span className="ga-count mgr-bad" title={t("opt.jumpBad", { n: optBad })}>⚠ {optBad}</span>}</>]]} />
      {err && <p className="set-hint err">{err}</p>}
      {page === "optics" ? (
        <OpticsTable t={t} list={optics} sel={sel} onPick={(n) => toggle(n, "row")}
          detail={(n) => byName[n] && <PortDetail t={t} call={call} p={byName[n]} cap={(caps?.ports || []).find((x) => x.name === n)} mod={modOf(n)}
            onClose={() => setOpen(null)} />} />
      ) : (<>
      <div className="ga-panel">
        {groups.map((g) => (
          <div key={g.kind} className={"ga-panel-group " + g.kind}>
            <div className="ga-panel-row">{g.top.map(tile)}</div>
            {g.bottom.length > 0 && <div className="ga-panel-row">{g.bottom.map(tile)}</div>}
            {g.lanes.length > 0 && <div className="ga-panel-row lanes">{g.lanes.map(tile)}</div>}
          </div>
        ))}
      </div>
      <div className="ga-legend mgr-dim"><i className="up" /> {t("ports.up")} <i /> {t("ports.down")} <i className="off" /> {t("ports.disabled")}
        <i className="mod" /> {t("opt.legend")}</div>
      {open?.at === "panel" && byName[sel] && detailOf(sel)}
      <div className="mgr-toolbar ga-mt">
        <input className="mgr-search" placeholder={t("ports.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="ga-check"><input type="checkbox" checked={onlyUp} onChange={(e) => setOnlyUp(e.target.checked)} /> {t("ports.onlyUp")}</label>
      </div>
      <div className="mgr-table-wrap">
        <table className="acct-table mgr-table ga-ports-table">
          <thead><tr>
            <th>{t("ports.port")}</th><th>{t("ports.physical")}</th><th>{t("ports.link")}</th>
            <th className="num">{t("ports.in")}</th><th className="num">{t("ports.out")}</th>
            <th className="num">{t("ports.inPps")}</th><th className="num">{t("ports.outPps")}</th>
            <th className="num">{t("ports.drops")}</th><th className="num">{t("ports.errors")}</th>
          </tr></thead>
          <tbody>
            {rows.map((p) => (
              <Fragment key={p.name}>
              <tr className={"ga-clickrow" + (sel === p.name ? " on" : "")} onClick={() => toggle(p.name, "row")}>
                <td className="mgr-name">{p.name}</td>
                <td className="mono mgr-dim">{p.physical}</td>
                <td>{p.enable === false ? <span className="mgr-dim">{t("ports.disabled")}</span>
                  : <span className={"mgr-st " + (p.linkStatus ? "ok" : "")}><i />{p.linkStatus ? A.fmtSpeed(p.speed) || t("ports.up") : t("ports.down")}</span>}</td>
                <td className="num mono">{A.fmtRate(p.inMbps)}</td><td className="num mono">{A.fmtRate(p.outMbps)}</td>
                <td className="num mono">{A.fmtCount(p.inPps)}</td><td className="num mono">{A.fmtCount(p.outPps)}</td>
                <td className={"num mono" + (p.inDrops + p.outDrops ? " mgr-bad" : "")}>{A.fmtCount((p.inDrops || 0) + (p.outDrops || 0))}</td>
                <td className={"num mono" + (p.inErrors + p.outErrors ? " mgr-bad" : "")}>{A.fmtCount((p.inErrors || 0) + (p.outErrors || 0))}</td>
              </tr>
              {open?.at === "row" && sel === p.name && <tr className="ga-detail-row"><td colSpan={9}>{detailOf(p.name)}</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      </>)}
    </div>
  );
}

/* ------------------------------------------------------------------ optics */
const OPT_TIP = (t, thr) => (thr ? t("opt.thr", { ha: thr[0], la: thr[1], hw: thr[2], lw: thr[3] }) : "");

function OptVal({ t, x, unit, dbm, thr }) {
  if (!x) return <span className="mgr-dim">–</span>;
  const txt = dbm ? (x.dbm != null ? x.dbm.toFixed(2) + " dBm" : "–") : x.v + " " + unit;
  return <span className={"ga-opt " + (x.state || "")} title={(dbm ? x.v + " mW" : "") + (thr ? (dbm ? " · " : "") + OPT_TIP(t, thr) : "")}>{txt}</span>;
}

function OptLanes({ t, list, unit, dbm, thr }) {
  if (!list || !list.length) return <span className="mgr-dim">–</span>;
  return <span className="ga-lanes">{list.map((x, i) => <OptVal key={i} t={t} x={x} unit={unit} dbm={dbm} thr={thr} />)}</span>;
}

function OptState({ t, m }) {
  if (m.no_light) return <span className="ga-state" title={t("opt.noLightTip")}>{t("opt.noLight")}</span>;
  if (!m.state) return <span className="mgr-dim">{t("opt.noThr")}</span>;
  return <span className={"ga-state " + (m.state === "ok" ? "current" : "bad")}>{t("opt.st." + m.state)}</span>;
}

function OpticsTable({ t, list, onPick, sel, detail }) {
  if (list === null) return null;
  const mods = list.filter((m) => m.plugged);
  return (
    <div className="ga-mt2" id="ga-optics">
      <div className="mgr-toolbar"><h2 className="mgr-h2">{t("opt.title")}</h2><span className="mgr-spacer" />
        <span className="mgr-dim">{t("opt.count", { n: mods.length, cages: list.length })}</span></div>
      {mods.length === 0 ? <p className="mgr-empty">{t("opt.none")}</p> : (
        <div className="mgr-table-wrap">
          <table className="acct-table mgr-table ga-optics">
            <thead><tr><th>{t("ports.port")}</th><th>{t("opt.module")}</th><th>{t("opt.vendor")}</th><th className="num">{t("opt.wave")}</th>
              <th className="num">{t("opt.temp")}</th><th className="num">{t("opt.vcc")}</th><th className="num">{t("opt.bias")}</th>
              <th className="num">{t("opt.tx")}</th><th className="num">{t("opt.rx")}</th><th>{t("opt.state")}</th></tr></thead>
            <tbody>{mods.map((m) => {
              const th = m.thresholds || {};
              return (
                <Fragment key={m.port}>
                <tr id={"ga-opt-" + m.port} className={"ga-clickrow" + (sel === m.port ? " on" : "")} onClick={() => onPick(m.port)}>
                  <td className="mgr-name">{m.port}{m.link ? <span className="mgr-ok"> ●</span> : null}</td>
                  <td>{m.standard || m.type}<div className="mgr-dim ga-note">{m.type} · {m.connector}</div></td>
                  <td>{m.vendor}<div className="mgr-dim ga-note mono">{m.part} · {m.serial}</div></td>
                  <td className="num mono">{m.wavelength ? m.wavelength + " nm" : "–"}</td>
                  <td className="num mono"><OptVal t={t} x={m.temperature && { v: m.temperature.c, state: m.temperature.state }} unit="°C" thr={th.temperature} /></td>
                  <td className="num mono"><OptVal t={t} x={m.voltage} unit="V" thr={th.voltage} /></td>
                  <td className="num mono"><OptLanes t={t} list={m.bias} unit="mA" thr={th.bias} /></td>
                  <td className="num mono"><OptLanes t={t} list={m.tx} dbm thr={th.tx_mw} /></td>
                  <td className="num mono"><OptLanes t={t} list={m.rx} dbm thr={th.rx_mw} /></td>
                  <td><OptState t={t} m={m} /></td>
                </tr>
                {sel === m.port && detail && <tr className="ga-detail-row"><td colSpan={10}>{detail(m.port)}</td></tr>}
                </Fragment>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <p className="set-hint">{t("opt.hint")}</p>
    </div>
  );
}

// the statistics Detail page's counters (dump-interfaces), Tx and Rx side by side; rows only one side has are "–"
// on the other; an error row that is not zero is red
const DETAIL_ROWS = [
  ["unicast"], ["multicast"], ["broadcast"],
  ["64", "size"], ["65-127", "size"], ["128-255", "size"], ["256-511", "size"], ["512-1023", "size"], ["1024-1518", "size"],
  ["oversize", "bad"], ["undersize", "bad"], ["mtu_exceeded", "bad"],
  ["good"], ["discarded", "bad"], ["errors", "bad"], ["fcs", "bad"], ["alignment", "bad"],
  ["collisions", "bad"], ["single_collision", "bad"], ["multiple_collision", "bad"], ["late_collision", "bad"],
  ["excessive_collision", "bad"], ["deferred", "bad"], ["pause"],
];

function PortCounters({ t, call, port }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try { setD(await call(`/grisma/port_detail?port=${encodeURIComponent(port)}`)); setErr(""); } catch (e) { setErr(e.message); }
  }, [call, port]);
  useEffect(() => { setD(null); load(); }, [load]);
  useReload(load, 5000);
  if (err) return <p className="set-hint err">{err}</p>;
  if (!d) return null;
  // as the card's own drops and errors read (the user: 比照上方 丟棄 錯誤的顯示方式): in = received, out = transmitted
  const side = (k) => [d.rx[k] !== undefined ? "in " + A.fmtCount(d.rx[k]) : null, d.tx[k] !== undefined ? "out " + A.fmtCount(d.tx[k]) : null]
    .filter(Boolean).join(" · ");
  return (
    <dl className="mgr-kv ga-kv2">
      {DETAIL_ROWS.filter(([k]) => d.tx[k] !== undefined || d.rx[k] !== undefined).map(([k, kind]) => {
        const bad = kind === "bad" && ((d.tx[k] || 0) + (d.rx[k] || 0)) > 0;
        return (
          <Fragment key={k}>
            <dt>{kind === "size" ? t("pd.size", { n: k }) : t("pd." + k)}</dt>
            <dd className={"mono" + (bad ? " mgr-bad" : "")}>{side(k)}</dd>
          </Fragment>
        );
      })}
    </dl>
  );
}

function PortDetail({ t, call, p, cap, mod, onClose, onOptics }) {
  return (
    <div className="sys-card ga-port-detail">
      <div className="sys-card-title">{p.name} <span className="mgr-dim mono">{p.physical} · OF {p.ofport}</span>
        <button className="copy-btn ga-ml-auto" onClick={onClose}>✕</button></div>
      <dl className="mgr-kv ga-kv2">
        <dt>{t("ports.link")}</dt><dd>{p.linkStatus ? t("ports.up") + " " + A.fmtSpeed(p.speed) : t("ports.down")}</dd>
        <dt>{t("ports.speeds")}</dt><dd>{(cap?.speeds || []).join(", ") || "–"}{cap?.breakoutable ? " · " + t("ports.breakoutable") : ""}</dd>
        <dt>{t("ports.in")}</dt><dd className="mono">{A.fmtRate(p.inMbps)} · {A.fmtCount(p.inPps)} pps</dd>
        <dt>{t("ports.out")}</dt><dd className="mono">{A.fmtRate(p.outMbps)} · {A.fmtCount(p.outPps)} pps</dd>
        <dt>{t("ports.inTotal")}</dt><dd className="mono">{A.fmtCount(p.inPackets)} pkts · {A.fmtBytes(p.inOctets)}</dd>
        <dt>{t("ports.outTotal")}</dt><dd className="mono">{A.fmtCount(p.outPackets)} pkts · {A.fmtBytes(p.outOctets)}</dd>
        <dt>{t("ports.drops")}</dt><dd className="mono">in {p.inDrops} · out {p.outDrops}</dd>
        <dt>{t("ports.errors")}</dt><dd className="mono">in {p.inErrors} · out {p.outErrors}</dd>
      </dl>
      {call && <PortCounters t={t} call={call} port={p.name} />}
      {mod && (
        <>
          <div className="ga-opt-head">{t("opt.module")} {mod.port !== p.name ? <span className="mgr-dim">({mod.port})</span> : null} <OptState t={t} m={mod} />
            {onOptics && <a className="mgr-link ga-ml-auto" href="#optics" onClick={(e) => { e.preventDefault(); onOptics(mod.port); }}>{t("opt.inTable")} →</a>}</div>
          <dl className="mgr-kv ga-kv2">
            <dt>{t("opt.module")}</dt><dd>{mod.standard || "–"} · {mod.type} · {mod.connector}</dd>
            <dt>{t("opt.vendor")}</dt><dd>{mod.vendor} <span className="mono">{mod.part}</span></dd>
            <dt>{t("opt.serial")}</dt><dd className="mono">{mod.serial}</dd>
            <dt>{t("opt.wave")}</dt><dd className="mono">{mod.wavelength ? mod.wavelength + " nm" : "–"}{mod.reach ? " · " + Object.entries(mod.reach).map(([k, v]) => k.toUpperCase() + " " + v).join(", ") : ""}</dd>
            <dt>{t("opt.temp")}</dt><dd className="mono"><OptVal t={t} x={mod.temperature && { v: mod.temperature.c, state: mod.temperature.state }} unit="°C" thr={mod.thresholds?.temperature} /></dd>
            <dt>{t("opt.vcc")}</dt><dd className="mono"><OptVal t={t} x={mod.voltage} unit="V" thr={mod.thresholds?.voltage} /></dd>
            <dt>{t("opt.bias")}</dt><dd className="mono"><OptLanes t={t} list={mod.bias} unit="mA" thr={mod.thresholds?.bias} /></dd>
            <dt>{t("opt.tx")}</dt><dd className="mono"><OptLanes t={t} list={mod.tx} dbm thr={mod.thresholds?.tx_mw} /></dd>
            <dt>{t("opt.rx")}</dt><dd className="mono"><OptLanes t={t} list={mod.rx} dbm thr={mod.thresholds?.rx_mw} /></dd>
          </dl>
        </>
      )}
    </div>
  );
}

/* ================================================================== the configuration */

/* An input that hands its value over on blur or Enter (Escape puts the old one back): an edit of a table cell
   rewrites the text, and a half-typed field name must not take its row away while it is being typed. */
function CellInput({ value, onCommit, className = "", list, placeholder, disabled, autoFocus, mono = true }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => { if (v !== value) onCommit(v); };
  return (
    <input className={(mono ? "mono " : "") + "ga-cell " + className} value={v} list={list} placeholder={placeholder} disabled={disabled}
      autoFocus={autoFocus} onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { setV(value); } }} />
  );
}

function ConfigView({ ctx }) {
  const { t, call, running, cand, setCand, discard, dirty, stale, priv, undo, doUndo, doRedo, caps, file } = ctx;
  const [sub0, setSub0] = useState("rules");
  const [saving, setSaving] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const sub = CFG_PAGES.includes(ctx.tab) ? ctx.tab : sub0;
  const editing = !CFG_PAGES.includes(sub);
  const setSub = (id) => {
    ctx.setSavedNote(null);                        // said once: another page and back does not say it again
    if (CFG_PAGES.includes(id)) { ctx.setTab(id); return; }
    if (CFG_PAGES.includes(ctx.tab)) ctx.setTab("config");
    setSub0(id);
  };
  const [check, setCheck] = useState(null);      // { busy } | result | { error, line }
  const [commitOpen, setCommitOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [jump, setJump] = useState(0);
  const [schema, setSchema] = useState(null);
  const text = cand ?? running?.cli ?? "";
  const cfg = useMemo(() => A.readConfig(text), [text]);
  const canEdit = priv >= A.PRIV.operator;
  useEffect(() => { call("/grisma/schema").then(setSchema).catch(() => {}); }, [call]);
  useEffect(() => { setCheck(null); }, [text]);
  // a file opened: from its rules on; a result of the running configuration's is not its own
  useEffect(() => { if (file) { setSub0("rules"); setResult(null); } }, [file]);
  useEffect(() => {
    if (!editing) return undefined;                  // nor an undo nobody sees
    const k = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target?.tagName === "TEXTAREA" || e.target?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
      if (e.key.toLowerCase() === "y") { e.preventDefault(); doRedo(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [doUndo, doRedo, editing]);
  if (!running) return <p className="mgr-dim">{t("app.loading")}</p>;
  const ref = file ? file.cli : running.cli;             // what the changes are counted and compared against
  if (running.error && cand === null) return <p className="set-hint err">{t("cfg.unreadable", { e: running.error })}</p>;
  const diff = A.diffCounts(A.diffLines(ref, text));
  const runCheck = async () => {
    setCheck({ busy: true });
    try { setCheck(await call("/grisma/config/check", { method: "POST", body: { cli: text } })); }
    catch (e) { setCheck({ ok: false, error: e.message, line: A.errorLine(e.message, e.body?.line) }); }
  };
  // the file saved under its own name: checked by x2s there, nothing sent to the switch; back to the list, which says so
  const saveFile = async () => {
    setSaving(true); setCheck(null);
    try {
      const r = await call("/grisma/saved/save", { method: "POST", body: { name: file.name, cli: text, base: file.sha } });
      ctx.closeFile(); ctx.setSavedNote(r); ctx.setTab("saved");
    } catch (e) { setCheck({ ok: false, error: e.message, line: A.errorLine(e.message, e.body?.line), save: true }); }
    finally { setSaving(false); }
  };
  const SUBS = [["rules", cfg.rules.length], ["filters", cfg.filters.length], ["outputs", cfg.outputs.length], ["macros", cfg.macros.length], ["text", null], ["compare", dirty ? diff.added + diff.removed : null],
    ...(file ? [] : [["openflow", null], ["history", null], ["saved", null]])];
  return (
    <div className="ga-page ga-config">
      <PendingBanner ctx={ctx} />
      {/* what works on the text being edited: on the pages that edit it or show it, not on OpenFlow, the history and Export / Import
          (the user: 上下一步 捨棄變更 檢查 提交 應該不用每個切換都出現); the dot beside 封包處理 says there what is not committed */}
      {editing && <div className={"ga-cfgbar" + (file ? " ga-filebar" : "")}>
        <div className="ga-cfgstate">
          {file ? <>
            <span className="ga-file-name">{t("fe.editing")} <b>{file.name}</b></span>
            <span className={"ga-chip " + (dirty ? "warn" : "ok")}>{dirty ? t("fe.dirtyN", { a: diff.added, r: diff.removed }) : t("fe.clean")}</span>
          </> : dirty ? <span className="ga-chip warn">{t("cfg.dirtyN", { a: diff.added, r: diff.removed })}</span>
            : <span className="ga-chip ok">{t("cfg.synced", { rev: running.rev })}</span>}
          {stale && <span className="ga-chip bad" title={t("cfg.staleTip")}>{t("cfg.stale")}</span>}
        </div>
        <span className="mgr-spacer" />
        {canEdit && <>
          <button className="copy-btn" disabled={!undo.past.length} onClick={doUndo} title={t("cfg.undo") + " (Ctrl+Z)"}>↶</button>
          <button className="copy-btn" disabled={!undo.future.length} onClick={doRedo} title={t("cfg.redo") + " (Ctrl+Shift+Z)"}>↷</button>
          {file ? <>
            <button className="copy-btn" disabled={saving} onClick={() => ctx.leaveFile(() => ctx.setTab("saved"))}>{t("fe.leave")}</button>
            <button className="copy-btn" disabled={saving} onClick={() => setCopyOpen(true)}>{t("fe.saveAs")}</button>
            <button className="sys-refresh" disabled={!dirty || saving} onClick={saveFile}>{saving ? t("sv.busy") : t("fe.save")}</button>
          </> : <>
          <button className="copy-btn" disabled={cand === null} onClick={discard}>{t("cfg.discard")}</button>
          <button className="copy-btn" disabled={check?.busy} onClick={runCheck}>{check?.busy ? t("cfg.checking") : t("cfg.check")}</button>
          <button className="sys-refresh" disabled={!dirty || !!running.pending} title={running.pending ? t("cfg.pendingFirst") : ""}
            onClick={() => { setResult(null); setCommitOpen(true); }}>{t("cfg.commit")}</button>
          </>}
        </>}
      </div>}
      {file && <p className="set-hint ga-filehint">{t("fe.hint")}</p>}
      {editing && stale && <p className="set-hint warn">{t("cfg.staleLong", { rev: running.rev, who: running.by || running.via || "?" })}</p>}
      {editing && check && !check.busy && <CheckResult t={t} r={check} onLine={(n) => { setSub("text"); setJump(n); }} />}
      {editing && result && <CommitResult t={t} r={result} onClose={() => setResult(null)} />}
      <SubTabs ctx={ctx} name="config" on={sub} onPick={setSub} pages={SUBS.map(([id, n]) =>
        [id, <>{t("cfg." + id)}{n ? <span className="ga-count" title={id === "compare" ? "" : t("cfg.countTip", { n })}>{n}</span> : null}</>])} />
      {sub !== "text" && sub !== "compare" && !CFG_PAGES.includes(sub) && cfg.other.length > 0 && (
        <p className="set-hint">{t("cfg.otherBlocks", { n: cfg.other.length, words: [...new Set(cfg.other.map((b) => b.word || "?"))].join(", ") })}
          {" "}<button className="mgr-link" onClick={() => setSub("text")}>{t("cfg.toText")}</button></p>
      )}
      {sub === "rules" && <RulesTab key={file?.name || ""} ctx={ctx} cfg={cfg} text={text} setText={setCand} canEdit={canEdit} />}
      {sub === "filters" && <FiltersTab ctx={ctx} cfg={cfg} text={text} setText={setCand} canEdit={canEdit} />}
      {sub === "outputs" && <OutputsTab ctx={ctx} cfg={cfg} text={text} setText={setCand} canEdit={canEdit} />}
      {sub === "macros" && <MacrosTab ctx={ctx} cfg={cfg} text={text} setText={setCand} canEdit={canEdit} onText={() => setSub("text")} />}
      {sub === "text" && <TextTab t={t} call={call} text={text} setText={setCand} canEdit={canEdit} errLine={check?.ok === false ? check.line : 0}
        errMsg={check?.ok === false ? check.error : ""} jump={jump} />}
      {sub === "compare" && <DiffView t={t} a={ref} b={text} aLabel={file ? t("fe.asSaved", { name: file.name }) : t("cfg.running", { rev: running.rev })} bLabel={file ? t("fe.edited") : t("cfg.candidate")} />}
      {sub === "openflow" && <OpenFlowView ctx={ctx} />}
      {sub === "history" && <HistoryView ctx={ctx} />}
      {sub === "saved" && <SavedView ctx={ctx} embedded />}
      {commitOpen && <CommitDialog ctx={ctx} text={text} onClose={() => setCommitOpen(false)}
        onDone={(r) => { setCommitOpen(false); setResult(r); }} />}
      {copyOpen && file && <SaveDialog ctx={ctx} copyOf={file.name} onClose={() => setCopyOpen(false)}
        onDone={(_, r) => { setCopyOpen(false); ctx.closeFile(); ctx.setSavedNote(r); ctx.setTab("saved"); }} />}
    </div>
  );
}

function planWords(t) {
  return { flows: t("plan.flows"), groups: t("plan.groups"), kept: t("plan.kept"), changed: t("plan.changed"), added: t("plan.added"),
           removed: t("plan.removed"), nothing: t("plan.nothing") };
}

function CheckResult({ t, r, onLine }) {
  if (r.ok === false) {
    return (
      <div className="ga-result bad">
        <b>{t(r.save ? "fe.notSaved" : "chk.refused")}</b> <span className="mono">{r.error}</span>
        {r.line > 0 && <> <button className="mgr-link" onClick={() => onLine(r.line)}>{t("chk.toLine", { n: r.line })}</button></>}
      </div>
    );
  }
  return (
    <div className={"ga-result " + ((r.overlaps || []).length ? "warn" : "ok")}>
      <b>{r.same ? t("chk.same") : t("chk.ok")}</b>
      {!r.same && <span> · {r.mode === "full" ? t("chk.full", { why: r.reason || "" }) : t("chk.flows", { plan: A.planText(r.plan, planWords(t)) })}</span>}
      <Overlaps t={t} list={r.overlaps} />
    </div>
  );
}

/* Flows made twice with other actions (agent 0.23.2): only a warning, the switch keeps one of them. */
function Overlaps({ t, list }) {
  if (!(list || []).length) return null;
  return (
    <div className="ga-overlaps">
      <b className="ga-overlaps-title">⚠ {t("ov.title")}</b>
      {list.map((o, i) => <div key={i} className="set-hint warn">{A.overlapText(t, o)}</div>)}
      <div className="set-hint">{t("ov.hint")}</div>
    </div>
  );
}

function CommitResult({ t, r, onClose }) {
  return (
    <div className={"ga-result " + (r.fallback || (r.overlaps || []).length ? "warn" : "ok")}>
      <b>{t("cr.done", { rev: r.rev })}</b>
      <span> · {r.mode === "full" ? t("cr.full", { s: r.seconds }) : t("cr.flows", { plan: A.planText(r.plan, planWords(t)), s: r.seconds })}</span>
      {r.confirm_by ? <span> · {t("cr.waits")}</span> : null}
      {r.fallback && <div className="set-hint warn">{t("cr.fallback", { f: r.fallback })}</div>}
      {/* the overlaps' own lines are in `warnings` too, in English: drawn once, in words */}
      {(r.warnings || []).slice(0, (r.warnings || []).length - (r.overlaps || []).length).map((w, i) => <div key={i} className="set-hint warn">{w}</div>)}
      <Overlaps t={t} list={r.overlaps} />
      <button className="copy-btn ga-ml-auto" onClick={onClose}>✕</button>
    </div>
  );
}

function CommitDialog({ ctx, text, onClose, onDone }) {
  const { t, call, base, discard, loadRunning } = ctx;
  const [comment, setComment] = useState("");
  const [hold, setHold] = useState(false);
  const [secs, setSecs] = useState(120);
  const [full, setFull] = useState(false);
  const [check, setCheck] = useState({ busy: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    call("/grisma/config/check", { method: "POST", body: { cli: text } })
      .then((r) => live && setCheck(r))
      .catch((e) => live && setCheck({ ok: false, error: e.message, line: A.errorLine(e.message, e.body?.line) }));
    return () => { live = false; };
  }, [call, text]);
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const body = { cli: text, comment: comment.trim(), base: base || undefined, full };
      if (hold) body.confirm = Math.max(10, Math.min(3600, Number(secs) || 120));
      const r = await call("/grisma/config/commit", { method: "POST", body });
      discard();
      await loadRunning();
      onDone(r);
    } catch (e) {
      setErr(e.status === 409 ? t("commit.conflict", { e: e.message }) : e.message);
      if (e.body?.report) setErr((x) => x + " — " + (e.body.report.restored ? t("commit.restored") : ""));
    } finally { setBusy(false); }
  };
  return (
    <Modal title={t("commit.title")} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <div className={"ga-result " + (check.busy ? "" : check.ok === false ? "bad" : (check.overlaps || []).length ? "warn" : "ok")}>
          {check.busy ? t("cfg.checking") : check.ok === false ? <><b>{t("chk.refused")}</b> <span className="mono">{check.error}</span></>
            : check.same ? t("chk.same") : check.mode === "full" ? t("chk.full", { why: check.reason || "" }) : t("chk.flows", { plan: A.planText(check.plan, planWords(t)) })}
          {!check.busy && check.ok !== false && <Overlaps t={t} list={check.overlaps} />}
        </div>
        <label className="ml"><span>{t("commit.comment")}</span>
          <input value={comment} maxLength={500} placeholder={t("commit.commentPh")} onChange={(e) => setComment(e.target.value)} autoFocus /></label>
        <label className="ga-check"><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />
          {t("commit.hold")}
          <input type="number" className="ga-num" min={10} max={3600} value={secs} disabled={!hold} onChange={(e) => setSecs(e.target.value)} />
          {t("commit.seconds")}</label>
        {hold && <p className="set-hint">{t("commit.holdHint")}</p>}
        <label className="ga-check"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} /> {t("commit.full")}</label>
        {full && <p className="set-hint warn">{t("commit.fullHint")}</p>}
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || check.busy || check.ok === false || check.same} onClick={go}>
            {busy ? t("commit.busy") : t("commit.go")}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- rules */
/* The rules, drawn as GRISM's 規則表 (the user, 2026-12-15: grism-A規則 入口頁面比照 grism的規則表畫面設計 比較清楚): a
   table per ingress that folds to one line, rules that read as text, one of them edited at a time (a click on it),
   a rule dragged by its grip, and the fixed last row for what no rule matched. The styles are GRISM's (.acl-*). */
const ruleKey = (b, i) => b.start + ":" + i;
const tableKey = (b) => A.joinList(b.rules.ingress);
const EMPTY_RULE = { match: [], ftype: "", outs: [], otype: "", comments: [] };
/* Which tables are open, by ingress, kept while the page is: a trip to the filters and back does not fold them. One
   table opens by itself, several start folded, so the ingresses read as a list. */
const rulesOpen = { set: null };

function RulesTab({ ctx, cfg, text, setText, canEdit }) {
  const { t } = ctx;
  const [editing, setEditing] = useState(null);          // ruleKey | "new:<blockStart>:<at>"
  const [adding, setAdding] = useState(false);
  const [open, setOpen0] = useState(() => rulesOpen.set || new Set(cfg.rules.length <= 1 ? cfg.rules.map(tableKey) : []));
  const setOpen = (n) => { rulesOpen.set = n; setOpen0(n); };
  const toggle = (k) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setOpen(n); };
  const write = (b, rb) => {
    const was = tableKey(b), now = rb ? A.joinList(rb.ingress) : "";
    if (was !== now && open.has(was)) {                  // its ingress changed: the table stays open under the new one
      const n = new Set(open); n.delete(was); if (now) n.add(now);
      setOpen(n);
    }
    setText(A.replaceBlock(text, b, rb ? A.formatRules(rb) : null));
  };
  const addTable = (ingress) => {
    const words = A.splitList(ingress);
    if (!words.length) return;
    setText(A.insertBlock(text, "rules", A.formatRules({ ingress: words, rules: [{ match: null, outs: ["drop"], ftype: "", otype: "", comments: [] }], tail: [] })));
    setOpen(new Set(open).add(A.joinList(words)));
    setAdding(false);
  };
  const keys = cfg.rules.map(tableKey);
  return (
    <div className="ga-rules">
      <p className="set-hint">{t("rules.lead")}</p>
      {cfg.rules.length === 0 && <p className="mgr-empty">{A.countRules(cfg).plain ? t("rules.inText", { n: A.countRules(cfg).plain }) : t("rules.none")}</p>}
      {cfg.rules.length > 1 && (
        <div className="acl-toolbar"><span className="acl-fold-all">
          <button className="copy-btn" disabled={keys.every((k) => open.has(k))} onClick={() => setOpen(new Set(keys))}>{t("rules.openAll")}</button>
          <button className="copy-btn" disabled={!keys.some((k) => open.has(k))} onClick={() => setOpen(new Set())}>{t("rules.foldAll")}</button>
        </span></div>
      )}
      {cfg.rules.map((b) => (
        <RulesTable key={b.start} ctx={ctx} cfg={cfg} b={b} canEdit={canEdit} editing={editing} setEditing={setEditing}
          isOpen={open.has(tableKey(b))} onToggle={() => toggle(tableKey(b))} onWrite={(rb) => write(b, rb)} />
      ))}
      {canEdit && (adding ? (
        <div className="ga-addrow">
          <span>{t("rules.ingress")}</span>
          <select className="ga-select" value="" autoFocus onChange={(e) => e.target.value && addTable(e.target.value)}>
            <option value="">{t("rules.pickIngress")}</option>
            {freePorts(ctx, cfg, null).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <button className="copy-btn" onClick={() => setAdding(false)}>{t("common.cancel")}</button>
        </div>
      ) : <div className="add-row"><button className="add-btn ga-add" onClick={() => setAdding(true)}>＋ {t("rules.addTable")}</button></div>)}
    </div>
  );
}

/* The ports no rule group starts on yet (b: the group being edited, whose own ports are its chips). */
function freePorts(ctx, cfg, b) {
  const used = new Set(cfg.rules.filter((x) => x !== b).flatMap((x) => A.expandPorts(x.rules.ingress.join(","))));
  return (ctx.caps?.ports || []).map((p) => p.name).sort(A.comparePorts).filter((p) => !used.has(p));
}

function RulesTable({ ctx, cfg, b, canEdit, editing, setEditing, isOpen, onToggle, onWrite }) {
  const { t } = ctx;
  const rb = b.rules;
  const n = rb.rules.length;
  const [askDel, setAskDel] = useState(false);
  const [headEdit, setHeadEdit] = useState(false);
  const headRef = useRef(null);
  const set = (rules) => { onWrite({ ...rb, rules }); setEditing(null); };
  const moveTo = (from, to) => { const rs = rb.rules.slice(); const [x] = rs.splice(from, 1); rs.splice(to, 0, x); set(rs); };
  const insertAt = (i, nr) => { const rs = rb.rules.slice(); rs.splice(i, 0, nr); set(rs); };
  const { drag, bodyRef, startDrag } = useRowDrag(moveTo);
  // an extend_grism on this group's ingress takes all its traffic (the user: 應該是整個規則的入口都接管), but for what a
  // first rule with a filter takes before it: a group of that one rule works -- the ICMP check's way back is one
  const tk = A.extendGrismTakeover(cfg, b);
  const reach = A.rulesReach(cfg, b);
  const dead = new Set(reach.dead);
  const shares = !!(tk && tk.all && !dead.size);
  const one = n > 1 ? A.oneRuleWhy(cfg) : null;
  const newAt = String(editing || "").startsWith("new:" + b.start + ":") ? Number(editing.split(":")[2]) : -1;
  // the ingress being edited: its changes are written at once, so a click elsewhere or Esc only closes it
  useEffect(() => {
    if (!headEdit) return undefined;
    const onDown = (e) => { if (!headRef.current?.contains(e.target)) setHeadEdit(false); };
    const onKey = (e) => { if (e.key === "Escape") setHeadEdit(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [headEdit]);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const editHead = isOpen && canEdit && headEdit;
  const lands = drag && drag.to !== drag.from && drag.to !== drag.from + 1;
  const dropCls = (i) => (!drag ? "" : (lands && drag.to === i ? " drop-before" : lands && drag.to === n && i === n - 1 ? " drop-after" : "")
    + (drag.from === i ? " dragging" : ""));
  const newEditor = (i) => (
    <RuleEditor key={"new" + i} ctx={ctx} cfg={cfg} ingress={rb.ingress} n={i + 1} r={EMPTY_RULE} onCancel={() => setEditing(null)} onSave={(nr) => insertAt(i, nr)} />
  );
  return (
    <div className={"acl-table ga-rtbl" + (isOpen ? "" : " folded")} data-ingress={tableKey(b)}>
      <div ref={headRef} className={"acl-table-head" + (editHead ? "" : " toggles")} title={editHead ? undefined : t(isOpen ? "rules.fold" : "rules.unfold")}
        onClick={(e) => { if (!editHead && !e.target.closest("button, .acl-sum.editable")) onToggle(); }}>
        <button type="button" className="acl-fold" aria-expanded={isOpen} title={t(isOpen ? "rules.fold" : "rules.unfold")} onClick={onToggle}>{isOpen ? "▾" : "▸"}</button>
        {editHead ? (<>
          <span className="acl-lbl">{t("rules.ingress")}</span>
          <ChipPicker t={t} items={rb.ingress} minOne placeholder={t("rules.pickIngress")} options={freePorts(ctx, cfg, b)}
            setItems={(w) => w.length && onWrite({ ...rb, ingress: w })} />
          <button type="button" className="icon-btn acl-ok" title={t("rules.headDone")} onClick={() => setHeadEdit(false)}>✓</button>
        </>) : (
          <span className={"acl-sum" + (isOpen && canEdit ? " editable" : "")} title={isOpen && canEdit ? t("rules.headEditTip") : undefined}
            onClick={isOpen && canEdit ? () => setHeadEdit(true) : undefined}>
            <span className="acl-lbl">{t("rules.ingress")}</span>
            <b className="acl-in-text">{A.joinList(rb.ingress)}</b>
            {isOpen && canEdit && <span className="acl-pen" aria-hidden="true">✎</span>}
          </span>
        )}
        {tk && <span className={"ga-state" + (shares ? "" : " bad")}>{shares ? t("mac.egShares") : tk.all ? t("mac.egTakenAll") : t("mac.egTakenSome", { p: tk.ports.join(", ") })}</span>}
        <span className="acl-count">{t("rules.count", { n })}
          {dead.size > 0 && <span className="acl-dead-n"> · {t("rules.deadN", { n: dead.size })}</span>}</span>
        {canEdit && <span className="acl-tbtns">
          <button type="button" className="icon-btn acl-tdel" title={t("rules.delTable")} onClick={() => setAskDel(true)}>✕</button></span>}
      </div>
      {isOpen && (<>
        {tk && (
          <p className={"set-hint ga-eg-note" + (shares ? "" : " warn")}>
            {shares ? t("mac.egNoteShares") : !tk.all ? t("mac.egNoteSome", { p: tk.ports.join(", "), rest: tk.rest.join(", ") })
              : t(tk.firstWins ? "mac.egNoteFirst" : "mac.egNoteAll", { p: tk.ports.join(", ") })}
            {canEdit && !shares && (!tk.all
              ? <button className="copy-btn ga-eg-fix" onClick={() => onWrite({ ...rb, ingress: tk.rest })}>{t("mac.egDropPorts", { p: tk.ports.join(", ") })}</button>
              : tk.firstWins
                ? <button className="copy-btn ga-eg-fix" onClick={() => set(rb.rules.slice(0, 1))}>{t("mac.egDelDead")}</button>
                : <button className="copy-btn ga-eg-fix" onClick={() => onWrite(null)}>{t("mac.egDelGroup")}</button>)}
          </p>
        )}
        {one && <p className="set-hint err ga-eg-note ga-one">{one.mode ? t("rules.oneMode", { m: one.mode, n }) : t("rules.oneFilter", { f: one.filter, n })}</p>}
        <table className="acl-rules">
          <thead><tr><th className="n">#</th><th>{t("rules.when")}</th><th className="act">{t("rules.then")}</th><th className="note">{t("rules.note")}</th><th className="btns" /></tr></thead>
          <tbody ref={bodyRef}>
            {rb.rules.map((r, i) => (
              <Fragment key={i}>
                {newAt === i && newEditor(i)}
                {editing === ruleKey(b, i) ? (
                  <RuleEditor ctx={ctx} cfg={cfg} ingress={rb.ingress} r={r} n={i + 1} onCancel={() => setEditing(null)}
                    onSave={(nr) => { const rs = rb.rules.slice(); rs[i] = nr; set(rs); }} />
                ) : (
                  <tr className={"ga-rrow" + (canEdit ? " readrow" : "") + (dead.has(i) ? " dead" : "") + dropCls(i)}
                    title={dead.has(i) ? t(reach.why[i] === "macro" ? "mac.egRowDead" : "rules.dead") : canEdit ? t("rules.rowEditTip") : undefined}
                    onClick={canEdit ? () => setEditing(ruleKey(b, i)) : undefined}>
                    <td className="n">{canEdit && n > 1 && (
                      <span className="acl-grip" title={t("rules.dragTip")} aria-hidden="true"
                        onPointerDown={(e) => { setEditing(null); startDrag(e, i); }} onClick={(e) => e.stopPropagation()}>⠿</span>)}{(i + 1) * 10}</td>
                    <td><RuleConds t={t} cfg={cfg} r={r} /></td>
                    <td className="act"><RuleOuts t={t} cfg={cfg} r={r} /><BackHint t={t} cfg={cfg} ingress={rb.ingress} outs={r.outs} /></td>
                    <td className="note"><span className="acl-note-text">{(r.comments || []).join(" ")}</span></td>
                    <td className="btns">{canEdit && (<>
                      <button type="button" className="icon-btn" title={t("rules.insBelow")} onClick={stop(() => setEditing("new:" + b.start + ":" + (i + 1)))}>＋</button>
                      <button type="button" className="icon-btn" disabled={n === 1} title={t(n === 1 ? "rules.lastRule" : "rules.delRule")}
                        onClick={stop(() => set(rb.rules.filter((_, k) => k !== i)))}>✕</button>
                    </>)}</td>
                  </tr>
                )}
              </Fragment>
            ))}
            {newAt === n && newEditor(n)}
          </tbody>
          <tfoot>
            <tr className={"acl-rest" + (reach.rest === "dead" ? " dead" : "")}
              title={reach.rest === "macro" ? undefined : t(reach.rest === "dead" ? "rules.restDead" : "rules.restTip")}>
              <td className="n">—</td>
              <td className="mod-tail-label">{t("rules.rest")}</td>
              <td className="act"><span className="acl-tx-none">{t(reach.rest === "macro" ? "mac.egRest" : "rules.restAct")}</span></td>
              <td className="note" />
              <td className="btns"><span className="acl-lock" aria-hidden="true">🔒</span></td>
            </tr>
          </tfoot>
        </table>
        {canEdit && <div className="add-row acl-add-row">
          <button type="button" className="add-btn ga-add" disabled={newAt === n} onClick={() => setEditing("new:" + b.start + ":" + n)}>＋ {t("rules.addRule")}</button></div>}
      </>)}
      {askDel && (
        <Modal title={t("rules.delTable")} warn onClose={() => setAskDel(false)}>
          <p>{t("rules.delAsk", { ingress: A.joinList(rb.ingress), n })}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAskDel(false)}>{t("common.cancel")}</button>
            <button className="sys-refresh" onClick={() => { setAskDel(false); onWrite(null); }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* A table's row dragged to another place by its grip, as GRISM's rules table does: a line where it would land, the
   page scrolling under the pointer near its edges, Esc to let it be. Pointer events, so a touch screen drags too.
   moveTo(from, to) once, at the drop. */
function useRowDrag(moveTo) {
  const [drag, setDrag] = useState(null);          // { from, to }: to = the gap it would go into
  const bodyRef = useRef(null);
  const ref = useRef(null);
  const move = useRef(moveTo);
  useEffect(() => { move.current = moveTo; });
  const startDrag = (e, from) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    ref.current = { from, to: from, y0: e.clientY, y: e.clientY, moved: false };
    setDrag({ from, to: from });
  };
  const dragging = drag != null;
  useEffect(() => {
    if (!dragging) return undefined;
    const d = ref.current;
    const gap = (y) => {
      const rows = [...(bodyRef.current?.querySelectorAll(":scope > tr.ga-rrow") || [])];
      for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; }
      return rows.length;
    };
    const follow = () => { const to = gap(d.y); if (to !== d.to) { d.to = to; setDrag({ from: d.from, to }); } };
    const onMove = (e) => { d.y = e.clientY; if (Math.abs(d.y - d.y0) > 3) d.moved = true; follow(); };
    const tick = setInterval(() => {
      if (!d.moved) return;
      const edge = 56, h = window.innerHeight;
      const v = d.y < edge ? d.y - edge : d.y > h - edge ? d.y - (h - edge) : 0;
      if (v) { window.scrollBy(0, Math.max(-28, Math.min(28, Math.round(v / 2)))); follow(); }
    }, 30);
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    const end = () => { ref.current = null; setDrag(null); };
    const onUp = () => {
      end();
      if (!d.moved) return;
      // the click that ends a drag must not open the row it ends over
      document.addEventListener("click", swallow, true);
      setTimeout(() => document.removeEventListener("click", swallow, true), 0);
      if (d.to !== d.from && d.to !== d.from + 1) move.current(d.from, d.to > d.from ? d.to - 1 : d.to);
    };
    const onKey = (e) => { if (e.key === "Escape") end(); };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", end);
    document.addEventListener("keydown", onKey);
    document.body.classList.add("acl-dragging");
    return () => {
      clearInterval(tick);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", end);
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("acl-dragging");
    };
  }, [dragging]);
  return { drag, bodyRef, startDrag };
}

/* A rule's conditions and its action as text (GRISM's CondsText / ActionText). */
function RuleConds({ t, cfg, r }) {
  if (!r.match) return <span className="acl-tx-empty">{t("rules.any")}</span>;
  const join = r.ftype === "all" ? t("rules.and") : t("rules.or");
  return (
    <span className="acl-tx">
      {r.match.map((w, i) => {
        const d = A.describeFilter(cfg, w);
        // GRISM's "not F2" is nothing x2s knows: it looks for a filter called !F2 and refuses the configuration
        const tip = d.neg ? t("rules.noNot") : d.missing ? t("rules.noSuchFilter") : (d.conds || []).join(d.all ? " AND " : " OR ") || t("filters.empty");
        return (
          <Fragment key={i}>
            {i > 0 && <span className="acl-w">{join}</span>}
            <span className={"acl-tok" + (d.neg || d.missing ? " ga-missing" : "")} title={tip}>
              <code>{w}</code>
              {d.neg ? <span className="nm">{t("rules.notTag")}</span> : d.missing ? <span className="nm">{t("rules.missing")}</span>
                : d.conds?.length > 0 && <span className="nm">{d.conds[0]}{d.conds.length > 1 ? " …" : ""}</span>}
            </span>
          </Fragment>
        );
      })}
    </span>
  );
}

function RuleOuts({ t, cfg, r }) {
  const outs = r.outs.map((w) => A.describeOut(cfg, w));
  if (outs.length === 1 && outs[0].kind === "drop") return <span className="acl-tx-drop">{t("rules.drop")}</span>;
  const verb = r.otype === "load-balance" ? t("rules.lb") : r.otype === "fast-failover" ? t("rules.ff") : outs.length > 1 ? t("rules.dup") : t("rules.to");
  return (
    <span className="acl-tx">
      <span className="acl-w acl-verb">{verb}</span>
      {outs.map((o, i) => (
        <span key={i} className={"acl-tok dest" + (o.kind === "missing" ? " ga-missing" : "")}
          title={o.kind === "output" ? [o.port, o.mods].filter(Boolean).join(" · ") : o.kind === "missing" ? t("rules.noSuchOutput") : undefined}>
          <code>{o.text}</code>
          {o.kind === "output" && o.port && <span className="nm">{o.port}{o.mods ? " · " + o.mods : ""}</span>}
          {o.kind === "missing" && <span className="nm">{t("rules.missing")}</span>}
          {i < outs.length - 1 && <span className="acl-sep">{t("rules.sep")}</span>}
        </span>
      ))}
    </span>
  );
}

function BackHint({ t, cfg, ingress, outs }) {
  const back = A.backToIngress(cfg, ingress, outs);
  return back.length ? <div className="set-hint warn ga-back">{t("rules.back", { p: back.join(", ") })}</div> : null;
}

/* One rule being edited: its filters (picked from the document's), any/all, where it sends (ports, outputs, a
   drop), how several destinations share the packets, and its note (the comment line above it). ✓ or a click
   elsewhere keeps it, Esc lets it be; with no destination yet it stays open, saying so. */
function RuleEditor({ ctx, cfg, ingress, r, n, onSave, onCancel }) {
  const { t } = ctx;
  const rowRef = useRef(null);
  const [match, setMatch] = useState(r.match || []);
  const [ftype, setFtype] = useState(r.ftype || "");
  const [outs, setOuts] = useState(r.outs.filter((o) => o !== "drop" && o !== "0"));
  const [drop, setDrop] = useState(r.outs.length === 1 && (r.outs[0] === "drop" || r.outs[0] === "0"));
  const [otype, setOtype] = useState(r.otype || "");
  const note0 = (r.comments || []).join(" ");
  const [note, setNote] = useState(note0);
  const filters = cfg.filters.map((b) => "F" + b.filter.id);
  const outputs = cfg.outputs.map((b) => "O" + b.output.id);
  const ports = (ctx.caps?.ports || []).map((p) => p.name).sort(A.comparePorts);
  const probs = drop || outs.length < 2 ? [] : A.ruleProblems({ outs, otype });
  const hasNot = match.some((w) => w.startsWith("!"));       // typed in the text tab: x2s refuses it
  const ok = (drop || outs.length > 0) && !probs.length && !hasNot;
  const save = () => {
    if (!ok) return;
    onSave({ ...r, match: match.length ? match : null, ftype: match.length > 1 ? ftype : (ftype === "all" ? "" : ftype),
             outs: drop ? ["drop"] : outs, otype: drop || outs.length < 2 ? "" : otype,
             comments: note === note0 ? r.comments || [] : note.trim() ? [note.trim()] : [] });
  };
  const [was] = useState(() => JSON.stringify([match, ftype, outs, drop, otype, note]));
  const leave = { changed: JSON.stringify([match, ftype, outs, drop, otype, note]) !== was, ok, save, onCancel };
  const latest = useRef(leave);
  useEffect(() => { latest.current = leave; });
  useEffect(() => {
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    const onDown = (e) => {
      const el = e.target;
      if (!(el instanceof Element) || rowRef.current?.contains(el) || el.closest(".modal-scrim")) return;
      const l = latest.current;
      if (!l.changed) l.onCancel();
      else if (l.ok) l.save();
      else {                                             // not finished: it stays, and the click does nothing else
        document.addEventListener("click", swallow, true);
        setTimeout(() => document.removeEventListener("click", swallow, true), 400);
      }
    };
    const onKey = (e) => { if (e.key === "Escape") latest.current.onCancel(); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <tr ref={rowRef} className="editing ga-editrow">
      <td className="n">{n * 10}</td>
      <td>
        <ChipPicker t={t} items={match} setItems={setMatch} options={filters} placeholder={t("rules.pickFilter")}
          emptyText={t("rules.any")} />
        {hasNot && <div className="set-hint err">{t("rules.noNot")}</div>}
        {match.length > 1 && (
          <span className="acct-seg ga-seg">
            <button className={ftype !== "all" ? "on" : ""} onClick={() => setFtype("")}>{t("rules.anyOf")}</button>
            <button className={ftype === "all" ? "on" : ""} onClick={() => setFtype("all")}>{t("rules.allOf")}</button>
          </span>
        )}
      </td>
      <td className="act">
        <label className="ga-check"><input type="checkbox" checked={drop} onChange={(e) => setDrop(e.target.checked)} /> {t("rules.drop")}</label>
        {!drop && <ChipPicker t={t} items={outs} setItems={setOuts} placeholder={t("rules.pickOut")}
          groups={[{ label: t("rules.grpOutputs"), values: outputs }, { label: t("rules.grpPorts"), values: ports }]} />}
        {!drop && outs.length > 1 && (
          <select className="ga-select" value={otype} onChange={(e) => setOtype(e.target.value)}>
            <option value="">{t("rules.dup")}</option>
            <option value="load-balance">{t("rules.lb")}</option>
            <option value="fast-failover">{t("rules.ff")}</option>
          </select>
        )}
        {!drop && !outs.length && <div className="set-hint err">{t("rules.needOut")}</div>}
        {probs.map((k) => <div key={k} className="set-hint err">{t("rules." + k)}</div>)}
        {!drop && <BackHint t={t} cfg={cfg} ingress={ingress} outs={outs} />}
      </td>
      <td className="note"><input value={note} placeholder={t("rules.notePh")} onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") save(); }} /></td>
      <td className="btns">
        <button type="button" className="icon-btn acl-ok" disabled={!ok} title={t("rules.rowDone")} onClick={save}>✓</button>
        <button type="button" className="icon-btn ga-cancel" onClick={onCancel}>{t("common.cancel")}</button>
      </td>
    </tr>
  );
}

/* Chosen values as chips, and a dropdown that always lists every value not chosen yet (the user, 2026-12-11: 規則入口的
   下拉有點怪 設定後就不能再改其他 送往也是 -- a text box with a datalist lists only what matches the text already in it).
   groups: [{label, values}] or options: [values]; minOne: the last chip cannot be taken away. */
function ChipPicker({ t, items, setItems, options, groups, placeholder, emptyText, minOne, labelOf }) {
  const chosen = new Set(items);
  const gs = (groups || [{ label: "", values: options || [] }]).map((g) => ({ ...g, values: g.values.filter((v) => !chosen.has(v)) }))
    .filter((g) => g.values.length);
  const opt = (v) => <option key={v} value={v}>{labelOf ? labelOf(v) : v}</option>;
  return (
    <span className="ga-picker">
      {items.length === 0 && emptyText && <span className="mgr-dim">{emptyText}</span>}
      {items.map((x, i) => (
        <span key={x + i} className="ga-chip edit">
          <span className="mono">{x}</span>
          {!(minOne && items.length === 1) && <button className="ga-x" onClick={() => setItems(items.filter((_, k) => k !== i))} aria-label={t("common.delete")}>×</button>}
        </span>
      ))}
      {gs.length > 0 && (
        <select className="ga-select ga-pick" value="" onChange={(e) => e.target.value && setItems(items.concat([e.target.value]))}>
          <option value="">{placeholder}</option>
          {gs.map((g) => (g.label ? <optgroup key={g.label} label={g.label}>{g.values.map(opt)}</optgroup> : g.values.map(opt)))}
        </select>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- filters */
function FiltersTab({ ctx, cfg, text, setText, canEdit }) {
  const { t } = ctx;
  const add = () => {
    const id = A.nextId(cfg.filters.map((b) => b.filter));
    setText(A.insertBlock(text, "filter", A.formatFilter({ id, all: false, attrs: [], finds: [{ name: "ip.src", rel: "==", val: "0.0.0.0/0", attrs: [] }] })));
  };
  return (
    <div className="ga-filters">
      <p className="set-hint">{t("filters.lead")}</p>
      {cfg.filters.length === 0 && <p className="mgr-empty">{t("filters.none")}</p>}
      {cfg.filters.map((b) => (
        <FilterCard key={b.start + ":" + b.head} ctx={ctx} cfg={cfg} b={b} canEdit={canEdit}
          onWrite={(f) => setText(A.replaceBlock(text, b, f ? A.formatFilter(f) : null))} />
      ))}
      {canEdit && <button className="copy-btn ga-add" onClick={add}>＋ {t("filters.add")}</button>}
    </div>
  );
}

function UsedBy({ t, uses }) {
  if (!uses.length) return <span className="mgr-tag">{t("common.unused")}</span>;
  return <span className="mgr-dim ga-used">{t("common.usedBy")} {uses.map((u) => A.joinList(u.ingress) + " #" + (u.index + 1) * 10).join(" · ")}</span>;
}

function fieldDesc(ctx, name) {
  const f = A.fieldInfo(name);
  return f ? (ctx.lang === "en" ? f.en : f.zh) : "";
}

/* The field of a condition, picked from the catalogue by category (the GRISM-A docs' field table). */
function FieldPick({ ctx, value, onChange }) {
  const en = ctx.lang === "en";
  const known = !!A.fieldInfo(value);
  return (
    <select className="ga-select mono ga-fieldpick" value={value} title={fieldDesc(ctx, value)} onChange={(e) => onChange(e.target.value)}>
      {!known && <option value={value}>{value} ⚠</option>}
      {A.FIELD_GROUPS.map((g) => (
        <optgroup key={g.key} label={en ? g.en : g.zh}>
          {g.fields.map((f) => <option key={f.n} value={f.n}>{f.n}{"  "}{en ? f.en : f.zh}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/* A keyword field's content: its keywords in a dropdown, or a number typed (ip.proto 6, eth.type 0x0800). */
function KeywordValue({ t, f, val, onCommit }) {
  const [num, setNum] = useState(val !== "" && !f.kw.includes(val));
  return (
    <span className="ga-inline">
      <select className="ga-select mono ga-kw" value={num ? "#" : val} onChange={(e) => {
        if (e.target.value === "#") { setNum(true); return; }
        setNum(false); onCommit(e.target.value);
      }}>
        {!num && !f.kw.includes(val) && <option value={val}>{val || "—"}</option>}
        {f.kw.map((k) => <option key={k} value={k}>{k}</option>)}
        <option value="#">{t("filters.kwNumber")}</option>
      </select>
      {num && <CellInput className="ga-short" value={f.kw.includes(val) ? "" : val} placeholder="6, 0x0800" autoFocus onCommit={(v) => onCommit(v.trim())} />}
    </span>
  );
}

/* A condition's content: the input as its field takes it, what the field means and takes, and what is wrong. */
function FindValue({ ctx, x, canEdit, onCommit }) {
  const { t } = ctx;
  const f = A.fieldInfo(x.name);
  const p = A.findProblem(x);
  const kind = !f ? "" : f.k === "empty" ? t("filters.kind.empty") : f.k.startsWith("int:") ? t("filters.kind.int", { r: f.k.slice(4).replace("-", "–") })
    : t("filters.kind." + f.k, { kw: (f.kw || []).join(" ") });
  return (
    <>
      {f?.k === "empty" && !x.val ? <span className="mono mgr-dim">""</span>
        : canEdit && f?.kw ? <KeywordValue t={t} f={f} val={x.val} onCommit={onCommit} />
        : canEdit ? <CellInput value={x.val} placeholder={f?.ex || ""} onCommit={(v) => onCommit(v)} />
        : <span className="mono">{x.val}</span>}
      {canEdit && f && (
        <div className="ga-fhint">{fieldDesc(ctx, x.name)} · {kind}{f.x ? " · " + t("filters.expands", { x: f.x }) : ""}</div>
      )}
      {p && <div className="ga-fhint warn">{t(p[0], p[1])}</div>}
    </>
  );
}

function FilterCard({ ctx, cfg, b, canEdit, onWrite }) {
  const { t } = ctx;
  const f = b.filter;
  const uses = A.usesOf(cfg, "filter", f.id);
  const [askDel, setAskDel] = useState(false);
  const setFind = (i, patch) => onWrite({ ...f, finds: f.finds.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  return (
    <div className="sys-card ga-fcard">
      <div className="ga-rtable-head">
        <b className="mono">F{f.id}</b>
        {canEdit ? (
          <span className="acct-seg ga-seg">
            <button className={!f.all ? "on" : ""} onClick={() => onWrite({ ...f, all: false })}>{t("filters.anyOf")}</button>
            <button className={f.all ? "on" : ""} onClick={() => onWrite({ ...f, all: true })}>{t("filters.allOf")}</button>
          </span>
        ) : <span className="mgr-dim">{f.all ? t("filters.allOf") : t("filters.anyOf")}</span>}
        {f.attrs.length > 0 && <span className="mono mgr-dim">{f.attrs.map(([k, v]) => k + "=" + v).join(" ")}</span>}
        <UsedBy t={t} uses={uses} />
        <span className="mgr-spacer" />
        {canEdit && <button className="copy-btn" onClick={() => (uses.length ? setAskDel(true) : onWrite(null))} title={t("filters.del")}>✕</button>}
      </div>
      <table className="acct-table ga-find-table">
        <tbody>
          {f.finds.map((x, i) => x.comment !== undefined ? (
            <tr key={i} className="ga-comment"><td colSpan={canEdit ? 4 : 3}># {x.comment}</td></tr>
          ) : (
            <tr key={i}>
              <td className="ga-field">{canEdit ? <FieldPick ctx={ctx} value={x.name} onChange={(n) => setFind(i, A.fieldChange(x, n))} />
                : <span className="mono" title={fieldDesc(ctx, x.name)}>{x.name}</span>}</td>
              <td className="ga-rel">{canEdit ? (
                <select className="ga-select mono" value={x.rel} onChange={(e) => setFind(i, { rel: e.target.value })}>
                  {[...new Set((x.rel ? [x.rel] : [""]).concat(A.fieldInfo(x.name)?.rel || A.RELATIONS))].map((r) =>
                    <option key={r} value={r}>{r || "—"}</option>)}
                </select>) : <span className="mono">{x.rel || "—"}</span>}</td>
              <td><FindValue ctx={ctx} x={x} canEdit={canEdit} onCommit={(v) => setFind(i, { val: v })} />
                {x.attrs.length > 0 && <span className="mono mgr-dim ga-attrs">{x.attrs.map(([k, v]) => k + "=" + v).join(" ")}</span>}</td>
              {canEdit && <td className="mgr-act"><button className="copy-btn" disabled={f.finds.filter((y) => y.comment === undefined).length === 1}
                onClick={() => onWrite({ ...f, finds: f.finds.filter((_, k) => k !== i) })}>✕</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
      {canEdit && <button className="copy-btn ga-add" onClick={() => onWrite({ ...f, finds: f.finds.concat([{ name: "ip.dst", rel: "==", val: "0.0.0.0/0", attrs: [] }]) })}>
        ＋ {t("filters.addCond")}</button>}
      {askDel && (
        <Modal title={t("filters.del")} warn onClose={() => setAskDel(false)}>
          <p>{t("filters.delUsed", { id: "F" + f.id, n: uses.length })}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAskDel(false)}>{t("common.cancel")}</button>
            <button className="sys-refresh" onClick={() => { setAskDel(false); onWrite(null); }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- outputs */
/* ------------------------------------------------------------------ macros
   The compiler's macros (link_state, fec, ptp, normal_switch, extend_grism, mec, en_dc, ssli) as forms. The fields
   come from the agent (/grisma/macros/schema, read off the compiler's own definitions); an edit changes the
   candidate like any other, so it is checked and committed with the rest. The Go console's page replaced the
   whole configuration with the macro it made; here a macro stands beside the rules. */
const mtr = (t, key, fallback) => { const s = t(key); return s === key ? fallback : s; };

function MacrosTab({ ctx, cfg, text, setText, canEdit, onText }) {
  const { t, call } = ctx;
  const [schema, setSchema] = useState(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(null);           // { block|null, m }
  const [pick, setPick] = useState(false);
  useEffect(() => { call("/grisma/macros/schema").then((r) => setSchema(r.macros)).catch((e) => setErr(e.message)); }, [call]);
  const sch = (n) => (schema || []).find((x) => x.name === n);
  const count = (n) => cfg.macros.filter((b) => b.macro === n).length;
  const startNew = (n) => {
    const s = sch(n);
    setPick(false);
    setEdit({ block: null, m: { name: n, fields: (s?.fields || []).map((f) => ({ key: f.key, val: "", attrs: [] })) } });
  };
  const startEdit = (b) => {
    const s = sch(b.macro);
    const have = Object.fromEntries(b.macroDef.fields.filter((f) => f.key).map((f) => [f.key, f]));
    const fields = (s?.fields || []).map((f) => have[f.key] || { key: f.key, val: "", attrs: [] });
    for (const f of b.macroDef.fields) if (!f.key || !(s?.fields || []).some((x) => x.key === f.key)) fields.push(f);   // kept as they were
    setEdit({ block: b, m: { name: b.macro, fields } });
  };
  const save = (dropPorts) => {
    const lines = A.formatMacro(edit.m);
    let next = edit.block ? A.replaceBlock(text, edit.block, lines) : A.insertBlock(text, "macro", lines);
    if (dropPorts?.length) next = A.removePortsFromRules(next, dropPorts);     // one change: one undo
    setText(next);
    setEdit(null);
  };
  return (
    <div>
      <div className="mgr-toolbar">
        <span className="set-hint">{t("mac.lead")}</span>
        <span className="mgr-spacer" />
        {canEdit && <button className="sys-refresh" disabled={!schema} onClick={() => setPick(true)}>＋ {t("mac.add")}</button>}
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {cfg.macros.length === 0 && <p className="mgr-empty">{t("mac.none")}</p>}
      <div className="ga-macros">
        {cfg.macros.map((b) => {
          const s = sch(b.macro);
          return (
            <div key={b.start} className="sys-card ga-macro">
              <div className="sys-card-title">{mtr(t, "mac.n." + b.macro, b.macro)} <span className="mgr-dim mono">{b.macro}</span>
                {canEdit && b.macroDef && <span className="ga-ml-auto">
                  <button className="copy-btn" onClick={() => startEdit(b)}>{t("mac.edit")}</button>{" "}
                  <button className="copy-btn ga-danger" onClick={() => setText(A.replaceBlock(text, b, null))}>{t("common.delete")}</button></span>}</div>
              <p className="set-hint">{mtr(t, "mac.d." + b.macro, "")}</p>
              {!b.macroDef ? <p className="set-hint warn">{t("mac.raw")} <button className="mgr-link" onClick={onText}>{t("cfg.toText")}</button></p> : (
                <dl className="mgr-kv">
                  {b.macroDef.fields.filter((f) => f.key).map((f) => (
                    <Fragment key={f.key}><dt>{mtr(t, "mac.f." + f.key, f.key)}</dt>
                      <dd className="mono">{f.val || "–"}{f.attrs.map(([k, v]) => <span key={k} className="mgr-dim"> · {k} {mtr(t, "mac.active." + v, v)}</span>)}</dd></Fragment>
                  ))}
                  {!b.macroDef.fields.some((f) => f.key) && <><dt /><dd className="mgr-dim">{t("mac.noFields")}</dd></>}
                </dl>
              )}
              {(b.macro === "link_state" || b.macro === "fec") && <p className="set-hint">{t("mac.portsPage")}</p>}
              {!s && schema && <p className="set-hint warn">{t("mac.unknown")}</p>}
            </div>
          );
        })}
      </div>
      {pick && (
        <Modal title={t("mac.add")} onClose={() => setPick(false)}>
          <div className="ga-macro-pick">
            {(schema || []).map((s) => {
              const full = s.max && count(s.name) >= s.max;
              return (
                <button key={s.name} className="ga-macro-type" disabled={full} onClick={() => startNew(s.name)}>
                  <b>{mtr(t, "mac.n." + s.name, s.name)}</b> <span className="mgr-dim mono">{s.name}</span>
                  <span className="mgr-dim">{full ? t("mac.once") : mtr(t, "mac.d." + s.name, "")}</span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
      {edit && <MacroDialog ctx={ctx} cfg={cfg} schema={sch(edit.m.name)} edit={edit} setEdit={setEdit} onSave={save} />}
    </div>
  );
}

function MacroDialog({ ctx, cfg, schema, edit, setEdit, onSave }) {
  const { t, caps } = ctx;
  const ports = (caps?.ports || []).map((p) => p.name).sort(A.comparePorts);
  const m = edit.m;
  const setField = (key, patch) => setEdit({ ...edit, m: { ...m, fields: m.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)) } });
  const missing = A.macroMissing(schema, m);
  // extend_grism takes its in ports' traffic whole: the rules there would stop working (the user: 看起來如果有
  // extend_grism 原本規則就無效了 所以在設定時請幫我處理這件事)
  const eg = m.name === "extend_grism" ? A.extendGrismConflicts(cfg, m) : null;
  const input = (f, spec) => {
    const v = f.val || "";
    if (spec.kind === "port") {
      return <select value={v} onChange={(e) => setField(f.key, { val: e.target.value })}><option value="">–</option>
        {ports.map((p) => <option key={p} value={p}>{p}</option>)}</select>;
    }
    if (spec.kind === "filter") {
      return <select value={v} onChange={(e) => setField(f.key, { val: e.target.value })}><option value="">–</option>
        {cfg.filters.map((b) => <option key={b.filter.id} value={"F" + b.filter.id}>F{b.filter.id}</option>)}</select>;
    }
    if (spec.kind === "vlan") return <input type="number" min={1} max={4094} value={v} onChange={(e) => setField(f.key, { val: e.target.value })} />;
    if (spec.kind === "ip") return <input className="mono" value={v} placeholder="10.0.0.1" onChange={(e) => setField(f.key, { val: e.target.value })} />;
    return <span className="ga-macro-ports"><ChipPicker t={t} items={A.splitList(v)} options={ports} placeholder={t("rules.pickIngress")}
      setItems={(w) => setField(f.key, { val: A.joinList(w) })} /></span>;
  };
  return (
    <Modal title={(edit.block ? t("mac.editTitle") : t("mac.addTitle")) + " · " + mtr(t, "mac.n." + m.name, m.name)} wide onClose={() => setEdit(null)}>
      <div className="mgr-form">
        <p className="set-hint">{mtr(t, "mac.d." + m.name, "")}</p>
        {(schema?.fields || []).length === 0 && <p className="mgr-dim">{t("mac.noFields")}</p>}
        <div className="mgr-row2">
          {(schema?.fields || []).map((spec) => {
            const f = m.fields.find((x) => x.key === spec.key) || { key: spec.key, val: "", attrs: [] };
            const act = (f.attrs.find(([k]) => k === "active") || [])[1] ?? "";
            return (
              <label key={spec.key} className="ml"><span>{mtr(t, "mac.f." + spec.key, spec.key)}{spec.required ? " *" : ""}
                {spec.kind === "ports" || spec.kind === "ports-no-drop" ? <span className="mgr-dim"> · {t("mac.list")}</span> : null}</span>
                {input(f, spec)}
                {spec.attrs?.active && (
                  <select value={act} onChange={(e) => setField(spec.key, { attrs: e.target.value ? [["active", e.target.value]] : [] })}>
                    {spec.attrs.active.map((a) => <option key={a} value={a}>{t("mac.active." + (a || "auto"))}</option>)}
                  </select>
                )}
              </label>
            );
          })}
        </div>
        {missing.length > 0 && <p className="set-hint warn">{t("mac.missing", { f: missing.map((k) => mtr(t, "mac.f." + k, k)).join("、") })}</p>}
        {eg && eg.taken.length > 0 && (
          <div className="ga-result bad ga-eg">
            <b>{t("mac.egConflict")}</b>
            <ul>{eg.taken.map(({ block, ports, rest }) => (
              <li key={block.start}>{rest.length === 0
                ? t("mac.egGroupAll", { g: block.rules.ingress.join(", "), n: block.rules.rules.length })
                : t("mac.egGroupSome", { g: block.rules.ingress.join(", "), n: block.rules.rules.length, p: ports.join(", "), rest: rest.join(", ") })}</li>
            ))}</ul>
            <p className="set-hint">{t("mac.egHistory")}</p>
          </div>
        )}
        {eg && eg.outs.length > 0 && <p className="set-hint">{t("mac.egOuts", { p: eg.outs.join(", ") })}</p>}
        <p className="set-hint">{t("mac.checkHint")}</p>
        <div className="mgr-buttons">
          <button className="copy-btn" onClick={() => setEdit(null)}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={missing.length > 0}
            onClick={() => onSave(eg?.taken.length ? [...new Set(eg.taken.flatMap((x) => x.ports))] : null)}>{t("mac.apply")}</button>
        </div>
      </div>
    </Modal>
  );
}

function OutputsTab({ ctx, cfg, text, setText, canEdit }) {
  const { t } = ctx;
  const add = () => {
    const id = A.nextId(cfg.outputs.map((b) => b.output));
    setText(A.insertBlock(text, "output", A.formatOutput({ id, attrs: [], items: [{ tag: "port", val: "P1", attrs: [] }] })));
  };
  return (
    <div className="ga-outputs">
      <p className="set-hint">{t("outputs.lead")}</p>
      {cfg.outputs.length === 0 && <p className="mgr-empty">{t("outputs.none")}</p>}
      {cfg.outputs.map((b) => (
        <OutputCard key={b.start + ":" + b.head} ctx={ctx} cfg={cfg} b={b} canEdit={canEdit}
          onWrite={(o) => setText(A.replaceBlock(text, b, o ? A.formatOutput(o) : null))} />
      ))}
      {canEdit && <button className="copy-btn ga-add" onClick={add}>＋ {t("outputs.add")}</button>}
    </div>
  );
}

function OutputCard({ ctx, cfg, b, canEdit, onWrite }) {
  const { t } = ctx;
  const o = b.output;
  const uses = A.usesOf(cfg, "output", o.id);
  const [askDel, setAskDel] = useState(false);
  const setItem = (i, patch) => onWrite({ ...o, items: o.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const portItems = o.items.filter((x) => x.comment === undefined && x.tag === "port").length;
  const prio = (x) => (x.attrs.find(([k]) => k === "priority") || [])[1] || "";
  const setPrio = (i, x, v) => setItem(i, { attrs: v ? x.attrs.filter(([k]) => k !== "priority").concat([["priority", v]]) : x.attrs.filter(([k]) => k !== "priority") });
  return (
    <div className="sys-card ga-fcard">
      <div className="ga-rtable-head">
        <b className="mono">O{o.id}</b>
        <UsedBy t={t} uses={uses} />
        <span className="mgr-spacer" />
        {canEdit && <button className="copy-btn" onClick={() => (uses.length ? setAskDel(true) : onWrite(null))} title={t("outputs.del")}>✕</button>}
      </div>
      <table className="acct-table ga-find-table">
        <tbody>
          {o.items.map((x, i) => x.comment !== undefined ? (
            <tr key={i} className="ga-comment"><td colSpan={canEdit ? 4 : 3}># {x.comment}</td></tr>
          ) : (
            <tr key={i}>
              <td className="ga-rel">{canEdit && x.tag !== "port" ? (
                // one 埠 item an output, always (both compilers refuse a second <port>): another item cannot become one
                <select className="ga-select mono" value={x.tag} onChange={(e) => setItem(i, A.outputKindChange(x, e.target.value))}>
                  {[...new Set(PORT_TAGS.filter((g) => g !== "port").concat([x.tag]))].map((g) =>
                    <option key={g} value={g}>{t("outputs.tag." + g) === "outputs.tag." + g ? g : t("outputs.tag." + g)}</option>)}
                </select>) : <span className={canEdit ? "ga-fixedkind" : "mono"}>{canEdit ? t("outputs.tag.port") : x.tag}</span>}</td>
              <td>{canEdit ? (A.OUTPUT_KINDS[x.tag]?.kw ? (
                <select className="ga-select mono" value={x.val} onChange={(e) => setItem(i, { val: e.target.value })}>
                  {[...new Set(A.OUTPUT_KINDS[x.tag].kw.concat(x.val ? [x.val] : []))].map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              ) : x.tag === "port" ? <ChipPicker t={t} items={A.splitList(x.val)} minOne placeholder={t("rules.pickIngress")}
                options={(ctx.caps?.ports || []).map((p) => p.name).sort(A.comparePorts)} setItems={(w) => w.length && setItem(i, { val: A.joinList(w) })} />
              : <CellInput value={x.val} placeholder={x.tag === "Q" || x.tag === "QinQ" ? "0-4095" : ""} onCommit={(v) => setItem(i, { val: v.trim() })} />)
                : <span className="mono">{x.val}</span>}
                {canEdit && t("outputs.desc." + x.tag) !== "outputs.desc." + x.tag && <div className="ga-fhint">{t("outputs.desc." + x.tag)}</div>}</td>
              <td>{(x.tag === "Q" || x.tag === "QinQ") && (canEdit
                ? <span className="ga-inline"><span className="mgr-dim">{t("outputs.priority")}</span>
                  <CellInput className="ga-short" value={prio(x)} placeholder="0-7" onCommit={(v) => setPrio(i, x, v.trim())} /></span>
                : prio(x) && <span className="mono mgr-dim">priority={prio(x)}</span>)}</td>
              {canEdit && <td className="mgr-act"><button className="copy-btn"
                disabled={o.items.filter((y) => y.comment === undefined).length === 1 || (x.tag === "port" && portItems === 1)}
                title={x.tag === "port" && portItems === 1 ? t("outputs.portNeeded") : undefined}
                onClick={() => onWrite({ ...o, items: o.items.filter((_, k) => k !== i) })}>✕</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
      {A.outputProblems(o).map(([k, p]) => <p key={k} className="set-hint warn">{t(k, p)}
        {canEdit && k === "outputs.portTwice" && <button className="copy-btn ga-eg-fix" onClick={() => onWrite(A.mergeOutputPorts(o))}>{t("outputs.mergePorts")}</button>}</p>)}
      {canEdit && <button className="copy-btn ga-add" onClick={() => onWrite({ ...o, items: o.items.concat([portItems ? { tag: "pop", val: "vlan", attrs: [] } : { tag: "port", val: "P1", attrs: [] }]) })}>
        ＋ {t("outputs.addItem")}</button>}
      {askDel && (
        <Modal title={t("outputs.del")} warn onClose={() => setAskDel(false)}>
          <p>{t("outputs.delUsed", { id: "O" + o.id, n: uses.length })}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAskDel(false)}>{t("common.cancel")}</button>
            <button className="sys-refresh" onClick={() => { setAskDel(false); onWrite(null); }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- the whole text */
/* A text with line numbers, Tab for two spaces. */
function CodeEditor({ v, setV, onBlur, canEdit, errLine, taRef }) {
  const gut = useRef(null);
  const n = v.split("\n").length;
  return (
    <div className="ga-editor">
      <div className="ga-gutter" ref={gut} aria-hidden="true">
        {Array.from({ length: n }, (_, i) => <div key={i} className={i + 1 === errLine ? "err" : ""}>{i + 1}</div>)}
      </div>
      <textarea ref={taRef} className="ga-textarea mono" value={v} readOnly={!canEdit} spellCheck={false}
        onChange={(e) => setV(e.target.value)} onBlur={onBlur}
        onScroll={(e) => { if (gut.current) gut.current.scrollTop = e.currentTarget.scrollTop; }}
        onKeyDown={(e) => {
          if (e.key === "Tab" && canEdit) {
            e.preventDefault();
            const s = e.currentTarget.selectionStart;
            const nv = v.slice(0, s) + "  " + v.slice(e.currentTarget.selectionEnd);
            setV(nv);
            requestAnimationFrame(() => taRef.current?.setSelectionRange(s + 2, s + 2));
          }
        }} />
    </div>
  );
}

/* 文字: the configuration as the CLI writes it, or as its run.xml to read (the user: 文字裡面也提供xml, then 或是提供檢視即可)
   -- one configuration either way; the choice is remembered. */
function TextTab({ t, call, text, setText, canEdit, errLine, errMsg, jump }) {
  const [mode, setMode0] = useState(() => (readPrefs().textView === "xml" ? "xml" : "cli"));
  const setMode = (m) => { setMode0(m); writePrefs({ textView: m }); };
  useEffect(() => { if (jump) setMode0("cli"); }, [jump]);       // a check's line is a line of the text
  return (
    <div className="ga-text">
      <div className="ga-textbar">
        <span className="acct-seg ga-seg ga-textmode">
          <button className={mode === "cli" ? "on" : ""} onClick={() => setMode("cli")}>{t("text.cli")}</button>
          <button className={mode === "xml" ? "on" : ""} onClick={() => setMode("xml")}>XML</button>
        </span>
        <span className="set-hint">{mode === "xml" ? t("text.xmlLead") : t("text.lead")}</span>
      </div>
      {mode === "xml" ? <XmlText t={t} call={call} text={text} />
        : <CliText t={t} text={text} setText={setText} canEdit={canEdit} errLine={errLine} errMsg={errMsg} jump={jump} />}
    </div>
  );
}

function CliText({ text, setText, canEdit, errLine, errMsg, jump }) {
  const [v, setV] = useState(text);
  const ta = useRef(null);
  useEffect(() => { setV(text); }, [text]);
  // one undo step for a stretch of typing: the text goes to the candidate a moment after the last key
  useEffect(() => {
    if (v === text) return undefined;
    const h = setTimeout(() => setText(v), 400);
    return () => clearTimeout(h);
  }, [v, text, setText]);
  useEffect(() => {
    if (!jump || !ta.current) return;
    const lines = v.split("\n");
    const start = lines.slice(0, jump - 1).reduce((s, l) => s + l.length + 1, 0);
    ta.current.focus();
    ta.current.setSelectionRange(start, start + (lines[jump - 1] || "").length);
    ta.current.scrollTop = Math.max(0, (jump - 5) * 19.5);
  }, [jump]);   // only a new jump moves the caret, not every keystroke
  return (
    <>
      {errMsg && <p className="set-hint err">{errMsg}</p>}
      <CodeEditor v={v} setV={setV} onBlur={() => { if (v !== text) setText(v); }} canEdit={canEdit} errLine={errLine} taRef={ta} />
    </>
  );
}

/* The run.xml of the configuration being edited, made by the agent's own parser (/grisma/config/convert), to read only
   (the user: 或是提供檢視即可): the text and the tables stay the one place it is edited. */
function XmlText({ t, call, text }) {
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const ta = useRef(null);
  useEffect(() => {
    let live = true;
    const h = setTimeout(() => {
      call("/grisma/config/convert", { method: "POST", body: { cli: text } })
        .then((r) => { if (live) { setV(r.xml); setErr(""); } })
        .catch((e) => { if (live) setErr(t("text.xmlNoText", { e: e.body?.error || e.message })); });
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [text, call, t]);
  return (
    <>
      {err && <p className="set-hint err">{err}</p>}
      {v === null ? (!err && <p className="mgr-dim">{t("app.loading")}</p>)
        : <CodeEditor v={v} setV={() => {}} canEdit={false} errLine={0} taRef={ta} />}
    </>
  );
}

function DiffView({ t, a, b, aLabel, bLabel }) {
  const d = useMemo(() => A.foldDiff(A.diffLines(a, b)), [a, b]);
  const c = A.diffCounts(d);
  if (!c.added && !c.removed) return <p className="mgr-empty">{t("diff.same")}</p>;
  return (
    <div className="ga-diff">
      <div className="ga-diff-head"><span className="ga-del">− {aLabel}</span><span className="ga-ins">+ {bLabel}</span>
        <span className="mgr-dim">{t("diff.counts", { a: c.added, r: c.removed })}</span></div>
      <pre className="ga-diff-body mono">
        {d.map((x, i) => x.t === "fold" ? <div key={i} className="fold">⋯ {t("diff.fold", { n: x.n })}</div> : (
          <div key={i} className={x.t === "+" ? "ins" : x.t === "-" ? "del" : ""}>
            <span className="ln">{x.a ?? ""}</span><span className="ln">{x.b ?? ""}</span><span className="sg">{x.t}</span>{x.s || " "}
          </div>
        ))}
      </pre>
    </div>
  );
}

/* ================================================================== history */
function HistoryView({ ctx }) {
  const { t, call, running, priv, loadRunning, loadIntoEditor } = ctx;
  const [hist, setHist] = useState(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(null);
  const [rev, setRev] = useState(null);         // the revision's text
  const [view, setView] = useState("diff");
  const [prevText, setPrevText] = useState(null);
  const [askRb, setAskRb] = useState(null);
  const [askSave, setAskSave] = useState(null);
  const load = useCallback(async () => {
    try { setHist(await call("/grisma/config/history?limit=100")); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load, running?.rev, running?.pending?.rev]);
  useEffect(() => {
    if (sel == null) { setRev(null); setPrevText(null); return; }
    let live = true;
    call(`/grisma/config/revision?rev=${sel}`).then((r) => live && setRev(r)).catch((e) => live && setRev({ error: e.message }));
    const prev = (hist?.history || []).find((h) => h.rev < sel);
    if (prev) call(`/grisma/config/revision?rev=${prev.rev}`).then((r) => live && setPrevText(r.cli)).catch(() => live && setPrevText(null));
    else setPrevText("");
    return () => { live = false; };
  }, [sel, call, hist]);
  const list = hist?.history || [];
  const cur = list.find((h) => h.sha === running?.sha);
  const h = list.find((x) => x.rev === sel);
  const prev = list.find((x) => x.rev < sel);
  return (
    <div>
      <p className="set-hint">{t("hist.kept")}</p>
      {err && <p className="set-hint err">{err}</p>}
      <div className="mgr-split">
        <div className="mgr-pane">
          <div className="mgr-table-wrap">
            <table className="acct-table mgr-table ga-hist">
              <thead><tr><th>#</th><th>{t("hist.time")}</th><th>{t("hist.who")}</th><th>{t("hist.comment")}</th><th>{t("hist.applied")}</th><th>{t("hist.state")}</th></tr></thead>
              <tbody>
                {list.map((x) => {
                  const st = A.revState(x, cur?.rev, running?.pending);
                  return (
                    <tr key={x.rev} className={(sel === x.rev ? "on " : "") + "ga-clickrow"} onClick={() => setSel(sel === x.rev ? null : x.rev)}>
                      <td className="mono">{x.rev}</td>
                      <td className="mono mgr-nowrap">{A.fmtTime(x.ts)}</td>
                      <td className="mgr-nowrap">{x.who || "–"} <span className="mgr-dim">{viaText(t, x.via)}</span></td>
                      <td className="ga-note">{x.comment}</td>
                      <td className="mgr-dim ga-plan">{x.mode === "full" ? t("hist.full") : x.mode === "flows" ? A.planText(x.plan, planWords(t)) : ""}
                        {x.seconds != null ? <span> · {x.seconds} s</span> : null}</td>
                      <td>{st && <span className={"ga-state " + st}>{t("hist.st." + st)}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {hist && !list.length && <p className="mgr-empty">{t("hist.none")}</p>}
        </div>
        {h && (
          <aside className="mgr-drawer ga-hist-drawer">
            <div className="mgr-drawer-head">
              <div><div className="mgr-drawer-title">{t("hist.rev", { rev: h.rev })}</div>
                <span className="mgr-dim">{A.fmtTime(h.ts)} · {h.who || "–"} {viaText(t, h.via)}</span></div>
              <button className="copy-btn" onClick={() => setSel(null)}>✕</button>
            </div>
            {h.comment && <p className="ga-hist-comment">{h.comment}</p>}
            <dl className="mgr-kv">
              <dt>{t("hist.applied")}</dt><dd>{h.mode === "full" ? t("hist.full") : h.mode === "flows" ? A.planText(h.plan, planWords(t)) : t("hist.notApplied")}</dd>
              {h.confirmed && <><dt>{t("hist.st.confirmed")}</dt><dd>{A.fmtTime(h.confirmed.ts)} · {h.confirmed.who}</dd></>}
              {h.rolled_back && <><dt>{t("hist.st.rolledBack")}</dt><dd>{A.fmtTime(h.rolled_back.ts)} · {h.rolled_back.who || h.rolled_back.via}</dd></>}
              <dt>{t("cfg.rules")}</dt><dd>{h.summary ? t("ov.rulesSum", { blocks: h.summary.rules_blocks, rules: h.summary.rules }) + " · " + t("hist.fo", { f: h.summary.filters, o: h.summary.outputs }) : "–"}</dd>
            </dl>
            <div className="mgr-buttons left">
              {priv >= A.PRIV.operator && rev?.cli != null && <button className="copy-btn" onClick={() => loadIntoEditor(rev.cli)}>{t("hist.load")}</button>}
              {priv >= A.PRIV.operator && h.sha !== running?.sha && <button className="sys-refresh" disabled={!!running?.pending} onClick={() => setAskRb(h)}>{t("hist.rollback")}</button>}
              {priv >= A.PRIV.operator && <button className="copy-btn" onClick={() => setAskSave(h)}>{t("sv.keepRev")}</button>}
              <a className="copy-btn" href={apiUrl(`/grisma/config/download?rev=${h.rev}&format=cli`)} download>{t("sv.download")}</a>
            </div>
            <span className="acct-seg ga-seg">
              <button className={view === "diff" ? "on" : ""} onClick={() => setView("diff")}>{t("hist.vsPrev")}</button>
              <button className={view === "now" ? "on" : ""} onClick={() => setView("now")}>{t("hist.vsNow")}</button>
              <button className={view === "text" ? "on" : ""} onClick={() => setView("text")}>{t("hist.text")}</button>
            </span>
            {!rev ? <p className="mgr-dim">{t("app.loading")}</p> : rev.error ? <p className="set-hint err">{rev.error}</p>
              : view === "text" ? <pre className="ga-pre mono">{rev.cli || t("hist.empty")}</pre>
              : view === "now" ? <DiffView t={t} a={rev.cli} b={running?.cli || ""} aLabel={"#" + h.rev} bLabel={t("cfg.running", { rev: running?.rev })} />
              : prevText == null ? <p className="mgr-dim">{t("app.loading")}</p>
              : <DiffView t={t} a={prevText} b={rev.cli} aLabel={prev ? "#" + prev.rev : t("hist.nothingBefore")} bLabel={"#" + h.rev} />}
          </aside>
        )}
      </div>
      {askRb && <RollbackDialog ctx={ctx} h={askRb} onClose={() => setAskRb(null)} onDone={() => { setAskRb(null); load(); loadRunning(); }} />}
      {askSave && <SaveDialog ctx={ctx} rev={askSave.rev} onClose={() => setAskSave(null)} onDone={() => { setAskSave(null); ctx.setTab("saved"); }} />}
    </div>
  );
}

function RollbackDialog({ ctx, h, onClose, onDone }) {
  const { t, call } = ctx;
  const [hold, setHold] = useState(false);
  const [secs, setSecs] = useState(120);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const body = { rev: h.rev, comment: comment.trim() };
      if (hold) body.confirm = Math.max(10, Math.min(3600, Number(secs) || 120));
      await call("/grisma/config/rollback", { method: "POST", body });
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={t("hist.rollbackTo", { rev: h.rev })} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <p className="set-hint">{t("hist.rollbackHint", { rev: h.rev })}</p>
        <label className="ml"><span>{t("commit.comment")}</span><input value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        <label className="ga-check"><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> {t("commit.hold")}
          <input type="number" className="ga-num" min={10} max={3600} value={secs} disabled={!hold} onChange={(e) => setSecs(e.target.value)} /> {t("commit.seconds")}</label>
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy} onClick={go}>{busy ? t("commit.busy") : t("hist.rollback")}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================== Export / Import */
// Saved configurations: the Go console's snapshots (a zip holding run.xml each), so both consoles and the Go
// event triggers see the same list. Save the running one, a revision or the editor's text; import a zip, a
// run.xml or the CLI's text; download as any of the three; restore = a commit like any other.
function SavedView({ ctx, embedded }) {
  const { t, call, running, priv, loadRunning, loadIntoEditor, editFile, savedNote, setSavedNote } = ctx;
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(() => savedNote?.name ?? null);
  const [item, setItem] = useState(null);         // the selected one's text
  const [view, setView] = useState("now");
  const [ask, setAsk] = useState(null);            // {kind: save|import|rename|delete|restore, it}
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    try { setData(await call("/grisma/saved")); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load, running?.sha]);
  useEffect(() => {
    if (sel == null) { setItem(null); return undefined; }
    let live = true;
    setItem(null);
    call(`/grisma/saved/get?name=${encodeURIComponent(sel)}`).then((r) => live && setItem(r)).catch((e) => live && setItem({ error: e.message }));
    return () => { live = false; };
  }, [sel, call, data?.items?.find((x) => x.name === sel)?.saved]);
  const list = (data?.items || []).filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase())
    || String(x.comment || "").toLowerCase().includes(q.toLowerCase()));
  const it = (data?.items || []).find((x) => x.name === sel);
  const op = priv >= A.PRIV.operator;
  const dl = (name, fmt) => apiUrl(`/grisma/saved/download?name=${encodeURIComponent(name)}&format=${fmt}`);
  const done = (name) => { setAsk(null); load(); if (name !== undefined) setSel(name); };
  return (
    <div className={embedded ? "" : "ga-page"}>
      {!embedded && <PendingBanner ctx={ctx} />}
      <div className="mgr-toolbar">
        {op && <button className="sys-refresh" onClick={() => setAsk({ kind: "save" })}>{t("sv.save")}</button>}
        {op && <button className="copy-btn" onClick={() => setAsk({ kind: "import" })}>{t("sv.import")}</button>}
        <span className="ga-dl">{t("sv.exportRunning")}
          <a className="mgr-link" href={apiUrl("/grisma/config/download?format=cli")} download>{t("sv.fmt.cli")}</a>
          <a className="mgr-link" href={apiUrl("/grisma/config/download?format=xml")} download>XML</a>
          <a className="mgr-link" href={apiUrl("/grisma/config/download?format=zip")} download>ZIP</a></span>
        <span className="mgr-spacer" />
        {data && <span className="mgr-dim">{t("sv.count", { n: data.items.length, max: data.max })}</span>}
        <input className="mgr-search" placeholder={t("sv.search")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <p className="set-hint">{t("sv.hint")}</p>
      {savedNote && (
        <div className={"ga-result " + ((savedNote.overlaps || []).length || (savedNote.icmp || []).length ? "warn" : "ok")}>
          <b>{t("fe.saved", { name: savedNote.name })}</b> <span>{t("fe.savedHint")}</span>
          {(savedNote.icmp || []).length > 0 && <div className="set-hint warn ga-said">{t("fe.icmp", { list: savedNote.icmp.map((x) => x.name ? `${x.name} (${x.target})` : x.target).join(", ") })}
            {" "}<button className="mgr-link" onClick={() => ctx.setTab("icmp")}>{t("fe.toIcmp")}</button></div>}
          <Overlaps t={t} list={savedNote.overlaps} />
          <button className="copy-btn ga-ml-auto" onClick={() => setSavedNote(null)}>✕</button>
        </div>
      )}
      {err && <p className="set-hint err">{err}</p>}
      <div className="mgr-split">
        <div className="mgr-pane">
          <div className="mgr-table-wrap">
            <table className="acct-table mgr-table ga-saved">
              <thead><tr><th>{t("sv.name")}</th><th>{t("sv.saved")}</th><th>{t("sv.lastRestored")}</th><th>{t("hist.who")}</th><th>{t("sv.source")}</th><th>{t("cfg.rules")}</th><th>{t("hist.state")}</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.file} className={(sel === x.name ? "on " : "") + "ga-clickrow"} onClick={() => setSel(sel === x.name ? null : x.name)}>
                    <td className="ga-sv-name">{x.name}{x.comment ? <div className="mgr-dim ga-note">{x.comment}</div> : null}</td>
                    <td className="mono mgr-nowrap">{A.fmtTime(x.saved || x.mtime)}</td>
                    <td className="mono mgr-nowrap" title={x.restored ? restoredBy(t, x.restored) : undefined}>
                      {x.restored ? A.fmtTime(x.restored.ts) : <span className="mgr-dim">{t("sv.never")}</span>}</td>
                    <td className="mgr-nowrap">{x.by || "–"} {x.via ? <span className="mgr-dim">{viaText(t, x.via)}</span> : null}</td>
                    <td className="mgr-dim">{svSource(t, x.source)}</td>
                    <td className="mgr-dim mgr-nowrap">{x.summary ? t("ov.rulesSum", { blocks: x.summary.rules_blocks, rules: x.summary.rules }) : "–"}</td>
                    <td>
                      {x.running && <span className="ga-state current">{t("hist.st.current")}</span>}
                      {x.triggers && <span className="ga-state trig" title={t("sv.trigTip")}>{t("sv.trig", { n: x.triggers.map((g) => "#" + g.trigger).join(", ") })}</span>}
                      {x.error && <span className="ga-state bad" title={x.error}>{t("sv.broken")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && !list.length && <p className="mgr-empty">{q ? t("sv.noMatch") : t("sv.none")}</p>}
        </div>
        {it && (
          <aside className="mgr-drawer ga-hist-drawer">
            <div className="mgr-drawer-head">
              <div><div className="mgr-drawer-title">{it.name}</div>
                <span className="mgr-dim">{A.fmtTime(it.saved || it.mtime)}{it.by ? " · " + it.by : ""} {viaText(t, it.via)}</span></div>
              <button className="copy-btn" onClick={() => setSel(null)}>✕</button>
            </div>
            {it.comment && <p className="ga-hist-comment">{it.comment}</p>}
            <dl className="mgr-kv">
              <dt>{t("sv.source")}</dt><dd>{svSource(t, it.source) || t("sv.goConsole")}</dd>
              <dt>{t("cfg.rules")}</dt><dd>{it.summary ? t("ov.rulesSum", { blocks: it.summary.rules_blocks, rules: it.summary.rules }) + " · " + t("hist.fo", { f: it.summary.filters, o: it.summary.outputs }) : "–"}</dd>
              <dt>{t("sv.lastRestored")}</dt><dd>{it.restored ? `${A.fmtTime(it.restored.ts)} · ${restoredBy(t, it.restored)}` : t("sv.never")}</dd>
              {it.triggers && <><dt>{t("sv.triggers")}</dt><dd>{it.triggers.map((g) => `#${g.trigger} ${g.active ? t("sv.on") : t("sv.off")}`).join(", ")}</dd></>}
              <dt>{t("sv.size")}</dt><dd>{A.fmtBytes(it.size)}</dd>
            </dl>
            {it.error && <p className="set-hint err">{it.error}</p>}
            {/* the actions on the left, the downloads at the far right of the same line (the user: 把下載放到靠最右邊) */}
            <div className="ga-actrow">
              <div className="mgr-buttons left">
                {op && !it.running && !it.error && <button className="sys-refresh" disabled={!!running?.pending} onClick={() => setAsk({ kind: "restore", it })}>{t("sv.restore")}</button>}
                {op && item?.cli != null && <button className="copy-btn ga-edit" title={t("fe.editTip")} onClick={() => editFile({ name: it.name, cli: item.cli, sha: item.sha })}>{t("fe.edit")}</button>}
                {op && item?.cli != null && <button className="copy-btn" title={t("fe.loadTip")} onClick={() => loadIntoEditor(item.cli)}>{t("fe.load")}</button>}
                {op && <button className="copy-btn" onClick={() => setAsk({ kind: "rename", it })}>{t("sv.rename")}</button>}
                {op && <button className="copy-btn ga-danger" disabled={!!it.triggers} title={it.triggers ? t("sv.trigTip") : ""} onClick={() => setAsk({ kind: "delete", it })}>{t("sv.delete")}</button>}
              </div>
              <div className="ga-dl ga-dl-right">{t("sv.download")}
                <a className="mgr-link" href={dl(it.name, "zip")} download>ZIP</a>
                <a className="mgr-link" href={dl(it.name, "xml")} download>XML</a>
                <a className="mgr-link" href={dl(it.name, "cli")} download>{t("sv.fmt.cli")}</a></div>
            </div>
            <span className="acct-seg ga-seg">
              <button className={view === "now" ? "on" : ""} onClick={() => setView("now")}>{t("hist.vsNow")}</button>
              <button className={view === "text" ? "on" : ""} onClick={() => setView("text")}>{t("hist.text")}</button>
              <button className={view === "xml" ? "on" : ""} onClick={() => setView("xml")}>XML</button>
            </span>
            {!item ? <p className="mgr-dim">{t("app.loading")}</p> : item.error && item.cli == null ? <p className="set-hint err">{item.error}</p>
              : view === "text" ? <pre className="ga-pre mono">{item.cli || t("hist.empty")}</pre>
              : view === "xml" ? <pre className="ga-pre mono">{item.xml}</pre>
              : <DiffView t={t} a={running?.cli || ""} b={item.cli || ""} aLabel={t("cfg.running", { rev: running?.rev })} bLabel={it.name} />}
          </aside>
        )}
      </div>
      {ask?.kind === "save" && <SaveDialog ctx={ctx} onClose={() => setAsk(null)} onDone={(n) => done(n)} />}
      {ask?.kind === "import" && <ImportDialog ctx={ctx} onClose={() => setAsk(null)} onDone={(n) => done(n)} />}
      {ask?.kind === "rename" && <RenameDialog ctx={ctx} it={ask.it} onClose={() => setAsk(null)} onDone={(n) => done(n)} />}
      {ask?.kind === "delete" && (
        <ConfirmDialog ctx={ctx} title={t("sv.deleteTitle", { name: ask.it.name })} text={t("sv.deleteHint")} action={t("sv.delete")} warn
          run={() => call("/grisma/saved/delete", { method: "POST", body: { name: ask.it.name } })} onClose={() => setAsk(null)} onDone={() => done(null)} />
      )}
      {ask?.kind === "restore" && <RestoreDialog ctx={ctx} it={ask.it} onClose={() => setAsk(null)} onDone={() => { done(ask.it.name); loadRunning(); }} />}
    </div>
  );
}

/* Who restored a saved configuration: the agent's own record (account, revision), or the Go console's restore time --
   its page, or the ICMP daemon switching through it -- which says neither and is good to the minute. */
function restoredBy(t, r) {
  if (r.via === "go") return t("sv.restoredGo");
  return [r.who || "–", r.rev ? t("hist.rev", { rev: r.rev }) : ""].filter(Boolean).join(" · ");
}

function svSource(t, s) {
  if (!s) return "";
  let m = /^revision (\d+)$/.exec(s);
  if (m) return t("sv.src.rev", { rev: m[1] });
  if (s === "editor") return t("sv.src.editor");
  if (s === "running") return t("sv.src.running");
  m = /^import of (.*)$/.exec(s);
  if (m) return t("sv.src.import", { file: m[1] });
  return s;
}

function SaveDialog({ ctx, rev, copyOf, onClose, onDone }) {
  const { t, call, running, cand, dirty } = ctx;
  const [from, setFrom] = useState(rev ? "revision" : copyOf ? "editor" : "running");
  const [name, setName] = useState(copyOf ? copyOf + "-2" : "");
  const [comment, setComment] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const body = { name: name.trim(), comment: comment.trim(), overwrite, from: from === "editor" ? "text" : from };
      if (from === "revision") body.rev = rev;
      if (from === "editor") body.cli = cand;
      const r = await call("/grisma/saved/save", { method: "POST", body });
      onDone(r.name, r);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={rev ? t("sv.keepRevTitle", { rev }) : copyOf ? t("fe.saveAsTitle", { name: copyOf }) : t("sv.save")} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        {!rev && !copyOf && (
          <div className="ga-radio">
            <label><input type="radio" checked={from === "running"} onChange={() => setFrom("running")} /> {t("sv.fromRunning", { rev: running?.rev })}</label>
            <label className={cand != null && dirty ? "" : "mgr-dim"}><input type="radio" disabled={!(cand != null && dirty)} checked={from === "editor"} onChange={() => setFrom("editor")} /> {t("sv.fromEditor")}</label>
          </div>
        )}
        <label className="ml"><span>{t("sv.name")}</span><input value={name} autoFocus placeholder={t("sv.namePh")} onChange={(e) => setName(e.target.value)} /></label>
        <label className="ml"><span>{t("commit.comment")}</span><input value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        {err?.status === 409 && <label className="ga-check"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> {t("sv.overwrite")}</label>}
        {err && <p className="set-hint err">{err.message}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy} onClick={go}>{busy ? t("sv.busy") : t("sv.saveBtn")}</button>
        </div>
      </div>
    </Modal>
  );
}

function ImportDialog({ ctx, onClose, onDone }) {
  const { t, call } = ctx;
  const [file, setFile] = useState(null);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const pick = (f) => { setFile(f); setErr(null); if (f && !name) setName(f.name.replace(/\.(zip|xml|txt|cfg|conf)$/i, "")); };
  const go = async () => {
    if (!file) return;
    if (file.size > 4 << 20) { setErr(new Error(t("sv.tooBig"))); return; }
    setBusy(true); setErr(null);
    try {
      const qs = new URLSearchParams({ filename: file.name, name: name.trim(), comment: comment.trim() });
      if (overwrite) qs.set("overwrite", "1");
      const r = await call("/grisma/saved/upload?" + qs, { method: "POST", raw: await file.arrayBuffer() });
      onDone(r.name);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={t("sv.import")} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <p className="set-hint">{t("sv.importHint")}</p>
        <label className="ml"><span>{t("sv.file")}</span><input type="file" accept=".zip,.xml,.txt,.cfg,.conf,text/plain,application/zip,application/xml" onChange={(e) => pick(e.target.files?.[0] || null)} /></label>
        <label className="ml"><span>{t("sv.name")}</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="ml"><span>{t("commit.comment")}</span><input value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        {err?.status === 409 && <label className="ga-check"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> {t("sv.overwrite")}</label>}
        {err && <p className="set-hint err">{err.body?.line ? t("sv.atLine", { line: err.body.line }) + " " : ""}{err.message}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || !file} onClick={go}>{busy ? t("sv.busy") : t("sv.importBtn")}</button>
        </div>
      </div>
    </Modal>
  );
}

function RenameDialog({ ctx, it, onClose, onDone }) {
  const { t, call } = ctx;
  const [to, setTo] = useState(it.name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await call("/grisma/saved/rename", { method: "POST", body: { name: it.name, to: to.trim() } }); onDone(r.name); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={t("sv.renameTitle", { name: it.name })} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        {it.triggers && <p className="set-hint warn">{t("sv.trigTip")}</p>}
        <label className="ml"><span>{t("sv.newName")}</span><input value={to} autoFocus onChange={(e) => setTo(e.target.value)} /></label>
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || !to.trim() || to.trim() === it.name} onClick={go}>{t("sv.rename")}</button>
        </div>
      </div>
    </Modal>
  );
}

function ConfirmDialog({ ctx, title, text, action, warn, run, onClose, onDone }) {
  const { t } = ctx;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { await run(); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} warn={warn} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <p className="set-hint">{text}</p>
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className={"sys-refresh" + (warn ? " ga-danger" : "")} disabled={busy} onClick={go}>{action}</button>
        </div>
      </div>
    </Modal>
  );
}

/* Going back to the Go console (firmware.py GOBACK): what goes, what stays, and a box to tick first. */
function GoBackDialog({ ctx, v, run, onClose }) {
  const { t } = ctx;
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { await run(); } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal title={t("fw.go.title", { v })} warn onClose={busy ? undefined : onClose}>
      <div className="mgr-form ga-fw-godlg">
        <p className="set-hint">{t("fw.go.what", { v })}</p>
        <p className="set-hint"><b>{t("fw.go.keepT")}</b> {t("fw.go.keep")}</p>
        <p className="set-hint"><b>{t("fw.go.loseT")}</b> {t("fw.go.lose")}</p>
        <p className="set-hint">{t("fw.go.return")}</p>
        <label className="ga-check"><input type="checkbox" checked={sure} disabled={busy} onChange={(e) => setSure(e.target.checked)} /> {t("fw.go.sure")}</label>
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh ga-danger" disabled={busy || !sure} onClick={go}>{busy ? t("common.working") : t("fw.go.button", { v })}</button>
        </div>
      </div>
    </Modal>
  );
}

function RestoreDialog({ ctx, it, onClose, onDone }) {
  const { t, call, running } = ctx;
  const [hold, setHold] = useState(false);
  const [secs, setSecs] = useState(120);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const body = { name: it.name, comment: comment.trim() || t("sv.restoreComment", { name: it.name }), base: running?.sha };
      if (hold) body.confirm = Math.max(10, Math.min(3600, Number(secs) || 120));
      await call("/grisma/saved/restore", { method: "POST", body });
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={t("sv.restoreTitle", { name: it.name })} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <p className="set-hint">{t("sv.restoreHint", { name: it.name })}</p>
        <label className="ml"><span>{t("commit.comment")}</span><input value={comment} placeholder={t("sv.restoreComment", { name: it.name })} onChange={(e) => setComment(e.target.value)} /></label>
        <label className="ga-check"><input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> {t("commit.hold")}
          <input type="number" className="ga-num" min={10} max={3600} value={secs} disabled={!hold} onChange={(e) => setSecs(e.target.value)} /> {t("commit.seconds")}</label>
        {err && <p className="set-hint err">{err}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy} onClick={go}>{busy ? t("commit.busy") : t("sv.restore")}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================== OpenFlow */
function OpenFlowView({ ctx }) {
  const { t, call } = ctx;
  const [what, setWhat] = useState("flows");
  const [text, setText] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try { setText(await call(`/grisma/openflow?what=${what}`)); setErr(""); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [call, what]);
  useEffect(() => { setText(null); load(); }, [load]);
  const lines = String(text || "").split("\n").filter((l) => l.trim());
  const shown = q ? lines.filter((l) => l.toLowerCase().includes(q.toLowerCase())) : lines;
  return (
    <div>
      <div className="mgr-toolbar">
        <span className="acct-seg ga-seg">
          {["flows", "groups", "ports"].map((w) => <button key={w} className={what === w ? "on" : ""} onClick={() => setWhat(w)}>{t("of." + w)}</button>)}
        </span>
        <input className="mgr-search" placeholder={t("of.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="mgr-spacer" />
        <span className="mgr-dim">{t("of.lines", { n: shown.length, all: lines.length })}</span>
        <button className="copy-btn" disabled={busy} onClick={load}>{t("common.refresh")}</button>
      </div>
      <p className="set-hint">{t("of.lead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {text == null ? <p className="mgr-dim">{t("app.loading")}</p> : <pre className="ga-pre mono ga-of">{shown.join("\n") || t("of.empty")}</pre>}
    </div>
  );
}

/* ================================================================== alerts and events */

function EventsTab({ ctx }) {
  const { t } = ctx;
  const page = EVT_PAGES.includes(ctx.tab) ? ctx.tab : "events";
  return (
    <div className="ga-page">
      <nav className="mgr-subnav ga-subnav ga-evnav">
        <button type="button" className={page === "events" ? "on" : ""} onClick={() => ctx.setTab("events")}>{t("tab.events")}</button>
        <button type="button" className={page === "alertset" ? "on" : ""} onClick={() => ctx.setTab("alertset")}>{t("as.title")}</button>
        <button type="button" className={page === "automation" ? "on" : ""} onClick={() => ctx.setTab("automation")}>{t("au.title")}</button>
      </nav>
      {page === "alertset" ? <AlertSettingsView ctx={ctx} />
        : page === "automation" ? <AutomationView ctx={ctx} /> : <EventsView ctx={ctx} />}
    </div>
  );
}

/* Who did it, as an event says: a log line's who and address, or the account an event names. */
function evWho(e) {
  const d = e.data || {};
  const who = d.who || d.by || d.user || "";
  return [who, d.ip || ""].filter(Boolean).join(" · ");
}

/* 告警與事件 › 事件: the alerts in force, and the events newest first -- the last 500, every 10 s, and since agent
   0.22.0 the ones kept before them on demand (往前再載入) and an event's whole content on a click: the 系統紀錄 page,
   agent.log itself, is gone (the user, 2026-12-14: 系統紀錄是否可以考慮拿掉 -> 依你建議做). */
function EventsView({ ctx }) {
  const { t, call, priv } = ctx;
  const [alerts, setAlerts] = useState(null);
  const [recent, setRecent] = useState(null);       // the last 500, newest first
  const [older, setOlder] = useState([]);           // read back with 往前再載入, newest first
  const [more, setMore] = useState(false);
  const [busyOld, setBusyOld] = useState(false);
  const [open, setOpen] = useState(null);           // the id of the event shown whole
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    const [a, e] = await Promise.allSettled([call("/grism/task/get_alerts"), call("/grism/task/get_events?limit=500")]);
    if (a.status === "fulfilled") setAlerts(a.value);
    if (e.status === "fulfilled") {
      setRecent((e.value.events || []).slice().reverse());
      setMore((m) => (older.length ? m : !!e.value.more));
    }
  }, [call, older.length]);
  const events = useMemo(() => A.mergeEvents(recent, older), [recent, older]);
  const loadOlder = async () => {
    const first = events?.[events.length - 1];
    if (!first) return;
    setBusyOld(true);
    try {
      const r = await call(`/grism/task/get_events?before=${first.id}&limit=500`);
      setOlder((o) => [...o, ...(r.events || []).slice().reverse()]);
      setMore(!!r.more);
    } catch { /* the next try says it again */ }
    setBusyOld(false);
  };
  useEffect(() => { load(); }, [load]);
  useReload(load, 10000);
  const act = A.sortAlerts(alerts?.active);
  const canAck = priv >= A.PRIV.operator;
  const [ackErr, setAckErr] = useState("");
  const ack = async (key) => {
    setAckErr("");
    try { await call("/grism/task/ack_alert", { method: "POST", body: { key } }); load(); } catch (e) { setAckErr(e.message); }
  };
  const kinds = [...new Set((events || []).map((e) => e.kind))].sort();
  const shown = (events || []).filter((e) => (!kind || e.kind === kind)
    && (!q || (String(e.text) + " " + evWho(e)).toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <div className="mgr-toolbar">
        <h2 className="mgr-h2">{t("ev.alerts")}</h2>
        {canAck && act.some((a) => !a.acked) && <button className="copy-btn ga-ml-auto" onClick={() => ack("*")}>{t("ev.ackAll")}</button>}
      </div>
      {ackErr && <p className="set-hint err">{ackErr}</p>}
      {!alerts ? <p className="mgr-dim">{t("app.loading")}</p> : act.length === 0 ? <p className="mgr-dim ga-mt">{t("ev.noAlerts")}</p> : (
        <table className="acct-table mgr-table ga-mt ga-alert-table">
          <thead><tr><th>{t("ev.sev")}</th><th>{t("ev.what")}</th><th>{t("ev.since")}</th><th /></tr></thead>
          <tbody>{act.map((a) => (
            <tr key={a.key} className={a.acked ? "ga-acked" : ""}>
              <td><SevTag t={t} s={a.severity} /></td><td title={a.text}>{A.alertText(a, t)}</td>
              <td className="mono mgr-nowrap">{A.fmtTime(a.since)}</td>
              <td className="mgr-act">{a.acked ? <span className="mgr-tag">{t("ev.acked")}</span>
                : canAck && <button className="copy-btn" title={t("ev.ackTip")} onClick={() => ack(a.key)}>{t("ev.ack")}</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <div className="mgr-toolbar ga-mt2">
        <h2 className="mgr-h2">{t("ev.events")}</h2>
        <select className="ga-select" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">{t("ev.allKinds")}</option>
          {kinds.map((k) => <option key={k} value={k}>{t("ev.kind." + k) === "ev.kind." + k ? k : t("ev.kind." + k)}</option>)}
        </select>
        <input className="mgr-search" placeholder={t("ev.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        {/* the switch's logs for whoever looks into a problem (agent 0.22.0), beside the events they come from (the
            user, 2026-12-14: 下載紀錄 放到 告警與事件裡面) */}
        {priv >= A.PRIV.admin && (
          <a className="copy-btn ga-ml-auto" href={apiUrl("/grisma/logs/download")} download title={t("sys.logsTip")}>{t("sys.logsDownload")}</a>
        )}
      </div>
      {!events ? <p className="mgr-dim">{t("app.loading")}</p> : shown.length === 0 ? <p className="mgr-empty">{t("ev.none")}</p> : (
        <table className="acct-table mgr-table mgr-ev-table">
          <thead><tr><th>{t("ev.time")}</th><th>{t("ev.kind")}</th><th>{t("ev.who")}</th><th>{t("ev.what")}</th></tr></thead>
          <tbody>{shown.map((e) => (
            <Fragment key={e.id}>
              <tr className={"ga-ev-row" + (e.data?.level === "error" ? " ga-ev-err" : e.data?.level === "warning" ? " ga-ev-warn" : "")
                + (open === e.id ? " on" : "")} title={t("ev.openTip")} onClick={() => setOpen(open === e.id ? null : e.id)}>
                <td className="mono mgr-nowrap">{A.fmtTime(e.ts)}</td>
                <td><span className="mgr-tag">{t("ev.kind." + e.kind) === "ev.kind." + e.kind ? e.kind : t("ev.kind." + e.kind)}</span></td>
                <td className="mgr-nowrap mgr-dim">{evWho(e) || "–"}</td>
                <td>{e.text}{e.data?.full && <span className="mgr-dim"> …</span>}</td></tr>
              {open === e.id && (
                <tr className="ga-ev-detail"><td colSpan={4}>
                  {e.data?.full && <pre className="ga-ev-full">{e.data.full}</pre>}
                  <dl className="mgr-kv">{A.eventDetail(e).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="mono">{v}</dd></Fragment>)}</dl>
                </td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table>
      )}
      {events && (more ? (
        <div className="mgr-buttons left ga-mt">
          <button className="copy-btn" disabled={busyOld} onClick={loadOlder}>{busyOld ? t("app.loading") : t("ev.earlier")}</button>
          <span className="mgr-dim">{t("ev.shownN", { n: events.length })}</span>
        </div>
      ) : events.length > 0 && <p className="mgr-dim ga-mt">{t("ev.allShown", { n: events.length })}</p>)}
    </>
  );
}

/* 告警設定: the agent's alerts.py as GRISM's Settings > Alerts -- the rules (read by everyone, changed at config), the SNMP
   trap targets, the e-mail and the webhooks (config). Each card applies on its own; the rules card sends the trap
   targets as saved, the trap card the rules as saved, so an unapplied edit of the one never rides with the other. */
function AlertSettingsView({ ctx }) {
  const { t, call, priv, lang, caps } = ctx;
  const cfg = priv >= A.PRIV.config;
  const [data, setData] = useState(null);
  const [rules, setRules] = useState(null);
  const [traps, setTraps] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({});
  const [trapTest, setTrapTest] = useState(null);
  const load = useCallback(async () => {
    try {
      const r = await call("/grism/task/get_alert_rules");
      setData(r); setRules(A.parseAlertRules(r)); setTraps(A.parseTrapTargets(r)); setErr("");
    } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const baseRules = data ? A.parseAlertRules(data) : null, baseTraps = data ? A.parseTrapTargets(data) : null;
  const probs = A.alertRulesProblems(rules), tprobs = A.trapTargetsProblems(traps);
  const rulesDirty = JSON.stringify(rules) !== JSON.stringify(baseRules), trapsDirty = JSON.stringify(traps) !== JSON.stringify(baseTraps);
  const apply = async (what) => {
    setBusy(what); setErr(""); setMsg({});
    try {
      const body = what === "rules" ? { rules: A.alertRulesPayload(rules) }
        : { rules: A.alertRulesPayload(baseRules), trap_targets: A.trapTargetsPayload(traps) };
      const r = await call("/grism/task/set_alert_rules", { method: "POST", body });
      const next = { ...data, ...r };
      setData(next);
      if (what === "rules") setRules(A.parseAlertRules(next)); else setTraps(A.parseTrapTargets(next));
      setMsg({ [what]: t("as.saved") });
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const testTraps = async () => {
    setTrapTest({ busy: true });
    try { setTrapTest(await call("/grism/task/test_alert_trap", { method: "POST", body: { trap_targets: A.trapTargetsPayload(traps) } })); }
    catch (e) { setTrapTest({ error: e.message }); }
  };
  const patch = (id, p) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const tpatch = (i, p) => setTraps((ts) => ts.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const bad = (id, f) => probs.some((p) => p.id === id && p.field === f);
  const tbad = (i, f) => tprobs.some((p) => p.row === i && p.field === f);
  const num = (r, f, step) => !A.ALERT_RULES[r.id].fields.includes(f) ? <span className="mgr-dim">—</span> : (
    <input type="number" min="0" step={step} className={"ga-num" + (bad(r.id, f) ? " bad" : "")} value={r[f]} disabled={!cfg || !r.enable}
      onChange={(e) => patch(r.id, { [f]: e.target.value })} />);
  return (
    <>
      <p className="set-hint">{t("as.lead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      <div className="sys-card" id="sec-alert-rules">
        <div className="sys-card-title">{t("as.rules")}</div>
        {!rules ? <p className="mgr-dim">{t("app.loading")}</p> : (
          <>
            <table className="acct-table mgr-table ga-al-table">
              <thead><tr><th>{t("as.rule")}</th><th>{t("as.enabled")}</th><th>{t("as.threshold")}</th><th>{t("as.clear")}</th>
                <th>{t("as.minPps")}</th><th>{t("as.sustain")}</th><th>{t("as.sev")}</th></tr></thead>
              <tbody>{rules.map((r) => {
                const meta = A.ALERT_RULES[r.id];
                return (
                  <tr key={r.id} className={r.enable ? "" : "ga-off"}>
                    <td title={t("as.h." + r.id)}><span className="ga-dotted">{t("as.r." + r.id)}</span></td>
                    <td><input type="checkbox" disabled={!cfg} checked={r.enable} onChange={(e) => patch(r.id, { enable: e.target.checked })} /></td>
                    <td className="mgr-nowrap">{num(r, "threshold", "any")}{meta.unit && meta.fields.includes("threshold") && <span className="mgr-dim"> {meta.unit}</span>}</td>
                    <td>{num(r, "clear", "any")}</td>
                    <td>{num(r, "min_pps", "1")}</td>
                    <td>{num(r, "sustain", "1")}</td>
                    <td><SevTag t={t} s={data?.severity?.[r.id] || "warning"} /></td>
                  </tr>
                );
              })}</tbody>
            </table>
            <p className="set-hint mgr-dim">{t("as.window", { s: data?.window_seconds ?? 30 })}</p>
            {probs.length > 0 && <p className="set-hint warn">{t("as.bad")}</p>}
            {cfg ? (
              <>
                {msg.rules && <p className="set-hint ok">{msg.rules}</p>}
                <div className="mgr-buttons left">
                  <button className="copy-btn" disabled={!rulesDirty || !!busy} onClick={() => setRules(baseRules)}>{t("as.revert")}</button>
                  <button className="sys-refresh" disabled={!rulesDirty || probs.length > 0 || !!busy} onClick={() => apply("rules")}>
                    {busy === "rules" ? t("common.working") : t("as.apply")}</button>
                </div>
              </>
            ) : <p className="set-hint mgr-dim">{t("as.readOnly")}</p>}
          </>
        )}
      </div>
      <div className="sys-card ga-mt2" id="sec-alert-traps">
        <div className="sys-card-title">{t("as.trapTitle")}</div>
        <p className="set-hint">{t("as.trapLead")}{caps?.agent?.mib && <> <a className="mgr-link mono" href={apiUrl("/grism/task/get_mib")} download="PACKETX-MIB.txt">{t("mib.get")}</a></>}</p>
        {traps && (traps.length === 0 ? <p className="mgr-dim">{t("as.trapNone")}</p> : (
          <table className="acct-table ga-al-table">
            <thead><tr><th>{t("as.enabled")}</th><th>{t("as.trapHost")}</th><th>{t("as.trapPort")}</th><th>{t("as.trapCommunity")}</th><th /></tr></thead>
            <tbody>{traps.map((x, i) => (
              <tr key={i} className={x.enable ? "" : "ga-off"}>
                <td><input type="checkbox" disabled={!cfg} checked={x.enable} onChange={(e) => tpatch(i, { enable: e.target.checked })} /></td>
                <td><input className={"mono" + (tbad(i, "host") ? " bad" : "")} disabled={!cfg} value={x.host} placeholder="192.168.1.56" onChange={(e) => tpatch(i, { host: e.target.value.trim() })} /></td>
                <td><input className={"mono ga-num" + (tbad(i, "port") ? " bad" : "")} type="number" min={1} max={65535} disabled={!cfg} value={x.port} onChange={(e) => tpatch(i, { port: e.target.value })} /></td>
                <td><input className={"mono" + (tbad(i, "community") ? " bad" : "")} disabled={!cfg} value={x.community} onChange={(e) => tpatch(i, { community: e.target.value })} /></td>
                <td>{cfg && <button className="copy-btn" onClick={() => setTraps((ts) => ts.filter((_, j) => j !== i))}>{t("as.remove")}</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        ))}
        {cfg && traps && (
          <>
            <div className="mgr-buttons left">
              <button className="copy-btn" disabled={traps.length >= (data?.max_trap_targets || A.MAX_TRAP_TARGETS)}
                onClick={() => setTraps((ts) => [...ts, A.mkTrapTarget()])}>{t("as.trapAdd")}</button>
              <button className="copy-btn" disabled={trapTest?.busy || tprobs.length > 0 || !traps.some((x) => x.enable)} onClick={testTraps}>
                {trapTest?.busy ? t("as.trapTesting") : t("as.trapTest")}</button>
            </div>
            {tprobs.length > 0 && <p className="set-hint warn">{t("as.trapBad")}</p>}
            {trapTest?.error && <p className="set-hint err">{trapTest.error}</p>}
            {trapTest?.results && (
              <ul className="ga-trap-results">
                {trapTest.results.map((r, i) => <li key={i} className={r.ok ? "ok" : "bad"}><span className="mono">{r.target}</span> {r.ok ? t("as.trapSent") : t("as.trapFailed") + (r.error ? ": " + r.error : "")}</li>)}
                <li className="mgr-dim">{t("as.trapSentNote")}</li>
              </ul>
            )}
            {msg.traps && <p className="set-hint ok">{msg.traps}</p>}
            <div className="mgr-buttons left">
              <button className="copy-btn" disabled={!trapsDirty || !!busy} onClick={() => setTraps(baseTraps)}>{t("as.revert")}</button>
              <button className="sys-refresh" disabled={!trapsDirty || tprobs.length > 0 || !!busy} onClick={() => apply("traps")}>
                {busy === "traps" ? t("common.working") : t("as.apply")}</button>
            </div>
          </>
        )}
      </div>
      {cfg ? <AlertMailCard ctx={ctx} lang={lang} /> : <div className="sys-card ga-mt2"><div className="sys-card-title">{t("mail.title")}</div><p className="set-hint mgr-dim">{t("mail.config")}</p></div>}
      {cfg && <WebhooksCard ctx={ctx} />}
    </>
  );
}

/* 自動動作: the old web page's event triggers (www.json EventTrigger) as the agent runs them (automation.py) -- each
   trigger its events ("when") and its actions ("then"), in the Go www's own shape so the Go www reads them too. */
function AutomationView({ ctx }) {
  const { t, call, priv } = ctx;
  const cfg = priv >= A.PRIV.config;
  const [data, setData] = useState(null);
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [warn, setWarn] = useState([]);
  const [open, setOpen] = useState(null);          // the one trigger being edited; the others read as a line each
  const [kinds, setKinds] = useState(false);       // 各種動作的說明 shown
  const load = useCallback(async (keep) => {
    try {
      const r = await call("/grisma/automation");
      setData(r);
      if (!keep) setList(r.triggers);
      setErr("");
    } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { if (cfg) load(false); }, [load, cfg]);
  useReload(() => load(true), 10000, cfg && !!data);
  // the ICMP page's 建立兩條切換規則 opens this page with the template asked for
  const loaded = !!(data && list);
  useEffect(() => {
    if (!loaded) return;
    let key = null;
    try { key = sessionStorage.getItem("grisma-au-new"); sessionStorage.removeItem("grisma-au-new"); } catch { /* none */ }
    const made = key ? A.auFromTemplate(key).slice(0, A.AU_MAX_TRIGGERS - list.length) : [];
    if (!made.length) return;
    setOpen(list.length);
    setList([...list, ...made]);
  }, [loaded]);
  if (!cfg) return <><p className="set-hint">{t("au.lead")}</p><p className="set-hint mgr-dim">{t("au.readOnly")}</p></>;
  if (!data || !list) return err ? <p className="set-hint err">{err}</p> : <p className="mgr-dim">{t("app.loading")}</p>;
  const cat = data.catalogue;
  const probs = A.auProblems(list, { ports: data.ports, saved: data.saved });
  const dirty = JSON.stringify(list) !== JSON.stringify(data.triggers);
  const setTr = (ti, p) => setList((l) => l.map((x, i) => (i === ti ? { ...x, ...p } : x)));
  const setAct = (ti, ai, p, replace) => setList((l) => l.map((x, i) => (i !== ti ? x
    : { ...x, Actions: x.Actions.map((a, j) => (j !== ai ? a : replace ? p : { ...a, ...p })) })));
  const apply = async () => {
    setBusy(true); setErr(""); setMsg(""); setWarn([]);
    try {
      const r = await call("/grisma/automation", { method: "POST", body: { triggers: A.auPayload(list) } });
      setData(r); setList(r.triggers); setMsg(t("au.saved")); setWarn(r.warnings || []); setOpen(null);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const kindOf = (key) => { const a = cat.actions.find((x) => x.key === key); return a ? t("au.k." + A.AU_KINDS[a.n]) : key; };
  const add = (key) => {
    const made = A.auFromTemplate(key).slice(0, A.AU_MAX_TRIGGERS - list.length);
    if (!made.length) return;
    setOpen(list.length);
    setList([...list, ...made]);
  };

  const runs = data.status?.runs || [];
  return (
    <>
      <p className="set-hint">{t("au.lead")}</p>
      {!data.serve_443 && <p className="set-hint warn">{t("au.goWww")}</p>}
      {err && <p className="set-hint err">{err}</p>}
      <div className="mgr-toolbar">
        <h2 className="mgr-h2">{t("au.triggers")}</h2>
        <button className="mgr-link ga-ml-auto" onClick={() => setKinds(!kinds)}>{kinds ? t("au.kh.hide") : "ⓘ " + t("au.kh.show")}</button>
        <select className="ga-select ga-au-new" value="" disabled={list.length >= A.AU_MAX_TRIGGERS} onChange={(e) => add(e.target.value)}>
          <option value="">{t("au.new")}</option>
          {A.AU_TEMPLATES.map(([k]) => <option key={k} value={k}>{t("au.tpl." + k)}</option>)}
        </select>
      </div>
      {kinds && (
        <div className="sys-card ga-au-kinds">
          <div className="sys-card-title">{t("au.kh.title")}</div>
          {A.AU_KIND_GROUPS.map(([g, ks]) => (
            <div key={g}>
              <div className="ga-label ga-mt">{t("au.kg." + g)}</div>
              <dl className="ga-au-kdl">{ks.map((n) => <Fragment key={n}><dt>{t("au.k." + A.AU_KINDS[n])}</dt><dd>{t("au.kh." + A.AU_KINDS[n])}</dd></Fragment>)}</dl>
            </div>
          ))}
          <p className="set-hint ga-au-knote">ⓘ {t("au.kh.portNote")}</p>
        </div>
      )}
      {list.length === 0 && <p className="mgr-empty">{t("au.none")}</p>}
      <div className="ga-au-list">
        {list.map((tr, ti) => (
          <AuTrigger key={ti} t={t} tr={tr} ti={ti} cat={cat} data={data} call={call} probs={probs.filter((p) => p.ti === ti)}
            open={open === ti} onOpen={() => setOpen(ti)} onClose={() => setOpen(null)}
            set={(p) => setTr(ti, p)} setAct={(ai, p, r) => setAct(ti, ai, p, r)}
            remove={() => { setList((l) => l.filter((_, i) => i !== ti)); setOpen((o) => (o === ti ? null : o !== null && o > ti ? o - 1 : o)); }} />
        ))}
      </div>
      {probs.length > 0 && <p className="set-hint warn">{t("au.bad")}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      {warn.map((w, i) => <p key={i} className="set-hint warn">{w}</p>)}
      <div className="mgr-buttons left">
        <button className="copy-btn" disabled={!dirty || busy} onClick={() => { setList(data.triggers); setMsg(""); setOpen(null); }}>{t("au.revert")}</button>
        <button className="sys-refresh" disabled={!dirty || busy || probs.length > 0} onClick={apply}>{busy ? t("common.working") : t("au.apply")}</button>
      </div>
      <div className="mgr-toolbar ga-mt2">
        <h2 className="mgr-h2">{t("au.runs")}</h2>
        {data.status?.queued > 0 && <span className="mgr-dim">{t("au.queue", { n: data.status.queued })}</span>}
      </div>
      {runs.length === 0 ? <p className="mgr-empty">{t("au.noRuns")}</p> : (
        <table className="acct-table mgr-table mgr-ev-table">
          <thead><tr><th>{t("au.r.time")}</th><th>{t("au.r.trigger")}</th><th>{t("au.r.event")}</th><th>{t("au.r.action")}</th><th>{t("au.r.result")}</th></tr></thead>
          <tbody>{runs.map((r, i) => (
            <tr key={i} className={r.ok ? "" : "ga-ev-err"}>
              <td className="mono mgr-nowrap">{A.fmtTime(r.ts)}</td>
              <td className="mgr-nowrap">#{r.trigger}{r.name ? " " + r.name : ""}</td>
              <td>{A.auEventLabel(t, r.event, cat)}</td>
              <td>{kindOf(r.kind)}</td>
              <td className={r.ok ? "" : "ga-bad-text"}>{r.ok ? r.what : r.error}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}

/* One trigger. Closed it reads as a line -- on/off, its name, 當 <events> → <actions> in words; opened (one at a time)
   it is edited: its name, its events picked by group, its actions (the user, 2026-12-14: 自動動作 設定有點太複雜). */
function AuTrigger({ t, tr, ti, cat, data, call, probs, open, onOpen, onClose, set, setAct, remove }) {
  const bad = (ai, f) => probs.some((p) => p.ai === ai && p.field === f);
  const acts = tr.Actions || [];
  // the ICMP check's targets (agent 0.23.0): a trigger on its events may be for one of them, else any
  const icmpTgs = data?.icmp_targets || [];
  const onIcmp = (tr.EventTypes || []).map(Number).some((n) => n === A.AU_ICMP_DOWN || n === A.AU_ICMP_UP);
  const forIps = (tr.IcmpTargets || []).filter(Boolean);
  const forText = onIcmp ? A.icmpTargetsText(t, forIps, icmpTgs) : "";
  if (!open) {
    // a system-log server says how many lines went, as its action does when opened
    const logTo = (tr.EventTypes || []).map(Number).includes(A.AU_LOG_EVENT)
      && acts.find((a) => Number(a.ActionType) === 1 && a.SendSyslogDestinationIpAddress);
    const st = logTo && data?.log?.sent?.[logTo.SendSyslogDestinationIpAddress + ":" + (Number(logTo.SendSyslogDestinationPort) || 514)];
    return (
      <div className={"ga-au-card ga-au-closed" + (tr.Activate ? "" : " ga-off")}>
        <input type="checkbox" className="ga-au-tog" checked={!!tr.Activate} title={t("au.on")} onChange={(e) => set({ Activate: e.target.checked })} />
        <button type="button" className="ga-au-sum" onClick={onOpen} title={t("au.edit")}>
          {tr.Name ? <b className="ga-au-sname">{tr.Name}</b> : null}
          <span className="ga-au-swhen">{t("au.when")} {A.auEventsSummary(t, tr.EventTypes, cat)}{forText ? t("icmp.forTarget", { who: forText })
            : onIcmp && icmpTgs.length > 1 ? t("icmp.forAny") : ""}</span>
          <span className="ga-au-sthen">→ {acts.length ? acts.map((a) => A.auActionSummary(t, a)).join(";") : t("au.noActions")}</span>
          {st && <span className="mgr-dim ga-au-scount">{t("au.logSent", { n: st.sent ?? 0, f: st.failed ?? 0 })}</span>}
        </button>
        {probs.length > 0 && <span className="ga-chip bad">{t("au.needsFix")}</span>}
        <span className="mgr-dim mono" title={t("au.r.trigger")}>#{ti + 1}</span>
        <button className="ga-x" onClick={remove} title={t("au.remove")} aria-label={t("au.remove")}>×</button>
      </div>
    );
  }
  return (
    <div className={"sys-card ga-au-card ga-au-open" + (tr.Activate ? "" : " ga-off")}>
      <div className="ga-au-head">
        <label className="ga-au-on"><input type="checkbox" checked={!!tr.Activate} onChange={(e) => set({ Activate: e.target.checked })} /> {t("au.on")}</label>
        <input className={"ga-au-name" + (bad(-1, "Name") ? " bad" : "")} value={tr.Name || ""} placeholder={t("au.namePh")} maxLength={80}
          onChange={(e) => set({ Name: e.target.value })} />
        <span className="mgr-dim mono">#{ti + 1}</span>
        <button className="copy-btn ga-ml-auto" onClick={remove}>{t("au.remove")}</button>
        <button className="sys-refresh" onClick={onClose}>{t("au.done")}</button>
      </div>
      <div className="ga-au-row">
        <span className="ga-au-label">{t("au.events")}</span>
        <AuEvents t={t} cat={cat} items={tr.EventTypes || []} actions={acts} setItems={(v) => set({ EventTypes: v })} />
      </div>
      {onIcmp && (icmpTgs.length > 1 || forIps.length > 0) && (
        <div className="ga-au-row ga-au-icmp">
          <span className="ga-au-label" title={t("au.icmpTip")}>{t("au.icmpTargets")}</span>
          <select className="ga-select" value={forIps[0] || ""} title={t("au.icmpTip")}
            onChange={(e) => set({ IcmpTargets: e.target.value ? [e.target.value] : [] })}>
            <option value="">{t("au.icmpAny")}</option>
            {icmpTgs.map((x) => <option key={x.target} value={x.target}>{A.icmpTargetLabel(x)}</option>)}
            {forIps.filter((ip) => !icmpTgs.some((x) => x.target === ip)).map((ip) => <option key={ip} value={ip}>{t("icmp.unknownTarget", { ip })}</option>)}
          </select>
        </div>
      )}
      <div className="ga-au-row">
        <span className="ga-au-label">{t("au.actions")}</span>
        <div className="ga-au-actions">
          {acts.map((a, ai) => (
            <AuAction key={ai} t={t} a={a} cat={cat} data={data} call={call} events={tr.EventTypes || []} bad={(f) => bad(ai, f)}
              set={(p, r) => setAct(ai, p, r)} remove={() => set({ Actions: acts.filter((_, j) => j !== ai) })} />
          ))}
          <div><button className="copy-btn" disabled={acts.length >= A.AU_MAX_ACTIONS}
            onClick={() => set({ Actions: [...acts, A.auBlankAction(A.auFirstKind(cat, tr.EventTypes))] })}>{t("au.addAction")}</button></div>
        </div>
      </div>
    </div>
  );
}

/* The events: in words, and picked by group -- a group's box takes all of it, the traffic thresholds as a grid of
   direction and kind by threshold; one nothing here produces only shows when it is chosen. */
function AuEvents({ t, cat, items, actions, setItems }) {
  const [show, setShow] = useState(items.length === 0);
  const chosen = new Set(items.map(Number));
  // an event none of the trigger's actions runs for is greyed -- still there to be unticked when it is chosen
  const allowed = A.auAllowedEvents(cat, actions);
  const can = (n) => !allowed || allowed.has(n);
  const order = cat.events.map((e) => e.n);
  const toggle = (ns, on) => {
    const next = new Set(chosen);
    for (const n of ns) { if (on) next.add(n); else next.delete(n); }
    setItems([...order.filter((n) => next.has(n)), ...[...next].filter((n) => !order.includes(n))]);
  };
  const box = (e) => (
    <label key={e.n} className={"ga-au-ev" + (chosen.has(e.n) ? " on" : "") + (e.source ? "" : " ga-au-nosrc") + (can(e.n) ? "" : " ga-au-evoff")}
      title={!can(e.n) ? t("au.evOff") : e.source ? "" : t("au.noSource")}>
      <input type="checkbox" checked={chosen.has(e.n)} disabled={!can(e.n) && !chosen.has(e.n)} onChange={(x) => toggle([e.n], x.target.checked)} /> {A.auEventLabel(t, e.n, cat)}</label>);
  const greyed = allowed && cat.events.some((e) => e.source && !allowed.has(e.n));
  return (
    <div className="ga-au-evs">
      <div className="ga-au-evsum">
        <span className={items.length ? "" : "mgr-dim"}>{A.auEventsSummary(t, items, cat, 8)}</span>
        <button className="mgr-link" onClick={() => setShow(!show)}>{show ? t("au.hideEvents") : t("au.pickEvents")}</button>
      </div>
      {show && greyed && <p className="set-hint ga-au-evhint">{t("au.evOffHint")}</p>}
      {show && (
        <div className="ga-au-evpanel">
          {A.AU_GROUPS.map((g) => {
            const all = cat.events.filter((e) => e.group === g && (e.source || chosen.has(e.n)));
            if (!all.length) return null;
            const usable = all.filter((e) => can(e.n));
            const n = all.filter((e) => chosen.has(e.n)).length;
            const off = !usable.length;
            return (
              <div key={g} className="ga-au-evgroup">
                <label className={"ga-au-evg" + (off ? " ga-au-evoff" : "")} title={off ? t("au.evOff") : ""}>
                  <input type="checkbox" checked={n > 0 && n === all.length} disabled={off && !n}
                    ref={(el) => { if (el) el.indeterminate = n > 0 && n < all.length; }}
                    onChange={(e) => toggle((e.target.checked ? usable : all).map((x) => x.n), e.target.checked)} /> {t("au.g." + g)}
                  <span className="mgr-dim"> {n}/{all.length}</span></label>
                {g !== "traffic" ? <span className="ga-au-evlist">{all.map(box)}</span> : (
                  <table className="ga-au-thr"><tbody>{(cat.traffic || []).map(({ key, base }) => (
                    <tr key={key}><th>{t("au.trk." + key)}</th>
                      {(cat.thresholds || []).map((th, i) => {
                        const ev = base + i;
                        return <td key={ev}><label className={"ga-au-ev" + (chosen.has(ev) ? " on" : "") + (can(ev) ? "" : " ga-au-evoff")}
                          title={can(ev) ? A.auEventLabel(t, ev, cat) : t("au.evOff")}>
                          <input type="checkbox" checked={chosen.has(ev)} disabled={!can(ev) && !chosen.has(ev)} onChange={(x) => toggle([ev], x.target.checked)} /> {A.auThreshold(th)}</label></td>;
                      })}</tr>))}</tbody></table>)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* One action: its kind and what that kind needs; a syslog line or another switch's sign-in can be tried. */
function AuAction({ t, a, cat, data, call, events, bad, set, remove }) {
  const k = Number(a.ActionType);
  const [test, setTest] = useState(null);
  const [adv, setAdv] = useState(false);
  const inp = (f, props = {}) => (
    <input className={"mono" + (props.type === "number" ? " ga-num" : "") + (bad(f) ? " bad" : "")} value={a[f] ?? ""}
      onChange={(e) => set({ [f]: props.type === "number" ? e.target.value : e.target.value.trim() })} {...props} />);
  const field = (label, el, tip) => <label className="ga-au-field" title={tip}><span>{label}</span>{el}</label>;
  const ports = (f, label, tip) => field(label, (
    <span className={bad(f) ? "ga-au-bad" : ""}>
      <ChipPicker t={t} items={a[f] || []} setItems={(v) => set({ [f]: v })} options={data.ports} placeholder={t("au.f.portPick")}
        emptyText={t("au.f.anyPort")} />
    </span>), tip);
  const files = data.saved.includes(a.SetLocalTaskFilename) || !a.SetLocalTaskFilename ? data.saved : [a.SetLocalTaskFilename, ...data.saved];
  const never = events.length > 0 && !A.auRunsFor(cat, k, events);
  const kinds = A.auAllowedKinds(cat, events);
  // the ports watched matter for a port's events alone (link, traffic): not shown for the others
  const portEvents = !events.length || events.some((n) => ["link", "traffic"].includes(cat.events.find((e) => e.n === Number(n))?.group));
  const onLog = k === 1 && events.map(Number).includes(A.AU_LOG_EVENT);
  const sent = onLog ? data.log?.sent?.[`${String(a.SendSyslogDestinationIpAddress || "").trim()}:${Number(a.SendSyslogDestinationPort) || 514}`] : null;
  const tryIt = async () => {
    setTest({ busy: true });
    try {
      const body = { action: A.auPayload([{ Actions: [a] }])[0].Actions[0], events: events.map(Number) };
      const r = await call("/grisma/automation/test", { method: "POST", body });
      setTest({ ok: k === 1 ? t("au.testSent", { to: r.sent }) : t("au.testSignedIn", { host: r.host + ":" + r.port }) });
    } catch (e) { setTest({ error: e.message }); }
  };
  return (
    <div className={"ga-au-action" + (a.Activate ? "" : " ga-off")}>
      <div className="ga-au-line">
        <input type="checkbox" checked={!!a.Activate} title={t("au.on")} onChange={(e) => set({ Activate: e.target.checked })} />
        <select className="ga-select" value={k} onChange={(e) => set(A.auChangeKind(a, e.target.value), true)}>
          {A.AU_KIND_GROUPS.map(([g, ks]) => <optgroup key={g} label={t("au.kg." + g)}>
            {ks.map((n) => { const off = kinds && !kinds.has(n) && n !== k;
              return <option key={n} value={n} disabled={off}>{t("au.k." + A.AU_KINDS[n])}{off ? " — " + t("au.kindOff") : ""}</option>; })}</optgroup>)}
        </select>
        {(k === 1 || k === 3) && <button className="copy-btn" disabled={test?.busy} onClick={tryIt}>{test?.busy ? t("au.testing") : t("au.test")}</button>}
        <button className="ga-x ga-ml-auto" onClick={remove} aria-label={t("common.delete")}>×</button>
      </div>
      <div className="ga-au-fields">
        {k === 1 && <>
          {field(t("au.f.server"), inp("SendSyslogDestinationIpAddress", { placeholder: "192.168.1.56" }))}
          {field(t("au.f.port"), inp("SendSyslogDestinationPort", { type: "number", min: 1, max: 65535 }))}
          {adv || Number(a.SendSyslogSourcePort) || bad("SendSyslogSourcePort")
            ? field(t("au.f.srcPort"), inp("SendSyslogSourcePort", { type: "number", min: 0, max: 65535 }), t("au.f.srcPortTip"))
            : <button className="mgr-link" onClick={() => setAdv(true)}>{t("au.f.srcPortMore")}</button>}
        </>}
        {k === 2 && field(t("au.f.file"), (
          <select className={"ga-select" + (bad("SetLocalTaskFilename") ? " bad" : "")} value={a.SetLocalTaskFilename || ""}
            onChange={(e) => set({ SetLocalTaskFilename: e.target.value })}>
            <option value="">{t("au.f.filePick")}</option>
            {files.map((f) => <option key={f} value={f}>{f.replace(/\.zip$/, "")}</option>)}
          </select>))}
        {k === 3 && <>
          {field(t("au.f.host"), inp("SetRemoteTaskHostname", { placeholder: "192.168.1.141" }))}
          {field(t("au.f.port"), inp("SetRemoteTaskPort", { type: "number", min: 1, max: 65535 }))}
          {field(t("au.f.user"), inp("SetRemoteTaskUsername"))}
          {field(t("au.f.password"), <input type="password" autoComplete="new-password" className={bad("Password") ? "bad" : ""}
            value={a.Password || ""} placeholder={a.SetRemoteTaskPasswordHash ? t("au.f.passwordKept") : ""}
            onChange={(e) => set({ Password: e.target.value })} />)}
          {field(t("au.f.remoteFile"), inp("SetRemoteTaskFilename", { placeholder: "Normal.zip" }))}
        </>}
        {k === 10 && field(t("au.f.follow"), (
          <select className={"ga-select" + (bad("LinkStateSyncUpPort") ? " bad" : "")} value={a.LinkStateSyncUpPort || ""}
            onChange={(e) => set({ LinkStateSyncUpPort: e.target.value })}>
            <option value="">{t("au.f.portPick")}</option>
            {data.ports.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>))}
        {A.AU_TARGET.has(k) && ports("LinkStateTargetPort", t("au.f.targets"))}
        {A.AU_WATCH.has(k) && (portEvents || (a.LinkStateWatchPort ?? []).length > 0) && ports("LinkStateWatchPort", t("au.f.watch"), t("au.f.watchTip"))}
      </div>
      <p className="set-hint ga-au-khelp">{t("au.kh." + A.AU_KINDS[k])}</p>
      {A.AU_TARGET.has(k) && <p className="set-hint ga-au-knote">ⓘ {t("au.kh.portNote")}</p>}
      {onLog && <p className="set-hint">{t("au.logHint")}{sent ? " " + t("au.logSent", { n: sent.sent, f: sent.failed }) : ""}
        {sent?.failed > 0 && sent.error ? <span className="ga-bad-text"> {sent.error}</span> : null}</p>}
      {never && a.Activate && <p className="set-hint warn">{t("au.neverRuns")}</p>}
      {test?.ok && <p className="set-hint ok">{test.ok}</p>}
      {test?.error && <p className="set-hint err">{test.error}</p>}
    </div>
  );
}

function AlertMailCard({ ctx, lang }) {
  const { t, call } = ctx;
  const [base, setBase] = useState(null);
  const [m, setM] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [test, setTest] = useState(null);
  useEffect(() => {
    call("/grism/task/get_alert_email").then((p) => { const x = A.parseAlertEmail(p, lang); setBase(x); setM(x); }).catch((e) => setErr(e.message));
  }, [call, lang]);
  if (!m) return <div className="sys-card ga-mt2"><div className="sys-card-title">{t("mail.title")}</div>{err ? <p className="set-hint err">{err}</p> : <p className="mgr-dim">{t("app.loading")}</p>}</div>;
  const probs = A.alertEmailProblems(m), tprobs = A.alertEmailProblems(m, true);
  const dirty = JSON.stringify(m) !== JSON.stringify(base);
  const set = (p) => { setM((x) => ({ ...x, ...p })); setTest(null); setMsg(""); };
  const cls = (f) => (probs.includes(f) ? "bad" : "");
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const p = await call("/grism/task/set_alert_email", { method: "POST", body: A.alertEmailPayload(m) });
      const x = A.parseAlertEmail(p, lang); setBase(x); setM(x); setMsg(t("as.saved"));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const sendTest = async () => {
    setTest({ busy: true });
    try { setTest(await call("/grism/task/test_alert_email", { method: "POST", body: A.alertEmailPayload(m) })); }
    catch (e) { setTest({ ok: false, error: e.message }); }
  };
  return (
    <div className="sys-card ga-mt2" id="sec-alert-mail">
      <div className="sys-card-title">{t("mail.title")}</div>
      <p className="set-hint">{t("mail.lead")}</p>
      <label className="ga-switch"><input type="checkbox" checked={m.enable} onChange={(e) => set({ enable: e.target.checked })} /> {t("mail.enable")}</label>
      <div className="ga-mail-grid ga-mt">
        <label className="ml wide"><span>{t("mail.server")}</span><input className={cls("server")} value={m.server} placeholder="smtp.example.com" onChange={(e) => set({ server: e.target.value })} /></label>
        <label className="ml"><span>{t("mail.security")}</span>
          <select className="ga-select" value={m.security} onChange={(e) => { setM((x) => A.alertEmailSecurity(x, e.target.value)); setTest(null); }}>
            {A.MAIL_SECURITY.map((k) => <option key={k} value={k}>{t("mail.sec." + k)}</option>)}</select></label>
        <label className="ml"><span>{t("mail.port")}</span><input className={"ga-num " + cls("port")} type="number" min={1} max={65535} value={m.port} onChange={(e) => set({ port: e.target.value })} /></label>
        <label className="ml"><span>{t("mail.user")}</span><input className={cls("username")} value={m.username} autoComplete="off" placeholder={t("mail.passNone")} onChange={(e) => set({ username: e.target.value })} /></label>
        <label className="ml"><span>{t("mail.pass")}</span><input className={cls("password")} type="password" value={m.password} autoComplete="new-password" placeholder={t("mail.passNone")}
          onFocus={(e) => e.target.select()} onChange={(e) => set({ password: e.target.value })} /></label>
        <label className="ml"><span>{t("mail.from")}</span><input className={cls("from")} value={m.from} placeholder="grism-a@example.com" onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="ml wide"><span>{t("mail.to")} <span className="mgr-dim">{A.mailRecipients(m.to).length}/{A.MAX_MAIL_RECIPIENTS}</span></span>
          <textarea className={"mono ga-hosts " + cls("to")} rows={3} value={m.to} placeholder={t("mail.toHint")} onChange={(e) => set({ to: e.target.value })} /></label>
      </div>
      <div className="ga-mail-opts">
        <label className="ga-switch"><input type="checkbox" checked={m.cleared} onChange={(e) => set({ cleared: e.target.checked })} /> {t("mail.cleared")}</label>
        <label className="ga-switch"><input type="checkbox" checked={m.verify} disabled={m.security === "none"} onChange={(e) => set({ verify: e.target.checked })} /> {t("mail.verify")}</label>
        <label className="ga-switch">{t("mail.lang")} <select className="ga-select" value={m.lang} onChange={(e) => set({ lang: e.target.value })}>
          <option value="zh">{t("mail.langZh")}</option><option value="en">{t("mail.langEn")}</option></select></label>
      </div>
      {m.security === "none" && m.username && <p className="set-hint warn">{t("mail.plainAuth")}</p>}
      {m.security !== "none" && !m.verify && <p className="set-hint">{t("mail.noVerify")}</p>}
      {probs.length > 0 && <p className="set-hint warn">{t("mail.bad")}</p>}
      <div className="mgr-buttons left">
        <button className="copy-btn" disabled={test?.busy || tprobs.length > 0} onClick={sendTest}>{test?.busy ? t("mail.testing") : t("mail.test")}</button>
        <span className="mgr-dim ga-mail-note">{t("mail.testNote")}</span>
      </div>
      {test && !test.busy && (test.ok
        ? <p className="set-hint ok">{t("mail.sent")}{test.refused?.length > 0 && <span className="warn"> {t("mail.refused")}: {test.refused.join("; ")}</span>}</p>
        : <p className="set-hint err">{t("mail.failed")}{test.error}</p>)}
      {err && <p className="set-hint err">{err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <div className="mgr-buttons left">
        <button className="copy-btn" disabled={!dirty || busy} onClick={() => { setM(base); setTest(null); }}>{t("as.revert")}</button>
        <button className="sys-refresh" disabled={!dirty || probs.length > 0 || busy} onClick={save}>{busy ? t("common.working") : t("as.apply")}</button>
      </div>
    </div>
  );
}

function WebhooksCard({ ctx }) {
  const { t, call } = ctx;
  const [base, setBase] = useState(null);
  const [hooks, setHooks] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [test, setTest] = useState(null);
  useEffect(() => {
    call("/grism/task/get_webhooks").then((r) => { setBase(r.webhooks || []); setHooks(r.webhooks || []); }).catch((e) => setErr(e.message));
  }, [call]);
  if (!hooks) return <div className="sys-card ga-mt2"><div className="sys-card-title">{t("wh.title")}</div>{err ? <p className="set-hint err">{err}</p> : <p className="mgr-dim">{t("app.loading")}</p>}</div>;
  const probs = A.webhookProblems(hooks);
  const dirty = JSON.stringify(hooks) !== JSON.stringify(base);
  const patch = (i, p) => { setHooks((hs) => hs.map((x, j) => (j === i ? { ...x, ...p } : x))); setMsg(""); };
  const bad = (i, f) => (probs.some((p) => p.row === i && p.field === f) ? " bad" : "");
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try { const r = await call("/grism/task/set_webhooks", { method: "POST", body: { webhooks: hooks } }); setBase(r.webhooks); setHooks(r.webhooks); setMsg(t("as.saved")); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const sendTest = async (name) => {
    setTest({ busy: true, name });
    try { setTest({ ...(await call("/grism/task/test_webhook", { method: "POST", body: { name } })), name }); }
    catch (e) { setTest({ ok: false, error: e.message, name }); }
  };
  return (
    <div className="sys-card ga-mt2" id="sec-webhooks">
      <div className="sys-card-title">{t("wh.title")}</div>
      <p className="set-hint">{t("wh.lead")}</p>
      {hooks.length === 0 ? <p className="mgr-dim">{t("wh.none")}</p> : (
        <table className="acct-table ga-al-table">
          <thead><tr><th>{t("as.enabled")}</th><th>{t("wh.name")}</th><th>{t("wh.url")}</th><th>{t("wh.secret")}</th><th>{t("wh.kinds")}</th><th /></tr></thead>
          <tbody>{hooks.map((h, i) => (
            <tr key={i} className={h.enable === false ? "ga-off" : ""}>
              <td><input type="checkbox" checked={h.enable !== false} onChange={(e) => patch(i, { enable: e.target.checked })} /></td>
              <td><input className={"mono" + bad(i, "name")} value={h.name} placeholder="noc" onChange={(e) => patch(i, { name: e.target.value.trim() })} /></td>
              <td><input className={"mono ga-wh-url" + bad(i, "url")} value={h.url} placeholder="https://host/path" onChange={(e) => patch(i, { url: e.target.value.trim() })} /></td>
              <td><input className={"mono" + bad(i, "secret")} type="password" autoComplete="new-password" value={h.secret ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => patch(i, { secret: e.target.value })} /></td>
              <td className="ga-wh-kinds">{A.WH_KINDS.map((k) => (
                <label key={k}><input type="checkbox" checked={(h.events ?? []).includes(k)}
                  onChange={(e) => patch(i, { events: e.target.checked ? [...(h.events ?? []), k] : (h.events ?? []).filter((x) => x !== k) })} /> {t("ev.kind." + k)}</label>))}</td>
              <td className="mgr-nowrap">
                <button className="copy-btn" disabled={dirty || test?.busy} title={dirty ? t("wh.testApplied") : ""} onClick={() => sendTest(h.name)}>
                  {test?.busy && test.name === h.name ? t("wh.testing") : t("wh.test")}</button>{" "}
                <button className="copy-btn" onClick={() => setHooks((hs) => hs.filter((_, j) => j !== i))}>{t("as.remove")}</button>
                {test && !test.busy && test.name === h.name && <div className={"ga-wh-res " + (test.ok ? "ok" : "bad")}>{test.ok ? t("wh.sent") : t("wh.failed") + (test.error ? ": " + test.error : "")}</div>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <div className="mgr-buttons left">
        <button className="copy-btn" disabled={hooks.length >= A.MAX_WEBHOOKS}
          onClick={() => setHooks((hs) => [...hs, { name: "", url: "", secret: "", events: [], enable: true }])}>{t("wh.add")}</button>
      </div>
      {probs.length > 0 && <p className="set-hint warn">{t("wh.bad")}</p>}
      {err && <p className="set-hint err">{err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <div className="mgr-buttons left">
        <button className="copy-btn" disabled={!dirty || busy} onClick={() => setHooks(base)}>{t("as.revert")}</button>
        <button className="sys-refresh" disabled={!dirty || probs.length > 0 || busy} onClick={save}>{busy ? t("common.working") : t("as.apply")}</button>
      </div>
    </div>
  );
}

/* ================================================================== the terminal */
function TerminalView({ ctx, hidden, onChanged }) {
  const { t, call } = ctx;
  const [sid, setSid] = useState(null);
  const [lines, setLines] = useState([]);        // [{ k: "in" | "out" | "err" | "info", s }]
  const [prompt, setPrompt] = useState("");
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const hist = useRef({ list: [], at: -1 });
  const box = useRef(null);
  const inp = useRef(null);
  const out = (k, s) => setLines((ls) => ls.concat([{ k, s }]).slice(-2000));
  const open = useCallback(async () => {
    try {
      const r = await call("/grisma/cli/open", { method: "POST", body: {} });
      setSid(r.id); setPrompt(r.prompt); out("info", r.banner);
    } catch (e) { out("err", e.message); }
  }, [call]);
  useEffect(() => { open(); }, [open]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines]);
  useEffect(() => { if (!hidden) inp.current?.focus(); }, [hidden]);
  const run = async (line) => {
    out("in", prompt + line);
    if (line.trim()) { hist.current.list.push(line); hist.current.at = -1; }
    if (!sid) { out("err", t("term.closed")); return; }
    if (line.trim() === "clear") { setLines([]); return; }
    setBusy(true);
    try {
      const r = await call("/grisma/cli/run", { method: "POST", body: { id: sid, line } });
      if (r.output) out("out", r.output.replace(/\n$/, ""));
      if (r.ended) { setSid(null); setPrompt(""); out("info", t("term.ended")); }
      else setPrompt(r.prompt);
      if (/^\s*(commit|confirm|rollback)\b/.test(line)) onChanged?.();
    } catch (e) {
      if (e.status === 410) { setSid(null); setPrompt(""); out("err", t("term.closed")); }
      else out("err", e.message);
    } finally { setBusy(false); requestAnimationFrame(() => inp.current?.focus()); }
  };
  const complete = async () => {
    if (!sid) return;
    try {
      const r = await call("/grisma/cli/complete", { method: "POST", body: { id: sid, line: v } });
      const c = r.candidates || [];
      if (c.length === 1) {
        const parts = v.split(" ");
        parts[parts.length - 1] = c[0];
        setV(parts.join(" ") + " ");
      } else if (c.length > 1) {
        out("in", prompt + v);
        out("out", c.join("  "));
        let pre = c[0];
        for (const x of c) while (!x.startsWith(pre)) pre = pre.slice(0, -1);
        const parts = v.split(" ");
        if (pre.length > parts[parts.length - 1].length) { parts[parts.length - 1] = pre; setV(parts.join(" ")); }
      }
    } catch { /* nothing to offer */ }
  };
  const key = (e) => {
    const H = hist.current;
    if (e.key === "Enter") { e.preventDefault(); const l = v; setV(""); run(l); }
    else if (e.key === "Tab") { e.preventDefault(); complete(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (!H.list.length) return; H.at = H.at < 0 ? H.list.length - 1 : Math.max(0, H.at - 1); setV(H.list[H.at]); }
    else if (e.key === "ArrowDown") { e.preventDefault(); if (H.at < 0) return; H.at++; if (H.at >= H.list.length) { H.at = -1; setV(""); } else setV(H.list[H.at]); }
    else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); setLines([]); }
    else if (e.key === "c" && e.ctrlKey && !window.getSelection()?.toString()) { e.preventDefault(); out("in", prompt + v + "^C"); setV(""); }
  };
  return (
    <div className="ga-page ga-term-page" hidden={hidden}>
      <div className="mgr-toolbar"><h2 className="mgr-h2">{t("tab.terminal")}</h2><span className="mgr-spacer" />
        <span className="mgr-dim">{t("term.hint")}</span>
        {!sid && <button className="copy-btn" onClick={() => { setLines([]); open(); }}>{t("term.reopen")}</button>}</div>
      <div className="ga-term mono" ref={box} onMouseUp={() => { if (!window.getSelection()?.toString()) inp.current?.focus(); }}>
        {lines.map((l, i) => <div key={i} className={"ga-term-" + l.k}>{l.s}</div>)}
        {sid && (
          <div className="ga-term-line">
            <span className="ga-term-prompt">{prompt}</span>
            <input ref={inp} className="ga-term-input mono" value={v} disabled={busy} spellCheck={false} autoComplete="off"
              onChange={(e) => setV(e.target.value)} onKeyDown={key} aria-label={t("tab.terminal")} />
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================== system */
/* 本機狀態: the switch, its versions and services (the System tab's first page until Studio 2.427.0) */
function StatusView({ ctx }) {
  const { t, call, caps } = ctx;
  const [sys, setSys] = useState(null);
  const [vers, setVers] = useState(null);
  const [svcs, setSvcs] = useState(null);           // null: not read yet; false: an agent before 0.19.0 (no such call)
  // each card as its own answer comes in, as the overview does (none waits for the slowest)
  const load = useCallback(() => Promise.allSettled([
    call("/grism/task/get_system_status").then(setSys),
    call("/grism/task/get_service_versions").then(setVers),
    call("/grisma/services").then(setSvcs, () => setSvcs(false)),
  ]), [call]);
  useEffect(() => { load(); }, [load]);
  useReload(load, 10000);
  const dev = caps?.device || {};
  const mem = A.memPct(sys?.mem_usage);
  const cpu = A.cpuParts(sys?.cpu_usage);
  return (
    <div className="ga-page">
      <div className="sys-grid">
        <div className="sys-card">
          <div className="sys-card-title">{t("ov.device")}</div>
          <dl className="mgr-kv">
            <dt>{t("sys.model")}</dt><dd>{dev.model}</dd>
            <dt>{t("sys.hardware")}</dt><dd className="mono">{dev.hardware}</dd>
            <dt>{t("sys.platform")}</dt><dd className="mono mgr-trunc">{dev.platform}</dd>
            <dt>{t("sys.serial")}</dt><dd className="mono">{dev.serial}</dd>
            <dt>MAC</dt><dd className="mono">{dev.mac}</dd>
            <dt>{t("sys.ports")}</dt><dd>{caps?.front_ports}</dd>
            {(caps?.management || []).map((m) => <Fragment key={m.name}><dt>{m.name}</dt><dd className="mono">{m.ip} / {m.netmask} <span className="mgr-dim">{m.role}</span></dd></Fragment>)}
          </dl>
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("sys.versions")}</div>
          <dl className="mgr-kv">{vers && A.versionRows(vers, STUDIO_VERSION).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="mono">{String(v)}</dd></Fragment>)}</dl>
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("sys.status")}<span className="sys-card-metric">{sys?.uptime}</span></div>
          {sys ? (
            <>
              <dl className="mgr-kv">
                <dt>{t("sys.load")}</dt><dd className="mono">{(sys.loadavg || "").split(" ").slice(0, 3).join(" ")}</dd>
                <dt>{t("ov.cpu")}</dt><dd className="mono">{cpu.total == null ? "–" : cpu.total + "%"} · {t("sys.cores", { n: cpu.cores.length })}</dd>
                <dt>{t("ov.mem")}</dt><dd className="mono">{mem}% · {A.fmtBytes((sys.mem_usage?.[0] || 0) * 1024)}</dd>
              </dl>
              <div className="ga-cores">{cpu.cores.map((c, i) => (
                <div key={i} className="ga-core-col" title={`CPU ${i}: ${c}%`}>
                  <div className="ga-core"><div style={{ height: Math.min(100, c) + "%" }} /></div>
                  {cpu.cores.length <= 8 && <div className="ga-core-name mono">{cpu.cores.length <= 4 ? `CPU ${i} · ${Math.round(c)}%` : i}</div>}
                </div>
              ))}</div>
            </>
          ) : <p className="mgr-dim">{t("app.loading")}</p>}
        </div>
        {svcs !== false && <ServicesCard t={t} data={svcs} />}
        <FlowTablesCard t={t} sys={sys} />
        <div className="sys-card">
          <div className="sys-card-title">{t("sys.disks")}</div>
          {sys ? (
            <div className="ga-disks">
              {(sys.disk_usage || []).map((d) => {
                const [dev, mnt, size, used, avail] = d;
                const pct = size ? Math.round((used / size) * 100) : 0;
                const tone = pct >= 90 ? "bad" : pct >= 80 ? "warn" : "ok";
                return (
                  <div key={mnt} className="ga-disk">
                    <div className="ga-disk-head"><b className="mono">{mnt}</b> <span className="mgr-dim mono">{dev}</span>
                      <span className={"ga-disk-pct " + tone}>{pct}%</span></div>
                    <div className={"ga-bar " + tone}><i style={{ width: Math.min(100, pct) + "%" }} /></div>
                    <div className="mgr-dim ga-note">{t("sys.diskUse", { used: A.fmtBytes(used * 1024), size: A.fmtBytes(size * 1024), free: A.fmtBytes(avail * 1024) })}</div>
                  </div>
                );
              })}
            </div>
          ) : <p className="mgr-dim">{t("app.loading")}</p>}
        </div>
        <div className="sys-card">
          <div className="sys-card-title">{t("sys.env")}</div>
          {sys ? (
            <dl className="mgr-kv">
              {Object.entries(sys.Temperature || {}).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="mono">{v}</dd></Fragment>)}
              {(sys.Fan || []).map((f) => <Fragment key={"f" + f.Index}><dt>{f.Name}</dt><dd className={"mono" + (f.Fault ? " mgr-bad" : "")}>{f.Fault ? t("sys.fault") : f.Speed == null ? "–" : f.Speed + " rpm"}</dd></Fragment>)}
              {(sys.Rpsu || []).map((p) => <Fragment key={"p" + p.Index}><dt>PSU{p.Index}</dt>
                <dd className={!p.Present ? "mgr-dim" : p.Powered ? "mgr-ok" : "mgr-bad"}>{!p.Present ? t("sys.absent") : p.Powered ? t("sys.powered") : t("sys.notPowered")} <span className="mgr-dim">{p.Model}</span></dd></Fragment>)}
            </dl>
          ) : <p className="mgr-dim">{t("app.loading")}</p>}
        </div>
      </div>
    </div>
  );
}

/* How full the switch chip's rule tables are (the user, 2026-12-16: 做流表使用量): the Go console's Flow Table Used. */
function FlowTablesCard({ t, sys }) {
  const list = A.flowTables(sys);
  if (sys && !list) return null;                    // an agent before 0.28.0
  return (
    <div className="sys-card" id="sec-flowtables">
      <div className="sys-card-title">{t("ft.title")}</div>
      {!sys ? <p className="mgr-dim">{t("app.loading")}</p> : list.length === 0 ? <p className="mgr-dim">{t("ft.none")}</p> : (
        <div className="ga-disks">
          {list.map((x) => (
            <div key={x.name} className="ga-disk">
              <div className="ga-disk-head"><b className="mono">{x.name}</b> <span className="mgr-dim">{t("ft.k." + x.name) === "ft.k." + x.name ? "" : t("ft.k." + x.name)}</span>
                <span className={"ga-disk-pct " + x.tone}>{x.pct}%</span></div>
              <div className={"ga-bar " + x.tone}><i style={{ width: Math.min(100, x.pct) + "%" }} /></div>
              <div className="mgr-dim ga-note">{t("ft.use", { used: x.used.toLocaleString(), max: x.max.toLocaleString(), free: (x.max - x.used).toLocaleString() })}</div>
            </div>
          ))}
        </div>
      )}
      <p className="set-hint">{t("ft.hint")}</p>
    </div>
  );
}

/* 系統 › 狀態's services (the user, 2026-12-14: 狀態沒有目前服務的狀態): each one's state, version, ports and how
   long it has run, from GET /grisma/services. */
function ServicesCard({ t, data }) {
  // the Go www is retired (agent 0.17.0): not listed (the user, 2026-12-14: 舊版網頁(Go) 不用顯示)
  const list = (data?.services || []).filter((s) => s.key !== "www");
  return (
    <div className="sys-card wide ga-svc-card">
      <div className="sys-card-title">{t("svc.title")}</div>
      {!data ? <p className="mgr-dim">{t("app.loading")}</p> : (
        <table className="mgr-ev-table ga-svc">
          <thead><tr><th>{t("svc.name")}</th><th>{t("svc.state")}</th><th>{t("svc.version")}</th><th>{t("svc.ports")}</th><th>{t("svc.since")}</th></tr></thead>
          <tbody>{list.map((s) => {
            const st = A.svcState(s), note = A.svcNote(t, s);
            return (
              <tr key={s.key} className={"ga-svc-" + st} data-svc={s.key}>
                <td><b>{t("svc.n." + s.key) === "svc.n." + s.key ? s.key : t("svc.n." + s.key)}</b>
                  {note && <div className="mgr-dim ga-note">{note}</div>}</td>
                <td><span className={"ga-svc-dot " + st} /> {t("svc." + st)}</td>
                <td className="mono">{s.version || "—"}</td>
                <td className="mono">{(s.ports || []).length ? s.ports.map((p) => (
                  <span key={p} className="ga-svc-port">{p}{A.svcPortLocal(s, p) && <span className="ga-svc-local" title={t("svc.localTip")}>{t("svc.localTag")}</span>}</span>
                )) : "—"}</td>
                <td className="mono" title={s.started ? A.fmtTime(s.started) : ""}>{s.running && s.started && data.now ? A.fmtSpan(t, data.now - s.started) : "—"}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </div>
  );
}

/* The pages of 封包處理 and of 流量統計, in the bar's second row as 系統's are (the user: 封包處理跟流量統計裡面功能的切換也改成跟系統一樣 在左上方選單切換). The view
   that knows their counts draws them; the row is the frame's. */
function SubTabs({ ctx, name, pages, on, onPick }) {
  if (!ctx.subSlot) return null;
  return createPortal(
    <nav className={"tabs ws-tabs ga-systabs ga-subtabs ga-sub-" + name} aria-label={ctx.t("tab." + name)}>
      {pages.map(([id, label]) => (
        <button key={id} type="button" data-page={id} className={"tab" + (on === id ? " on" : "")} aria-current={on === id ? "page" : undefined}
          onClick={() => onPick(id)}>{label}</button>))}
    </nav>, ctx.subSlot);
}

function SysNav({ ctx }) {
  const { t, tab, setTab, priv } = ctx;
  const pages = SYS_PAGES.filter(([, p]) => priv >= p);
  if (pages.length < 2) return null;
  return (
    <nav className="mgr-subnav ga-subnav">
      {pages.map(([id]) => <button key={id} type="button" className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t((SET_PAGES.includes(id) ? "setp." : "sysp.") + id)}</button>)}
    </nav>
  );
}

/* ------------------------------------------------------------------ the switch's settings */
function useSetting(ctx, name) {
  const { call } = ctx;
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try { setData(await call("/grisma/settings/" + name)); setErr(""); } catch (e) { setErr(e.message); }
  }, [call, name]);
  useEffect(() => { load(); }, [load]);
  const save = async (body, path = "") => call("/grisma/settings/" + name + path, { method: "POST", body });
  return { data, setData, err, setErr, load, save };
}

function Saver({ t, busy, msg, err, disabled, onSave, label }) {
  return (
    <>
      {err && <p className="set-hint err">{err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <div className="mgr-buttons left"><button className="sys-refresh" disabled={busy || disabled} onClick={onSave}>{busy ? t("common.working") : label || t("si.save")}</button></div>
    </>
  );
}

/* The switch's name servers (the user: GRISM-A能否新增Name server設定?): /etc/resolv.conf's nameserver lines (three at
   most) and its search domains, each server tried with a lookup of a name before or after it is saved. */
function NameServersCard({ ctx, cfg }) {
  const { t } = ctx;
  const dns = useSetting(ctx, "dns");
  const [f, setF] = useState(null);                 // { servers: [3], search }
  const [name, setName] = useState("pool.ntp.org");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [tests, setTests] = useState({});           // server: { ok, text }
  useEffect(() => {
    if (dns.data && !f) setF({ servers: [0, 1, 2].map((i) => dns.data.servers[i] || ""), search: dns.data.search || "" });
  }, [dns.data, f]);
  if (!f) return <div className="sys-card ga-mt2"><div className="sys-card-title">{t("dns.title")}</div><p className="mgr-dim">{dns.err || t("app.loading")}</p></div>;
  const list = f.servers.map((x) => x.trim()).filter(Boolean);
  const changed = dns.data && (list.join(",") !== dns.data.servers.join(",") || f.search.trim() !== (dns.data.search || ""));
  const save = async () => {
    setBusy("save"); dns.setErr(""); setMsg("");
    try {
      const r = await dns.save({ servers: list, search: f.search.trim() });
      setMsg(r.nothing ? t("net.nothing") : t("dns.saved", { s: r.servers.join(", ") || t("dns.none") }));
      // the fields from what was saved (the switch's answer), not from the data read before it
      dns.setData({ servers: r.servers, search: r.search });
      setF({ servers: [0, 1, 2].map((i) => r.servers[i] || ""), search: r.search || "" });
    } catch (e) { dns.setErr(e.message); } finally { setBusy(""); }
  };
  const test = async () => {
    setBusy("test"); setTests({});
    for (const sv of list) {
      try {
        const r = await dns.save({ server: sv, name: name.trim() || "pool.ntp.org" }, "/test");
        setTests((x) => ({ ...x, [sv]: r.rcode === "NOERROR" && r.answers.length
          ? { ok: true, text: t("dns.answer", { a: r.answers.slice(0, 3).join(", "), ms: Math.round(r.rtt * 1000) }) }
          : { ok: false, text: t("dns.noAnswer", { rc: r.rcode, ms: Math.round(r.rtt * 1000) }) } }));
      } catch (e) {
        const m = /did not answer a DNS query within ([\d.]+) s/.exec(e.message);
        setTests((x) => ({ ...x, [sv]: { ok: false, text: m ? t("dns.noReply", { s: m[1] }) : /not an IPv4 or IPv6/.test(e.message) ? t("dns.badAddr") : e.message } }));
      }
    }
    setBusy("");
  };
  return (
    <div className="sys-card ga-mt2">
      <div className="sys-card-title">{t("dns.title")}</div>
      <p className="set-hint">{t("dns.lead")}</p>
      <fieldset disabled={!cfg} className="ga-fieldset">
        <div className="mgr-form ga-dns">
          {f.servers.map((v, i) => (
            <label key={i} className="ml"><span>{t("dns.server", { n: i + 1 })}</span>
              <span className="ga-inline">
                <input className="mono" value={v} placeholder={i === 0 ? "8.8.8.8" : ""}
                  onChange={(e) => setF({ ...f, servers: f.servers.map((x, k) => (k === i ? e.target.value : x)) })} />
                {tests[v.trim()] && <span className={"ga-state " + (tests[v.trim()].ok ? "current" : "bad")}>{tests[v.trim()].text}</span>}
              </span></label>
          ))}
          <label className="ml"><span>{t("dns.search")}</span>
            <input className="mono" value={f.search} placeholder="example.com" onChange={(e) => setF({ ...f, search: e.target.value })} /></label>
        </div>
      </fieldset>
      <div className="ga-si-test">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="pool.ntp.org" disabled={!cfg} title={t("dns.nameTip")} />
        <button className="copy-btn" disabled={!cfg || !!busy || !list.length} onClick={test}>{busy === "test" ? t("common.working") : t("dns.test")}</button>
        {cfg && <button className="sys-refresh" disabled={!!busy || !changed} onClick={save}>{busy === "save" ? t("common.working") : t("si.save")}</button>}
      </div>
      {dns.err && <p className="set-hint err">{dns.err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
    </div>
  );
}

function NetworkView({ ctx }) {
  const { t, priv } = ctx;
  const net = useSetting(ctx, "network");
  const ntp = useSetting(ctx, "ntp");
  const [f, setF] = useState(null);
  const [hold, setHold] = useState(120);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [server, setServer] = useState(null);
  const [probe, setProbe] = useState(null);
  const left = useCountdown(net.data?.pending?.deadline);
  useEffect(() => { if (net.data && !f) setF({ ip: net.data.ip, netmask: net.data.netmask, gateway: net.data.gateway }); }, [net.data, f]);
  useEffect(() => { if (ntp.data && server === null) setServer(ntp.data.server); }, [ntp.data, server]);
  useInterval(net.load, 3000, !!net.data?.pending);
  const admin = priv >= A.PRIV.admin, cfg = priv >= A.PRIV.config;
  const changed = f && net.data && (f.ip !== net.data.ip || f.netmask !== net.data.netmask || f.gateway !== net.data.gateway);
  const apply = async () => {
    setBusy("net"); net.setErr(""); setMsg("");
    try {
      const r = await net.save({ ...f, confirm: Number(hold) || 0 });
      setAsk(false);
      setMsg(r.nothing ? t("net.nothing") : r.confirm_by ? t("net.moved", { ip: r.new.ip, s: hold, old: r.old.ip }) : t("net.movedNoHold", { ip: r.new.ip }));
      if (!r.nothing) setTimeout(() => net.load(), 4000);
    } catch (e) { net.setErr(e.message); setAsk(false); } finally { setBusy(""); }
  };
  const act = async (what) => {
    setBusy(what); net.setErr("");
    try { await net.save({}, "/" + what); setMsg(what === "confirm" ? t("net.confirmed") : t("net.reverted")); net.load(); }
    catch (e) { net.setErr(e.message); } finally { setBusy(""); }
  };
  const saveNtp = async (test) => {
    setBusy(test ? "ntptest" : "ntp"); ntp.setErr(""); setProbe(null);
    try {
      const r = await ntp.save({ server: server.trim() }, test ? "/test" : "");
      setProbe(test ? r : r.probe);
      if (!test) ntp.load();
    } catch (e) { ntp.setErr(e.message); } finally { setBusy(""); }
  };
  const p = net.data?.pending;
  const here = p && location.hostname === p.ip;
  return (
    <>
      {p && (
        <div className="ga-pending">
          <b>{t("net.pending", { ip: p.ip, old: p.old, s: left })}</b>
          {admin && <><button className="sys-refresh" disabled={!!busy} onClick={() => act("confirm")}>{t("net.confirm")}</button>
            <button className="copy-btn" disabled={!!busy} onClick={() => act("revert")}>{t("net.revert")}</button></>}
          {!here && <span className="mgr-dim">{t("net.goThere")} <a className="mgr-link" href={`https://${p.ip}:${location.port || 443}/#network`}>{`https://${p.ip}:${location.port || 443}/`}</a></span>}
        </div>
      )}
      <div className="sys-card">
        <div className="sys-card-title">{t("net.title")} <span className="mgr-dim ga-ml-auto">{net.data?.interface}{net.data?.dhcp ? " · DHCP" : ""}</span></div>
        <p className="set-hint">{t("net.lead")}</p>
        {f && (
          <fieldset disabled={!admin || !!p} className="ga-fieldset">
            <div className="mgr-row2">
              <label className="ml"><span>{t("net.ip")}</span><input value={f.ip} onChange={(e) => setF({ ...f, ip: e.target.value.trim() })} /></label>
              <label className="ml"><span>{t("net.mask")}</span><input value={f.netmask} onChange={(e) => setF({ ...f, netmask: e.target.value.trim() })} /></label>
              <label className="ml"><span>{t("net.gw")}</span><input value={f.gateway} onChange={(e) => setF({ ...f, gateway: e.target.value.trim() })} /></label>
              <label className="ml"><span>{t("net.hold")}</span><input type="number" min={0} max={600} value={hold} onChange={(e) => setHold(e.target.value)} /></label>
            </div>
          </fieldset>
        )}
        {net.err && <p className="set-hint err">{net.err}</p>}
        {msg && <p className="set-hint ok">{msg}</p>}
        {admin && !p && <div className="mgr-buttons left"><button className="sys-refresh" disabled={!changed} onClick={() => setAsk(true)}>{t("net.apply")}</button></div>}
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">NTP <span className="mgr-dim ga-ml-auto">{ntp.data ? A.fmtTime(ntp.data.now) : ""}{ntp.data?.synced != null ? " · " + (ntp.data.synced ? t("ntp.synced") : t("ntp.notSynced")) : ""}</span></div>
        <p className="set-hint">{t("ntp.lead")}</p>
        <div className="ga-si-test">
          <input value={server || ""} placeholder="time.stdtime.gov.tw" disabled={!cfg} onChange={(e) => setServer(e.target.value)} />
          <button className="copy-btn" disabled={!cfg || !!busy || !String(server || "").trim()} onClick={() => saveNtp(true)}>{busy === "ntptest" ? t("common.working") : t("ntp.test")}</button>
          {cfg && <button className="sys-refresh" disabled={!!busy || !String(server || "").trim() || server === ntp.data?.server} onClick={() => saveNtp(false)}>{busy === "ntp" ? t("common.working") : t("si.save")}</button>}
          {probe && <span className="ga-state current">{t("ntp.probe", { off: probe.offset, st: probe.stratum, rtt: Math.round(probe.rtt * 1000) })}</span>}
        </div>
        {ntp.err && <p className="set-hint err">{ntp.err}</p>}
        {ntp.data?.peers?.length > 0 && <pre className="ga-pre mono ga-mt">{ntp.data.peers.join("\n")}</pre>}
      </div>
      <NameServersCard ctx={ctx} cfg={cfg} />
      {ask && (
        <Modal title={t("net.askTitle")} warn onClose={busy ? undefined : () => setAsk(false)}>
          <div className="mgr-form">
            <p className="set-hint">{Number(hold) ? t("net.askHold", { ip: f.ip, s: hold, old: net.data.ip }) : t("net.askNoHold", { ip: f.ip })}</p>
            <p className="set-hint warn">{t("net.askManager")}</p>
            <div className="mgr-buttons">
              <button className="copy-btn" disabled={!!busy} onClick={() => setAsk(false)}>{t("common.cancel")}</button>
              <button className="sys-refresh" disabled={!!busy} onClick={apply}>{busy ? t("common.working") : t("net.apply")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function PortCfgView({ ctx }) {
  const { t, priv, running, loadRunning } = ctx;
  const ps = useSetting(ctx, "ports");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const cfg = priv >= A.PRIV.config;
  const change = async (port, body, what) => {
    setBusy(port.name + what); ps.setErr(""); setMsg("");
    try {
      const r = await ps.save({ port: port.name, ...body, base: running?.sha });
      setMsg(body.switch_admin ? t(body.switch_admin === "up" ? "pc.switchedOn" : "pc.switchedOff", { port: port.name }) : r.commit ? (r.commit.nothing ? t("pc.nothing") : t("pc.committed", { port: port.name, rev: r.commit.rev })) : t("pc.speedSet", { port: port.name, speed: body.speed }));
      ps.load(); if (r.commit) loadRunning();
    } catch (e) { ps.setErr(e.message); } finally { setBusy(""); }
  };
  const list = ps.data?.ports || [];
  return (
    <>
      <p className="set-hint">{t("pc.lead")}</p>
      {running?.pending && <p className="set-hint warn">{t("pc.pending")}</p>}
      {ps.err && <p className="set-hint err">{ps.err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <table className="acct-table mgr-table ga-portcfg">
        <thead><tr><th>{t("pc.port")}</th><th>{t("pc.link")}</th><th>{t("pc.speed")}</th><th>{t("pc.admin")}</th><th>FEC</th></tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.name}>
            <td><b>{p.name}</b> <span className="mgr-dim mono">{p.phy}</span></td>
            <td className={p.link ? "mgr-ok" : "mgr-dim"}>{p.link ? t("pc.up") + (p.speed_bps ? " · " + A.fmtRate(p.speed_bps / 1e6) : "") : t("pc.down")}</td>
            <td><select className="ga-select" value={p.speed} disabled={!cfg || !!busy} onChange={(e) => change(p, { speed: e.target.value }, "s")}>
              <option value="auto">{t("pc.auto")}</option>{p.speeds.map((x) => <option key={x} value={x}>{x}</option>)}</select></td>
            <td><label className="ga-switch" title={p.management ? t("pc.mgmtTip") : ""}><input type="checkbox" checked={p.admin === "up"}
              disabled={!cfg || !!busy || !!running?.pending || (p.management && p.admin === "up")}
              onChange={(e) => change(p, { admin: e.target.checked ? "up" : "down" }, "a")} /> {p.admin === "up" ? t("pc.enabled") : t("pc.disabled")}</label>
              {p.management && <span className="mgr-dim"> · {t("pc.mgmt")}</span>}
              {/* switched on the switch alone (a GRISM's linkpairs through the RestAPI, an automatic action): not what the configuration says */}
              {p.switch_admin && p.switch_admin !== p.admin && (
                <div className="ga-offcfg"><span className="ga-state pending" title={t("pc.offCfgTip")}>{t(p.switch_admin === "down" ? "pc.nowOff" : "pc.nowOn")}</span>
                  {cfg && <button className="copy-btn" disabled={!!busy} onClick={() => change(p, { switch_admin: p.admin }, "n")}>{t(p.admin === "up" ? "pc.turnOn" : "pc.turnOff")}</button>}</div>
              )}</td>
            <td>{p.fec_capable ? <label className="ga-switch"><input type="checkbox" checked={p.fec} disabled={!cfg || !!busy || !!running?.pending}
              onChange={(e) => change(p, { fec: e.target.checked }, "f")} /> {p.fec ? t("pc.on") : t("pc.off")}</label> : <span className="mgr-dim">–</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
}

function BreakoutView({ ctx }) {
  const { t, priv } = ctx;
  const bo = useSetting(ctx, "breakout");
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const go = async () => {
    setBusy(true); bo.setErr("");
    try { const r = await bo.save({ front: ask.front, breakout: !ask.broken }); setDone(r); setAsk(null); }
    catch (e) { bo.setErr(e.message); setAsk(null); } finally { setBusy(false); }
  };
  const admin = priv >= A.PRIV.admin;
  return (
    <>
      <p className="set-hint">{t("bo.lead")}</p>
      {bo.data?.pending && (bo.data.pending.failed
        ? <p className="set-hint err">{t("bo.failed", { port: "P" + bo.data.pending.front, err: bo.data.pending.failed })}</p>
        : <p className="set-hint warn">{t("bo.pending", { port: "P" + bo.data.pending.front })}</p>)}
      {done && !done.nothing && <p className="set-hint warn">{t("bo.rebooting", { port: "P" + done.front })}</p>}
      {bo.err && <p className="set-hint err">{bo.err}</p>}
      <table className="acct-table mgr-table">
        <thead><tr><th>{t("pc.port")}</th><th>{t("bo.now")}</th><th>{t("pc.speed")}</th><th /></tr></thead>
        <tbody>{(bo.data?.ports || []).map((p) => (
          <tr key={p.front}>
            <td><b>{p.name}</b> <span className="mgr-dim mono">{p.phy}</span></td>
            <td>{p.broken ? t("bo.split", { a: p.name + "_1", b: p.name + "_4" }) : t("bo.whole")}</td>
            <td className="mgr-dim">{(p.speeds || []).join(", ")}</td>
            <td className="mgr-act">{admin && <button className="copy-btn" disabled={busy || !!done} onClick={() => setAsk(p)}>{p.broken ? t("bo.join") : t("bo.splitBtn")}</button>}</td>
          </tr>
        ))}</tbody>
      </table>
      {bo.data && !(bo.data.ports || []).length && <p className="mgr-empty">{t("bo.none")}</p>}
      {ask && (
        <Modal title={ask.broken ? t("bo.joinTitle", { port: ask.name }) : t("bo.splitTitle", { port: ask.name })} warn onClose={busy ? undefined : () => setAsk(null)}>
          <div className="mgr-form">
            <p className="set-hint">{ask.broken ? t("bo.askJoin", { port: ask.name }) : t("bo.askSplit", { port: ask.name })}</p>
            <p className="set-hint warn">{t("bo.askReboot")}</p>
            <div className="mgr-buttons">
              <button className="copy-btn" disabled={busy} onClick={() => setAsk(null)}>{t("common.cancel")}</button>
              <button className="sys-refresh ga-danger" disabled={busy} onClick={go}>{busy ? t("common.working") : t("bo.doIt")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function SnmpSyslogView({ ctx }) {
  const { t, priv } = ctx;
  const sn = useSetting(ctx, "snmp");
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const cfg = priv >= A.PRIV.config;
  useEffect(() => { if (sn.data && !f) setF({ enabled: sn.data.enabled, community: sn.data.community }); }, [sn.data, f]);
  const saveSnmp = async () => {
    setBusy("snmp"); sn.setErr(""); setMsg("");
    try { await sn.save({ enabled: f.enabled, community: f.community.trim() }); setMsg(t("common.saved")); sn.load(); }
    catch (e) { sn.setErr(e.message); } finally { setBusy(""); }
  };
  return (
    <>
      <div className="sys-card">
        <div className="sys-card-title">SNMP</div>
        <p className="set-hint">{t("snmp.lead")}</p>
        {f && (
          <fieldset disabled={!cfg} className="ga-fieldset">
            <label className="ga-switch"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> {t("snmp.enabled")}</label>
            <div className="mgr-row2 ga-mt">
              <label className="ml"><span>{t("snmp.community")}</span><input value={f.community} onChange={(e) => setF({ ...f, community: e.target.value })} /></label>
            </div>
          </fieldset>
        )}
        {cfg && <Saver t={t} busy={busy === "snmp"} err={sn.err} msg={msg} onSave={saveSnmp} />}
        {!cfg && sn.err && <p className="set-hint err">{sn.err}</p>}
      </div>
      {/* the files a management station needs (agent 0.28.0; the user, 2026-12-16: SNMP MIB 下載) */}
      {sn.data?.mibs?.length > 0 && (
        <div className="sys-card ga-mt2" id="sec-mibs">
          <div className="sys-card-title">{t("mib.title")}</div>
          <p className="set-hint">{t("mib.lead")}</p>
          <dl className="mgr-kv">
            {sn.data.mibs.map((m) => (
              <Fragment key={m.file}>
                <dt><a className="mgr-link mono" href={apiUrl("/grism/task/get_mib?name=" + encodeURIComponent(m.file))} download={m.file}>{m.file}</a></dt>
                <dd>{t("mib.f." + m.file) === "mib.f." + m.file ? "" : t("mib.f." + m.file)} <span className="mgr-dim">{A.fmtBytes(m.size)}</span></dd>
              </Fragment>
            ))}
          </dl>
        </div>
      )}
      {/* the trap targets are the alerts' alone since agent 0.21.5 (the user, 2026-12-14: 直接把系統的snmp trap拿掉好了) */}
      <div className="sys-card ga-mt2 ga-sl-moved">
        <div className="sys-card-title">SNMP Trap</div>
        <p className="set-hint">{t("snmp.trapMoved")}</p>
        <button className="copy-btn" onClick={() => ctx.setTab("alertset")}>{t("snmp.trapGo")}</button>
      </div>
      {/* the syslog targets are automatic actions on event 100 (告警與事件紀錄 since agent 0.22.0) since agent 0.18.0 (the user, 2026-12-14: 請把syslog合併到自動動作) */}
      <div className="sys-card ga-mt2 ga-sl-moved">
        <div className="sys-card-title">Syslog</div>
        <p className="set-hint">{t("sl.moved")}</p>
        <button className="copy-btn" onClick={() => ctx.setTab("automation")}>{t("sl.go")}</button>
      </div>
    </>
  );
}

/* The ICMP check (the user, 2026-12-11: ICMP偵測需要搭配規則設定才能使用 ... 能否說明並協助user設定, and 切換能否改成不要用
   heartbeat帳號登入): done by the agent since 0.13.0, a commit of its own when it switches. The page says how it works
   with this switch's br0 and port, whether each of the two saved configurations carries the way to the target and
   back, puts the rules in where they are missing, and shows the check's state and last switches. */
/* 系統 › 設定 › ICMP 偵測: the targets the switch pings -- several since agent 0.23.0, each behind its own port (the
   user, 2026-12-14: ICMP偵測有辦法支援多個目標(可能不同偵測埠) -> A) -- the rules the configurations switched to need,
   the triggers that act on the check's events, and each target's state. */
function IcmpView({ ctx }) {
  const { t, priv, caps } = ctx;
  const ic = useSetting(ctx, "icmp");
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(false);
  const cfg = priv >= A.PRIV.config;
  // the rules of targets taken out, still in configurations (the user, 2026-12-15: 把偵測目標拿掉 下方也要出現重新把規則從
  // 設定檔移除的選項): read when the page opens, after what changes them here, and when the running configuration changes
  const [left, setLeft] = useState(null);
  const [askLeft, setAskLeft] = useState(null);     // { files: {name: bool}, running: bool } while it is asked
  const { call } = ctx;
  const loadLeft = useCallback(async () => {
    try { setLeft(await call("/grisma/settings/icmp/left")); } catch { setLeft(null); }      // an agent before 0.24.1
  }, [call]);
  const runSha = ctx.running?.sha;
  useEffect(() => { loadLeft(); }, [loadLeft, runSha]);
  const base = useMemo(() => A.icmpForm(ic.data), [ic.data]);
  useEffect(() => { if (base && !f) setF(base); }, [base, f]);
  useReload(ic.load, 3000, !!ic.data?.enable);
  const max = ic.data?.max_targets || 8;
  const probs = A.icmpFormProblems(f);
  const bad = (i, field) => probs.some((p) => p.i === i && p.field === field);
  const dirty = !!(f && base) && JSON.stringify(f) !== JSON.stringify(base);
  const save = async () => {
    setBusy("save"); ic.setErr(""); setMsg("");
    try {
      const r = await ic.save({ ...f, targets: f.targets.map((x) => ({ ...x, target: x.target.trim(), sip: x.sip.trim() })) });
      ic.setData(r); setF(A.icmpForm(r)); setMsg(t("common.saved")); ic.load(); loadLeft();
    } catch (e) { ic.setErr(e.message); } finally { setBusy(""); }
  };
  // the files the switching triggers apply (agent 0.20.0: what follows the check is 自動動作's)
  const files = Object.keys(ic.data?.rules || {});
  const addRules = async () => {
    setBusy("rules"); ic.setErr(""); setMsg(""); setAsk(false);
    try {
      const r = await ctx.call("/grisma/settings/icmp/rules", { method: "POST", body: { names: files } });
      setMsg(r.done.map((d) => d.name + ":" + (d.added.length ? d.added.join(";") : t("icmp.rulesHad"))).join(" · "));
      ic.load(); loadLeft();
    } catch (e) { ic.setErr(e.message); } finally { setBusy(""); }
  };
  const leftFiles = left?.files || [];
  const leftWho = (x) => x.left.map((l) => (l.target && l.port ? `${l.target}(${l.port})` : l.target || l.port)).join("、");
  const openLeft = () => { setLeftErr(""); setAskLeft({ files: Object.fromEntries(leftFiles.map((x) => [x.name, true])), running: false }); };
  const [leftErr, setLeftErr] = useState("");
  const [leftMsg, setLeftMsg] = useState("");
  const dropLeft = async () => {
    setBusy("left"); setLeftErr(""); setLeftMsg("");
    try {
      const r = await call("/grisma/settings/icmp/left", { method: "POST",
        body: { names: leftFiles.map((x) => x.name).filter((n) => askLeft.files[n]), running: askLeft.running && !!left.running } });
      const got = [...(r.running ? [t("icmp.leftRun", { rev: r.running.rev })] : []), ...r.done.filter((d) => d.rules.length).map((d) => d.name)];
      setLeftMsg(t("icmp.leftDone", { list: got.join("、") })); setAskLeft(null);
      ic.load(); loadLeft(); if (r.running) ctx.loadRunning();
    } catch (e) { setLeftErr(e.message); } finally { setBusy(""); }
  };
  const retell = async () => {
    setBusy("retell"); ic.setErr(""); setMsg("");
    try { await ctx.call("/grisma/settings/icmp/retell", { method: "POST", body: {} }); setMsg(t("icmp.retold")); setTimeout(ic.load, 2500); }
    catch (e) { ic.setErr(e.message); } finally { setBusy(""); }
  };
  const makeSwitch = () => { try { sessionStorage.setItem("grisma-au-new", "icmpSwitch"); } catch { /* the page opens without it */ } ctx.setTab("automation"); };
  const setTop = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const setRow = (i, k) => (e) => setF({ ...f, targets: f.targets.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
  const addRow = () => setF({ ...f, targets: [...f.targets, { name: "", target: "", port: "", sip: "" }] });
  const delRow = (i) => setF({ ...f, targets: f.targets.filter((_, j) => j !== i) });
  const w = ic.data?.watch || {};
  const br = ic.data?.bridge || {};
  const trs = ic.data?.triggers || [];
  const saved = ic.data?.targets || [];
  const taken = f ? saved.filter((x) => !f.targets.some((y) => y.target.trim() === x.target)) : [];   // not saved yet
  const ports = (caps?.ports || []).map((x) => x.name).sort(A.comparePorts);
  const rows = w.targets || [];
  const ruleLine = (file, st0) => {
    const st = st0 ?? ic.data?.rules?.[file];
    if (!st) return <span className="mgr-dim">–</span>;
    if (st.error) return <span className="mgr-bad">{st.error}</span>;
    const per = st.targets || [];
    if (st.ok) return <span className="mgr-ok">✓ {per.length > 1 ? t("icmp.rulesOkAll", { n: per.length }) : t("icmp.rulesOk", { p: st.port, f: st.back })}</span>;
    const miss = [];
    for (const r of per) {
      if (r.ok) continue;
      const who = per.length > 1 ? A.icmpTargetLabel(saved.find((x) => x.target === r.target) || { target: r.target }) + ":" : "";
      const m = [];
      if (!r.out) m.push(t("icmp.missOut", { p: r.port || "?" }));
      if (!r.back) m.push(t("icmp.missBack", { p: r.port || "?" }));
      miss.push(who + m.join("、"));
    }
    return <span className="mgr-bad">✗ {t("icmp.rulesMiss", { m: miss.join(";") })}</span>;
  };
  const allOk = files.length > 0 && files.every((k) => ic.data.rules[k]?.ok);
  const showRunning = saved.length > 0 && !!ic.data?.running;
  const noPort = saved.some((x, i) => !x.port && !(i === 0 && ic.data?.port));
  const overall = !ic.data ? "" : !ic.data.enable ? "off" : rows.some((r) => r.state === "down") ? "down"
    : rows.length && rows.every((r) => r.state === "up") ? "up" : "none";
  const stCls = (st) => (st === "down" ? "mgr-bad" : st === "up" ? "mgr-ok" : "mgr-dim");
  const one = new Set(saved.map((x) => x.port || ic.data?.port || "?")).size <= 1;
  const preview = one
    ? `filter F…\n  eth.dst == ${br.mac}\nrules local\n  to ${saved[0]?.port || ic.data?.port || "P?"}\nrules ${saved[0]?.port || ic.data?.port || "P?"}\n  match F… to local`
    : [`filter F…\n  eth.dst == ${br.mac}`, ...saved.map((x) => `filter F…\n  ip.dst == ${x.target}\n  arp.tpa == ${x.target}`),
      "rules local", ...saved.map((x) => `  match F…(${x.target}) to ${x.port}`),
      ...[...new Set(saved.map((x) => x.port))].map((p) => `rules ${p}\n  match F…(br0) to local`)].join("\n");
  return (
    <>
      <div className="sys-card">
        <div className="sys-card-title">{t("icmp.title")}
          <span className={"ga-ml-auto " + stCls(overall)}>{overall ? (rows.length > 1 && overall !== "off"
            ? t("icmp.stMany", { up: rows.filter((r) => r.state === "up").length, down: rows.filter((r) => r.state === "down").length, n: rows.length })
            : t("icmp.st." + overall)) : ""}</span></div>
        <p className="set-hint">{t("icmp.lead")}</p>
        <ol className="ga-icmp-how">
          <li>{t("icmp.how1", { mac: br.mac || "?", sip: f?.sip || "?" })}</li>
          <li>{t("icmp.how2many")}</li>
          <li>{t("icmp.how3", { n: w.fail_try || 2 })}{w.hold ? " " + t("icmp.hold", { s: w.hold }) : ""}</li>
          <li><b>{t("icmp.how4")}</b></li>
          {(f?.targets?.length || 0) > 1 && <li>{t("icmp.how5")}</li>}
        </ol>
        {f && (
          <fieldset disabled={!cfg} className="ga-fieldset">
            <label className="ga-switch"><input type="checkbox" checked={f.enable} onChange={setTop("enable")} /> {t("icmp.enable")}</label>
            <div className="mgr-row2 ga-mt">
              <label className="ml"><span>{t("icmp.sip")}</span><input className={"mono" + (bad(-1, "sip") ? " bad" : "")} value={f.sip} onChange={setTop("sip")} /></label>
              <label className="ml"><span>{t("net.mask")}</span><input className="mono" value={f.netmask} onChange={setTop("netmask")} /></label>
            </div>
            <div className="ga-label ga-mt">{t("icmp.targets", { n: f.targets.length, max })}</div>
            <table className="acct-table mgr-table ga-icmp-targets">
              <thead><tr><th>{t("icmp.tName")}</th><th>{t("icmp.target")}</th><th>{t("icmp.port")}</th><th title={t("icmp.tSipTip")}>{t("icmp.tSip")}</th><th /></tr></thead>
              <tbody>{f.targets.map((x, i) => (
                <tr key={i}>
                  <td><input value={x.name} maxLength={40} placeholder={t("icmp.tNamePh")} onChange={setRow(i, "name")} /></td>
                  <td><input className={"mono" + (bad(i, "target") ? " bad" : "")} value={x.target} placeholder="192.168.2.1" onChange={setRow(i, "target")} /></td>
                  <td><select className={"ga-select" + (bad(i, "port") ? " bad" : "")} value={x.port} onChange={setRow(i, "port")}>
                    <option value="">–</option>{ports.map((p) => <option key={p} value={p}>{p}</option>)}</select></td>
                  <td><input className={"mono" + (bad(i, "sip") ? " bad" : "")} value={x.sip} placeholder={t("icmp.tSipPh")} title={t("icmp.tSipTip")} onChange={setRow(i, "sip")} /></td>
                  <td className="mgr-act"><button type="button" className="ga-x" title={t("icmp.tRemove")} aria-label={t("icmp.tRemove")} onClick={() => delRow(i)}>×</button></td>
                </tr>
              ))}</tbody>
            </table>
            {f.targets.length < max && <div className="ga-mt"><button type="button" className="copy-btn" onClick={addRow}>{t("icmp.tAdd")}</button></div>}
            {f.targets.length > 1 && probs.some((p) => p.field === "port") && <p className="set-hint warn">{t("icmp.tNeedPort")}</p>}
            {f.enable && !f.targets.length && <p className="set-hint warn">{t("icmp.tNone")}</p>}
            {left && taken.length > 0 && <p className="set-hint">{t("icmp.leftAfterSave", { list: taken.map(A.icmpTargetLabel).join("、") })}</p>}
          </fieldset>
        )}
        {cfg && <Saver t={t} busy={busy === "save"} err={ic.err} msg={msg} onSave={save} disabled={!dirty || probs.length > 0} />}
        {!cfg && ic.err && <p className="set-hint err">{ic.err}</p>}
        <div className="ga-icmp-rules">
          <div className="ga-icmp-sub">{t("icmp.rulesTitle")}</div>
          <p className="set-hint">{t("icmp.rulesLead2", { mac: br.mac || "?" })}</p>
          {saved.length > 0 && (files.length > 0 || showRunning) && (
            <dl className="mgr-kv">
              {showRunning && <><dt>{t("icmp.running")}</dt><dd className="ga-icmp-running">{ruleLine("", ic.data.running)}</dd></>}
              {files.map((file) => <Fragment key={file}><dt>{file.replace(/\.zip$/, "")}</dt><dd>{ruleLine(file)}</dd></Fragment>)}
            </dl>
          )}
          {showRunning && !ic.data.running.ok && !ic.data.running.error && <>
            <p className="set-hint warn">{t(files.length ? "icmp.runningMiss" : "icmp.runningMissNoFiles")}</p>
            {cfg && files.length > 0 && allOk && ic.data.enable && (
              <div className="mgr-buttons left">
                <button className="sys-refresh" disabled={!!busy} onClick={retell}>{busy === "retell" ? t("common.working") : t("icmp.retell")}</button>
              </div>
            )}
          </>}
          {!files.length && <p className="mgr-dim">{t("icmp.noFiles")}</p>}
          {cfg && files.length > 0 && (
            <div className="mgr-buttons left">
              <button className="sys-refresh" disabled={!!busy || allOk || dirty || noPort || !saved.length} onClick={() => setAsk(true)}>
                {busy === "rules" ? t("common.working") : t("icmp.addRules")}</button>
              {dirty && !allOk && <span className="mgr-dim">{t("icmp.saveFirst")}</span>}
            </div>
          )}
        </div>
        {(leftFiles.length > 0 || left?.running || leftMsg) && (
          <div className="ga-icmp-rules ga-icmp-left">
            <div className="ga-icmp-sub">{t("icmp.leftTitle")}</div>
            {(leftFiles.length > 0 || left?.running) && <>
              <p className="set-hint">{t("icmp.leftLead")}</p>
              <dl className="mgr-kv">
                {left.running && <><dt>{t("icmp.running")}</dt><dd>{t("icmp.leftOf", { who: leftWho(left.running), n: left.running.rules.length })}</dd></>}
                {leftFiles.map((x) => <Fragment key={x.file}><dt>{x.name}</dt><dd>{t("icmp.leftOf", { who: leftWho(x), n: x.rules.length })}</dd></Fragment>)}
              </dl>
              {cfg && <div className="mgr-buttons left">
                <button className="sys-refresh" disabled={!!busy || dirty} onClick={openLeft}>{t("icmp.leftDrop")}</button>
                {dirty && <span className="mgr-dim">{t("icmp.saveFirst")}</span>}
              </div>}
            </>}
            {leftMsg && <p className="set-hint mgr-ok">{leftMsg}</p>}
          </div>
        )}
      </div>
      <div className="sys-card ga-mt2 ga-icmp-acts">
        <div className="sys-card-title">{t("icmp.actsTitle")}</div>
        {trs.length ? <>
          <p className="set-hint">{t("icmp.actsLead")}</p>
          <ul className="ga-icmp-trs">{trs.map((tr) => (
            <li key={tr.n} className={tr.on ? "" : "ga-off"}><span className="mgr-dim mono">#{tr.n}</span> {tr.name ? <b>{tr.name}</b> : null} {A.icmpTriggerText(t, tr, saved)}</li>
          ))}</ul>
          {saved.length > 1 && <p className="set-hint">{t("icmp.actsMany")}</p>}
        </> : <p className="set-hint warn">{t("icmp.actsNone")}</p>}
        <div className="mgr-buttons left">
          {!trs.length && cfg && <button className="sys-refresh" onClick={makeSwitch}>{t("icmp.actsMake")}</button>}
          <button className="copy-btn" onClick={() => ctx.setTab("automation")}>{t("icmp.actsGo")}</button>
        </div>
      </div>
      {ic.data?.enable && (
        <div className="sys-card ga-mt2">
          <div className="sys-card-title">{t("icmp.watchTitle")}</div>
          {w.error && <p className="set-hint err">{t("icmp.error")}: {w.error}</p>}
          <table className="acct-table mgr-table ga-icmp-watch">
            <thead><tr><th>{t("icmp.target")}</th><th>{t("icmp.port")}</th><th>{t("icmp.state")}</th><th>{t("icmp.since")}</th><th>{t("icmp.lastOk")}</th></tr></thead>
            <tbody>{rows.map((r) => {
              const st = r.state || "none";
              return (
                <tr key={r.target} data-target={r.target}>
                  <td>{r.name ? <><b>{r.name}</b> <span className="mono mgr-dim">{r.target}</span></> : <span className="mono">{r.target}</span>}</td>
                  <td className="mono">{r.port || ic.data?.port || "–"}</td>
                  <td className={stCls(st)}>{t("icmp.st." + st)}{r.fails ? <span className="mgr-dim"> · {t("icmp.fails", { n: r.fails, of: w.fail_try || 2 })}</span> : null}</td>
                  <td className="mono mgr-nowrap">{r.since ? A.fmtTime(r.since) : "–"}</td>
                  <td className="mono mgr-nowrap">{r.last_ok ? A.fmtTime(r.last_ok) : "–"}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {(w.changes || []).length > 0 && (
            <table className="acct-table mgr-table ga-mt">
              <thead><tr><th>{t("ev.time")}</th><th>{t("icmp.to")}</th><th>{t("icmp.why")}</th></tr></thead>
              <tbody>{w.changes.slice().reverse().map((x, i) => (
                <tr key={i}><td className="mono mgr-nowrap">{A.fmtTime(x.ts)}</td>
                  <td className={x.to === "down" ? "mgr-bad" : "mgr-ok"}>{t("icmp.st." + x.to)}{x.again
                    ? <span className="mgr-dim" title={x.again}> · {t("icmp.again")}</span> : x.first ? <span className="mgr-dim"> · {t("icmp.first")}</span> : null}</td>
                  <td>{x.why}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      {askLeft && left && (
        <Modal title={t("icmp.leftTitle2")} wide onClose={() => setAskLeft(null)}>
          <div className="mgr-form ga-left-ask">
            <p>{t("icmp.leftAsk")}</p>
            {leftFiles.map((x) => (
              <div key={x.file}>
                <label className="ga-switch"><input type="checkbox" checked={!!askLeft.files[x.name]}
                  onChange={(e) => setAskLeft({ ...askLeft, files: { ...askLeft.files, [x.name]: e.target.checked } })} /> <b>{x.name}</b></label>
                <pre className="ga-pre mono">{x.rules.join("\n")}</pre>
              </div>
            ))}
            {left.running && (
              <div>
                <label className="ga-switch"><input type="checkbox" checked={askLeft.running}
                  onChange={(e) => setAskLeft({ ...askLeft, running: e.target.checked })} /> <b>{t("icmp.running")}</b> <span className="mgr-dim">{t("icmp.leftRunHint")}</span></label>
                <pre className="ga-pre mono">{left.running.rules.join("\n")}</pre>
              </div>
            )}
            {leftErr && <p className="set-hint err">{leftErr}</p>}
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setAskLeft(null)}>{t("common.cancel")}</button>
              <button className="sys-refresh" disabled={busy === "left" || !(askLeft.running || leftFiles.some((x) => askLeft.files[x.name]))} onClick={dropLeft}>
                {busy === "left" ? t("common.working") : t("icmp.leftGo")}</button>
            </div>
          </div>
        </Modal>
      )}
      {ask && (
        <Modal title={t("icmp.addRules")} onClose={() => setAsk(false)}>
          <div className="mgr-form">
            <p>{t("icmp.askRules2", { list: files.map((x) => x.replace(/\.zip$/, "")).join("、") })}</p>
            <pre className="ga-pre mono">{preview}</pre>
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
              <button className="sys-refresh" onClick={addRules}>{t("icmp.addRules")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ accounts */
function AccountsView({ ctx }) {
  const { t, call, me } = ctx;
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState(null);          // {kind: new|password|delete, u}
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setData(await call("/list_user")); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const users = data?.users || [];
  const setLevel = async (u, priv) => {
    setErr(""); setMsg("");
    try { await call("/set_user_priv", { method: "POST", body: { Username: u.username, Priv: Number(priv) } }); setMsg(t("acc.levelSet", { name: u.username, role: t("role." + A.roleOf(Number(priv))) })); }
    catch (e) { setErr(e.message); }
    load();
  };
  return (
    <>
      <div className="mgr-toolbar">
        <button className="sys-refresh" onClick={() => setAsk({ kind: "new" })}>＋ {t("acc.new")}</button>
        <span className="mgr-spacer" />
        <span className="mgr-dim">{t("acc.lead")}</span>
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <table className="acct-table mgr-table ga-accounts">
        <thead><tr><th>{t("acc.name")}</th><th>{t("acc.level")}</th><th>{t("acc.notes")}</th><th>{t("acc.sessions")}</th><th /></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.username}>
              <td className="ga-acc-name">{u.username}{u.username === me?.username ? <span className="mgr-dim"> · {t("acc.you")}</span> : null}</td>
              <td><select className="ga-select" value={u.priv} onChange={(e) => setLevel(u, e.target.value)}>
                {[1, 5, 10, 15].map((p) => <option key={p} value={p}>{t("role." + A.roleOf(p))}</option>)}</select></td>
              <td>
                {u.factory_password && <span className="ga-state bad" title={t("acc.factoryTip")}>{t("acc.factory")}</span>}
                {u.protected && <span className="ga-state" title={t("acc.protectedTip")}>{t("acc.protected")}</span>}
                {u.service && <span className="ga-state trig" title={u.service}>{t("acc.service")}</span>}
              </td>
              <td className="mono">{u.sessions || ""}</td>
              <td className="mgr-act">
                <button className="copy-btn" onClick={() => setAsk({ kind: "password", u })}>{t("acc.setPassword")}</button>
                <button className="copy-btn ga-danger" disabled={u.protected || u.username === me?.username}
                  title={u.protected ? t("acc.protectedTip") : u.username === me?.username ? t("acc.notSelf") : ""}
                  onClick={() => setAsk({ kind: "delete", u })}>{t("common.delete")}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="set-hint ga-mt">{t("acc.levelsHint")}</p>
      {ask?.kind === "new" && <AccountDialog ctx={ctx} onClose={() => setAsk(null)} onDone={(n) => { setAsk(null); setMsg(t("acc.created", { name: n })); load(); }} />}
      {ask?.kind === "password" && <PasswordDialog ctx={ctx} name={ask.u.username} own={ask.u.username === me?.username}
        onClose={() => setAsk(null)} onDone={() => { setAsk(null); setMsg(t("acc.passwordSet", { name: ask.u.username })); load(); }} />}
      {ask?.kind === "delete" && (
        <ConfirmDialog ctx={ctx} title={t("acc.deleteTitle", { name: ask.u.username })} warn action={t("common.delete")}
          text={ask.u.service ? t("acc.deleteService", { why: ask.u.service }) : t("acc.deleteHint")}
          run={() => call("/delete_user2", { method: "POST", body: { Username: ask.u.username } })}
          onClose={() => setAsk(null)} onDone={() => { setAsk(null); setMsg(t("acc.deleted", { name: ask.u.username })); load(); }} />
      )}
    </>
  );
}

function AccountDialog({ ctx, onClose, onDone }) {
  const { t, call } = ctx;
  const [name, setName] = useState("");
  const [priv, setPriv] = useState(1);
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const problem = !name.trim() ? "" : p1.length < 8 ? t("acc.pwShort") : p1 !== p2 ? t("acc.pwDiffer") : p1 === name.trim() ? t("acc.pwIsName") : "";
  const go = async () => {
    setBusy(true); setErr("");
    try {
      await call("/create_user", { method: "POST", body: { Username: name.trim(), PasswordHash: await sha256Hex(p1), Priv: Number(priv) } });
      onDone(name.trim());
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={t("acc.new")} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        <label className="ml"><span>{t("acc.name")}</span><input value={name} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
        <label className="ml"><span>{t("acc.level")}</span><select value={priv} onChange={(e) => setPriv(e.target.value)}>
          {[1, 5, 10, 15].map((p) => <option key={p} value={p}>{t("role." + A.roleOf(p))}</option>)}</select></label>
        <p className="set-hint">{t("acc.levelHint." + A.roleOf(Number(priv)))}</p>
        <label className="ml"><span>{t("acc.password")}</span><input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label className="ml"><span>{t("acc.password2")}</span><input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        {(problem || err) && <p className="set-hint err">{err || problem}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || !name.trim() || !!problem} onClick={go}>{t("acc.create")}</button>
        </div>
      </div>
    </Modal>
  );
}

// a password of one's own (with the old one) or, for an administrator, another account's
function PasswordDialog({ ctx, name, own, onClose, onDone }) {
  const { t, call } = ctx;
  const [old, setOld] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const problem = !p1 ? "" : p1.length < 8 ? t("acc.pwShort") : p1 !== p2 ? t("acc.pwDiffer") : p1 === name ? t("acc.pwIsName") : own && p1 === old ? t("acc.pwSame") : "";
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const body = { Username: name, NewPasswordHash: await sha256Hex(p1) };
      if (own) body.OldPasswordHash = await sha256Hex(old);
      await call("/change_password", { method: "POST", body });
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={own ? t("acc.myPassword") : t("acc.passwordOf", { name })} onClose={busy ? undefined : onClose}>
      <div className="mgr-form">
        {!own && <p className="set-hint">{t("acc.adminSets")}</p>}
        {own && <label className="ml"><span>{t("acc.oldPassword")}</span><input type="password" autoComplete="current-password" autoFocus value={old} onChange={(e) => setOld(e.target.value)} /></label>}
        <label className="ml"><span>{t("acc.newPassword")}</span><input type="password" autoComplete="new-password" autoFocus={!own} value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label className="ml"><span>{t("acc.password2")}</span><input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        <p className="set-hint">{t("acc.othersEnd")}</p>
        {(problem || err) && <p className="set-hint err">{err || problem}</p>}
        <div className="mgr-buttons">
          <button className="copy-btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || !p1 || !!problem || (own && !old)} onClick={go}>{t("acc.change")}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ sign-in: TACACS+ and the local-login hosts */
function SigninView({ ctx }) {
  const { t, call } = ctx;
  const [cur, setCur] = useState(null);
  const [f, setF] = useState(null);                 // the form
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState({ user: "", pass: "", r: null, busy: false });
  const load = useCallback(async () => {
    try {
      const c = await call("/grisma/signin");
      setCur(c);
      setF({ enabled: c.tacacs.enabled, host: c.tacacs.host, port: c.tacacs.port, secret: "", clearSecret: false,
        timeout: c.tacacs.timeout, no_priv: c.tacacs.no_priv, hosts: c.local_hosts.join("\n") });
      setErr("");
    } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  if (!f) return err ? <p className="set-hint err">{err}</p> : <p className="mgr-dim">{t("app.loading")}</p>;
  const hosts = A.splitList(f.hosts.replace(/\n/g, ","));
  const covers = (ip) => hosts.some((h) => A.ipCovers(h, ip));
  const missingMgr = (cur.manager_hosts || []).filter((h) => !hosts.includes(h));
  const body = () => {
    const tac = { enabled: f.enabled, host: f.host.trim(), port: Number(f.port) || 49, timeout: Number(f.timeout) || 5, no_priv: f.no_priv };
    if (f.clearSecret) tac.secret = "";
    else if (f.secret) tac.secret = f.secret;
    return { tacacs: tac, local_hosts: hosts };
  };
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await call("/grisma/signin", { method: "POST", body: body() });
      setMsg(r.tacacs.enabled ? (r.your_next_signin === "tacacs" ? t("si.savedOnTac") : t("si.savedOnLocal")) : t("si.savedOff"));
      load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const tryIt = async () => {
    setTest({ ...test, busy: true, r: null });
    try {
      const r = await call("/grisma/signin/test", { method: "POST", body: { ...body(), username: test.user.trim(), password: test.pass } });
      setTest((x) => ({ ...x, busy: false, r }));
    } catch (e) { setTest((x) => ({ ...x, busy: false, r: { ok: false, error: e.message } })); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const dirty = cur && (f.enabled !== cur.tacacs.enabled || f.host !== cur.tacacs.host || Number(f.port) !== cur.tacacs.port
    || f.secret || f.clearSecret || Number(f.timeout) !== cur.tacacs.timeout || f.no_priv !== cur.tacacs.no_priv
    || hosts.join(",") !== cur.local_hosts.join(","));
  return (
    <>
      <div className="sys-card">
        <div className="sys-card-title">TACACS+
          <label className="ga-switch ga-ml-auto"><input type="checkbox" checked={f.enabled} onChange={set("enabled")} /> {t("si.enable")}</label></div>
        <p className="set-hint">{t("si.lead")}</p>
        <div className="mgr-row2">
          <label className="ml"><span>{t("si.host")}</span><input value={f.host} placeholder="192.168.1.10" onChange={set("host")} /></label>
          <label className="ml"><span>{t("si.port")}</span><input type="number" min={1} max={65535} value={f.port} onChange={set("port")} /></label>
          <label className="ml"><span>{t("si.secret")}</span><input type="password" autoComplete="new-password" value={f.secret} disabled={f.clearSecret}
            placeholder={cur.tacacs.secret_set ? t("si.secretKept") : t("si.secretNone")} onChange={set("secret")} /></label>
          <label className="ml"><span>{t("si.timeout")}</span><input type="number" min={1} max={30} value={f.timeout} onChange={set("timeout")} /></label>
        </div>
        {cur.tacacs.secret_set && <label className="ga-check"><input type="checkbox" checked={f.clearSecret} onChange={set("clearSecret")} /> {t("si.clearSecret")}</label>}
        <label className="ml ga-mt"><span>{t("si.noPriv")}</span><select value={f.no_priv} onChange={set("no_priv")}>
          <option value="view">{t("si.noPriv.view")}</option><option value="refuse">{t("si.noPriv.refuse")}</option></select></label>
        <p className="set-hint">{t("si.levels")}</p>
        <div className="ga-si-test">
          <b>{t("si.test")}</b>
          <input placeholder={t("acc.name")} autoComplete="off" value={test.user} onChange={(e) => setTest({ ...test, user: e.target.value })} />
          <input type="password" placeholder={t("acc.password")} autoComplete="new-password" value={test.pass} onChange={(e) => setTest({ ...test, pass: e.target.value })} />
          <button className="copy-btn" disabled={test.busy || !f.host.trim() || !test.user.trim() || !test.pass} onClick={tryIt}>{test.busy ? t("common.working") : t("si.tryBtn")}</button>
          {test.r && (test.r.ok
            ? <span className="ga-state current">{t("si.testOk", { role: t("role." + test.r.role), lvl: test.r.priv_lvl ?? "–", s: test.r.seconds })}</span>
            : <span className="ga-state bad" title={test.r.error}>{test.r.kind === "unreachable" ? t("si.testUnreach") : t("si.testRefused")}: {test.r.error}</span>)}
        </div>
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">{t("si.localTitle")}</div>
        <p className="set-hint">{t("si.localLead")}</p>
        <textarea className="ga-hosts mono" rows={4} value={f.hosts} placeholder={"192.168.1.56\n10.0.0.0/24"} onChange={set("hosts")} />
        <p className="set-hint">{t("si.you", { ip: cur.client_ip })} {covers(cur.client_ip) ? t("si.youLocal") : f.enabled ? t("si.youTac") : ""}
          {!covers(cur.client_ip) && <> <button className="mgr-link" onClick={() => setF({ ...f, hosts: (f.hosts.trim() ? f.hosts.trim() + "\n" : "") + cur.client_ip })}>{t("si.addMe")}</button></>}</p>
        {f.enabled && missingMgr.length > 0 && (
          <p className="set-hint warn">{t("si.mgrMissing", { hosts: missingMgr.join(", ") })}{" "}
            <button className="mgr-link" onClick={() => setF({ ...f, hosts: [f.hosts.trim(), ...missingMgr].filter(Boolean).join("\n") })}>{t("si.addMgr")}</button></p>
        )}
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {msg && <p className="set-hint ok">{msg}</p>}
      <div className="mgr-buttons left ga-mt">
        <button className="sys-refresh" disabled={busy || !dirty} onClick={save}>{busy ? t("common.working") : t("si.save")}</button>
        <button className="copy-btn" disabled={busy || !dirty} onClick={load}>{t("common.cancel")}</button>
      </div>
    </>
  );
}

function TokensCard({ ctx }) {
  const { t, call } = ctx;
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState(null);
  const [made, setMade] = useState(null);
  const load = useCallback(async () => { try { setList((await call("/grism/task/get_api_tokens")).tokens); } catch (e) { setErr(e.message); } }, [call]);
  useEffect(() => { load(); }, [load]);
  const create = async () => {
    setErr("");
    try {
      const r = await call("/grism/task/create_api_token", { method: "POST", body: { name: form.name.trim(), priv: Number(form.priv),
        expires_days: Number(form.days) || 0, hosts: A.splitList(form.hosts) } });
      setMade(r); setForm(null); load();
    } catch (e) { setErr(e.message); }
  };
  const del = async (name) => { try { await call("/grism/task/delete_api_token", { method: "POST", body: { name } }); load(); } catch (e) { setErr(e.message); } };
  return (
    <div className="sys-card ga-mt2">
      <div className="sys-card-title">{t("tok.title")}
        {!form && <button className="copy-btn ga-ml-auto" onClick={() => { setMade(null); setForm({ name: "", priv: 1, days: 0, hosts: "" }); }}>＋ {t("tok.new")}</button>}</div>
      <p className="set-hint">{t("tok.lead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {made && <div className="ga-result ok"><b>{t("tok.made", { name: made.name })}</b> <code className="mono ga-token">{made.token}</code>
        <button className="copy-btn" onClick={() => navigator.clipboard?.writeText(made.token)}>{t("common.copy")}</button></div>}
      {form && (
        <div className="mgr-row2 ga-mt">
          <label className="ml"><span>{t("tok.name")}</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="ml"><span>{t("tok.level")}</span><select value={form.priv} onChange={(e) => setForm({ ...form, priv: e.target.value })}>
            {[1, 5, 10].map((p) => <option key={p} value={p}>{t("role." + A.roleOf(p))}</option>)}</select></label>
          <label className="ml"><span>{t("tok.days")}</span><input type="number" min={0} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></label>
          <label className="ml"><span>{t("tok.hosts")}</span><input value={form.hosts} placeholder="192.168.1.56" onChange={(e) => setForm({ ...form, hosts: e.target.value })} /></label>
          <div className="mgr-buttons"><button className="copy-btn" onClick={() => setForm(null)}>{t("common.cancel")}</button>
            <button className="sys-refresh" disabled={!form.name.trim()} onClick={create}>{t("tok.create")}</button></div>
        </div>
      )}
      {list && (list.length === 0 ? <p className="mgr-dim">{t("tok.none")}</p> : (
        <table className="acct-table mgr-table ga-mt">
          <thead><tr><th>{t("tok.name")}</th><th>{t("tok.level")}</th><th>{t("tok.hosts")}</th><th>{t("tok.expires")}</th><th>{t("tok.used")}</th><th /></tr></thead>
          <tbody>{list.map((k) => (
            <tr key={k.name}><td className="mono">{k.name}</td><td>{t("role." + A.roleOf(k.priv))}</td><td className="mono">{(k.hosts || []).join(", ") || t("tok.anyHost")}</td>
              <td className="mono">{k.expires ? A.fmtTime(k.expires) : t("tok.never")}</td>
              <td className="mono mgr-dim">{k.last_used ? A.fmtTime(k.last_used) + " · " + (k.last_from || "") : "–"}</td>
              <td className="mgr-act"><button className="copy-btn" onClick={() => del(k.name)}>{t("common.delete")}</button></td></tr>
          ))}</tbody>
        </table>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ backup, restore, factory reset */
function BackupView({ ctx }) {
  const { t, call, loadRunning } = ctx;
  const [busy, setBusy] = useState("");
  const [made, setMade] = useState(null);
  const [err, setErr] = useState("");
  const [file, setFile] = useState(null);
  const [prog, setProg] = useState(null);
  const [staged, setStaged] = useState(null);
  const [done, setDone] = useState(null);
  const [ask, setAsk] = useState("");               // restore | reset
  const [keepMgmt, setKeepMgmt] = useState(true);
  useEffect(() => { call("/grisma/backup/staged").then((r) => setStaged(r.staged)).catch(() => {}); }, [call]);
  const make = async () => {
    setBusy("make"); setErr("");
    try { setMade(await call("/grism/task/backup", { method: "POST" })); } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const upload = async () => {
    setBusy("up"); setErr(""); setDone(null); setProg(0);
    try { setStaged(await xhrUpload("/grisma/backup/upload?filename=" + encodeURIComponent(file.name), file, setProg)); }
    catch (e) { setErr(e.message); } finally { setBusy(""); setProg(null); }
  };
  const restore = async () => {
    setBusy("restore"); setErr("");
    try { setDone(await call("/grisma/backup/restore", { method: "POST", body: {} })); setStaged(null); setAsk(""); loadRunning(); }
    catch (e) { setErr(e.message); setAsk(""); } finally { setBusy(""); }
  };
  const discard = async () => { await call("/grisma/backup/discard", { method: "POST", body: {} }).catch(() => {}); setStaged(null); };
  const reset = async () => {
    setBusy("reset"); setErr("");
    try {
      await call("/grisma/factory_reset", { method: "POST", body: { confirm: "factory reset", keep_mgmt: keepMgmt } });
      setAsk("resetDone");
      setTimeout(() => location.reload(), 4000);
    } catch (e) { setErr(e.message); setAsk(""); } finally { setBusy(""); }
  };
  const st = staged;
  return (
    <>
      {err && <p className="set-hint err">{err}</p>}
      <div className="sys-card">
        <div className="sys-card-title">{t("bk.title")}</div>
        <p className="set-hint">{t("bk.lead")}</p>
        <div className="mgr-buttons left">
          <button className="sys-refresh" disabled={!!busy} onClick={make}>{busy === "make" ? t("common.working") : t("bk.make")}</button>
          {made && <a className="copy-btn" href={apiUrl("/grism/task/download_backup")}>{t("bk.download", { n: (made.files || []).length, size: A.fmtBytes(made.size) })}</a>}
        </div>
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">{t("rs.title")}</div>
        <p className="set-hint">{t("rs.lead")}</p>
        {!st && (
          <div className="ga-si-test">
            <input type="file" accept=".tgz,.tar.gz,application/gzip" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <button className="copy-btn" disabled={!file || !!busy} onClick={upload}>{busy === "up" ? t("common.working") : t("rs.upload")}</button>
            {prog != null && <span className="ga-prog"><i style={{ width: Math.round(prog * 100) + "%" }} /></span>}
          </div>
        )}
        {st && (
          <div className="ga-staged">
            <dl className="mgr-kv">
              <dt>{t("rs.file")}</dt><dd>{st.filename} <span className="mgr-dim">· {st.kind === "go" ? t("rs.kindGo") : t("rs.kindAgent")}</span></dd>
              {st.from?.model && <><dt>{t("rs.from")}</dt><dd>{st.from.model} {st.from.serial} · {st.from.firmware}{st.from.created ? " · " + A.fmtTime(st.from.created) : ""}</dd></>}
              <dt>{t("rs.accounts")}</dt><dd>{(st.accounts || []).join(", ") || "–"}
                {st.accounts_added?.length ? <div className="mgr-dim">{t("rs.added", { n: st.accounts_added.join(", ") })}</div> : null}
                {st.accounts_removed?.length ? <div className="mgr-bad">{t("rs.removed", { n: st.accounts_removed.join(", ") })}</div> : null}</dd>
              <dt>{t("rs.saved")}</dt><dd>{st.snapshots?.length || 0}{st.snapshots_removed?.length ? <span className="mgr-bad"> · {t("rs.removed", { n: st.snapshots_removed.join(", ") })}</span> : null}</dd>
              <dt>{t("rs.config")}</dt><dd>{st.config ? (st.config_same ? t("rs.configSame") : t("ov.rulesSum", { blocks: st.config.rules_blocks, rules: st.config.rules }) + " · " + t("hist.fo", { f: st.config.filters, o: st.config.outputs })) : "–"}</dd>
              {st.ignored?.length ? <><dt>{t("rs.ignored")}</dt><dd className="mono mgr-dim">{st.ignored.join(", ")}</dd></> : null}
            </dl>
            {!st.same_model && <p className="set-hint warn">{t("rs.otherModel", { a: st.from?.model, b: st.model_here })}</p>}
            {st.kind === "go" && <p className="set-hint">{t("rs.goNote")}</p>}
            <div className="mgr-buttons left">
              <button className="sys-refresh" disabled={!!busy} onClick={() => setAsk("restore")}>{t("rs.restore")}</button>
              <button className="copy-btn" disabled={!!busy} onClick={discard}>{t("common.cancel")}</button>
            </div>
          </div>
        )}
        {done && <div className="ga-result ok"><b>{t("rs.done")}</b> {done.done.join("; ")}</div>}
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">{t("fr.title")}</div>
        <p className="set-hint">{t("fr.lead")}</p>
        <label className="ga-check"><input type="checkbox" checked={keepMgmt} onChange={(e) => setKeepMgmt(e.target.checked)} /> {t("fr.keepMgmt")}</label>
        <div className="mgr-buttons left"><button className="copy-btn ga-danger" disabled={!!busy} onClick={() => setAsk("reset")}>{t("fr.do")}</button></div>
      </div>
      {ask === "restore" && <ConfirmDialog ctx={ctx} title={t("rs.restore")} text={t("rs.ask")} action={t("rs.restore")} warn run={restore} onClose={() => setAsk("")} onDone={() => {}} />}
      {ask === "reset" && <ConfirmDialog ctx={ctx} title={t("fr.title")} text={keepMgmt ? t("fr.ask") : t("fr.askMgmt")} action={t("fr.do")} warn run={reset} onClose={() => setAsk("")} onDone={() => {}} />}
      {ask === "resetDone" && <div className="ga-overlay"><div className="ga-overlay-box"><b>{t("fr.done")}</b><p className="mgr-dim">{t("fr.signInAgain")}</p></div></div>}
    </>
  );
}

/* ------------------------------------------------------------------ reboot and shut down */
/* 系統 › 設定 › 重新開機/關機 (the user, 2026-12-16: GRISM-A好像沒有做關機跟重開機的功能?). The agent refuses while a
   commit or the management address waits for its confirmation, or an update runs (409, in words). */
function PowerView({ ctx }) {
  const { t, call, caps } = ctx;
  const [sys, setSys] = useState(null);
  const [ask, setAsk] = useState("");               // reboot | halt
  const [wait, setWait] = useState(null);           // {since, bootAt, gone, ok, timeout}
  const [halted, setHalted] = useState(false);
  const load = useCallback(() => call("/grism/task/get_system_status").then(setSys).catch(() => {}), [call]);
  useEffect(() => { load(); }, [load]);
  const away = !!wait || halted;
  useInterval(load, 10000, !away);
  useEffect(() => { signOutHold.on = away; return () => { signOutHold.on = false; }; }, [away]);
  const asking = useRef(false);                     // a switch that is down answers slowly: one question at a time
  const step = async () => {
    if (asking.current) return;
    asking.current = true;
    const w = await A.rebootStep(wait, Date.now());
    asking.current = false;
    setWait(w);
    if (w.ok) setTimeout(() => location.reload(), 2500);
  };
  useInterval(step, 3000, !!wait && !wait.ok && !wait.timeout);
  const reboot = async () => {
    let bootAt = null;
    try { bootAt = A.bootTime(await call("/grism/task/get_system_status"), Date.now()); } catch { /* known by its sign-in then */ }
    await call("/grism/task/reboot", { method: "POST", body: {} });
    setAsk(""); setWait({ since: Date.now(), bootAt });
  };
  const halt = async () => { await call("/grism/task/halt", { method: "POST", body: {} }); setAsk(""); setHalted(true); };
  const old = caps && !caps.features?.power;        // an agent before 0.27.0, opened with a newer page
  return (
    <>
      {old && <p className="set-hint warn">{t("pw.old")}</p>}
      <div className="sys-card">
        <div className="sys-card-title">{t("pw.reboot")}<span className="sys-card-metric">{sys ? t("pw.up", { up: sys.uptime }) : ""}</span></div>
        <p className="set-hint">{t("pw.rebootLead")}</p>
        <div className="mgr-buttons left"><button className="copy-btn ga-danger" disabled={old || away} onClick={() => setAsk("reboot")}>{t("pw.reboot")}</button></div>
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">{t("pw.halt")}</div>
        <p className="set-hint">{t("pw.haltLead")}</p>
        <div className="mgr-buttons left"><button className="copy-btn ga-danger" disabled={old || away} onClick={() => setAsk("halt")}>{t("pw.halt")}</button></div>
      </div>
      {ask === "reboot" && <ConfirmDialog ctx={ctx} title={t("pw.reboot")} text={t("pw.askReboot")} action={t("pw.reboot")} warn run={reboot} onClose={() => setAsk("")} onDone={() => {}} />}
      {ask === "halt" && <ConfirmDialog ctx={ctx} title={t("pw.halt")} text={t("pw.askHalt")} action={t("pw.halt")} warn run={halt} onClose={() => setAsk("")} onDone={() => {}} />}
      {wait && (
        <div className="ga-overlay"><div className="ga-overlay-box">
          <b>{wait.ok ? t("pw.back") : wait.timeout ? t("pw.timeout") : t("pw.waiting")}</b>
          <p className="mgr-dim">{wait.ok ? t("fw.signInAgain") : wait.timeout ? t("pw.timeoutHint") : wait.gone ? t("pw.gone") : t("pw.going")}</p>
          {wait.timeout && <button className="sys-refresh" onClick={() => location.reload()}>{t("fw.reload")}</button>}
        </div></div>
      )}
      {halted && <div className="ga-overlay"><div className="ga-overlay-box"><b>{t("pw.halting")}</b><p className="mgr-dim">{t("pw.haltingHint")}</p></div></div>}
    </>
  );
}

/* ------------------------------------------------------------------ firmware update */
function FirmwareView({ ctx }) {
  const { t, call } = ctx;
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const [file, setFile] = useState(null);
  const [prog, setProg] = useState(null);
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState("");               // install | rollback
  const [wait, setWait] = useState(null);           // {to, since, gone, msg}
  const load = useCallback(async () => {
    try { setSt(await call("/grisma/firmware")); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { signOutHold.on = !!wait; return () => { signOutHold.on = false; }; }, [wait]);
  // waiting for the agent to come back as the version asked for: get_version answers without a session
  useInterval(async () => {
    if (!wait) return;
    if (wait.goback) { setWait(await A.fwGoBackStep(wait, Date.now())); return; }
    try {
      const r = await fetch("/grism/task/get_version", { cache: "no-store" });
      const v = (await r.text()).split("\n")[0].trim();
      if (!r.ok) throw new Error();
      if (v === wait.to) { setWait({ ...wait, ok: true }); setTimeout(() => location.reload(), 2500); }
      else if (wait.gone && Date.now() - wait.since > 15000) { setWait({ ...wait, back: v }); }
    } catch { if (!wait.gone) setWait({ ...wait, gone: true }); }
    if (Date.now() - wait.since > 240000) setWait({ ...wait, timeout: true });
  }, wait?.goback ? 3000 : 2000, !!wait && !wait.ok && !wait.back && !wait.timeout);
  const upload = async () => {
    setBusy("up"); setErr(""); setProg(0);
    try { await xhrUpload("/grisma/firmware/upload?filename=" + encodeURIComponent(file.name), file, setProg); await load(); }
    catch (e) { setErr(e.message); } finally { setBusy(""); setProg(null); }
  };
  const go = async () => {
    setBusy(ask); setErr("");
    try {
      const goback = ask === "goback";
      const r = await call("/grisma/firmware/" + (goback ? "install" : ask), { method: "POST", body: goback ? { goback: true } : {} });
      setAsk("");
      setWait({ to: r.to, from: r.from, since: Date.now(), what: ask, goback });
    } catch (e) { setErr(e.message); setAsk(""); throw e; } finally { setBusy(""); }
  };
  const discard = async () => { await call("/grisma/firmware/discard", { method: "POST", body: {} }).catch(() => {}); load(); };
  if (!st) return err ? <p className="set-hint err">{err}</p> : <p className="mgr-dim">{t("app.loading")}</p>;
  const last = st.state;
  return (
    <>
      {err && <p className="set-hint err">{err}</p>}
      <div className="sys-card">
        <div className="sys-card-title">{t("fw.current")}</div>
        <dl className="mgr-kv">
          <dt>{t("fw.version")}</dt><dd className="mono">{st.current.version} <span className="mgr-dim">({st.current.revision})</span></dd>
          {st.current.agent && <><dt>{t("fw.agent")}</dt><dd className="mono">{st.current.agent}</dd></>}
          <dt>{t("fw.arch")}</dt><dd className="mono">{st.arch}</dd>
          <dt>{t("fw.previous")}</dt><dd className="mono">{st.previous ? `${st.previous.version} (${st.previous.revision})` : t("fw.noPrevious")}
            {st.previous && <button className="copy-btn ga-ml" disabled={!!busy || !!wait} onClick={() => setAsk("rollback")}>{t("fw.rollback", { v: st.previous.version })}</button>}</dd>
          {last && <><dt>{t("fw.last")}</dt><dd>{t(last.action === "rollback" ? "fw.lastRollback" : last.action === "goback" ? "fw.lastGoBack" : "fw.lastInstall", { from: last.from, to: last.to })}
            {" · "}{last.done ? <span className={last.ok ? "mgr-ok" : "mgr-bad"}>{last.ok ? t("fw.ok") : t("fw.failed")}</span> : t("fw.inProgress")}
            <span className="mgr-dim"> · {A.fmtTime(last.ts)} · {last.who}</span></dd></>}
        </dl>
        {st.log && <details className="ga-mt"><summary className="mgr-dim">{t("fw.log")}</summary><pre className="ga-pre mono">{st.log}</pre></details>}
      </div>
      <div className="sys-card ga-mt2">
        <div className="sys-card-title">{t("fw.update")}</div>
        <p className="set-hint">{t("fw.lead")}</p>
        {!st.staged && (
          <div className="ga-si-test">
            <input type="file" accept=".tgz,.tar.gz,application/gzip" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <button className="copy-btn" disabled={!file || !!busy} onClick={upload}>{busy === "up" ? t("common.working") : t("fw.upload")}</button>
            {prog != null && <span className="ga-prog"><i style={{ width: Math.round(prog * 100) + "%" }} /></span>}
          </div>
        )}
        {st.staged && st.staged.kind !== "go" && (
          <div className="ga-staged">
            <dl className="mgr-kv">
              <dt>{t("fw.package")}</dt><dd className="mono">{st.staged.name}
                {st.staged.via === "bridge" && <span className="mgr-dim ga-fw-via"> · {t("fw.viaBridge")}</span>}</dd>
              <dt>{t("fw.version")}</dt><dd className="mono">{st.staged.version} <span className="mgr-dim">({st.staged.revision})</span>
                {st.staged.version === st.current.version ? <span className="mgr-dim"> · {t("fw.same")}</span> : null}</dd>
              <dt>{t("fw.size")}</dt><dd className="mono">{A.fmtBytes(st.staged.size)} · sha256 {String(st.staged.sha256).slice(0, 16)}…</dd>
            </dl>
            <div className="mgr-buttons left">
              <button className="sys-refresh" disabled={!!busy || !!wait} onClick={() => setAsk("install")}>{t("fw.install")}</button>
              <button className="copy-btn" disabled={!!busy || !!wait} onClick={discard}>{t("common.cancel")}</button>
            </div>
          </div>
        )}
        {st.staged?.kind === "go" && (
          <div className="ga-staged ga-fw-go">
            <p className="set-hint warn"><b>{t("fw.go.title", { v: st.staged.version })}</b></p>
            <p className="set-hint">{t("fw.go.what", { v: st.staged.version })}</p>
            <dl className="mgr-kv">
              <dt>{t("fw.version")}</dt><dd className="mono">{st.staged.version} <span className="mgr-dim">({t("fw.go.kind")})</span></dd>
              <dt>{t("fw.size")}</dt><dd className="mono">{A.fmtBytes(st.staged.size)} · sha256 {String(st.staged.sha256).slice(0, 16)}…</dd>
            </dl>
            <div className="mgr-buttons left">
              <button className="sys-refresh ga-danger" disabled={!!busy || !!wait} onClick={() => setAsk("goback")}>{t("fw.go.button", { v: st.staged.version })}</button>
              <button className="copy-btn" disabled={!!busy || !!wait} onClick={discard}>{t("common.cancel")}</button>
            </div>
          </div>
        )}
      </div>
      {ask === "goback" && <GoBackDialog ctx={ctx} v={st.staged?.version} run={go} onClose={() => setAsk("")} />}
      {ask && ask !== "goback" && <ConfirmDialog ctx={ctx} title={ask === "install" ? t("fw.install") : t("fw.rollback", { v: st.previous?.version })} warn
        text={ask === "install" ? t("fw.askInstall", { v: st.staged?.version }) : t("fw.askRollback", { v: st.previous?.version })}
        action={ask === "install" ? t("fw.install") : t("fw.rollbackShort")} run={go} onClose={() => setAsk("")} onDone={() => {}} />}
      {wait?.goback && (
        <div className="ga-overlay"><div className="ga-overlay-box ga-fw-goback">
          <b>{t(A.fwGoBackText(wait).title, { v: wait.to, back: wait.back })}</b>
          <p className="mgr-dim">{t(A.fwGoBackText(wait).hint, { v: wait.to })}</p>
          {(wait.ok || wait.back || wait.timeout || (wait.gone && Date.now() - wait.since > 480000)) &&
            <button className="sys-refresh" onClick={() => location.reload()}>{t("fw.reload")}</button>}
        </div></div>
      )}
      {wait && !wait.goback && (
        <div className="ga-overlay"><div className="ga-overlay-box">
          <b>{wait.ok ? t("fw.waitOk", { v: wait.to }) : wait.back ? t("fw.waitBack", { v: wait.back }) : wait.timeout ? t("fw.waitTimeout") : t("fw.waiting", { v: wait.to })}</b>
          <p className="mgr-dim">{wait.ok ? t("fw.signInAgain") : wait.back || wait.timeout ? t("fw.seeLog") : wait.gone ? t("fw.restarting") : t("fw.installing")}</p>
          {(wait.back || wait.timeout) && <button className="sys-refresh" onClick={() => location.reload()}>{t("fw.reload")}</button>}
        </div></div>
      )}
    </>
  );
}
