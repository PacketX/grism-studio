/* What an AI tool proposed over MCP, and the person's decision on it (manager 0.39.0; the user, 2026-12-28: MCP幫我繼續做). The manager keeps a
   proposal and works out what it does (proposals.py); nothing has reached a node until somebody clicks here. So the page keeps apart what
   the AI says of it and what the manager found, shows every changed line, and hides nothing behind a fold that decides the matter. */
import { useCallback, useEffect, useRef, useState } from "react";
import * as M from "./mgr-core.js";
import { captureFileHref, fmtBytes, isPartialCapture } from "../grism-core.js";

const list = (x) => (x || []).join("、");

export function ProposalsView({ t, lang, call, onChange }) {
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(0);                    // the manager's clock: what the countdowns go by
  const skew = useRef(0);
  const load = useCallback(async () => {
    try { const r = await call("/api/v1/proposals", { background: true }); skew.current = r.now - Date.now() / 1000; setNow(r.now); setV(r); setErr(""); }
    catch (e) { setErr(e.message); }
  }, [call]);
  const live = !!v?.open.some((p) => p.state !== "waiting");
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const h = setInterval(() => { if (!document.hidden) load(); }, live ? 2000 : 5000); return () => clearInterval(h); }, [load, live]);
  useEffect(() => { const h = setInterval(() => setNow(Date.now() / 1000 + skew.current), 1000); return () => clearInterval(h); }, []);
  const done = () => { load(); onChange?.(); };
  if (!v) return <div className="sys-card"><p className="mgr-dim">{err ? M.proposalWhy(err, t, lang) : t("app.loading")}</p></div>;
  return (
    <div className="mgr-stack pp-page">
      <p className="set-hint">{t("pp.lead")}</p>
      {err && <p className="set-hint err">{M.proposalWhy(err, t, lang)}</p>}
      {v.open.length === 0 && <div className="sys-card pp-none"><p className="mgr-dim">{t(v.on ? "pp.none" : "pp.off")}</p></div>}
      {v.open.map((p) => <Proposal key={p.id} p={p} now={now} hold={v.hold} t={t} lang={lang} call={call} onDone={done} />)}
      {v.past.length > 0 && <div className="sys-card" id="pp-past"><h3 className="sys-card-title">{t("pp.past")}</h3>
        <ul className="pp-past">{v.past.map((p) => <Past key={p.id} p={p} t={t} lang={lang} call={call} />)}</ul></div>}
    </div>
  );
}

const State = ({ p, t }) => <span className={"mgr-badge pp-s " + M.proposalTone(p.state)}>{t("pp.s." + p.state)}</span>;

function Proposal({ p, now, hold, t, lang, call, onDone }) {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [secs, setSecs] = useState(String(hold));
  const [note, setNote] = useState(null);               // null: not refusing
  const act = async (what, body = {}) => {
    setBusy(what); setErr("");
    try { await call(`/api/v1/proposals/${p.id}/${what}`, { method: "POST", body }); }
    catch (e) { setErr(e.message); } finally { setBusy(""); onDone(); }
  };
  const left = Math.max(0, p.ends - now), conf = p.kind === "config";
  return (
    <article className={"sys-card pp-card " + M.proposalTone(p.state)} data-id={p.id} data-state={p.state}>
      <Head p={p} t={t} now={now} />
      <Body p={p} t={t} lang={lang} />
      {p.state === "waiting" && <>
        <p className="set-hint warn">{t(conf ? "pp.pause" : "pp.pauseCap")}</p>
        {note == null ? <div className="mgr-buttons left pp-acts">
          {conf && <label className="ml pp-hold"><span>{t("pp.hold")}</span><select value={secs} disabled={!!busy} onChange={(e) => setSecs(e.target.value)}>{M.PROPOSAL_HOLDS.map((s) => <option key={s} value={s}>{t("pp.h" + s)}</option>)}</select></label>}
          <button type="button" className="sys-refresh pp-yes" disabled={!!busy} onClick={() => act("approve", conf ? { hold: Number(secs) } : {})}>{busy === "approve" ? t("pp.sending") : t(conf ? "pp.approve" : "pp.approveCap")}</button>
          <button type="button" className="copy-btn pp-no" disabled={!!busy} onClick={() => setNote("")}>{t("pp.refuse")}</button>
          <span className="mgr-dim pp-left">{t("pp.ends").replace("{n}", M.fmtLeft(left))}</span>
        </div> : <form className="pp-refuse" onSubmit={(e) => { e.preventDefault(); act("refuse", { note }); }}>
          <label className="ml"><span>{t("pp.note")}</span><input type="text" autoFocus maxLength={500} value={note} disabled={!!busy} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="mgr-buttons left"><button type="submit" className="sys-refresh pp-refuse-go" disabled={!!busy}>{t("pp.refuseGo")}</button><button type="button" className="copy-btn" disabled={!!busy} onClick={() => setNote(null)}>{t("common.cancel")}</button></div>
        </form>}
      </>}
      {p.state === "applying" && <p className="set-hint" role="status">{t("pp.sending")}</p>}
      {p.state === "holding" && <div className="pp-trial" role="status">
        <p><b>{t("pp.trial")}</b> {t(p.result.load === "ok" ? "pp.loaded" : "pp.loading")}</p>
        <p>{left > 0 ? t("pp.back").replace("{n}", M.fmtLeft(left)) : t("pp.backNow")}</p>
        <div className="mgr-buttons left pp-acts">
          <button type="button" className="sys-refresh pp-keep" disabled={!!busy} onClick={() => act("keep")}>{t("pp.keep")}</button>
          <button type="button" className="copy-btn pp-revert" disabled={!!busy} onClick={() => act("revert")}>{t("pp.revert")}</button>
          <a className="copy-btn" href={`/n/${p.node_id}/grism-studio/`} target="_blank" rel="noreferrer">{t("pp.open").replace("{x}", p.node)}</a>
        </div></div>}
      {p.state === "running" && <div className="pp-trial" role="status">
        <p><b>{t("pp.running")}</b> {left > 0 ? t("pp.runLeft").replace("{n}", M.fmtLeft(left)) : t("pp.closing")}</p>
        <div className="mgr-buttons left pp-acts"><button type="button" className="copy-btn pp-stop" disabled={!!busy} onClick={() => act("stop")}>{t("pp.stop")}</button></div></div>}
      {err && <p className="set-hint err" role="alert" title={err}>{M.proposalWhy(err, t, lang)}</p>}
    </article>
  );
}

function Head({ p, t, now }) {
  const s = p.spec;
  return <>
    <h3 className="sys-card-title pp-title"><span>{t(p.kind === "config" ? "pp.config" : "pp.capture").replace("{node}", p.node).replace("{file}", s.file || "").replace("{ports}", list(s.ports))}</span> <State p={p} t={t} /></h3>
    <p className="mgr-dim pp-who">{t("pp.by").replace("{x}", p.asker)}{p.client && <> · {p.client}</>}{p.ip && <> · {p.ip}</>} · {M.agoText(p.created, t, now)}</p>
  </>;
}

/* What the AI says, marked as its words; and under it what the manager and the node found by themselves. */
function Body({ p, t, lang }) {
  const c = p.checks || {}, s = p.spec;
  return <>
    <blockquote className="pp-reason"><span className="mgr-dim">{t("pp.reason")}</span>{p.reason}</blockquote>
    {p.kind === "config" ? <>
      <h4 className="mcp-h">{t("pp.does")}</h4>
      <ul className="pp-does">{M.proposalDoes(c.changes, t).map((x, i) => <li key={i} className={x.bad ? "bad" : undefined}>{x.text}</li>)}</ul>
      {c.warnings?.length > 0 && <><h4 className="mcp-h">{t("pp.says")}</h4><ul className="pp-does">{c.warnings.map((x, i) => <li key={i}>{M.proposalWhy(x, t, lang)}</li>)}</ul></>}
      <h4 className="mcp-h">{t("pp.diff").replace("{file}", s.file)} <span className="pp-n plus">+{M.countOf(c.diff, "+")}</span> <span className="pp-n minus">−{M.countOf(c.diff, "-")}</span></h4>
      <Diff lines={c.diff} />
    </> : <dl className="mgr-kv pp-cap">
      <dt>{t("pp.c.ports")}</dt><dd>{list(s.ports)}</dd>
      <dt>{t("pp.c.what")}</dt><dd>{M.captureWhat(s, t)}</dd>
      <dt>{t("pp.c.secs")}</dt><dd>{t("pp.c.s").replace("{n}", s.seconds)}</dd>
      <dt>{t("pp.c.to")}</dt><dd>{s.storage}/{s.dir}{c.room_mb != null && <span className="mgr-dim"> · {t("pp.c.room").replace("{n}", fmtBytes(c.room_mb * 1048576))}{c.about_mb > 0 && <> · {t("pp.c.about").replace("{n}", fmtBytes(c.about_mb * 1048576))}</>}</span>}</dd>
    </dl>}
  </>;
}

const Diff = ({ lines }) => (
  <pre className="ex-diff-body pp-diff mono" tabIndex={0}>{(lines || []).map((x, i) => (
    x.startsWith("@@") ? (i > 0 && <span className="dl gap" key={i}>⋯{"\n"}</span>)
      : <span className={"dl" + (x[0] === "+" ? " plus" : x[0] === "-" ? " minus" : "")} key={i}><span className="dl-mark">{x[0] === "-" ? "−" : x[0]}</span>{x.slice(1)}{"\n"}</span>))}</pre>
);

function Past({ p, t, lang, call }) {
  const [open, setOpen] = useState(false);
  const [one, setOne] = useState(null);
  const toggle = async () => {
    setOpen(!open);
    if (!open && !one) { try { setOne(await call(`/api/v1/proposals/${p.id}`)); } catch { setOne({ ...p, checks: {} }); } }
  };
  const r = p.result;
  return (
    <li data-id={p.id} data-state={p.state}>
      <button type="button" className="pp-row" aria-expanded={open} onClick={toggle}><span className="pp-caret" aria-hidden="true">{open ? "▾" : "▸"}</span>
        <span className="pp-what">{t(p.kind === "config" ? "pp.config" : "pp.capture").replace("{node}", p.node).replace("{file}", p.spec.file || "").replace("{ports}", list(p.spec.ports))}</span>
        <State p={p} t={t} /><span className="mgr-dim pp-when">{M.fmtTime(p.finished || p.created)}</span></button>
      {(r.why || p.note || p.who) && <p className="mgr-dim pp-why">{[p.who && t(p.state === "refused" ? "pp.refusedBy" : "pp.approvedBy").replace("{x}", p.who), p.note && t("pp.said").replace("{x}", p.note), r.kept_by && r.kept_by !== p.who && t("pp.keptBy").replace("{x}", r.kept_by), r.why && M.proposalWhy(r.why, t, lang)].filter(Boolean).join(" · ")}</p>}
      {p.kind === "capture" && ["done", "stopped"].includes(p.state) && (r.files?.length ? <ul className="pp-files">{r.files.map((f) => { const [st, dir, ...n] = f.path.split("/"), name = n.join("/");
        return <li key={f.path}>{isPartialCapture(name) ? <span className="mono">{name}</span> : <a className="mono" href={`/n/${p.node_id}${captureFileHref(st, dir, name)}`} download={name}>{name}</a>} <span className="mgr-dim">{fmtBytes(f.bytes)}</span></li>; })}</ul>
        : <p className="mgr-dim pp-why">{t("pp.noFiles")}</p>)}
      {open && one && <div className="pp-more"><p className="mgr-dim pp-who">{t("pp.by").replace("{x}", p.asker)}{p.client && <> · {p.client}</>}{p.ip && <> · {p.ip}</>} · {M.fmtTime(p.created)}</p><Body p={one} t={t} lang={lang} /></div>}
    </li>
  );
}
