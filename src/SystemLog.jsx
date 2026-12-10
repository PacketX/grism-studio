/* The system log page: 事件 (events), 稽核 (audit) and 原始紀錄 (the raw log).

   log.txt is every program of the box writing one file of plain lines, so the
   page used to be a scroll of text. 事件 reads the same file as rows -- level,
   a source worked out from the text, lines in a row that say the same thing as
   one event with a count -- with the manager's event page's filters. 稽核 is
   who did what: pywww >= 1.50.53 / 1.48.60 keeps it on the box's own disk
   (get_audit, audit.py), where log.txt is on a tmpfs a reboot empties; for an
   older pywww the page reads the request lines out of log.txt and says so.
   原始紀錄 is the page as it was: the text, the rotated files, the zip, clear. */
import React from "react";
import { apiUrl } from "./api-base.js";
import {
  PRIV, privAtLeast, formatFileSize, LOG_SOURCES, parseLogText, groupLogRows, filterLogGroups,
  AUDIT_ACTION_KEYS, auditFromLog, filterAudit, auditQuery,
} from "./grism-core.js";

const LOG_CURRENT = "log.txt";
const RANGES = [["", 0], ["1h", 3600], ["24h", 86400], ["7d", 7 * 86400], ["30d", 30 * 86400]];
const PAGE = 300;
const PREFS_KEY = "grism-studio-prefs";
const readView = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}").logView || "events"; } catch { return "events"; } };
const writeView = (v) => { try { const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"); p.logView = v; localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ } };

const pad = (n) => String(n).padStart(2, "0");
function fmtTime(ms, now = new Date()) {
  const d = new Date(ms);
  const hms = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  if (d.toDateString() === now.toDateString()) return hms;
  const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hms}`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}-${md}`;
}
const sinceOf = (range) => { const s = RANGES.find(([k]) => k === range)?.[1]; return s ? Date.now() - s * 1000 : 0; };

async function fetchLogText(name) {
  const res = await fetch(name === LOG_CURRENT ? "/grism/get_log" : "/grism/task/get_log_file?name=" + encodeURIComponent(name),
    { credentials: "include" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.text();
}
async function fetchLogFiles() {
  try {
    const res = await fetch("/grism/task/get_log_files", { credentials: "include" });
    return res.ok ? ((await res.json()).files ?? []) : [];
  } catch { return []; }
}

export default function SystemLogTab({ loggedIn, t, priv }) {
  const tr = t || ((k) => k);
  const canAudit = privAtLeast(priv, PRIV.CONFIG);
  const [view, setViewState] = React.useState(readView);
  const setView = (v) => { setViewState(v); writeView(v); };
  const shown = view === "audit" && !canAudit ? "events" : view;
  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;
  const views = ["events", ...(canAudit ? ["audit"] : []), "raw"];
  return (
    <div className="sys-wrap">
      <div className="sys-head log-head">
        <h2 className="sys-title">{tr("log.title")}</h2>
        <span className="acct-seg log-views" role="tablist">
          {views.map((v) => (
            <button key={v} role="tab" aria-selected={shown === v} className={shown === v ? "on" : ""}
              data-view={v} onClick={() => setView(v)}>{tr("log.view." + v)}</button>
          ))}
        </span>
      </div>
      {shown === "events" && <LogEvents tr={tr} />}
      {shown === "audit" && <LogAudit tr={tr} />}
      {shown === "raw" && <RawLog tr={tr} />}
    </div>
  );
}

/* ------------------------------------------------------------------ 事件 */
function LogEvents({ tr }) {
  const [files, setFiles] = React.useState([]);
  const [file, setFile] = React.useState(LOG_CURRENT);
  const [rows, setRows] = React.useState(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [live, setLive] = React.useState(true);
  const [sev, setSev] = React.useState("");
  const [src, setSrc] = React.useState("");
  const [q, setQ] = React.useState("");
  const [range, setRange] = React.useState("");
  const [limit, setLimit] = React.useState(PAGE);
  const [updatedAt, setUpdatedAt] = React.useState(null);

  const load = React.useCallback(async (name) => {
    setBusy(true);
    try {
      setRows(parseLogText(await fetchLogText(name)));
      setErr(""); setUpdatedAt(new Date());
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
    setFiles(await fetchLogFiles());
  }, []);
  React.useEffect(() => { load(file); }, [file, load]);
  // only log.txt grows; a rotated file is read once
  React.useEffect(() => {
    if (!live || file !== LOG_CURRENT) return undefined;
    const id = setInterval(() => load(LOG_CURRENT), 10000);
    return () => clearInterval(id);
  }, [live, file, load]);
  React.useEffect(() => { setLimit(PAGE); }, [sev, src, q, range, file]);

  const groups = React.useMemo(() => groupLogRows(rows ?? []), [rows]);
  const matched = React.useMemo(() => filterLogGroups(groups, { sev, src, q, since: sinceOf(range) }), [groups, sev, src, q, range]);
  const counts = React.useMemo(() => ({
    warn: groups.filter((g) => g.level === "warn").reduce((n, g) => n + g.count, 0),
    error: groups.filter((g) => g.level === "error").reduce((n, g) => n + g.count, 0),
  }), [groups]);
  const now = new Date();
  const msg = (g, text) => (g.src === "web" || g.src === "alert") ? text.replace(/^pywww /, "") : text;

  return (
    <section className="log-pane log-events">
      <div className="log-toolbar">
        <input className="log-search" placeholder={tr("log.ev.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="acct-seg">
          <button className={sev === "" ? "on" : ""} onClick={() => setSev("")}>{tr("log.ev.all")}</button>
          <button className={sev === "warn" ? "on" : ""} data-sev="warn" onClick={() => setSev("warn")}>
            {tr("log.ev.warnUp")}{counts.warn + counts.error > 0 && <span className="log-n">{(counts.warn + counts.error).toLocaleString()}</span>}</button>
          <button className={sev === "error" ? "on" : ""} data-sev="error" onClick={() => setSev("error")}>
            {tr("log.ev.error")}{counts.error > 0 && <span className="log-n err">{counts.error.toLocaleString()}</span>}</button>
        </span>
        <select className="log-sel" value={src} onChange={(e) => setSrc(e.target.value)} aria-label={tr("log.ev.src")}>
          <option value="">{tr("log.src.all")}</option>
          {LOG_SOURCES.map((s) => <option key={s} value={s}>{tr("log.src." + s)}</option>)}
        </select>
        <select className="log-sel" value={range} onChange={(e) => setRange(e.target.value)} aria-label={tr("log.range")}>
          {RANGES.map(([k]) => <option key={k} value={k}>{tr("log.range." + (k || "all"))}</option>)}
        </select>
        {files.length > 1 && (
          <select className="log-sel" value={file} onChange={(e) => setFile(e.target.value)} aria-label={tr("log.ev.file")}>
            {files.map((f) => <option key={f.name} value={f.name}>
              {f.name === LOG_CURRENT ? tr("log.ev.fileCurrent") : f.name}{f.kept ? " · " + tr("log.kept") : ""} · {formatFileSize(f.size)}</option>)}
          </select>
        )}
        <span className="log-tools">
          {file === LOG_CURRENT && <label className="tf-interval"><input type="checkbox" checked={live}
            onChange={(e) => setLive(e.target.checked)} /> {tr("log.ev.live")}</label>}
          <button className="sys-refresh" onClick={() => load(file)} disabled={busy}>{busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
        </span>
      </div>
      {err && <div className="sys-err">{tr("tf.loadFailed")}: {err}</div>}
      <div className="log-table-wrap">
        <table className="acct-table log-table">
          <thead><tr><th>{tr("log.ev.time")}</th><th>{tr("log.ev.level")}</th><th>{tr("log.ev.src")}</th><th>{tr("log.ev.text")}</th></tr></thead>
          <tbody>
            {matched.slice(0, limit).map((g) => (
              <tr key={g.id} className={"lv-" + g.level}>
                <td className="mono log-nowrap" title={g.count > 1 ? `${fmtTime(g.ts, now)} – ${fmtTime(g.lastTs, now)}` : undefined}>
                  {fmtTime(g.lastTs, now)}</td>
                <td><span className={"log-lv " + g.level}>{tr("log.lv." + g.level)}</span></td>
                <td className="dim log-nowrap" title={tr("log.src.guess")}>{tr("log.src." + g.src)}</td>
                <td className="log-msg">
                  {msg(g, g.count > 1 ? g.lastText : g.text)}
                  {g.count > 1 && <span className="log-rep" title={tr("log.ev.repTip").replace("{n}", () => g.count.toLocaleString()).replace("{first}", () => fmtTime(g.ts, now)).replace("{firstText}", () => msg(g, g.text))}>
                    ×{g.count.toLocaleString()}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows && matched.length === 0 && <p className="dim">{tr(groups.length ? "log.noMatch" : "log.empty")}</p>}
      <div className="log-foot">
        <span className="dim">{tr("log.ev.shown").replace("{n}", Math.min(limit, matched.length).toLocaleString())
          .replace("{all}", matched.length.toLocaleString()).replace("{lines}", (rows?.length ?? 0).toLocaleString())}
          {updatedAt && <> · {tr("tf.updated")} {updatedAt.toLocaleTimeString()}</>}</span>
        {matched.length > limit && <button className="copy-btn" onClick={() => setLimit(limit + PAGE)}>{tr("log.more")}</button>}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ 稽核 */
function LogAudit({ tr }) {
  const [entries, setEntries] = React.useState(null);
  const [info, setInfo] = React.useState(null);
  const [more, setMore] = React.useState(false);
  const [fallback, setFallback] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [live, setLive] = React.useState(true);
  const [action, setAction] = React.useState("");
  const [q, setQ] = React.useState("");
  const [qd, setQd] = React.useState("");
  const [range, setRange] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { const id = setTimeout(() => setQd(q), 300); return () => clearTimeout(id); }, [q]);
  const filters = React.useMemo(() => ({ action, q: qd, since: sinceOf(range), failed }), [action, qd, range, failed]);
  const newest = React.useRef(0);

  const loadFirst = React.useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/grism/task/get_audit?" + auditQuery(filters, { limit: 200 }), { credentials: "include" });
      if (res.status === 404) {
        // a pywww without the trail: the request lines of log.txt, and the page says where they came from
        const all = auditFromLog(parseLogText(await fetchLogText(LOG_CURRENT)));
        setFallback(true); setEntries(filterAudit(all, filters)); setMore(false); setInfo(null);
        newest.current = 0;
      } else {
        if (!res.ok) throw new Error(res.status === 401 ? tr("log.au.denied") : "HTTP " + res.status);
        const d = await res.json();
        setFallback(false); setEntries(d.audit ?? []); setMore(!!d.more); setInfo(d.info ?? null);
        newest.current = Math.max(0, ...(d.audit ?? []).map((e) => e.id));
      }
      setErr("");
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  }, [filters, tr]);
  React.useEffect(() => { loadFirst(); }, [loadFirst]);

  // what came after the newest shown, filtered here the way the box filters (filterAudit)
  const poll = React.useCallback(async () => {
    if (fallback) { loadFirst(); return; }
    try {
      const res = await fetch("/grism/task/get_audit?since=" + newest.current + "&limit=2000", { credentials: "include" });
      if (!res.ok) return;
      const d = await res.json();
      const add = d.audit ?? [];
      if (!add.length) return;
      newest.current = Math.max(newest.current, ...add.map((e) => e.id));
      const keep = filterAudit(add, filters).reverse();
      if (keep.length) setEntries((prev) => [...keep, ...(prev ?? [])]);
      setInfo(d.info ?? null);
    } catch { /* the next tick tries again */ }
  }, [fallback, filters, loadFirst]);
  React.useEffect(() => {
    if (!live) return undefined;
    const id = setInterval(poll, 10000);
    return () => clearInterval(id);
  }, [live, poll]);

  const older = async () => {
    if (!entries?.length) return;
    setBusy(true);
    try {
      const before = Math.min(...entries.map((e) => e.id));
      const res = await fetch("/grism/task/get_audit?" + auditQuery(filters, { limit: 200, before }), { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const d = await res.json();
      setEntries((prev) => [...(prev ?? []), ...(d.audit ?? [])]); setMore(!!d.more);
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };

  const now = new Date();
  const csvHref = apiUrl("/grism/task/get_audit?" + auditQuery(filters, { format: "csv" }));
  return (
    <section className="log-pane log-audit">
      <p className="set-hint dim log-lead">{tr(fallback ? "log.au.fallback" : "log.au.lead")}</p>
      <div className="log-toolbar">
        <input className="log-search" placeholder={tr("log.au.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="log-sel" value={action} onChange={(e) => setAction(e.target.value)} aria-label={tr("log.au.action")}>
          <option value="">{tr("log.au.allActions")}</option>
          {AUDIT_ACTION_KEYS.map((k) => <option key={k} value={k}>{tr("log.act." + k)}</option>)}
        </select>
        <select className="log-sel" value={range} onChange={(e) => setRange(e.target.value)} aria-label={tr("log.range")}>
          {RANGES.map(([k]) => <option key={k} value={k}>{tr("log.range." + (k || "all"))}</option>)}
        </select>
        <label className="tf-interval"><input type="checkbox" checked={failed} onChange={(e) => setFailed(e.target.checked)} /> {tr("log.au.failedOnly")}</label>
        <span className="log-tools">
          <label className="tf-interval"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> {tr("log.ev.live")}</label>
          <button className="sys-refresh" onClick={loadFirst} disabled={busy}>{busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
          {!fallback && <a className="copy-btn" href={csvHref} title={tr("log.au.csvTip")}>{tr("log.au.csv")}</a>}
        </span>
      </div>
      {err && <div className="sys-err">{tr("tf.loadFailed")}: {err}</div>}
      <div className="log-table-wrap">
        <table className="acct-table log-table log-audit-table">
          <thead><tr><th>{tr("log.ev.time")}</th><th>{tr("log.au.who")}</th><th>{tr("log.au.ip")}</th><th>{tr("log.au.action")}</th>
            <th>{tr("log.au.detail")}</th><th>{tr("log.au.result")}</th></tr></thead>
          <tbody>
            {(entries ?? []).map((e) => (
              <tr key={e.id} className={e.ok ? "" : "au-failed"}>
                <td className="mono log-nowrap">{fmtTime(e.ts * 1000, now)}</td>
                <td className="log-nowrap">{e.who || <span className="dim">—</span>}</td>
                <td className="mono dim log-nowrap">{e.ip}</td>
                <td className="log-nowrap"><span className={"log-act " + e.action}>{tr("log.act." + e.action)}</span></td>
                <td className="log-msg">{e.detail}</td>
                <td className="log-nowrap"><span className={"log-lv " + (e.ok ? "ok" : "error")}>{tr(e.ok ? "log.au.ok" : "log.au.failed")}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {entries && entries.length === 0 && <p className="dim">{tr(action || qd || range || failed ? "log.noMatch" : "log.au.none")}</p>}
      <div className="log-foot">
        <span className="dim">{tr("log.au.shown").replace("{n}", (entries?.length ?? 0).toLocaleString())}
          {info && <> · {tr("log.au.kept").replace("{rows}", info.rows.toLocaleString())
            .replace("{oldest}", info.oldest ? fmtTime(info.oldest * 1000, now) : "—").replace("{max}", formatFileSize(info.max_bytes))}</>}</span>
        {more && <button className="copy-btn" disabled={busy} onClick={older}>{busy ? tr("sys.refreshing") : tr("log.older")}</button>}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ 原始紀錄
   The page as it was. grism rotates log.txt past 10 MB into log.txt.1 ... .4;
   they are listed under the log and one can be opened in place of log.txt; all
   of them download as one zip. */
function RawLog({ tr }) {
  const [text, setText] = React.useState("");
  const [state, setState] = React.useState("idle");
  const [errMsg, setErrMsg] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState(null);
  const [follow, setFollow] = React.useState(true);
  const boxRef = React.useRef(null);
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [clearErr, setClearErr] = React.useState("");
  const [files, setFiles] = React.useState([]);
  const [viewing, setViewing] = React.useState(LOG_CURRENT);
  const [listOpen, setListOpen] = React.useState(false);

  const load = React.useCallback(async (name = LOG_CURRENT) => {
    setState((p) => (p === "ok" ? "ok" : "loading"));
    try {
      setText(await fetchLogText(name));
      setState("ok"); setUpdatedAt(new Date()); setErrMsg("");
    } catch (e) { setState("error"); setErrMsg(String(e.message || e)); }
    setFiles(await fetchLogFiles());
  }, []);
  React.useEffect(() => { load(LOG_CURRENT); }, [load]);
  React.useLayoutEffect(() => {
    if (follow && boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [text, follow]);
  const open = (name) => { setViewing(name); setFollow(true); load(name); };
  /* Empties log.txt and the rotated files behind it; the device then writes
     who did it as the first line, which the reload below shows. The audit
     trail is not touched. */
  const clearLog = async () => {
    setConfirmClear(false); setClearErr("");
    try {
      const res = await fetch("/grism/task/clear_log", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error(res.status === 401 ? tr("log.clearDenied") : "HTTP " + res.status);
      setViewing(LOG_CURRENT);
      await load(LOG_CURRENT);
    } catch (e) { setClearErr(String(e.message || e)); }
  };

  const lines = text ? text.replace(/\s+$/, "").split("\n") : [];
  const older = files.filter((f) => f.name !== LOG_CURRENT);
  const when = (f) => f.mtime ? new Date(f.mtime * 1000).toLocaleString() : "";
  return (
    <section className="log-pane log-raw">
      <div className="log-toolbar">
        <span className="dim">{viewing !== LOG_CURRENT && <code className="log-viewing">{viewing}</code>}
          {" "}{tr("log.raw.lines").replace("{n}", lines.length.toLocaleString())}</span>
        <span className="log-tools">
          {updatedAt && <span className="sys-updated">{tr("tf.updated")} {updatedAt.toLocaleTimeString()}</span>}
          <label className="tf-interval"><input type="checkbox" checked={follow}
            onChange={(e) => setFollow(e.target.checked)} /> {tr("log.follow")}</label>
          <button className="sys-refresh" onClick={() => load(viewing)} disabled={state === "loading"}>
            {state === "loading" ? tr("sys.refreshing") : tr("sys.refresh")}</button>
          {files.length > 0 && <a className="copy-btn log-zip" href={apiUrl("/grism/task/download_logs")}
            title={tr("log.downloadAllTip")}>{tr("log.downloadAll")}</a>}
          <button className="del" onClick={() => setConfirmClear(true)}>{tr("log.clear")}</button>
        </span>
      </div>
      {state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {errMsg}</div>}
      {clearErr && <div className="sys-err">{tr("log.clearFailed")}: {clearErr}</div>}
      {confirmClear && (
        <div className="modal-scrim" onClick={() => setConfirmClear(false)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("log.clearTitle")}</div>
            <p className="modal-body">{tr("log.clearBody")}</p>
            <button className="opt drop" onClick={clearLog}><span className="opt-name">{tr("log.clear")}</span></button>
            <button className="opt-cancel" onClick={() => setConfirmClear(false)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
      {older.length > 0 && (
        <section className="xfiles log-files">
          <button className="xf-toggle" onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen}>
            {tr("log.otherFiles")}<span className="xf-count">{older.length}</span>
            <span className="xf-chev">{listOpen ? tr("xf.hide") : tr("xf.show")}</span>
          </button>
          {listOpen && (
            <div className="xf-body">
              <p className="xf-note">{tr("log.otherNote")}</p>
              <ul className="xf-list">
                {files.map((f) => (
                  <li key={f.name} className={viewing === f.name ? "on" : ""}>
                    <code className="xf-name">{f.name}</code>
                    <span className="xf-size">{formatFileSize(f.size)} · {when(f)}
                      {f.name === LOG_CURRENT && <span> · {tr("log.current")}</span>}
                      {f.kept && <span className="log-kept" title={tr("log.keptTip")}> · {tr("log.kept")}</span>}</span>
                    {viewing === f.name
                      ? <span className="xf-size log-shown">{tr("log.shown")}</span>
                      : <button className="copy-btn" onClick={() => open(f.name)}>{tr("xf.open")}</button>}
                    <a className="copy-btn" download={f.name} href={apiUrl(f.name === LOG_CURRENT ? "/grism/get_log"
                      : "/grism/task/get_log_file?name=" + encodeURIComponent(f.name))}>{tr("xf.download")}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <pre className="syslog-box" ref={boxRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          // stop following as soon as the reader scrolls away from the end
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
        }}>
        {lines.length ? text : <span className="dim">{tr("log.empty")}</span>}
      </pre>
    </section>
  );
}
