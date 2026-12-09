/* ============================================================
   Modules -- a feature as a few fields

   The device (pywww modules.py) owns the module catalogue, each module's form
   schema, and the run.xml blocks an instance turns into; this component only
   draws the form the schema describes and asks the device to apply or
   release. So a new module on the device needs nothing here.

   Two places show it:
   - Settings > Modules (mode "settings"): one card per module of the
     catalogue, there from the start, with an active / not-applied badge and
     two buttons, Apply and Release, each behind a confirm. Apply puts an
     empty instance on the device (kept there on one inert filter), which is
     what turns the pipeline page into the module's; Release takes it off.
     No field is set here.
   - Pipeline > MEC (mode "detail"): every instance's full form, the advanced
     fields (the cell / UE / SPID rules) included, applied in place after a
     confirm -- the apply that first configures an instance replaces the
     device's packet-processing configuration with the module's (the device
     keeps the old run.xml as a pre-submit snapshot, listed on the Export
     tab). The editor's own tabs stay beside it; the Raw XML button 2.285-
     2.287 had here (the running run.xml) went at the user's word (the Export
     tab shows the XML). Preview XML (2.292.0, the user's ask) is a different
     thing: what the device *would* write for the fields as they stand --
     preview_module, nothing written -- the module's elements, the whole
     candidate run.xml and the settings it would change, with the device's
     validation of it.

   Field types the schema may use: port, ip, cidr_list, text, int, bool, enum,
   table (columns of the same types, minus table). Labels come as {en, zh}.
   A field's `when: {key, value}` ties it to another field's choice (shown and
   required only then); `wide` gives it the whole row.
   ============================================================ */
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import AclEditor from "./AclModule.jsx";
import { aclFormFromParams, aclMissing, aclParams, deviceMsg, waitForDeviceApply } from "./grism-core.js";

const L = (d, lang) => (d && typeof d === "object" ? (d[lang === "zh-TW" ? "zh" : "en"] || d.en || "") : (d ?? ""));
/* a module may word a message its own way: "mod.<type>.<key>" when the
   dictionary has it, else the generic "mod.<key>" (the ACL module reads the
   chains in where the MEC module replaces the configuration) */
const trFor = (tr, type, key) => { const k = "mod." + type + "." + key; const v = tr(k); return v !== k ? v : tr("mod." + key); };
/* the module whose form is not drawn from the schema */
// toParams: the form as the device takes it (the ACL's empty condition groups left out, 2.370.0)
const CUSTOM = { acl: { editor: AclEditor, fromParams: aclFormFromParams, missing: aclMissing, toParams: aclParams } };
const paramsOf = (type, form) => (CUSTOM[type]?.toParams ? CUSTOM[type].toParams(form) : form);

async function getJson(path) {
  const r = await fetch(path, { credentials: "include" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function postJson(path, body) {
  const r = await fetch(path, { method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* a plain-text refusal */ }
  if (!r.ok) {
    const msg = data?.problems?.length ? data.problems.map((p) => (p.where ? p.where + ": " : "") + p.msg).join("; ") : (text || ("HTTP " + r.status));
    throw new Error(msg);
  }
  return data;
}

/* the form holds strings; the device parses lists and numbers itself */
const joinList = (v) => (Array.isArray(v) ? v.join(", ") : (v ?? ""));
/* a `list` field holds an array of strings (an older marker may hold a number or a comma string) */
const splitList = (t) => String(t ?? "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
const asList = (v) => (Array.isArray(v) ? v.map((x) => String(x)) : (v == null || v === "" ? [] : splitList(v)));
const isBlank = (v) => (Array.isArray(v) ? v.length === 0 : !String(v ?? "").trim());

/* Several values as tags: type one and press Enter (a comma, a space or
   leaving the field also adds it), x or Backspace removes; `suggestions`
   (values the device has seen) come as a datalist under the input. */
export function TagList({ value, onChange, placeholder, disabled, item, suggestions, listId, tr }) {
  const [draft, setDraft] = useState("");
  const vals = asList(value);
  const add = (text) => {
    const parts = splitList(text);
    if (parts.length) { const next = [...vals]; parts.forEach((x) => { if (!next.includes(x)) next.push(x); }); onChange(next); }
    setDraft("");
  };
  const remove = (i) => onChange(vals.filter((_, j) => j !== i));
  return (
    <div className={"taglist" + (disabled ? " off" : "")} onClick={(e) => { if (!disabled) e.currentTarget.querySelector("input")?.focus(); }}>
      {vals.map((v, i) => (
        <span key={v} className="tag" title={v}>{v}{!disabled && <button type="button" className="tag-x" title={tr("mod.tagRemove")} aria-label={tr("mod.tagRemove")} onClick={(e) => { e.stopPropagation(); remove(i); }}>×</button>}</span>))}
      <input className="tag-input" list={suggestions?.length ? listId : undefined} value={draft} disabled={disabled}
        placeholder={vals.length ? "" : (placeholder || "")} title={tr("mod.tagHint")} inputMode={item === "int" ? "numeric" : undefined}
        onChange={(e) => { const t = e.target.value; if (/[,;\s]/.test(t)) add(t); else setDraft(t); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } else if (e.key === "Backspace" && !draft && vals.length) remove(vals.length - 1); }}
        onBlur={() => add(draft)} />
      {suggestions?.length > 0 && <datalist id={listId}>{suggestions.map((sg) => <option key={sg.value} value={sg.value}>{sg.label}</option>)}</datalist>}
    </div>);
}

function emptyRow(columns) {
  const row = {};
  columns.forEach((c) => { row[c.key] = c.type === "bool" ? !!c.default : c.type === "list" ? [] : (c.default ?? ""); });
  return row;
}

function formFromParams(schema, params) {
  const form = {};
  schema.forEach((f) => {
    const v = params?.[f.key];
    if (f.type === "table") {
      form[f.key] = (Array.isArray(v) ? v : []).map((row) => {
        const r = {};
        f.columns.forEach((c) => { r[c.key] = c.type === "bool" ? !!row?.[c.key] : c.type === "list" ? asList(row?.[c.key]) : (row?.[c.key] == null ? (c.default ?? "") : (Array.isArray(row[c.key]) ? row[c.key].join(", ") : String(row[c.key]))); });
        return r;
      });
      // a table that must have a row starts with one, ready to fill in
      if (f.required && form[f.key].length === 0) form[f.key] = [emptyRow(f.columns)];
    } else if (f.type === "bool") form[f.key] = v == null ? !!f.default : !!v;
    else if (f.type === "list") form[f.key] = asList(v);
    else if (f.type === "cidr_list") form[f.key] = joinList(v);
    else form[f.key] = v == null ? (f.default ?? "") : String(v);
  });
  return form;
}

function Field({ f, value, onChange, lang, tr, dependent = false, suggest }) {
  const label = L(f.label, lang);
  const hint = L(f.hint, lang);
  let input;
  if (f.type === "port" || f.type === "enum") {
    input = (
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        {!f.required && f.default == null && <option value="">—</option>}
        {f.required && !value && <option value="">{tr("mod.pick")}</option>}
        {(f.options || []).map((o) => <option key={o.value} value={o.value}>{typeof o.label === "object" ? L(o.label, lang) : (o.label ?? o.value)}</option>)}
      </select>);
  } else if (f.type === "bool") {
    input = (
      <label className="set-check">
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {label}
      </label>);
    return <div className="set-field mod-field mod-field-bool">{input}{hint && <p className="set-hint">{hint}</p>}</div>;
  } else if (f.type === "int") {
    input = <input type="number" min={f.min} max={f.max} value={value ?? ""} placeholder={f.placeholder || ""} onChange={(e) => onChange(e.target.value)} />;
  } else if (f.type === "list") {
    input = <TagList value={value} onChange={onChange} placeholder={f.placeholder} item={f.item} suggestions={suggest?.[f.suggest]} listId={"dl-" + f.key} tr={tr} />;
  } else {
    input = <input value={value ?? ""} placeholder={f.placeholder || ""} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className={"set-field mod-field" + (f.type === "cidr_list" || f.wide ? " mod-field-wide" : "") + (dependent ? " mod-field-dep" : "")}>
      <span>{dependent && <span className="mod-dep-mark" aria-hidden="true">↳ </span>}{label}{f.required && <em className="mod-req"> *</em>}</span>
      {input}
      {hint && <p className="set-hint">{hint}</p>}
    </div>);
}

/* a column with `when: {key, value}` belongs to rows where that other column
   has the value (an edge port only to a break-out rule): elsewhere its cell is
   greyed out and not required */
const condOn = (w, row) => ("set" in w ? !isBlank(row?.[w.key]) === !!w.set : String(row?.[w.key] ?? "") === String(w.value));
const colOn = (c, row) => !c.when || (Array.isArray(c.when) ? c.when.every((w) => condOn(w, row)) : condOn(c.when, row));

/* a column's width class, by its type: the table is laid out fixed so that
   its columns keep their widths whatever is typed into them, and so that the
   MEC rules table with every advanced column open still fits a laptop's
   width (the user, 2026-11-20) -- lists of numbers, choices, ports and
   switches are narrow, the other columns share what is left */
const colCls = (c) => "mod-col-" + c.type + (c.type === "list" ? " mod-col-list-" + (c.item || "text") : "");

/* a hint may run to several lines */
const hintLines = (text, cls = "") => (text ? String(text).split("\n").filter((ln) => ln.trim()).map((ln, i) => <p key={i} className={"set-hint " + cls}>{ln}</p>) : null);
const blankCell = isBlank;

/* The cells of a table's fixed last row (schema `tail`): the columns before
   the first valued one merge into one cell holding the label, a valued column
   shows its value (an enum's option label), the unvalued columns after merge
   into one empty cell. The row is drawn, never edited. */
const optionLabel = (c, v, lang) => { const o = (c.options || []).find((x) => String(x.value) === String(v)); return o ? (typeof o.label === "object" ? L(o.label, lang) : (o.label ?? o.value)) : String(v); };
function tailCells(cols, tail, lang) {
  const vals = tail.values || {};
  const out = [];
  let run = 0, labelDone = false;
  const flush = (key) => { if (!run) return; out.push({ key, span: run, text: labelDone ? "" : L(tail.label, lang), label: !labelDone }); labelDone = true; run = 0; };
  cols.forEach((c) => {
    if (c.key in vals) { flush("pre-" + c.key); out.push({ key: c.key, span: 1, text: optionLabel(c, vals[c.key], lang), value: true }); }
    else run++;
  });
  flush("post");
  return out;
}

function TableField({ f, rows, onChange, lang, tr, suggest }) {
  const cols = f.columns || [];
  // the advanced columns (cells, SPID, edge-side hosts) start hidden, unless
  // a row already uses one
  const advCols = cols.filter((c) => c.advanced);
  // a row that uses an advanced column keeps them open: a value is never
  // folded out of sight (the user, 2026-11-19: 進階欄位有值就不能收起來)
  const advUsed = rows.some((row) => advCols.some((c) => !blankCell(row[c.key])));
  const [advOpened, setAdvOpened] = useState(advUsed);
  const showAdv = advOpened || advUsed;
  const shownCols = showAdv ? cols : cols.filter((c) => !c.advanced);
  const patch = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= rows.length) return; const n = rows.slice(); [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div className="mod-table-field">
      <div className="oattr-subhead">{L(f.label, lang)}</div>
      {hintLines(L(f.hint, lang))}
      {/* the advanced columns' switch sits right above the table it changes
          (the user, 2026-11-19: 進階欄位放在 table 附近), their explanation below it */}
      {advCols.length > 0 && (
        <div className="mod-table-tools">
          <button type="button" className="copy-btn mod-adv-toggle" aria-expanded={showAdv} disabled={advUsed}
            title={advUsed ? tr("mod.advColsKeep") : undefined} onClick={() => setAdvOpened((v) => !v)}>
            {showAdv ? "▾ " + tr("mod.advColsHide") : "▸ " + tr("mod.advCols")}</button>
        </div>)}
      {(rows.length > 0 || f.tail) && (
        <div className="al-table-wrap">
          <table className="al-table mod-table">
            <thead><tr><th className="mod-col-idx">#</th>{shownCols.map((c) => <th key={c.key} className={colCls(c) + (L(c.hint, lang) ? " mod-th-hint" : "")} title={L(c.hint, lang) || undefined}>{L(c.label, lang)}</th>)}<th className="mod-row-btns" /></tr></thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  <td className="dim">{i + 1}</td>
                  {shownCols.map((c) => { const on = colOn(c, row); return (
                    <td key={c.key} className={colCls(c) + (on ? "" : " mod-cell-off")}>
                      {c.type === "enum" || c.type === "port" ? (
                        <select value={row[c.key] ?? ""} disabled={!on} onChange={(e) => patch(i, c.key, e.target.value)}>
                          {/* an unset cell says so, rather than looking like the first option */}
                          {!row[c.key] && <option value="">{c.required && on ? tr("mod.pick") : "—"}</option>}
                          {(c.options || []).map((o) => <option key={o.value} value={o.value}>{typeof o.label === "object" ? L(o.label, lang) : (o.label ?? o.value)}</option>)}
                        </select>
                      ) : c.type === "list" ? (
                        <TagList value={row[c.key]} onChange={(v) => patch(i, c.key, v)} placeholder={c.placeholder} disabled={!on} item={c.item}
                          suggestions={suggest?.[c.suggest]} listId={"dl-" + f.key + "-" + c.key + "-" + i} tr={tr} />
                      ) : c.type === "bool" ? (
                        <input type="checkbox" checked={!!row[c.key]} disabled={!on} onChange={(e) => patch(i, c.key, e.target.checked)} />
                      ) : c.type === "int" ? (
                        <input className="al-host mod-num" type="number" min={c.min} max={c.max} value={row[c.key] ?? ""} disabled={!on} placeholder={on ? (c.placeholder || "") : ""} onChange={(e) => patch(i, c.key, e.target.value)} />
                      ) : (
                        <input className="al-host" value={row[c.key] ?? ""} disabled={!on} placeholder={on ? (c.placeholder || "") : ""} onChange={(e) => patch(i, c.key, e.target.value)} />
                      )}
                    </td>); })}
                  <td className="mod-row-btns">
                    <button className="icon-btn" title={tr("mod.rowUp")} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button className="icon-btn" title={tr("mod.rowDown")} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button className="icon-btn" title={tr("mod.rowDel")} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* the fixed last row: what matches no row above (the MEC rules
                table's "everything else -> to the core"), so the implicit
                default is in sight rather than guessed; it has no controls */}
            {f.tail && (
              <tfoot>
                <tr className="mod-row-fixed" title={L(f.tail.hint, lang) || tr("mod.tailTip")}>
                  <td className="dim">—</td>
                  {tailCells(shownCols, f.tail, lang).map((cell) => (
                    <td key={cell.key} colSpan={cell.span} className={cell.value ? "mod-tail-value" : (cell.label ? "mod-tail-label" : "")}>{cell.text}</td>))}
                  <td className="mod-row-btns"><span className="mod-tail-tag">{tr("mod.tailFixed")}</span></td>
                </tr>
              </tfoot>)}
          </table>
        </div>
      )}
      <div className="add-row">
        <button className="add-btn" disabled={f.max && rows.length >= f.max} onClick={() => onChange([...rows, emptyRow(cols)])}>{tr("mod.rowAdd")}</button>
      </div>
      {showAdv && hintLines(L(f.advanced_hint, lang), "mod-adv-hint")}
    </div>);
}

/* The form for one instance. `fields` says which of the schema's fields to
   show. Apply goes through the confirm the parent shows; Cancel puts the
   fields back to what the device holds; Preview XML asks the device what it
   would write for the fields as they stand and shows it, writing nothing. */
function ModuleForm({ module, inst, fields, lang, tr, canOperate, busy, notice, onApply, title, suggest, ctx }) {
  const custom = CUSTOM[module.type];
  const initial = () => (custom ? custom.fromParams(inst?.params || {}) : formFromParams(module.schema, inst?.params || {}));
  const [form, setFormRaw] = useState(initial);
  /* Undo / redo (2.355.0; the user: ACL那邊是否也可以有 undo/do): every change of
     the form is a step, as every change of the document is on the editor tabs;
     the bar's ↶ ↷ and Ctrl+Z / Ctrl+Shift+Z act on it where the page hands
     `ctx.onHistory` over (the ACL tab). A new form -- a load, an apply -- is a
     new mount and starts with no history. */
  const formRef = useRef(form);
  formRef.current = form;
  const hist = useRef({ past: [], future: [] });
  const [histLens, setHistLens] = useState({ u: 0, r: 0 });
  const syncHist = () => setHistLens({ u: hist.current.past.length, r: hist.current.future.length });
  const setForm = useCallback((updater) => {
    const prev = formRef.current;
    const next = typeof updater === "function" ? updater(prev) : updater;
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    const h = hist.current;
    h.past.push(prev);
    if (h.past.length > 200) h.past.shift();
    h.future = [];
    formRef.current = next;
    setFormRaw(next);
    syncHist();
  }, []);
  const undo = useCallback(() => {
    const h = hist.current; if (!h.past.length) return;
    h.future.push(formRef.current);
    const prev = h.past.pop();
    formRef.current = prev; setFormRaw(prev); syncHist();
  }, []);
  const redo = useCallback(() => {
    const h = hist.current; if (!h.future.length) return;
    h.past.push(formRef.current);
    const next = h.future.pop();
    formRef.current = next; setFormRaw(next); syncHist();
  }, []);
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const reset = () => setForm(initial());     // a step like any other: undo brings the edits back
  // the document's own unsubmitted changes count for a module that rides with it
  const docDirty = !!(custom && ctx?.docDirty);
  const formDirty = JSON.stringify(form) !== JSON.stringify(initial());
  const dirty = formDirty || docDirty;
  // tell the page what the bar's undo / redo act on, and whether a load would lose edits
  const onHistory = useRef(ctx?.onHistory);
  onHistory.current = ctx?.onHistory;
  useEffect(() => {
    onHistory.current?.({ key: inst?.id, undo, redo, canUndo: histLens.u > 0, canRedo: histLens.r > 0, formDirty });
  }, [histLens.u, histLens.r, formDirty, undo, redo, inst?.id]);
  useEffect(() => () => onHistory.current?.({ key: inst?.id, gone: true }), [inst?.id]);
  // the preview: null, { loading }, { data } (preview_module's answer) or { err }
  const [preview, setPreview] = useState(null);
  const [pvView, setPvView] = useState("xml");     // xml (the module's elements) | run (the whole run.xml) | args
  const [copied, setCopied] = useState(false);
  const doPreview = async () => {
    setPreview({ loading: true }); setPvView("xml"); setCopied(false);
    try {
      const data = await postJson("/grism/task/preview_module", { type: module.type, id: inst?.id, params: paramsOf(module.type, form), mode: "replace", filename: ctx?.file || "run.xml", ...(docDirty && ctx?.docXml ? { base: ctx.docXml } : {}) });
      setPreview({ data });
    } catch (e) { setPreview({ err: e.message }); }
  };
  const pv = preview?.data;
  const pvArgs = !!pv && (Object.keys(pv.args?.args || {}).length > 0 || Object.keys(pv.args?.["in-tunnels"] || {}).length > 0);
  const pvText = pv ? (pvView === "run" ? pv.run_xml : pvView === "args" ? (pvArgs ? pv.configset : "") : pv.xml) || "" : "";
  const copyPreview = async () => {
    try { await navigator.clipboard.writeText(pvText); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { /* no clipboard: the text is selectable */ }
  };
  const previewModal = preview && (
    <div className="modal-scrim mod-fixed" onClick={() => setPreview(null)}>
      <div className="modal mod-preview" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{tr("mod.previewTitle").replace("{name}", L(module.name, lang))}</div>
        {preview.loading && <p className="modal-body">{tr("mod.previewing")}</p>}
        {preview.err && <p className="set-hint err">{tr("mod.previewFailed")} {deviceMsg(preview.err, lang)}</p>}
        {pv && (<>
          <p className="modal-body">{tr("mod.previewNote")}{pv.replaced_config ? " " + tr("mod.previewReplaces") : ""}</p>
          {pv.validate && pv.validate.valid === false && (
            <p className="set-hint err">{tr("mod.previewInvalid")} {(pv.validate.problems || []).map((p) => deviceMsg((p.where ? p.where + ": " : "") + p.msg, lang)).join("; ")}</p>)}
          {pv.warnings?.length > 0 && <p className="set-hint warn">{tr("mod.previewWarn")} {pv.warnings.map((w) => deviceMsg(w, lang)).join("; ")}</p>}
          <div className="mod-pv-tabs">
            <button className={"copy-btn" + (pvView === "xml" ? " on" : "")} onClick={() => setPvView("xml")}>{tr("mod.previewBlock")}</button>
            <button className={"copy-btn" + (pvView === "run" ? " on" : "")} onClick={() => setPvView("run")}>{tr("mod.previewRun")}</button>
            <button className={"copy-btn" + (pvView === "args" ? " on" : "")} onClick={() => setPvView("args")}>{tr("mod.previewArgs")}</button>
          </div>
          {pvView === "args" && !pvArgs
            ? <p className="set-hint dim mod-xml-empty">{tr("mod.previewNoArgs")}</p>
            : <pre className="mod-xml">{pvText}</pre>}
        </>)}
        <div className="mod-pv-actions">
          <button className="copy-btn" disabled={!pvText} onClick={copyPreview}>{copied ? tr("mod.copied") : tr("mod.copy")}</button>
          <button className="sys-refresh" onClick={() => setPreview(null)}>{tr("mod.close")}</button>
        </div>
      </div>
    </div>);
  // a field with `when` belongs to another field's choice: shown, and required,
  // only while that field has the value
  const shown = (f) => !f.when || (Array.isArray(f.when) ? f.when.every((w) => condOn(w, form)) : condOn(f.when, form));
  const visible = fields.filter(shown);
  // a required field is empty; a table is missing when it must have a row and
  // has none, or when any row leaves a required column empty
  const blank = isBlank;
  // what is missing: the generic form's required fields by label, a custom
  // editor's own list of words
  const missing = custom ? custom.missing(form, tr) : visible.filter((f) => (f.type === "table"
    ? ((f.required && (form[f.key] || []).length === 0)
      || (form[f.key] || []).some((row) => (f.columns || []).some((c) => c.required && colOn(c, row) && blank(row[c.key]))))
    : (f.required && blank(form[f.key])))).map((f) => L(f.label, lang));
  // the advanced fields fold away, unless one of them is set off its default
  const isAdv = (f) => f.group === "advanced";
  const advUsed = (f) => { const v = form[f.key]; if (f.type === "bool") return !!v !== !!f.default; if (f.type === "table") return (v || []).length > 0; return !blank(v) && String(v) !== String(f.default ?? ""); };
  const advFields = visible.filter(isAdv);
  const advInUse = advFields.some(advUsed);          // set off its default: stays open
  const [advOpened, setAdvOpened] = useState(advInUse);
  const showAdvFields = advOpened || advInUse;
  // the fields in the schema's order; a table takes a row of its own between
  // the grids of plain fields, so it sits where the schema puts it
  const segmentsOf = (list) => {
    const segs = [];
    list.forEach((f) => {
      if (f.type === "table") segs.push({ table: f });
      else if (segs.length && segs[segs.length - 1].fields) segs[segs.length - 1].fields.push(f);
      else segs.push({ fields: [f] });
    });
    return segs;
  };
  const renderSegments = (segs) => segs.map((s, i) => (s.table
    ? <TableField key={s.table.key} f={s.table} rows={form[s.table.key] || []} onChange={(v) => setField(s.table.key, v)} lang={lang} tr={tr} suggest={suggest} />
    : <div key={"g" + i} className="mod-form">
      {s.fields.map((f) => (
        <Field key={f.key} f={f} value={form[f.key]} onChange={(v) => setField(f.key, v)} lang={lang} tr={tr}
          dependent={!!f.when} suggest={suggest} />
      ))}
    </div>));
  const Editor = custom?.editor;
  return (
    <section className="sys-card wide mod-form-card mod-card">
      {title}
      {Editor
        ? <Editor form={form} setForm={setForm} ctx={ctx || {}} tr={tr} lang={lang} canOperate={canOperate} inst={inst} module={module} />
        : renderSegments(segmentsOf(visible.filter((f) => !isAdv(f))))}
      {!Editor && advFields.length > 0 && (
        <div className="mod-adv-section">
          <button type="button" className="copy-btn mod-adv-toggle" aria-expanded={showAdvFields} disabled={advInUse}
            title={advInUse ? tr("mod.advFieldsKeep") : undefined} onClick={() => setAdvOpened((v) => !v)}>
            {showAdvFields ? "▾ " + tr("mod.advFieldsHide") : "▸ " + tr("mod.advFields")}</button>
          {showAdvFields && renderSegments(segmentsOf(advFields))}
        </div>)}
      {notice &&<p className={"set-hint " + (notice.kind === "ok" ? "ok" : "err")}>{notice.msg}</p>}
      {docDirty && <p className="set-hint warn">{tr("mod.docDirty")}</p>}
      {missing.length > 0 && <p className="set-hint dim">{tr("mod.missing")}: {missing.join(", ")}</p>}
      <div className="set-actions">
        <button className="copy-btn mod-preview-btn" disabled={!canOperate || busy != null || !!preview?.loading} onClick={doPreview}>{preview?.loading ? tr("mod.previewing") : tr("mod.previewXml")}</button>
        <button className="copy-btn" disabled={busy != null || !dirty} onClick={reset}>{tr("mod.cancel")}</button>
        <button className="sys-refresh" disabled={!canOperate || busy != null || missing.length > 0} onClick={() => onApply(form)}>{busy === "apply" ? tr("mod.applying") : tr("mod.apply")}</button>
      </div>
      {previewModal}
    </section>);
}

export default function ModulesTab({ loggedIn, canOperate: canOperateIn = false, t, lang = "en", onDeviceChanged, mode = "settings", moduleType = "mec", ctx: ctxIn, reloadSeq = 0, active = true, file = "run.xml" }) {
  const tr = t || ((k) => k);
  /* The configuration file the modules are read from and applied to: the one
     open in the editor, run.xml or run1..run15.xml (2.368.0, the user: 開runN.xml
     一樣要支援模組). It rides on every call, and the forms reach it through ctx. */
  const ctx = useMemo(() => ({ ...(ctxIn || {}), file }), [ctxIn, file]);
  const [handwrittenChains, setHandwrittenChains] = useState(0); // chains outside the modules: what the ACL module's apply reads in
  /* An apply goes the way the Export tab's submit does (the user, 2026-12-03:
     套用的話要比照匯出到裝置 有還原跟等待的畫面): the screen is locked behind an
     overlay while the device loads the configuration, and the confirm offers
     the hold -- the device rolls the submit back by itself unless it is
     confirmed in time, with the same banner to confirm or roll back now.
     The pending state is the device's (get_pending_submit), so a submit made
     elsewhere shows here too. */
  const [applying, setApplying] = useState({ active: false, msg: "" });
  const [hold, setHold] = useState(false);
  const [holdSecs, setHoldSecs] = useState(60);
  const [pending, setPending] = useState(null);
  const [pendingMsg, setPendingMsg] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);   // a custom module's longer explanation (2.361.0)
  const refreshPending = useCallback(async () => {
    try { const r = await fetch("/grism/task/get_pending_submit", { credentials: "include" }); if (!r.ok) return; const p = await r.json(); setPending(p.pending ? p : null); } catch { /* the next poll tells */ }
  }, []);
  useEffect(() => {
    // a page kept mounted behind another tab (`active` false) does not poll
    if (!loggedIn || mode !== "detail" || !active) return undefined;
    refreshPending();
    const id = setInterval(refreshPending, pending ? 2000 : 5000);
    return () => clearInterval(id);
  }, [loggedIn, mode, pending, refreshPending, active]);
  const waitApplied = async (restarts = false) => {
    setApplying({ active: true, msg: tr("ex.applying") });
    const warn = await waitForDeviceApply((m) => setApplying({ active: true, msg: deviceMsg(m, lang) }), restarts ? { maxFails: 40, timeoutMs: 150000 } : {});
    setApplying({ active: false, msg: "" });
    return warn;
  };
  const [catalogue, setCatalogue] = useState(null);     // [{type, name, description, schema, version}]
  const [instances, setInstances] = useState([]);
  const [listState, setListState] = useState("idle");  // idle | loading | ok | error
  const [busy, setBusy] = useState(null);               // "apply" | "release"
  const [notice, setNotice] = useState(null);           // { type, kind: ok|err, msg }
  const [confirm, setConfirm] = useState(null);         // { kind: apply|release, type, id, form, name, update }
  const [sessions, setSessions] = useState(null);       // MEC table fill, where a MEC instance exists
  const [formKey, setFormKey] = useState(0);            // remounts the forms after an apply or release
  const [handwritten, setHandwritten] = useState(false); // run.xml still holds configuration outside the modules
  const [suggest, setSuggest] = useState({});             // values the device has seen, for the list columns that name a source
  /* A pywww before 1.50.41 / 1.48.46 ignores `filename` and answers for
     run.xml: with another file open, nothing is shown or applied there --
     an apply would land in run.xml while the page said run1.xml. */
  const [fileUnsupported, setFileUnsupported] = useState(false);
  const canOperate = canOperateIn && !fileUnsupported;
  const timer = useRef(null);

  /* an apply or release hands run.xml to the device's watcher, which moves it
     into place within a second or two: read the list now, and again after */
  const reloadSoon = useCallback((fn) => { [0, 2500, 6000].forEach((ms) => setTimeout(fn, ms)); }, []);
  const load = useCallback(async () => {
    setListState("loading");
    try {
      const [cat, inst] = await Promise.all([getJson("/grism/task/get_modules"), getJson("/grism/task/get_module_instances?filename=" + encodeURIComponent(file))]);
      // the ACL is the chains tab's rules view since 2.375.0: no module card, no instance tab
      setCatalogue((cat.modules || []).filter((m) => m.type !== "acl"));
      const unsupported = file !== "run.xml" && inst.filename !== file;
      setFileUnsupported(unsupported);
      setInstances(unsupported ? [] : inst.instances || []);
      setHandwritten(!!inst.handwritten);
      setHandwrittenChains(Number(inst.handwritten_chains) || 0);
      setListState("ok");
    } catch { setListState("error"); }
  }, [file]);
  useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);
  // another file opened: its instances, and every form afresh from them
  const seenFile = useRef(file);
  useEffect(() => {
    if (seenFile.current === file) return;
    seenFile.current = file;
    setNotice(null); setFormKey((k) => k + 1);
  }, [file]);
  /* 載入裝置設定 (2.355.0): the bar's load from the device reads the instances
     again and starts every form afresh from what the device holds -- the edits
     not applied go, as the document's do (the page asked first). */
  const seenSeq = useRef(reloadSeq);
  useEffect(() => {
    if (seenSeq.current === reloadSeq) return;
    seenSeq.current = reloadSeq;
    if (loggedIn) { load(); setFormKey((k) => k + 1); }
  }, [reloadSeq, loggedIn, load]);

  // a live figure: the MEC table's fill where a MEC instance exists -- once
  // every ten seconds while the page is open (the ports' link chips went at
  // the user's word, 2026-12-03, and their poll with them)
  useEffect(() => {
    if (!active) return undefined;
    if (!loggedIn || !instances.some((i) => i.type === "mec")) { setSessions(null); return undefined; }
    const tick = async () => {
      try { const d = await getJson("/grism/task/get_s1ap_items?offset=0&limit=1"); const c = d.s1ap_items_count; setSessions(Array.isArray(c) ? c.map((x) => Number(x).toLocaleString()).join(" / ") : (c == null ? null : String(c))); }
      catch { setSessions(null); }
    };
    tick();
    timer.current = setInterval(tick, 10000);
    return () => clearInterval(timer.current);
  }, [loggedIn, instances, active]);

  // the cells and SPIDs the MEC table holds now, offered under the matching
  // columns (schema `suggest`: mec_cells / mec_spids); one page of the table
  // every 30 s while the detail page is open
  useEffect(() => {
    if (!loggedIn || mode !== "detail" || !active || !instances.some((i) => i.type === "mec")) return undefined;
    let gone = false;
    const pull = async () => {
      try {
        const d = await getJson("/grism/task/get_s1ap_items?offset=0&limit=1000");
        const count = (key) => { const m = new Map(); (d.s1ap_items || []).forEach((it) => { const v = it?.[key]; if (v == null || v === "" || Number(v) === 0) return; m.set(String(v), (m.get(String(v)) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, label: `${value} · ${n} UE` })); };
        if (!gone) setSuggest({ mec_cells: count("cellid"), mec_spids: count("spid") });
      } catch { /* keep the last */ }
    };
    pull();
    const h = setInterval(pull, 30000);
    return () => { gone = true; clearInterval(h); };
  }, [loggedIn, mode, instances, active]);

  const moduleOf = (type) => (catalogue || []).find((m) => m.type === type);
  const noticeFor = (type) => (notice && notice.type === type ? notice : null);

  const doApply = async (type, id, form) => {
    setBusy("apply"); setNotice(null);
    try {
      // a module edited beside the document (the ACL tables name its filters)
      // carries the document's unsubmitted changes as the apply's base
      const carryDoc = !!(CUSTOM[type] && ctx?.docDirty && ctx?.docXml);
      const secs = hold ? Math.min(3600, Math.max(10, Number(holdSecs) || 60)) : 0;
      const r = await postJson("/grism/task/apply_module", { type, id, params: paramsOf(type, form), mode: "replace", filename: file, ...(carryDoc ? { base: ctx.docXml } : {}), ...(secs ? { confirm: secs } : {}) });
      const argsChanged = r.args && (Object.keys(r.args.args || {}).length || Object.keys(r.args["in-tunnels"] || {}).length);
      // the device applies it now: the screen waits for it, as the Export tab does
      // (a settings change -- the MEC module's -- restarts the engine on ARM64, hence the patience)
      const warn = await waitApplied(!!argsChanged);
      if (secs) refreshPending();
      // no "applied, the device reloads" line: the overlay has just waited for that (the
      // user, 2026-12-03); what is left to say is a settings change, a snapshot or a note
      const parts = [warn ? deviceMsg(warn, lang) : "", argsChanged ? tr("mod.appliedArgs") : "", r.snapshot ? tr("mod.appliedSnapshot") : "",
        ...(r.warnings || []).filter((w) => !/field catalogue/.test(w)).map((w) => deviceMsg(w, lang))].filter(Boolean);
      setNotice(parts.length ? { type, kind: warn ? "err" : "ok", msg: parts.join(" ") } : null);
      setFormKey((k) => k + 1);
      load(); reloadSoon(load);
      if (onDeviceChanged) onDeviceChanged({ carriedDoc: carryDoc });
    } catch (e) { setNotice({ type, kind: "err", msg: deviceMsg(e.message, lang) }); }
    setBusy(null);
  };
  /* Settings > Modules' Apply: an empty instance, which the device keeps on
     one inert filter beside whatever runs now -- the pipeline page is the
     module's from here, and the fields are set there */
  const doEnable = async (type) => {
    setBusy("apply"); setNotice(null);
    try {
      await postJson("/grism/task/apply_module", { type, params: {}, mode: "merge", filename: file });
      const warn = await waitApplied();
      setNotice({ type, kind: warn ? "err" : "ok", msg: (warn ? deviceMsg(warn, lang) + " " : "") + trFor(tr, type, "enabled") });
      setFormKey((k) => k + 1);
      load(); reloadSoon(load);
      if (onDeviceChanged) onDeviceChanged();
    } catch (e) { setNotice({ type, kind: "err", msg: deviceMsg(e.message, lang) }); }
    setBusy(null);
  };
  const doRelease = async (type, id) => {
    setBusy("release"); setNotice(null);
    try {
      await postJson("/grism/task/remove_module", { type, id, filename: file });
      const warn = await waitApplied();
      setNotice({ type, kind: warn ? "err" : "ok", msg: (warn ? deviceMsg(warn, lang) + " " : "") + trFor(tr, type, "released") });
      setFormKey((k) => k + 1);
      load(); reloadSoon(load);
      if (onDeviceChanged) onDeviceChanged();
    } catch (e) { setNotice({ type, kind: "err", msg: deviceMsg(e.message, lang) }); }
    setBusy(null);
  };
  const settlePending = async (keep) => {
    try {
      const r = await fetch(keep ? "/grism/task/confirm_submit" : "/grism/task/rollback_submit", { method: "POST", credentials: "include" });
      if (!r.ok) throw new Error((await r.text()).trim().slice(0, 200) || "HTTP " + r.status);
      setPending(null); setPendingMsg(keep ? tr("ex.pendingDone") : tr("ex.pendingRolled"));
      setTimeout(() => setPendingMsg(""), 4000);
      if (!keep) {
        // the device is loading the previous configuration again
        await waitApplied();
        setFormKey((k) => k + 1); load();
        if (onDeviceChanged) onDeviceChanged({ carriedDoc: true });
      }
    } catch (e) { setPendingMsg(deviceMsg(String(e.message || e), lang)); }
  };
  const applyOverlay = applying.active && (
    <div className="apply-overlay">
      <div className="apply-card">
        <div className="apply-spinner" />
        <div className="apply-msg">{applying.msg}</div>
        <div className="apply-sub">{tr("ex.applyingToDevice")}</div>
      </div>
    </div>);
  const runConfirm = () => {
    const c = confirm; setConfirm(null);
    if (!c) return;
    if (c.kind === "apply") doApply(c.type, c.id, c.form);
    else if (c.kind === "enable") doEnable(c.type);
    else doRelease(c.type, c.id);
  };

  const confirmModal = confirm && (
    <div className="modal-scrim mod-fixed" onClick={() => setConfirm(null)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{tr(confirm.kind === "release" ? "mod.releaseAskTitle" : "mod.applyAskTitle").replace("{name}", confirm.name)}</div>
        <p className="modal-body">{confirm.kind === "release" ? trFor(tr, confirm.type, confirm.blank ? "releaseAskBodyBlank" : "releaseAskBody")
          : confirm.kind === "enable" ? (confirm.type === "acl" && handwrittenChains === 0 ? trFor(tr, confirm.type, "enableAskBodyNone") : trFor(tr, confirm.type, "enableAskBody").replace("{n}", String(handwrittenChains)))
          : trFor(tr, confirm.type, confirm.update ? "applyAskBodyUpdate" : "applyAskBody") + (confirm.carryDoc ? " " + tr("mod.applyAskDoc") : "")}</p>
        {confirm.kind === "apply" && (<>
          <label className="hold-row">
            <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> {tr("ex.confirmHold")}{" "}
            <input type="number" className="al-num" min="10" max="3600" value={holdSecs} disabled={!hold} onChange={(e) => setHoldSecs(e.target.value)} /> {tr("ex.confirmHoldSecs")}
          </label>
          {hold && <p className="modal-body dim">{tr("ex.confirmHoldDesc")}</p>}
        </>)}
        <button className="opt drop" onClick={runConfirm}>
          <span className="opt-name">{tr(confirm.kind === "release" ? "mod.releaseGo" : "mod.applyGo")}</span>
          <span className="opt-desc">{confirm.kind === "release" ? trFor(tr, confirm.type, "releaseGoDesc") : confirm.kind === "enable" ? trFor(tr, confirm.type, "enableGoDesc") : tr("mod.applyGoDesc")}</span>
        </button>
        <button className="opt-cancel" onClick={() => setConfirm(null)}>{tr("mod.cancel")}</button>
      </div>
    </div>);

  if (!loggedIn) return <div className="set-forms"><p className="sys-note dim">{tr("mod.signIn")}</p></div>;

  /* ---- Pipeline > MEC: every instance of the module, every field, applied in place ---- */
  if (mode === "detail") {
    const list = instances.filter((i) => i.type === moduleType);
    const m = moduleOf(moduleType);
    return (
      <div className="sys-wrap set-page mod-tab">
        {applyOverlay}
        {pending && (
          <div className="tmpl-banner pending-banner">
            <div className="tmpl-banner-text">
              <b>{tr("ex.pendingTitle")} · {pending.remaining} s</b>
              <span>{tr("ex.holdBody").replace("{file}", pending.filename || "run.xml").replace("{who}", pending.who || "?").replace("{s}", String(pending.remaining))}</span>
            </div>
            <button className="tmpl-btn on" onClick={() => settlePending(true)}>{tr("ex.pendingKeep")}</button>
            <button className="tmpl-btn" onClick={() => settlePending(false)}>{tr("ex.pendingRollback")}</button>
          </div>)}
        {pendingMsg && <p className="set-hint ok pending-msg">{pendingMsg}</p>}
        {listState === "error" && <p className="set-hint err">{tr("mod.unavailable")}</p>}
        {listState === "ok" && list.length === 0 && (
          <section className="sys-card"><h3 className="sys-card-title">{m ? L(m.name, lang) : moduleType}</h3>
            <p className="set-hint">{trFor(tr, moduleType, "noInstance")}</p></section>)}
        {m && list.map((inst) => (
          <ModuleForm key={formKey + ":" + inst.id + ":" + JSON.stringify(inst.params)} module={m} inst={inst} fields={m.schema} lang={lang} tr={tr}
            canOperate={canOperate} busy={busy} notice={noticeFor(inst.type)} suggest={suggest} ctx={ctx}
            onApply={(form) => setConfirm({ kind: "apply", type: inst.type, id: inst.id, form, name: L(m.name, lang), update: !handwritten, carryDoc: !!(CUSTOM[inst.type] && ctx?.docDirty) })}
            title={<>
              {/* no "#1" in the title (the user, 2026-11-20): one instance is the
                  rule, and the slot number meant nothing to the reader */}
              <h3 className="sys-card-title">{L(m.name, lang)}{inst.name ? <span className="dim"> · {inst.name}</span> : null}
                {/* a module with an editor of its own (ACL) says one line and keeps the
                    rest behind 說明 (2.361.0; the user: 設定頁面看起來有點亂) */}
                {CUSTOM[inst.type] && <button type="button" className="mod-help-btn" aria-expanded={helpOpen} onClick={() => setHelpOpen((v) => !v)}>ⓘ {tr(helpOpen ? "mod.helpHide" : "mod.help")}</button>}
                <span className="sys-card-metric">{inst.type === "mec" && sessions != null ? tr("mod.sessions") + " " + sessions : ""}</span></h3>
              {CUSTOM[inst.type] ? (<>
                <p className="set-hint">{trFor(tr, inst.type, "lead")}</p>
                {helpOpen && (
                  <div className="mod-help">
                    <p className="set-hint">{L(m.description, lang)}</p>
                    <p className="set-hint">{trFor(tr, inst.type, "help")}</p>
                    <p className="set-hint dim">{trFor(tr, inst.type, "detailNote")}</p>
                  </div>)}
              </>) : (<>
                <p className="set-hint">{L(m.description, lang)}</p>
              </>)}
              {inst.configured === false && <p className="set-hint warn">{tr("mod.unconfiguredHere")}</p>}
              {!CUSTOM[inst.type] && <p className="set-hint dim">{trFor(tr, inst.type, "detailNote")}</p>}
            </>} />
        ))}
        {confirmModal}
      </div>);
  }

  /* ---- Settings > Modules: one card per module of the catalogue, Apply and Release only ---- */
  return (
    <div className="set-forms mod-tab">
      {applyOverlay}
      <section className="sys-card">
        <h3 className="sys-card-title">{tr("mod.title")}
          <span className="sys-card-metric">{instances.length}</span>
        </h3>
        <p className="set-hint">{tr("mod.note")}</p>
        {/* the modules of the file open in the editor */}
        {file !== "run.xml" && <p className="set-hint warn mod-file">{tr(fileUnsupported ? "mod.fileUnsupported" : "mod.fileNote").replace(/\{file\}/g, file)}</p>}
        {listState === "error" && <p className="set-hint err">{tr("mod.unavailable")}</p>}
        {listState === "loading" && !catalogue && <p className="sys-note dim">{tr("set.loading")}</p>}
        {!canOperateIn && catalogue && <p className="set-hint dim">{tr("mod.readOnly")}</p>}
      </section>
      {(catalogue || []).map((m) => {
        const mine = instances.filter((i) => i.type === m.type);
        const inst = mine[0] || null;
        const unconfigured = !!inst && inst.configured === false;
        const n = noticeFor(m.type);
        const name = L(m.name, lang);
        return (
          <section key={m.type} className="sys-card wide mod-card">
            <h3 className="sys-card-title">{name}
              <span className={"mod-status" + (inst ? (unconfigured ? " on part" : " on") : "")}>{inst ? tr(unconfigured ? "mod.activeUnconfigured" : "mod.active") : tr("mod.inactive")}</span>
              <span className="sys-card-metric">{inst && inst.type === "mec" && sessions != null ? tr("mod.sessions") + " " + sessions : ""}</span></h3>
            <p className="set-hint">{L(m.description, lang)}</p>
            {/* any problem of the instance; no "#1 -- 2 tables, 5 rules" line and no port
                chips (the user, 2026-12-03: 好像也沒有顯示的必要; 入口埠的連線狀態小標籤也拿掉) */}
            {inst && !unconfigured && inst.problems?.length > 0 && <p className="set-hint err">{inst.problems.map((x) => deviceMsg(x, lang)).join("; ")}</p>}
            {unconfigured && <p className="set-hint warn">{tr("mod.unconfigured")}</p>}
            {mine.length > 1 && <p className="set-hint warn">{tr("mod.otherInstances").replace("{n}", String(mine.length - 1))}</p>}
            <p className="set-hint dim">{trFor(tr, m.type, inst ? "detailWhere" : "replaceNote")}</p>
            {n && <p className={"set-hint " + (n.kind === "ok" ? "ok" : "err")}>{n.msg}</p>}
            <div className="set-actions">
              <button className="copy-btn danger" disabled={!canOperate || busy != null || !inst}
                onClick={() => inst && setConfirm({ kind: "release", type: m.type, id: inst.id, name, blank: unconfigured })}>{busy === "release" ? tr("mod.releasing") : tr("mod.release")}</button>
              <button className="sys-refresh" disabled={!canOperate || busy != null || !!inst}
                onClick={() => setConfirm({ kind: "enable", type: m.type, name })}>{busy === "apply" ? tr("mod.applying") : tr("mod.apply")}</button>
            </div>
          </section>);
      })}
      {confirmModal}
    </div>
  );
}
