/* ============================================================
   ACL module -- the chains as ordered rule tables

   The device (pywww modules.py, AclModule) owns the tables: applying the
   module reads the chains the device runs into tables, one per chain, and
   writes the chains back from the tables. This editor works on that shape --
   tables: [{name, in, rules: [{conds: [{fids, op, alt}], out, attrs, note}]}],
   every table ending in its default row (no conditions) -- the way the
   Overview's rules table reads a chain: top to bottom, the first row that
   matches decides; a row's condition groups all hold; each group is one
   chain step (ANY or ALL of its filters, a filter negated with !).

   It draws no form from the schema: the generic module form (ModulesTab.jsx)
   hands the whole form state here. Filters and outputs are the document's
   own, edited on their tabs; a filter chip opens its filter. While the form
   is complete, the device is asked (preview_module, nothing written) what it
   would refuse and which rows are never reached, a moment after each edit.
   ============================================================ */
import React, { useState, useEffect, useRef } from "react";
import { aclDefaultRow, aclEmptyRow, aclEmptyTable, aclRowNote, aclSetRowNote, aclTokens, aclJoin, aclMissing, deviceMsg } from "./grism-core.js";

const LB_TYPES = ["session", "5thash", "rr", "sip", "dip"];
const splitList = (t) => String(t ?? "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

async function postJson(path, body) {
  const r = await fetch(path, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* a plain-text refusal */ }
  if (!r.ok) throw new Error(data?.problems?.length ? data.problems.map((p) => (p.where ? p.where + ": " : "") + p.msg).join("; ") : (text || ("HTTP " + r.status)));
  return data;
}

/* a few values as tags, typed or picked from a datalist */
function Tags({ value, onChange, placeholder, listId, tr, title, disabled }) {
  const [draft, setDraft] = useState("");
  const vals = splitList(value);
  const add = (text) => {
    const parts = splitList(text);
    if (parts.length) { const next = [...vals]; parts.forEach((x) => { if (!next.includes(x)) next.push(x); }); onChange(next.join(",")); }
    setDraft("");
  };
  const remove = (i) => onChange(vals.filter((_, j) => j !== i).join(","));
  return (
    <div className={"taglist acl-tags" + (disabled ? " off" : "")} title={title} onClick={(e) => { if (!disabled) e.currentTarget.querySelector("input")?.focus(); }}>
      {vals.map((v, i) => (
        <span key={v} className="tag">{v}{!disabled && <button type="button" className="tag-x" title={tr("acl.remove")} onClick={(e) => { e.stopPropagation(); remove(i); }}>×</button>}</span>))}
      <input className="tag-input" list={listId} value={draft} disabled={disabled} placeholder={vals.length ? "" : (placeholder || "")}
        onChange={(e) => { const t = e.target.value; if (/[,;\s]/.test(t)) add(t); else setDraft(t); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } else if (e.key === "Backspace" && !draft && vals.length) remove(vals.length - 1); }}
        onBlur={() => add(draft)} />
    </div>);
}

/* one row's conditions: the groups, each its filters as chips */
function Conds({ row, onChange, ctx, tr, onEditFilter, onNewFilter }) {
  const names = Object.fromEntries((ctx.filters || []).map((f) => [f.id, f.name || ""]));
  const known = new Set((ctx.filters || []).map((f) => f.id));
  const groups = row.conds;
  const setGroup = (gi, g) => onChange({ ...row, conds: groups.map((x, j) => (j === gi ? g : x)) });
  const dropGroup = (gi) => onChange({ ...row, conds: groups.filter((_, j) => j !== gi) });
  const addTok = (gi, text) => {
    const toks = aclTokens(groups[gi].fids);
    splitList(text).forEach((raw) => {
      const neg = raw.startsWith("!");
      let tok = raw.replace(/^!/, "").toUpperCase();
      if (/^\d+$/.test(tok)) tok = "F" + tok;
      if (!toks.some((x) => x.tok === tok)) toks.push({ tok, neg });
    });
    setGroup(gi, { ...groups[gi], fids: aclJoin(toks) });
  };
  return (
    <div className="acl-conds">
      {groups.map((g, gi) => {
        const toks = aclTokens(g.fids);
        return (
          <React.Fragment key={gi}>
            {gi > 0 && <span className="acl-and">{tr("acl.and")}</span>}
            <span className="acl-group" title={g.alt || undefined}>
              {toks.length > 1 && (
                <select className="acl-op" value={g.op} onChange={(e) => setGroup(gi, { ...g, op: e.target.value })}>
                  <option value="or">{tr("acl.any")}</option>
                  <option value="and">{tr("acl.all")}</option>
                </select>)}
              {toks.map((x, i) => (
                <span key={x.tok} className={"acl-chip" + (x.neg ? " neg" : "")}>
                  {/* the negation mark shows only when it is on; off, it appears on hover
                      as the way to switch it on (the user, 2026-12-03: a "!" on every chip
                      read as if it were set) */}
                  <button type="button" className={"acl-neg" + (x.neg ? " on" : "")} title={tr(x.neg ? "acl.negOffTip" : "acl.negTip")} aria-pressed={x.neg}
                    onClick={() => setGroup(gi, { ...g, fids: aclJoin(toks.map((y, j) => (j === i ? { ...y, neg: !y.neg } : y))) })}>{tr("acl.neg")}</button>
                  {/* a filter of the document opens its editor here (the user, 2026-12-03:
                      不要再跳到過濾器頁面); one the document does not hold -- a device list -- stays plain */}
                  {known.has(x.tok) && onEditFilter
                    ? <button type="button" className="acl-fbtn" title={tr("acl.editFilterTip")} onClick={() => onEditFilter(x.tok)}><code>{x.tok}</code>{names[x.tok] && <span className="nm" title={names[x.tok]}>{names[x.tok]}</span>}</button>
                    : <><code>{x.tok}</code>{names[x.tok] && <span className="nm" title={names[x.tok]}>{names[x.tok]}</span>}</>}
                  <button type="button" className="tag-x" title={tr("acl.remove")}
                    onClick={() => { const rest = toks.filter((_, j) => j !== i); if (rest.length || groups.length === 1) setGroup(gi, { ...g, fids: aclJoin(rest) }); else dropGroup(gi); }}>×</button>
                </span>))}
              <PickFilter onAdd={(t) => addTok(gi, t)} onNew={onNewFilter ? () => onNewFilter(gi) : null} ctx={ctx} taken={new Set(groups.flatMap((x) => aclTokens(x.fids).map((y) => y.tok)))} tr={tr} />
              {/* "+ and…" can be taken back: a group goes with its ×, while another group remains */}
              {groups.length > 1 && <button type="button" className="tag-x acl-gx" title={tr("acl.groupDel")} onClick={() => dropGroup(gi)}>×</button>}
            </span>
          </React.Fragment>);
      })}
      {groups.length > 0 && groups.length < 8 && aclTokens(groups[groups.length - 1].fids).length > 0 && (
        <button type="button" className="acl-addgroup" title={tr("acl.addGroupTip")} onClick={() => onChange({ ...row, conds: [...groups, { fids: "", op: "or", alt: "" }] })}>{tr("acl.addGroup")}</button>)}
    </div>);
}

/* a filter is picked from a list, never typed (the user, 2026-12-03): the
   document's filters and the lists the device holds outside the document
   (run1.xml and the like), minus the ones the row already names */
function PickFilter({ onAdd, onNew, ctx, taken, tr }) {
  const docOpts = (ctx.filters || []).filter((f) => !taken.has(f.id));
  const devOpts = (ctx.deviceFilters || []).filter((f) => !taken.has(f.id));
  if (!docOpts.length && !devOpts.length && !onNew) return null;
  return (
    <select className="acl-pick" value="" title={tr("acl.addFilterTip")} onChange={(e) => { const v = e.target.value; if (v === "__new") onNew(); else if (v) onAdd(v); }}>
      <option value="">{tr("acl.addFilter")}</option>
      {/* a new filter is the list's first entry (the user, 2026-12-03), not a button of its own */}
      {onNew && <option value="__new">{tr("acl.newFilter")}</option>}
      {docOpts.length > 0 && <optgroup label={tr("acl.docGroup")}>{docOpts.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</optgroup>}
      {devOpts.length > 0 && <optgroup label={tr("acl.devGroup")}>{devOpts.map((f) => <option key={f.id} value={f.id}>{(f.refs ? tr("acl.devOpt").replace("{n}", Number(f.refs).toLocaleString()) : tr("acl.devOptNo")).replace("{f}", f.id)}</option>)}</optgroup>}
    </select>);
}

/* a row's action: nothing, a counted drop, or destinations with a mode. The
   destinations are picked from a list as the filters are -- a new output
   (made in the document and opened in its editor), the ports, the document's
   outputs -- and an output chip opens that output's editor in place (the
   user, 2026-12-03: 送往port比照篩選器也多一個新輸出埠的功能). */
function Action({ row, onChange, ctx, tr, onEditOutput, onNewOutput }) {
  // "send to" chosen with no destination yet has nothing in the row to show
  // it by (out is ""), so the choice is kept here until a destination is picked
  const [toOpen, setToOpen] = useState(false);
  const kind = row.out === "" ? (toOpen ? "to" : "none") : row.out === "0" ? "drop" : "to";
  const toks = row.out === "0" ? [] : splitList(row.out);
  const multi = toks.length > 1;
  const lb = row.attrs?.type === "loadBalance";
  const setKind = (k) => { setToOpen(k === "to"); onChange({ ...row, out: k === "none" ? "" : k === "drop" ? "0" : (row.out !== "0" ? row.out : "") }); };
  const setDests = (list) => { setToOpen(true); onChange({ ...row, out: list.join(",") }); };
  const setAttrs = (patch) => { const a = { ...(row.attrs || {}) }; Object.entries(patch).forEach(([k, v]) => { if (v == null) delete a[k]; else a[k] = v; }); onChange({ ...row, attrs: a }); };
  const marks = Object.entries(row.attrs || {}).filter(([k]) => k !== "type" && k !== "lbtype").map(([k, v]) => `${k}=${v}`).join(" ");
  const outs = ctx.outputs || [];
  const outName = Object.fromEntries(outs.map((o) => [o.id, o.name || ""]));
  const known = new Set(outs.map((o) => o.id));
  const portOpts = (ctx.ports || []).filter((p) => !toks.includes(p));
  const outOpts = outs.filter((o) => !toks.includes(o.id));
  return (
    <div className="acl-act">
      <select value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="none">{tr("acl.actNone")}</option>
        <option value="drop">{tr("acl.actDrop")}</option>
        <option value="to">{tr("acl.actTo")}</option>
      </select>
      {kind === "to" && (
        <div className="acl-dests">
          {toks.map((d) => (
            <span key={d} className="acl-chip dest">
              {known.has(d) && onEditOutput
                ? <button type="button" className="acl-fbtn" title={tr("acl.editOutputTip")} onClick={() => onEditOutput(d)}><code>{d}</code>{outName[d] && <span className="nm" title={outName[d]}>{outName[d]}</span>}</button>
                : <code title={ctx.portDescs?.[d] || (outName[d] || "")}>{d}</code>}
              <button type="button" className="tag-x" title={tr("acl.remove")} onClick={() => setDests(toks.filter((x) => x !== d))}>×</button>
            </span>))}
          <select className="acl-pick acl-pick-dest" value="" title={tr("acl.addDestTip")} onChange={(e) => { const v = e.target.value; if (v === "__new") onNewOutput?.(); else if (v) setDests([...toks, v]); }}>
            <option value="">{tr("acl.addDest")}</option>
            {onNewOutput && <option value="__new">{tr("acl.newOutput")}</option>}
            {portOpts.length > 0 && <optgroup label={tr("acl.portGroup")}>{portOpts.map((p) => <option key={p} value={p}>{ctx.portDescs?.[p] ? `${p} ${ctx.portDescs[p]}` : p}</option>)}</optgroup>}
            {outOpts.length > 0 && <optgroup label={tr("acl.outGroup")}>{outOpts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>}
          </select>
        </div>)}
      {kind === "to" && multi && (
        <span className="acl-mode">
          <select value={lb ? "lb" : "dup"} onChange={(e) => setAttrs(e.target.value === "lb" ? { type: "loadBalance", lbtype: row.attrs?.lbtype || "5thash" } : { type: null, lbtype: null })}>
            <option value="dup">{tr("acl.modeDup")}</option>
            <option value="lb">{tr("acl.modeLb")}</option>
          </select>
          {lb && <select value={row.attrs?.lbtype || "5thash"} title={tr("acl.lbBy")} onChange={(e) => setAttrs({ lbtype: e.target.value })}>{LB_TYPES.map((o) => <option key={o} value={o}>{o}</option>)}</select>}
        </span>)}
      {marks && <span className="acl-marks dim" title={marks}>{tr("acl.outAttrs").replace("{a}", marks)}</span>}
    </div>);
}

export default function AclEditor({ form, setForm, ctx = {}, tr, lang, canOperate, inst, module }) {
  const uid = useRef("acl" + Math.random().toString(36).slice(2, 7)).current;
  const portsList = uid + "-p";
  const tables = form.tables || [];
  const setTables = (fn) => setForm((f) => ({ ...f, tables: fn(f.tables || []) }));
  const patchTable = (ti, patch) => setTables((ts) => ts.map((t, i) => (i === ti ? { ...t, ...patch } : t)));
  const setRules = (ti, fn) => setTables((ts) => ts.map((t, i) => (i === ti ? { ...t, rules: fn(t.rules) } : t)));
  const moveTable = (ti, d) => setTables((ts) => { const j = ti + d; if (j < 0 || j >= ts.length) return ts; const n = ts.slice(); [n[ti], n[j]] = [n[j], n[ti]]; return n; });
  /* Which tables are open, by position (2.355.0; the user: ACL 規則表 入口跟入口之間有點
     不是很清楚 另外也請提供展開跟收合 讓user可以比較快找到想編輯的入口). One table opens by
     itself; several start folded, so the ingresses read as a list, and the row of
     ingresses above them opens one and scrolls to it. A view, not an edit: undo
     does not touch it. */
  const [open, setOpen] = useState(() => new Set(tables.length <= 1 ? tables.map((_, i) => i) : []));
  const toggle = (ti) => setOpen((s) => { const n = new Set(s); if (n.has(ti)) n.delete(ti); else n.add(ti); return n; });
  const scrollTo = (ti) => setTimeout(() => document.getElementById(`${uid}-t${ti}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  const jump = (ti) => { setOpen((s) => new Set(s).add(ti)); scrollTo(ti); };
  const moveTableAt = (ti, d) => {
    const j = ti + d; if (j < 0 || j >= tables.length) return;
    moveTable(ti, d);
    setOpen((s) => { const n = new Set(s); const a = n.has(ti), b = n.has(j); n.delete(ti); n.delete(j); if (a) n.add(j); if (b) n.add(ti); return n; });
  };
  const delTable = (ti) => {
    setTables((ts) => ts.filter((_, j) => j !== ti));
    setOpen((s) => new Set([...s].filter((i) => i !== ti).map((i) => (i > ti ? i - 1 : i))));
  };
  const addTable = () => { const ni = tables.length; setTables((ts) => [...ts, aclEmptyTable()]); setOpen((s) => new Set(s).add(ni)); scrollTo(ni); };

  // the filter editor in place: a chip opens its filter, "+ new filter" makes
  // one in the document and adds it to the group; the document then rides
  // with the apply (ctx.docDirty / docXml) so the filter reaches the device
  const [fedit, setFedit] = useState(null);   // { id, created, ti, ri, gi }
  const tokIn = (g, id, on) => ({ ...g, fids: aclJoin([...aclTokens(g.fids).filter((x) => x.tok !== "F" + id), ...(on ? [{ tok: "F" + id, neg: false }] : [])]) });
  const patchGroup = (ti, ri, gi, fn) => setRules(ti, (rs) => rs.map((r, j) => (j !== ri ? r : { ...r, conds: r.conds.map((g, k) => (k !== gi ? g : fn(g))) })));
  const openEdit = (tok) => setFedit({ id: Number(String(tok).replace(/^F/i, "")), created: false });
  const newFilter = (ti, ri, gi) => {
    const id = ctx.newFilter?.();
    if (id == null) return;
    patchGroup(ti, ri, gi, (g) => tokIn(g, id, true));
    setFedit({ id, created: true, ti, ri, gi });
  };
  const closeEdit = () => setFedit(null);
  const discardNew = () => {
    if (fedit?.created) { patchGroup(fedit.ti, fedit.ri, fedit.gi, (g) => tokIn(g, fedit.id, false)); ctx.deleteFilter?.(fedit.id); }
    setFedit(null);
  };
  const canEditFilters = !!(ctx.renderFilterEditor && canOperate);
  // the same for a row's destinations: an output chip opens its editor, "new output…" makes
  // one in the document and adds it to the row; kept only once Done is pressed
  const [oedit, setOedit] = useState(null);   // { id, created, ti, ri }
  const destIn = (r, id, on) => { const toks = splitList(r.out === "0" ? "" : r.out).filter((x) => x !== "O" + id); return { ...r, out: [...toks, ...(on ? ["O" + id] : [])].join(",") }; };
  const openOutEdit = (tok) => setOedit({ id: Number(String(tok).replace(/^O/i, "")), created: false });
  const newOutput = (ti, ri) => {
    const id = ctx.newOutput?.();
    if (id == null) return;
    setRules(ti, (rs) => rs.map((r, j) => (j !== ri ? r : destIn(r, id, true))));
    setOedit({ id, created: true, ti, ri });
  };
  const closeOutEdit = () => setOedit(null);
  const discardNewOut = () => {
    if (oedit?.created) { setRules(oedit.ti, (rs) => rs.map((r, j) => (j !== oedit.ri ? r : destIn(r, oedit.id, false)))); ctx.deleteOutput?.(oedit.id); }
    setOedit(null);
  };
  const canEditOutputs = !!(ctx.renderOutputEditor && canOperate);

  // what the device says about the tables as they stand, a moment after an
  // edit -- built on the document when it holds unsubmitted changes
  const [live, setLive] = useState(null);     // { loading } | { data } | { err }
  const base = ctx.docDirty && ctx.docXml ? ctx.docXml : null;
  const key = JSON.stringify(form) + "|" + (base || "");
  const missing = aclMissing(form, tr);
  useEffect(() => {
    if (!canOperate || missing.length) { setLive(null); return; }
    let gone = false;
    setLive((l) => ({ ...(l || {}), loading: true }));
    const h = setTimeout(async () => {
      try {
        const data = await postJson("/grism/task/preview_module", { type: module.type, id: inst?.id, params: form, mode: "replace", ...(base ? { base } : {}) });
        if (!gone) setLive({ data });
      } catch (e) { if (!gone) setLive({ err: e.message }); }
    }, 700);
    return () => { gone = true; clearTimeout(h); };
  }, [key, canOperate]);
  const detail = live?.data?.detail?.tables || [];
  const problems = live?.data?.validate?.problems || [];
  const warnings = (live?.data?.warnings || []).filter((w) => !/field catalogue/.test(w));

  const portOptions = (ctx.ports || []).map((p) => ({ value: p, label: ctx.portDescs?.[p] ? `${p} ${ctx.portDescs[p]}` : p }));
  return (
    <div className="acl-editor">
      <p className="set-hint">{tr("acl.note")}</p>
      {inst?.derived && <p className="set-hint warn">{tr("mod.derived")}</p>}
      <datalist id={portsList}>{portOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</datalist>
      {tables.length === 0 && <p className="set-hint dim">{tr("acl.empty")}</p>}
      {tables.length > 1 && (
        <div className="acl-toolbar">
          <span className="acl-lbl">{tr("acl.jump")}</span>
          {tables.map((t, ti) => (
            <button key={ti} type="button" className={"acl-jump" + (open.has(ti) ? " open" : "")} title={(t.name ? t.name + " · " : "") + tr("acl.jumpTip")}
              onClick={() => jump(ti)}>{t.in || tr("acl.tableNo").replace("{n}", String(ti + 1))}</button>))}
          <span className="acl-fold-all">
            <button type="button" className="copy-btn" disabled={open.size === tables.length} onClick={() => setOpen(new Set(tables.map((_, i) => i)))}>{tr("ov.expandAll")}</button>
            <button type="button" className="copy-btn" disabled={open.size === 0} onClick={() => setOpen(new Set())}>{tr("ov.collapseAll")}</button>
          </span>
        </div>)}
      {tables.map((t, ti) => {
        const rules = t.rules;
        const last = rules.length - 1;      // the default row
        const dead = new Set(detail[ti]?.unreachable || []);
        const inAttrs = Object.entries(t.in_attrs || {}).map(([k, v]) => `${k}=${v}`).join(" ");
        const n = rules.filter((r) => r.conds.length || r.out).length;
        const setRow = (ri, r) => setRules(ti, (rs) => rs.map((x, j) => (j === ri ? r : x)));
        const moveRow = (ri, d) => setRules(ti, (rs) => { const j = ri + d; if (j < 0 || j >= last) return rs; const nn = rs.slice(); [nn[ri], nn[j]] = [nn[j], nn[ri]]; return nn; });
        const isOpen = open.has(ti);
        const deadN = dead.size;
        return (
          <div className={"acl-table" + (isOpen ? "" : " folded")} key={ti} id={`${uid}-t${ti}`}>
            <div className="acl-table-head">
              <button type="button" className="acl-fold" aria-expanded={isOpen} title={tr(isOpen ? "acl.fold" : "acl.unfold")} onClick={() => toggle(ti)}>{isOpen ? "▾" : "▸"}</button>
              <span className="acl-tno" onClick={() => toggle(ti)}>{tr("acl.tableNo").replace("{n}", String(ti + 1))}</span>
              {isOpen ? (<>
                <span className="acl-lbl">{tr("acl.ingress")}</span>
                <div className="acl-in"><Tags value={t.in} onChange={(v) => patchTable(ti, { in: v })} placeholder={tr("acl.ingressPh")} listId={portsList} tr={tr} title={tr("acl.ingressTip")} /></div>
                <input className="acl-name" value={t.name} placeholder={tr("acl.namePh")} maxLength={60} onChange={(e) => patchTable(ti, { name: e.target.value })} />
              </>) : (
                <span className="acl-sum" onClick={() => toggle(ti)}>
                  <b className="acl-in-text">{t.in || tr("acl.noIngress")}</b>
                  {t.name && <span className="acl-name-text">{t.name}</span>}
                </span>)}
              <span className="acl-count">{n} {tr("acl.rules")}{detail[ti] ? ` · ${tr("acl.steps").replace("{n}", String(detail[ti].steps))}` : ""}
                {deadN > 0 && <span className="acl-dead-n"> · {tr("acl.deadN").replace("{n}", String(deadN))}</span>}</span>
              <span className="acl-table-btns">
                <button className="icon-btn" title={tr("acl.tableUp")} disabled={ti === 0} onClick={() => moveTableAt(ti, -1)}>↑</button>
                <button className="icon-btn" title={tr("acl.tableDown")} disabled={ti === tables.length - 1} onClick={() => moveTableAt(ti, 1)}>↓</button>
                <button className="icon-btn" title={tr("acl.tableDel")} onClick={() => delTable(ti)}>✕</button>
              </span>
            </div>
            {isOpen && (<>
            {inAttrs && <p className="set-hint dim acl-pre">{tr("acl.pre")}: {tr("acl.inAttrs").replace("{a}", inAttrs)}</p>}
            <table className="acl-rules">
              <thead><tr><th className="n">#</th><th>{tr("ov.col.cond")}</th><th className="act">{tr("ov.col.act")}</th><th className="note">{tr("ov.col.note")}</th><th className="btns" /></tr></thead>
              <tbody>
                {rules.slice(0, last).map((r, ri) => (
                  <tr key={ri} className={dead.has(ri) ? "dead" : ""} title={dead.has(ri) ? tr("acl.dead") : undefined}>
                    <td className="n">{ri + 1}</td>
                    <td><Conds row={r} onChange={(nr) => setRow(ri, nr)} ctx={ctx} tr={tr}
                      onEditFilter={canEditFilters ? openEdit : null} onNewFilter={canEditFilters && ctx.newFilter ? (gi) => newFilter(ti, ri, gi) : null} /></td>
                    <td className="act"><Action row={r} onChange={(nr) => setRow(ri, nr)} ctx={ctx} tr={tr}
                      onEditOutput={canEditOutputs ? openOutEdit : null} onNewOutput={canEditOutputs && ctx.newOutput ? () => newOutput(ti, ri) : null} /></td>
                    <td className="note"><input value={aclRowNote(r)} placeholder={tr("acl.notePh")} title={tr("acl.noteTip")} maxLength={120} onChange={(e) => setRow(ri, aclSetRowNote(r, e.target.value))} /></td>
                    <td className="btns">
                      <button className="icon-btn" title={tr("mod.rowUp")} disabled={ri === 0} onClick={() => moveRow(ri, -1)}>↑</button>
                      <button className="icon-btn" title={tr("mod.rowDown")} disabled={ri === last - 1} onClick={() => moveRow(ri, 1)}>↓</button>
                      <button className="icon-btn" title={tr("acl.rowIns")} onClick={() => setRules(ti, (rs) => [...rs.slice(0, ri + 1), aclEmptyRow(), ...rs.slice(ri + 1)])}>＋</button>
                      <button className="icon-btn" title={tr("mod.rowDel")} onClick={() => setRules(ti, (rs) => rs.filter((_, j) => j !== ri))}>✕</button>
                    </td>
                  </tr>))}
              </tbody>
              <tfoot>
                <tr className={"acl-rest mod-row-fixed" + (dead.has(last) ? " dead" : "")} title={dead.has(last) ? tr("acl.dead") : tr("acl.restTip")}>
                  <td className="n">—</td>
                  <td className="mod-tail-label">{tr("acl.rest")}</td>
                  <td className="act"><Action row={rules[last] || aclDefaultRow()} onChange={(nr) => setRow(last, nr)} ctx={ctx} tr={tr}
                    onEditOutput={canEditOutputs ? openOutEdit : null} onNewOutput={canEditOutputs && ctx.newOutput ? () => newOutput(ti, last) : null} /></td>
                  <td className="note"><input value={aclRowNote(rules[last] || aclDefaultRow())} placeholder={tr("acl.notePh")} maxLength={120} onChange={(e) => setRow(last, aclSetRowNote(rules[last], e.target.value))} /></td>
                  <td className="btns"><span className="mod-tail-tag">{tr("mod.tailFixed")}</span></td>
                </tr>
              </tfoot>
            </table>
            <div className="add-row acl-add-row">
              <button className="add-btn" onClick={() => setRules(ti, (rs) => [...rs.slice(0, last), aclEmptyRow(), rs[last]])}>{tr("acl.rowAdd")}</button>
            </div>
            </>)}
          </div>);
      })}
      <div className="add-row">
        <button className="add-btn" onClick={addTable}>{tr("acl.tableAdd")}</button>
      </div>
      <div className="acl-live">
        {live?.loading && <p className="set-hint dim">{tr("acl.checking")}</p>}
        {live?.err && <p className="set-hint err">{tr("acl.problems")} {deviceMsg(live.err, lang)}</p>}
        {problems.length > 0 && <p className="set-hint err">{tr("acl.problems")} {problems.map((p) => deviceMsg((p.where ? p.where + ": " : "") + p.msg, lang)).join("; ")}</p>}
        {warnings.length > 0 && <p className="set-hint warn">{tr("acl.warnings")} {warnings.map((w) => deviceMsg(w, lang)).join("; ")}</p>}
      </div>
      {/* a new filter exists only once Done is pressed: closing the window any other
          way (the scrim, Discard) takes it back out of the document (the user, 2026-12-03) */}
      {fedit && ctx.renderFilterEditor && (
        <div className="modal-scrim mod-fixed" onClick={fedit.created ? discardNew : closeEdit}>
          <div className="modal acl-fmodal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr(fedit.created ? "acl.newFilterTitle" : "acl.editFilterTitle").replace("{f}", "F" + fedit.id)}</div>
            <p className="modal-body">{tr("acl.filterModalNote")}</p>
            <div className="acl-fmodal-body">{ctx.renderFilterEditor(fedit.id) || <p className="set-hint dim">{tr("acl.filterGone")}</p>}</div>
            <div className="mod-pv-actions">
              {/* Discard is a quiet text button, Done the one button that matters (the
                  user, 2026-12-03: 捨棄這個篩選器按鈕太大 完成按鈕太小); no "open on the
                  Filters tab" here: the editor is the same, and leaving the ACL tab
                  mid-edit is what the user ran into */}
              {fedit.created && <button className="acl-discard" onClick={discardNew}>{tr("acl.filterCancelNew")}</button>}
              <button className="acl-done" onClick={closeEdit}>{tr("acl.filterDone")}</button>
            </div>
          </div>
        </div>)}
      {oedit && ctx.renderOutputEditor && (
        <div className="modal-scrim mod-fixed" onClick={oedit.created ? discardNewOut : closeOutEdit}>
          <div className="modal acl-fmodal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr(oedit.created ? "acl.newOutputTitle" : "acl.editOutputTitle").replace("{o}", "O" + oedit.id)}</div>
            <p className="modal-body">{tr("acl.outputModalNote")}</p>
            <div className="acl-fmodal-body">{ctx.renderOutputEditor(oedit.id) || <p className="set-hint dim">{tr("acl.outputGone")}</p>}</div>
            <div className="mod-pv-actions">
              {oedit.created && <button className="acl-discard" onClick={discardNewOut}>{tr("acl.outputCancelNew")}</button>}
              <button className="acl-done" onClick={closeOutEdit}>{tr("acl.filterDone")}</button>
            </div>
          </div>
        </div>)}
    </div>);
}
