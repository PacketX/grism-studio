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
  PRIV, privAtLeast, formatFileSize, LOG_SOURCES, parseLogText, filterLogGroups,
  AUDIT_ACTION_KEYS, auditFromLog, filterAudit, auditQuery,
  logWindowFromTail, logAppendFrom, logWindowGrow, logWindowEarlier,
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
/* The log is read by byte ranges (grism-core's logWindow*): the last
   EV_WINDOW / RAW_WINDOW of the file first, then only what was added, and
   what came before on request. log.txt is nginx's to serve and answers Range
   (through GRISM Manager too); the older files are pywww's, which sends them
   whole -- such a file is kept and cut here. A read past APPEND_MAX of new
   lines reads the tail afresh instead (a page in a background tab polls once a
   minute at most). */
const EV_WINDOW = 2 << 20, RAW_WINDOW = 1 << 20, APPEND_MAX = 4 << 20;
const logUrl = (name) => (name === LOG_CURRENT ? "/grism/get_log" : "/grism/task/get_log_file?name=" + encodeURIComponent(name));

/* Bytes [from, to) of the file -- from < 0: the last -from bytes; to null: to
   its end -- as { start, bytes, total }; `whole` when the server sent all of
   it. A 416 (nothing there: an empty file, or one shorter than `from`) is
   { start: null, total }. */
async function readLogBytes(name, from, to = null, whole = null) {
  if (whole) return sliceWhole(whole, from, to);
  const range = from < 0 ? `bytes=${from}` : to != null ? `bytes=${from}-${to - 1}` : `bytes=${from}-`;
  const res = await fetch(logUrl(name), { credentials: "include", cache: "no-store", headers: { Range: range } });
  const cr = res.headers.get("Content-Range") || "";
  if (res.status === 416) {
    const t = Number(cr.split("/")[1]);
    return { start: null, bytes: new Uint8Array(0), total: Number.isFinite(t) ? t : 0 };
  }
  if (!res.ok) throw new Error("HTTP " + res.status);
  const buf = new Uint8Array(await res.arrayBuffer());
  const m = res.status === 206 && /bytes (\d+)-(\d+)\/(\d+)/.exec(cr);
  if (m) return { start: +m[1], bytes: buf, total: +m[3] };
  return { ...sliceWhole(buf, from, to), whole: buf };
}
function sliceWhole(buf, from, to) {
  const total = buf.length;
  const a = from < 0 ? Math.max(0, total + from) : Math.min(from, total);
  if (from >= 0 && from >= total && total > 0) return { start: null, bytes: new Uint8Array(0), total };
  const b = to == null ? total : Math.min(to, total);
  return { start: a, bytes: buf.subarray(a, Math.max(a, b)), total };
}

/* One log file as a window that grows: `win` (grism-core's), what the page
   reads it with. Reads are one at a time, and a read for a file no longer
   shown is dropped. */
function useLogWindow(name, mode, size) {
  const [win, setWin] = React.useState(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [updatedAt, setUpdatedAt] = React.useState(null);
  const winRef = React.useRef(null);
  const wholeRef = React.useRef(null);
  const chain = React.useRef(Promise.resolve());
  const gen = React.useRef(0);
  const commit = (g, w) => { if (g !== gen.current) return; winRef.current = w; setWin(w); setUpdatedAt(new Date()); setErr(""); };

  const tail = React.useCallback(async (g) => {
    const r = await readLogBytes(name, -size, null, wholeRef.current?.name === name ? wholeRef.current.buf : null);
    if (r.whole && name !== LOG_CURRENT) wholeRef.current = { name, buf: r.whole };
    commit(g, r.start == null ? logWindowFromTail(mode, new Uint8Array(0), r.total, r.total)
      : logWindowFromTail(mode, r.bytes, r.start, r.total));
  }, [name, mode, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = React.useCallback((fn) => {
    const g = gen.current;
    const p = chain.current.then(async () => {
      if (g !== gen.current) return;
      setBusy(true);
      try { await fn(g); } catch (e) { if (g === gen.current) setErr(String(e.message || e)); }
      if (g === gen.current) setBusy(false);
    });
    chain.current = p;
    return p;
  }, []);

  // what was added since; the tail afresh when the file is not the one read
  const refresh = React.useCallback(() => run(async (g) => {
    const w = winRef.current;
    if (!w || name !== LOG_CURRENT) { wholeRef.current = null; return tail(g); }
    const from = logAppendFrom(w);
    const r = await readLogBytes(name, from, from + APPEND_MAX + 1);
    const next = r.start == null || r.total > from + APPEND_MAX + 1 ? null : logWindowGrow(w, r.bytes, r.start, r.total);
    if (next) commit(g, next); else await tail(g);
  }), [name, run, tail]);

  // `all`: back to the file's start; else another window's worth
  const earlier = React.useCallback((all) => run(async (g) => {
    const w = winRef.current;
    if (!w || w.start <= 0) return;
    const a = all ? 0 : Math.max(0, w.start - size);
    const r = await readLogBytes(name, a, w.start, wholeRef.current?.name === name ? wholeRef.current.buf : null);
    const next = r.start == null || r.total < w.end ? null : logWindowEarlier(w, r.bytes, r.start);
    if (next) commit(g, next); else await tail(g);
  }), [name, run, size, tail]);

  React.useEffect(() => {
    gen.current++;
    winRef.current = null; wholeRef.current = null; setWin(null);
    run(tail);
  }, [name, run, tail]);
  const reload = React.useCallback(() => { gen.current++; winRef.current = null; wholeRef.current = null; return run(tail); }, [run, tail]);
  return { win, err, busy, updatedAt, refresh, earlier, reload };
}

/* The window covers part of the file: say so, and offer the rest. */
function LogPartial({ tr, win, size, earlier, busy, note }) {
  if (!win || win.start <= 0) return null;
  return (
    <div className="log-partial">
      <span>{tr(note).replace("{loaded}", formatFileSize(win.end - win.start)).replace("{total}", formatFileSize(win.total))}</span>
      <button className="copy-btn" disabled={busy} onClick={() => earlier(false)}>
        {tr("log.earlier").replace("{size}", formatFileSize(Math.min(size, win.start)))}</button>
      <button className="copy-btn" disabled={busy} onClick={() => earlier(true)}>
        {tr("log.loadAll").replace("{size}", formatFileSize(win.start))}</button>
    </div>
  );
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
  const [live, setLive] = React.useState(true);
  const [sev, setSev] = React.useState("");
  const [src, setSrc] = React.useState("");
  const [q, setQ] = React.useState("");
  const [range, setRange] = React.useState("");
  const [limit, setLimit] = React.useState(PAGE);
  const { win, err, busy, updatedAt, refresh, earlier } = useLogWindow(file, "rows", EV_WINDOW);
  const listFiles = React.useCallback(async () => setFiles(await fetchLogFiles()), []);
  React.useEffect(() => { listFiles(); }, [listFiles]);
  // only log.txt grows, and only what it gained is read; a rotated file is read once
  React.useEffect(() => {
    if (!live || file !== LOG_CURRENT) return undefined;
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, [live, file, refresh]);
  React.useEffect(() => { setLimit(PAGE); }, [sev, src, q, range, file]);
  const rows = win ? win.nRows : null;

  const groups = React.useMemo(() => (win ? win.asc.slice().reverse() : []), [win?.asc]); // eslint-disable-line react-hooks/exhaustive-deps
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
          <button className="sys-refresh" onClick={() => { refresh(); listFiles(); }} disabled={busy}>{busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
        </span>
      </div>
      {err && <div className="sys-err">{tr("tf.loadFailed")}: {err}</div>}
      <LogPartial tr={tr} win={win} size={EV_WINDOW} earlier={earlier} busy={busy} note="log.ev.partial" />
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
      {rows != null && matched.length === 0 && <p className="dim">{tr(groups.length ? "log.noMatch" : "log.empty")}</p>}
      <div className="log-foot">
        <span className="dim">{tr("log.ev.shown").replace("{n}", Math.min(limit, matched.length).toLocaleString())
          .replace("{all}", matched.length.toLocaleString()).replace("{lines}", (rows ?? 0).toLocaleString())}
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
  const [follow, setFollow] = React.useState(true);
  const boxRef = React.useRef(null);
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [clearErr, setClearErr] = React.useState("");
  const [files, setFiles] = React.useState([]);
  const [viewing, setViewing] = React.useState(LOG_CURRENT);
  const [listOpen, setListOpen] = React.useState(false);
  const { win, err: errMsg, busy, updatedAt, refresh, earlier, reload } = useLogWindow(viewing, "text", RAW_WINDOW);
  const text = win?.text ?? "";
  const listFiles = React.useCallback(async () => setFiles(await fetchLogFiles()), []);
  React.useEffect(() => { listFiles(); }, [listFiles]);
  // reading more of the file from before keeps the reader's place, not the end
  const topRef = React.useRef(0);
  React.useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (follow) el.scrollTop = el.scrollHeight;
    else if (win && topRef.current && win.start < topRef.current.start) el.scrollTop += el.scrollHeight - topRef.current.height;
    topRef.current = win ? { start: win.start, height: el.scrollHeight } : 0;
  }, [text, follow]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (name) => { setViewing(name); setFollow(true); };
  /* Empties log.txt and the rotated files behind it; the device then writes
     who did it as the first line, which the reload below shows. The audit
     trail is not touched. */
  const clearLog = async () => {
    setConfirmClear(false); setClearErr("");
    try {
      const res = await fetch("/grism/task/clear_log", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error(res.status === 401 ? tr("log.clearDenied") : "HTTP " + res.status);
      setViewing(LOG_CURRENT);
      await reload();
      listFiles();
    } catch (e) { setClearErr(String(e.message || e)); }
  };

  const nLines = win?.nRows ?? 0;
  const older = files.filter((f) => f.name !== LOG_CURRENT);
  const when = (f) => f.mtime ? new Date(f.mtime * 1000).toLocaleString() : "";
  return (
    <section className="log-pane log-raw">
      <div className="log-toolbar">
        <span className="dim">{viewing !== LOG_CURRENT && <code className="log-viewing">{viewing}</code>}
          {" "}{tr("log.raw.lines").replace("{n}", nLines.toLocaleString())}</span>
        <span className="log-tools">
          {updatedAt && <span className="sys-updated">{tr("tf.updated")} {updatedAt.toLocaleTimeString()}</span>}
          <label className="tf-interval"><input type="checkbox" checked={follow}
            onChange={(e) => setFollow(e.target.checked)} /> {tr("log.follow")}</label>
          <button className="sys-refresh" onClick={() => { refresh(); listFiles(); }} disabled={busy}>
            {busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
          {files.length > 0 && <a className="copy-btn log-zip" href={apiUrl("/grism/task/download_logs")}
            title={tr("log.downloadAllTip")}>{tr("log.downloadAll")}</a>}
          <button className="del" onClick={() => setConfirmClear(true)}>{tr("log.clear")}</button>
        </span>
      </div>
      {errMsg && <div className="sys-err">{tr("tf.loadFailed")}: {errMsg}</div>}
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
      <LogPartial tr={tr} win={win} size={RAW_WINDOW} earlier={earlier} busy={busy} note="log.raw.partial" />
      <pre className="syslog-box" ref={boxRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          // stop following as soon as the reader scrolls away from the end
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
        }}>
        {text ? text : <span className="dim">{win ? tr("log.empty") : ""}</span>}
      </pre>
    </section>
  );
}
