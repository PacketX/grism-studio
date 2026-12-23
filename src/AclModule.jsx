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
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { aclDefaultRow, aclEmptyRow, aclEmptyTable, aclRowNote, aclSetRowNote, aclTokens, aclJoin, aclMissing, aclNameTables, aclParams, deviceMsg,
  aclCompile, aclTableOfChain, aclChainOfTable, aclRowWarnings, aclWarningText } from "./grism-core.js";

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
  // a row with no group -- no condition, every packet (2.370.0) -- still offers the
  // picker: its first filter makes the group, which takes the row's note as its alt
  const groups = row.conds.length ? row.conds : [{ fids: "", op: "or", alt: row.note || "" }];
  const setGroup = (gi, g) => onChange({ ...row, ...(row.conds.length ? {} : { note: "" }), conds: groups.map((x, j) => (j === gi ? g : x)) });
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
                <select className={"acl-op" + (g.op === "and" ? "" : " or")} value={g.op} onChange={(e) => setGroup(gi, { ...g, op: e.target.value })}>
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

/* ---- the rows as text (2.361.0; the user: ACL規則表 設定頁面看起來有點亂 -> 依你建議先做):
   a row reads like the Overview's rules table until it is clicked, and only
   the row being edited shows the pickers and selects. A filter or output
   token still opens its editor; that click does not open the row. ---- */
const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

function CondsText({ row, ctx, tr, onEditFilter, warn = "" }) {
  const names = Object.fromEntries((ctx.filters || []).map((f) => [f.id, f.name || ""]));
  const known = new Set((ctx.filters || []).map((f) => f.id));
  const groups = row.conds.filter((g) => aclTokens(g.fids).length);
  if (!groups.length) return <span className="acl-tx-empty">{tr("acl.noCond")}{warn && <span className="acl-warn-mark" title={warn} aria-label={warn}> ⚠</span>}</span>;
  return (
    <span className="acl-tx">
      {groups.map((g, gi) => {
        const toks = aclTokens(g.fids);
        const paren = groups.length > 1 && toks.length > 1;
        return (
          <React.Fragment key={gi}>
            {gi > 0 && <span className="acl-w">{tr("acl.and")}</span>}
            <span className="acl-tx-g" title={g.alt || undefined}>
              {paren && <span className="acl-w">(</span>}
              {toks.map((x, i) => (
                <React.Fragment key={x.tok}>
                  {i > 0 && (g.op === "and" ? <span className="acl-w">{tr("acl.and")}</span> : <span className="or-word">{tr("acl.or")}</span>)}
                  <span className={"acl-tok" + (x.neg ? " neg" : "")}>
                    {x.neg && <span className="acl-not">{tr("acl.neg")}</span>}
                    {known.has(x.tok) && onEditFilter
                      ? <button type="button" className="acl-tok-btn" title={tr("acl.editFilterTip")} onClick={stop(() => onEditFilter(x.tok))}><code>{x.tok}</code>{names[x.tok] && <span className="nm">{names[x.tok]}</span>}</button>
                      : <><code>{x.tok}</code>{names[x.tok] && <span className="nm">{names[x.tok]}</span>}</>}
                  </span>
                </React.Fragment>))}
              {paren && <span className="acl-w">)</span>}
            </span>
          </React.Fragment>);
      })}
      {warn && <span className="acl-warn-mark" title={warn} aria-label={warn}>⚠</span>}
    </span>);
}

function ActionText({ row, ctx, tr, onEditOutput }) {
  if (row.out === "") return <span className="acl-tx-none">{tr("acl.actNone")}</span>;
  if (row.out === "0") return <span className="acl-tx-drop">{tr("acl.actDrop")}</span>;
  const toks = splitList(row.out);
  const outs = ctx.outputs || [];
  const outName = Object.fromEntries(outs.map((o) => [o.id, o.name || ""]));
  const known = new Set(outs.map((o) => o.id));
  const lb = row.attrs?.type === "loadBalance";
  const verb = toks.length < 2 ? tr("acl.txTo") : lb ? tr("acl.txLb").replace("{t}", row.attrs?.lbtype || "5thash") : tr("acl.txDup");
  const marks = Object.entries(row.attrs || {}).filter(([k]) => k !== "type" && k !== "lbtype").map(([k, v]) => `${k}=${v}`).join(" ");
  return (
    <span className="acl-tx">
      <span className="acl-w acl-verb">{verb}</span>
      {toks.map((d, i) => (
        <span key={d} className="acl-tok dest">
          {known.has(d) && onEditOutput
            ? <button type="button" className="acl-tok-btn" title={tr("acl.editOutputTip")} onClick={stop(() => onEditOutput(d))}><code>{d}</code>{outName[d] && <span className="nm">{outName[d]}</span>}</button>
            : <code title={ctx.portDescs?.[d] || outName[d] || undefined}>{d}</code>}
          {/* the separator rides on the token before it, so the flex gap does not split it off */}
          {i < toks.length - 1 && <span className="acl-sep">{tr("acl.txSep")}</span>}
        </span>))}
      {marks && <span className="acl-marks dim" title={marks}> · {tr("acl.outAttrs").replace("{a}", marks)}</span>}
    </span>);
}

export default function AclEditor({ form, setForm, ctx = {}, tr, lang, canOperate, inst, module }) {
  const uid = useRef("acl" + Math.random().toString(36).slice(2, 7)).current;
  const portsList = uid + "-p";
  const tables = form.tables || [];
  const setTables = (fn) => setForm((f) => ({ ...f, tables: fn(f.tables || []) }));
  const patchTable = (ti, patch) => setTables((ts) => ts.map((t, i) => (i === ti ? { ...t, ...patch } : t)));
  const setRules = (ti, fn) => setTables((ts) => ts.map((t, i) => (i === ti ? { ...t, rules: fn(t.rules) } : t)));
  /* Which tables are open, by position (2.355.0; the user: ACL 規則表 入口跟入口之間有點
     不是很清楚 另外也請提供展開跟收合 讓user可以比較快找到想編輯的入口). One table opens by
     itself; several start folded, so the ingresses read as a list; 全部展開 /
     全部收合 above them. The row of ingress buttons that opened one and scrolled
     to it went in 2.357.0 (the user: ACL規則表 前面入口快捷按鈕拿掉). A view, not an
     edit: undo does not touch it. */
  const [open, setOpen] = useState(() => new Set(tables.length <= 1 ? tables.map((_, i) => i) : []));
  const toggle = (ti) => setOpen((s) => { const n = new Set(s); if (n.has(ti)) n.delete(ti); else n.add(ti); return n; });
  const scrollTo = (ti) => setTimeout(() => document.getElementById(`${uid}-t${ti}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  /* a table dragged from one place to another (2.363.0): the tables in the new
     order, and what is open, being edited or remembered goes with its table */
  const moveTableTo = (from, to) => {
    if (from === to) return;
    setTables((ts) => { const n = ts.slice(); const [t] = n.splice(from, 1); n.splice(to, 0, t); return n; });
    const at = (i) => (i === from ? to : from < to && i > from && i <= to ? i - 1 : to < from && i >= to && i < from ? i + 1 : i);
    setOpen((s) => new Set([...s].map(at)));
    setHeadEdit((s) => new Set([...s].map(at)));
    headSnap.current = Object.fromEntries(Object.entries(headSnap.current).map(([k, v]) => [String(at(+k)), v]));
    setEditing((k) => { if (k == null) return k; const [a, b] = String(k).split(":"); return `${at(+a)}:${b}`; });
  };
  const delTable = (ti) => {
    setTables((ts) => ts.filter((_, j) => j !== ti));
    setEditing(null); setHeadEdit(new Set()); headSnap.current = {};
    setOpen((s) => new Set([...s].filter((i) => i !== ti).map((i) => (i > ti ? i - 1 : i))));
  };
  const addTable = () => { const ni = tables.length; setTables((ts) => [...ts, aclEmptyTable()]); setOpen((s) => new Set(s).add(ni)); setEditing(null); headSnap.current[ni] = { in: "", name: "" }; setHeadEdit((x) => new Set(x).add(ni)); scrollTo(ni); };

  /* The one row being edited ("ti:ri", the default row "ti:rest") and the
     tables whose header is being edited (2.361.0). Views, not edits: undo does
     not touch them. A row closes with its ✓, Esc, or a click anywhere outside
     it (a filter or output window aside). The table's ⋯ menu (up, down,
     remove) went in 2.363.0 (the user: 表也支援拖拉更新順序 右邊...按鈕拿掉):
     a table is dragged by its grip, and removed by the ✕ its header shows. */
  const [editing, setEditing] = useState(null);
  const [headEdit, setHeadEdit] = useState(() => new Set());
  const rowKey = (ti, ri) => `${ti}:${ri}`;
  // a header open because its table had no ingress stays open once the first one is typed
  const keepHead = (ti) => setHeadEdit((x) => (x.has(ti) ? x : new Set(x).add(ti)));
  /* A header opened for editing remembers what it said (headSnap) and closes by
     itself on a click anywhere else, or Esc, as long as nothing in it changed --
     no ingress or name edited, nothing typed and not yet a tag (2.362.0; the
     user: 入口修改 如果沒有變動 點及其他地方就收起來). One that was changed stays
     open until its ✓; a table with no ingress keeps its inputs anyway. */
  const headSnap = useRef({});
  const latest = useRef(null);
  latest.current = tables;
  const openHead = (ti) => { const t = tables[ti]; headSnap.current[ti] = { in: t.in, name: t.name }; setHeadEdit((x) => new Set(x).add(ti)); };
  const closeHead = (ti) => setHeadEdit((x) => { const n = new Set(x); n.delete(ti); return n; });
  useEffect(() => {
    if (editing == null && headEdit.size === 0) return undefined;
    // the headers (other than the one clicked in) that can close: unchanged since opened
    const idleHeads = (el) => [...headEdit].filter((ti) => {
      const head = document.getElementById(`${uid}-t${ti}`)?.querySelector(".acl-table-head");
      if (!head || (el && head.contains(el))) return false;
      const t = latest.current?.[ti], snap = headSnap.current[ti];
      if (!t || !t.in || !snap || snap.in !== t.in || snap.name !== t.name) return false;
      return !head.querySelector(".acl-in input")?.value?.trim();
    });
    const dropHeads = (list) => { if (list.length) setHeadEdit((x) => { const n = new Set(x); list.forEach((i) => n.delete(i)); return n; }); };
    const onDown = (e) => {
      const el = e.target;
      if (!(el instanceof Element) || el.closest(".modal-scrim")) return;
      if (editing != null && !el.closest("tr.editing") && !el.closest(".topbar-undo")) setEditing(null);
      if (headEdit.size && !el.closest(".topbar-undo")) dropHeads(idleHeads(el));
    };
    const onKey = (e) => { if (e.key === "Escape" && !document.querySelector(".modal-scrim")) { setEditing(null); dropHeads(idleHeads(null)); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [editing, headEdit]);

  /* A rule row is dragged by its grip (⠿, beside its number) to another place
     in its table (2.362.0; the user: 規則表支援用滑鼠拖曳更改順序), and a table by
     the grip in its header to another place among the tables (2.363.0): a line
     shows where it would land, the page scrolls near its top and bottom edges,
     the drop is one undo step, and what is open or being edited goes along.
     Pointer events rather than HTML drag and drop, so nothing turns into a drag
     image and a touch screen drags too. The default row stays last. */
  const [drag, setDrag] = useState(null);     // { kind: "row" | "table", ti, from, to }: to = the gap it would go into
  const dragRef = useRef(null);
  const moveRowTo = (ti, from, to) => {
    setRules(ti, (rs) => { const nn = rs.slice(); const [r] = nn.splice(from, 1); nn.splice(to, 0, r); return nn; });
    setEditing((k) => {
      if (k == null) return k;
      const [a, b] = String(k).split(":");
      if (+a !== ti || b === "rest") return k;
      const i = +b;
      if (i === from) return rowKey(ti, to);
      if (from < to && i > from && i <= to) return rowKey(ti, i - 1);
      if (to < from && i >= to && i < from) return rowKey(ti, i + 1);
      return k;
    });
  };
  const startDrag = (e, kind, ti, from) => {
    if (e.button !== 0 || !canOperate) return;
    e.preventDefault(); e.stopPropagation();
    const box = e.currentTarget.closest(kind === "row" ? "tbody" : ".acl-editor");
    let sc = box?.parentElement;
    while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    dragRef.current = { kind, ti, from, to: from, box, sc: sc === document.body ? null : sc, y0: e.clientY, y: e.clientY, moved: false };
    setDrag({ kind, ti, from, to: from });
  };
  const dragging = drag != null;
  useEffect(() => {
    if (!dragging) return undefined;
    const d = dragRef.current;
    const gap = (y) => {
      const els = d.kind === "row" ? [...(d.box?.children || [])] : [...(d.box?.querySelectorAll(":scope > .acl-table") || [])];
      for (let i = 0; i < els.length; i++) { const b = els[i].getBoundingClientRect(); if (y < b.top + b.height / 2) return i; }
      return els.length;
    };
    const follow = () => { const to = gap(d.y); if (to !== d.to) { d.to = to; setDrag((x) => (x ? { ...x, to } : x)); } };
    const onMove = (e) => { d.y = e.clientY; if (Math.abs(d.y - d.y0) > 3) d.moved = true; follow(); };
    // near the scroll area's edges the page moves under the pointer, faster the closer it is
    const tick = setInterval(() => {
      if (!d.sc || !d.moved) return;
      const b = d.sc.getBoundingClientRect(), edge = 56;
      const v = d.y < b.top + edge ? d.y - (b.top + edge) : d.y > b.bottom - edge ? d.y - (b.bottom - edge) : 0;
      if (v) { d.sc.scrollTop += Math.max(-28, Math.min(28, Math.round(v / 2))); follow(); }
    }, 30);
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    const onUp = () => {
      dragRef.current = null;
      setDrag(null);
      // the click that ends a drag must not open the row it ends over
      if (d.moved) { document.addEventListener("click", swallow, true); setTimeout(() => document.removeEventListener("click", swallow, true), 0); }
      if (d.moved && d.to !== d.from && d.to !== d.from + 1) {
        const to = d.to > d.from ? d.to - 1 : d.to;
        if (d.kind === "row") moveRowTo(d.ti, d.from, to); else moveTableTo(d.from, to);
      }
    };
    const onCancel = () => { dragRef.current = null; setDrag(null); };
    const onKey = (e) => { if (e.key === "Escape") onCancel(); };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    document.addEventListener("keydown", onKey);
    document.body.classList.add("acl-dragging");
    return () => {
      clearInterval(tick);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("acl-dragging");
    };
  }, [dragging]);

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
  // the chains tab compiles here (2.375.0): which rows are never reached, at once, nothing asked of the device
  const local = useMemo(() => (ctx.check ? ctx.check(form) : null), [form, ctx.check]);
  useEffect(() => {
    if (local || !canOperate || missing.length) { setLive(null); return; }
    let gone = false;
    setLive((l) => ({ ...(l || {}), loading: true }));
    const h = setTimeout(async () => {
      try {
        const data = await postJson("/grism/task/preview_module", { type: module.type, id: inst?.id, params: aclParams(form), mode: "replace", filename: ctx.file || "run.xml", ...(base ? { base } : {}) });
        if (!gone) setLive({ data });
      } catch (e) { if (!gone) setLive({ err: e.message }); }
    }, 700);
    return () => { gone = true; clearTimeout(h); };
  }, [key, canOperate]);
  const detail = local?.tables || live?.data?.detail?.tables || [];
  const problems = live?.data?.validate?.problems || [];
  const warnings = (live?.data?.warnings || []).filter((w) => !/field catalogue/.test(w));

  // the rows no packet reaches (aclRowWarnings), worked out here for the tables as they stand
  const warned = useMemo(() => (form.tables || []).map((t) => {
    const w = aclRowWarnings(t.rules), of = {};
    const texts = w.list.map((x) => { const s = aclWarningText(x, w.rows, tr); x.rows.forEach((i) => { of[i] = of[i] ? of[i] + "\n" + s : s; }); return s; });
    return { texts, of, dead: w.dead };
  }), [form.tables, tr]);
  const named = (text) => aclNameTables(text, tables, lang);   // the device's "table N" as the table's ingress
  const portOptions = (ctx.ports || []).map((p) => ({ value: p, label: ctx.portDescs?.[p] ? `${p} ${ctx.portDescs[p]}` : p }));
  return (
    <div className="acl-editor">
      {inst?.derived && <p className="set-hint warn">{tr("mod.derived")}</p>}
      <datalist id={portsList}>{portOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</datalist>
      {tables.length === 0 && <p className="set-hint dim">{tr("acl.empty")}</p>}
      {tables.length > 1 && (
        <div className="acl-toolbar">
          <span className="acl-fold-all">
            <button type="button" className="copy-btn" disabled={open.size === tables.length} onClick={() => setOpen(new Set(tables.map((_, i) => i)))}>{tr("ov.expandAll")}</button>
            <button type="button" className="copy-btn" disabled={open.size === 0} onClick={() => setOpen(new Set())}>{tr("ov.collapseAll")}</button>
          </span>
        </div>)}
      {tables.map((t, ti) => {
        const rules = t.rules;
        const last = rules.length - 1;      // the default row
        const wn = warned[ti];
        const dead = new Set([...(detail[ti]?.unreachable || []), ...wn.dead]);
        const inAttrs = Object.entries(t.in_attrs || {}).map(([k, v]) => `${k}=${v}`).join(" ");
        const n = rules.filter((r) => r.conds.length || r.out).length;
        const setRow = (ri, r) => setRules(ti, (rs) => rs.map((x, j) => (j === ri ? r : x)));
        const delRow = (ri) => {
          setRules(ti, (rs) => rs.filter((_, j) => j !== ri));
          setEditing((k) => { const [a, b] = String(k).split(":"); if (+a !== ti || b === "rest") return k; return +b === ri ? null : +b > ri ? rowKey(ti, +b - 1) : k; });
        };
        const insRow = (ri) => { setRules(ti, (rs) => [...rs.slice(0, ri), aclEmptyRow(), ...rs.slice(ri)]); setEditing(rowKey(ti, ri)); };
        const isOpen = open.has(ti);
        const deadN = dead.size;
        // the header's inputs show while it is being edited, and for a table with no ingress yet
        const hEd = canOperate && isOpen && (headEdit.has(ti) || !t.in);
        const steps = detail[ti] ? tr("acl.steps").replace("{n}", String(detail[ti].steps)) : "";
        const rowProps = (k, extra) => {
          const on = canOperate && editing === k;
          return { on, className: (extra || "") + (on ? " editing" : canOperate ? " readrow" : ""),
            onClick: !on && canOperate ? () => setEditing(k) : undefined };
        };
        // ↑ ↓ went in 2.365.0: a row moves by its grip (the user: 條件右邊的上下移可以拿掉)
        const rowBtns = (ri) => (<>
          <button className="icon-btn" title={tr("acl.rowIns")} onClick={stop(() => insRow(ri + 1))}>＋</button>
          <button className="icon-btn" title={tr("mod.rowDel")} onClick={stop(() => delRow(ri))}>✕</button>
        </>);
        // while a table is dragged: the line where it would land, the table itself dimmed
        const tg = drag && drag.kind === "table" ? drag : null;
        const tLands = tg && tg.to !== tg.from && tg.to !== tg.from + 1;
        const tDrop = !tg ? "" : (tLands && tg.to === ti ? " drop-before" : tLands && tg.to === tables.length && ti === tables.length - 1 ? " drop-after" : "") + (tg.from === ti ? " dragging" : "");
        return (
          <div className={"acl-table" + (isOpen ? "" : " folded") + tDrop} key={ti} id={`${uid}-t${ti}`}>
            {/* the header line folds and opens its table from anywhere but its controls,
                and the ingress and name, which edit them (2.366.0; the user: 表點擊其他地方
                也可以收合); while the inputs show, only the caret folds */}
            <div className={"acl-table-head" + (hEd ? "" : " toggles")} title={hEd ? undefined : tr(isOpen ? "acl.fold" : "acl.unfold")}
              onClick={(e) => { if (hEd || e.target.closest("button, input, .acl-grip, .taglist, .acl-sum.editable")) return; toggle(ti); }}>
              {canOperate && tables.length > 1 && (
                <span className="acl-grip acl-tgrip" title={tr("acl.dragTableTip")} aria-hidden="true"
                  onPointerDown={(e) => startDrag(e, "table", ti, ti)} onClick={(e) => e.stopPropagation()}>⠿</span>)}
              <button type="button" className="acl-fold" aria-expanded={isOpen} title={tr(isOpen ? "acl.fold" : "acl.unfold")} onClick={() => toggle(ti)}>{isOpen ? "▾" : "▸"}</button>
              {hEd ? (<>
                <span className="acl-lbl">{tr("acl.ingress")}</span>
                <div className="acl-in"><Tags value={t.in} onChange={(v) => { patchTable(ti, { in: v }); keepHead(ti); }} placeholder={tr("acl.ingressPh")} listId={portsList} tr={tr} title={tr("acl.ingressTip")} /></div>
                <input className="acl-name" value={t.name} placeholder={tr("acl.namePh")} maxLength={60} onChange={(e) => { patchTable(ti, { name: e.target.value }); keepHead(ti); }} />
                {t.in && <button type="button" className="icon-btn acl-ok" title={tr("acl.headDone")} onClick={() => closeHead(ti)}>✓</button>}
              </>) : (
                /* folded: a click anywhere on the line opens the table; open: a click on the
                   ingress and the name (only they, not the whole line: 2.365.0, the user:
                   編輯入口跟名稱 可以不用整列都可以按) edits them */
                <span className={"acl-sum" + (isOpen && canOperate ? " editable" : "")} title={isOpen && canOperate ? tr("acl.headEditTip") : undefined}
                  onClick={isOpen && canOperate ? () => openHead(ti) : undefined}>
                  <span className="acl-lbl">{tr("acl.ingress")}</span>
                  <b className="acl-in-text">{t.in || tr("acl.noIngress")}</b>
                  {t.name ? <span className="acl-name-text">{t.name}</span> : (isOpen && canOperate && <span className="acl-name-text unnamed">{tr("acl.unnamed")}</span>)}
                  {isOpen && canOperate && <span className="acl-pen" aria-hidden="true">✎</span>}
                </span>)}
              <span className="acl-count" title={steps || undefined}>{n} {tr("acl.rules")}
                {deadN > 0 && <span className="acl-dead-n" title={wn.texts.join("\n") || undefined}> · {wn.texts.length > 0 && "⚠ "}{tr("acl.deadN").replace("{n}", String(deadN))}</span>}</span>
              {canOperate && (
                <span className="acl-tbtns">
                  <button type="button" className="icon-btn acl-tdel" title={tr("acl.tableDel")} onClick={() => delTable(ti)}>✕</button>
                </span>)}
            </div>
            {isOpen && (<>
            {t._derived && <p className="set-hint warn acl-derived">{tr("acl.derivedTable")}</p>}
            {detail[ti]?.tooBig && <p className="set-hint err">{tr("acl.tooBig")}</p>}
            {inAttrs && <p className="set-hint dim acl-pre">{tr("acl.pre")}: {tr("acl.inAttrs").replace("{a}", inAttrs)}</p>}
            <table className="acl-rules">
              <thead><tr><th className="n">#</th><th>{tr("ov.col.cond")}</th><th className="act">{tr("ov.col.act")}</th><th className="note">{tr("ov.col.note")}</th><th className="btns" /></tr></thead>
              <tbody>
                {rules.slice(0, last).map((r, ri) => {
                  const rp = rowProps(rowKey(ti, ri), dead.has(ri) ? "dead" : "");
                  // while a row of this table is dragged: the line where it would land, the row itself dimmed
                  const dg = drag && drag.kind === "row" && drag.ti === ti ? drag : null;
                  const lands = dg && dg.to !== dg.from && dg.to !== dg.from + 1;
                  const dropCls = !dg ? "" : (lands && dg.to === ri ? " drop-before" : lands && dg.to === last && ri === last - 1 ? " drop-after" : "") + (dg.from === ri ? " dragging" : "");
                  return (
                  <tr key={ri} className={rp.className + dropCls} onClick={rp.onClick} title={wn.dead.includes(ri) ? wn.of[ri] : dead.has(ri) ? tr("acl.dead") : rp.onClick ? tr("acl.rowEditTip") : undefined}>
                    <td className="n">{canOperate && last > 1 && (
                      <span className="acl-grip" title={tr("acl.dragTip")} aria-hidden="true"
                        onPointerDown={(e) => startDrag(e, "row", ti, ri)} onClick={(e) => e.stopPropagation()}>⠿</span>)}{ri + 1}</td>
                    <td>{rp.on
                      ? <Conds row={r} onChange={(nr) => setRow(ri, nr)} ctx={ctx} tr={tr}
                          onEditFilter={canEditFilters ? openEdit : null} onNewFilter={canEditFilters && ctx.newFilter ? (gi) => newFilter(ti, ri, gi) : null} />
                      : <CondsText row={r} ctx={ctx} tr={tr} onEditFilter={canEditFilters ? openEdit : null} warn={wn.of[ri]} />}</td>
                    <td className="act">{rp.on
                      ? <Action row={r} onChange={(nr) => setRow(ri, nr)} ctx={ctx} tr={tr}
                          onEditOutput={canEditOutputs ? openOutEdit : null} onNewOutput={canEditOutputs && ctx.newOutput ? () => newOutput(ti, ri) : null} />
                      : <ActionText row={r} ctx={ctx} tr={tr} onEditOutput={canEditOutputs ? openOutEdit : null} />}</td>
                    <td className="note">{rp.on
                      ? <input value={aclRowNote(r)} placeholder={tr("acl.notePh")} title={tr("acl.noteTip")} maxLength={120} onChange={(e) => setRow(ri, aclSetRowNote(r, e.target.value))} />
                      : <span className="acl-note-text">{aclRowNote(r)}</span>}</td>
                    <td className="btns">
                      {canOperate && rowBtns(ri)}
                      {rp.on && <button className="icon-btn acl-ok" title={tr("acl.rowDone")} onClick={stop(() => setEditing(null))}>✓</button>}
                    </td>
                  </tr>);
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const rest = rules[last] || aclDefaultRow();
                  const rp = rowProps(rowKey(ti, "rest"), "acl-rest mod-row-fixed" + (dead.has(last) ? " dead" : ""));
                  return (
                    <tr className={rp.className} onClick={rp.onClick} title={wn.of[last] || (dead.has(last) ? tr("acl.dead") : tr("acl.restTip"))}>
                      <td className="n">—</td>
                      <td className="mod-tail-label">{tr("acl.rest")}{wn.of[last] && <span className="acl-warn-mark" aria-label={wn.of[last]}> ⚠</span>}</td>
                      <td className="act">{rp.on
                        ? <Action row={rest} onChange={(nr) => setRow(last, nr)} ctx={ctx} tr={tr}
                            onEditOutput={canEditOutputs ? openOutEdit : null} onNewOutput={canEditOutputs && ctx.newOutput ? () => newOutput(ti, last) : null} />
                        : <ActionText row={rest} ctx={ctx} tr={tr} onEditOutput={canEditOutputs ? openOutEdit : null} />}</td>
                      <td className="note">{rp.on
                        ? <input value={aclRowNote(rest)} placeholder={tr("acl.notePh")} maxLength={120} onChange={(e) => setRow(last, aclSetRowNote(rules[last], e.target.value))} />
                        : <span className="acl-note-text">{aclRowNote(rest)}</span>}</td>
                      <td className="btns">
                        <span className="acl-lock" title={tr("mod.tailTip")} aria-label={tr("mod.tailFixed")}>🔒</span>
                        {rp.on && <button className="icon-btn acl-ok" title={tr("acl.rowDone")} onClick={stop(() => setEditing(null))}>✓</button>}
                      </td>
                    </tr>);
                })()}
              </tfoot>
            </table>
            {/* under the rows, so that a warning coming or going moves no row */}
            {wn.texts.length > 0 && <ul className="acl-warns">{wn.texts.map((s) => <li key={s}>{s}</li>)}</ul>}
            <div className="add-row acl-add-row">
              <button className="add-btn" onClick={() => insRow(last)}>{tr("acl.rowAdd")}</button>
            </div>
            </>)}
          </div>);
      })}
      <div className="add-row">
        <button className="add-btn" onClick={addTable}>{tr("acl.tableAdd")}</button>
      </div>
      <div className="acl-live">
        {live?.loading && <p className="set-hint dim">{tr("acl.checking")}</p>}
        {live?.err && <p className="set-hint err">{tr("acl.problems")} {named(deviceMsg(live.err, lang))}</p>}
        {problems.length > 0 && <p className="set-hint err">{tr("acl.problems")} {problems.map((p) => named(deviceMsg((p.where ? p.where + ": " : "") + p.msg, lang))).join("; ")}</p>}
        {warnings.length > 0 && <p className="set-hint warn">{tr("acl.warnings")} {warnings.map((w) => named(deviceMsg(w, lang))).join("; ")}</p>}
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

/* ============================================================
   The chains of the open file as rule tables (2.375.0)

   The ACL is no longer a module bound to one file (the user, 2026-12-07:
   在切換run.xml <-> run1.xml 會出現ACL不見的狀況; 會建議在鏈結裡面切換ACL嗎?
   -> 好): the chains tab shows the open file's chains as their picture or as
   these tables, one per chain. The tables are read from the document every
   render (aclTableOfChain, cached per chain object so an untouched table keeps
   its identity), and an edit compiles the tables that changed back into their
   chains (aclChainOfTable) through the document's own setDoc -- undo, the
   unsaved-changes count and Export's submit are the document's.
   ============================================================ */
const tableCache = new WeakMap();
const tableOf = (c) => { let t = tableCache.get(c); if (!t) { t = aclTableOfChain(c); tableCache.set(c, t); } return t; };
const checkTables = (form) => ({ tables: (form.tables || []).map((t) => {
  try { const r = aclCompile(t.rules); return { unreachable: r.unreachable, steps: r.steps }; }
  catch { return { unreachable: [], steps: 0, tooBig: true }; }
}) });

export function ChainRules({ doc, setDoc, ctx = {}, tr, lang, canOperate }) {
  const [err, setErr] = useState("");
  const form = useMemo(() => ({ name: "", tables: (doc.chains || []).map(tableOf) }), [doc.chains]);
  const setForm = useCallback((fn) => {
    let failed = "";
    setDoc((d) => {
      const cur = { name: "", tables: (d.chains || []).map(tableOf) };
      const next = typeof fn === "function" ? fn(cur) : fn;
      if (!next || next.tables === cur.tables) return d;
      const byCid = new Map((d.chains || []).map((c) => [c.cid, c]));
      try {
        const chains = next.tables.map((tb) => {
          const prev = tb._cid != null ? byCid.get(tb._cid) : null;
          if (prev && tableOf(prev) === tb) return prev;           // untouched: the chain as it was
          const { chain } = aclChainOfTable(tb, prev);
          tableCache.set(chain, { ...tb, _cid: chain.cid, _derived: false });
          return chain;
        });
        return { ...d, chains };
      } catch (e) { failed = e.message === "acl.tooBig" ? tr("acl.tooBig") : String(e.message || e); return d; }
    });
    setErr(failed);
  }, [setDoc, tr]);
  const missing = aclMissing(form, tr);
  const c2 = useMemo(() => ({ ...ctx, check: checkTables }), [ctx]);
  return (
    <div className="chain-rules">
      {/* no file name here (the user: 規則表不需要把run.xml 寫出來): the load button names a list file */}
      <p className="set-hint dim chain-rules-lead">{tr("ch.rulesLead")}</p>
      {err && <p className="set-hint err">{err}</p>}
      {missing.length > 0 && <p className="set-hint warn">{tr("mod.missing")}:{missing.join(";")}</p>}
      <AclEditor form={form} setForm={setForm} ctx={c2} tr={tr} lang={lang} canOperate={canOperate} inst={null} module={{ type: "acl" }} />
    </div>);
}
