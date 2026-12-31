/* ============================================================
   GRISM Manager — the pages: sign-in, the node list, a node's detail, events,
   accounts, audit and settings. Every node's own pages are its Studio, opened
   through the manager at /n/<id>/grism-studio/.
   ============================================================ */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtBytes, fmtSpeed, fmtUptime } from "../grism-core.js";
import { STUDIO_VERSION } from "../i18n.js";
import { makeMT } from "./manager-i18n.js";
import { PageFooter } from "../PageFooter.jsx";
import * as M from "./mgr-core.js";
import { BypassView } from "./Bypass.jsx";
import { NoticeBell, NoticesView } from "./Notices.jsx";
import { ProposalsView } from "./Proposals.jsx";
import { Workspace } from "./Workspace.jsx";
import { useSharedLook } from "../beside.js";
import { FIELD, SettingsSearch, seekSetting } from "../SettingsSearch.jsx";
import { settingText } from "../settings-index.js";
import { cardsOf, MGR_SECTIONS, MGR_SETTINGS } from "./mgr-settings-index.js";

const PREFS_KEY = "grism-studio-prefs";     // the Studio's: one choice of language and theme for both
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; } };
const writePrefs = (p) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...p })); } catch { /* private mode */ } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class ApiError extends Error {
  constructor(status, body) {
    super(M.errorText(body, status));
    this.status = status;
    this.body = body;
    this.code = M.errorCode(body);
  }
}

/* The manager's API. A call the page makes on its own (the five-second
   refresh) says so, so it does not count as the user being active. */
async function api(path, { method = "GET", body, background = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (background) headers["X-GM-Background"] = "1";
  const res = await fetch(path, { method, headers, credentials: "same-origin",
                                  body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { detail: text }; }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export default function Manager() {
  const [lang, setLang] = useState(() => readPrefs().lang ?? "zh-TW");
  const [theme, setTheme] = useState(() => readPrefs().theme ?? "light");
  const t = useMemo(() => makeMT(lang), [lang]);
  const [me, setMe] = useState(undefined);          // undefined: asking; null: signed out
  const [notice, setNotice] = useState("");
  const [tab, setTab_] = useState("nodes");
  const [go, setGo] = useState(null);               // where the bell sent the reader: {tab, node | sec | hash + q, at}
  const setTab = useCallback((x) => { setGo(null); setTab_(x); }, []);
  const [list, setList] = useState(true);           // the 節點 page: its list, or the Studios opened from it
  const goTo = useCallback((g) => { setGo({ ...g, at: Date.now() }); setTab_(g.tab); if (g.tab === "nodes") setList(true); }, []);
  // the plugins installed: each running one with a page gets a tab of its own
  const [plugins, setPlugins] = useState([]);
  // the manager's own optional parts (0.46.0): {bypass: on}. Their pages are among the settings, there while the part is on
  const [parts, setParts] = useState(null);
  const loadPlugins = useCallback(() => api("/api/v1/plugins", { background: true }).then((r) => { setPlugins(r.plugins || []); setParts(r.parts || {}); }).catch(() => {}), []);
  useEffect(() => { if (me && !me.must_change) loadPlugins(); else { setPlugins([]); setParts(null); } }, [me, loadPlugins]);
  useEffect(() => { if (tab === "bypass" && parts && !parts.bypass) setTab("settings"); }, [tab, parts, setTab]);
  useEffect(() => { if (tab.startsWith("px:") && !plugins.some((p) => "px:" + p.name === tab && p.running)) setTab("nodes"); }, [plugins, tab, setTab]);

  useEffect(() => { api("/api/v1/me").then(setMe).catch(() => setMe(null)); }, []);
  const [ver, setVer] = useState(null);             // the manager's own version, for the foot of the page
  useEffect(() => { if (me) api("/api/v1/version").then(setVer).catch(() => {}); }, [me]);
  useEffect(() => { document.documentElement.lang = lang === "zh-TW" ? "zh-Hant" : "en"; writePrefs({ lang }); }, [lang]);
  useEffect(() => { writePrefs({ theme }); }, [theme]);
  useSharedLook(PREFS_KEY, setLang, setTheme);
  useEffect(() => { document.title = t("app.title"); }, [t]);

  /* The Studios open on the 節點 page. They stay open while another page is on screen, and a reload of the browser finds
     the same nodes; how many are shown at once is remembered like the theme. */
  const [panes, setPanes] = useState(() => { try { return M.mwRead(sessionStorage.getItem("gm-panes")); } catch { return M.mwEmpty(); } });
  const [want, setWant_] = useState(() => ([1, 2, 4].includes(readPrefs().mwHow) ? readPrefs().mwHow : 1));
  const setWant = useCallback((n) => { setWant_(n); writePrefs({ mwHow: n }); }, []);
  const [swap, setSwap] = useState(null);           // a fifth node, while it is asked whose place it takes
  const toList = useCallback(() => setList(true), []), toPanes = useCallback(() => setList(false), []);
  useEffect(() => { try { if (JSON.parse(sessionStorage.getItem("gm-panes") || "{}").here) setList(false); } catch { /* none */ } }, []);
  useEffect(() => {
    try { sessionStorage.setItem("gm-panes", JSON.stringify({ slots: panes.slots, cur: panes.cur, here: !list && tab === "nodes" })); } catch { /* private mode */ }
  }, [panes, tab, list]);
  const openPane = useCallback((id) => {
    if (panes.open.length >= M.MW_MAX && !panes.open.some((o) => o.id === id)) { setSwap(id); return; }
    setPanes((s) => M.mwOpen(s, id, places.current)); setTab("nodes"); setList(false);
  }, [panes, setTab]);
  const inPanes = tab === "nodes" && !list && panes.open.length > 0;
  const places = useRef(4), panesLeft = useRef(null), [askOut, setAskOut] = useState(null);

  const lost = useCallback((why) => { setMe(null); setNotice(why); }, []);
  const call = useCallback(async (path, opts) => {
    try { return await api(path, opts); } catch (e) {
      if (e.status === 401) lost(t("login.expired"));
      throw e;
    }
  }, [lost, t]);
  // how many nodes the image library has a newer release for: a mark on 設定 and on its 韌體 page (manager 0.23.0; the
  // user, 2026-12-16: manager 設定 更新節點這邊如果出現新的版本 要稍微提示一下), asked once a minute and after each change there
  const [updates, setUpdates] = useState(0);
  const isAdmin = !!me && !me.must_change && me.priv >= 15;
  const loadUpdates = useCallback(() => api("/api/v1/summary", { background: true }).then((r) => setUpdates(Number(r.updates) || 0)).catch(() => {}), []);
  useEffect(() => {
    if (!isAdmin) { setUpdates(0); return undefined; }
    loadUpdates();
    const h = setInterval(() => { if (!document.hidden) loadUpdates(); }, 60000);
    return () => clearInterval(h);
  }, [isAdmin, loadUpdates]);
  // what AI tools proposed (manager 0.39.0): the page is there while one may propose or something is still open, with how many wait for somebody
  const [ai, setAi] = useState({ on: false, waiting: 0 });
  const canDecide = !!me && !me.must_change && me.priv >= 5;
  const loadAi = useCallback(() => api("/api/v1/proposals?brief=1", { background: true }).then((r) => setAi({ on: !!r.on, waiting: Number(r.waiting) || 0 })).catch(() => {}), []);
  useEffect(() => {
    if (!canDecide) { setAi({ on: false, waiting: 0 }); return undefined; }
    loadAi();
    const h = setInterval(() => { if (!document.hidden) loadAi(); }, 10000);
    return () => clearInterval(h);
  }, [canDecide, loadAi]);
  const logout = useCallback(async (sure) => {
    const left = panesLeft.current?.() ?? [];
    if (left.length && sure !== true) { setAskOut(left); return; }
    setAskOut(null);
    try { await api("/api/v1/logout", { method: "POST" }); } catch { /* signed out either way */ }
    setPanes(M.mwEmpty()); setList(true); setSwap(null); setMe(null); setNotice(t("login.signedOut")); setTab("nodes");
  }, [t, setTab]);
  // signed out of in a pane: the session is the manager's, and may have ended by itself
  const paneOut = useCallback(() => { api("/api/v1/me", { background: true }).then(() => logout()).catch((e) => { if (e.status === 401) lost(t("login.expired")); }); }, [logout, lost, t]);

  const admin = me && me.priv >= 15;
  const L = lang === "zh-TW" ? "zh" : "en";
  // the plugins' own pages sit in a frame of the bar, with no title and no fold (the user, 2026-12-09: 把外掛文字
  // 跟收合拿掉 留著框架就好; it was titled 外掛 and folded since 2026-12-04); managing the plugins, the firmware,
  // the backups and the accounts are pages of 設定 (2026-12-04: 幫我把韌體 備分 帳號 也放到設定裡面), the files too
  // since 2026-12-16 (檔案管理放到設定裡面) -- which every level may open, so the row of pages is not only an administrator's
  // one whose manifest says `in: settings` has its page among the settings' instead (0.46.1; 過濾清單配送 啟用後也放入設定裡面)
  const pluginPages = plugins.filter((p) => p.running && p.tab && (me?.priv || 0) >= (p.tab.priv || 1));
  const pageOf = (p) => ["px:" + p.name, p.tab.priv || 1, p.tab.label];
  const pluginTabs = pluginPages.filter((p) => p.tab.in !== "settings").map(pageOf), settingTabs = pluginPages.filter((p) => p.tab.in === "settings").map(pageOf);
  const TABS_BEFORE = [["nodes", 1], ["traffic", 1]];
  const TABS_AFTER = [["host", 1], ["events", 1], ...(canDecide && (ai.on || ai.waiting > 0 || tab === "proposals") ? [["proposals", 5]] : []), ["audit", 15], ["settings", 1]];
  const SETTINGS_PAGES = [["settings", 1, "tab.general"], ["notices", 10], ["plugins", 15], ["firmware", 15], ["backups", 15], ["files", 1], ...settingTabs, ...(parts?.bypass ? [["bypass", 10]] : []), ["accounts", 15]]
    .filter(([, p]) => (me?.priv || 0) >= p);
  const inSettings = SETTINGS_PAGES.some(([id]) => id === tab);
  // 設定 opens on the page it was left on, as a GRISM's sections do; a click on it there changes nothing
  const lastSet = useRef("settings");
  useEffect(() => { if (inSettings) lastSet.current = tab; }, [inSettings, tab]);
  /* the settings' search (2.462.0), the same panel a GRISM's settings have, over every page of 設定 */
  const mainRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [setQ, setSetQ] = useState("");
  const [seek, setSeek] = useState(null);                        // {s, t, key}: the card or field being gone to
  const [seekMiss, setSeekMiss] = useState("");
  const needs = useMemo(() => ({ admin: (me?.priv || 0) >= 15, config: (me?.priv || 0) >= 10, bypass: (me?.priv || 0) >= 10 && !!parts?.bypass, "px:filterlist": plugins.some((p) => p.name === "filterlist" && p.running) }), [me, parts, plugins]);
  useEffect(() => {
    if (!inSettings) { setSearchOpen(false); return undefined; }
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inSettings]);
  const jumps = inSettings ? cardsOf(tab, needs) : [];
  useEffect(() => {
    if (!seek || seek.s !== tab || !mainRef.current) return undefined;
    return seekSetting(mainRef.current, seek, t, () => setSeekMiss(settingText(seek.t, t)),
      { heads: ".sys-card .sys-card-title, .mgr-toolbar > .mgr-h3", card: ".sys-card, .mgr-pane", fields: FIELD + ", h4, .nt-item", smooth: seek.smooth });
  }, [seek, tab, t]);
  // a feature's page asking for a card of the settings: {gm: "settings", s: the page, t: the card's title, key: a field of it}
  useEffect(() => {
    const on = (e) => { const x = M.settingsAsked(e, window.location.origin, MGR_SETTINGS); if (x) { setSeekMiss(""); setTab(x.s); setSeek(x); } };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [setTab]);
  useEffect(() => { if (!seekMiss) return undefined; const h = setTimeout(() => setSeekMiss(""), 6000); return () => clearTimeout(h); }, [seekMiss]);
  const navBtn = ([id, , label]) => (
    <button key={id} className={"ws-btn" + (tab === id || (id === "settings" && inSettings) ? " on" : "")} aria-current={tab === id || (id === "settings" && inSettings) ? "true" : undefined}
      onClick={() => { if (id === "nodes" && tab === "nodes") setList(true); if (id !== "settings") setTab(id); else if (!inSettings) setTab(SETTINGS_PAGES.some(([x]) => x === lastSet.current) ? lastSet.current : "settings"); }}>
      {label ? (label[L] || label.en) : t("tab." + id)}
      {id === "settings" && updates > 0 && <i className="mgr-newdot" title={t("fw.newTip").replace("{n}", updates)} />}
      {id === "proposals" && ai.waiting > 0 && <span className="tab-badge" title={t("pp.tip").replace("{n}", ai.waiting)}>{ai.waiting}</span>}</button>
  );

  return (
    <div className={"gs-root mgr" + (theme === "light" ? " light" : "")}>
      {me === undefined ? <div className="mgr-center mgr-dim">{t("app.loading")}</div>
        : me === null ? <LoginView t={t} notice={notice} onDone={(u) => { setNotice(""); setMe(u); }} />
        : me.must_change ? (
          <div className="mgr-center">
            <div className="mgr-login">
              <Brand />
              <h2 className="mgr-h2">{t("pw.mustTitle")}</h2>
              <p className="mgr-dim">{t("pw.mustBody")}</p>
              <PasswordForm t={t} call={call} me={me} onDone={setMe} />
              <button className="mgr-link" onClick={logout}>{t("menu.logout")}</button>
            </div>
          </div>
        ) : (
          <>
            {/* The two rows a GRISM's own bar has (2.463.0; the user, 2026-12-24: manager最上層跟第二層的選單 可以做得跟GRISM一樣嗎): the pages in one
                frame, and under it, for 設定, its pages. A plugin's page brings its second row itself. */}
            <header className={"topbar mgr-top top-main" + (inSettings || tab === "nodes" || tab.startsWith("px:") ? "" : " alone")}>
              <Brand onClick={() => { setTab("nodes"); setList(true); }} />
              <nav className="ws-switch mgr-switch" aria-label={t("nav.main")}>
                {TABS_BEFORE.filter(([, p]) => me.priv >= p).map(navBtn)}
                {pluginTabs.length > 0 && (
                  <div className="mgr-navgroup" role="group" aria-label={t("tab.plugins")}>{pluginTabs.map(navBtn)}</div>
                )}
                {TABS_AFTER.filter(([, p]) => me.priv >= p).map(navBtn)}
              </nav>
              <span className="mgr-spacer" />
              <NoticeBell t={t} L={L} call={call} me={me} onGo={goTo} running={(x) => !!parts?.[x] || pluginTabs.some(([id]) => id === "px:" + x)} />
              <UserMenu t={t} me={me} call={call} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme}
                onLogout={logout} onMe={setMe} />
            </header>
            {inSettings && (
              <div className="subbar">
                <nav className="tabs ws-tabs" aria-label={t("tab.settings")}>
                  {SETTINGS_PAGES.map(([id, , key]) => (
                    <button key={id} type="button" className={"tab" + (tab === id ? " on" : "")} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{key && typeof key === "object" ? key[L] || key.en : t(key || "tab." + id)}
                      {id === "firmware" && updates > 0 && <span className="tab-badge" title={t("fw.newTip").replace("{n}", updates)}>{updates}</span>}</button>
                  ))}
                  <span className="tab-divider" aria-hidden="true" />
                  <button type="button" className="tab tab-search" title={t("ssrch.tip")} onClick={() => setSearchOpen(true)}><span aria-hidden="true">⌕</span> {t("ssrch.btn")}</button>
                </nav>
              </div>
            )}
            {(tab === "nodes" || panes.open.length > 0) && <Workspace t={t} call={call} here={tab === "nodes"} list={list} onList={toList} onPanes={toPanes} onOpen={openPane} swap={swap} setSwap={setSwap} s={panes} setS={setPanes} want={want} setWant={setWant} places={places} left={panesLeft} onSession={paneOut} Modal={Modal} />}
            {askOut && (
              <Modal title={t("mw.ask.out")} onClose={() => setAskOut(null)} warn>
                <p className="modal-body">{t("mw.left.out").replace("{x}", askOut.join("、"))}</p>
                <div className="mgr-buttons">
                  <button className="copy-btn" onClick={() => setAskOut(null)}>{t("common.cancel")}</button>
                  <button className="del" onClick={() => logout(true)}>{t("menu.logout")}</button>
                </div>
              </Modal>
            )}
            <main ref={mainRef} hidden={inPanes} className={"mgr-main" + (tab.startsWith("px:") ? " mgr-main-px" : "") + (jumps.length ? " has-jump" : "")}>
              {/* the row a GRISM's settings have over their cards (2.466.0; the user, 2026-12-24: 上排可以提供按鈕直接跳到設定). Drawn from the
                  search's index, not from the cards: it is whole at once and does not push the page down as they load */}
              {jumps.length > 0 && (
                <nav className="set-sticky mgr-jump card-jump" aria-label={t("nav.cards")}>
                  {jumps.map((c) => <button key={c.t} type="button" className="cj-chip" onClick={() => { setSeekMiss(""); setSeek({ s: tab, t: c.t, smooth: true }); }}>{settingText(c.t, t)}</button>)}
                </nav>
              )}
              {tab.startsWith("px:") && <LicenseStrip t={t} L={L} plugin={plugins.find((p) => "px:" + p.name === tab)} admin={admin} onGo={() => { setTab("plugins"); setSeek({ s: "plugins", t: "lic.title" }); }} />}
              {tab.startsWith("px:") && <PluginFrame key={go?.tab === tab ? go.at : tab} name={tab.slice(3)} lang={lang} theme={theme} go={go?.tab === tab ? go : null} place={inSettings ? "settings" : ""} />}
              {searchOpen && inSettings && <SettingsSearch t={t} lang={lang === "zh-TW" ? "zh-TW" : "en"} needs={needs} query={setQ} setQuery={setSetQ} other={makeMT} list={MGR_SETTINGS} sections={MGR_SECTIONS}
                onClose={() => setSearchOpen(false)} onGo={(r, key) => { setSearchOpen(false); setSeekMiss(""); setTab(r.s); if (!r.s.startsWith("px:")) setSeek({ s: r.s, t: r.t, key }); }} />}
              {seekMiss && <div className="set-toast error" role="status">{t("ssrch.miss").replace("{x}", seekMiss)}</div>}
              {tab === "plugins" && admin && <PluginsView t={t} call={call} lang={lang} onChange={loadPlugins} onGo={setTab} />}
              {tab === "notices" && me.priv >= 10 && <NoticesView t={t} L={L} call={call} running={(x) => !!parts?.[x] || plugins.some((p) => p.name === x && p.running)} />}
              {tab === "bypass" && me.priv >= 10 && parts?.bypass && <BypassView t={t} call={call} me={me} onSetIp={() => { setSeekMiss(""); setTab("settings"); setSeek({ s: "settings", t: "set.network", key: "host.mgmt" }); }} />}
              {tab === "nodes" && <NodesView t={t} call={call} me={me} goTab={setTab} go={go} onPane={openPane} active={!inPanes} />}
              {tab === "traffic" && <TrafficView t={t} call={call} me={me} />}
              {tab === "host" && <HostView t={t} call={call} me={me} />}
              {tab === "files" && <FilesView t={t} call={call} me={me} />}
              {tab === "proposals" && canDecide && <ProposalsView t={t} lang={lang} call={call} onChange={loadAi} />}
              {tab === "events" && <EventsView t={t} call={call} />}
              {tab === "firmware" && admin && <FirmwareView t={t} call={call} onChange={loadUpdates} />}
              {tab === "backups" && admin && <BackupsView t={t} call={call} />}
              {tab === "accounts" && admin && <AccountsView t={t} call={call} me={me} />}
              {tab === "audit" && admin && <AuditView t={t} call={call} />}
              {tab === "settings" && <SettingsView t={t} call={call} me={me} onAi={loadAi} />}
              {!tab.startsWith("px:") && <PageFooter lang={lang} product={(ver?.manager ? "GRISM Manager " + ver.manager + " · " : "") + "GRISM Studio " + STUDIO_VERSION} />}
            </main>
          </>
        )}
    </div>
  );
}

function Brand({ onClick }) {
  return (
    <button className="brand mgr-brand" onClick={onClick} type="button">
      <span className="logo">◇</span><span className="brand-name">GRISM</span><span className="brand-sub">manager</span>
    </button>
  );
}

function Modal({ title, children, onClose, warn }) {
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-scrim mgr-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={"modal mgr-modal" + (warn ? " modal-warn" : "")} role="dialog" aria-modal="true">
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
    try { onDone(await api("/api/v1/login", { method: "POST", body: { username: u.trim(), password: p } })); }
    catch (ex) { setErr(ex.status === 423 ? t("login.locked") : ex.status === 401 ? t("login.bad") : ex.message); }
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

function PasswordForm({ t, call, me, onDone }) {
  const [old, setOld] = useState("");
  const [nw, setNw] = useState("");
  const [again, setAgain] = useState("");
  const [policy, setPolicy] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { call("/api/v1/settings/password-policy").then(setPolicy).catch(() => {}); }, [call]);
  const probs = M.passwordProblems(nw, me.username, policy);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { onDone(await call("/api/v1/me/password", { method: "POST", body: { old, new: nw } })); }
    catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  };
  return (
    <form className="mgr-form" onSubmit={submit}>
      <label className="ml"><span>{t("pw.old")}</span>
        <input type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>
      <label className="ml"><span>{t("pw.new")}</span>
        <input type="password" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></label>
      <label className="ml"><span>{t("pw.again")}</span>
        <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
      {policy && <p className="set-hint">{t("pw.rules").replace("{len}", policy.min_length).replace("{classes}", policy.min_classes)}</p>}
      {nw && probs.length > 0 && <p className="set-hint err">{probs.map((k) => t("pw.prob." + k)).join(" · ")}</p>}
      {again && again !== nw && <p className="set-hint err">{t("pw.mismatch")}</p>}
      {err && <p className="set-hint err">{err}</p>}
      <button className="sys-refresh mgr-wide" disabled={busy || !old || !nw || nw !== again || probs.length > 0}>
        {busy ? t("common.saving") : t("pw.save")}</button>
    </form>
  );
}

function UserMenu({ t, me, call, lang, setLang, theme, setTheme, onLogout, onMe }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  return (
    <div className="mgr-user">
      <button className={"acct-btn" + (open ? " on" : "")} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="acct-avatar" aria-hidden="true">{me.username.slice(0, 1).toUpperCase()}</span>
        <span className="acct-name">{me.username}</span>
        <span className="acct-caret" aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <div className="mgr-menu">
            <div className="mgr-menu-who"><span className="mgr-dim">{t("menu.signedIn")}</span> <b>{me.username}</b>
              <span className="mgr-role">{t("role." + M.roleOf(me.priv))}</span>
              {me.signed_in_by && me.signed_in_by !== "local" && <span className="mgr-role">{M.sourceName(me.signed_in_by)}</span>}</div>
            {(!me.signed_in_by || me.signed_in_by === "local") &&
              <button className="mgr-menu-item" onClick={() => { setOpen(false); setPw(true); }}>{t("menu.password")}</button>}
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
      {pw && (
        <Modal title={t("menu.password")} onClose={() => setPw(false)}>
          <PasswordForm t={t} call={call} me={me} onDone={(u) => { onMe(u); setPw(false); }} />
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ nodes */
function StatusDot({ t, status }) {
  return <span className={"mgr-st " + M.statusTone(status)}><i />{t("st." + (status || "unknown"))}</span>;
}

/* The way into a node's Studio: a tab of this page (0.42.1; the user, 2026-12-31: 可以把節點跟多節點合併成一個頁面嗎 在新分頁開啟拿掉). It is a link all the
   same, so the browser's own ways with one (a click with Ctrl, or the middle button) work. A node that is not online has none, a
   GRISM-A without a Studio of its own its older page. */
function StudioLinks({ t, n, cls, onPane }) {
  const label = t(M.isGrismA(n) ? "node.gaStudio" : "node.open");
  if (M.isGrismA(n) && !M.gaStudioHere(n)) return <a className={cls} href={M.deviceConsoleUrl(n)} target="_blank" rel="noopener noreferrer" title={t(n.web_ui ? "node.gaStudioHint" : "node.consoleHint")}>{t(n.web_ui ? "node.gaStudio" : "node.console")}</a>;
  if (!M.canOpenStudio(n)) return <button className={cls} disabled title={t("node.openOff").replace("{status}", t("st." + (n.state?.status || "unknown")))}>{label}</button>;
  return <a className={cls} data-studio={n.id} href={`/n/${n.id}/grism-studio/`} onClick={(e) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onPane(n.id); } }}>{label}</a>;
}

function NodesView({ t, call, me, goTab, go, onPane, active }) {
  const [nodes, setNodes] = useState(null);
  const [summary, setSummary] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [sort, setSort] = useState({ key: "status", dir: 1 });
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  useEffect(() => { if (go?.node) setOpenId(go.node); }, [go]);
  const load = useCallback(async (background) => {
    try {
      const [n, s] = await Promise.all([call("/api/v1/nodes", { background }), call("/api/v1/summary", { background })]);
      setNodes(n.nodes); setSummary(s); setErr("");
    } catch (e) { if (e.status !== 401) setErr(e.message); }
  }, [call]);
  useEffect(() => {
    if (!active) return undefined;                  // behind the Studios opened from it: kept as it was, asked nothing
    load(false);
    const h = setInterval(() => load(true), 5000);
    return () => clearInterval(h);
  }, [load, active]);
  const list = useMemo(() => M.sortNodes(M.filterNodes(nodes, q, show), sort.key, sort.dir), [nodes, q, show, sort]);
  const c = M.summaryCounts(summary);
  const head = (key, label) => (
    <th className={"mgr-sort" + (sort.key === key ? " on" : "")}
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }))}>
      {label}{sort.key === key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}</th>
  );
  return (
    <div className={"mgr-split" + (openId ? " with-drawer" : "")}>
      <section className="mgr-pane">
        <div className="mgr-cards">
          <Card label={t("sum.nodes")} value={c.total} onClick={() => setShow("all")} />
          <Card label={t("sum.online")} value={c.online} tone={c.online === c.total && c.total ? "ok" : ""} onClick={() => setShow("online")} />
          <Card label={t("sum.problem")} value={c.problem} tone={c.problem ? "bad" : ""} onClick={() => setShow("problems")} />
          <Card label={t("sum.alerts")} value={c.alerts} tone={c.alerts ? "warn" : ""} />
          <Card label={t("sum.ports")} value={summary ? `${summary.ports_up} / ${summary.ports_total}` : "–"} />
          <Card label={t("sum.traffic")} value={summary ? `${M.fmtMbps(summary.in_mbps)} ↓ · ${M.fmtMbps(summary.out_mbps)} ↑` : "–"} small
            onClick={() => goTab("traffic")} />
        </div>
        <div className="mgr-toolbar">
          <input className="mgr-search" placeholder={t("nodes.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="acct-seg">
            <button className={show === "all" ? "on" : ""} onClick={() => setShow("all")}>{t("nodes.all")}</button>
            <button className={show === "online" ? "on" : ""} onClick={() => setShow("online")}>{t("nodes.online")}</button>
            <button className={show === "problems" ? "on" : ""} onClick={() => setShow("problems")}>{t("nodes.problems")}</button>
          </span>
          <span className="mgr-spacer" />
          {me.priv >= 15 && <button className="sys-refresh" onClick={() => setAdding(true)}>{t("nodes.add")}</button>}
        </div>
        {err && <p className="set-hint err">{err}</p>}
        {nodes === null ? <p className="mgr-dim">{t("app.loading")}</p>
          : nodes.length === 0 ? (
            <div className="mgr-empty">
              <p>{t("nodes.none")}</p>
              {me.priv >= 15 ? <button className="sys-refresh" onClick={() => setAdding(true)}>{t("nodes.addFirst")}</button>
                : <p className="mgr-dim">{t("nodes.noneAsk")}</p>}
            </div>
          ) : (
            <div className="mgr-table-wrap">
              <table className="acct-table mgr-table">
                <thead><tr>
                  {head("status", t("col.status"))}{head("name", t("col.name"))}{head("address", t("col.address"))}
                  {head("model", t("col.model"))}{head("firmware", t("col.firmware"))}{head("cpu", t("col.cpu"))}
                  <th>{t("col.ports")}</th>{head("traffic", t("col.traffic"))}{head("alerts", t("col.alerts"))}
                  <th>{t("col.seen")}</th><th />
                </tr></thead>
                <tbody>
                  {list.map((n) => {
                    const st = n.state || {};
                    return (
                      <tr key={n.id} className={(openId === n.id ? "on " : "") + (M.isDown(n) ? "mgr-problem" : "")}
                        onClick={() => setOpenId(n.id)}>
                        <td>{n.maintenance ? <span className="mgr-st run"><i />{t("st.maint." + n.maintenance)}</span>
                          : <StatusDot t={t} status={st.status} />}</td>
                        <td className="mgr-name">{n.name}{(n.tags || []).map((g) => <span key={g} className="mgr-tag">{g}</span>)}</td>
                        <td className="mono">{n.address}</td>
                        <td>{M.modelName(n)}<span className="mgr-line">{M.lineName(n)}</span></td>
                        <td className="mono">{n.firmware}</td>
                        <td className="mono">{st.system?.cpu_avg != null ? st.system.cpu_avg + "%" : "–"}</td>
                        <td className="mono">{st.ports_total ? `${st.ports_up}/${st.ports_total}` : "–"}</td>
                        <td className="mono mgr-rate">{M.fmtMbps(st.in_mbps)} ↓<br />{M.fmtMbps(st.out_mbps)} ↑</td>
                        <td>{M.nodeAlerts(n) ? <span className="mgr-badge warn">{M.nodeAlerts(n)}</span> : <span className="mgr-dim">0</span>}</td>
                        <td className="mgr-dim" title={M.fmtTime(st.last_ok)}>{st.last_ok ? M.fmtAgo(st.last_ok) : "–"}</td>
                        <td className="mgr-act" onClick={(e) => e.stopPropagation()}>
                          <StudioLinks t={t} n={n} cls="copy-btn" onPane={onPane} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {list.length === 0 && <p className="mgr-dim">{t("nodes.noMatch")}</p>}
            </div>
          )}
      </section>
      {openId && <NodeDrawer key={openId} t={t} call={call} me={me} id={openId} onPane={onPane} onClose={() => setOpenId(null)}
        onChanged={() => load(false)} onRemoved={() => { setOpenId(null); load(false); }} />}
      {adding && <AddNodeDialog t={t} call={call} onClose={() => setAdding(false)}
        onAdded={(n) => { setAdding(false); load(false); setOpenId(n.id); }} />}
    </div>
  );
}

function Card({ label, value, tone, small, onClick }) {
  return (
    <div className={"mgr-card" + (tone ? " " + tone : "") + (onClick ? " click" : "")} onClick={onClick}>
      <div className="mgr-card-v" style={small ? { fontSize: 15 } : undefined}>{value}</div>
      <div className="mgr-card-k">{label}</div>
    </div>
  );
}

function AddNodeDialog({ t, call, onClose, onAdded }) {
  const [f, setF] = useState({ name: "", address: "", port: 443, username: "", password: "", manager_address: "" });
  const [adv, setAdv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const probs = M.nodeFormProblems(f);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onAdded(await call("/api/v1/nodes", { method: "POST", body: { ...f, port: Number(f.port) } })); }
    catch (ex) { setErr({ code: ex.code, text: ex.message }); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={t("add.title")} onClose={busy ? undefined : onClose}>
      <form className="mgr-form" onSubmit={submit}>
        <p className="modal-body">{t("add.lead")}</p>
        <div className="mgr-row2">
          <label className="ml"><span>{t("add.address")}</span><input autoFocus value={f.address} onChange={set("address")} placeholder="192.168.2.100" /></label>
          <label className="ml mgr-port"><span>{t("add.port")}</span><input value={f.port} onChange={set("port")} inputMode="numeric" /></label>
          <label className="ml"><span>{t("add.nameOptional")}</span><input value={f.name} onChange={set("name")} placeholder={t("add.namePlaceholder")} /></label>
        </div>
        <div className="mgr-row2">
          <label className="ml"><span>{t("add.user")}</span><input value={f.username} onChange={set("username")} autoComplete="off" /></label>
          <label className="ml"><span>{t("add.password")}</span><input type="password" value={f.password} onChange={set("password")} autoComplete="new-password" /></label>
        </div>
        <button type="button" className="mgr-link" onClick={() => setAdv((v) => !v)}>{adv ? "▾ " : "▸ "}{t("add.advanced")}</button>
        {adv && (
          <label className="ml"><span>{t("add.managerAddress")}</span>
            <input value={f.manager_address} onChange={set("manager_address")} placeholder={t("add.managerAddressAuto")} />
            <small className="mgr-dim">{t("add.managerAddressHint")}</small></label>
        )}
        {f.address && probs.filter((k) => k !== "password" && k !== "username").length > 0 && (
          <p className="set-hint err">{probs.map((k) => t("add.prob." + k)).join(" · ")}</p>
        )}
        {err && <p className="set-hint err">{err.code ? t("add.err." + err.code) + " — " : ""}{err.text}</p>}
        <div className="mgr-buttons">
          <button type="button" className="copy-btn" onClick={onClose} disabled={busy}>{t("common.cancel")}</button>
          <button className="sys-refresh" disabled={busy || probs.length > 0}>{busy ? t("add.busy") : t("add.go")}</button>
        </div>
      </form>
    </Modal>
  );
}

function NodeDrawer({ t, call, me, id, onPane, onClose, onChanged, onRemoved }) {
  const [n, setN] = useState(null);
  const [evs, setEvs] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState(null);       // "remove" | "trust"
  const [cert, setCert] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async (background) => {
    try {
      const [d, e] = await Promise.all([call(`/api/v1/nodes/${id}`, { background }),
                                        call(`/api/v1/events?node=${id}&limit=30`, { background })]);
      setN(d); setEvs(e.events.slice().reverse()); setErr("");
    } catch (ex) { if (ex.status !== 401) setErr(ex.message); }
  }, [call, id]);
  useEffect(() => {
    load(false);
    const h = setInterval(() => load(true), 5000);
    return () => clearInterval(h);
  }, [load]);
  const act = async (what, fn) => {
    setBusy(what); setErr("");
    try { await fn(); } catch (ex) { setErr(ex.message); } finally { setBusy(""); }
  };
  // a changed certificate: what the node presents now, to compare before trusting it
  const certStatus = n?.state?.status;
  const loadCert = useCallback(async () => {
    try { setCert(await call(`/api/v1/nodes/${id}/certificate`)); }
    catch (ex) { setCert({ error: ex.message }); }
  }, [call, id]);
  useEffect(() => {
    if (certStatus === "cert" && me.priv >= 15) loadCert(); else setCert(null);
  }, [certStatus, loadCert, me.priv]);
  const trust = async () => {
    setBusy("trust");
    try {
      await call(`/api/v1/nodes/${id}/trust-certificate`, { method: "POST", body: { sha256: cert.presented } });
      setAsk(null); setCert(null); load(false);
    } catch (ex) {
      setCert((c) => ({ ...c, trustErr: ex.message }));
      if (ex.status === 409) {                        // it changed again since it was shown: show the new one
        try { const r = await call(`/api/v1/nodes/${id}/certificate`); setCert({ ...r, trustErr: ex.message }); } catch (e2) { /* keep */ }
      }
    } finally { setBusy(""); }
  };
  if (!n) return <aside className="mgr-drawer"><p className="mgr-dim">{err || t("app.loading")}</p></aside>;
  const st = n.state || {};
  const sys = st.system || {};
  const caps = n.capabilities || {};
  const studio = M.studioOf(n);
  return (
    <aside className="mgr-drawer">
      <div className="mgr-drawer-head">
        <div>
          <div className="mgr-drawer-title">{n.name}</div>
          <StatusDot t={t} status={st.status} />
          <span className="mgr-dim"> · {t("node.since")} {M.fmtAgo(st.since)}</span>
        </div>
        <button className="copy-btn" onClick={onClose} aria-label={t("common.close")}>✕</button>
      </div>
      {st.error && st.status !== "online" && st.status !== "cert" && <p className="set-hint err">{st.error}</p>}
      {err && <p className="set-hint err">{err}</p>}
      {st.status === "cert" && (
        <div className="mgr-certbox">
          <p className="set-hint err">{t("node.certChanged")}</p>
          {me.priv < 15 ? <p className="set-hint">{t("node.certAdmin")}</p> : (
            <>
              <dl className="mgr-kv">
                <dt>{t("node.certPinned")}</dt><dd className="mono mgr-fp">{M.fmtFingerprint(n.cert_sha256)}</dd>
                <dt>{t("node.certPresented")}</dt><dd className="mono mgr-fp">
                  {!cert ? t("app.loading") : cert.error ? <span style={{ color: "var(--notmatch)" }}>{cert.error}</span> : M.fmtFingerprint(cert.presented)}</dd>
              </dl>
              {cert && cert.match && <p className="set-hint">{t("node.certSame")}</p>}
              <p className="set-hint dim">{t("node.certCompare").replace("{url}", `https://${n.address}${n.port && n.port !== 443 ? ":" + n.port : ""}/`)}</p>
              <div className="mgr-buttons left">
                {cert && cert.error && <button className="copy-btn" onClick={loadCert}>{t("node.certAgain")}</button>}
                {cert && cert.presented && !cert.match &&
                  <button className="sys-refresh" onClick={() => setAsk("trust")}>{t("node.certTrust")}</button>}
              </div>
            </>
          )}
        </div>
      )}
      <div className="mgr-buttons left">
        <StudioLinks t={t} n={n} cls="sys-refresh" onPane={onPane} />
        {me.priv >= 5 && <button className="copy-btn" disabled={!!busy}
          onClick={() => act("poll", async () => { setN(await call(`/api/v1/nodes/${id}/poll`, { method: "POST", body: {} })); })}>
          {busy === "poll" ? t("node.polling") : t("node.poll")}</button>}
        {me.priv >= 10 && <button className="copy-btn" onClick={() => setEdit({ name: n.name, tags: (n.tags || []).join(", "), notes: n.notes || "" })}>
          {t("node.edit")}</button>}
      </div>

      <h4 className="mgr-h4">{t("node.device")}</h4>
      <dl className="mgr-kv">
        <dt>{t("col.address")}</dt><dd className="mono">{n.address}:{n.port}</dd>
        <dt>{t("col.model")}</dt><dd>{M.modelName(n)} <span className="mgr-line">{M.lineName(n)}</span></dd>
        <dt>{t("col.firmware")}</dt><dd className="mono">{n.firmware}</dd>
        <dt>{t("node.revision")}</dt><dd className="mono mgr-trunc" title={n.revision}>{(n.revision || "").slice(0, 12)}</dd>
        {caps.device?.engine && <><dt>{t("node.engine")}</dt><dd className="mono">{caps.device.engine} · pywww {caps.device.pywww}</dd></>}
        {studio && <><dt>{t("node.studio")}</dt>
          <dd title={studio.own ? t("node.studioOwnTip") : t(studio.why).replace(" {v}", studio.v ? " " + studio.v : "")}>
            <span className="mono">{studio.version || "–"}</span>{" "}
            <span className={"mgr-studio-src" + (studio.own ? "" : " other")}>{studio.own ? t("node.studioOwn") : t("node.studioMgr")}</span>
          </dd></>}
        <dt>{t("node.uptime")}</dt><dd className="mono">{sys.uptime_s != null ? fmtUptime(sys.uptime_s) : "–"}</dd>
        <dt>{t("col.cpu")}</dt><dd className="mono">{sys.cpu_avg != null ? `${sys.cpu_avg}% (${t("node.cpuMax")} ${sys.cpu_max}%)` : "–"}</dd>
        <dt>{t("node.memory")}</dt><dd className="mono">{sys.mem_used_pct != null ? sys.mem_used_pct + "%" : "–"}</dd>
        {sys.temp_max != null && <><dt>{t("node.temp")}</dt><dd className="mono">{sys.temp_max} °C</dd></>}
        {sys.fan_faults > 0 && <><dt>{t("node.fans")}</dt><dd className="mgr-bad">{t("node.fanFaults").replace("{n}", sys.fan_faults)}</dd></>}
        <dt>{t("node.rtt")}</dt><dd className="mono">{st.rtt_ms != null ? st.rtt_ms + " ms" : "–"}</dd>
        {n.notes && <><dt>{t("node.notes")}</dt><dd>{n.notes}</dd></>}
      </dl>

      {(st.alerts || []).length > 0 && (
        <>
          <h4 className="mgr-h4">{t("node.alerts")}</h4>
          <ul className="mgr-alerts">
            {st.alerts.map((a, i) => {
              const w = M.noticeWords({ kind: "node.alert", node: n.name, text: a.text || a.message || a.rule || JSON.stringify(a), data: a }, t);
              return <li key={i} title={a.text || ""}>{w.title.replace(`${n.name}: `, "")}{w.detail ? ` · ${w.detail}` : ""}</li>;
            })}
          </ul>
        </>
      )}

      <h4 className="mgr-h4">{t("node.ports")}</h4>
      <table className="acct-table mgr-ports">
        <thead><tr><th>{t("col.port")}</th><th>{t("col.link")}</th><th>{t("col.speed")}</th><th>{t("col.in")}</th><th>{t("col.out")}</th><th>{t("col.drops")}</th></tr></thead>
        <tbody>
          {(st.ports || []).map((p) => (
            <tr key={p.name} className={p.enabled === false ? "mgr-dim" : ""}>
              <td className="mono">{p.name}{p.loop && <span className="mgr-tag">LOOP</span>}</td>
              <td><span className={"mgr-link-dot " + (p.link ? "up" : "down")} />{p.link ? t("port.up") : t("port.down")}</td>
              <td className="mono">{p.speed ? fmtSpeed(p.speed) : "–"}</td>
              <td className="mono">{M.fmtMbps(p.in_mbps)}</td>
              <td className="mono">{M.fmtMbps(p.out_mbps)}</td>
              <td className="mono">{(p.in_drops || 0) + (p.out_drops || 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4 className="mgr-h4">{t("node.events")}</h4>
      <ul className="mgr-evlist">
        {evs.length === 0 && <li className="mgr-dim">{t("ev.none")}</li>}
        {evs.map((e) => (
          <li key={e.id} className={"sev-" + e.severity}>
            <span className="mgr-dim mono" title={M.fmtTime(e.ts)}>{M.fmtAgo(e.ts)}</span> {e.text}
          </li>
        ))}
      </ul>

      <h4 className="mgr-h4">{t("node.link")}</h4>
      <dl className="mgr-kv">
        <dt>{t("node.managerAddress")}</dt><dd className="mono">{n.manager_address}</dd>
        <dt>{t("node.cert")}</dt><dd className="mono mgr-trunc" title={n.cert_sha256}>{(n.cert_sha256 || "").slice(0, 24)}…</dd>
        <dt>{t("node.added")}</dt><dd>{M.fmtTime(n.added)} · {n.added_by}</dd>
      </dl>
      {n.shared_certificate && <p className="set-hint warn">{t("node.sharedCert")}</p>}
      {me.priv >= 15 && (
        <div className="mgr-buttons left">
          <span className="mgr-spacer" />
          <button className="del" onClick={() => setAsk("remove")}>{t("node.remove")}</button>
        </div>
      )}

      {ask === "remove" && (
        <Modal title={t("node.removeTitle").replace("{name}", n.name)} onClose={() => setAsk(null)} warn>
          <p className="modal-body">{t("node.removeBody")}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className="del" disabled={!!busy} onClick={() => act("remove", async () => {
              await call(`/api/v1/nodes/${id}`, { method: "DELETE" }); setAsk(null); onRemoved();
            })}>{busy === "remove" ? t("common.working") : t("node.remove")}</button>
          </div>
        </Modal>
      )}
      {ask === "trust" && cert && cert.presented && (
        <Modal title={t("node.certTrust")} onClose={busy ? undefined : () => setAsk(null)} warn>
          <p className="modal-body">{t("node.certTrustBody")}</p>
          <p className="set-hint">{t("node.certTrustThis")}</p>
          <p className="mono mgr-fp">{M.fmtFingerprint(cert.presented)}</p>
          {cert.trustErr && <p className="set-hint err">{cert.trustErr}</p>}
          <div className="mgr-buttons">
            <button className="copy-btn" disabled={!!busy} onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className="del" disabled={!!busy || cert.match} onClick={trust}>{t("node.certTrust")}</button>
          </div>
        </Modal>
      )}
      {edit && (
        <Modal title={t("node.edit")} onClose={() => setEdit(null)}>
          <form className="mgr-form" onSubmit={(e) => {
            e.preventDefault();
            act("edit", async () => {
              const tags = edit.tags.split(",").map((x) => x.trim()).filter(Boolean);
              setN(await call(`/api/v1/nodes/${id}`, { method: "PATCH", body: { name: edit.name.trim(), tags, notes: edit.notes } }));
              setEdit(null); onChanged();
            });
          }}>
            <label className="ml"><span>{t("add.name")}</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="ml"><span>{t("node.tags")}</span><input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} placeholder={t("node.tagsHint")} /></label>
            <label className="ml"><span>{t("node.notes")}</span><textarea rows={3} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
            <div className="mgr-buttons">
              <button type="button" className="copy-btn" onClick={() => setEdit(null)}>{t("common.cancel")}</button>
              <button className="sys-refresh" disabled={!edit.name.trim() || busy === "edit"}>{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
    </aside>
  );
}

/* ------------------------------------------------------------------ events */
/* The search runs on the manager (0.14.0), so it reaches every event the table keeps, not the page loaded:
   the newest 200 that match, 載入更早的 for the 200 before them, and the live poll carries the same filter. */
const EV_PAGE = 200;
const LOG_RANGES = [["", 0], ["24h", 86400], ["7d", 7 * 86400], ["30d", 30 * 86400]];

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

/* The log's rows as a CSV file: the page's own search, every row it takes. */
function LogExport({ t, what, filter, none }) {
  if (none) return <button className="copy-btn" disabled>{t("log.export")}</button>;
  return <a className="copy-btn mgr-log-export" title={t("log.exportHint")}
    href={`/api/v1/${what}/export?${filter ? filter + "&" : ""}tzoff=${-new Date().getTimezoneOffset()}`}>{t("log.export")}</a>;
}

function EventsView({ t, call }) {
  const [rows, setRows] = useState([]);           // oldest first
  const [names, setNames] = useState({});
  const [sev, setSev] = useState("");
  const [q, setQ] = useState("");
  const [range, setRange] = useState("");
  const [more, setMore] = useState(false);
  const [keep, setKeep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const qd = useDebounced(q.trim(), 350);
  const last = useRef(0);
  const filter = useMemo(() => {
    const p = new URLSearchParams();
    if (sev) p.set("severity", sev);
    if (qd) p.set("q", qd);
    const span = LOG_RANGES.find(([k]) => k === range)?.[1];
    if (span) p.set("from", String(Math.floor(Date.now() / 1000) - span));
    return p.toString();
  }, [sev, qd, range]);
  useEffect(() => {
    call("/api/v1/nodes", { background: true }).then((r) => setNames(Object.fromEntries(r.nodes.map((n) => [n.id, n.name])))).catch(() => {});
  }, [call]);
  useEffect(() => {
    let stop = false;
    const and = filter ? "&" + filter : "";
    (async () => {
      setBusy(true);
      try {
        const r = await call(`/api/v1/events?limit=${EV_PAGE}${and}`, { background: true });
        if (stop) return;
        setRows(r.events); setMore(!!r.more); setKeep(r.keep || 0); setErr(""); last.current = r.last_id;
      } catch (e) { if (e.status === 401) return; setErr(e.message); }
      finally { if (!stop) setBusy(false); }
      while (!stop) {
        try {
          // a long poll: the manager answers when something happens, or after 25 s
          const r = await call(`/api/v1/events?since=${last.current}&wait=25&limit=500${and}`, { background: true });
          if (stop) return;
          if (r.events.length) setRows((x) => [...x, ...r.events].slice(-5000));
          last.current = Math.max(last.current, r.last_id);
        } catch (e) {
          if (e.status === 401) return;
          await sleep(5000);
        }
      }
    })();
    return () => { stop = true; };
  }, [call, filter]);
  const older = async () => {
    if (!rows.length) return;
    setBusy(true);
    try {
      const r = await call(`/api/v1/events?limit=${EV_PAGE}&before=${rows[0].id}${filter ? "&" + filter : ""}`, { background: true });
      setRows((x) => [...r.events, ...x]); setMore(!!r.more); setErr("");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const shown = useMemo(() => rows.slice().reverse(), [rows]);
  return (
    <section className="mgr-pane">
      <div className="mgr-toolbar">
        <input className="mgr-search" placeholder={t("ev.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="acct-seg">
          <button className={sev === "" ? "on" : ""} onClick={() => setSev("")}>{t("ev.all")}</button>
          <button className={sev === "warning" ? "on" : ""} onClick={() => setSev("warning")}>{t("ev.warnUp")}</button>
          <button className={sev === "critical" ? "on" : ""} onClick={() => setSev("critical")}>{t("ev.critical")}</button>
        </span>
        <select className="mgr-range" value={range} onChange={(e) => setRange(e.target.value)} aria-label={t("log.range")}>
          {LOG_RANGES.map(([k]) => <option key={k} value={k}>{t("log.range." + (k || "all"))}</option>)}
        </select>
        <span className="mgr-dim">{t("ev.live")}</span>
        <span className="mgr-spacer" />
        <LogExport t={t} what="events" filter={filter} none={shown.length === 0} />
      </div>
      {err && <p className="set-hint err">{err}</p>}
      <table className="acct-table mgr-table mgr-ev-table">
        <thead><tr><th>{t("ev.time")}</th><th>{t("ev.sev")}</th><th>{t("ev.node")}</th><th>{t("ev.kind")}</th><th>{t("ev.text")}</th></tr></thead>
        <tbody>
          {shown.map((e) => (
            <tr key={e.id} className={"sev-" + e.severity}>
              <td className="mono mgr-nowrap">{M.fmtTime(e.ts)}</td>
              <td><span className={"mgr-sev " + e.severity}>{t("sev." + e.severity)}</span></td>
              <td>{names[e.node_id] || (e.node_id ? "#" + e.node_id : "")}</td>
              <td className="mono mgr-dim">{e.kind}</td>
              <td>{e.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && !busy && <p className="mgr-dim">{t(qd || sev || range ? "log.noMatch" : "ev.none")}</p>}
      <div className="mgr-logfoot">
        <span className="mgr-dim">{t("log.shown").replace("{n}", shown.length.toLocaleString())}
          {keep ? " · " + t("ev.keepNote").replace("{n}", keep.toLocaleString()) : ""}</span>
        {more && <button className="copy-btn" disabled={busy} onClick={older}>{busy ? t("app.loading") : t("log.older")}</button>}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ batch jobs */
const STAGES = ["check", "upload", "apply", "restore", "restart", "backup", "download"];

/* One job's items as they go: polled every two seconds while it runs. */
/* `inline`: drawn inside a history row that was opened (no card, no title, no close button -- the row's own
   button folds it again). onEnded fires when a job this panel watched running comes to an end, not for a job
   that had ended already when it was opened (opening an old row would otherwise reload the list). */
function JobPanel({ t, call, id, onClose, onEnded, inline = false }) {
  const [j, setJ] = useState(null);
  const [err, setErr] = useState("");
  const ended = useRef(false);
  const sawRunning = useRef(false);
  const endRef = useRef(onEnded);
  endRef.current = onEnded;
  useEffect(() => {
    let stop = false;
    (async () => {
      while (!stop) {
        try {
          const r = await call(`/api/v1/jobs/${id}`, { background: true });
          if (stop) return;
          setJ(r); setErr("");
          if (r.state === "running") sawRunning.current = true;
          else {
            if (!ended.current && sawRunning.current) { ended.current = true; endRef.current?.(r); }
            return;
          }
        } catch (e) { if (e.status === 401 || e.status === 404) return; setErr(e.message); }
        await sleep(2000);
      }
    })();
    return () => { stop = true; };
  }, [call, id]);
  if (!j) return inline ? <p className="mgr-dim mgr-job-inline">{err || t("app.loading")}</p>
    : <div className="sys-card"><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const pending = (j.counts.pending || 0) > 0;
  const now = Date.now() / 1000;
  const cancel = j.state === "running" && pending && <button className="copy-btn" onClick={() => call(`/api/v1/jobs/${id}/cancel`, { method: "POST", body: {} }).catch((e) => setErr(e.message))}>
    {t("job.cancel")}</button>;
  return (
    <div className={inline ? "mgr-job mgr-job-inline" : "sys-card mgr-job"}>
      {inline ? (cancel && <div className="mgr-toolbar"><span className="mgr-spacer" />{cancel}</div>) : (
      <div className="mgr-toolbar">
        <h3 className="sys-card-title">{t("job." + j.kind)} #{j.id}
          <span className={"mgr-jst " + M.jobTone(j.state)}>{t("jst." + j.state)}</span></h3>
        <span className="mgr-dim">{M.fmtTime(j.created)} · {j.created_by === "schedule" ? t("bk.bySchedule") : j.created_by}</span>
        <span className="mgr-spacer" />
        {cancel}
        {onClose && <button className="copy-btn" onClick={onClose} aria-label={t("common.close")}>✕</button>}
      </div>)}
      {err && <p className="set-hint err">{err}</p>}
      <table className="acct-table mgr-table">
        <thead><tr><th>{t("ev.node")}</th><th>{t("job.state")}</th><th>{t("job.stage")}</th>
          {j.kind === "firmware" && <th>{t("fw.fromTo")}</th>}<th>{t("job.message")}</th><th>{t("job.took")}</th></tr></thead>
        <tbody>
          {j.items.map((it) => {
            const pct = M.uploadPercent(it);
            const took = it.started ? (it.finished || now) - it.started : null;
            return (
              <tr key={it.id}>
                <td className="mgr-name">{it.node_name}</td>
                <td><span className={"mgr-jst " + M.jobTone(it.state)}>{t("jst." + it.state)}</span></td>
                <td className="mgr-nowrap">
                  {pct != null ? <span className="mgr-bar"><i style={{ width: pct + "%" }} /><b>{t("stage.upload")} {pct}%</b></span>
                    : it.state === "running" && STAGES.includes(it.stage) ? t("stage." + it.stage) : ""}
                </td>
                {j.kind === "firmware" && <td className="mono mgr-nowrap">{it.before}{it.after && it.after !== it.before ? " → " + it.after : ""}</td>}
                <td className="mgr-msg">{it.message}</td>
                <td className="mono mgr-nowrap">{took != null ? M.fmtDurationS(took) : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {j.state === "running" && j.kind === "firmware" && <p className="set-hint dim">{t("fw.runningHint")}</p>}
      {j.state === "running" && j.kind === "restore" && <p className="set-hint dim">{t("bk.rnRunning")}</p>}
    </div>
  );
}

/* The history of jobs: a row's 開啟 unfolds its nodes under it, in the list (no card at the top of the page --
   the user, 2026-12-04: 韌體更新紀錄 點選開啟直接用收合即可 不要再跳出卡片); 收合 folds it again. Several rows
   may be open at once. */
function JobList({ t, call, jobs, onEnded, showKind = false }) {
  const [open, setOpen] = useState(() => new Set());
  if (!jobs || !jobs.length) return <p className="mgr-dim">{t("job.none")}</p>;
  const toggle = (id) => setOpen((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <table className="acct-table mgr-table mgr-jobs">
      <thead><tr><th>#</th><th>{t("ev.time")}</th>{showKind && <th>{t("job.kind")}</th>}<th>{t("audit.who")}</th><th>{t("job.state")}</th><th>{t("job.result")}</th><th /></tr></thead>
      <tbody>
        {jobs.map((j) => {
          const on = open.has(j.id);
          return (
            <Fragment key={j.id}>
              <tr className={on ? "mgr-job-open" : ""}>
                <td className="mono">{j.id}</td>
                <td className="mono mgr-nowrap">{M.fmtTime(j.created)}</td>
                {showKind && <td className="mgr-nowrap">{t("job." + j.kind)}{j.kind === "restore" && j.options?.node ? " · " + j.options.node : ""}</td>}
                <td>{j.created_by === "schedule" ? t("bk.bySchedule") : j.created_by}</td>
                <td><span className={"mgr-jst " + M.jobTone(j.state)}>{t("jst." + j.state)}</span></td>
                <td className="mgr-dim">{Object.entries(j.counts || {}).map(([k, v]) => `${t("jst." + k)} ${v}`).join(" · ")}</td>
                <td className="mgr-act"><button className="copy-btn" aria-expanded={on} onClick={() => toggle(j.id)}>
                  {on ? "▾ " + t("job.fold") : "▸ " + t("job.open")}</button></td>
              </tr>
              {on && <tr className="mgr-job-detail"><td colSpan={showKind ? 7 : 6}><JobPanel t={t} call={call} id={j.id} inline onEnded={onEnded} /></td></tr>}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/* A page's job history (manager 0.21.2; the user, 2026-12-09: 備份紀錄 感覺也會越來越長): ten at a time with the
   older ones on request, a filter (every job, one kind, or the ones that went wrong), and how long jobs are kept --
   one setting for every kind, pruned by the manager every ten minutes. `stamp` changes when the page reloaded (a job
   started or ended), which reads the first page again. */
const JOB_PAGE = 10;
function JobHistory({ t, call, kinds, stamp, onEnded }) {
  const [show, setShow] = useState("");            // "" every job of the kinds; one kind; "problem"
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [days, setDays] = useState("");
  const [askKeep, setAskKeep] = useState(null);
  const [keepMsg, setKeepMsg] = useState("");
  const kindList = kinds.join(",");
  const url = useCallback((before) => `/api/v1/jobs?kind=${show && show !== "problem" ? show : kindList}&limit=${JOB_PAGE}`
    + (show === "problem" ? "&problem=1" : "") + (before ? `&before=${before}` : ""), [show, kindList]);
  const load = useCallback(async () => {
    try {
      const r = await call(url());
      setRows(r.jobs); setMore(!!r.more); setInfo(r.info || null); setErr("");
      setDays((d) => (d === "" && r.info ? String(r.info.keep_days) : d));
    } catch (e) { setErr(e.message); }
  }, [call, url]);
  useEffect(() => { load(); }, [load, stamp]);
  const older = async () => {
    if (!rows?.length) return;
    setBusy(true);
    try {
      const r = await call(url(rows[rows.length - 1].id));
      setRows((x) => [...x, ...r.jobs]); setMore(!!r.more); setErr("");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const saveKeep = async (confirmed) => {
    setKeepMsg("");
    const n = Number(days);
    if (days.trim() === "" || !Number.isInteger(n) || n < 0 || n > 3650) { setKeepMsg(t("audit.keepBad")); return; }
    if (!confirmed && info && n && (!info.keep_days || n < info.keep_days)) { setAskKeep(n); return; }
    setAskKeep(null);
    try {
      const r = await call("/api/v1/jobs/retention", { method: "PUT", body: { days: n } });
      setKeepMsg(r.removed ? t("job.keepRemoved").replace("{n}", r.removed.toLocaleString()) : t("common.saved"));
      setInfo((x) => ({ ...(x || {}), keep_days: n }));
      load();
    } catch (e) { setKeepMsg(e.message); }
  };
  return (
    <>
      <div className="mgr-toolbar mgr-job-filter">
        <select value={show} onChange={(e) => setShow(e.target.value)} aria-label={t("job.show")}>
          <option value="">{t("job.showAll")}</option>
          {kinds.length > 1 && kinds.map((k) => <option key={k} value={k}>{t("job." + k)}</option>)}
          <option value="problem">{t("job.showProblem")}</option>
        </select>
        <span className="mgr-dim">{info ? t("audit.keepInfo").replace("{rows}", info.rows.toLocaleString())
          .replace("{oldest}", info.oldest ? M.fmtTime(info.oldest) : "—") : ""}</span>
        <span className="mgr-spacer" />
        <label className="ml mgr-keep-inline"><span>{t("job.keepDays")}</span>
          <input type="number" min={0} max={3650} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <button className="copy-btn" onClick={() => saveKeep(false)} disabled={!info || String(info.keep_days) === days.trim()}>{t("common.save")}</button>
        {keepMsg && <span className="mgr-dim">{keepMsg}</span>}
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {rows && (rows.length ? <JobList t={t} call={call} jobs={rows} onEnded={onEnded} showKind={kinds.length > 1} />
        : <p className="mgr-dim">{t(show ? "job.noMatch" : "job.none")}</p>)}
      {rows && rows.length > 0 && (
        <div className="mgr-logfoot">
          <span className="mgr-dim">{t("log.shown").replace("{n}", String(rows.length))}</span>
          {more && <button className="copy-btn" disabled={busy} onClick={older}>{busy ? t("app.loading") : t("log.older")}</button>}
        </div>
      )}
      <p className="set-hint dim">{t("job.keepHint").replace("{n}", info?.keep_days ?? "")}</p>
      {askKeep != null && (
        <Modal title={t("job.keepAskTitle")} onClose={() => setAskKeep(null)} warn>
          <p>{t("job.keepAsk").replace("{n}", askKeep)}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAskKeep(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={() => saveKeep(true)}>{t("audit.keepGo").replace("{n}", askKeep)}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function uploadImage(file, onProgress) {
  return uploadFile("/api/v1/images?filename=" + encodeURIComponent(file.name), file, onProgress);
}

function uploadFile(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let d = null;
      try { d = JSON.parse(x.responseText); } catch { d = { detail: x.responseText }; }
      if (x.status === 200) resolve(d); else reject(new ApiError(x.status, d));
    };
    x.onerror = () => reject(new Error("the upload broke off"));
    x.send(file);
  });
}

/* ---- the manager itself: a signed release package uploaded here, root installs it (selfupdate.py) ----
   The install restarts the manager, so this page watches /api/v1/version: the manager goes away, comes
   back with another version, and the page reloads onto it. */
function HostUpdateCard({ t, call }) {
  const [d, setD] = useState(null);
  const [up, setUp] = useState(null);             // {name, pct, check} while a package goes up
  const [ask, setAsk] = useState(false);
  const [wait, setWait] = useState(null);         // {from, phase, to} from the install request to the reload
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const load = useCallback(async (background) => {
    try { setD(await call("/api/v1/host/update", { background })); setErr(""); }
    catch (e) { if (e.status !== 401) setErr(e.message); }
  }, [call]);
  useEffect(() => { load(false); }, [load]);
  const from = wait && wait.from;
  useEffect(() => {
    if (!from) return undefined;
    let stop = false;
    const done = (to) => { setWait((w) => w && { ...w, phase: "done", to }); setTimeout(() => location.reload(), 1500); };
    const tick = async () => {
      if (stop) return;
      try {
        const r = await fetch("/api/v1/version", { credentials: "same-origin", cache: "no-store" });
        if (r.ok) {
          const v = await r.json();
          // another manager version, or another Studio in the same manager version (a pages-only release)
          if (v.manager && (v.manager !== from.manager || (v.studio && from.studio && v.studio !== from.studio))) { done(v.manager); return; }
          try {
            const s = await call("/api/v1/host/update", { background: true });
            const st = s.status && (s.status.started || 0) >= from.at - 5 ? s.status : null;    // this request's, not an older one's
            if (st && st.phase === "failed") { setWait(null); setD(s); setErr(st.error || t("fw.hostPhase.failed")); return; }
            if (st && st.phase === "done") { done(v.manager); return; }       // root is through and the manager is back: the same version
            if (st) setWait((w) => w && { ...w, phase: st.phase });
          } catch { /* the session may be gone with the restart: keep watching the version */ }
        } else setWait((w) => w && { ...w, phase: "restarting" });
      } catch { setWait((w) => w && { ...w, phase: "restarting" }); }
      if (!stop) setTimeout(tick, 3000);
    };
    const id = setTimeout(tick, 3000);
    return () => { stop = true; clearTimeout(id); };
  }, [from, call, t]);
  const pick = async (file) => {
    if (!file) return;
    setErr(""); setUp({ name: file.name, pct: 0, check: false });
    try {
      await uploadFile("/api/v1/host/update/upload?filename=" + encodeURIComponent(file.name), file,
        (f) => setUp({ name: file.name, pct: Math.round(f * 100), check: f >= 1 }));
    } catch (e) { setErr(e.message); }
    setUp(null); load(true);
    if (fileRef.current) fileRef.current.value = "";
  };
  const go = async () => {
    setAsk(false); setErr("");
    try {
      await call("/api/v1/host/update/install", { method: "POST", body: {} });
      setWait({ from: { manager: d.version, studio: (d.running || {}).studio || "", at: Date.now() / 1000 }, phase: "requested" });
    } catch (e) { setErr(e.message); }
  };
  const discard = async () => {
    try { await call("/api/v1/host/update", { method: "DELETE" }); } catch (e) { setErr(e.message); }
    load(true);
  };
  const st = d && d.status, sg = d && d.staged, run = (d && d.running) || {};
  const busyPhase = st && ["requested", "verifying", "installing"].includes(st.phase) && Date.now() / 1000 - (st.started || 0) < 1800;
  return (
    <div className="sys-card">
      <div className="mgr-toolbar">
        <h3 className="sys-card-title">{t("fw.host")}</h3>
        <span className="mgr-spacer" />
        <input ref={fileRef} type="file" accept=".tgz,.tar.gz,application/gzip" hidden onChange={(e) => pick(e.target.files[0])} />
        <button className="sys-refresh" disabled={!!up || !!wait} onClick={() => fileRef.current?.click()}>{t("fw.hostUpload")}</button>
      </div>
      <p className="set-hint">{t("fw.hostLead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {d && <p className="mgr-dim">{t("fw.hostRunning")}: <b className="mono">{d.version}</b>
        {run.revision ? <span className="mono"> ({run.revision})</span> : null}
        {run.studio ? ` · Studio ${run.studio}` : ""}{run.packaged ? ` · ${t("fw.hostPackaged")} ${run.packaged}` : ""}</p>}
      {up && <p><span className="mgr-bar wide"><i style={{ width: up.pct + "%" }} />
        <b>{up.name} · {up.check ? t("fw.checking") : up.pct + "%"}</b></span></p>}
      {sg && !wait && (
        <div className="mgr-staged">
          <p><b>{t("fw.hostStaged")}</b>: <span className="mono">grism-manager {sg.version}</span>
            {sg.revision ? <span className="mono"> ({sg.revision})</span> : null}
            {sg.studio ? ` · Studio ${sg.studio}` : ""} · {fmtBytes(sg.size)} · {sg.signer ? t("fw.hostSigned").replace("{k}", sg.signer) : t("fw.hostUnsigned")}
            <span className="mgr-dim"> · {sg.filename} · {M.fmtTime(sg.at)} · {sg.by}</span></p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={discard}>{t("fw.hostDiscard")}</button>
            <button className="sys-refresh" disabled={busyPhase || d.busy} onClick={() => setAsk(true)}>{t("fw.hostGo").replace("{v}", sg.version)}</button>
            {d.busy && <span className="mgr-dim">{t("fw.hostBusy")}</span>}
          </div>
        </div>
      )}
      {wait && <p className="set-hint mgr-wait">{t("fw.hostPhase." + wait.phase).replace("{v}", wait.to || "")}</p>}
      {st && !wait && (
        <details className="mgr-details">
          <summary>{t("fw.hostLast").replace("{v}", st.version || "").replace("{s}", t("fw.hostPhase." + st.phase).replace("{v}", st.version || ""))}
            {st.finished ? ` · ${M.fmtTime(st.finished)}` : ""}{st.error ? ` · ${st.error}` : ""}</summary>
          <pre className="mgr-log">{st.log_tail || ""}</pre>
        </details>
      )}
      {ask && sg && (
        <Modal title={t("fw.hostConfirmTitle").replace("{v}", sg.version)} onClose={() => setAsk(false)} warn>
          <div className="modal-body"><p>{t("fw.hostConfirmBody")}</p></div>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
            <button className="del" onClick={go}>{t("fw.go")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function FirmwareView({ t, call, onChange }) {
  const [images, setImages] = useState(null);
  const [nodes, setNodes] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [stamp, setStamp] = useState(0);              // bumped by load(): the history reads its first page again
  const [sel, setSel] = useState(() => new Set());
  const [choice, setChoice] = useState({});
  const [opts, setOpts] = useState({ concurrency: 1, stop: true, force: false });
  const [up, setUp] = useState(null);             // {name, pct, phase} while an image goes up
  const [ask, setAsk] = useState(false);
  const [delImg, setDelImg] = useState(null);
  const [job, setJob] = useState(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");                     // what a bulk delete did
  // the library by model, folded (manager 0.21.4; the user, 2026-12-10: 映像檔多的話有點亂 幫我整理 另外幫我新增
  // 只保留最新的其他刪除的選項): a group row a model, ticks for deleting several, "keep only each model's newest"
  const [open, setOpen] = useState(() => new Set());        // the models unfolded
  const [shut, setShut] = useState(() => new Set());        // ...and folded, where a lone model starts open
  const [picked, setPicked] = useState(() => new Set());    // image ids ticked
  const [bulk, setBulk] = useState(false);
  const [keepAsk, setKeepAsk] = useState(false);
  const [idleOpen, setIdleOpen] = useState(false);       // the models no managed node runs, folded into one row
  const fileRef = useRef(null);
  const load = useCallback(async () => {
    try {
      const [i, n, j] = await Promise.all([call("/api/v1/images"), call("/api/v1/nodes"), call("/api/v1/jobs?kind=firmware&limit=10")]);
      setImages(i.images); setNodes(n.nodes); setJobs(j.jobs); setErr(""); setStamp((x) => x + 1);
      const run = j.jobs.find((x) => x.state === "running");
      if (run) setJob((cur) => cur ?? run.id);
      onChange?.();
    } catch (e) { if (e.status !== 401) setErr(e.message); }
  }, [call, onChange]);
  useEffect(() => { load(); }, [load]);
  const plan = useMemo(() => M.firmwarePlan(nodes, [...sel], images || [], choice), [nodes, sel, images, choice]);
  const models = [...new Set(plan.map((p) => M.imageModel(p.node)))];
  const runnable = plan.filter((p) => p.image && (opts.force || !p.same));
  const toggle = (id) => setSel((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const updatable = nodes.filter((n) => M.imagesFor(images, M.imageModel(n)).length);
  const fresh = M.nodesWithUpdate(nodes);
  const pick = async (file) => {
    if (!file) return;
    setErr(""); setUp({ name: file.name, pct: 0, phase: "send" });
    try {
      const r = await uploadImage(file, (f) => setUp({ name: file.name, pct: Math.round(f * 100), phase: f >= 1 ? "check" : "send" }));
      setUp(null);
      if (!r.new) setErr(t("fw.already").replace("{v}", `${r.model} ${r.version}`));
      load();
    } catch (e) { setUp(null); setErr(e.message); }
    if (fileRef.current) fileRef.current.value = "";
  };
  const groups = M.imageGroups(images, nodes);
  // the models a managed node runs come first; the rest (a whole release uploaded, say) sit behind one row
  const used = groups.filter((g) => g.nodes.length), idle = groups.filter((g) => !g.nodes.length);
  const idleRow = used.length > 0 && idle.length > 0;
  const allOpen = groups.filter((g) => g.items.length > 1).every((g) => open.has(g.model)) && (!idleRow || idleOpen);
  const lone = groups.length === 1;
  const isOpen = (g) => (lone ? !shut.has(g.model) : open.has(g.model));
  const flip = (key) => (cur) => { const x = new Set(cur); if (x.has(key)) x.delete(key); else x.add(key); return x; };
  const pickIds = (ids, on) => setPicked((cur) => { const x = new Set(cur); for (const id of ids) { if (on) x.add(id); else x.delete(id); } return x; });
  const pickedRows = (images || []).filter((i) => picked.has(i.id));
  const pickedBytes = pickedRows.reduce((a, i) => a + (Number(i.size) || 0), 0);
  const olderN = groups.reduce((a, g) => a + g.older.length, 0);
  const runBy = (img) => M.nodesRunning(img, nodes).map((n) => n.name).join(", ");
  const imageCells = (i, newest) => {
    const by = runBy(i);
    return (<>
      <td className="mono mgr-nowrap">{i.version}
        {newest && <span className="mgr-tag" title={t("fw.newestHint")}>{t("fw.newestTag")}</span>}
        {by && <span className="mgr-tag" title={by}>{t("fw.runBy").replace("{n}", by)}</span>}</td>
      <td className="mono">{(i.revision || "").slice(0, 12)}</td>
      <td className="mono">{i.arch}</td><td className="mono">{fmtBytes(i.size)}</td>
      <td className="mgr-dim mgr-nowrap">{M.fmtTime(i.uploaded)} · {i.uploaded_by}</td>
      <td className="mgr-dim mgr-trunc" title={i.filename}>{i.filename}</td>
      <td className="mgr-act"><button className="del" onClick={() => setDelImg(i)}>{t("common.delete")}</button></td>
    </>);
  };
  const nodesTag = (g) => g.nodes.length ? <span className="mgr-tag" title={g.nodes.map((n) => n.name).join(", ")}>
    {t("fw.nodesOf").replace("{n}", g.nodes.length)}</span> : null;
  const groupRows = (g) => {
    if (g.items.length === 1) {                 // nothing to unfold: the model's row is its image
      const i = g.items[0];
      return (
        <tr key={g.model} className="mgr-bk-group mgr-fw-single">
          <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("fw.pickOne")} checked={picked.has(i.id)}
            onChange={(e) => pickIds([i.id], e.target.checked)} /></td>
          <td className="mgr-name mgr-nowrap"><span className="mgr-bk-caret" />{g.model}{nodesTag(g)}</td>
          {imageCells(i, false)}
        </tr>
      );
    }
    const on = isOpen(g);
    const ids = g.items.map((i) => i.id);
    const nPicked = ids.filter((id) => picked.has(id)).length;
    return (
      <Fragment key={g.model}>
        <tr className={"mgr-bk-group" + (on ? " open" : "")}>
          <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("fw.pickGroup").replace("{m}", g.model)}
            checked={nPicked === ids.length} ref={(el) => { if (el) el.indeterminate = nPicked > 0 && nPicked < ids.length; }}
            onChange={(e) => pickIds(ids, e.target.checked)} /></td>
          <td className="mgr-name mgr-nowrap">
            <button className="mgr-bk-fold" aria-expanded={on} onClick={() => (lone ? setShut : setOpen)(flip(g.model))}>
              <span className="mgr-bk-caret">{on ? "▾" : "▸"}</span>{g.model}</button>
            <span className="mgr-dim mgr-bk-n">{t("fw.count").replace("{n}", g.items.length)}</span>
            {nodesTag(g)}
          </td>
          <td className="mono">{g.newest.version}</td>
          <td className="mono mgr-dim">{(g.newest.revision || "").slice(0, 12)}</td>
          <td className="mono">{g.arch}</td>
          <td className="mono">{fmtBytes(g.bytes)}</td>
          <td className="mgr-dim mgr-nowrap">{M.fmtTime(Math.max(...g.items.map((i) => i.uploaded || 0)))}</td>
          <td /><td />
        </tr>
        {on && g.items.map((i, k) => (
          <tr key={i.id} className="mgr-bk-item">
            <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("fw.pickOne")} checked={picked.has(i.id)}
              onChange={(e) => pickIds([i.id], e.target.checked)} /></td>
            <td />
            {imageCells(i, k === 0)}
          </tr>
        ))}
      </Fragment>
    );
  };
  const bulkDone = (r) => {
    setNote(t("fw.deleted").replace("{n}", r.deleted).replace("{size}", fmtBytes(r.bytes || 0))
      + (r.in_use?.length ? " " + t("fw.inUse").replace("{n}", r.in_use.length) : ""));
  };
  const bulkDelete = async (body) => {
    setErr(""); setNote("");
    try { bulkDone(await call("/api/v1/images/delete", { method: "POST", body })); setPicked(new Set()); }
    catch (e) { setErr(e.message); }
    setBulk(false); setKeepAsk(false); load();
  };
  const start = async () => {
    setAsk(false); setErr("");
    try {
      const r = await call("/api/v1/firmware/jobs", { method: "POST", body: {
        nodes: plan.map((p) => p.node.id), images: M.planImages(plan), concurrency: Number(opts.concurrency),
        stop_on_failure: opts.stop, force: opts.force } });
      setJob(r.id); setSel(new Set()); load();
    } catch (e) { setErr(e.message); }
  };
  return (
    <section className="mgr-pane mgr-stack">
      {err && <p className="set-hint err">{err}</p>}
      {job && <JobPanel key={job} t={t} call={call} id={job} onClose={() => setJob(null)} onEnded={() => load()} />}

      <HostUpdateCard t={t} call={call} />

      {/* one card (Studio 2.351.0; the user: 韌體映像放到更新節點裡面): the images are the first block of the update card, the nodes the second */}
      <div className="sys-card">
        <div className="mgr-toolbar">
          <h3 className="sys-card-title">{t("fw.batch")}</h3>
          <span className="mgr-spacer" />
          <input ref={fileRef} type="file" accept=".tgz,.tar.gz,application/gzip" hidden onChange={(e) => pick(e.target.files[0])} />
          <button className="sys-refresh" disabled={!!up} onClick={() => fileRef.current?.click()}>{t("fw.upload")}</button>
        </div>
        <p className="set-hint">{t("fw.batchLead")} {t("fw.imagesLead")}</p>
        <div className="mgr-toolbar mgr-fw-imgbar">
          <h4 className="mgr-sub">{t("fw.images")}</h4>
          {images && images.length > 0 && <span className="mgr-dim mgr-bk-n">
            {t("fw.libCount").replace("{n}", images.length).replace("{m}", groups.length).replace("{size}", fmtBytes(images.reduce((a, i) => a + (Number(i.size) || 0), 0)))}</span>}
          <span className="mgr-spacer" />
          {groups.length > 1 && (groups.some((g) => g.items.length > 1) || idleRow) && <button className="copy-btn" onClick={() => {
            setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.model))); setIdleOpen(!allOpen); }}>
            {allOpen ? t("bk.foldAll") : t("bk.openAll")}</button>}
          {olderN > 0 && <button className="copy-btn" onClick={() => setKeepAsk(true)}>{t("fw.keepNewest")}</button>}
        </div>
        {up && <p><span className="mgr-bar wide"><i style={{ width: up.pct + "%" }} />
          <b>{up.name} · {up.phase === "check" ? t("fw.checking") : up.pct + "%"}</b></span></p>}
        {note && <p className="set-hint mgr-ok">{note}</p>}
        {pickedRows.length > 0 && (
          <div className="mgr-bk-picked">
            <span>{t("fw.picked").replace("{n}", pickedRows.length).replace("{size}", fmtBytes(pickedBytes))}</span>
            <span className="mgr-spacer" />
            <button className="copy-btn" onClick={() => setPicked(new Set())}>{t("bk.unpick")}</button>
            <button className="del" onClick={() => setBulk(true)}>{t("fw.deletePicked")}</button>
          </div>
        )}
        {images && images.length === 0 && <p className="mgr-dim">{t("fw.noImages")}</p>}
        {groups.length > 0 && (
          <table className="acct-table mgr-table mgr-bk-table mgr-fw-table">
            <thead><tr><th className="mgr-bk-tick" /><th>{t("col.model")}</th><th>{t("col.firmware")}</th><th>{t("node.revision")}</th><th>{t("fw.arch")}</th>
              <th>{t("fw.size")}</th><th>{t("fw.uploaded")}</th><th>{t("fw.file")}</th><th /></tr></thead>
            <tbody>
              {used.map(groupRows)}
              {idleRow && (() => {
                const ids = idle.flatMap((g) => g.items.map((i) => i.id));
                const nPicked = ids.filter((id) => picked.has(id)).length;
                return (
                  <tr className={"mgr-bk-group mgr-fw-idle" + (idleOpen ? " open" : "")}>
                    <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("fw.pickIdle")}
                      checked={nPicked === ids.length} ref={(el) => { if (el) el.indeterminate = nPicked > 0 && nPicked < ids.length; }}
                      onChange={(e) => pickIds(ids, e.target.checked)} /></td>
                    <td colSpan={8}>
                      <button className="mgr-bk-fold" aria-expanded={idleOpen} onClick={() => setIdleOpen(!idleOpen)}>
                        <span className="mgr-bk-caret">{idleOpen ? "▾" : "▸"}</span>{t("fw.idle")}</button>
                      <span className="mgr-dim mgr-bk-n">{t("fw.idleSum").replace("{m}", idle.length).replace("{n}", ids.length)
                        .replace("{size}", fmtBytes(idle.reduce((a, g) => a + g.bytes, 0)))}: {idle.map((g) => g.model).join(", ")}</span>
                    </td>
                  </tr>
                );
              })()}
              {(!idleRow || idleOpen) && idle.map(groupRows)}
            </tbody>
          </table>
        )}
        <h4 className="mgr-sub">{t("fw.nodes")}</h4>
        {fresh.length > 0 && <p className="mgr-fw-new"><i className="mgr-newdot" />
          <span>{t("fw.newLine").replace("{n}", fresh.length)}</span>
          {!fresh.every((n) => sel.has(n.id)) && <button className="mgr-link" onClick={() => setSel((cur) => new Set([...cur, ...fresh.map((n) => n.id)]))}>
            {t("fw.newPick")}</button>}</p>}
        <table className="acct-table mgr-table">
          <thead><tr>
            <th><input type="checkbox" checked={updatable.length > 0 && updatable.every((n) => sel.has(n.id))}
              onChange={(e) => setSel(e.target.checked ? new Set(updatable.map((n) => n.id)) : new Set())} /></th>
            <th>{t("col.name")}</th><th>{t("col.model")}</th><th>{t("fw.current")}</th><th>{t("fw.to")}</th><th>{t("col.status")}</th>
          </tr></thead>
          <tbody>
            {nodes.map((n) => {
              const p = plan.find((x) => x.node.id === n.id);
              const has = M.imagesFor(images, M.imageModel(n)).length > 0;
              return (
                <tr key={n.id} className={has ? "" : "mgr-dim"}>
                  <td><input type="checkbox" disabled={!has} checked={sel.has(n.id)} onChange={() => toggle(n.id)} /></td>
                  <td className="mgr-name">{n.name}</td><td>{M.modelName(n)}<span className="mgr-line">{M.lineName(n)}</span></td>
                  <td className="mono">{n.firmware}</td>
                  <td className="mono">{!has ? t("fw.noImageFor") : p ? (p.same && !opts.force ? t("fw.sameSkip") : p.image.version)
                    : n.update ? <span className="mgr-tag new">{t("fw.newTag").replace("{v}", n.update.version)}</span> : ""}</td>
                  <td>{n.maintenance ? t("st.maint." + n.maintenance) : <StatusDot t={t} status={n.state?.status} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {models.some((m) => M.imagesFor(images, m).length > 1) && (
          <div className="set-grid">
            {models.map((m) => {
              const list = M.imagesFor(images, m);
              if (list.length < 2) return null;
              return (
                <label className="ml" key={m}><span>{t("fw.imageFor").replace("{m}", m)}</span>
                  <select value={choice[m] ?? list[0].id} onChange={(e) => setChoice({ ...choice, [m]: Number(e.target.value) })}>
                    {list.map((i) => <option key={i.id} value={i.id}>{i.version} ({(i.revision || "").slice(0, 8)})</option>)}
                  </select></label>
              );
            })}
          </div>
        )}
        <div className="mgr-opts">
          <label className="ml"><span>{t("fw.concurrency")}</span>
            <select value={opts.concurrency} onChange={(e) => setOpts({ ...opts, concurrency: Number(e.target.value) })}>
              {[1, 2, 4, 8].map((k) => <option key={k} value={k}>{k}</option>)}
            </select></label>
          <label className="mgr-check"><input type="checkbox" checked={opts.stop} onChange={(e) => setOpts({ ...opts, stop: e.target.checked })} />{t("fw.stopOnFailure")}</label>
          <label className="mgr-check"><input type="checkbox" checked={opts.force} onChange={(e) => setOpts({ ...opts, force: e.target.checked })} />{t("fw.force")}</label>
          <span className="mgr-spacer" />
          <button className="sys-refresh" disabled={!runnable.length || jobs.some((x) => x.state === "running")}
            onClick={() => setAsk(true)}>{t("fw.start").replace("{n}", runnable.length)}</button>
        </div>
      </div>

      <div className="sys-card">
        <h3 className="sys-card-title">{t("fw.jobs")}</h3>
        <JobHistory t={t} call={call} kinds={["firmware"]} stamp={stamp} onEnded={() => load()} />
      </div>

      {ask && (
        <Modal title={t("fw.confirmTitle").replace("{n}", runnable.length)} onClose={() => setAsk(false)} warn>
          <div className="modal-body">
            <p>{t("fw.confirmBody")}</p>
            <ul className="mgr-plan">
              {plan.map((p) => (
                <li key={p.node.id}><b>{p.node.name}</b> {p.node.firmware} → {p.image ? p.image.version : "–"}
                  {p.same && !opts.force && <span className="mgr-dim"> · {t("fw.sameSkip")}</span>}</li>
              ))}
            </ul>
            <p className="mgr-dim">{opts.concurrency === 1 ? t("fw.oneAtATime") : t("fw.nAtATime").replace("{n}", opts.concurrency)}
              {opts.stop ? " " + t("fw.stopsOnFailure") : ""}</p>
          </div>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
            <button className="del" onClick={start}>{t("fw.go")}</button>
          </div>
        </Modal>
      )}
      {delImg && (
        <Modal title={t("fw.deleteTitle").replace("{v}", `${delImg.model} ${delImg.version}`)} onClose={() => setDelImg(null)} warn>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setDelImg(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={async () => {
              try { await call(`/api/v1/images/${delImg.id}`, { method: "DELETE" }); } catch (e) { setErr(e.message); }
              setDelImg(null); setPicked((cur) => { const x = new Set(cur); x.delete(delImg.id); return x; }); load();
            }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
      {bulk && (() => {
        const per = M.imageGroups(pickedRows, nodes);
        const emptied = per.filter((p) => (groups.find((g) => g.model === p.model)?.items.length || 0) === p.items.length);
        return (
          <Modal title={t("fw.bulkTitle").replace("{n}", pickedRows.length)} onClose={() => setBulk(false)} warn>
            <ul className="mgr-bk-bulk">
              {per.map((p) => <li key={p.model}>{t("fw.bulkOf").replace("{m}", p.model).replace("{n}", p.items.length)
                .replace("{v}", p.items.map((i) => i.version).join(", "))}</li>)}
            </ul>
            {emptied.map((p) => <p key={p.model} className="set-hint err">{t("fw.bulkAll").replace("{m}", p.model)}</p>)}
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setBulk(false)}>{t("common.cancel")}</button>
              <button className="del" onClick={() => bulkDelete({ ids: pickedRows.map((i) => i.id) })}>{t("fw.deletePicked")}</button>
            </div>
          </Modal>
        );
      })()}
      {keepAsk && (() => {
        const drop = groups.filter((g) => g.older.length);
        const bytes = drop.reduce((a, g) => a + g.items.slice(1).reduce((b, i) => b + (Number(i.size) || 0), 0), 0);
        const running = drop.flatMap((g) => g.items.slice(1).filter((i) => runBy(i)).map((i) => ({ i, by: runBy(i) })));
        return (
          <Modal title={t("fw.keepTitle")} onClose={() => setKeepAsk(false)} warn>
            <p>{t("fw.keepBody")}</p>
            <ul className="mgr-bk-bulk">
              {drop.map((g) => <li key={g.model}>{t("fw.keepRow").replace("{m}", g.model).replace("{v}", g.newest.version)
                .replace("{n}", g.older.length).replace("{size}", fmtBytes(g.items.slice(1).reduce((b, i) => b + (Number(i.size) || 0), 0)))}</li>)}
            </ul>
            {running.map(({ i, by }) => <p key={i.id} className="set-hint">{t("fw.keepRunning").replace("{v}", `${i.model} ${i.version}`).replace("{nodes}", by)}</p>)}
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setKeepAsk(false)}>{t("common.cancel")}</button>
              <button className="del" onClick={() => bulkDelete({ keep_newest: true, models: drop.map((g) => g.model) })}>
                {t("fw.keepGo").replace("{n}", olderN).replace("{size}", fmtBytes(bytes))}</button>
            </div>
          </Modal>
        );
      })()}
    </section>
  );
}

function BackupsView({ t, call }) {
  const [nodes, setNodes] = useState([]);
  const [rows, setRows] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [stamp, setStamp] = useState(0);              // bumped by load(): the history reads its first page again
  const [sched, setSched] = useState(null);
  const [usage, setUsage] = useState(null);     // what the backups take on disk, and what is free
  const [form, setForm] = useState(null);
  const [sel, setSel] = useState(null);           // null: every node
  const [only, setOnly] = useState("");
  const [job, setJob] = useState(null);
  const [del, setDel] = useState(null);
  const [restore, setRestore] = useState(null);
  const [restarting, setRestarting] = useState(false);
  const [withHost, setWithHost] = useState(true);   // the manager itself is one of the things "back up now" backs up
  const [hostBusy, setHostBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  // the list by whose backups they are, folded (manager 0.21.0; the user, 2026-12-09: 備份清單如果所有節點都顯示
  // 可能會很多 ... 新增大量勾選刪除功能 ... 加節點還原功能)
  const [open, setOpen] = useState(() => new Set());        // the groups unfolded
  const [shut, setShut] = useState(() => new Set());        // ...and folded, where a lone group starts open
  const [whole, setWhole] = useState(() => new Set());      // groups showing every backup, not the newest ten
  const [picked, setPicked] = useState(() => new Set());    // backup ids ticked
  const [bulk, setBulk] = useState(false);
  const [nres, setNres] = useState(null);                   // { b, node, typed }: a node's backup about to go back
  const jobRef = useRef(null);
  const offset = -new Date().getTimezoneOffset();
  const load = useCallback(async () => {
    try {
      const [n, b, j, s] = await Promise.all([call("/api/v1/nodes"), call("/api/v1/backups?limit=5000"),
        call("/api/v1/jobs?kind=backup,restore&limit=10"), call("/api/v1/settings/backup-schedule")]);
      setNodes(n.nodes); setRows(b.backups); setUsage({ ...(b.usage || {}), disk: b.disk }); setJobs(j.jobs); setSched(s); setErr("");
      setStamp((x) => x + 1);
      setForm((f) => f ?? { enabled: s.enabled, time: M.utcMinuteToLocal(s.utc_minute, offset), keep: s.keep, keep_host: s.keep_host ?? 7 });
      const run = j.jobs.find((x) => x.state === "running");
      if (run) setJob((cur) => cur ?? run.id);
    } catch (e) { if (e.status !== 401) setErr(e.message); }
  }, [call, offset]);
  useEffect(() => { load(); }, [load]);
  const chosen = sel ?? new Set(nodes.map((n) => n.id));
  const toggle = (id) => setSel(() => { const x = new Set(chosen); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const backupNow = async () => {
    setErr("");
    try {
      if (withHost) {                                   // the manager itself first (synchronous: a few seconds, the plugins' databases included)
        setHostBusy("make");
        try { await call("/api/v1/host-backups", { method: "POST" }); } finally { setHostBusy(""); }
      }
      if (chosen.size) {
        const all = chosen.size === nodes.length;
        const r = await call("/api/v1/backups/jobs", { method: "POST", body: { nodes: all ? [] : [...chosen] } });
        setJob(r.id);
      } else {
        await load();
      }
    } catch (e) { setErr(e.message); }
  };
  const saveSched = async () => {
    setErr(""); setMsg("");
    const um = M.localToUtcMinute(form.time, offset);
    if (um == null) { setErr(t("bk.badTime")); return; }
    try {
      const s = await call("/api/v1/settings/backup-schedule", { method: "PUT",
        body: { enabled: form.enabled, utc_minute: um, keep: Number(form.keep), keep_host: Number(form.keep_host) } });
      setSched(s); setMsg(t("common.saved")); await load();
    } catch (e) { setErr(e.message); }
  };
  const groups = M.backupGroups(rows, nodes).filter((g) => !only || String(g.node_id) === only);
  // a lone group (one node shown, or backups of one only -- a manager with no node backups yet) starts open
  const lone = groups.length === 1;
  const isOpen = (g) => (lone ? !shut.has(g.key) : open.has(g.key));
  const flip = (key) => (cur) => { const x = new Set(cur); if (x.has(key)) x.delete(key); else x.add(key); return x; };
  const pickedRows = (rows || []).filter((b) => picked.has(b.id));
  const pickedBytes = pickedRows.reduce((a, b) => a + (Number(b.size) || 0), 0);
  const pickIds = (ids, on) => setPicked((cur) => { const x = new Set(cur); for (const id of ids) { if (on) x.add(id); else x.delete(id); } return x; });
  const SHOWN = 10;
  const bulkDelete = async () => {
    setErr("");
    try { await call("/api/v1/backups/delete", { method: "POST", body: { ids: pickedRows.map((b) => b.id) } }); setPicked(new Set()); }
    catch (e) { setErr(e.message); }
    setBulk(false); load();
  };
  const nodeRestore = async () => {
    const { b } = nres;
    setNres(null); setErr(""); setMsg("");
    try {
      const r = await call(`/api/v1/backups/${b.id}/restore`, { method: "POST" });
      if (r.job) {                // its card sits at the top of the page, which a row far down the list scrolled off
        setJob(r.job.id);
        setTimeout(() => jobRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
      }
      load();
    } catch (e) { setErr(e.message); }
  };
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const hostUpload = async (file) => {
    if (!file) return;
    setErr(""); setHostBusy("upload");
    try { await uploadFile("/api/v1/host-backups/upload", file, () => {}); await load(); }
    catch (e) { setErr(e.message); } finally { setHostBusy(""); }
  };
  const doRestore = async () => {
    const b = restore;
    setRestore(null); setErr("");
    try {
      await call(`/api/v1/backups/${b.id}/restore`, { method: "POST" });
      setRestarting(true);
      await sleep(4000);
      for (let i = 0; i < 60; i++) {
        try { const r = await fetch("/api/v1/version", { cache: "no-store" }); if (r.ok) break; } catch { /* restarting */ }
        await sleep(1000);
      }
      window.location.reload();
    } catch (e) { setErr(e.message); setRestarting(false); }
  };
  const nodeName = (b) => (b.node_id === 0 ? t("bk.hostName") : b.node_name);
  return (
    <section className="mgr-pane mgr-stack">
      {err && <p className="set-hint err">{err}</p>}
      {restarting && <p className="set-hint">{t("bk.restarting")}</p>}
      <div ref={jobRef}>{job && <JobPanel key={job} t={t} call={call} id={job} onClose={() => setJob(null)} onEnded={() => load()} />}</div>
      <div className="mgr-settings">
        <div className="sys-card">
          <h3 className="sys-card-title">{t("bk.now")}</h3>
          <p className="set-hint">{t("bk.nowLead")}</p>
          <div className="mgr-checks">
            <label className="mgr-check"><input type="checkbox" checked={withHost} onChange={(e) => setWithHost(e.target.checked)} /><b>{t("bk.hostName")}</b></label>
            {nodes.map((n) => (
              <label key={n.id} className="mgr-check"><input type="checkbox" checked={chosen.has(n.id)} onChange={() => toggle(n.id)} />{n.name}</label>
            ))}
          </div>
          <p className="set-hint dim">{t("bk.hostLead")}</p>
          <div className="mgr-buttons left">
            <button className="sys-refresh" disabled={(!chosen.size && !withHost) || !!hostBusy || jobs.some((x) => x.state === "running")} onClick={backupNow}>
              {hostBusy === "make" ? t("bk.hostMaking") : t("bk.go").replace("{n}", chosen.size + (withHost ? 1 : 0))}</button>
            <label className="copy-btn mgr-filebtn">{hostBusy === "upload" ? t("bk.hostUploading") : t("bk.hostUpload")}
              <input type="file" accept=".tgz,application/gzip" hidden disabled={!!hostBusy}
                onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; hostUpload(f); }} /></label>
          </div>
          <p className="set-hint dim">{t("bk.hostHint")}</p>
        </div>
        <div className="sys-card">
          <h3 className="sys-card-title">{t("bk.daily")}</h3>
          {form && (
            <>
              <label className="mgr-check"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />{t("bk.dailyOn")}</label>
              <div className="set-grid">
                <label className="ml"><span>{t("bk.time")}</span>
                  <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
                <label className="ml"><span>{t("bk.keep")}</span>
                  <input type="number" min={1} max={1000} value={form.keep} onChange={(e) => setForm({ ...form, keep: e.target.value })} /></label>
                <label className="ml"><span>{t("bk.keepHost")}</span>
                  <input type="number" min={1} max={1000} value={form.keep_host} onChange={(e) => setForm({ ...form, keep_host: e.target.value })} /></label>
              </div>
              <p className="set-hint dim">{t("bk.dailyHint")}{sched?.last_day ? " " + t("bk.lastDay").replace("{d}", sched.last_day) : ""}</p>
              <button className="sys-refresh" onClick={saveSched}>{t("common.save")}</button>{msg && <span className="mgr-ok"> {msg}</span>}
            </>
          )}
        </div>
      </div>
      <div className="sys-card">
        <div className="mgr-toolbar">
          <h3 className="sys-card-title">{t("bk.list")}</h3>
          <span className="mgr-spacer" />
          {groups.length > 1 && <button className="copy-btn" onClick={() => setOpen(open.size >= groups.length ? new Set() : new Set(groups.map((g) => g.key)))}>
            {open.size >= groups.length ? t("bk.foldAll") : t("bk.openAll")}</button>}
          {groups.some((g) => g.items.length > 1) && <button className="copy-btn" onClick={() => pickIds(M.olderBackupIds(groups), true)}>{t("bk.pickOlder")}</button>}
          <select value={only} onChange={(e) => setOnly(e.target.value)}>
            <option value="">{t("bk.allNodes")}</option>
            <option value="0">{t("bk.hostName")}</option>
            {nodes.map((n) => <option key={n.id} value={String(n.id)}>{n.name}</option>)}
          </select>
        </div>
        {usage && usage.host && (
          <p className="set-hint dim mgr-bk-usage">
            {t("bk.usage").replace("{hn}", usage.host.n).replace("{h}", fmtBytes(usage.host.bytes)).replace("{nn}", usage.nodes.n).replace("{n}", fmtBytes(usage.nodes.bytes))}
            {usage.disk ? " " + t("bk.usageDisk").replace("{free}", fmtBytes(usage.disk.free)).replace("{total}", fmtBytes(usage.disk.total)) : ""}
          </p>
        )}
        {pickedRows.length > 0 && (
          <div className="mgr-bk-picked">
            <span>{t("bk.picked").replace("{n}", pickedRows.length).replace("{size}", fmtBytes(pickedBytes))}</span>
            <span className="mgr-spacer" />
            <button className="copy-btn" onClick={() => setPicked(new Set())}>{t("bk.unpick")}</button>
            <button className="del" onClick={() => setBulk(true)}>{t("bk.deletePicked")}</button>
          </div>
        )}
        {rows && groups.length === 0 && <p className="mgr-dim">{t("bk.none")}</p>}
        {groups.length > 0 && (
          <table className="acct-table mgr-table mgr-bk-table">
            <thead><tr><th className="mgr-bk-tick" /><th>{t("ev.node")}</th><th>{t("ev.time")}</th><th>{t("fw.size")}</th><th>{t("col.firmware")}</th><th>{t("bk.by")}</th><th /></tr></thead>
            <tbody>
              {groups.map((g) => {
                const on = isOpen(g);
                const ids = g.items.map((b) => b.id);
                const nPicked = ids.filter((id) => picked.has(id)).length;
                const list = whole.has(g.key) ? g.items : g.items.slice(0, SHOWN);
                const name = g.host ? t("bk.hostName") : g.name;
                return (
                  <Fragment key={g.key}>
                    <tr className={"mgr-bk-group" + (on ? " open" : "")}>
                      <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("bk.pickGroup").replace("{n}", name)}
                        checked={nPicked === ids.length} ref={(el) => { if (el) el.indeterminate = nPicked > 0 && nPicked < ids.length; }}
                        onChange={(e) => pickIds(ids, e.target.checked)} /></td>
                      <td className="mgr-name">
                        <button className="mgr-bk-fold" aria-expanded={on} onClick={() => (lone ? setShut : setOpen)(flip(g.key))}>
                          <span className="mgr-bk-caret">{on ? "▾" : "▸"}</span>{name}</button>
                        {g.gone && <span className="mgr-tag">{t("bk.gone")}</span>}
                        <span className="mgr-dim mgr-bk-n">{g.items.length === 1 ? t("bk.count1") : t("bk.count").replace("{n}", g.items.length)}</span>
                      </td>
                      <td className="mono mgr-nowrap mgr-dim">{t("bk.latest").replace("{d}", M.fmtTime(g.latest.ts))}</td>
                      <td className="mono">{fmtBytes(g.bytes)}</td>
                      <td className="mono mgr-dim">{g.latest.firmware}</td>
                      <td />
                      <td />
                    </tr>
                    {on && list.map((b) => {
                      const node = g.host ? null : nodeById.get(b.node_id);
                      const why = g.host ? "" : M.restoreProblem(b, node);
                      return (
                        <tr key={b.id} className="mgr-bk-item">
                          <td className="mgr-bk-tick"><input type="checkbox" aria-label={t("bk.pickOne")} checked={picked.has(b.id)}
                            onChange={(e) => pickIds([b.id], e.target.checked)} /></td>
                          <td />
                          <td className="mono mgr-nowrap">{M.fmtTime(b.ts)}</td>
                          <td className="mono">{fmtBytes(b.size)}</td>
                          <td className="mono">{b.firmware}{b.note && <div className="mgr-dim mgr-bk-note">{b.note}</div>}</td>
                          <td>{b.origin === "schedule" ? t("bk.bySchedule") : b.origin === "found on disk" ? t("bk.foundOnDisk") : b.origin}</td>
                          <td className="mgr-act">
                            <a className="copy-btn" href={`/api/v1/backups/${b.id}/download`}>{t("bk.download")}</a>
                            {g.host ? <button className="copy-btn" disabled={restarting} onClick={() => setRestore(b)}>{t("bk.restore")}</button>
                              : <button className="copy-btn" disabled={!!why || jobs.some((x) => x.state === "running")} title={why ? t(why) : ""}
                                  onClick={() => setNres({ b, node, typed: "" })}>{t("bk.restore")}</button>}
                            <button className="del" onClick={() => setDel(b)}>{t("common.delete")}</button>
                          </td>
                        </tr>
                      );
                    })}
                    {on && g.items.length > SHOWN && (
                      <tr className="mgr-bk-item"><td /><td /><td colSpan={5}>
                        <button className="copy-btn" onClick={() => setWhole(flip(g.key))}>
                          {whole.has(g.key) ? t("bk.less") : t("bk.more").replace("{n}", g.items.length - SHOWN)}</button></td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="set-hint dim">{t("bk.restoreHint")}</p>
      </div>
      <div className="sys-card">
        <h3 className="sys-card-title">{t("bk.jobs")}</h3>
        <JobHistory t={t} call={call} kinds={["backup", "restore"]} stamp={stamp} onEnded={() => load()} />
      </div>
      {del && (
        <Modal title={t("bk.deleteTitle").replace("{n}", nodeName(del)).replace("{d}", M.fmtTime(del.ts))} onClose={() => setDel(null)} warn>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setDel(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={async () => {
              try { await call(`/api/v1/backups/${del.id}`, { method: "DELETE" }); } catch (e) { setErr(e.message); }
              setDel(null); load();
            }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
      {bulk && (() => {
        const per = M.backupGroups(pickedRows, nodes);
        const all = M.backupGroups(rows, nodes);
        const emptied = per.filter((g) => (all.find((a) => a.key === g.key)?.items.length || 0) === g.items.length);
        return (
          <Modal title={t("bk.bulkTitle").replace("{n}", pickedRows.length)} onClose={() => setBulk(false)} warn>
            <ul className="mgr-bk-bulk">
              {per.map((g) => <li key={g.key}>{t("bk.bulkOf").replace("{name}", g.host ? t("bk.hostName") : g.name).replace("{n}", g.items.length)}</li>)}
            </ul>
            {emptied.map((g) => <p key={g.key} className="set-hint err">{t("bk.bulkAll").replace("{n}", g.host ? t("bk.hostName") : g.name)}</p>)}
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setBulk(false)}>{t("common.cancel")}</button>
              <button className="del" onClick={bulkDelete}>{t("bk.deletePicked")}</button>
            </div>
          </Modal>
        );
      })()}
      {nres && (
        <Modal title={t("bk.rnTitle").replace("{n}", nres.node.name).replace("{d}", M.fmtTime(nres.b.ts))} onClose={() => setNres(null)} warn>
          <p>{t("bk.rnBody")}</p>
          {nres.b.firmware && nres.node.firmware && nres.b.firmware !== nres.node.firmware &&
            <p className="set-hint">{t("bk.rnFw").replace("{b}", nres.b.firmware).replace("{n}", nres.node.firmware)}</p>}
          <form className="mgr-form" onSubmit={(e) => { e.preventDefault(); if (nres.typed.trim() === nres.node.name) nodeRestore(); }}>
            <label className="ml"><span>{t("bk.rnType").replace("{n}", nres.node.name)}</span>
              <input autoFocus value={nres.typed} onChange={(e) => setNres({ ...nres, typed: e.target.value })} /></label>
            <div className="mgr-buttons">
              <button type="button" className="copy-btn" onClick={() => setNres(null)}>{t("common.cancel")}</button>
              <button type="submit" className="del" disabled={nres.typed.trim() !== nres.node.name}>{t("bk.restore")}</button>
            </div>
          </form>
        </Modal>
      )}
      {restore && (
        <Modal title={t("bk.restoreTitle").replace("{d}", M.fmtTime(restore.ts))} onClose={() => setRestore(null)} warn>
          <p>{t("bk.restoreBody")}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setRestore(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={doRestore}>{t("bk.restore")}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ accounts */
function AccountsView({ t, call, me }) {
  const [users, setUsers] = useState(null);
  const [err, setErr] = useState("");
  const [make, setMake] = useState(null);
  const [reset, setReset] = useState(null);
  const [del, setDel] = useState(null);
  const load = useCallback(async () => {
    try { setUsers((await call("/api/v1/users")).users); setErr(""); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const patch = async (u, body) => {
    try { await call(`/api/v1/users/${u.id}`, { method: "PATCH", body }); load(); } catch (e) { setErr(e.message); }
  };
  return (
    <section className="mgr-pane">
      <div className="mgr-toolbar">
        <h3 className="mgr-h3">{t("acc.title")}</h3>
        <span className="mgr-spacer" />
        <button className="sys-refresh" onClick={() => setMake({ username: "", password: "", priv: 1 })}>{t("acc.add")}</button>
      </div>
      <p className="set-hint">{t("acc.lead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {users && (
        <table className="acct-table mgr-table">
          <thead><tr><th>{t("acc.name")}</th><th>{t("acc.source")}</th><th>{t("acc.level")}</th><th>{t("acc.lastLogin")}</th><th>{t("acc.state")}</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.username}</b>{u.id === me.id && <span className="mgr-tag">{t("acc.you")}</span>}</td>
                <td className={u.source === "local" ? "mgr-dim" : ""}>{u.source === "local" ? t("acc.local") : M.sourceName(u.source)}</td>
                <td>
                  {u.source === "local" ? (
                    <select value={u.priv} onChange={(e) => patch(u, { priv: Number(e.target.value) })}>
                      {M.PRIV_LEVELS.map((p) => <option key={p} value={p}>{t("role." + M.roleOf(p))}</option>)}
                    </select>
                  ) : <span title={t("acc.serverLevel")}>{t("role." + M.roleOf(u.priv))}</span>}
                </td>
                <td className="mgr-dim">{u.last_login ? `${M.fmtTime(u.last_login)} · ${u.last_from}` : t("acc.never")}</td>
                <td>
                  {u.locked && <span className="mgr-badge warn">{t("acc.locked")}</span>}
                  {u.disabled && <span className="mgr-badge">{t("acc.disabled")}</span>}
                  {u.must_change && <span className="mgr-badge">{t("acc.mustChange")}</span>}
                </td>
                <td className="mgr-act">
                  {u.locked && <button className="copy-btn" onClick={() => patch(u, { unlock: true })}>{t("acc.unlock")}</button>}
                  {u.source === "local" && <button className="copy-btn" onClick={() => setReset({ u, password: "" })}>{t("acc.reset")}</button>}
                  {u.id !== me.id && <button className="copy-btn" onClick={() => patch(u, { disabled: !u.disabled })}>
                    {u.disabled ? t("acc.enable") : t("acc.disable")}</button>}
                  {u.id !== me.id && <button className="del" onClick={() => setDel(u)}>{t("common.delete")}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {make && (
        <Modal title={t("acc.add")} onClose={() => setMake(null)}>
          <form className="mgr-form" onSubmit={async (e) => {
            e.preventDefault();
            try { await call("/api/v1/users", { method: "POST", body: make }); setMake(null); load(); } catch (ex) { setMake({ ...make, err: ex.message }); }
          }}>
            <label className="ml"><span>{t("acc.name")}</span><input autoFocus value={make.username} onChange={(e) => setMake({ ...make, username: e.target.value })} /></label>
            <label className="ml"><span>{t("acc.initialPassword")}</span><input type="password" autoComplete="new-password" value={make.password} onChange={(e) => setMake({ ...make, password: e.target.value })} /></label>
            <label className="ml"><span>{t("acc.level")}</span>
              <select value={make.priv} onChange={(e) => setMake({ ...make, priv: Number(e.target.value) })}>
                {M.PRIV_LEVELS.map((p) => <option key={p} value={p}>{t("role." + M.roleOf(p))}</option>)}
              </select></label>
            <p className="set-hint">{t("acc.levelHint." + M.roleOf(make.priv))}</p>
            <p className="set-hint dim">{t("acc.firstChange")}</p>
            {make.err && <p className="set-hint err">{make.err}</p>}
            <div className="mgr-buttons">
              <button type="button" className="copy-btn" onClick={() => setMake(null)}>{t("common.cancel")}</button>
              <button className="sys-refresh" disabled={!make.username.trim() || !make.password}>{t("acc.create")}</button>
            </div>
          </form>
        </Modal>
      )}
      {reset && (
        <Modal title={t("acc.resetTitle").replace("{name}", reset.u.username)} onClose={() => setReset(null)}>
          <form className="mgr-form" onSubmit={async (e) => {
            e.preventDefault();
            try { await call(`/api/v1/users/${reset.u.id}`, { method: "PATCH", body: { password: reset.password } }); setReset(null); load(); }
            catch (ex) { setReset({ ...reset, err: ex.message }); }
          }}>
            <label className="ml"><span>{t("acc.newPassword")}</span><input autoFocus type="password" autoComplete="new-password" value={reset.password}
              onChange={(e) => setReset({ ...reset, password: e.target.value })} /></label>
            <p className="set-hint dim">{t("acc.resetHint")}</p>
            {reset.err && <p className="set-hint err">{reset.err}</p>}
            <div className="mgr-buttons">
              <button type="button" className="copy-btn" onClick={() => setReset(null)}>{t("common.cancel")}</button>
              <button className="sys-refresh" disabled={!reset.password}>{t("acc.reset")}</button>
            </div>
          </form>
        </Modal>
      )}
      {del && (
        <Modal title={t("acc.deleteTitle").replace("{name}", del.username)} onClose={() => setDel(null)} warn>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setDel(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={async () => {
              try { await call(`/api/v1/users/${del.id}`, { method: "DELETE" }); } catch (ex) { setErr(ex.message); }
              setDel(null); load();
            }}>{t("common.delete")}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ audit */
/* Searched on the manager like the events (0.14.0), a page of 200 at a time, and kept for as many days as the
   card under the toolbar says (365 by default, 0 = every row; the rows past it go at once and then every ten
   minutes). */
const AUDIT_ACTIONS = ["", "login", "node.", "plugin.", "settings", "account", "backup", "host.", "capture.", "mcp.", "cli", "audit."];

function AuditView({ t, call }) {
  const [rows, setRows] = useState(null);         // newest first
  const [more, setMore] = useState(false);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [range, setRange] = useState("");
  const [days, setDays] = useState("");
  const [keepMsg, setKeepMsg] = useState("");
  const [askKeep, setAskKeep] = useState(null);   // a shorter retention waits for a confirm: rows will go
  const qd = useDebounced(q.trim(), 350);
  const filter = useMemo(() => {
    const p = new URLSearchParams();
    if (qd) p.set("q", qd);
    if (action) p.set("action", action);
    const span = LOG_RANGES.find(([k]) => k === range)?.[1];
    if (span) p.set("from", String(Math.floor(Date.now() / 1000) - span));
    return p.toString();
  }, [qd, action, range]);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await call(`/api/v1/audit?limit=200${filter ? "&" + filter : ""}`);
      setRows(r.audit.slice().reverse()); setMore(!!r.more); setInfo(r.info || null); setErr("");
      setDays((d) => (d === "" && r.info ? String(r.info.keep_days) : d));
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }, [call, filter]);
  useEffect(() => { load(); }, [load]);
  const older = async () => {
    if (!rows?.length) return;
    setBusy(true);
    try {
      const r = await call(`/api/v1/audit?limit=200&before=${rows[rows.length - 1].id}${filter ? "&" + filter : ""}`);
      setRows((x) => [...x, ...r.audit.slice().reverse()]); setMore(!!r.more); setErr("");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const saveKeep = async (confirmed) => {
    setKeepMsg("");
    const n = Number(days);
    if (days.trim() === "" || !Number.isInteger(n) || n < 0 || n > 3650) { setKeepMsg(t("audit.keepBad")); return; }
    if (!confirmed && info && n && (!info.keep_days || n < info.keep_days)) { setAskKeep(n); return; }
    setAskKeep(null);
    try {
      const r = await call("/api/v1/audit/retention", { method: "PUT", body: { days: n } });
      setInfo(r.info);
      setKeepMsg(r.removed ? t("audit.keepRemoved").replace("{n}", r.removed.toLocaleString()) : t("common.saved"));
      load();
    } catch (e) { setKeepMsg(e.message); }
  };
  return (
    <section className="mgr-pane">
      <div className="mgr-toolbar">
        <input className="mgr-search" placeholder={t("audit.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="mgr-range" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t("audit.action")}>
          {AUDIT_ACTIONS.map((a) => <option key={a} value={a}>{a ? a.replace(/\.$/, "") + (a.endsWith(".") ? ".*" : "") : t("audit.allActions")}</option>)}
        </select>
        <select className="mgr-range" value={range} onChange={(e) => setRange(e.target.value)} aria-label={t("log.range")}>
          {LOG_RANGES.map(([k]) => <option key={k} value={k}>{t("log.range." + (k || "all"))}</option>)}
        </select>
        <button className="copy-btn" onClick={load}>{t("common.refresh")}</button>
        <span className="mgr-spacer" />
        <LogExport t={t} what="audit" filter={filter} none={!rows || rows.length === 0} />
      </div>
      <p className="set-hint">{t("audit.lead")}</p>
      <div className="mgr-keep">
        <label className="ml"><span>{t("audit.keepDays")}</span>
          <input type="number" min={0} max={3650} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <button className="copy-btn" onClick={() => saveKeep(false)} disabled={!info || String(info.keep_days) === days.trim()}>{t("common.save")}</button>
        <span className="mgr-dim">{info ? t("audit.keepInfo").replace("{rows}", info.rows.toLocaleString())
          .replace("{oldest}", info.oldest ? M.fmtTime(info.oldest) : "—") + " · " + t(info.keep_days ? "audit.keepN" : "audit.keepAll").replace("{n}", info.keep_days) : ""}</span>
        {keepMsg && <span className="mgr-dim">{keepMsg}</span>}
      </div>
      {err && <p className="set-hint err">{err}</p>}
      <table className="acct-table mgr-table">
        <thead><tr><th>{t("ev.time")}</th><th>{t("audit.who")}</th><th>{t("audit.from")}</th><th>{t("audit.action")}</th><th>{t("audit.detail")}</th></tr></thead>
        <tbody>
          {(rows || []).map((r) => (
            <tr key={r.id}>
              <td className="mono mgr-nowrap">{M.fmtTime(r.ts)}</td><td>{r.who}</td><td className="mono">{r.ip}</td>
              <td className="mono">{r.action}</td><td>{r.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows && rows.length === 0 && !busy && <p className="mgr-dim">{t("log.noMatch")}</p>}
      <div className="mgr-logfoot">
        <span className="mgr-dim">{t("log.shown").replace("{n}", String((rows || []).length))}</span>
        {more && <button className="copy-btn" disabled={busy} onClick={older}>{busy ? t("app.loading") : t("log.older")}</button>}
      </div>
      {askKeep != null && (
        <Modal title={t("audit.keepAskTitle")} onClose={() => setAskKeep(null)} warn>
          <p className="modal-body">{t("audit.keepAsk").replace("{n}", askKeep)}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAskKeep(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={() => saveKeep(true)}>{t("audit.keepGo").replace("{n}", askKeep)}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ traffic */
function useWidth(ref) {
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((es) => setW(Math.max(240, Math.floor(es[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/* Lines over time on one axis: a legend for two or more, direct end labels for
   up to four when they do not collide, a 10% wash under at most two, and a
   crosshair readout of every series at the nearest time (pointer or arrow keys).
   A series with a `peak` (the highest reading of each slot, beside its mean) has it
   as a thin line of its own colour, the axis reaches it, and the highest is marked. */
function LineChart({ t, series, from, to, res, height = 220, fmt = M.fmtBps, area = false }) {
  const box = useRef(null);
  const width = useWidth(box);
  const [hi, setHi] = useState(null);
  const times = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => a - b), [series]);
  const lookup = useMemo(() => series.map((s) => new Map(s.points)), [series]);
  const peaks = useMemo(() => series.map((s) => (s.peak ? new Map(s.peak) : null)), [series]);
  const high = M.topPeak(series);
  const max = Math.max(0, ...series.flatMap((s) => [...s.points, ...(s.peak || [])].map((p) => p[1])));
  const ticks = M.niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const labelled = series.length >= 1 && series.length <= 4;
  const pad = { l: 64, r: labelled ? 92 : 16, t: high ? 26 : 12, b: 26 };
  const W = width, H = height;
  const x = (tt) => pad.l + ((tt - from) / Math.max(1, to - from)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const base = y(0);
  const gap = res * 1.5;
  // end labels: the last value of each series, all of them or none if two would collide
  const ends = series.map((s, i) => ({ i, p: s.points[s.points.length - 1] })).filter((e) => e.p);
  const ys = ends.map((e) => y(e.p[1])).sort((a, b) => a - b);
  const endLabels = labelled && ends.length > 0 && ys.every((v, i) => i === 0 || v - ys[i - 1] >= 14);
  const pick = (clientX) => {
    const r = box.current.getBoundingClientRect();
    const tt = from + ((clientX - r.left - pad.l) / Math.max(1, W - pad.l - pad.r)) * (to - from);
    setHi(M.nearestIndex(times, tt));
  };
  const key = (e) => {
    if (!times.length) return;
    if (e.key === "ArrowLeft") { setHi((h) => Math.max(0, (h ?? times.length) - 1)); e.preventDefault(); }
    if (e.key === "ArrowRight") { setHi((h) => Math.min(times.length - 1, (h ?? -1) + 1)); e.preventDefault(); }
  };
  const ht = hi != null && hi >= 0 ? times[hi] : null;
  const span = to - from;
  return (
    <div className="mgr-chart" ref={box}>
      {series.length >= 2 && (
        <div className="mgr-legend">
          {series.flatMap((s) => [
            <span key={s.key}><i style={{ background: `var(--viz-${s.slot})` }} />{s.label}{s.peak && ` ${t("tr.mean")}`}</span>,
            s.peak && <span key={s.key + "p"}><i className="peak" style={{ background: `var(--viz-${s.slot})` }} />{s.label} {t("tr.peakOf")}</span>,
          ])}
        </div>
      )}
      <svg width={W} height={H} role="img" aria-label={series.map((s) => s.label).join(", ")} tabIndex={0}
        onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setHi(null)} onKeyDown={key} onBlur={() => setHi(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? "mgr-axis" : "mgr-grid"} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="mgr-tick">{fmt(v)}</text>
          </g>
        ))}
        {M.timeTicks(from, to, W - pad.l - pad.r).map((tt) => (
          <text key={tt} x={x(tt)} y={H - 6} textAnchor="middle" className="mgr-tick">{M.fmtTick(tt, span)}</text>
        ))}
        {area && series.length <= 2 && series.map((s) => {
          const d = M.linePath(s.peak || s.points, x, y, gap);
          return d.split("M").filter(Boolean).map((seg, k) => {
            const pts = seg.split("L");
            const first = pts[0].split(",")[0], last = pts[pts.length - 1].split(",")[0];
            return <path key={s.key + k} d={`M${seg}L${last},${base}L${first},${base}Z`} style={{ fill: `var(--viz-${s.slot})` }} className="mgr-area" />;
          });
        })}
        {series.map((s) => s.peak && <path key={s.key} d={M.linePath(s.peak, x, y, gap)} style={{ stroke: `var(--viz-${s.slot})` }} className="mgr-line peak" />)}
        {series.map((s) => <path key={s.key} d={M.linePath(s.points, x, y, gap)} style={{ stroke: `var(--viz-${s.slot})` }} className="mgr-line" />)}
        {ends.map((e) => <circle key={e.i} cx={x(e.p[0])} cy={y(e.p[1])} r={4} style={{ fill: `var(--viz-${series[e.i].slot})` }} className="mgr-dot" />)}
        {endLabels && ends.map((e) => (
          <text key={"l" + e.i} x={x(e.p[0]) + 8} y={y(e.p[1]) + 4} className="mgr-endlabel">{series[e.i].label}</text>
        ))}
        {high && (
          <g className="mgr-high">
            <circle cx={x(high.t)} cy={y(high.v)} r={4} style={{ fill: `var(--viz-${series[high.i].slot})` }} className="mgr-dot" />
            <text x={x(high.t)} y={y(high.v) - 10} className="mgr-peaklabel"
              textAnchor={x(high.t) < pad.l + 110 ? "start" : x(high.t) > W - pad.r - 20 ? "end" : "middle"}>
              {`${series[high.i].label} ${t("tr.peakOf")} ${fmt(high.v)} · ${M.fmtWhen(high.t, span)}`}</text>
          </g>
        )}
        {ht != null && (
          <g>
            <line x1={x(ht)} x2={x(ht)} y1={pad.t} y2={base} className="mgr-cross" />
            {series.map((s, i) => lookup[i].has(ht) && (
              <circle key={s.key} cx={x(ht)} cy={y(lookup[i].get(ht))} r={4} style={{ fill: `var(--viz-${s.slot})` }} className="mgr-dot" />
            ))}
          </g>
        )}
      </svg>
      {ht != null && (
        <div className="mgr-tip" style={{ left: Math.min(x(ht) + 12, W - 200), top: 8 + (series.length >= 2 ? 24 : 0) }}>
          <div className="mgr-tip-when">{M.fmtWhen(ht, span)}</div>
          {series.flatMap((s, i) => [
            <div key={s.key} className="mgr-tip-row"><i style={{ background: `var(--viz-${s.slot})` }} />
              <b>{lookup[i].has(ht) ? fmt(lookup[i].get(ht)) : "–"}</b><span>{s.label}{s.peak && ` ${t("tr.mean")}`}</span></div>,
            peaks[i] && <div key={s.key + "p"} className="mgr-tip-row"><i className="peak" style={{ background: `var(--viz-${s.slot})` }} />
              <b>{peaks[i].has(ht) ? fmt(peaks[i].get(ht)) : "–"}</b><span>{s.label} {t("tr.peakOf")}</span></div>,
          ])}
        </div>
      )}
      {!times.length && <div className="mgr-chart-empty">{t("tr.noData")}</div>}
    </div>
  );
}

function SeriesTable({ t, series: given, span, fmt = M.fmtBps }) {
  const series = given.flatMap((s) => (s.peak ? [{ ...s, label: `${s.label} ${t("tr.mean")}` },
    { key: s.key + "p", label: `${s.label} ${t("tr.peakOf")}`, points: s.peak }] : [s]));
  const times = [...new Set(series.flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => b - a);
  const maps = series.map((s) => new Map(s.points));
  return (
    <div className="mgr-scroll">
      <table className="acct-table mgr-table mgr-compact">
        <thead><tr><th />{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
        <tbody>{times.map((tt) => (
          <tr key={tt}><td className="mono mgr-nowrap">{M.fmtWhen(tt, span)}</td>
            {maps.map((m, i) => <td key={i} className="mono">{m.has(tt) ? fmt(m.get(tt)) : "–"}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/* A chart card with its table view a click away. */
function ChartCard({ t, title, sub, series, from, to, res, area, fmt, height, bare }) {
  const [asTable, setAsTable] = useState(false);
  const [withPeak, setWithPeak] = useState(true);     // off: the means alone, on an axis of their own
  const hasPeak = series.some((s) => s.peak);
  const shown = useMemo(() => (withPeak ? series : series.map(({ peak, ...s }) => s)), [series, withPeak]);
  return (
    <div className={bare ? "mgr-inchart" : "sys-card"}>
      <div className="mgr-toolbar">
        <h3 className="sys-card-title">{title}</h3>
        {sub && <span className="mgr-dim">{sub}</span>}
        <span className="mgr-spacer" />
        {hasPeak && !asTable && <label className="mgr-check"><input type="checkbox" checked={withPeak} onChange={(e) => setWithPeak(e.target.checked)} />{t("tr.showPeak")}</label>}
        <span className="acct-seg">
          <button className={asTable ? "" : "on"} onClick={() => setAsTable(false)}>{t("tr.chart")}</button>
          <button className={asTable ? "on" : ""} onClick={() => setAsTable(true)}>{t("tr.table")}</button>
        </span>
      </div>
      {asTable ? <SeriesTable t={t} series={series} span={to - from} fmt={fmt} />
        : <LineChart t={t} series={shown} from={from} to={to} res={res} area={area} fmt={fmt} height={height} />}
    </div>
  );
}

/* In and out over the range, small: one scale for both, a gap where nothing was recorded. */
function Spark({ values, w = 130, h = 28 }) {
  const top = Math.max(1, ...(values || []).filter(Boolean).flat());
  if (!values || values.filter(Boolean).length < 2) return <span className="mgr-dim">–</span>;
  const x = (i) => 2 + (i / Math.max(1, values.length - 1)) * (w - 4), y = (v) => h - 3 - (v / top) * (h - 6);
  const path = (k) => values.map((v, i) => (v ? `${values[i - 1] ? "L" : "M"}${x(i).toFixed(1)},${y(v[k]).toFixed(1)}` : "")).join("");
  return <svg width={w} height={h} className="mgr-spark" aria-hidden="true"><path d={path(0)} /><path d={path(1)} className="out" /></svg>;
}

function Meter({ pct }) {
  if (pct == null) return <span className="mgr-dim">–</span>;
  return (
    <span className="mgr-meter" title={`${pct}%`}>
      <span className="mgr-meter-track"><span className={pct >= 90 ? "bad" : pct >= 70 ? "warn" : ""} style={{ width: `${Math.min(100, pct)}%` }} /></span>
      <em className="mono">{pct}%</em>
    </span>
  );
}

/* One port's own chart, under the row it was picked in: in and out, each slot's mean and its highest reading. */
function PortChart({ t, call, sel, range, tick }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let gone = false;
    call(`/api/v1/traffic/port?node=${sel.node_id}&port=${encodeURIComponent(sel.port)}&range=${range}`, { background: true })
      .then((r) => { if (!gone) { setD(r); setErr(""); } }).catch((e) => { if (!gone) setErr(e.message); });
    return () => { gone = true; };
  }, [call, sel.node_id, sel.port, range, tick]);       // with the table's own refresh, or its peak runs ahead of the chart's
  const series = useMemo(() => (d ? M.portSeries(d.points, { in: t("tr.in"), out: t("tr.out") }) : []), [d, t]);
  if (!d) return <p className="mgr-dim">{err || t("app.loading")}</p>;
  return (
    <ChartCard t={t} bare title={`${d.node} ${d.port}`} series={series} from={d.from} to={d.to} res={d.res} area
      sub={[d.speed && t("tr.speed").replace("{s}", fmtSpeed(d.speed)), t(d.res === 60 ? "tr.perMin" : d.res === 600 ? "tr.perTen" : "tr.perHour")].filter(Boolean).join(" · ")} />
  );
}

/* A row that opens the port's chart under itself. */
function PortRow({ open, onToggle, span, chart, children, className = "" }) {
  return (
    <>
      <tr className={className + (open ? " on" : "")} tabIndex={0} aria-expanded={open} onClick={onToggle}
        onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onToggle(); } }}>{children}</tr>
      {open && <tr className="mgr-chartrow"><td colSpan={span}>{chart}</td></tr>}
    </>
  );
}

const WATCH_SHOWN = 8;

/* Traffic: what wants looking at, then every node's own traffic. No sum over the nodes: a broker's frames go in at
   one port and out of several, and often through more than one node, so a sum counts the same traffic over and over. */
function TrafficView({ t, call, me }) {
  const [range, setRange] = useState("24h");
  const [menu, setMenu] = useState(false);
  const [clearing, setClearing] = useState(null);     // {counters, busy, done}
  const [scope, setScope] = useState("");             // "" | "node:<id>" | "tag:<name>"
  const [nodes, setNodes] = useState([]);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(null);               // the port whose chart is open: {in: "watch" | "node", node_id, port}
  const [opened, setOpened] = useState(() => new Set());
  const [allWatch, setAllWatch] = useState(false);
  const query = useMemo(() => {
    const q = new URLSearchParams({ range });
    if (scope.startsWith("node:")) q.set("node", scope.slice(5));
    if (scope.startsWith("tag:")) q.set("tag", scope.slice(4));
    return q.toString();
  }, [range, scope]);
  const load = useCallback(async (background) => {
    setLoading(true);
    try { setD(await call(`/api/v1/traffic/overview?${query}`, { background })); setErr(""); }
    catch (e) { if (e.status !== 401) setErr(e.message); }
    finally { setLoading(false); }
  }, [call, query]);
  useEffect(() => {
    load(false);
    const id = setInterval(() => load(true), 30000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => { call("/api/v1/nodes", { background: true }).then((r) => setNodes(r.nodes)).catch(() => {}); }, [call]);
  const tags = [...new Set(nodes.flatMap((n) => n.tags || []))].sort();
  const scopeName = scope.startsWith("node:") ? (nodes.find((n) => String(n.id) === scope.slice(5)) || {}).name
    : scope.startsWith("tag:") ? t("tr.tagScope").replace("{tag}", scope.slice(4)) : t("tr.allNodes");
  const exportHref = (kind) => `/api/v1/traffic/export?kind=${kind}&${query}&tzoff=${-new Date().getTimezoneOffset()}`;
  const doClear = async () => {
    setClearing((c) => ({ ...c, busy: true }));
    const body = { node_counters: !!clearing.counters };
    if (scope.startsWith("node:")) body.node = Number(scope.slice(5));
    if (scope.startsWith("tag:")) body.tag = scope.slice(4);
    try {
      const r = await call("/api/v1/traffic/clear", { method: "POST", body });
      setClearing(null); setSel(null);
      setErr(Object.keys(r.counters_failed || {}).length ? t("tr.clearCountersFailed").replace("{nodes}", Object.keys(r.counters_failed).join(", ")) : "");
      await load(false);
    } catch (e) { setErr(e.message); setClearing(null); }
  };
  const isSel = (where, nid, port) => !!sel && sel.in === where && sel.node_id === nid && sel.port === port;
  const pick = (where, nid, port) => setSel(isSel(where, nid, port) ? null : { in: where, node_id: nid, port });
  const chart = () => <PortChart t={t} call={call} sel={sel} range={range} tick={d} />;
  const toggle = (nid) => setOpened((o) => { const n = new Set(o); if (!n.delete(nid)) n.add(nid); return n; });
  const watch = d ? d.watch : [];
  const shown = allWatch ? watch : watch.slice(0, WATCH_SHOWN);
  const only = d && d.nodes.length === 1;
  const span = d ? d.to - d.from : 0;
  const Change = ({ cur, prev }) => { const c = M.changeText(cur, prev, t); return <span className={c.big ? "" : "mgr-dim"}>{c.text}</span>; };
  return (
    <section className="mgr-pane mgr-stack">
      <div className="mgr-filters">
        <span className="acct-seg">
          {M.RANGES.map((r) => <button key={r} className={range === r ? "on" : ""} onClick={() => setRange(r)}>{t("tr.range." + r)}</button>)}
        </span>
        <select value={scope} onChange={(e) => { setScope(e.target.value); setSel(null); }}>
          <option value="">{t("tr.allNodes")}</option>
          {tags.length > 0 && <optgroup label={t("tr.byTag")}>{tags.map((g) => <option key={g} value={"tag:" + g}>{g}</option>)}</optgroup>}
          <optgroup label={t("tr.byNode")}>{nodes.map((n) => <option key={n.id} value={"node:" + n.id}>{n.name}</option>)}</optgroup>
        </select>
        {d && d.since && <span className="mgr-dim">{t("tr.since").replace("{t}", M.fmtTime(d.since).slice(0, 10))}</span>}
        <span className="mgr-spacer" />
        <span className="mgr-menu-wrap">
          <button className="copy-btn mgr-tr-more" onClick={() => setMenu((v) => !v)} aria-expanded={menu}>{t("tr.more")} ▾</button>
          {menu && (
            <>
              <div className="acct-scrim" onClick={() => setMenu(false)} />
              <div className="mgr-menu mgr-menu-down">
                <div className="mgr-menu-note">{t("tr.exportNote")}</div>
                {["ports", "filters", "total"].map((k) => (
                  <a key={k} className="mgr-menu-item" href={exportHref(k)} onClick={() => setMenu(false)}>{t("tr.export." + k)}</a>
                ))}
                {me.priv >= 10 && <button type="button" className="mgr-menu-item mgr-menu-danger" onClick={() => { setMenu(false); setClearing({ counters: false }); }}>{t("tr.clear")}</button>}
              </div>
            </>
          )}
        </span>
      </div>
      {clearing && (
        <Modal title={t("tr.clearTitle").replace("{scope}", scopeName || "?")} onClose={clearing.busy ? undefined : () => setClearing(null)} warn>
          <p>{t("tr.clearBody")}</p>
          <label className="mgr-check"><input type="checkbox" checked={!!clearing.counters}
            onChange={(e) => setClearing({ ...clearing, counters: e.target.checked })} />{t("tr.clearCounters")}</label>
          <div className="mgr-buttons">
            <button className="copy-btn" disabled={clearing.busy} onClick={() => setClearing(null)}>{t("common.cancel")}</button>
            <button className="del" disabled={clearing.busy} onClick={doClear}>{clearing.busy ? t("tr.clearing") : t("tr.clear")}</button>
          </div>
        </Modal>
      )}
      {err && <p className="set-hint err">{err}</p>}
      {!d ? <p className="mgr-dim">{t("app.loading")}</p> : (
        <div className={"mgr-stack" + (loading ? " mgr-refetch" : "")}>
          <div className="sys-card" id="tr-watch">
            <h3 className="sys-card-title">{t("tr.watch")}{watch.length > 0 && <em className="mgr-count">{watch.length}</em>}</h3>
            {watch.length === 0 ? <p className="mgr-dim mgr-tr-fine">✓ {t("tr.watchNone")}</p> : (
              <div className="mgr-table-wrap">
                <table className="acct-table mgr-table mgr-click mgr-watch">
                  <thead><tr><th>{t("ev.node")}</th><th>{t("tr.port")}</th><th>{t("tr.why")}</th></tr></thead>
                  <tbody>{shown.map((w) => (
                    <PortRow key={w.node_id + " " + w.port} open={isSel("watch", w.node_id, w.port)} onToggle={() => pick("watch", w.node_id, w.port)} span={3} chart={chart()}>
                      <td className="mgr-nowrap">{w.node}</td>
                      <td className="mgr-nowrap"><b className="mono">{w.port}</b>{(w.role !== "data" || w.desc) && <span className="mgr-dim"> {w.role === "uplink" ? t("tr.uplink") : w.role === "loop" ? "LOOP" : w.desc}</span>}</td>
                      <td>{w.why.map((y) => <div key={y.kind} className="mgr-why"><span className={"mgr-whytag " + (M.WATCH_NOTE.has(y.kind) ? "note" : "bad")}>{t("tr.why." + y.kind)}</span>{M.watchText(y, w, t, span)}</div>)}</td>
                    </PortRow>
                  ))}</tbody>
                </table>
              </div>
            )}
            {watch.length > WATCH_SHOWN && <button className="mgr-link" onClick={() => setAllWatch((v) => !v)}>{allWatch ? t("tr.fewer") : t("tr.allN").replace("{n}", watch.length)}</button>}
          </div>
          <div className="sys-card" id="tr-nodes">
            <div className="mgr-toolbar">
              <h3 className="sys-card-title">{t("tr.nodes")}</h3>
              <span className="mgr-legend mgr-legend-in"><span><i style={{ background: "var(--viz-1)" }} />{t("tr.in")}</span><span><i style={{ background: "var(--viz-2)" }} />{t("tr.out")}</span></span>
            </div>
            {d.nodes.length === 0 ? <p className="mgr-dim">{t("tr.noNodes")}</p> : (
              <div className="mgr-table-wrap">
                <table className="acct-table mgr-table mgr-click mgr-trnodes">
                  <thead>
                    <tr><th rowSpan={2}>{t("ev.node")}</th><th colSpan={2}>{t("tr.now")}</th><th colSpan={2}>{t("tr.mean." + d.range)}</th><th colSpan={2}>{t("tr.vs." + d.compare)}</th><th rowSpan={2}>{t("tr.trend")}</th><th rowSpan={2}>{t("tr.ports")}</th></tr>
                    <tr>{[0, 1, 2].flatMap((k) => [<th key={k + "i"} className="mgr-sub">{t("tr.in")}</th>, <th key={k + "o"} className="mgr-sub">{t("tr.out")}</th>])}</tr>
                  </thead>
                  <tbody>{d.nodes.map((n) => {
                    const open = only || opened.has(n.node_id);
                    return [
                      <tr key={n.node_id} tabIndex={0} aria-expanded={open} className={"mgr-trnode" + (open ? " on" : "")} onClick={() => toggle(n.node_id)}
                        onKeyDown={(e) => e.key === "Enter" && toggle(n.node_id)}>
                        <td className="mgr-nowrap"><span className="mgr-caret" aria-hidden="true">{open ? "▾" : "▸"}</span>{n.node}{n.status !== "online" && <span className="mgr-dim"> {t("st." + n.status)}</span>}</td>
                        <td className="mono">{M.fmtBps(n.now_in)}</td><td className="mono">{M.fmtBps(n.now_out)}</td>
                        <td className="mono">{M.fmtBps(n.in)}</td><td className="mono">{M.fmtBps(n.out)}</td>
                        <td><Change cur={n.in} prev={n.prev_in} /></td><td><Change cur={n.out} prev={n.prev_out} /></td>
                        <td><Spark values={n.spark} w={170} /></td><td className="mono mgr-nowrap">{n.status === "online" ? `${n.busy} / ${n.up}` : "–"}</td>
                      </tr>,
                      open && (
                        <tr key={n.node_id + "p"} className="mgr-chartrow"><td colSpan={9}>
                          {n.ports.length === 0 ? <p className="mgr-dim">{t("tr.noData")}</p> : (
                            <table className="acct-table mgr-table mgr-click mgr-trports">
                              <thead><tr><th>{t("tr.port")}</th><th>{t("tr.nowIn")}</th><th>{t("tr.nowOut")}</th><th>{t("tr.avgIn")}</th><th>{t("tr.avgOut")}</th><th>{t("tr.peakCol")}</th><th>{t("tr.util")}</th><th>{t("tr.trend")}</th></tr></thead>
                              <tbody>{n.ports.map((p) => (
                                <PortRow key={p.port} open={isSel("node", n.node_id, p.port)} onToggle={() => pick("node", n.node_id, p.port)} span={8} chart={chart()}>
                                  <td className="mgr-nowrap"><b className="mono">{p.port}</b><span className="mgr-dim"> {[p.desc, p.link === 0 && t("tr.noLink")].filter(Boolean).join(" · ")}</span></td>
                                  <td className="mono">{M.fmtBps(p.now_in)}</td><td className="mono">{M.fmtBps(p.now_out)}</td>
                                  <td className="mono">{M.fmtBps(p.in)}</td><td className="mono">{M.fmtBps(p.out)}</td>
                                  <td className="mono">{M.fmtBps(Math.max(p.in_max, p.out_max))}</td>
                                  <td><Meter pct={p.util_max} /></td><td><Spark values={p.spark} /></td>
                                </PortRow>
                              ))}</tbody>
                            </table>
                          )}
                          {n.idle.length > 0 && <p className="set-hint dim">{t("tr.idle").replace("{ports}", n.idle.join(" "))}</p>}
                        </td></tr>
                      ),
                    ];
                  })}</tbody>
                </table>
              </div>
            )}
            <p className="set-hint dim">{t("tr.nodesHint")}</p>
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ this host */
/* The host the manager runs on -- for the user, the box itself: identity, CPU,
   memory, the BMC's sensors, disks, network ports and the cards' PCIe links,
   services, time, and what is wrong. Read every 10 s. */
function HostView({ t, call, me }) {
  const [h, setH] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async (background) => {
    try { setH(await call("/api/v1/host/status", { background })); setErr(""); }
    catch (e) { if (e.status !== 401) setErr(e.message); }
  }, [call]);
  useEffect(() => {
    load(false);
    const id = setInterval(() => load(true), 10000);
    return () => clearInterval(id);
  }, [load]);
  if (!h) return <section className="mgr-pane"><p className="mgr-dim">{err || t("app.loading")}</p></section>;
  const sy = h.system || {}, dmi = sy.dmi || {}, mem = h.memory || {}, se = h.sensors || {};
  const ipmi = se.ipmi || [];
  const group = (kind) => ipmi.filter((x) => x.kind === kind && x.status !== "absent");
  const badge = (st) => <span className={"mgr-badge" + (st === "crit" ? " bad" : st === "warn" ? " warn" : "")}>{t("hs.st." + (st || "ok"))}</span>;
  const sensorTable = (kind, title) => {
    const rows = group(kind);
    if (!rows.length) return null;
    return (
      <>
        <h4 className="mgr-h4">{title}</h4>
        <table className="acct-table mgr-table mgr-compact">
          <tbody>{rows.map((x) => (
            <tr key={x.name}><td className="mono">{x.name}</td>
              <td className="mono">{x.value != null ? `${x.value} ${x.unit === "C" ? "°C" : x.unit}` : x.reading}</td><td>{badge(x.status)}</td></tr>
          ))}</tbody>
        </table>
      </>
    );
  };
  const probs = h.problems || [];
  return (
    <section className="mgr-pane mgr-stack">
      {err && <p className="set-hint err">{err}</p>}
      <div className={"mgr-hostsum " + (probs.some((p) => p.level === "crit") ? "bad" : probs.length ? "warn" : "ok")}>
        {probs.length === 0 ? t("hs.allGood") : (
          <ul>{probs.map((p) => <li key={p.key}>{badge(p.level)} {p.text}</li>)}</ul>
        )}
        <span className="mgr-dim mgr-hostsum-time">{t("hs.taken").replace("{t}", M.fmtTime(h.taken))}</span>
      </div>
      <div className="mgr-settings">
        <div className="sys-card">
          <h3 className="sys-card-title">{t("hs.system")}</h3>
          <dl className="mgr-kv">
            <dt>{t("hs.hostname")}</dt><dd className="mono">{sy.hostname}</dd>
            <dt>{t("hs.machine")}</dt><dd>{[dmi.sys_vendor, dmi.product_name].filter(Boolean).join(" ") || "–"}</dd>
            {se.serials?.product_serial && <><dt>{t("hs.serial")}</dt><dd className="mono">{se.serials.product_serial}
              {M.placeholderSerial(se.serials.product_serial) && <span className="mgr-dim"> ({t("hs.serialUnset")})</span>}</dd></>}
            {se.serials?.board_serial && <><dt>{t("hs.boardSerial")}</dt><dd className="mono">{se.serials.board_serial}</dd></>}
            <dt>{t("hs.bios")}</dt><dd className="mono">{[dmi.bios_version, dmi.bios_date].filter(Boolean).join(" · ") || "–"}</dd>
            <dt>{t("hs.os")}</dt><dd>{sy.os} <span className="mgr-dim mono">{sy.kernel}</span></dd>
            <dt>{t("node.uptime")}</dt><dd className="mono">{fmtUptime(sy.uptime_s || 0)}</dd>
            <dt>{t("hs.load")}</dt><dd className="mono">{(sy.load || []).join(" ")}</dd>
            <dt>{t("hs.cpu")}</dt><dd>{sy.cpu_model} <span className="mgr-dim">× {sy.cpus}</span></dd>
            <dt>{t("hs.cpuUse")}</dt><dd>
              <span className="mono">{h.cpu?.total}%</span>
              <span className="mgr-cores">{(h.cpu?.cores || []).map((c, i) => <span key={i} title={`${i}: ${c}%`} style={{ height: `${Math.max(2, c)}%` }} />)}</span>
            </dd>
            <dt>{t("node.memory")}</dt><dd className="mono">{mem.used_pct}% · {fmtBytes(mem.total - mem.available)} / {fmtBytes(mem.total)}</dd>
            <dt>{t("hs.time")}</dt><dd>{badge(h.time?.synchronized ? "ok" : "warn")} {h.time?.synchronized ? t("hs.synced").replace("{s}", h.time.server || "?") : t("hs.notSynced")}
              <span className="mgr-dim"> · {h.time?.timezone}</span></dd>
            {(h.cpu_temps || []).length > 0 && <><dt>{t("hs.cpuTemp")}</dt>
              <dd className="mono">{Math.max(...h.cpu_temps.map((x) => x.value))} °C <span className="mgr-dim">({t("hs.hottest")})</span></dd></>}
          </dl>
        </div>
        <div className="sys-card">
          <h3 className="sys-card-title">{t("hs.sensors")}</h3>
          {!se.collected && <p className="set-hint">{t("hs.noSensors")}</p>}
          {se.ipmi_error && <p className="set-hint dim">{se.ipmi_error}</p>}
          {sensorTable("fan", t("hs.fans"))}
          {sensorTable("temperature", t("hs.temps"))}
          {sensorTable("power", t("hs.power"))}
          {sensorTable("voltage", t("hs.volts"))}
          {se.collected && <p className="set-hint dim">{t("hs.read").replace("{t}", M.fmtTime(se.collected))}</p>}
        </div>
      </div>
      {/* the services, a card of the page's width: the version and the ports they listen on (manager 0.22.1, read as root
          by the collector; the user, 2026-12-14: manager 的本機狀態 服務 也顯示版本以及 監聽埠), as GRISM-A Studio's
          services card has them */}
      <div className="sys-card">
        <h3 className="sys-card-title">{t("hs.services")}</h3>
        <table className="acct-table mgr-table mgr-compact mgr-svc">
          <thead><tr><th>{t("hs.svcName")}</th><th>{t("hs.svcVersion")}</th><th>{t("hs.svcState")}</th><th>{t("hs.svcPorts")}</th></tr></thead>
          <tbody>{(h.services || []).map((x) => (
            <tr key={x.name}>
              <td className="mono">{x.name}</td>
              <td className="mono" title={x.package ? t("hs.svcPkg").replace("{p}", x.package) : ""}>{x.version || <span className="mgr-dim">–</span>}</td>
              <td>{badge(x.active === "active" ? "ok" : x.enabled === "enabled" ? "crit" : "warn")}
                <span className="mgr-dim"> {x.active}{x.enabled === "enabled" ? "" : ` · ${x.enabled}`}</span></td>
              <td className="mono">{(x.ports || []).length ? x.ports.map((p) => (
                <span key={p} className="mgr-svc-port">{p}{(x.local || []).includes(p)
                  && <span className="mgr-svc-local" title={t("hs.svcLocalTip")}>{t("hs.svcLocal")}</span>}</span>
              )) : <span className="mgr-dim">–</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="sys-card">
        <h3 className="sys-card-title">{t("hs.network")}</h3>
        <table className="acct-table mgr-table">
          <thead><tr><th>{t("host.iface")}</th><th>{t("hs.link")}</th><th>{t("hs.speed")}</th><th>{t("host.addr")}</th><th>{t("hs.rx")}</th><th>{t("hs.tx")}</th><th>{t("hs.errors")}</th></tr></thead>
          <tbody>{(h.interfaces || []).map((x) => (
            <tr key={x.name}>
              <td className="mono"><b>{x.name}</b>{x.card && <span className="mgr-tag">{t("hs.cardLink")}</span>}<div className="mgr-dim">{x.mac}</div></td>
              <td>{badge(x.state === "up" ? "ok" : x.card ? "crit" : "warn")} <span className="mgr-dim">{x.state}</span></td>
              <td className="mono">{x.card && x.pcie ? M.pcieText(x.pcie) : x.speed ? fmtSpeed(x.speed) : "–"}</td>
              <td className="mono">{(x.addresses || []).join(", ") || "–"}</td>
              <td className="mono">{M.fmtBps(x.rx_bps)}</td><td className="mono">{M.fmtBps(x.tx_bps)}</td>
              <td className="mono">{x.rx_errors + x.tx_errors}{x.rx_dropped ? ` · ${t("hs.dropped")} ${x.rx_dropped}` : ""}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="sys-card">
        <h3 className="sys-card-title">{t("hs.storage")}</h3>
        <table className="acct-table mgr-table">
          <thead><tr><th>{t("hs.mount")}</th><th>{t("hs.used")}</th><th>{t("hs.free")}</th><th>{t("hs.size")}</th></tr></thead>
          <tbody>{(h.filesystems || []).map((f) => (
            <tr key={f.mount}><td className="mono">{f.mount} <span className="mgr-dim">{f.type}</span></td>
              <td><span className="mgr-bar"><span className={f.used_pct >= 90 ? "warn" : ""} style={{ width: `${f.used_pct}%` }} /></span> <span className="mono">{f.used_pct}%</span></td>
              <td className="mono">{fmtBytes(f.free)}</td><td className="mono">{fmtBytes(f.total)}</td></tr>
          ))}</tbody>
        </table>
        {(se.disks || []).length > 0 && (
          <table className="acct-table mgr-table">
            <thead><tr><th>{t("hs.disk")}</th><th>{t("hs.size")}</th><th>{t("hs.health")}</th><th>{t("hs.diskTemp")}</th><th>{t("hs.hours")}</th><th>{t("hs.sectors")}</th></tr></thead>
            <tbody>{se.disks.map((d) => (
              <tr key={d.device}><td><span className="mono">{d.device}</span> {d.model}<div className="mgr-dim mono">{d.serial}</div></td>
                <td className="mono">{d.bytes ? fmtBytes(d.bytes) : "–"}</td>
                <td>{badge(d.passed === false ? "crit" : (d.pending || d.uncorrectable) ? "warn" : "ok")} <span className="mgr-dim">{d.passed === false ? "FAILED" : d.passed ? "PASSED" : "?"}</span></td>
                <td className="mono">{d.temperature != null ? d.temperature + " °C" : "–"}</td>
                <td className="mono">{d.hours != null ? d.hours.toLocaleString() : "–"}</td>
                <td className="mono">{[d.reallocated, d.pending, d.uncorrectable].map((v) => v ?? "–").join(" / ")}</td></tr>
            ))}</tbody>
          </table>
        )}
        {se.disks_error && <p className="set-hint dim">{se.disks_error}</p>}
        {(se.disks || []).length > 0 && <p className="set-hint dim">{t("hs.sectorsHint")}</p>}
      </div>
      {(se.sel || []).length > 0 && (
        <div className="sys-card">
          <h3 className="sys-card-title">{t("hs.sel")}</h3>
          <table className="acct-table mgr-table mgr-compact">
            <tbody>{se.sel.slice().reverse().map((x) => (
              <tr key={x.id}><td className="mono mgr-nowrap">{x.when}</td><td>{x.sensor}</td><td>{x.event}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {me.priv >= 15 && <PowerCard t={t} call={call} bmc={se.bmc_lan} />}
    </section>
  );
}

/* Rebooting or powering the host off: a typed word, then the cards inside are halted first (poweroff),
   then root does it. What the page can say afterwards is only what happened before the host went. */
/* The directory this host lends its cards (their storage H2: /srv/grism-capture on the lab hosts),
   browsed, downloaded from and deleted in (the user, 2026-12-07: 151新增檔案管理 (目的是針對
   /srv/grism-capture這個目錄做 檢視 下載 刪除)). Listing is the view level's, downloading and
   deleting the operator's, as on a node's own storage pages. */
const FILES_REFRESH_MS = 15000;
const FILE_ICON_PATHS = {
  dir: "M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z",
  file: "M6 3h8l4 4v14H6z M14 3v4h4",
  link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1 M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
};
function FileIcon({ kind }) {
  return (
    <svg className={"mgr-files-ico " + kind} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      <path d={FILE_ICON_PATHS[kind] || FILE_ICON_PATHS.file} />
    </svg>
  );
}
function FilesView({ t, call, me }) {
  const [path, setPath] = useState(() => readPrefs().filesPath || "");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [sort, setSort] = useState({ key: "name", desc: false });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [ask, setAsk] = useState(null);           // the entries a delete would take, waiting for the confirm
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [info, setInfo] = useState(null);         // a capture's summary, in a modal
  const op = (me?.priv || 0) >= 5;
  const load = useCallback(async (p, background) => {
    try {
      const r = await call("/api/v1/capture?path=" + encodeURIComponent(p), { background });
      setD(r); setErr("");
      return r;
    } catch (e) {
      if (e.status === 401) return null;
      if (!background && p && (e.status === 400 || e.status === 404)) { setPath(""); return null; }   // a remembered folder that is gone
      setErr(e.message || String(e));
      return null;
    }
  }, [call]);
  useEffect(() => {
    setSel(new Set()); setQ(""); setNote("");
    load(path, false);
    writePrefs({ filesPath: path });
    const id = setInterval(() => load(path, true), FILES_REFRESH_MS);
    return () => clearInterval(id);
  }, [path, load]);
  const join = (name) => (path ? path + "/" + name : name);
  const rows = useMemo(() => {
    const ents = (d?.entries || []).filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase()));
    const k = sort.key, dir = sort.desc ? -1 : 1;
    return [...ents].sort((a, b) => {
      if ((a.kind === "dir") !== (b.kind === "dir")) return a.kind === "dir" ? -1 : 1;
      const v = k === "size" ? (a.kind === "dir" ? (a.items ?? 0) - (b.items ?? 0) : a.size - b.size)
        : k === "mtime" ? a.mtime - b.mtime : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      return v * dir || a.name.localeCompare(b.name);
    });
  }, [d, q, sort]);
  // what is still on the page: a selection of an entry that went (deleted elsewhere) drops out
  const live = useMemo(() => new Set((d?.entries || []).filter((e) => !e.protected).map((e) => e.name)), [d]);
  const chosen = [...sel].filter((n) => live.has(n));
  const pickable = rows.filter((e) => !e.protected);
  const allOn = pickable.length > 0 && pickable.every((e) => sel.has(e.name));
  const toggle = (name) => setSel((s) => { const x = new Set(s); if (x.has(name)) x.delete(name); else x.add(name); return x; });
  const sortBy = (key) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }));
  const th = (key, label) => (
    <th className={"mgr-sort" + (sort.key === key ? " on" : "")} onClick={() => sortBy(key)}>
      {label}{sort.key === key ? (sort.desc ? " ▾" : " ▴") : ""}</th>
  );
  const askDelete = (names) => {
    const byName = Object.fromEntries((d?.entries || []).map((e) => [e.name, e]));
    setAsk(names.map((n) => byName[n]).filter(Boolean));
  };
  const doDelete = async () => {
    const items = ask; setAsk(null); setBusy(true); setNote(""); setErr("");
    try {
      const r = await call("/api/v1/capture/delete", { method: "POST", body: { paths: items.map((e) => join(e.name)) } });
      const ok = r.results.filter((x) => x.ok), bad = r.results.filter((x) => !x.ok);
      setNote(t("fm.deleted").replace("{n}", ok.length).replace("{size}", fmtBytes(r.freed || 0))
        + (bad.length ? " " + t("fm.notDeleted") + " " + bad.map((x) => `${x.path.split("/").pop()}: ${x.error}`).join("; ") : ""));
      setSel(new Set());
    } catch (e) { setErr(e.message || String(e)); }
    finally { setBusy(false); load(path, false); }
  };
  const showInfo = async (e) => {
    setInfo({ name: e.name, loading: true });
    try { setInfo({ name: e.name, ...(await call("/api/v1/capture/info?path=" + encodeURIComponent(join(e.name)))) }); }
    catch (x) { setInfo({ name: e.name, error: x.message || String(x) }); }
  };
  const crumbs = path ? path.split("/") : [];
  const fs = d?.fs;
  const usedPct = fs && fs.total ? Math.round(100 * (fs.total - fs.free) / fs.total) : 0;
  const askBytes = (ask || []).reduce((s, e) => s + (e.kind === "file" ? e.size : 0), 0);
  const askDirs = (ask || []).filter((e) => e.kind === "dir");
  const askRecent = (ask || []).filter((e) => e.recent);

  const admin = (me?.priv || 0) >= 15;
  if (d && d.root === null) {
    return (
      <section className="mgr-pane"><div className="sys-card">
        <h3 className="sys-card-title">{t("fm.title")}</h3>
        <p className="set-hint">{t("fm.noExport")}</p>
      </div>
      {admin && <NodeStorageCard t={t} call={call} />}</section>
    );
  }
  return (
    <section className="mgr-pane mgr-files">
      <div className="sys-card">
        <h3 className="sys-card-title">{t("fm.title")}</h3>
        <p className="set-hint">{t("fm.lead")}</p>
        {d && (
          <div className="mgr-files-head">
            <span className="mono">{d.root}</span>
            {fs && <span className="mgr-files-fs" title={`${fmtBytes(fs.total - fs.free)} / ${fmtBytes(fs.total)}`}>
              <Meter pct={usedPct} />
              <span className="mgr-dim">{t("fm.free").replace("{free}", fmtBytes(fs.free)).replace("{total}", fmtBytes(fs.total))}</span>
            </span>}
          </div>)}
        <nav className="mgr-files-crumbs" aria-label={t("fm.where")}>
          <button type="button" className={"mgr-link" + (crumbs.length ? "" : " on")} onClick={() => setPath("")}>{t("fm.top")}</button>
          {crumbs.map((c, i) => (
            <Fragment key={i}><span className="mgr-dim">/</span>
              <button type="button" className={"mgr-link" + (i === crumbs.length - 1 ? " on" : "")}
                onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))}>{c}</button></Fragment>))}
        </nav>
        <div className="mgr-toolbar">
          <input className="mgr-files-q" type="search" value={q} placeholder={t("fm.search")} onChange={(e) => setQ(e.target.value)} />
          <button className="ws-btn" onClick={() => load(path, false)}>{t("common.refresh")}</button>
          {op && <button className="ws-btn mgr-danger" disabled={!chosen.length || busy || !d?.can_delete}
            onClick={() => askDelete(chosen)}>{t("fm.deleteSel").replace("{n}", chosen.length)}</button>}
          {busy && <span className="mgr-dim">{t("common.working")}</span>}
          {d && <span className="mgr-dim mgr-files-count">{t("fm.count").replace("{n}", (d.entries || []).length)
            .replace("{size}", fmtBytes((d.entries || []).reduce((s, e) => s + (e.kind === "file" ? e.size : 0), 0)))}</span>}
        </div>
        {op && d && !d.can_delete && <p className="set-hint err">{t("fm.noHelper")}</p>}
        {err && <p className="set-hint err">{err}</p>}
        {note && <p className="mgr-dim">{note}</p>}
        {d?.truncated && <p className="set-hint">{t("fm.truncated").replace("{n}", (d.entries || []).length)}</p>}
        {!d && !err && <p className="mgr-dim">{t("app.loading")}</p>}
        {d && (
          <div className="mgr-table-wrap"><table className="acct-table mgr-table mgr-files-table">
            <thead><tr>
              {op && <th className="mgr-files-pick"><input type="checkbox" aria-label={t("fm.pickAll")} checked={allOn} disabled={!pickable.length}
                onChange={() => setSel(allOn ? new Set() : new Set(pickable.map((e) => e.name)))} /></th>}
              {th("name", t("fm.name"))}{th("size", t("fm.size"))}{th("mtime", t("fm.mtime"))}<th></th>
            </tr></thead>
            <tbody>
              {path && (
                <tr className="mgr-files-up"><td colSpan={op ? 5 : 4}>
                  <button type="button" className="mgr-link" onClick={() => setPath(crumbs.slice(0, -1).join("/"))}>{t("fm.up")}</button></td></tr>)}
              {rows.length === 0 && <tr><td colSpan={op ? 5 : 4} className="mgr-dim">{q ? t("fm.noMatch") : t("fm.empty")}</td></tr>}
              {rows.map((e) => (
                <tr key={e.name} className={sel.has(e.name) ? "on" : ""}>
                  {op && <td className="mgr-files-pick">{!e.protected &&
                    <input type="checkbox" aria-label={e.name} checked={sel.has(e.name)} onChange={() => toggle(e.name)} />}</td>}
                  <td className="mgr-files-name">
                    {e.kind === "dir"
                      ? <button type="button" className="mgr-link mgr-files-dir" onClick={() => setPath(join(e.name))}>
                          <FileIcon kind="dir" />{e.name}</button>
                      : <span className="mono mgr-files-fname"><FileIcon kind={e.kind === "link" ? "link" : "file"} />{e.name}</span>}
                    {e.protected && (e.node
                      ? <span className="mgr-tag" title={t("fm.nodeHint")}>{t("fm.node")}</span>
                      : <span className="mgr-tag" title={t("fm.protectedHint")}>{t("fm.protected")}</span>)}
                    {e.recent && <span className="mgr-tag warn" title={t("fm.recentHint")}>{t("fm.recent")}</span>}
                    {e.kind === "link" && <span className="mgr-tag">{t("fm.link")}</span>}
                    {e.unreadable && <span className="mgr-tag">{t("fm.unreadable")}</span>}
                  </td>
                  <td className="mono mgr-files-size">{e.kind === "dir" ? (e.items == null ? "–" : t("fm.items").replace("{n}", e.items))
                    : e.kind === "file" ? fmtBytes(e.size) : ""}</td>
                  <td className="mono mgr-files-time">{M.fmtTime(e.mtime)}</td>
                  <td className="mgr-files-act">
                    {e.kind === "file" && !e.unreadable && <button className="copy-btn" onClick={() => showInfo(e)}>{t("fm.info")}</button>}
                    {e.kind === "file" && !e.unreadable && op &&
                      <a className="copy-btn" href={"/api/v1/capture/download?path=" + encodeURIComponent(join(e.name))} download={e.name}>{t("fm.download")}</a>}
                    {op && !e.protected && d.can_delete &&
                      <button className="copy-btn mgr-danger" disabled={busy} onClick={() => askDelete([e.name])}>{t("common.delete")}</button>}
                  </td>
                </tr>))}
            </tbody>
          </table></div>)}
      </div>
      {ask && (
        <Modal title={t("fm.askTitle").replace("{n}", ask.length)} onClose={() => setAsk(null)} warn>
          <p>{t("fm.askBody").replace("{where}", d.root + (path ? "/" + path : ""))}</p>
          <ul className="mgr-files-asklist">
            {ask.slice(0, 12).map((e) => <li key={e.name} className="mono"><FileIcon kind={e.kind === "dir" ? "dir" : e.kind === "link" ? "link" : "file"} />{e.name}
              <span className="mgr-dim"> {e.kind === "dir" ? t("fm.askDir").replace("{n}", e.items ?? "?") : e.kind === "file" ? fmtBytes(e.size) : ""}</span></li>)}
            {ask.length > 12 && <li className="mgr-dim">{t("fm.askMore").replace("{n}", ask.length - 12)}</li>}
          </ul>
          {askBytes > 0 && <p className="mgr-dim">{t("fm.askBytes").replace("{size}", fmtBytes(askBytes))}{askDirs.length ? " " + t("fm.askBytesDirs") : ""}</p>}
          {askRecent.length > 0 && <p className="set-hint err">{t("fm.askRecent")}</p>}
          <p className="set-hint">{t("fm.askFinal")}</p>
          <div className="mgr-plugin-actions mgr-plugin-confirm">
            <button className="ws-btn" onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className="ws-btn mgr-danger" onClick={doDelete}>{t("common.delete")}</button>
          </div>
        </Modal>)}
      {info && (
        <Modal title={info.name} onClose={() => setInfo(null)}>
          {info.loading ? <p className="mgr-dim">{t("app.loading")}</p> : info.error ? <p className="set-hint err">{info.error}</p> : (
            <dl className="mgr-kv">
              <dt>{t("fm.size")}</dt><dd className="mono">{fmtBytes(info.size)} <span className="mgr-dim">({info.size.toLocaleString()} B)</span></dd>
              <dt>{t("fm.mtime")}</dt><dd className="mono">{M.fmtTime(info.mtime)}</dd>
              {info.format ? (<>
                <dt>{t("fm.format")}</dt><dd>{info.format}{info.link ? ` · ${info.link}` : ""}</dd>
                <dt>{t("fm.packets")}</dt><dd className="mono">{(info.complete ? "" : "≥ ") + (info.packets || 0).toLocaleString()}</dd>
                {info.first != null && <><dt>{t("fm.first")}</dt><dd className="mono">{M.fmtTime(info.first)}</dd>
                  <dt>{t("fm.last")}</dt><dd className="mono">{M.fmtTime(info.last)}</dd>
                  <dt>{t("fm.span")}</dt><dd className="mono">{fmtUptime(Math.max(0, Math.round(info.last - info.first)))}</dd></>}
              </>) : <><dt>{t("fm.format")}</dt><dd className="mgr-dim">{t("fm.notCapture")}</dd></>}
            </dl>)}
          {!info.loading && info.format && !info.complete && <p className="set-hint">{t("fm.partial")}</p>}
          {!info.loading && info.short && <p className="set-hint">{t("fm.short")}</p>}
          <div className="mgr-plugin-actions mgr-plugin-confirm">
            {op && !info.loading && !info.error && <a className="ws-btn" href={"/api/v1/capture/download?path=" + encodeURIComponent(join(info.name))}
              download={info.name}>{t("fm.download")}</a>}
            <button className="ws-btn" onClick={() => setInfo(null)}>{t("common.close")}</button>
          </div>
        </Modal>)}
      {admin && <NodeStorageCard t={t} call={call} />}
    </section>
  );
}

/* The host's disk lent to the nodes (0.17.0; the user, 2026-12-08: 每個節點各自一個子目錄, 手動設定): a folder
   each, exported over NFS to that node's address alone; then each node's H2 pointed at its folder through
   the node's own API. A MIPS node switches H2 on only at a boot, an arm64 node restarts its engine. */
function NodeStorageCard({ t, call }) {
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);         // {enabled, dir, picked: [ids]}
  const [h2, setH2] = useState({});               // node id -> {loading | h2 | error}
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(null);           // {row, act: attach|detach, replace, reboot}
  // nodes that would lose their folder while their H2 is still on it: {need: [...], pick: {id: detach|keep|force}}
  const [leave, setLeave] = useState(null);
  const load = useCallback(async () => {
    try {
      const r = await call("/api/v1/node-storage");
      setD(r);
      setForm((f) => f || { enabled: r.settings.enabled, dir: r.settings.dir, picked: r.settings.nodes.map((n) => n.id) });
      return r;
    } catch (e) { setErr(e.message || String(e)); return null; }
  }, [call]);
  const readH2 = useCallback(async (id) => {
    setH2((x) => ({ ...x, [id]: { loading: true } }));
    try { const r = await call(`/api/v1/node-storage/${id}/h2`, { background: true }); setH2((x) => ({ ...x, [id]: { h2: r.h2 } })); }
    catch (e) { setH2((x) => ({ ...x, [id]: { error: e.message || String(e) } })); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const listedIds = useMemo(() => (d ? d.nodes.filter((n) => n.listed).map((n) => n.id).join(",") : ""), [d]);
  useEffect(() => { listedIds.split(",").filter(Boolean).forEach((id) => readH2(id)); }, [listedIds, readH2]);
  if (!d || !form) return <div className="sys-card"><h3 className="sys-card-title">{t("ns.title")}</h3><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const saved = d.settings;
  const changed = form.enabled !== saved.enabled || form.dir.trim() !== saved.dir
    || [...form.picked].sort().join(",") !== saved.nodes.map((n) => n.id).sort().join(",");
  const exported = new Set((d.state.exported || []).map((x) => x.address + " " + x.dir));
  const isExported = (row) => saved.enabled && row.listed && exported.has(row.address + " " + saved.dir + "/" + row.folder);
  const pick = (id) => setForm((f) => ({ ...f, picked: f.picked.includes(id) ? f.picked.filter((x) => x !== id) : [...f.picked, id] }));
  // root applies host settings a moment later (grism-host-apply) and writes its status: wait for a
  // new one (the first save installs the NFS server, which takes a while)
  const waitApplied = async (before) => {
    let r = null;
    for (let i = 0; i < 90; i++) {
      await sleep(2000);
      r = await call("/api/v1/node-storage", { background: true });
      if ((r.status?.applied || 0) > before) break;
    }
    setD(r); setForm({ enabled: r.settings.enabled, dir: r.settings.dir, picked: r.settings.nodes.map((n) => n.id) });
    return (r.status?.errors || []).filter((x) => /node storage|nfs/i.test(x));
  };
  // A node that loses its folder while its H2 is still on it would wait on a mount that is gone, for
  // good (its whole storage list with it): the manager answers needs_detach and saves nothing until
  // each such node is switched off first (pick "detach"), kept, or given up on purpose.
  const save = async (pick) => {
    setBusy("save"); setErr(""); setMsg("");
    const before = d.status?.applied || 0;
    const ids = Object.keys(pick || {}).map(Number);
    const keep = ids.filter((id) => pick[id] === "keep");
    try {
      const r = await call("/api/v1/node-storage", { method: "PUT", body: {
        enabled: form.enabled, dir: form.dir.trim(), nodes: [...new Set([...form.picked, ...keep])],
        detach: ids.filter((id) => pick[id] === "detach"), force: ids.filter((id) => pick[id] === "force") } });
      if (r.ok === false && r.needs_detach) {
        setLeave({ need: r.needs_detach, pick: Object.fromEntries(r.needs_detach.map((x) =>
          [x.id, (pick || {})[x.id] === "force" ? "force" : x.state === "on" && !x.reboot ? "detach" : "keep"])) });
        return;
      }
      setLeave(null);
      const errs = await waitApplied(before);
      const said = [];
      if ((r.detached || []).length) said.push(t("ns.detachedMsg").replace("{names}", r.detached.join(", ")));
      if ((r.rebooting || []).length) said.push(t("ns.rebootingMsg").replace("{names}", r.rebooting.join(", ")));
      if (r.deferred) said.push(t("ns.deferredMsg"));
      const bad = (r.failed || []).map((x) => t("ns.failedMsg").replace("{node}", x.name).replace("{why}", x.why));
      if (errs.length || bad.length) setErr([...bad, ...errs].join("; "));
      setMsg(said.join(" ") || (errs.length || bad.length ? "" : t("ns.saved")));
    } catch (e) { setErr(e.message || String(e)); } finally { setBusy(""); }
  };
  const test = async (row) => {
    setBusy("test" + row.id); setErr(""); setMsg("");
    try {
      const r = await call(`/api/v1/node-storage/${row.id}/test`, { method: "POST" });
      if (r.ok) setMsg(t("ns.testOk").replace("{node}", row.name).replace("{s}", r.seconds ?? "?"));
      else setErr(t("ns.testFail").replace("{node}", row.name) + " " + (r.error || r.stage || ""));
    } catch (e) { setErr(e.message || String(e)); } finally { setBusy(""); }
  };
  const askAct = (row, act) => {
    const cur = h2[row.id]?.h2;
    const on = !!cur?.enable;
    // an H2 on the old shared export is converted behind the scenes (its files come along): no replace asked
    setAsk({ row, act, cur, replace: act === "attach" && on && cur.dev && !cur.ours && !cur.legacy,
             reboot: row.line === "master" && (act === "attach" ? !on : on) });
  };
  const doAct = async () => {
    const a = ask; setAsk(null); setBusy(a.act + a.row.id); setErr(""); setMsg("");
    try {
      const r = await call(`/api/v1/node-storage/${a.row.id}/${a.act}`, { method: "POST",
        body: { replace: !!a.replace, reboot: !!a.reboot } });
      if (r.needs_reboot) setErr(t("ns.needsReboot").replace("{node}", a.row.name));
      else if (r.rebooting) setMsg(t("ns.rebooting").replace("{node}", a.row.name));
      else if (r.already) setMsg(t("ns.alreadyOff").replace("{node}", a.row.name));
      else if (r.ok) setMsg(t(a.act === "attach" ? "ns.attached" : "ns.detached").replace("{node}", a.row.name)
        + (r.engine === "restarted" ? " " + t("ns.engineRestarted") : "")
        + ((r.moved || []).length ? " " + t("ns.moved").replace("{n}", r.moved.length).replace("{folder}", a.row.folder)
            .replace("{names}", r.moved.join(", ")) : ""));
      else setErr(`${a.row.name}: ${r.error || r.stage || "?"}`);
      if ((r.left || []).length) setErr(r.left.map((x) => t("ns.remountLeft").replace("{node}", x.name).replace("{why}", x.why)).join("; "));
    } catch (e) { setErr(e.message || String(e)); } finally { setBusy(""); if (!a.reboot) readH2(a.row.id); }
  };
  const h2Text = (row) => {
    const x = h2[row.id];
    if (!row.listed) return "";
    if (!x || x.loading) return t("app.loading");
    if (x.error) return x.error;
    const v = x.h2;
    if (!v) return t("ns.h2None");
    if (!v.enable) return t("ns.h2Off");
    if (v.ours && v.silent) return t("ns.h2Silent");
    if (v.ours) return t(v.mounted ? "ns.h2Here" : "ns.h2HereNotMounted");
    return t("ns.h2Other").replace("{what}", `${v.type} ${v.dev}`);
  };
  const st = d.state;
  const nfsText = (row) => row.nfs.versions.length ? row.nfs.versions.join(" / ") + (row.nfs.known ? "" : " ?") : t("ns.nfsNone");
  return (
    <div className="sys-card mgr-wide-card">
      <h3 className="sys-card-title">{t("ns.title")}</h3>
      <p className="set-hint">{t("ns.lead")}</p>
      <p className="set-hint mono">
        {st.installed ? t("ns.server").replace("{s}", st.server || "?") : t("ns.notInstalled")}
        {st.free != null && " · " + t("ns.free").replace("{free}", fmtBytes(st.free)).replace("{total}", fmtBytes(st.total))}
        {st.v40 && " · " + t("ns.v40On")}
      </p>
      <div className="mgr-row2">
        <label className="mgr-check"><input type="checkbox" checked={form.enabled} disabled={!!busy}
          onChange={() => setForm({ ...form, enabled: !form.enabled })} /><span>{t("ns.enable")}</span></label>
        <label className="ml"><span>{t("ns.dir")}</span><input className="mono" value={form.dir} placeholder={st.default_dir}
          onChange={(e) => setForm({ ...form, dir: e.target.value })} /></label>
      </div>
      <div className="mgr-table-wrap"><table className="acct-table mgr-table">
        <thead><tr><th></th><th>{t("ns.node")}</th><th>{t("ns.addr")}</th><th>{t("ns.model")}</th><th>NFS</th>
          <th>{t("ns.folder")}</th><th>{t("ns.h2")}</th><th></th></tr></thead>
        <tbody>
          {d.nodes.length === 0 && <tr><td colSpan={8} className="mgr-dim">{t("ns.noNodes")}</td></tr>}
          {d.nodes.map((row) => {
            const can = row.nfs.versions.length > 0;
            const on = h2[row.id]?.h2;
            return (
              <tr key={row.id}>
                <td><input type="checkbox" aria-label={row.name} disabled={!!busy || (!can && !form.picked.includes(row.id))}
                  checked={form.picked.includes(row.id)} onChange={() => pick(row.id)} /></td>
                <td><b>{row.name}</b></td>
                <td className="mono">{row.address}</td>
                <td>{M.modelName(row)}<span className="mgr-dim"> · {M.isGrismA(row) ? M.lineName(row) : row.line === "master" ? "MIPS" : "arm64"}</span></td>
                <td className="mono" title={row.nfs.known ? "" : t("ns.nfsGuess")}>{nfsText(row)}</td>
                <td className="mono mgr-dim">{(form.dir.trim() || saved.dir) + "/" + row.folder}</td>
                <td className={h2[row.id]?.error ? "set-hint err" : ""}>{h2Text(row)}</td>
                <td className="mgr-files-act">
                  {isExported(row) && <>
                    <button className="copy-btn" disabled={!!busy} onClick={() => test(row)}>{busy === "test" + row.id ? t("common.working") : t("ns.test")}</button>
                    {!(on && on.enable && on.ours) && <button className="copy-btn" disabled={!!busy || !h2[row.id]?.h2}
                      onClick={() => askAct(row, "attach")}>{t("ns.attach")}</button>}
                  </>}
                  {on && on.enable && <button className="copy-btn mgr-danger" disabled={!!busy} onClick={() => askAct(row, "detach")}>{t("ns.detach")}</button>}
                </td>
              </tr>);
          })}
          {(d.gone || []).map((g) => (
            <tr key={"gone" + g.id} className="mgr-dim"><td></td><td colSpan={7}>{t("ns.gone").replace("{folder}", g.name).replace("{addr}", g.address)}</td></tr>))}
        </tbody>
      </table></div>
      <div className="mgr-buttons left">
        <button className="sys-refresh" disabled={!!busy || !changed} onClick={() => save()}>{busy === "save" ? t("common.saving") : t("common.save")}</button>
        <button className="ws-btn" disabled={!!busy} onClick={() => { load(); listedIds.split(",").filter(Boolean).forEach((id) => readH2(id)); }}>{t("common.refresh")}</button>
        {msg && <span className="mgr-ok">{msg}</span>}
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {changed && saved.enabled && form.dir.trim() && form.dir.trim() !== saved.dir && <p className="set-hint">{t("ns.dirChanged")}</p>}
      {(st.kept || []).map((k) => <p key={k.address + k.dir} className="set-hint err">{t("ns.keptExport").replace("{addr}", k.address).replace("{dir}", k.dir)}</p>)}
      <p className="set-hint dim">{t("ns.hint")}</p>
      {leave && (() => {
        const off = !form.enabled || form.dir.trim() !== saved.dir;      // the switch or the directory changes: nobody can stay
        const blocked = off && leave.need.some((x) => leave.pick[x.id] === "keep");
        const set = (id, v) => setLeave((l) => ({ ...l, pick: { ...l.pick, [id]: v } }));
        return (
          <Modal title={t("ns.leaveTitle")} onClose={() => setLeave(null)} warn>
            <p>{t("ns.leaveLead")}</p>
            {leave.need.map((x) => (
              <div key={x.id} className="mgr-leave-row">
                <p><b>{x.name}</b> <span className="mono mgr-dim">{x.folder}</span></p>
                <p className={"set-hint" + (x.state === "on" && !x.reboot ? "" : " err")}>
                  {x.state === "unknown" ? t("ns.leaveUnknown").replace("{why}", x.why || "?") : t(x.reboot ? "ns.leaveMips" : "ns.leaveArm")}</p>
                {x.state === "on" && <label className="mgr-check"><input type="radio" name={"lv" + x.id} checked={leave.pick[x.id] === "detach"} onChange={() => set(x.id, "detach")} />
                  <span>{t(x.reboot ? "ns.optDetachReboot" : "ns.optDetach")}</span></label>}
                <label className="mgr-check"><input type="radio" name={"lv" + x.id} checked={leave.pick[x.id] === "keep"} onChange={() => set(x.id, "keep")} />
                  <span>{t("ns.optKeep")}</span></label>
                {x.state === "unknown" && <label className="mgr-check"><input type="radio" name={"lv" + x.id} checked={leave.pick[x.id] === "force"} onChange={() => set(x.id, "force")} />
                  <span>{t("ns.optForce")}</span></label>}
              </div>))}
            {blocked && <p className="set-hint err">{t("ns.leaveKeepBlocked")}</p>}
            <div className="mgr-buttons">
              <button className="copy-btn" onClick={() => setLeave(null)}>{t("common.cancel")}</button>
              <button className="del" disabled={!!busy || blocked} onClick={() => save(leave.pick)}>{busy === "save" ? t("common.saving") : t("ns.leaveGo")}</button>
            </div>
          </Modal>);
      })()}
      {ask && (
        <Modal title={t(ask.act === "attach" ? "ns.askAttach" : "ns.askDetach").replace("{node}", ask.row.name)} onClose={() => setAsk(null)} warn={ask.reboot || ask.replace}>
          {ask.act === "attach" && <p className="mono">{(ask.row.share || {}).dev}</p>}
          {ask.replace && <p className="set-hint err">{t("ns.askReplace").replace("{what}", `${ask.cur.type} ${ask.cur.dev}`)}</p>}
          {ask.reboot ? <p className="set-hint err">{t("ns.askReboot")}</p>
            : ask.act === "attach" && !(ask.cur && ask.cur.enable) ? <p className="set-hint">{t("ns.askRestart")}</p>
            : ask.act === "detach" ? <p className="set-hint">{t(ask.row.line === "master" ? "ns.askReboot" : "ns.askRestart")}</p>
            : <p className="set-hint">{t("ns.askReload")}</p>}
          <div className="mgr-plugin-actions mgr-plugin-confirm">
            <button className="ws-btn" onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className={"ws-btn" + (ask.reboot || ask.act === "detach" ? " mgr-danger" : "")} onClick={doAct}>
              {t(ask.reboot ? "ns.doReboot" : ask.act === "attach" ? "ns.attach" : "ns.detach")}</button>
          </div>
        </Modal>)}
    </div>
  );
}

function PowerCard({ t, call, bmc }) {
  const [ask, setAsk] = useState(null);           // {action, word, typed, cards, err}
  const [run, setRun] = useState(null);           // the server's sequence state
  const [busy, setBusy] = useState(false);
  const going = run && run.phase !== "failed" && run.phase !== "host";
  useEffect(() => {
    if (!going) return undefined;
    const id = setInterval(async () => {
      try { setRun(await call("/api/v1/host/power", { background: true })); }
      catch (e) { setRun((x) => ({ ...x, phase: "host" })); }        // gone: the host is going down
    }, 2000);
    return () => clearInterval(id);
  }, [going, call]);
  const noBmc = !bmc || !bmc.ip || bmc.ip === "0.0.0.0";
  const cardText = (v) => {
    const [k, ...why] = String(v).split(":");
    const word = t("pw.card." + k);
    return (word === "pw.card." + k ? v : word) + (why.length ? ` (${why.join(":").trim()})` : "");
  };
  const start = async () => {
    setBusy(true);
    try {
      const r = await call("/api/v1/host/power", { method: "POST", body: { action: ask.action, confirm: ask.typed.trim(), cards: ask.cards } });
      setRun({ phase: r.cards.length ? "cards" : "host", action: ask.action, cards: Object.fromEntries(r.cards.map((c) => [c, "asking"])) });
      setAsk(null);
    } catch (e) { setAsk((a) => ({ ...a, err: e.message })); } finally { setBusy(false); }
  };
  return (
    <div className="sys-card">
      <h3 className="sys-card-title">{t("pw.title")}</h3>
      <p className="set-hint">{t("pw.lead")}</p>
      <p className={"set-hint" + (noBmc ? " err" : " dim")}>{noBmc ? t("pw.noBmc") : t("pw.bmc").replace("{ip}", bmc.ip)}</p>
      {run ? (
        <div className="mgr-pending">
          <div>
            <b>{t(run.action === "reboot" ? "pw.rebooting" : "pw.poweringOff")}</b>
            {Object.keys(run.cards || {}).length > 0 && (
              <ul className="mgr-plain">{Object.entries(run.cards).map(([k, v]) => <li key={k}><span className="mono">{k}</span>: {cardText(v)}</li>)}</ul>
            )}
            {run.phase === "failed" && <p className="set-hint err">{run.error}</p>}
            {run.phase === "host" && <p className="set-hint">{t(run.action === "reboot" ? "pw.hostReboot" : "pw.hostOff")}</p>}
          </div>
        </div>
      ) : (
        <div className="mgr-buttons left">
          <button className="sys-refresh" onClick={() => setAsk({ action: "reboot", word: "REBOOT", typed: "", cards: true })}>{t("pw.reboot")}</button>
          <button className="del" onClick={() => setAsk({ action: "poweroff", word: "POWEROFF", typed: "", cards: true })}>{t("pw.poweroff")}</button>
        </div>
      )}
      {ask && (
        <Modal title={t(ask.action === "reboot" ? "pw.rebootTitle" : "pw.poweroffTitle")} onClose={busy ? undefined : () => setAsk(null)} warn>
          <p>{t(ask.action === "reboot" ? "pw.rebootBody" : "pw.poweroffBody")}</p>
          {ask.action === "poweroff" && noBmc && <p className="set-hint err">{t("pw.noBmc")}</p>}
          {ask.action === "poweroff" && (
            <label className="mgr-check"><input type="checkbox" checked={ask.cards} onChange={(e) => setAsk({ ...ask, cards: e.target.checked })} />{t("pw.cardsFirst")}</label>
          )}
          <label className="ml"><span>{t("pw.type").replace("{w}", ask.word)}</span>
            <input className="mono" autoFocus autoComplete="off" value={ask.typed} onChange={(e) => setAsk({ ...ask, typed: e.target.value, err: "" })} /></label>
          {ask.err && <p className="set-hint err">{ask.err}</p>}
          <div className="mgr-buttons">
            <button className="copy-btn" disabled={busy} onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className="del" disabled={busy || ask.typed.trim() !== ask.word} onClick={start}>{t(ask.action === "reboot" ? "pw.reboot" : "pw.poweroff")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ settings */
/* Who checks passwords: the local accounts, or a TACACS+ / RADIUS server first.
   A try button asks the server about an account with the settings on the form,
   saved or not, so a server can be checked before anyone depends on it. */
function SignInServerCard({ t, call }) {
  const [f, setF] = useState(null);
  const [hasSecret, setHasSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [probe, setProbe] = useState({ username: "", password: "" });
  const [probeOut, setProbeOut] = useState(null);
  const load = useCallback(async () => {
    try { const r = await call("/api/v1/settings/auth"); setF(M.authToForm(r)); setHasSecret(!!r.has_secret); }
    catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  if (!f) return <div className="sys-card"><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try { const r = await call("/api/v1/settings/auth", { method: "PUT", body: M.formToAuth(f) });
      setF(M.authToForm(r)); setHasSecret(!!r.has_secret); setMsg(t("common.saved")); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const tryIt = async () => {
    setBusy(true); setProbeOut(null);
    try { setProbeOut(await call("/api/v1/settings/auth/test", { method: "POST", body: { ...M.formToAuth(f), ...probe } })); }
    catch (e) { setProbeOut({ result: "error", detail: e.message }); } finally { setBusy(false); }
  };
  const remote = f.mode !== "local";
  const setSrv = (i, patch) => setF({ ...f, servers: f.servers.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="sys-card mgr-wide-card">
      <h3 className="sys-card-title">{t("auth.title")}</h3>
      <p className="set-hint">{t("auth.lead")}</p>
      <div className="acct-seg mgr-seg">
        {["local", "tacacs", "radius"].map((m) => (
          <button key={m} className={f.mode === m ? "on" : ""} onClick={() => setF({ ...f, mode: m })}>{t("auth.mode." + m)}</button>
        ))}
      </div>
      {remote && (
        <>
          {f.servers.map((x, i) => (
            <div className="mgr-row2" key={i}>
              <label className="ml"><span>{t("auth.server")} {i + 1}</span><input value={x.host} onChange={(e) => setSrv(i, { host: e.target.value })} /></label>
              <label className="ml mgr-port"><span>{t("host.port")}</span>
                <input value={x.port} placeholder={f.mode === "tacacs" ? "49" : "1812"} onChange={(e) => setSrv(i, { port: e.target.value })} /></label>
              {f.servers.length > 1 && <button className="del mgr-rowdel" onClick={() => setF({ ...f, servers: f.servers.filter((_, j) => j !== i) })}>{t("common.delete")}</button>}
            </div>
          ))}
          <button className="copy-btn" disabled={f.servers.length >= 3} onClick={() => setF({ ...f, servers: [...f.servers, { host: "", port: "" }] })}>{t("auth.addServer")}</button>
          <div className="set-grid">
            <label className="ml"><span>{t("auth.secret")}</span>
              <input type="password" autoComplete="new-password" value={f.secret} placeholder={hasSecret ? t("auth.secretKept") : ""}
                onChange={(e) => setF({ ...f, secret: e.target.value })} /></label>
            <label className="ml"><span>{t("auth.timeout")}</span>
              <input type="number" min={1} max={30} value={f.timeout} onChange={(e) => setF({ ...f, timeout: e.target.value })} /></label>
            <label className="ml"><span>{t("auth.defaultPriv")}</span>
              <select value={f.default_priv} onChange={(e) => setF({ ...f, default_priv: Number(e.target.value) })}>
                {M.PRIV_LEVELS.map((p) => <option key={p} value={p}>{t("role." + M.roleOf(p))}</option>)}
              </select></label>
          </div>
          <p className="set-hint dim">{t("auth.levelHint." + f.mode)}</p>
          <label className="mgr-check"><input type="checkbox" checked={f.fallback} onChange={(e) => setF({ ...f, fallback: e.target.checked })} /> {t("auth.fallback")}</label>
          {f.mode === "radius" && (
            <label className="mgr-check"><input type="checkbox" checked={f.require_ma} onChange={(e) => setF({ ...f, require_ma: e.target.checked })} /> {t("auth.requireMa")}</label>
          )}
          <label className="ml"><span>{t("auth.localHosts")}</span>
            <input value={f.local_hosts} placeholder="192.168.1.0/24, 10.0.0.5" onChange={(e) => setF({ ...f, local_hosts: e.target.value })} /></label>
          <p className="set-hint dim">{t("auth.localHostsHint")}</p>
          <h4 className="mgr-h4">{t("auth.try")}</h4>
          <div className="mgr-row2">
            <label className="ml"><span>{t("acc.name")}</span><input value={probe.username} autoComplete="off" onChange={(e) => setProbe({ ...probe, username: e.target.value })} /></label>
            <label className="ml"><span>{t("login.password")}</span><input type="password" autoComplete="new-password" value={probe.password}
              onChange={(e) => setProbe({ ...probe, password: e.target.value })} /></label>
            <button className="copy-btn mgr-rowdel" disabled={busy || !probe.username || !probe.password} onClick={tryIt}>{t("auth.tryBtn")}</button>
          </div>
          {probeOut && (
            <p className={"set-hint " + (probeOut.result === "accepted" ? "" : "err")}>
              {t("auth.result." + probeOut.result) + (probeOut.role ? " — " + t("role." + probeOut.role) : "")}
              <span className="mgr-dim"> {probeOut.detail}</span>
            </p>
          )}
        </>
      )}
      <p className="set-hint dim">{t("auth.recover")}</p>
      <div className="mgr-buttons left">
        <button className="sys-refresh" disabled={busy} onClick={save}>{t("common.save")}</button>
        {msg && <span className="mgr-ok">{msg}</span>}
      </div>
      {err && <p className="set-hint err">{err}</p>}
    </div>
  );
}

/* The PacketX Feed (manager 0.24.0): the API key, and the copy of its application lists the NetFlow and syslog
   analysis name things by. The key goes one way: the manager only says whether it has one. */
/* What the threat lists do not count, on top of the applications' own hosts and the CDNs (0.41.0; the user, 2026-12-29: Squarespace,
   幫我讓名單可以設定): an application's name, an address, a network, a domain. Each change is saved at once, as the switches above. */
function FeedExcept({ t, rows, busy, save, err }) {
  const [text, setText] = useState("");
  const all = rows.map((r) => r.v), add = M.splitEntries(text).filter((x) => !all.some((y) => y.toLowerCase() === x.toLowerCase()));
  const go = async (e) => { e.preventDefault(); if (add.length && !busy && await save([...all, ...add])) setText(""); };
  return (
    <form className="ml feed-except" id="feed-except" onSubmit={go}>
      <label htmlFor="feed-except-in"><span>{t("feed.except")}</span></label>
      {rows.length > 0 && <ul className="feed-except-list">{rows.map((r) => <li key={r.v} className={r.known ? "" : "unknown"} title={r.known ? t("feed.except." + r.kind) : t("feed.except.unknown")}>
        {r.v}<button type="button" disabled={busy} aria-label={t("feed.except.drop").replace("{x}", r.v)} onClick={() => save(all.filter((x) => x !== r.v))}>×</button></li>)}</ul>}
      <div className="mgr-buttons left"><input id="feed-except-in" type="text" spellCheck="false" autoComplete="off" value={text} disabled={busy} placeholder={t("feed.except.ph")} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="copy-btn" disabled={busy || !add.length}>{t("feed.except.add")}</button></div>
      {err}
      <p className="set-hint dim">{t("feed.except.hint")}</p>
    </form>
  );
}

function FeedCard({ t, call }) {
  const [v, setV] = useState(null);
  const [key, setKey] = useState("");
  const [host, setHost] = useState(null);         // null: as saved
  const [verify, setVerify] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [errAt, setErrAt] = useState("");         // "except": the refusal is of the list's entry, "" of anything else
  const [msg, setMsg] = useState("");
  const [gone, setGone] = useState(false);
  const load = useCallback(async () => {
    try { setV(await call("/api/v1/settings/feed")); }
    catch (e) { if (e.status === 404) setGone(true); else setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const running = !!(v && v.running);
  useEffect(() => {
    if (!running) return undefined;
    const i = setInterval(load, 2000);
    return () => clearInterval(i);
  }, [running, load]);
  if (gone) return null;
  if (!v) return <div className="sys-card" id="sec-feed"><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const put = async (body, done, at = "") => {
    setBusy(true); setErr(""); setErrAt(at); setMsg("");
    try { setV(await call("/api/v1/settings/feed", { method: "PUT", body })); if (at) return true; setKey(""); setHost(null); setVerify(null); setMsg(done); return true; }
    catch (e) { setErr(e.message); load(); return false; } finally { setBusy(false); }
  };
  const sync = async () => {
    if (v.threats && !window.confirm(t("feed.threats.syncConfirm").replace("{n}", pts))) return;
    setBusy(true); setErr(""); setMsg("");
    try { setV(await call("/api/v1/settings/feed/sync", { method: "POST", body: {} })); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const edit = M.feedEdit(v, { key, host, verify });
  const n = (x) => Number(x || 0).toLocaleString();
  const pts = n(M.feedThreatPoints(v)), bad = v.threat_lists || [];
  const setThreats = (on) => {
    if (on && !bad.length && !window.confirm(t("feed.threats.onConfirm").replace("{n}", pts))) return;
    put({ threats: on }, t("common.saved"));
  };
  const step = M.feedStep(v.progress);
  const say = (x) => { const e = M.feedError(x); return e ? t(e.key).replace("{until}", e.until || "").replace("{x}", e.x || "").replace("{near}", e.near || "") : x; };
  const said = err ? <p className="set-hint err" title={err}>{say(err)}</p> : null;          // beside what was asked for
  return (
    <div className="sys-card" id="sec-feed">
      <h3 className="sys-card-title">{t("feed.title")}</h3>
      <p className="set-hint">{t("feed.lead")}</p>
      <label className="ml"><span>{t("feed.host")}</span>
        <input type="text" spellCheck="false" autoComplete="off" value={host ?? v.host} placeholder={v.default_host} onChange={(e) => setHost(e.target.value)} /></label>
      <label className="ml"><span>{t("feed.key")}</span>
        <input type="password" autoComplete="new-password" value={key} placeholder={edit.needsKey ? t("feed.keyAgain") : v.key_set ? t("feed.keyKept") : ""} onChange={(e) => setKey(e.target.value)} /></label>
      <label className="mgr-check"><input type="checkbox" disabled={busy} checked={verify ?? v.verify} onChange={(e) => setVerify(e.target.checked)} /> {t("feed.verify")}</label>
      {!(verify ?? v.verify) && <p className="set-hint warn">{t("feed.verifyOff")}</p>}
      <div className="mgr-buttons left">
        <button className="sys-refresh" disabled={busy || !edit.body} onClick={() => put(edit.body, t("common.saved"))}>{t("feed.save")}</button>
        {v.key_set && <button className="copy-btn" disabled={busy || running} onClick={() => { if (window.confirm(t("feed.removeConfirm"))) put({ key: "" }, t("feed.removed")); }}>{t("feed.remove")}</button>}
        {msg && <span className="mgr-ok">{msg}</span>}
      </div>
      {!errAt && said}
      <label className="mgr-check"><input type="checkbox" disabled={busy || !v.key_set} checked={v.enabled}
        onChange={(e) => put({ enabled: e.target.checked }, t("common.saved"))} /> {t("feed.enable")}</label>
      <label className="mgr-check"><input type="checkbox" disabled={busy} checked={v.networks}
        onChange={(e) => put({ networks: e.target.checked }, t("common.saved"))} /> {t("feed.networks")}</label>
      <p className="set-hint dim">{t("feed.networksHint")}</p>
      {v.threats !== undefined && <>
        <label className="mgr-check"><input id="feed-threats" type="checkbox" disabled={busy || !v.enabled} checked={v.threats} onChange={(e) => setThreats(e.target.checked)} /> {t("feed.threats")}</label>
        <p className="set-hint dim">{t("feed.threats.hint")}</p>
        {v.threats && <>
          <label className="mgr-check"><input id="feed-threat-urls" type="checkbox" disabled={busy} checked={v.threat_skip_urls} onChange={(e) => put({ threat_skip_urls: e.target.checked }, t("common.saved"))} /> {t("feed.threats.urls")}</label>
          <p className="set-hint dim">{t("feed.threats.urlsHint")}</p></>}
        {v.threats && v.threat_except && <FeedExcept t={t} rows={v.threat_except} busy={busy} save={(rows) => put({ threat_except: rows }, "", "except")} err={errAt === "except" && said} />}
        {v.threats && <label className="ml"><span>{t("feed.threats.age")}</span>
          <select id="feed-threat-days" disabled={busy} value={v.threat_days} onChange={(e) => put({ threat_days: Number(e.target.value) }, t("common.saved"))}>
            {[1, 7, 14, 30].map((d) => <option key={d} value={d}>{t("feed.threats.days").replace("{n}", d)}</option>)}</select></label>}
        {v.threats && <p className="set-hint dim">{t("feed.threats.cost").replace("{n}", pts)}</p>}
      </>}
      {v.enabled && <div className="mgr-buttons left"><button className="copy-btn" disabled={busy || running} onClick={sync}>{running ? t("feed.syncing") : t("feed.sync")}</button></div>}
      {v.key_set && (
        <dl className="mgr-kv">
          <dt>{t("feed.state")}</dt><dd>{running ? t("feed.syncing") + (step ? ` ${t("feed.step." + step.what)}${step.n ? ` ${step.n}` : ""}` : "") : !v.enabled ? t("feed.off") : v.ready ? t("feed.ready") : t("feed.empty")}</dd>
          <dt>{t("feed.lists")}</dt><dd>{t("feed.counts").replace("{a}", n(v.apps)).replace("{d}", n(v.domains)).replace("{n}", n(v.nets))}</dd>
          {v.threats && <><dt>{t("feed.threats.lists")}</dt><dd>{bad.length ? bad.map((l) => <div key={l.source}>{t("feed.threats.list").replace("{l}", l.label).replace("{i}", n(l.ips)).replace("{d}", n(l.domains)).replace("{at}", M.fmtTime(l.at))}</div>) : t("feed.empty")}</dd></>}
          <dt>{t("feed.fetched")}</dt><dd>{v.domains_at ? M.fmtTime(v.domains_at) : "–"}</dd>
          <dt>{t("feed.checked")}</dt><dd>{v.checked_at ? M.fmtTime(v.checked_at) : "–"}</dd>
          <dt>{t("feed.points")}</dt><dd>{t("feed.pointsVal").replace("{m}", n(v.points_month)).replace("{t}", n(v.points_total))}</dd>
        </dl>
      )}
      {v.error && <p className="set-hint err">{t("feed.failed").replace("{at}", M.fmtTime(v.error_at))} <span title={v.error}>{say(v.error)}</span></p>}
    </div>
  );
}

/* The manager's own questions to the network's hosts (manager 0.32.0, probe.py): off by default, and only the networks named here. */
function ProbeCard({ t, call }) {
  const [v, setV] = useState(null);
  const [form, setForm] = useState(null);         // {certs, tls, ssh, macs, names, snmp, nets, skip, dns, communities} as typed; null: as saved
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [gone, setGone] = useState(false);
  const load = useCallback(async () => {
    try { setV(await call("/api/v1/settings/probe")); }
    catch (e) { if (e.status === 404) setGone(true); else setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  const running = !!(v && v.running);
  useEffect(() => {
    if (!running) return undefined;
    const i = setInterval(load, 1500);
    return () => clearInterval(i);
  }, [running, load]);
  if (gone) return null;
  if (!v) return <div className="sys-card" id="sec-probe"><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const f = form || { ...Object.fromEntries(M.PROBE_KINDS.map((k) => [k, !!v[k]])), nets: v.nets.join("\n"), skip: v.skip.join("\n"), dns: (v.dns || []).join("\n"), communities: "" };
  const set = (x) => { setForm({ ...f, ...x }); setMsg(""); setErr(""); };
  const edit = M.probeEdit(v, f);
  const act = async (path, method, body, done) => {
    setBusy(true); setErr(""); setMsg("");
    try { setV(await call(path, { method, body })); if (method === "PUT") setForm(null); setMsg(done); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const say = (x) => { const e = M.probeError(x); return e ? t(e.key).replace("{x}", e.x || "") : x; };
  const here = v.here.filter((n) => !edit.nets.includes(n)), ready = { certs: v.ready, tls: v.tls_ready, ssh: v.ssh_ready, macs: v.macs_ready, names: v.macs_ready, snmp: v.macs_ready, vms: v.platforms.length > 0 };
  const fill = (key, o) => Object.entries(o).reduce((x, [k, n]) => x.replace(`{${k}}`, n), t(key));
  const row = (id, hint, warn) => <>
    <label className="mgr-check"><input id={"probe-" + id} type="checkbox" disabled={busy} checked={f[id]} onChange={(e) => set({ [id]: e.target.checked })} /> {t("probe." + id)}</label>
    <p className="set-hint dim">{t(hint)}</p>
    {warn}
  </>;
  const last = [
    ["certs", v.last, "probe.kCerts", (l) => fill("probe.resultVal", { a: l.asked, r: l.read, f: l.failed }), "probe.where"],
    ["tls", v.last_tls, "probe.kTls", (l) => fill("probe.tlsVal", { a: l.asked, r: l.read, f: l.failed }), "probe.tlsWhere"],
    ["ssh", v.last_ssh, "probe.kSsh", (l) => fill("probe.tlsVal", { a: l.asked, r: l.read, f: l.failed }), "probe.sshWhere"],
    ["macs", v.last_macs, "probe.kMacs", (l) => fill("probe.macsVal", { a: l.asked, r: l.read }), "probe.macsWhere"],
    ["names", v.last_names, "probe.kNames", (l) => fill("probe.namesVal", { a: l.asked, r: l.read, d: l.by.dns, n: l.by.netbios, m: l.by.mdns }), "probe.namesWhere"],
    ["snmp", v.last_snmp, "probe.kSnmp", (l) => fill("probe.snmpVal", { a: l.asked, r: l.read }), "probe.snmpWhere"],
  ].filter(([k, l]) => v[k] && l && l.at);
  return (<>
    <div className="sys-card" id="sec-probe">
      <h3 className="sys-card-title">{t("probe.title")}</h3>
      <p className="set-hint">{t("probe.lead")}</p>
      {row("certs", "probe.certsHint", f.certs && !v.ready && <p className="set-hint warn">{t("probe.needsSyslog")}</p>)}
      {row("tls", "probe.tlsHint", f.tls && !v.tls_ready && <p className="set-hint warn">{t("probe.needsSyslogTls")}</p>)}
      {row("ssh", "probe.sshHint", f.ssh && !v.ssh_ready && <p className="set-hint warn">{t("probe.needsNetflowSsh")}</p>)}
      {row("macs", "probe.macsHint", <>
        {f.macs && !v.macs_ready && <p className="set-hint warn">{t("probe.needsNetflow")}</p>}
        {v.macs && !form && !v.near && <p className="set-hint warn">{t("probe.notNear")}</p>}</>)}
      {row("names", "probe.namesHint", f.names && <>
        {!v.macs_ready && <p className="set-hint warn">{t("probe.needsNetflowNames")}</p>}
        <label className="ml probe-dns"><span>{t("probe.dns")}</span>
          <textarea id="probe-dns" rows={2} spellCheck="false" value={f.dns} placeholder="192.168.1.10" onChange={(e) => set({ dns: e.target.value })} /></label>
        <p className="set-hint dim">{t("probe.dnsHint")}</p></>)}
      {v.communities_set !== undefined && row("snmp", "probe.snmpHint", f.snmp && <>
        {!v.macs_ready && <p className="set-hint warn">{t("probe.needsNetflowSnmp")}</p>}
        <label className="ml probe-dns"><span>{t("probe.community")}</span>
          <textarea id="probe-community" rows={2} spellCheck="false" autoComplete="off" value={f.communities} placeholder={v.communities_set ? t("probe.communityKept").replace("{n}", v.communities_set) : ""} onChange={(e) => set({ communities: e.target.value })} /></label>
        <p className="set-hint dim">{t("probe.communityHint")}</p>
        {edit.needsCommunity && <p className="set-hint warn">{t("probe.e.community")}</p>}</>)}
      {!f.snmp && v.communities_set > 0 && <p className="set-hint"><button id="probe-community-clear" type="button" className="copy-btn" disabled={busy} onClick={() => act("/api/v1/settings/probe", "PUT", { snmp: false, communities: [] }, t("common.saved"))}>{t("probe.communityClear")}</button></p>}
      <label className="ml"><span>{t("probe.nets")}</span>
        <textarea id="probe-nets" rows={3} spellCheck="false" value={f.nets} placeholder="192.168.1.0/24" onChange={(e) => set({ nets: e.target.value })} /></label>
      {here.length > 0 && <p className="set-hint dim">{t("probe.here")} {here.map((n) => <button key={n} type="button" className="copy-btn" disabled={busy} onClick={() => set({ nets: [...edit.nets, n].join("\n") })}>+ {n}</button>)}</p>}
      <label className="ml"><span>{t("probe.skip")}</span>
        <textarea id="probe-skip" rows={2} spellCheck="false" value={f.skip} placeholder="192.168.1.13" onChange={(e) => set({ skip: e.target.value })} /></label>
      <p className="set-hint dim">{t("probe.never")}</p>
      {edit.needsNets && <p className="set-hint warn">{t("probe.e.nets")}</p>}
      <div className="mgr-buttons left">
        <button id="probe-save" className="sys-refresh" disabled={busy || !edit.body} onClick={() => act("/api/v1/settings/probe", "PUT", edit.body, t("common.saved"))}>{t("probe.save")}</button>
        {[...M.PROBE_KINDS, "vms"].some((k) => v[k]) && <button id="probe-run" className="copy-btn" disabled={busy || running || ![...M.PROBE_KINDS, "vms"].some((k) => v[k] && ready[k])} onClick={() => act("/api/v1/settings/probe/run", "POST", {}, "")}>{running ? t("probe.running").replace("{a}", v.done).replace("{b}", v.total) : t("probe.run")}</button>}
        {msg && <span className="mgr-ok">{msg}</span>}
      </div>
      {err && <p className="set-hint err" title={err}>{say(err)}</p>}
      {last.length > 0 && <dl className="mgr-kv probe-last">{last.map(([k, l, name, text, where]) => <Fragment key={k}>
        <dt>{t(name)}</dt><dd>{text(l)} <span className="mgr-dim">{M.fmtTime(l.at)}</span><div className="mgr-dim">{t(where)}</div></dd></Fragment>)}</dl>}
    </div>
    <VmPlatformCard t={t} call={call} v={v} setV={setV} say={say} running={running} />
  </>);
}

/* The platforms whose virtual machines are read (manager 0.35.0): added with an account, once they answered with it. The list
   empty means nothing is asked. */
function VmPlatformCard({ t, call, v, setV, say, running }) {
  const blank = { kind: "vmware", address: "", port: "", user: "", secret: "" };
  const [form, setForm] = useState(null);         // the one being added, null: none
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const f = form || blank, set = (x) => { setForm({ ...f, ...x }); setErr(""); };
  const act = async (path, method, body) => {
    setBusy(true); setErr("");
    try { setV(await call(path, { method, body })); setForm(null); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const full = f.address.trim() && f.user.trim() && f.secret, pve = f.kind === "proxmox";
  return (
    <div className="sys-card" id="sec-vmplat">
      <h3 className="sys-card-title">{t("vmp.title")}</h3>
      <p className="set-hint">{t("vmp.lead")}</p>
      {v.platforms.length > 0 && <>
        <label className="mgr-check"><input id="vmp-on" type="checkbox" disabled={busy} checked={!!v.vms} onChange={(e) => act("/api/v1/settings/probe", "PUT", { vms: e.target.checked })} /> {t("vmp.on")}</label>
        <ul className="vmp-list" id="vmp-list">{v.platforms.map((p) => <li key={p.id}>
          <div><b>{p.title}</b><button className="del" disabled={busy} onClick={() => { if (window.confirm(t("vmp.dropAsk").replace("{x}", p.address))) act(`/api/v1/settings/probe/platforms/${p.id}`, "DELETE"); }}>{t("vmp.drop")}</button></div>
          <div className="mgr-dim" title={`SHA-256 ${p.sha256}`}><span className="mono">{p.address}:{p.port}</span> · {t("vmp.user")} {p.user}</div>
          <div>{p.at ? <>{t("vmp.count").replace("{n}", p.vms).replace("{on}", p.on)} <span className="mgr-dim">{M.fmtTime(p.at)}</span></> : <span className="mgr-dim">{t(running ? "vmp.reading" : "vmp.never")}</span>}</div>
          {p.error && <div className="set-hint err" title={p.error}>{say(p.error)}</div>}</li>)}</ul>
        {!v.macs && <p className="set-hint warn">{t("vmp.noMacs")}</p>}
      </>}
      {!form ? <div className="mgr-buttons left"><button id="vmp-new" className="copy-btn" onClick={() => setForm(blank)}>{t("vmp.new")}</button></div>
        : <form className="mgr-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (full && !busy) act("/api/v1/settings/probe/platforms", "POST", { ...f, port: Number(f.port) || null }); }}>
          <div className="mgr-row2">
            <label className="ml"><span>{t("vmp.kind")}</span><select id="vmp-kind" value={f.kind} disabled={busy} onChange={(e) => set({ kind: e.target.value })}>
              <option value="vmware">VMware ESXi / vCenter</option><option value="proxmox">Proxmox VE</option></select></label>
            <label className="ml"><span>{t("vmp.address")}</span><input id="vmp-address" type="text" value={f.address} disabled={busy} spellCheck="false" placeholder="192.168.1.20" onChange={(e) => set({ address: e.target.value })} /></label>
            <label className="ml mgr-port"><span>{t("vmp.port")}</span><input id="vmp-port" type="text" inputMode="numeric" value={f.port} disabled={busy} placeholder={pve ? "8006" : "443"} onChange={(e) => set({ port: e.target.value.replace(/\D/g, "").slice(0, 5) })} /></label>
          </div>
          <div className="mgr-row2">
            <label className="ml"><span>{t(pve ? "vmp.tokenId" : "vmp.user")}</span><input id="vmp-user" type="text" value={f.user} disabled={busy} spellCheck="false" autoComplete="off" placeholder={pve ? "grism@pve!manager" : "grism-ro"} onChange={(e) => set({ user: e.target.value })} /></label>
            <label className="ml"><span>{t(pve ? "vmp.tokenSecret" : "vmp.password")}</span><input id="vmp-secret" type="password" value={f.secret} disabled={busy} autoComplete="new-password" onChange={(e) => set({ secret: e.target.value })} /></label>
          </div>
          <p className="set-hint dim">{t(pve ? "vmp.hintPve" : "vmp.hintVmware")}</p>
          <div className="mgr-buttons left">
            <button id="vmp-add" type="submit" className="sys-refresh" disabled={busy || !full}>{t(busy ? "vmp.adding" : "vmp.add")}</button>
            <button type="button" className="copy-btn" disabled={busy} onClick={() => { setForm(null); setErr(""); }}>{t("common.cancel")}</button>
          </div>
        </form>}
      {err && <p className="set-hint err" title={err}>{say(err)}</p>}
    </div>
  );
}

/* AI tools that may ask this manager over MCP (manager 0.38.0, mcp.py): off by default, reading only, each with a token of its own. */
function McpCard({ t, call, onAi }) {
  const [v, setV] = useState(null);
  const [gone, setGone] = useState(false);
  const [form, setForm] = useState(null);         // the token being made, null: none
  const [made, setMade] = useState(null);         // {name, token}: shown this once
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const load = useCallback(async () => {
    try { setV(await call("/api/v1/settings/mcp")); }
    catch (e) { if (e.status === 404) setGone(true); else setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  if (gone) return null;
  if (!v) return <div className="sys-card" id="sec-mcp"><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const fill = (key, o) => Object.entries(o).reduce((x, [k, n]) => x.replace(`{${k}}`, n), t(key));
  const toolName = (x) => { const k = "mcp.t." + x.name, s = t(k); return s === k ? x.title : s; };
  const say = (x) => { const e = M.mcpError(x); return e ? t(e.key).replace("{x}", e.x || "") : x; };
  const act = async (path, method, body) => {
    setBusy(true); setErr(""); setMsg("");
    try { const r = await call(path, { method, body }); if (r.tokens) { setV(r); onAi?.(); } return r; }
    catch (e) { setErr(e.message); return null; } finally { setBusy(false); }
  };
  const make = async () => {
    const r = await act("/api/v1/settings/mcp/tokens", "POST", { name: form.name, days: form.days ? Number(form.days) : null, hosts: form.hosts.split(/[\s,;]+/).filter(Boolean), propose: form.propose, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "" });
    if (r) { setMade({ name: form.name.trim(), token: r.token }); setForm(null); }
  };
  const renew = async () => {
    if (window.confirm(t("mcp.renewAsk")) && await act("/api/v1/settings/mcp/certificate", "POST", { name: window.location.hostname })) setMsg(t("mcp.renewed"));
  };
  const copy = async (what, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1600); } catch { /* the text can be selected */ }
  };
  const url = window.location.origin + v.path, cert = M.mcpCertificate(v.certificate, window.location.hostname);
  const setup = M.mcpSetup(url, made ? made.token : "");
  const block = (id, label, text) => <div className="mcp-block"><div><span className="mgr-dim">{label}</span><button type="button" className="copy-btn" onClick={() => copy(id, text)}>{t(copied === id ? "mcp.copied" : "mcp.copy")}</button></div>
    <pre id={"mcp-" + id} tabIndex={0}>{text}</pre></div>;
  return (
    <div className="sys-card" id="sec-mcp">
      <h3 className="sys-card-title">{t("mcp.title")}</h3>
      <p className="set-hint">{t("mcp.lead")}</p>
      <p className="set-hint warn">{t("mcp.vendor")}</p>
      <label className="mgr-check"><input id="mcp-on" type="checkbox" disabled={busy} checked={v.on} onChange={(e) => act("/api/v1/settings/mcp", "PUT", { on: e.target.checked })} /> {t("mcp.on")}</label>
      {(v.on || v.tokens.length > 0 || form || made) && <>
        {!v.on && v.tokens.length > 0 && <p className="set-hint warn">{t("mcp.offHasTokens")}</p>}
        <dl className="mgr-kv mcp-url"><dt>{t("mcp.url")}</dt><dd><span className="mono" id="mcp-url">{url}</span></dd></dl>
        {cert.name && <p className="set-hint warn" id="mcp-cert-name">{fill("mcp.name", { names: v.certificate.names.join("、") || "–", host: window.location.hostname })}</p>}
        {cert.renew && <div className="mgr-buttons left"><button id="mcp-renew" type="button" className="copy-btn" disabled={busy} onClick={renew}>{t("mcp.renew")}</button></div>}
        {v.certificate?.error && <p className="set-hint err">{t("mcp.renewFailed").replace("{x}", v.certificate.error)}</p>}
        {msg && <p className="set-hint"><span className="mgr-ok">{msg}</span></p>}
        {cert.trust && <p className="set-hint dim">{t("mcp.trust")}</p>}
        {cert.trust && <div className="mgr-buttons left"><a id="mcp-pem" className="copy-btn" href="/api/v1/settings/mcp/certificate" download="grism-manager.pem">{t("mcp.pem")}</a></div>}
        <h4 className="mcp-h">{t("mcp.tokens")}</h4>
        <p className="set-hint dim">{t("mcp.tokenNote")}</p>
        {v.tokens.length > 0 && <ul className="vmp-list" id="mcp-tokens">{v.tokens.map((k) => <li key={k.id}>
          <div><b>{k.name}</b>{k.propose && <span className="mgr-badge mcp-may">{t("mcp.may")}</span>}<button className="del" disabled={busy} onClick={() => { if (window.confirm(t("mcp.dropAsk").replace("{x}", k.name))) { act(`/api/v1/settings/mcp/tokens/${k.id}`, "DELETE"); setMade(null); } }}>{t("mcp.drop")}</button></div>
          <div className="mgr-dim"><span className="mono">…{k.hint}</span> · <span className={k.expired ? "mcp-over" : undefined}>{k.expires ? fill(k.expired ? "mcp.over" : "mcp.until", { d: M.fmtTime(k.expires).slice(0, 10) }) : t("mcp.noEnd")}</span>{k.tz && <> · {t("mcp.tz").replace("{x}", k.tz)}</>}{k.hosts.length > 0 && <> · {t("mcp.from").replace("{x}", k.hosts.join("、"))}</>}</div>
          <div className="mgr-dim">{k.last_used ? fill("mcp.used", { n: Number(k.calls || 0).toLocaleString(), at: M.fmtTime(k.last_used), ip: k.last_ip }) : t("mcp.unused")}{k.client && <> · {k.client}</>}</div></li>)}</ul>}
        {made && <div className="mcp-made" id="mcp-made" role="status">
          <p className="set-hint"><b>{t("mcp.made").replace("{name}", made.name)}</b></p>
          {block("token", t("mcp.tokens"), made.token)}
          {block("claude", t("mcp.claude"), setup.claude)}
          {block("json", t("mcp.json"), setup.json)}
          <div className="mgr-buttons left"><button type="button" className="copy-btn" onClick={() => setMade(null)}>{t("mcp.done")}</button></div>
        </div>}
        {!form && !made && <div className="mgr-buttons left"><button id="mcp-new" className="copy-btn" disabled={busy || v.tokens.length >= v.max_tokens} onClick={() => { setForm({ name: "", days: "90", hosts: "", propose: false }); setErr(""); }}>{t("mcp.new")}</button></div>}
        {form && <form className="mgr-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (form.name.trim() && !busy) make(); }}>
          <div className="mgr-row2">
            <label className="ml"><span>{t("mcp.tokenName")}</span><input id="mcp-name" type="text" maxLength={40} value={form.name} disabled={busy} placeholder="Claude Code" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="ml"><span>{t("mcp.days")}</span><select id="mcp-days" value={form.days} disabled={busy} onChange={(e) => setForm({ ...form, days: e.target.value })}>
              {M.MCP_DAYS.map((d) => <option key={d} value={d}>{t("mcp.d" + d)}</option>)}</select></label>
          </div>
          <label className="ml"><span>{t("mcp.hosts")}</span><input id="mcp-hosts" type="text" value={form.hosts} disabled={busy} spellCheck="false" placeholder="192.168.1.50" onChange={(e) => setForm({ ...form, hosts: e.target.value })} /></label>
          <p className="set-hint dim">{t("mcp.hostsHint")}</p>
          <label className="mgr-check"><input id="mcp-propose" type="checkbox" checked={form.propose} disabled={busy} onChange={(e) => setForm({ ...form, propose: e.target.checked })} /> {t("mcp.propose")}</label>
          <p className="set-hint dim">{t("mcp.proposeHint")}</p>
          <div className="mgr-buttons left">
            <button id="mcp-make" type="submit" className="sys-refresh" disabled={busy || !form.name.trim()}>{t("mcp.make")}</button>
            <button type="button" className="copy-btn" disabled={busy} onClick={() => { setForm(null); setErr(""); }}>{t("common.cancel")}</button>
          </div>
        </form>}
        <details className="mcp-tools"><summary>{t("mcp.tools").replace("{n}", v.tools.filter((x) => !x.proposes).length)}</summary>
          <p>{v.tools.filter((x) => !x.proposes).map(toolName).join("、")}</p>
          <p>{t("mcp.proposeOnly")}{v.tools.filter((x) => x.proposes).map(toolName).join("、")}</p>
          {!v.tools.some((x) => x.needs === "netflow") && <p className="set-hint dim">{t("mcp.morePlugins")}</p>}</details>
      </>}
      {err && <p className="set-hint err" title={err}>{say(err)}</p>}
    </div>
  );
}

/* The host's own settings, one card each: network (management interfaces and the
   cards' NAT), time, syslog, management access. The manager writes them, root
   applies them (grism-host-apply). Each card saves its own part, and a save
   leaves what another card is still editing alone. */
function HostSettingsCards({ t, call }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [mg, setMg] = useState([]);
  const [cards, setCards] = useState([]);         // the cards' PCIe links: listed read-only, the cards depend on them
  const [nat, setNat] = useState(null);
  const [hostIfs, setHostIfs] = useState([]);    // every interface of the host, for the inside-interface choice
  const [natIfs, setNatIfs] = useState(null);    // the inside interfaces being chosen (null: as saved)
  const [bmc, setBmc] = useState(null);           // {lan: what it is now, mode, address, gateway}
  const [now, setNow] = useState(Date.now() / 1000);
  const [status, setStatus] = useState(null);
  const [you, setYou] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState({});
  const fetchHost = useCallback(() => call("/api/v1/settings/host"), [call]);
  useEffect(() => {
    fetchHost().then((r) => {
      setForm(M.hostSettingsToForm(r.settings)); setSaved(r.settings); setStatus(r.status); setYou(r.you || "");
      setMg(M.mgmtToForm(r.interfaces || [], r.settings.mgmt || {})); setCards((r.interfaces || []).filter((x) => x.card)); setNat(r.card_nat || null);
      setHostIfs(r.interfaces || []); setNatIfs(null);
      setBmc(M.bmcToForm(r.bmc_lan, r.settings.bmc));
    }).catch((e) => setErr({ load: e.message }));
  }, [fetchHost]);
  const pending = status && status.mgmt_pending;
  useEffect(() => {
    if (!pending) return undefined;
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, [pending]);
  // save one part; afterwards refresh what the server says, and only that part of the forms
  const putHost = async (part, patch, okMsg) => {
    setBusy(part); setErr({ ...err, [part]: "" }); setMsg({ ...msg, [part]: "" });
    try {
      await call("/api/v1/settings/host", { method: "PUT", body: { ...saved, ...patch } });
      await sleep(2500);
      const r = await fetchHost();
      setSaved(r.settings); setStatus(r.status); setNat(r.card_nat || null); setHostIfs(r.interfaces || []);
      if (part === "card_nat") setNatIfs(null);
      const fresh = M.hostSettingsToForm(r.settings);
      if (part in fresh) setForm((f) => ({ ...f, [part]: fresh[part] }));
      if (part === "mgmt") { setMg(M.mgmtToForm(r.interfaces || [], r.settings.mgmt || {})); setCards((r.interfaces || []).filter((x) => x.card)); }
      if (part === "bmc") setBmc((b) => ({ ...(M.bmcToForm(r.bmc_lan || b?.lan, r.settings.bmc) || {}), lan: r.bmc_lan || b?.lan }));
      const failed = r.status && r.status.applied > Date.now() / 1000 - 30 && !r.status.ok;
      if (failed) setErr((e) => ({ ...e, [part]: (r.status.errors || []).join("; ") }));
      else setMsg((m) => ({ ...m, [part]: okMsg }));
    } catch (e) { setErr((x) => ({ ...x, [part]: e.message })); } finally { setBusy(""); }
  };
  const confirmMgmt = async () => {
    setBusy("mgmt");
    try {
      await call("/api/v1/settings/host/confirm-mgmt", { method: "POST" });
      await sleep(1500);
      const r = await fetchHost();
      setStatus(r.status); setSaved(r.settings);
      setMsg((m) => ({ ...m, mgmt: t("host.mgmtConfirmed") }));
    } catch (e) { setErr((x) => ({ ...x, mgmt: e.message })); } finally { setBusy(""); }
  };
  if (!form) return <div className="sys-card mgr-wide-card"><p className="mgr-dim">{err.load || t("app.loading")}</p></div>;
  const row = (key, i, patch) => setForm({ ...form, [key]: form[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const mrow = (i, patch) => setMg(mg.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const foot = (part, button) => (
    <>
      <div className="mgr-buttons left">
        {button}
        {msg[part] && <span className="mgr-ok">{msg[part]}</span>}
      </div>
      {err[part] && <p className="set-hint err">{err[part]}</p>}
    </>
  );
  const saveBtn = (part, onClick, disabled) => (
    <button className="sys-refresh" disabled={!!busy || disabled} onClick={onClick}>{busy === part ? t("common.saving") : t("common.save")}</button>
  );
  const asSettings = () => M.hostFormToSettings(form);
  return (
    <>
      <div className="sys-card mgr-wide-card">
        <h3 className="sys-card-title">{t("set.network")}</h3>
        <p className="set-hint">{t("set.networkLead")}</p>
        <h4 className="mgr-h4">{t("host.mgmt")}</h4>
        {pending && (
          <div className="mgr-pending">
            <span>{t("host.mgmtPending").replace("{s}", Math.max(0, Math.round(pending.deadline - now)))}</span>
            <button className="sys-refresh" disabled={!!busy || pending.deadline < now} onClick={confirmMgmt}>{t("host.mgmtConfirm")}</button>
          </div>
        )}
        <table className="acct-table mgr-table">
          <thead><tr><th>{t("host.iface")}</th><th>{t("host.now")}</th><th>{t("host.mode")}</th><th>{t("host.addr")}</th><th>{t("host.gw")}</th><th>{t("host.dns")}</th></tr></thead>
          <tbody>
            {mg.map((x, i) => (
              <tr key={x.iface}>
                <td className="mono"><b>{x.iface}</b> <span className={"mgr-badge" + (x.state === "UP" ? "" : " warn")}>{x.state || "?"}</span></td>
                <td className="mono mgr-dim">{(x.addresses || []).join(", ") || "-"}{x.gateway_now ? ` via ${x.gateway_now}` : ""}</td>
                <td><select value={x.mode} onChange={(e) => mrow(i, { mode: e.target.value })}>
                  <option value="system">{t("host.modeSystem")}</option><option value="static">{t("host.modeStatic")}</option><option value="dhcp">DHCP</option>
                </select></td>
                <td><input className="mono" disabled={x.mode !== "static"} value={x.address} placeholder="a.b.c.d/nn" onChange={(e) => mrow(i, { address: e.target.value })} /></td>
                <td><input className="mono" disabled={x.mode !== "static"} value={x.gateway} onChange={(e) => mrow(i, { gateway: e.target.value })} /></td>
                <td><input className="mono" disabled={x.mode !== "static"} value={x.dns} onChange={(e) => mrow(i, { dns: e.target.value })} /></td>
              </tr>
            ))}
            {cards.map((x) => (
              <tr key={x.iface} className="mgr-dim mgr-cardlink">
                <td className="mono"><b>{x.iface}</b> <span className={"mgr-badge" + (x.state === "UP" ? "" : " warn")}>{x.state || "?"}</span> <span className="mgr-badge">{t("host.cardLink")}</span></td>
                <td className="mono">{(x.addresses || []).join(", ") || "-"}{x.gateway ? ` via ${x.gateway}` : ""}</td>
                <td colSpan={3}>{t("host.modeCard")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="set-hint dim">{t("host.mgmtHint")}</p>
        {foot("mgmt", <button className="sys-refresh" disabled={!!busy || !!pending || !M.mgmtChanged(mg, saved?.mgmt || {})}
          onClick={() => putHost("mgmt", { mgmt: M.formToMgmt(mg), confirm: 120 }, t("host.mgmtApplied"))}>
          {busy === "mgmt" ? t("common.saving") : t("host.mgmtApply")}</button>)}

        {/* the inside interfaces and their NAT (0.16.0; the user: NAT可以針對內部某個介面 因為卡片可能接再vm外層
            的主機在經由bridge進來 例如本機.56的ens22介面): shown on every host, not only one with a card in it;
            none ticked = the interfaces bound to octeon_ep, found at each apply */}
        {nat && (() => {
          const savedIfs = (saved && saved.card_nat && saved.card_nat.ifaces) || [];
          const chosen = natIfs ?? savedIfs;
          const enabled = saved && saved.card_nat ? saved.card_nat.enabled : nat.enabled;
          const changed = JSON.stringify([...chosen].sort()) !== JSON.stringify([...savedIfs].sort());
          const toggle = (name) => setNatIfs(chosen.includes(name) ? chosen.filter((x) => x !== name) : [...chosen, name]);
          const nowIfs = (nat.ifaces || []).join(", ");
          return (
          <>
            <h4 className="mgr-h4">{t("host.nat")}</h4>
            <p className="set-hint">{t("host.natLead2")}</p>
            <div className="mgr-natifs">
              {hostIfs.map((x) => {
                const out = !!x.gateway;
                return (
                  <label key={x.iface} className={"mgr-check" + (out ? " mgr-dim" : "")} title={out ? t("host.natUplink") : undefined}>
                    <input type="checkbox" disabled={out || !!busy} checked={chosen.includes(x.iface)} onChange={() => toggle(x.iface)} />
                    <span className="mono">{x.iface}</span>
                    <span className="mgr-dim mono">{(x.addresses || []).join(", ") || "-"}</span>
                    {x.card && <span className="mgr-badge">{t("host.cardLink")}</span>}
                    {out && <span className="mgr-badge warn">{t("host.natUplinkTag")}</span>}
                  </label>);
              })}
            </div>
            {!chosen.length && <p className="set-hint dim">{nat.cards && nat.cards.length ? t("host.natAuto").replace("{cards}", nat.cards.join(", ")) : t("host.natAutoNone")}</p>}
            <p className="set-hint">{t(nat.enabled ? "host.natOn" : "host.natOff")}{nat.enabled && !nat.forwarding ? " " + t("host.natNoFwd") : ""}
              {nat.enabled && nowIfs ? " " + t(nat.auto ? "host.natNowAuto" : "host.natNow").replace("{ifs}", nowIfs) : ""}</p>
            {foot("card_nat", <>
              {changed && <button className="sys-refresh" disabled={!!busy || (!chosen.length && !(nat.cards || []).length && enabled)}
                onClick={() => putHost("card_nat", { card_nat: { enabled, ifaces: chosen } }, t("host.saved"))}>{t("host.natApply")}</button>}
              <button className={enabled ? "del" : "sys-refresh"} disabled={!!busy || (!enabled && !chosen.length && !(nat.cards || []).length)}
                onClick={() => putHost("card_nat", { card_nat: { enabled: !enabled, ifaces: chosen } }, t("host.saved"))}>
                {t(enabled ? "host.natTurnOff" : "host.natTurnOn")}</button>
            </>)}
            <p className="set-hint dim">{t("host.natHint")}</p>
          </>);
        })()}
        {bmc && bmc.lan && (
          <>
            <h4 className="mgr-h4">{t("host.bmc")}</h4>
            <p className="set-hint">{t("host.bmcLead")}</p>
            <p className="set-hint mono">{t("host.now")}: {bmc.lan.source === "dhcp" ? "DHCP" : t("host.modeStatic")} · {bmc.lan.ip}/{bmc.lan.mask}
              {bmc.lan.gateway && bmc.lan.gateway !== "0.0.0.0" ? ` via ${bmc.lan.gateway}` : ""} · MAC {bmc.lan.mac}</p>
            <div className="mgr-row2">
              <label className="ml mgr-port"><span>{t("host.mode")}</span>
                <select value={bmc.mode} onChange={(e) => setBmc({ ...bmc, mode: e.target.value })}>
                  <option value="static">{t("host.modeStatic")}</option><option value="dhcp">DHCP</option>
                </select></label>
              <label className="ml"><span>{t("host.addr")}</span><input className="mono" disabled={bmc.mode !== "static"} value={bmc.address}
                placeholder="a.b.c.d/nn" onChange={(e) => setBmc({ ...bmc, address: e.target.value })} /></label>
              <label className="ml"><span>{t("host.gw")}</span><input className="mono" disabled={bmc.mode !== "static"} value={bmc.gateway}
                onChange={(e) => setBmc({ ...bmc, gateway: e.target.value })} /></label>
            </div>
            <p className="set-hint dim">{t("host.bmcHint")}</p>
            {foot("bmc", saveBtn("bmc", () => putHost("bmc", { bmc: M.bmcFromForm(bmc) }, t("host.bmcSaved")),
              (bmc.mode === "static" && !bmc.address.includes("/")) || !M.bmcChanged(bmc, saved?.bmc)))}
          </>
        )}
        {status && (
          <p className={"set-hint dim" + (status.ok ? "" : " err")}>
            {t("host.applied").replace("{t}", M.fmtTime(status.applied))}{status.ok ? "" : " — " + (status.errors || []).join("; ")}
          </p>
        )}
      </div>

      <div className="sys-card">
        <h3 className="sys-card-title">{t("host.ntp")}</h3>
        <label className="ml"><span>{t("host.ntpServers")}</span>
          <input value={form.ntp} onChange={(e) => setForm({ ...form, ntp: e.target.value })} placeholder="time.google.com, 216.239.35.0" /></label>
        <p className="set-hint dim">{t("host.ntpHint")}</p>
        {foot("ntp", saveBtn("ntp", () => putHost("ntp", { ntp: asSettings().ntp }, t("host.saved"))))}
      </div>

      <div className="sys-card">
        <h3 className="sys-card-title">{t("host.syslog")}</h3>
        {form.syslog.map((x, i) => (
          <div className="mgr-row2" key={i}>
            <label className="ml"><span>{t("host.server")}</span><input value={x.host} onChange={(e) => row("syslog", i, { host: e.target.value })} /></label>
            <label className="ml mgr-port"><span>{t("host.port")}</span><input value={x.port} onChange={(e) => row("syslog", i, { port: e.target.value })} /></label>
            <label className="ml mgr-port"><span>{t("host.proto")}</span>
              <select value={x.proto} onChange={(e) => row("syslog", i, { proto: e.target.value })}><option value="udp">UDP</option><option value="tcp">TCP</option></select></label>
            <button className="del mgr-rowdel" onClick={() => setForm({ ...form, syslog: form.syslog.filter((_, j) => j !== i) })}>{t("common.delete")}</button>
          </div>
        ))}
        <button className="copy-btn" disabled={form.syslog.length >= 4} onClick={() => setForm({ ...form, syslog: [...form.syslog, { host: "", port: "514", proto: "udp" }] })}>{t("host.addSyslog")}</button>
        <p className="set-hint dim">{t("host.syslogHint")}</p>
        {foot("syslog", saveBtn("syslog", () => putHost("syslog", { syslog: asSettings().syslog }, t("host.saved"))))}
      </div>

      <div className="sys-card">
        <h3 className="sys-card-title">{t("host.access")}</h3>
        {form.access.map((x, i) => (
          <div className="mgr-row2" key={i}>
            <label className="ml"><span>{t("host.src")}</span><input value={x.src} onChange={(e) => row("access", i, { src: e.target.value })} placeholder="192.168.1.0/24" /></label>
            <label className="ml mgr-port"><span>{t("host.sport")}</span><input value={x.sport} onChange={(e) => row("access", i, { sport: e.target.value })} placeholder={t("host.any")} /></label>
            <label className="ml mgr-port"><span>{t("host.dport")}</span><input value={x.dport} onChange={(e) => row("access", i, { dport: e.target.value })} placeholder="22,443" /></label>
            <button className="del mgr-rowdel" onClick={() => setForm({ ...form, access: form.access.filter((_, j) => j !== i) })}>{t("common.delete")}</button>
          </div>
        ))}
        <button className="copy-btn" disabled={form.access.length >= 64} onClick={() => setForm({ ...form, access: [...form.access, { src: "", sport: "", dport: "" }] })}>{t("host.addAccess")}</button>
        <p className="set-hint dim">{t("host.accessHint").replace("{ip}", you || "?")}</p>
        {form.access.length > 0 && !M.accessAdmits(form.access, you, 443) && <p className="set-hint err">{t("host.lockout").replace("{ip}", you)}</p>}
        {foot("access", saveBtn("access", () => putHost("access", { access: asSettings().access }, t("host.saved"))))}
      </div>
    </>
  );
}

/* Factory settings with this host's management address kept: the manager
   restarts, everyone signs in again with the administrator named here. */
function FactoryResetCard({ t, call, me }) {
  const [f, setF] = useState({ user: me.username, pw: "", pw2: "", cards: false, confirm: "" });
  const [cards, setCards] = useState([]);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  useEffect(() => { call("/api/v1/settings/host").then((r) => setCards((r.card_nat && r.card_nat.cards) || [])).catch(() => {}); }, [call]);
  const ready = f.user.trim() && f.pw && f.pw === f.pw2 && f.confirm.trim() === "RESET";
  const go = async () => {
    setAsk(false); setBusy(true); setErr("");
    try {
      const r = await call("/api/v1/factory-reset", { method: "POST",
        body: { admin_user: f.user.trim(), admin_password: f.pw, cards: f.cards, confirm: f.confirm.trim() } });
      setDone(r);
      await sleep(4000);
      for (let i = 0; i < 60; i++) {
        try { const v = await fetch("/api/v1/version", { cache: "no-store" }); if (v.ok) break; } catch { /* restarting */ }
        await sleep(1000);
      }
      window.location.reload();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="sys-card mgr-wide-card mgr-danger-card">
      <h3 className="sys-card-title">{t("fr.title")}</h3>
      <p className="set-hint">{t("fr.lead")}</p>
      <ul className="set-hint mgr-list">
        <li>{t("fr.reset")}</li>
        <li>{t("fr.kept")}</li>
      </ul>
      {cards.length > 0 && (
        <label className="mgr-check"><input type="checkbox" checked={f.cards} onChange={(e) => setF({ ...f, cards: e.target.checked })} />
          {t("fr.cards").replace("{cards}", cards.join(", "))}</label>
      )}
      <div className="set-grid">
        <label className="ml"><span>{t("fr.admin")}</span><input value={f.user} autoComplete="off" onChange={(e) => setF({ ...f, user: e.target.value })} /></label>
        <label className="ml"><span>{t("fr.pw")}</span><input type="password" autoComplete="new-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} /></label>
        <label className="ml"><span>{t("fr.pw2")}</span><input type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} /></label>
        <label className="ml"><span>{t("fr.typeReset")}</span><input value={f.confirm} placeholder="RESET" autoComplete="off" onChange={(e) => setF({ ...f, confirm: e.target.value })} /></label>
      </div>
      {f.pw && f.pw2 && f.pw !== f.pw2 && <p className="set-hint err">{t("fr.pwDiffer")}</p>}
      <div className="mgr-buttons left">
        <button className="del" disabled={!ready || busy} onClick={() => setAsk(true)}>{busy ? t("fr.going") : t("fr.go")}</button>
      </div>
      {err && <p className="set-hint err">{err}</p>}
      {done && (
        <p className="set-hint">{t("fr.restarting")}
          {(done.cards_reset || []).length > 0 && " " + t("fr.cardsReset").replace("{cards}", done.cards_reset.join(", "))}
          {Object.keys(done.cards_failed || {}).length > 0 && " " + t("fr.cardsFailed").replace("{cards}", Object.keys(done.cards_failed).join(", "))}
        </p>
      )}
      {ask && (
        <Modal title={t("fr.askTitle")} onClose={() => setAsk(false)} warn>
          <p>{t("fr.askBody").replace("{user}", f.user.trim())}</p>
          {f.cards && <p>{t("fr.askCards")}</p>}
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
            <button className="del" onClick={go}>{t("fr.go")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SettingsView({ t, call, me, onAi }) {
  const [p, setP] = useState(null);
  const [ver, setVer] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    call("/api/v1/settings/password-policy").then(setP).catch((e) => setErr(e.message));
    call("/api/v1/version").then((v) => setVer(v.manager)).catch(() => {});
  }, [call]);
  const admin = me.priv >= 15;
  const save = async () => {
    setMsg(""); setErr("");
    try { setP(await call("/api/v1/settings/password-policy", { method: "PUT", body: {
      min_length: Number(p.min_length), min_classes: Number(p.min_classes), max_age_days: Number(p.max_age_days),
      not_username: !!p.not_username } }));
      setMsg(t("common.saved")); }
    catch (e) { setErr(e.message); }
  };
  // basics first (network, time, logging), then who may get in, then accounts' rules, then what this is
  return (
    <section className="mgr-pane mgr-settings mgr-settings3">
      {admin && <HostSettingsCards t={t} call={call} />}
      {admin && <SignInServerCard t={t} call={call} />}
      {admin && <FeedCard t={t} call={call} />}
      {admin && <ProbeCard t={t} call={call} />}
      {admin && <McpCard t={t} call={call} onAi={onAi} />}
      <div className="sys-card mgr-span2">
        <h3 className="sys-card-title">{t("set.policy")}</h3>
        <p className="set-hint">{t("set.policyLead")}</p>
        {p && (
          <div className="set-grid">
            <label className="ml"><span>{t("set.minLength")}</span>
              <input type="number" min={1} max={128} disabled={!admin} value={p.min_length} onChange={(e) => setP({ ...p, min_length: e.target.value })} /></label>
            <label className="ml"><span>{t("set.minClasses")}</span>
              <input type="number" min={0} max={4} disabled={!admin} value={p.min_classes} onChange={(e) => setP({ ...p, min_classes: e.target.value })} /></label>
            <label className="ml"><span>{t("set.maxAge")}</span>
              <input type="number" min={0} max={3650} disabled={!admin} value={p.max_age_days} onChange={(e) => setP({ ...p, max_age_days: e.target.value })} /></label>
          </div>
        )}
        {p && (
          <label className="mgr-check"><input type="checkbox" disabled={!admin} checked={!!p.not_username}
            onChange={(e) => setP({ ...p, not_username: e.target.checked })} />{t("set.notUsername")}</label>
        )}
        <p className="set-hint dim">{t("set.lockoutNote")}</p>
        {admin && <button className="sys-refresh" onClick={save}>{t("common.save")}</button>}
        {msg && <span className="mgr-ok"> {msg}</span>}
        {err && <p className="set-hint err">{err}</p>}
      </div>
      <div className="sys-card">
        <h3 className="sys-card-title">{t("set.about")}</h3>
        <dl className="mgr-kv">
          <dt>GRISM Manager</dt><dd className="mono">{ver}</dd>
          <dt>GRISM Studio</dt><dd className="mono">{STUDIO_VERSION}</dd>
        </dl>
        <p className="set-hint">{t("set.aboutBody")}</p>
      </div>
      {admin && <FactoryResetCard t={t} call={call} me={me} />}
    </section>
  );
}

/* ---- the features with a tab of their own: NetFlow, Syslog, the filter lists (built in since 0.41.0) ---- */
function PluginFrame({ name, lang, theme, go, place }) {
  return <iframe className="mgr-plugin-frame" title={name} src={M.pluginSrc(name, lang, theme, go, place)} />;
}

/* The paid plugins' licences (manager 0.40.0; the user, 2026-12-28): this host's code, what is entered, and where one is entered */
const fillX = (s, x) => Object.entries(x || {}).reduce((a, [k, v]) => a.replace(`{${k}}`, v), s);
function LicenseCard({ t, call, onChange }) {
  const [v, setV] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const fileRef = useRef(null);
  const load = useCallback(() => call("/api/v1/license", { background: true }).then(setV).catch((e) => setErr(e.message)), [call]);
  useEffect(() => { load(); }, [load]);
  if (!v) return <div className="sys-card" id="sec-license"><h3 className="sys-card-title">{t("lic.title")}</h3><p className="mgr-dim">{err || t("app.loading")}</p></div>;
  const act = async (path, opts, done) => {
    setBusy(true); setErr(""); setMsg("");
    try { const r = await call(path, opts); setV(r); done?.(r); onChange(); }
    catch (e) { const m = M.licenseError(e.message); setErr(m ? fillX(t(m.key), m.x) : e.message); }
    finally { setBusy(false); }
  };
  const add = (s) => act("/api/v1/license", { method: "POST", body: { text: s.slice(0, 20000) } }, (r) => { setText(""); setMsg(t("lic.added").replace("{x}", r.added)); });
  const pick = async (f) => { if (fileRef.current) fileRef.current.value = ""; add(await f.slice(0, 20000).text() || " "); };
  const copy = async () => { try { await navigator.clipboard.writeText(v.host); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* it can be selected */ } };
  return (
    <div className="sys-card" id="sec-license">
      <h3 className="sys-card-title">{t("lic.title")}</h3>
      <p className="set-hint">{fillX(t("lic.lead"), { trial: v.trial_days, grace: v.grace_days })}</p>
      <dl className="mgr-kv lic-kv">
        {Object.entries(v.plugins).map(([n, st]) => { const s = M.licenseState(st); return s && <Fragment key={n}><dt>{M.PAID_NAMES[n] || n}</dt><dd className={"lic-state " + s.tone} data-plugin={n}>{fillX(t(s.key), s.x)}</dd></Fragment>; })}
        <dt>{t("lic.host")}</dt><dd><span className="mono" id="lic-host">{v.host}</span> <button type="button" className="copy-btn" onClick={copy}>{t(copied ? "mcp.copied" : "mcp.copy")}</button></dd>
      </dl>
      <p className="set-hint dim">{t("lic.hostNote")}</p>
      <h4 className="mcp-h">{t("lic.have")}</h4>
      {v.licenses.length === 0 ? <p className="mgr-dim">{t("lic.none")}</p> : (
        <ul className="vmp-list" id="lic-list">{v.licenses.map((l) => <li key={l.id}>
          <div><b>{l.customer}</b><button className="del" disabled={busy} onClick={() => { if (window.confirm(t("lic.dropAsk").replace("{x}", l.id))) act(`/api/v1/license/${encodeURIComponent(l.id)}`, { method: "DELETE" }); }}>{t("lic.drop")}</button></div>
          <div className="mgr-dim"><span className="mono">{l.id}</span> · {l.plugins.map((p) => M.PAID_NAMES[p] || p).join("、")} · <span className={l.ended ? "mcp-over" : undefined}>{l.until ? t(l.ended ? "lic.ended" : "lic.till").replace("{d}", l.until) : t("lic.good")}</span>{!l.here && <> · <span className="mcp-over">{t("lic.elsewhere")}</span></>}</div></li>)}</ul>)}
      <form className="mgr-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) add(text); }}>
        <label className="ml"><span>{t("lic.paste")}</span><textarea id="lic-text" className="mono" rows={4} spellCheck="false" value={text} disabled={busy} placeholder="GML1.…" onChange={(e) => setText(e.target.value)} /></label>
        <div className="mgr-buttons left">
          <button id="lic-add" type="submit" className="sys-refresh" disabled={busy || !text.trim()}>{t("lic.add")}</button>
          <button type="button" className="copy-btn" disabled={busy} onClick={() => fileRef.current?.click()}>{t("lic.file")}</button>
          <input id="lic-file" ref={fileRef} type="file" accept=".lic,.txt,text/plain" hidden onChange={(e) => { const f = e.target.files[0]; if (f) pick(f); }} />
        </div>
      </form>
      {msg && <p className="set-hint"><span className="mgr-ok" id="lic-msg">{msg}</span></p>}
      {err && <p className="set-hint err" id="lic-err">{err}</p>}
    </div>
  );
}
function LicenseTag({ t, st }) {
  const s = M.licenseState(st);
  return s && <div className={"mgr-plugin-err lic-state " + s.tone}>{fillX(t(s.key), s.x)}</div>;
}
/* over a paid plugin's own page, when its licence is about to end or has */
function LicenseStrip({ t, L, plugin, admin, onGo }) {
  const s = M.licenseStrip(plugin?.license);
  if (!s) return null;
  return <div className={"lic-strip " + s.tone} role="status"><span>{fillX(t(s.key), { ...s.x, p: M.PAID_NAMES[plugin.name] || plugin.title?.[L] || plugin.name })}</span>
    {admin ? <button type="button" className="copy-btn" onClick={onGo}>{t("lic.strip.go")}</button> : <span className="mgr-dim">{t("lic.strip.ask")}</span>}</div>;
}

/* Every feature of this release, on or off (0.41.0; the user, 2026-12-29: 可安裝的套件拿掉 改成內建). Nothing is uploaded or updated here:
   switching one on is all there is, and an updated manager brings them along. */
function PluginsView({ t, call, lang, onChange, onGo }) {
  const L = lang === "zh-TW" ? "zh" : "en";
  const lbl = (o) => (o && (o[L] || o.en)) || "";
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");             // the feature being switched
  const [log, setLog] = useState(null);             // {name, text}
  const [dropping, setDropping] = useState(null);   // the feature whose data is about to be deleted
  const [force, setForce] = useState(false);
  const load = useCallback(async () => {
    try { setData(await call("/api/v1/plugins", { background: true })); } catch (e) { setErr(e.message); }
  }, [call]);
  useEffect(() => { load(); const id = setInterval(load, 3000); return () => clearInterval(id); }, [load]);
  const act = async (name, fn) => {
    setBusy(name); setErr("");
    try { await fn(); } catch (e) { setErr(e.message); }
    finally { setBusy(""); await load(); onChange(); }
  };
  const turn = (p, on) => (on || !p.active || window.confirm(t("pl.off." + p.name))) && act(p.name, () => call(`/api/v1/plugins/${encodeURIComponent(p.name)}/${on ? "enable" : "disable"}`, { method: "POST" }));
  const showLog = async (p) => {
    try {
      const r = await fetch(`/api/v1/plugins/${encodeURIComponent(p.name)}/host-log`, { credentials: "same-origin" });
      setLog({ title: lbl(p.title), text: await r.text() });
    } catch (e) { setErr(e.message); }
  };
  return (
    <section className="mgr-pane mgr-plugins-pane">
      <div className="sys-card" id="sec-features">
        <h3 className="sys-card-title">{t("pl.title")}</h3>
        <p className="set-hint">{t("pl.lead")}</p>
        {data && data.unsigned_allowed && <p className="set-hint mgr-bad">{t("pl.unsignedOk")}</p>}
        {err && <p className="mgr-bad" id="pl-err">{err}</p>}
        {!data && !err && <p className="mgr-dim">{t("app.loading")}</p>}
        {((data && data.features) || []).map((p) => {
          const st = M.featureState(p, busy), bad = M.pluginError(p.error), inSet = p.running && p.tab?.in === "settings";
          return (
            <div key={p.name} className="mgr-feature" data-feature={p.name} data-state={st}>
              <div className="mgr-feature-h">
                <b>{lbl(p.title)}</b><span className={"mgr-badge" + ({ failed: " bad", on: "", off: "", never: "" }[st] ?? " warn")}>{t("pl.s." + st)}</span>
                <span className="mgr-dim mono">{p.version}</span>
                {p.fix && <span className="mgr-tag" title={t("pl.fixHint")}>{t("pl.fix")}</span>}
                <span className="mgr-plugin-actions">
                  {p.enabled && p.host && p.host.action === "install" && p.host.state === "failed" && <button className="ws-btn" disabled={!!busy} onClick={() => turn(p, true)}>{t("pl.again")}</button>}
                  {p.enabled ? <button className="ws-btn" disabled={!!busy} onClick={() => turn(p, false)}>{t("pl.disable")}</button>
                    : <button className="ws-btn primary" disabled={!!busy || p.removing} onClick={() => turn(p, true)}>{t("pl.enable")}</button>}
                </span>
              </div>
              <p className="mgr-dim mgr-plugin-desc">{lbl(p.description)}</p>
              <LicenseTag t={t} st={p.license} />
              {p.enabled && p.page && <p className={"mgr-plugin-desc set-hint" + (p.active ? " dim" : " warn")}>{t(`pl.${p.active ? "runs" : "idle"}.${p.name}`)} <button type="button" className="link-btn" onClick={() => onGo(p.page)}>{t("pl.open")}</button></p>}
              {inSet && <p className="mgr-plugin-desc set-hint dim">{t("pl.inSet").replace("{x}", lbl(p.tab.label))} <button type="button" className="link-btn" onClick={() => onGo("px:" + p.name)}>{t("pl.open")}</button></p>}
              {!p.installed && p.host_note && <p className="mgr-dim mgr-plugin-desc">{t("pl.first")}{lbl(p.host_note)}</p>}
              {p.error && <div className="mgr-bad mgr-plugin-err">{bad ? t(bad.key) : p.error}</div>}
              {p.installed && !p.removing && <div className="mgr-feature-more">
                {p.host_steps.length > 0 && <button type="button" className="link-btn" onClick={() => showLog(p)}>{t("pl.hostLog")}</button>}
                <button type="button" className="link-btn" disabled={!!busy} onClick={() => { setDropping(p); setForce(false); }}>{t("pl.drop")}</button>
              </div>}
            </div>);
        })}
      </div>
      <LicenseCard t={t} call={call} onChange={() => { load(); onChange(); }} />
      {dropping && (
        <Modal title={t("pl.drop") + ": " + lbl(dropping.title)} onClose={() => setDropping(null)} warn>
          <p>{t("pl.dropAsk")}</p>
          {dropping.host && dropping.host.action === "remove" && dropping.host.state === "failed" && (
            <label className="mgr-check"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />{t("pl.force")}</label>)}
          <div className="mgr-plugin-actions mgr-plugin-confirm">
            <button className="ws-btn" onClick={() => setDropping(null)}>{t("common.cancel")}</button>
            <button className="ws-btn mgr-danger" onClick={() => {
              const p = dropping; setDropping(null);
              act(p.name, () => call(`/api/v1/plugins/${encodeURIComponent(p.name)}?purge=1&force=${force ? 1 : 0}`, { method: "DELETE" }));
            }}>{t("pl.drop")}</button>
          </div>
        </Modal>)}
      {log && (
        <Modal title={t("pl.hostLog") + ": " + log.title} onClose={() => setLog(null)}>
          <pre className="mgr-plugin-log">{log.text || t("pl.noLog")}</pre>
        </Modal>)}
    </section>
  );
}
