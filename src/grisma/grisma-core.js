/* ============================================================
   GRISM-A web UI -- the pure logic: the configuration text read into blocks
   for the structured views and written back, line diffs, the port panel,
   formatting. No React; tested in test.js.

   The configuration's text is the agent's (`grism_a/config.py`): top-level
   statements at the left margin (`filter F1`, `output O1`, `rules P1`, `macro
   mec`, `low-level`, `match-mode v4`, ...), their lines indented two spaces
   under them, `#` comments anywhere. The agent parses it (check, commit,
   convert); this file only reads it far enough to draw the rules, filters and
   outputs as tables and to rewrite one statement when one is edited -- every
   other line of the text stays byte for byte as it was.
   ============================================================ */

export const PRIV = { view: 1, operator: 5, config: 10, admin: 15 };
export const roleOf = (p) => (p >= 15 ? "admin" : p >= 10 ? "config" : p >= 5 ? "operator" : "view");

export const INDENT = "  ";
export const RELATIONS = ["==", "!=", ">=", "<=", ">", "<"];
export const FID_TYPES = ["any", "all"];
export const OUT_TYPES = ["duplicate", "load-balance", "fast-failover"];
const PLAIN = /^[^\s"#=]+$/;
const ATTR = /^([A-Za-z_][\w.-]*)=(.*)$/s;

/* ---------- words ---------- */

/* [{ v, q, attr, name }] of one line, as config.tokenize: a quoted word is a value even with an `=` in it,
   `name=value` (the value maybe quoted) is an attribute. Throws on a quote left open. */
import { FIELD_GROUPS } from "./grisma-fields.js";

export { FIELD_GROUPS };
const FIELD_INDEX = {};
for (const g of FIELD_GROUPS) for (const f of g.fields) FIELD_INDEX[f.n] = { ...f, group: g.key };

/* A filter field as the catalogue knows it, or null. */
export function fieldInfo(name) { return FIELD_INDEX[name] || null; }

/* What is wrong with a condition by the catalogue (the compiler is still the last word):
   [key, params] for the i18n, or null. */
export function findProblem(x) {
  if (x.comment !== undefined) return null;
  const f = FIELD_INDEX[x.name];
  if (!f) return ["filters.unknownField", { f: x.name }];
  if (!x.rel) return ["filters.noRel", {}];
  if (!f.rel.includes(x.rel)) return ["filters.badRel", { f: x.name, r: x.rel, ok: f.rel.join(" ") }];
  if (f.k === "empty" && x.val !== "") return ["filters.needEmpty", {}];
  if (f.k !== "empty" && x.val === "") return ["filters.needVal", {}];
  const m = /^int:(\d+)-(\d+)$/.exec(f.k);
  if (m && /^\d+$/.test(x.val) && (Number(x.val) < Number(m[1]) || Number(x.val) > Number(m[2]))) return ["filters.outOfRange", { a: m[1], b: m[2] }];
  if (f.kw && f.k === "keyword" && !/^(0x[0-9a-f]+|\d+)$/i.test(x.val) && !f.kw.includes(x.val)) return ["filters.badKeyword", { kw: f.kw.join(" ") }];
  return null;
}

/* A condition moved to another field: keep the relation and content when they still fit, else the field's own. */
export function fieldChange(x, name) {
  const f = FIELD_INDEX[name];
  if (!f) return { name };
  const old = FIELD_INDEX[x.name];
  const rel = f.rel.includes(x.rel) ? x.rel : f.rel[0];
  const val = f.k === "empty" ? "" : old && old.k === f.k && x.val !== "" ? x.val : f.ex || "";
  return { name, rel, val };
}

/* Output items: what each kind takes (the GRISM-A docs, Element/run/output.md). */
export const OUTPUT_KINDS = {
  port: { k: "ports" }, pop: { k: "keyword", kw: ["vlan"] }, stripping: { k: "keyword", kw: ["vlan"] },
  Q: { k: "int:0-4095", prio: true }, QinQ: { k: "int:0-4095", prio: true },
};
/* An output's port items made one (the first keeps its place, the ports of the others join it). */
export function mergeOutputPorts(o) {
  const ports = o.items.filter((x) => x.comment === undefined && x.tag === "port");
  if (ports.length < 2) return o;
  const all = [...new Set(ports.flatMap((x) => splitList(x.val)))];
  let first = true;
  return { ...o, items: o.items.flatMap((x) => {
    if (x.comment !== undefined || x.tag !== "port") return [x];
    if (!first) return [];
    first = false;
    return [{ ...x, val: joinList(all) }];
  }) };
}

/* An output item changed to another kind: the value that kind takes -- its keyword (pop, stripping: vlan), or nothing
   for a VLAN to be typed (the user: 輸出加上vlan 文字框預設出現vlan); a priority only where the kind has one. */
export function outputKindChange(x, tag) {
  const k = OUTPUT_KINDS[tag] || {};
  const old = OUTPUT_KINDS[x.tag] || {};
  const val = k.kw ? (k.kw.includes(x.val) ? x.val : k.kw[0]) : k.k === old.k ? x.val : "";
  return { tag, val, attrs: k.prio ? x.attrs : x.attrs.filter(([a]) => a !== "priority") };
}

export function outputProblems(o) {
  const tags = o.items.filter((x) => x.comment === undefined).map((x) => x.tag);
  const out = [];
  if (!tags.includes("port")) out.push(["outputs.noPort", {}]);
  if (tags.filter((x) => x === "port").length > 1) out.push(["outputs.portTwice", {}]);   // both compilers refuse it
  if (tags.includes("Q") && tags.includes("QinQ")) out.push(["outputs.qAndQinQ", {}]);
  if (o.items.some((x) => x.comment === undefined && (x.tag === "Q" || x.tag === "QinQ") && !(/^\d+$/.test(x.val) && Number(x.val) <= 4095)))
    out.push(["outputs.vlanNeeded", {}]);
  return out;
}

export function tokenize(line) {
  const out = [];
  let i = 0;
  const n = line.length;
  const readQuoted = (j) => {
    let k = j + 1;
    let buf = "";
    while (k < n) {
      const ch = line[k];
      if (ch === "\\" && k + 1 < n) { buf += line[k + 1] === "n" ? "\n" : line[k + 1]; k += 2; continue; }
      if (ch === '"') return [buf, k + 1];
      buf += ch; k++;
    }
    throw new Error("a quote is not closed");
  };
  while (i < n) {
    if (/\s/.test(line[i])) { i++; continue; }
    if (line[i] === '"') { const [v, j] = readQuoted(i); out.push({ v, q: true, attr: false, name: null }); i = j; continue; }
    let j = i;
    while (j < n && !/\s/.test(line[j])) {
      if (line[j] === '"' && j > i && line[j - 1] === "=") break;
      j++;
    }
    const word = line.slice(i, j);
    if (j < n && line[j] === '"' && word.endsWith("=")) {
      const [v, k] = readQuoted(j);
      out.push({ v, q: true, attr: true, name: word.slice(0, -1) });
      i = k;
      continue;
    }
    const m = ATTR.exec(word);
    if (m) out.push({ v: m[2], q: false, attr: true, name: m[1] });
    else out.push({ v: word, q: false, attr: false, name: null });
    i = j;
  }
  return out;
}

export function quote(s) {
  s = String(s ?? "");
  if (s && PLAIN.test(s)) return s;
  return '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
}

const attrsText = (attrs) => (attrs || []).map(([k, v]) => " " + k + "=" + quote(v)).join("");

/* A list of ports, outputs or filters as written in a rule: words split on commas and spaces. */
export const splitList = (s) => String(s || "").split(/[\s,]+/).filter(Boolean);

// whether an IPv4 address or network (a.b.c.d, a.b.c.d/n) covers an address, as the agent's local-login hosts do
export function ipCovers(spec, ip) {
  const v4 = (a) => {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(a || "").trim());
    if (!m || m.slice(1).some((x) => Number(x) > 255)) return null;
    return m.slice(1).reduce((n, x) => n * 256 + Number(x), 0);
  };
  const [net, bits] = String(spec || "").trim().split("/");
  const a = v4(net), b = v4(ip);
  if (a === null || b === null) return false;
  const n = bits === undefined ? 32 : Number(bits);
  if (!Number.isInteger(n) || n < 0 || n > 32) return false;
  const size = 2 ** (32 - n);
  return Math.floor(a / size) === Math.floor(b / size);
}
export const joinList = (xs) => (xs || []).filter(Boolean).join(", ");

/* ---------- the text as blocks ---------- */

const indentOf = (raw) => raw.length - raw.replace(/^ +/, "").length;

/* The statements of a configuration text: { lines, blocks }. A block is a top-level line and the lines indented
   under it (blank lines inside included); a top-level `#` line is a block of kind "comment" of its own; blank
   lines between statements belong to nothing. `start` .. `end` (exclusive) index `lines`. */
export function splitBlocks(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const blocks = [];
  let cur = null;
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    if (indentOf(raw) > 0 && cur && cur.kind !== "comment") { cur.end = i + 1; return; }
    const s = raw.trim();
    cur = { start: i, end: i + 1, head: s, kind: s.startsWith("#") ? "comment" : "stmt" };
    blocks.push(cur);
  });
  return { lines, blocks };
}

const childLines = (doc, b) => doc.lines.slice(b.start + 1, b.end)
  .map((raw, k) => ({ raw, no: b.start + 2 + k, indent: indentOf(raw), text: raw.trim() }))
  .filter((l) => l.text);

/* A filter block: { id, all, attrs, finds: [{ name, rel, val, attrs } | { comment }] } or null when the
   block holds something the table cannot show (a <find> with lines under it, a generic element). */
function readFilter(doc, b, toks) {
  if (toks.length < 2 || toks[1].attr || !/^F./.test(toks[1].v)) return null;
  let all = false;
  const attrs = [];
  for (const t of toks.slice(2)) {
    if (t.attr) attrs.push([t.name, t.v]);
    else if (!t.q && (t.v === "any" || t.v === "all")) all = t.v === "all";
    else return null;
  }
  const finds = [];
  for (const l of childLines(doc, b)) {
    if (l.indent !== 2) return null;
    if (l.text.startsWith("#")) { finds.push({ comment: l.text.replace(/^#\s?/, "") }); continue; }
    const t = tokenize(l.text);
    if (!t.length || t[0].attr || t[0].q || t[0].v === "find") return null;
    const f = { name: t[0].v, rel: "", val: "", attrs: [] };
    let rest = t.slice(1);
    if (rest.length && !rest[0].attr && !rest[0].q && RELATIONS.includes(rest[0].v)) {
      if (rest.length < 2 || rest[1].attr) return null;
      f.rel = rest[0].v; f.val = rest[1].v;
      rest = rest.slice(2);
    }
    for (const r of rest) { if (!r.attr) return null; f.attrs.push([r.name, r.v]); }
    finds.push(f);
  }
  return { id: toks[1].v.slice(1), all, attrs, finds };
}

/* An output block: { id, attrs, items: [{ tag, val, attrs } | { comment }] }. */
function readOutput(doc, b, toks) {
  if (toks.length < 2 || toks[1].attr || !/^O./.test(toks[1].v)) return null;
  const attrs = [];
  for (const t of toks.slice(2)) { if (!t.attr) return null; attrs.push([t.name, t.v]); }
  const items = [];
  for (const l of childLines(doc, b)) {
    if (l.indent !== 2) return null;
    if (l.text.startsWith("#")) { items.push({ comment: l.text.replace(/^#\s?/, "") }); continue; }
    const t = tokenize(l.text);
    if (!t.length || t[0].attr || t[0].q) return null;
    const it = { tag: t[0].v, val: "", attrs: [] };
    const vals = [];
    for (const r of t.slice(1)) { if (r.attr) it.attrs.push([r.name, r.v]); else vals.push(r.v); }
    it.val = vals.join(" ");
    items.push(it);
  }
  return { id: toks[1].v.slice(1), attrs, items };
}

/* One rule line, as config.parse_rule: { num, match (null = every packet), ftype, outs, otype, fidAttr, outAttr,
   lbAttr } -- lbAttr the Go console's lbtype="5thash" beside a load balance, which the switch reads past.
   Throws with the agent's wording when the line is not a rule. */
export function parseRule(text) {
  let toks = tokenize(text);
  let num = null;
  if (toks.length && !toks[0].q && !toks[0].attr && /^\d+$/.test(toks[0].v)) { num = Number(toks[0].v); toks = toks.slice(1); }
  let fids = null, outs = null, ftype = "", otype = "", fidAttr = "", outAttr = "", lbAttr = "", mode = null;
  for (const t of toks) {
    if (t.attr) {
      if (t.name === "fid-type") fidAttr = t.v;
      else if (t.name === "out-type") outAttr = t.v;
      else if (t.name === "lbtype") lbAttr = t.v;
      else throw new Error(`unknown ${t.name}=: a rule takes fid-type= and out-type=`);
      continue;
    }
    if (!t.q && t.v === "match" && fids === null && outs === null) { fids = []; mode = "fid"; }
    else if (!t.q && t.v === "to" && outs === null) { outs = []; mode = "out"; }
    else if (!t.q && FID_TYPES.includes(t.v) && mode === "fid") { ftype = t.v; mode = null; }
    else if (!t.q && OUT_TYPES.includes(t.v) && mode === "out" && outs.length) { otype = t.v; mode = null; }
    else if (mode === "fid") fids.push(t.v);
    else if (mode === "out") outs.push(t.v);
    else throw new Error(`unexpected "${t.v}": a rule is [match F1, F2 [any|all]] to P2, O1 [duplicate|load-balance|fast-failover]`);
  }
  if (outs === null) throw new Error("a rule says where its packets go: ... to P2");
  if (fids !== null && !fids.length) throw new Error("`match` names one or more filters");
  if (!outs.length) throw new Error("`to` names one or more ports or outputs");
  return { num, match: fids === null ? null : splitList(fids.join(" ")), ftype, outs: splitList(outs.join(" ")), otype, fidAttr, outAttr, lbAttr };
}

/* A rules block: { ingress: [...], rules: [{ ...rule, comments: [..] }], tail: [comments] } or null. */
function readRules(doc, b, toks) {
  if (toks.length < 2 || toks.slice(1).some((t) => t.attr)) return null;
  const ingress = splitList(toks.slice(1).map((t) => t.v).join(" "));
  const rules = [];
  let pending = [];
  for (const l of childLines(doc, b)) {
    if (l.indent !== 2) return null;
    if (l.text.startsWith("#")) { pending.push(l.text.replace(/^#\s?/, "")); continue; }
    let r;
    try { r = parseRule(l.text); } catch { return null; }
    rules.push({ ...r, comments: pending, line: l.no });
    pending = [];
  }
  // a block written with numbers reads in their order, as the agent sorts it
  if (rules.length && rules.every((r) => r.num !== null)) rules.sort((a, c) => a.num - c.num);
  return { ingress, rules, tail: pending };
}

/* A macro block: { name, fields: [{ key, val, attrs } | { comment }] }, or null when it holds what a form cannot
   show (lines under a field, a head with more than the name): the page then leaves it to the text. */
function readMacro(doc, b, toks) {
  if (toks.length !== 2 || toks[1].attr || toks[1].q) return null;
  const fields = [];
  for (const l of childLines(doc, b)) {
    if (l.indent !== 2) return null;
    if (l.text.startsWith("#")) { fields.push({ comment: l.text.replace(/^#\s?/, "") }); continue; }
    let t;
    try { t = tokenize(l.text); } catch { return null; }
    if (!t.length || t[0].attr || t[0].q) return null;
    fields.push({ key: t[0].v, val: t.slice(1).filter((x) => !x.attr).map((x) => x.v).join(" "),
      attrs: t.slice(1).filter((x) => x.attr).map((x) => [x.name, x.v]) });
  }
  return { name: toks[1].v, fields };
}

export function formatMacro(m) {
  const out = ["macro " + m.name];
  for (const f of m.fields) {
    if (f.comment !== undefined) { out.push(INDENT + "# " + f.comment); continue; }
    const v = String(f.val ?? "").trim();
    if (!v && !(f.attrs || []).length) continue;               // an empty optional field is left out
    out.push(INDENT + f.key + (v ? " " + v.split(/\s+/).map(quote).join(" ") : "") + attrsText(f.attrs));
  }
  return out;
}

/* A port list as the compiler reads it (gocompat.split_list): P1, P3-5 (P3 P4 P5), P49_all (P49_1..P49_4); drop / 0
   left out. */
export function expandPorts(spec) {
  const out = [];
  for (const w of splitList(spec)) {
    if (w === "0" || w === "drop") continue;
    if (/_all$/i.test(w)) { const b = w.slice(0, -4); for (let i = 1; i <= 4; i++) out.push(b + "_" + i); continue; }
    const m = /^([A-Za-z])(\d+)-(\d+)$/.exec(w);
    if (m && Number(m[2]) < Number(m[3])) { for (let i = Number(m[2]); i <= Number(m[3]); i++) out.push(m[1] + i); continue; }
    out.push(w);
  }
  return [...new Set(out)];
}

/* What an extend_grism takes over: every rule group that starts on one of its `in` ports stops working there (its
   matched first step still takes what it matches, before the macro; the rest never comes) -- and the out ports,
   whose rules still see what does not carry the macro's VLANs. {taken: [{block, ports}], outs: [ports with rules]} */
export function extendGrismConflicts(cfg, m) {
  const f = (k) => (m.fields || []).find((x) => x.key === k)?.val || "";
  const ins = new Set(expandPorts(f("in")));
  const outs = new Set(expandPorts(f("out")));
  const taken = [];
  const outsWithRules = new Set();
  for (const b of cfg.rules) {
    const ingress = expandPorts(b.rules.ingress.join(","));
    const hit = ingress.filter((p) => ins.has(p));
    if (hit.length) taken.push({ block: b, ports: hit, rest: ingress.filter((p) => !ins.has(p)), firstWins: firstRuleFiltered(b) });
    ingress.filter((p) => outs.has(p)).forEach((p) => outsWithRules.add(p));
  }
  return { taken, outs: [...outsWithRules], ins: [...ins] };
}

/* The one exception to an extend_grism taking its input ports whole: a rule group's first rule, when it has a filter,
   is compiled one priority above the macro (Go x2s and ours alike), so what it matches still goes its way. */
function firstRuleFiltered(b) {
  const r = b.rules.rules[0];
  return !!(r && r.match && r.match.length);
}

/* How an extend_grism holds a rule group: {ports taken, rest still its own, all, firstWins}, or null. */
export function extendGrismTakeover(cfg, b) {
  const eg = extendGrismPorts(cfg);
  const ingress = expandPorts(b.rules.ingress.join(","));
  const ports = ingress.filter((p) => eg[p]);
  if (!ports.length) return null;
  const rest = ingress.filter((p) => !eg[p]);
  return { ports, rest, all: rest.length === 0, firstWins: firstRuleFiltered(b) };
}

/* Which rules of a group no packet reaches, and what becomes of a packet no rule matched:
   { dead: [indexes], why: {index: "macro" | "any"}, rest: "none" (not forwarded) | "macro" | "dead" (never asked) }.
   A rule's place is its priority band (x2s's DecidePriority), so nothing reaches the rules under one without a
   condition. An extend_grism over every port of the ingress takes whatever the first rule, when it has a filter,
   did not match (65515 over the macro's 65514); the rules from the second on are under it (65473 ...). */
export function rulesReach(cfg, b) {
  const rules = b.rules.rules;
  const why = {};
  const tk = extendGrismTakeover(cfg, b);
  const macro = !!(tk && tk.all);
  const any = rules.findIndex((r) => !r.match || !r.match.length);
  rules.forEach((_, i) => {
    if (macro) { if (i > 0 || !tk.firstWins) why[i] = "macro"; }
    else if (any >= 0 && i > any) why[i] = "any";
  });
  return { dead: Object.keys(why).map(Number), why, rest: macro ? "macro" : any >= 0 ? "dead" : "none" };
}

/* Which extend_grism takes a port over in the configuration ("" when none): the rules view marks those groups. */
export function extendGrismPorts(cfg) {
  const out = {};
  for (const b of cfg.macros) {
    if (b.macro !== "extend_grism" || !b.macroDef) continue;
    for (const p of expandPorts((b.macroDef.fields.find((x) => x.key === "in") || {}).val || "")) out[p] = true;
  }
  return out;
}

/* The text with ports taken out of the rule groups that start on them; a group left with no port goes. */
export function removePortsFromRules(text, ports) {
  const drop = new Set(ports);
  let out = text;
  for (;;) {
    const cfg = readConfig(out);
    const b = cfg.rules.find((x) => expandPorts(x.rules.ingress.join(",")).some((p) => drop.has(p)));
    if (!b) return out;
    const keep = expandPorts(b.rules.ingress.join(",")).filter((p) => !drop.has(p));
    if (!keep.length) { out = replaceBlock(out, b, null); continue; }
    const lines = cfg.doc.lines.slice(b.start, b.end);
    lines[0] = "rules " + keep.join(", ");
    out = replaceBlock(out, b, lines);
  }
}

/* What a macro form would write, checked against the agent's schema: the required fields that are empty. */
export function macroMissing(schema, m) {
  const have = Object.fromEntries((m.fields || []).filter((f) => f.key).map((f) => [f.key, String(f.val || "").trim()]));
  return (schema?.fields || []).filter((f) => f.required && !have[f.key]).map((f) => f.key);
}

/* The configuration read for the structured views: { blocks: [{ ...block, word, filter|output|rules|... }],
   filters, outputs, rules (the rules blocks), macros, matchMode, other (blocks no view shows) }. */
export function readConfig(text) {
  const doc = splitBlocks(text);
  const res = { doc, blocks: doc.blocks, filters: [], outputs: [], rules: [], macros: [], other: [], matchMode: "", lowLevel: false };
  for (const b of doc.blocks) {
    if (b.kind === "comment") continue;
    let toks;
    try { toks = tokenize(b.head); } catch { toks = null; }
    const w = toks && toks.length && !toks[0].q && !toks[0].attr ? toks[0].v : "";
    b.word = w;
    if (w === "filter") { b.filter = readFilter(doc, b, toks); (b.filter ? res.filters : res.other).push(b); }
    else if (w === "output") { b.output = readOutput(doc, b, toks); (b.output ? res.outputs : res.other).push(b); }
    else if (w === "rules") { b.rules = readRules(doc, b, toks); (b.rules ? res.rules : res.other).push(b); }
    else if (w === "macro") { b.macro = toks.length > 1 ? toks[1].v : ""; b.macroDef = readMacro(doc, b, toks); res.macros.push(b); }
    else if (w === "match-mode") res.matchMode = toks.length > 1 ? toks[1].v : "";
    else if (w === "low-level") { res.lowLevel = true; res.other.push(b); }
    else if (w !== "run") res.other.push(b);
  }
  return res;
}

/* How many ingresses and rules a configuration has, those written in a way the tables cannot show (a `regular` block
   of plain elements) included: { blocks, rules, plain } -- plain = the ingresses that are in the text alone. */
export function countRules(cfg) {
  let blocks = cfg.rules.length, rules = cfg.rules.reduce((s, b) => s + b.rules.rules.length, 0), plain = 0;
  for (const b of cfg.other) {
    if (b.word !== "regular") continue;
    for (const l of childLines(cfg.doc, b)) {
      if (/^chain(\s|$)/.test(l.text)) { blocks++; plain++; }
      else if (/^next(\s|$)/.test(l.text)) rules++;
    }
  }
  return { blocks, rules, plain };
}

/* ---------- writing statements back ---------- */

export function formatFilter(f) {
  const out = ["filter F" + f.id + (f.all ? " all" : "") + attrsText(f.attrs)];
  for (const x of f.finds) {
    if (x.comment !== undefined) { out.push(INDENT + "# " + x.comment); continue; }
    let line = INDENT + x.name;
    if (x.rel) line += " " + x.rel + " " + quote(x.val);
    out.push(line + attrsText(x.attrs));
  }
  return out;
}

export function formatOutput(o) {
  const out = ["output O" + o.id + attrsText(o.attrs)];
  for (const x of o.items) {
    if (x.comment !== undefined) { out.push(INDENT + "# " + x.comment); continue; }
    const vals = String(x.val || "").trim();
    out.push(INDENT + x.tag + (vals ? " " + vals.split(/\s+/).map(quote).join(" ") : "") + attrsText(x.attrs));
  }
  return out;
}

/* Why every ingress of this configuration may have one rule only, or null: a match-mode line, or a filter on an IPv6
   address (any filter, used or not) puts the whole compile in match mode, where x2s refuses a second rule ("There is
   too many '<next>' tags ... in match mode"). { mode: "v4" } | { filter: "F3" }. */
const MATCH_MODE_FIELDS = new Set(["ipv6.addr", "ipv6.src", "ipv6.dst", "ipv6.mcast_rsvd", "ipv6.mcast_all_nodes",
  "ipv6.mcast_all_rtrs", "ipv6.mcast_sol_node", "ipv6.mcast_flood", "ipv6.mcast", "mldv1", "mldv2"]);
export function oneRuleWhy(cfg) {
  if (cfg.matchMode && cfg.matchMode !== "none") return { mode: cfg.matchMode };
  const b = cfg.filters.find((x) => x.filter.finds.some((f) => MATCH_MODE_FIELDS.has(f.name) || (f.name === "5-tuple" && /:.*:/.test(f.val || ""))));
  return b ? { filter: "F" + b.filter.id } : null;
}

/* The ports a rule sends back to the port the packet came in on. The switch never does ("skipping output to input
   port", on .140 2026-12-15) -- GRISM does. With several ingress ports the other ones still reach it. */
export function backToIngress(cfg, ingress, outs) {
  const ing = new Set(expandPorts(ingress.join(",")));
  const to = (outs || []).flatMap((w) => {
    const o = describeOut(cfg, w);
    return o.kind === "port" ? [w] : o.kind === "output" && o.port ? expandPorts(o.port) : [];
  });
  return [...new Set(to)].filter((p) => ing.has(p));
}

/* What x2s refuses in a rule's destinations, known before asking it (cmd/app/x2s/regular_chain.go): a
   load-balanced group takes ports alone -- no output -- and at most 8 of them. Keys of the words to show. */
export function ruleProblems(r) {
  const out = [];
  if (r.otype === "load-balance") {
    const real = (r.outs || []).filter((w) => w !== "drop" && w !== "0");
    if (real.some((w) => /^O./.test(w))) out.push("lbPortsOnly");
    if (real.length > 8) out.push("lbMax8");
  }
  return out;
}

export function ruleText(r) {
  const parts = [];
  if (r.match && r.match.length) {
    parts.push("match " + joinList(r.match.map(quote)));
    if (r.ftype) parts.push(r.ftype);
  }
  parts.push("to " + joinList((r.outs || []).map(quote)));
  if (r.otype && r.otype !== "duplicate") parts.push(r.otype);
  if (r.fidAttr) parts.push("fid-type=" + quote(r.fidAttr));
  if (r.outAttr) parts.push("out-type=" + quote(r.outAttr));
  if (r.lbAttr && r.otype === "load-balance") parts.push("lbtype=" + quote(r.lbAttr));
  return parts.join(" ");
}

/* A rules block numbered 10, 20, ... in the order given: the order is the rules' meaning. */
export function formatRules(rb) {
  const out = ["rules " + joinList(rb.ingress)];
  rb.rules.forEach((r, i) => {
    for (const c of r.comments || []) out.push(INDENT + "# " + c);
    out.push(INDENT + (i + 1) * 10 + " " + ruleText(r));
  });
  for (const c of rb.tail || []) out.push(INDENT + "# " + c);
  return out;
}

const joinText = (lines) => (lines.length ? lines.join("\n") + "\n" : "");

/* The text with block `b` (from splitBlocks/readConfig of that same text) replaced by `newLines`, or taken out
   when `newLines` is null. Lines outside the block are left as they were. */
export function replaceBlock(text, b, newLines) {
  const { lines } = splitBlocks(text);
  const out = lines.slice(0, b.start).concat(newLines || [], lines.slice(b.end));
  // taking a block out leaves no doubled blank line behind it
  if (!newLines) for (let i = Math.max(0, b.start - 1); i < out.length - 1 && i <= b.start; i++)
    if (!out[i].trim() && !out[i + 1].trim()) { out.splice(i, 1); break; }
  return joinText(out);
}

/* The text with a new statement put after the last block of the same word (filters after filters, outputs
   after outputs, rules after rules), or where it belongs when there is none yet: filters first, then outputs,
   then rules, then whatever else. */
export function insertBlock(text, word, newLines) {
  const cfg = readConfig(text);
  const order = ["match-mode", "run", "filter", "output", "rules", "macro"];
  const rank = (w) => { const k = order.indexOf(w); return k < 0 ? order.length : k; };
  const stmts = cfg.blocks.filter((b) => b.kind !== "comment");
  const same = stmts.filter((b) => b.word === word);
  let at;
  if (same.length) at = same[same.length - 1].end;
  else {
    const before = stmts.filter((b) => rank(b.word) <= rank(word));
    at = before.length ? before[before.length - 1].end : 0;
    if (!before.length) {
      // before the first statement that comes after it, and before the comments right above that one
      const after = stmts.find((b) => rank(b.word) > rank(word));
      if (after) {
        at = after.start;
        while (at > 0 && cfg.doc.lines[at - 1].trim().startsWith("#") && indentOf(cfg.doc.lines[at - 1]) === 0) at--;
      } else at = cfg.doc.lines.length;
    }
  }
  const lines = cfg.doc.lines.slice();
  lines.splice(at, 0, ...newLines);
  return joinText(lines);
}

/* The next free id: one above the highest number in use (F7 -> 8). */
export function nextId(items) {
  let hi = 0;
  for (const it of items) { const n = Number(it.id); if (Number.isInteger(n) && n > hi) hi = n; }
  return String(hi + 1);
}

/* Where a filter or an output is named: [{ ingress, index }] over the rules blocks. */
export function usesOf(cfg, kind, id) {
  const name = (kind === "filter" ? "F" : "O") + id;
  const out = [];
  for (const b of cfg.rules) {
    b.rules.rules.forEach((r, i) => {
      // a negated filter (!F2) is a use of F2 as much as F2 is
      const list = kind === "filter" ? (r.match || []).map((w) => w.replace(/^!/, "")) : r.outs;
      if (list.includes(name)) out.push({ ingress: b.rules.ingress, index: i });
    });
  }
  return out;
}

/* What a rule's outs read as: ports, outputs (with their ports), a drop. */
export function describeOut(cfg, w) {
  if (w === "drop" || w === "0") return { kind: "drop", text: w };
  const o = /^O(.+)$/.exec(w);
  if (o) {
    const b = cfg.outputs.find((x) => x.output.id === o[1]);
    if (!b) return { kind: "missing", text: w };
    const port = b.output.items.filter((i) => i.tag === "port").map((i) => i.val).join(", ");
    const mods = b.output.items.filter((i) => i.tag && i.tag !== "port").map((i) => i.tag + (i.val ? " " + i.val : "")).join(", ");
    return { kind: "output", text: w, port, mods };
  }
  return { kind: "port", text: w };
}

export function describeFilter(cfg, w) {
  const neg = w.startsWith("!");
  const id = (neg ? w.slice(1) : w).replace(/^F/, "");
  const b = cfg.filters.find((x) => x.filter.id === id);
  if (!b) return { text: w, missing: true, neg };
  const conds = b.filter.finds.filter((f) => f.comment === undefined)
    .map((f) => f.name + (f.rel ? " " + f.rel + " " + f.val : ""));
  return { text: w, neg, conds, all: b.filter.all };
}

/* ---------- comparing ---------- */

/* A line diff [{ t: " " | "-" | "+", s, a, b }] (a / b: 1-based line numbers on each side). Longest common
   subsequence after trimming the common head and tail; past 4M cells the middle is shown removed then added. */
export function diffLines(aText, bText) {
  const A = String(aText || "").replace(/\n$/, "").split("\n");
  const B = String(bText || "").replace(/\n$/, "").split("\n");
  if (aText === "" || aText == null) A.length = 0;
  if (bText === "" || bText == null) B.length = 0;
  let h = 0;
  while (h < A.length && h < B.length && A[h] === B[h]) h++;
  let t = 0;
  while (t < A.length - h && t < B.length - h && A[A.length - 1 - t] === B[B.length - 1 - t]) t++;
  const a = A.slice(h, A.length - t), b = B.slice(h, B.length - t);
  const out = [];
  for (let i = 0; i < h; i++) out.push({ t: " ", s: A[i], a: i + 1, b: i + 1 });
  if (a.length * b.length > 4e6) {
    a.forEach((s, i) => out.push({ t: "-", s, a: h + i + 1 }));
    b.forEach((s, i) => out.push({ t: "+", s, b: h + i + 1 }));
  } else {
    const n = a.length, m = b.length;
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) { out.push({ t: " ", s: a[i], a: h + i + 1, b: h + j + 1 }); i++; j++; }
      else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push({ t: "+", s: b[j], b: h + j + 1 }); j++; }
      else { out.push({ t: "-", s: a[i], a: h + i + 1 }); i++; }
    }
  }
  for (let k = t; k > 0; k--) out.push({ t: " ", s: A[A.length - k], a: A.length - k + 1, b: B.length - k + 1 });
  return out;
}

export const diffCounts = (d) => ({ added: d.filter((x) => x.t === "+").length, removed: d.filter((x) => x.t === "-").length });

/* The diff with unchanged runs longer than 2*ctx+1 folded: [{ t: "fold", n }] in their place. */
export function foldDiff(d, ctx = 3) {
  const out = [];
  let i = 0;
  while (i < d.length) {
    if (d[i].t !== " ") { out.push(d[i++]); continue; }
    let j = i;
    while (j < d.length && d[j].t === " ") j++;
    const run = d.slice(i, j);
    const head = i === 0 ? 0 : ctx, tail = j === d.length ? 0 : ctx;
    if (run.length > head + tail + 1) {
      out.push(...run.slice(0, head), { t: "fold", n: run.length - head - tail }, ...run.slice(run.length - tail));
    } else out.push(...run);
    i = j;
  }
  return out;
}

/* Two texts say the same once trailing blanks and the last line break are set aside. */
export const sameText = (a, b) => String(a || "").replace(/\s+$/, "") === String(b || "").replace(/\s+$/, "");

/* The line number a parse error names ("line 4: ..."), or 0. */
export function errorLine(msg, line) {
  if (line) return Number(line) || 0;
  const m = /\bline (\d+)\b/.exec(String(msg || ""));
  return m ? Number(m[1]) : 0;
}

/* ---------- ports ---------- */

export function portKey(name) {
  const m = /^([A-Za-z]*)(\d+)(?:[_/-](\d+))?/.exec(String(name || ""));
  if (!m) return [String(name), 0, 0];
  return [m[1], Number(m[2]), Number(m[3] || 0)];
}
export function comparePorts(a, b) {
  const x = portKey(a), y = portKey(b);
  return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1] || x[2] - y[2];
}

/* The front panel: groups by the port's kind (te- SFP+, xe- QSFP, me- and others), each as two rows -- odd
   numbers on top, even below, as the cages sit -- with the lanes of a broken-out QSFP after their cage. */
export function panelGroups(ports) {
  const kind = (p) => {
    const ph = String(p.physical || "");
    if (ph.startsWith("ge-") || ph.startsWith("te-")) return "sfp";
    if (ph.startsWith("xe-") || ph.startsWith("qe-") || ph.startsWith("ce-")) return "qsfp";
    return "other";
  };
  const groups = [];
  for (const k of ["sfp", "qsfp", "other"]) {
    const ps = (ports || []).filter((p) => kind(p) === k).sort((a, b) => comparePorts(a.name, b.name));
    if (!ps.length) continue;
    const cages = ps.filter((p) => !/[_/]/.test(p.name));
    const lanes = ps.filter((p) => /[_/]/.test(p.name));
    if (k === "other" || cages.length < 4) { groups.push({ kind: k, top: cages, bottom: [], lanes }); continue; }
    const top = [], bottom = [];
    cages.forEach((p, i) => (i % 2 === 0 ? top : bottom).push(p));
    groups.push({ kind: k, top, bottom, lanes });
  }
  return groups;
}

/* ---------- formatting ---------- */

export function fmtRate(mbps) {
  const v = Number(mbps) || 0;
  if (v >= 1000) return (v / 1000).toFixed(v >= 10000 ? 1 : 2) + " Gbps";
  if (v >= 1) return v.toFixed(v >= 100 ? 0 : 1) + " Mbps";
  if (v > 0) return (v * 1000).toFixed(0) + " kbps";
  return "0";
}
export function fmtCount(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return (v / 1e9).toFixed(2) + " G";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + " M";
  if (v >= 1e4) return (v / 1e3).toFixed(1) + " k";
  return String(v);
}
export function fmtSpeed(mb) {
  const v = Number(mb) || 0;
  if (!v) return "";
  return v >= 1000 ? v / 1000 + "G" : v + "M";
}
/* How long a service has run, in words: days and hours, hours and minutes, or minutes. */
export function fmtSpan(t, sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? t("svc.span.d", { d, h }) : h ? t("svc.span.h", { h, m }) : t("svc.span.m", { m });
}
/* A service of GET /grisma/services (the agent's services.py): its state -- "up", "down" (should run, does not),
   "off" (not meant to run: the Go console) -- and what its detail says, in words. */
export function svcState(s) {
  return s?.running ? "up" : s?.expected === false ? "off" : "down";
}
export function svcNote(t, s) {
  const d = s?.detail || {};
  if (s?.key === "sshd" && d.from) return t("svc.d." + d.from);
  if (s?.key === "ntpd" && s.running) return d.synced ? t("svc.d.synced", { peer: d.peer || "" }) : t("svc.d.unsynced");
  if (s?.key === "snmpd" && d.open === false) return t("svc.d.local");
  if (s?.key === "ovs" && s.running && (!d.ovsdb || !d.vswitchd)) return t(!d.ovsdb ? "svc.d.noOvsdb" : "svc.d.noVswitchd");
  if (s?.key === "www" && !s.running) return t("svc.d.www");
  // nothing outside the switch reaches it (the user, 2026-12-14: 封包轉送(Open vSwitch) 這個沒有對外開放 要註明):
  // every port bound to the loopback address -- `local`, agent 0.20.1 -- or, for the packet path, no port at all
  if (s?.running && Array.isArray(s.local)) {
    const ports = s.ports || [];
    if (ports.length && ports.every((p) => s.local.includes(p))) return t("svc.d.notExposed");
    if (!ports.length && s.key === "ovs") return t("svc.d.noListen");
  }
  return "";
}

/* Going back to the Go console (agent 0.21.0, firmware.py GOBACK): the agent stops, the Go release goes on, the
   switch reboots twice. get_version tells the two apart: the agent answers its 6.x release, the Go www anything else
   (it has no such path). The Go www also answers during the first boot, before the boot's rc.sh reboots it once
   more, so it is "back" only once it has answered for FW_GOBACK_SETTLE without a break. */
export const FW_GOBACK_SETTLE = 240000;
export const FW_GOBACK_TIMEOUT = 1200000;
// The status page's versions: what the agent answers, with the web UI's own version after the agent's (the page
// footer said it alone; the user, 2026-12-14: 狀態 版本 也顯示 Studio).
export function versionRows(vers, studio) {
  const rows = Object.entries(vers || {}).filter(([k]) => k !== "Studio");
  const at = rows.findIndex(([k]) => k === "agent");
  rows.splice(at < 0 ? rows.length : at + 1, 0, ["Studio", studio]);
  return rows;
}

export function fwGoBackNext(w, now, ans) {
  const out = { ...w };
  if (!ans) { out.gone = true; out.goSince = null; }
  else if (ans.ok && /^6\./.test(ans.text || "")) {
    // the agent: still there before its stop, or back because the go-back stopped short
    if (w.gone || now - w.since > 60000) out.back = ans.text;
  } else {
    out.gone = true;
    if (!w.goSince) out.goSince = now;
    else if (now - w.goSince >= FW_GOBACK_SETTLE) out.ok = true;
  }
  if (!out.ok && !out.back && now - w.since > FW_GOBACK_TIMEOUT) out.timeout = true;
  return out;
}

/* A reboot asked for on the page (agent 0.27.0, POST /grism/task/reboot): the switch answers for a while yet, goes,
   and is back when it answers as one that booted since. An answer alone proves nothing: the agent's sessions went with
   the boot, or -- through GRISM Manager, which signs in again by itself -- the boot time read off its uptime has
   moved. Without a session the agent answers 404, as GRISM's nginx does (401 is a level too low). `bootAt` (ms) is the
   boot before, null when it was not known. */
export const REBOOT_TIMEOUT = 900000;
export const bootTime = (sys, now) => (Number.isFinite(sys?.uptime_s) ? now - sys.uptime_s * 1000 : null);
export function rebootNext(w, now, ans) {
  const out = { ...w };
  if (!ans) out.gone = true;
  else if (w.gone && (ans.out || (ans.bootAt != null && (w.bootAt == null || ans.bootAt > w.bootAt + 30000)))) out.ok = true;
  if (!out.ok && now - w.since > REBOOT_TIMEOUT) out.timeout = true;
  return out;
}
export async function rebootStep(w, now, fetchFn = fetch) {
  let ans = null;
  try {
    const r = await fetchFn("/grism/task/get_system_status", { cache: "no-store", credentials: "include", signal: AbortSignal.timeout(5000) });
    // the manager's own answer for a switch it cannot reach, or the 5xx of something still starting: not the switch
    const out = r.status === 401 || r.status === 404;
    if (!r.headers?.get?.("x-gm-proxy") && (r.ok || out)) ans = { out, bootAt: r.ok ? bootTime(await r.json(), now) : null };
  } catch { ans = null; }
  return rebootNext(w, now, ans);
}

export async function fwGoBackStep(w, now, fetchFn = fetch) {
  let ans = null;
  try {
    const r = await fetchFn("/grism/task/get_version", { cache: "no-store" });
    // opened through GRISM Manager, a switch it cannot reach is answered by the manager itself, with X-GM-Proxy:
    // nothing answered, not the Go console
    ans = r.headers?.get?.("x-gm-proxy") ? null : { ok: r.ok, status: r.status, text: (await r.text()).split("\n")[0].trim() };
  } catch { ans = null; }
  return fwGoBackNext(w, now, ans);
}

export function fwGoBackText(w) {
  if (w.ok) return { title: "fw.go.ok", hint: "fw.go.okHint" };
  if (w.back) return { title: "fw.go.failed", hint: "fw.seeLog" };
  if (w.timeout) return { title: "fw.go.timeout", hint: "fw.go.timeoutHint" };
  return { title: "fw.go.waiting", hint: w.goSince ? "fw.go.settling" : w.gone ? "fw.go.rebooting" : "fw.go.stopping" };
}

/* Is this port of a service bound to the loopback address alone? (`local`, agent 0.20.1) */
export function svcPortLocal(s, port) {
  return Array.isArray(s?.local) && s.local.includes(port);
}

/* An ICMP check target in words: its name with the address, or the address (agent 0.23.0: several targets). */
export function icmpTargetLabel(tg) {
  return tg?.name ? `${tg.name} (${tg.target})` : String(tg?.target ?? "");
}
/* The targets a trigger is for (its IcmpTargets, addresses) in words, with the names the check gives them: "" for any. */
export function icmpTargetsText(t, ips, targets) {
  const list = (ips ?? []).filter(Boolean);
  if (!list.length) return "";
  return list.map((ip) => {
    const tg = (targets ?? []).find((x) => x.target === ip);
    return tg ? icmpTargetLabel(tg) : t("icmp.unknownTarget", { ip });
  }).join(t("au.sep"));
}
/* The ICMP check's triggers (GET /grisma/settings/icmp's `triggers`) in words: "目標無回應(FW) → 套用 Fail". */
export function icmpTriggerText(t, tr, targets) {
  const ev = (tr?.events ?? []).map((n) => t(n === AU_ICMP_DOWN ? "au.ev.icmp_down" : "au.ev.icmp_up")).join(t("au.sep"));
  const who = icmpTargetsText(t, tr?.targets, targets);
  const acts = (tr?.actions ?? []).map((a) => (a.on ? "" : t("au.s.off")) + (Number(a.kind) === 2
    ? t("au.s.local", { f: String(a.file || "?").replace(/\.zip$/, "") }) : t("au.k." + (AU_KINDS[a.kind] || "?"))));
  return ev + (who ? t("icmp.forTarget", { who }) : (targets ?? []).length > 1 ? t("icmp.forAny") : "")
    + " → " + (acts.length ? acts.join(t("au.sep")) : t("au.noActions"));
}
/* A target's own br0 address as the form writes it: "a.b.c.d/n" (n from its netmask), or the address alone. */
export function icmpSipText(sip, netmask) {
  if (!sip) return "";
  const bits = String(netmask || "").split(".").map(Number);
  if (bits.length !== 4 || bits.some((b) => !(b >= 0 && b <= 255))) return sip;
  const n = bits.reduce((acc, b) => acc + b.toString(2).split("").filter((c) => c === "1").length, 0);
  return `${sip}/${n}`;
}
/* The check's settings as the ICMP page edits them: the first target's port, when it names none (a check before agent
   0.23.0), is the one the saved configurations send it to. */
export function icmpForm(data) {
  if (!data) return null;
  const tgs = (data.targets ?? []).map((x, i) => ({ name: x.name || "", target: x.target || "",
    port: x.port || (i === 0 ? data.port || "" : ""), sip: icmpSipText(x.sip, x.netmask) }));
  return { enable: !!data.enable, sip: data.sip || "", netmask: data.netmask || "", targets: tgs };
}
/* What keeps the form from being saved: [{i, field}] (i -1: the check itself). */
export function icmpFormProblems(f) {
  const out = [];
  if (!f) return out;
  const ip = (s) => IPV4.test(String(s ?? "").trim());
  const tgs = f.targets ?? [];
  if (f.enable && !ip(f.sip)) out.push({ i: -1, field: "sip" });
  if (f.enable && !tgs.length) out.push({ i: -1, field: "targets" });
  const seen = new Set();
  tgs.forEach((x, i) => {
    const a = String(x.target ?? "").trim();
    if (!ip(a) || seen.has(a)) out.push({ i, field: "target" });
    seen.add(a);
    if (tgs.length > 1 && !x.port) out.push({ i, field: "port" });
    const sip = String(x.sip ?? "").trim();
    if (sip && !/^(\d+\.){3}\d+(\/([0-9]|[12]\d|3[0-2]))?$/.test(sip)) out.push({ i, field: "sip" });
    else if (sip && !ip(sip.split("/")[0])) out.push({ i, field: "sip" });
  });
  return out;
}

export function fmtTime(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
export function fmtBytes(n) {
  const v = Number(n) || 0;
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0, x = v;
  while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; }
  return (i ? x.toFixed(1) : String(x)) + " " + u[i];
}

/* A commit's plan as one short line: "flows 3 kept, 1 changed, 1 added; groups 1 added" (words from `w`). */
/* A flow's actions in a few words: "+VLAN 105 → P53", "→ P6", "→ local", "丟棄". */
export function flowActionsText(t, actions) {
  const toks = String(actions ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!toks.length || (toks.length === 1 && toks[0] === "drop")) return t("ov.drop");
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i];
    const vid = /^set_field:(\d+)->vlan_vid$/.exec(toks[i + 1] || "");
    if (/^push_vlan:/.test(a) && vid) { out.push("+VLAN " + vid[1]); i++; continue; }
    if (a === "pop_vlan" || a === "strip_vlan") { out.push("−VLAN"); continue; }
    if (a === "LOCAL" || a === "output:LOCAL") { out.push("→ local"); continue; }
    let m = /^output:(\S+)$/.exec(a);
    if (m) { out.push("→ " + m[1]); continue; }
    m = /^group:(\d+)$/.exec(a);
    if (m) { out.push("→ " + t("ov.group", { n: m[1] })); continue; }
    out.push(a);
  }
  return out.join(" ");
}
/* What made a flow: "規則 P5" / "巨集 extend_grism". */
function overlapWho(t, by) {
  return by ? t(by.kind === "macro" ? "ov.macro" : "ov.rules", { n: by.name }) : "";
}
/* One overlap of POST /grisma/config/check or commit (agent 0.23.2): a port's flows made twice with other actions, the
   switch keeping one -- a rule without conditions on a port a macro takes too. */
export function overlapText(t, o) {
  const one = (x) => { const w = overlapWho(t, x.by); const a = flowActionsText(t, x.actions); return w ? `${w}(${a})` : `「${a}」`; };
  const port = o.port === "LOCAL" ? "local" : o.port;
  const on = (o.sources ?? []).filter(Boolean).map((x) => overlapWho(t, x)).join(t("au.sep"));
  return t("ov.text", { port, on: on ? t("ov.on", { on }) : "", kept: one(o.kept), lost: (o.lost ?? []).map(one).join(t("au.sep")) });
}

export function planText(plan, w) {
  if (!plan || !plan.flows) return "";
  const part = (o, keys) => keys.filter((k) => o[k]).map((k) => `${o[k]} ${w[k]}`).join(", ");
  const f = part(plan.flows, ["kept", "changed", "added", "removed"]);
  const g = plan.groups ? part(plan.groups, ["kept", "added", "removed"]) : "";
  return [f && `${w.flows} ${f}`, g && `${w.groups} ${g}`].filter(Boolean).join("; ") || w.nothing;
}

/* A revision's state in the history: "pending" (waiting for its confirmation), "rolledBack", "confirmed",
   "current" (the running one) or "". */
export function revState(h, running, pending) {
  if (pending && pending.rev === h.rev) return "pending";
  if (h.rolled_back) return "rolledBack";
  if (running && h.rev === running) return "current";
  if (h.confirmed) return "confirmed";
  return "";
}

/* The alerts' severity order: critical first. */
const SEV = { critical: 0, major: 1, warning: 2, minor: 3, info: 4 };
export const sortAlerts = (xs) => (xs || []).slice().sort((a, b) => (SEV[a.severity] ?? 5) - (SEV[b.severity] ?? 5) || (b.since || 0) - (a.since || 0));

// cpu_usage is [the whole box, cpu0, cpu1, ...]: the first is not a core (the AS4610's two were drawn as three).
export function cpuParts(list) {
  const v = (Array.isArray(list) ? list : []).map((x) => Number(x) || 0);
  return { total: v.length ? Math.round(v[0]) : null, cores: v.length > 1 ? v.slice(1) : [] };
}

/* A system status's memory as a percentage used. */
export function memPct(mem) {
  if (!Array.isArray(mem) || !mem[0]) return null;
  return Math.round(((mem[0] - mem[1]) / mem[0]) * 100);
}

/* The events page's list: the last 500 (newest first) followed by those read back before them (往前再載入), each
   once, newest first (agent 0.22.0). */
export function mergeEvents(recent, older) {
  if (!recent) return null;
  const seen = new Set();
  const out = [];
  for (const e of [...recent, ...(older || [])]) {
    if (e && !seen.has(e.id)) { seen.add(e.id); out.push(e); }
  }
  return out.sort((a, b) => b.id - a.id);
}

/* What an event carries besides its line, as [key, value] rows for its open view: its data but the whole text (shown
   above them) and the log line's own marks. */
export function eventDetail(e) {
  const d = e?.data && typeof e.data === "object" ? e.data : {};
  const rows = [["id", String(e?.id ?? "")]];
  for (const [k, v] of Object.entries(d)) {
    if (k === "full" || k === "source" || v === null || v === undefined || v === "") continue;
    rows.push([k, typeof v === "object" ? JSON.stringify(v) : String(v)]);
  }
  return rows;
}


/* The switch chip's rule tables (流表, get_system_status `flow_tables` since agent 0.28.0) with their fill, the
   fullest first; null from an agent that does not say. */
export function flowTables(sys) {
  if (!Array.isArray(sys?.flow_tables)) return null;
  return sys.flow_tables.filter((x) => x.max > 0)
    .map((x) => { const pct = Math.round((x.used / x.max) * 1000) / 10; return { ...x, pct, tone: pct >= 90 ? "bad" : pct >= 80 ? "warn" : "ok" }; })
    .sort((a, b) => b.pct - a.pct);
}

/* ===================== alert settings (the agent's alerts.py: GRISM's rules, traps, e-mail, webhooks) ===================== */
/* Every rule has enable and sustain; the measured ones a threshold and a clear margin (how far below the threshold
   the value must fall before the alert clears), the drop rules a floor in drops a second. */
export const ALERT_RULES = {
  cpu: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  memory: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  disk: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  temperature: { unit: "°C", fields: ["threshold", "clear", "sustain"] },
  fan: { fields: ["sustain"] },
  psu: { fields: ["sustain"] },
  link_down: { fields: ["sustain"] },
  in_drops: { unit: "%", fields: ["threshold", "clear", "min_pps", "sustain"] },
  out_drops: { unit: "%", fields: ["threshold", "clear", "min_pps", "sustain"] },
  port_errors: { unit: "/s", fields: ["threshold", "clear", "sustain"] },
  optics: { fields: ["sustain"] },
  flow_table: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  icmp: { fields: ["sustain"] },
};
const ALERT_LIMITS = { threshold: [0, 1000], clear: [0, 1000], sustain: [0, 86400], min_pps: [0, 100000000] };
const s_ = (v) => (v == null ? "" : String(v));
const n_ = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);

export function parseAlertRules(payload) {
  const byId = new Map((payload?.rules ?? []).map((r) => [r.id, r]));
  return Object.keys(ALERT_RULES).filter((id) => byId.has(id)).map((id) => {
    const r = byId.get(id), out = { id, enable: r.enable === true };
    for (const f of ALERT_RULES[id].fields) out[f] = r[f] ?? "";
    return out;
  });
}
/* What stops a save: [{id, field}] of the fields that are wrong. */
export function alertRulesProblems(rules) {
  const out = [];
  for (const r of rules ?? []) {
    for (const f of ALERT_RULES[r.id]?.fields ?? []) {
      const raw = String(r[f] ?? "").trim(), v = Number(raw), [lo, hi] = ALERT_LIMITS[f];
      const whole = f === "sustain" || f === "min_pps";
      if (raw === "" || !Number.isFinite(v) || v < lo || v > hi || (whole && !Number.isInteger(v))) out.push({ id: r.id, field: f });
    }
    if (!out.some((p) => p.id === r.id) && ALERT_RULES[r.id]?.fields.includes("clear") && Number(r.threshold) > 0
        && Number(r.clear) >= Number(r.threshold))
      out.push({ id: r.id, field: "clear" });
  }
  return out;
}
export const alertRulesPayload = (rules) => (rules ?? []).map((r) => {
  const out = { id: r.id, enable: !!r.enable };
  for (const f of ALERT_RULES[r.id]?.fields ?? []) out[f] = Number(r[f]);
  return out;
});

/* SNMP trap targets (SNMPv2c), GRISM's shape. */
export const MAX_TRAP_TARGETS = 8;
export const mkTrapTarget = () => ({ enable: true, host: "", port: 162, community: "public" });
export const parseTrapTargets = (payload) => (payload?.trap_targets ?? []).map((t) => ({
  enable: t?.enable === true, host: s_(t?.host), port: n_(t?.port, 162), community: s_(t?.community) || "public",
}));
export function trapTargetsProblems(targets) {
  const out = [];
  (targets ?? []).forEach((t, i) => {
    if (!/^[A-Za-z0-9.:_-]{1,253}$/.test(String(t.host ?? "").trim())) out.push({ row: i, field: "host" });
    const p = Number(t.port);
    if (String(t.port ?? "").trim() === "" || !Number.isInteger(p) || p < 1 || p > 65535) out.push({ row: i, field: "port" });
    if (!/^[\x21-\x7e]{1,64}$/.test(String(t.community ?? ""))) out.push({ row: i, field: "community" });
  });
  if ((targets ?? []).length > MAX_TRAP_TARGETS) out.push({ row: -1, field: "count" });
  return out;
}
export const trapTargetsPayload = (targets) => (targets ?? []).map((t) => ({
  enable: !!t.enable, host: String(t.host ?? "").trim(), port: Number(t.port), community: String(t.community ?? ""),
}));

/* E-mail (alertmail.py): one SMTP server, up to eight recipients; a kept password shows as ********, which the agent
   takes as "keep it", and an emptied field clears it. */
export const MAX_MAIL_RECIPIENTS = 8;
export const MAIL_KEEP = "********";
export const MAIL_SECURITY = ["starttls", "ssl", "none"];
export const MAIL_PORTS = { starttls: 587, ssl: 465, none: 25 };
const MAIL_ADDR = /^[^\s@<>,;:"()[\]\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
export function parseAlertEmail(p, uiLang = "en") {
  const fresh = !p?.enable && !s_(p?.server);
  const ui = String(uiLang ?? "").startsWith("zh") ? "zh" : "en";
  return {
    enable: p?.enable === true, server: s_(p?.server), port: n_(p?.port, 587),
    security: MAIL_SECURITY.includes(p?.security) ? p.security : "starttls", verify: p?.verify !== false,
    username: s_(p?.username), password: p?.password_set ? MAIL_KEEP : "",
    from: s_(p?.from), to: Array.isArray(p?.to) ? p.to.map(String).join("\n") : "",
    cleared: p?.cleared !== false, lang: fresh ? ui : (p?.lang === "zh" ? "zh" : "en"),
  };
}
export const mailRecipients = (text) => String(text ?? "").split(/[\s,;]+/).map((a) => a.trim()).filter(Boolean);
/* The fields that would be refused: only an enabled set must be complete; a test needs the same (test = true). */
export function alertEmailProblems(m, test = false) {
  if (!m) return [];
  const out = [];
  const need = m.enable || test;
  const server = String(m.server ?? "").trim();
  if (server ? !/^[A-Za-z0-9.:_-]{1,253}$/.test(server) : need) out.push("server");
  const port = Number(m.port);
  if (String(m.port ?? "").trim() === "" || !Number.isInteger(port) || port < 1 || port > 65535) out.push("port");
  const from = String(m.from ?? "").trim();
  if (from ? !MAIL_ADDR.test(from) : need) out.push("from");
  const to = mailRecipients(m.to);
  if ((need && to.length === 0) || to.length > MAX_MAIL_RECIPIENTS || to.some((a) => !MAIL_ADDR.test(a))) out.push("to");
  for (const k of ["username", "password"]) if (String(m[k] ?? "").length > 128 || /[\r\n]/.test(String(m[k] ?? ""))) out.push(k);
  return out;
}
export const alertEmailPayload = (m) => ({
  enable: !!m.enable, server: String(m.server ?? "").trim(), port: Number(m.port), security: m.security,
  verify: !!m.verify, username: String(m.username ?? "").trim(), password: String(m.password ?? ""),
  from: String(m.from ?? "").trim(), to: mailRecipients(m.to), cleared: !!m.cleared, lang: m.lang === "zh" ? "zh" : "en",
});
/* A new encryption choice takes its usual port along, unless the port was set to something of its own. */
export function alertEmailSecurity(m, security) {
  const usual = Object.values(MAIL_PORTS).includes(Number(m.port));
  return { ...m, security, port: usual ? MAIL_PORTS[security] : m.port };
}

/* Webhooks (events.py): name, url, secret, the kinds it takes ([] = every kind). */
export const WH_KINDS = ["alert", "config", "auth", "system", "firmware"];
export const MAX_WEBHOOKS = 8;
export function webhookProblems(hooks) {
  const out = [], names = new Set();
  (hooks ?? []).forEach((h, i) => {
    const name = String(h.name ?? "");
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(name) || names.has(name)) out.push({ row: i, field: "name" });
    names.add(name);
    if (!/^https?:\/\/[^\s/]+(\/\S*)?$/.test(String(h.url ?? ""))) out.push({ row: i, field: "url" });
    if (String(h.secret ?? "").length > 128) out.push({ row: i, field: "secret" });
  });
  if ((hooks ?? []).length > MAX_WEBHOOKS) out.push({ row: -1, field: "count" });
  return out;
}

/* An alert as words in the page's language: the agent's text is English; the rules it knows are said again with `t`
   (at.<rule>), anything else as the agent wrote it. */
const numText = (v) => (typeof v === "number" ? String(Math.round(v * 100) / 100) : v == null ? "" : String(v));
export function alertText(a, t) {
  if (!a || !ALERT_RULES[a.rule]) return a?.text ?? "";
  const roles = String(a.detail ?? "").split(",").filter(Boolean).map((r) => t("at.role." + r)).join(t("at.roleSep"));
  const detail = a.rule === "fan" ? (t("at.fan." + a.detail) === "at.fan." + a.detail ? s_(a.detail) : t("at.fan." + a.detail))
    : a.rule === "flow_table" ? s_(a.detail).replace(" of ", " / ") : s_(a.detail);
  // the ICMP check with no trigger applying a configuration when its target stops answering (agent 0.20.0)
  const key = a.rule === "icmp" && !detail ? "at.icmpBare" : "at." + a.rule;
  const s = t(key, { subject: a.subject ?? "", value: numText(a.value), detail: a.rule === "link_down" ? roles : detail,
    pps: numText(a.detail) });
  return s === key ? a.text ?? "" : s;
}

/* 自動動作: the Go www's event triggers (www.json EventTrigger) as the agent runs them (automation.py). The page edits
   them in the Go www's own shape; what the events and actions are comes from the agent (`catalogue`). */
export const AU_KINDS = { 1: "syslog", 2: "local", 3: "remote", 4: "switch", 5: "enable", 6: "disable", 7: "sync",
  8: "keepEnable", 9: "keepDisable", 10: "keepSync" };
// "log" is the agent's own events 100, 告警與事件紀錄 -- every event of its list since agent 0.22.0, every line of its
// log before (the System page's syslog targets until agent 0.18.0) -- and 101, the alerts' lines; "icmp" its ICMP check's 102 / 103 (agent 0.20.0)
export const AU_GROUPS = ["log", "icmp", "link", "traffic", "resource", "power", "system", "access", "config", "files"];
export const AU_LOG_EVENT = 100, AU_ALERT_EVENT = 101, AU_ICMP_DOWN = 102, AU_ICMP_UP = 103;
export const AU_WATCH = new Set([2, 3, 4, 5, 6, 7]);
export const AU_TARGET = new Set([4, 5, 6, 7, 8, 9, 10]);
export const AU_MAX_TRIGGERS = 64, AU_MAX_ACTIONS = 16;
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
export const auIsIp = (s) => IPV4.test(String(s ?? "")) || /^[0-9A-Fa-f:]+:[0-9A-Fa-f:.]*$/.test(String(s ?? ""));
export function auThreshold(n) {
  const v = Number(n);
  return v >= 1e9 ? v / 1e9 + "G" : v >= 1e6 ? v / 1e6 + "M" : v >= 1e3 ? v / 1e3 + "k" : String(v);
}
/* An event's words: its own key (au.ev.<key>), the traffic ones from their kind and threshold. */
export function auEventLabel(t, n, cat) {
  const e = (cat?.events ?? []).find((x) => x.n === Number(n));
  if (!e) return "#" + n;
  if (e.group === "traffic") {
    const m = /^(.*)_(\d+)$/.exec(e.key);
    return t("au.tr." + m[1], { n: auThreshold(m[2]) });
  }
  const s = t("au.ev." + e.key);
  return s === "au.ev." + e.key ? e.key : s;
}
export function auBlankAction(kind = 1) {
  const k = Number(kind);
  const a = { ActionType: k, Activate: true };
  if (k === 1) Object.assign(a, { SendSyslogDestinationIpAddress: "", SendSyslogDestinationPort: 514, SendSyslogSourcePort: 0 });
  if (AU_WATCH.has(k)) a.LinkStateWatchPort = [];
  if (AU_TARGET.has(k)) a.LinkStateTargetPort = [];
  if (k === 2) a.SetLocalTaskFilename = "";
  if (k === 3) Object.assign(a, { SetRemoteTaskHostname: "", SetRemoteTaskPort: 443, SetRemoteTaskUsername: "",
    SetRemoteTaskPasswordHash: "", SetRemoteTaskFilename: "" });
  if (k === 10) a.LinkStateSyncUpPort = "";
  return a;
}
/* An action changed to another kind keeps what the two kinds share (the watched and the target ports). */
export function auChangeKind(a, kind) {
  const b = auBlankAction(kind);
  for (const f of ["LinkStateWatchPort", "LinkStateTargetPort"]) if (f in b && Array.isArray(a[f])) b[f] = a[f];
  b.Activate = a.Activate;
  return b;
}
// no action yet: every event can be chosen first, and the action added then starts as a kind that runs for them
export const auBlankTrigger = () => ({ Name: "", Activate: true, EventTypes: [], Actions: [] });
// a syslog server getting every event of the switch (告警與事件紀錄), where a System page target got its log
export const auLogTrigger = () => ({ Name: "Syslog", Activate: true, EventTypes: [AU_LOG_EVENT], Actions: [auBlankAction(1)] });
/* What 新增 offers (the user, 2026-12-14: 自動動作 設定有點太複雜): the usual triggers made, the rest to fill in. A
   template may make several (the ICMP check's switch: one trigger for each way). Since agent 0.20.0 a syslog action
   sends the events alone (告警與事件紀錄, 告警紀錄), so no template sends one for another event. */
export const AU_TEMPLATES = [
  ["log", auLogTrigger],
  ["alertSyslog", () => ({ Name: "", Activate: true, EventTypes: [AU_ALERT_EVENT], Actions: [auBlankAction(1)] })],
  ["icmpSwitch", () => [{ Name: "", Activate: true, EventTypes: [AU_ICMP_DOWN], Actions: [auBlankAction(2)] },
    { Name: "", Activate: true, EventTypes: [AU_ICMP_UP], Actions: [auBlankAction(2)] }]],
  ["linkFollow", () => ({ Name: "", Activate: true, EventTypes: [16], Actions: [auBlankAction(7)] })],
  ["linkTask", () => ({ Name: "", Activate: true, EventTypes: [17], Actions: [auBlankAction(2)] })],
  ["blank", auBlankTrigger],
];
/* The triggers a template makes, always a list. */
export const auFromTemplate = (key) => {
  const mk = AU_TEMPLATES.find(([k]) => k === key)?.[1];
  if (!mk) return [];
  const made = mk();
  return Array.isArray(made) ? made : [made];
};
/* The events any of a trigger's actions runs for (null: no action yet, every event can be chosen) -- the others are
   greyed on the page (the user, 2026-12-14: 其他不支援的就disable). */
export function auAllowedEvents(cat, actions) {
  if (!(actions ?? []).length) return null;
  const out = new Set();
  for (const a of actions) for (const n of (cat?.actions ?? []).find((x) => x.n === Number(a.ActionType))?.events ?? []) out.add(n);
  return out;
}
/* The kinds of action that run for one of the events (null: no event chosen yet, every kind can be). */
export function auAllowedKinds(cat, events) {
  if (!(events ?? []).length) return null;
  return new Set((cat?.actions ?? []).filter((a) => (events ?? []).some((e) => a.events.includes(Number(e)))).map((a) => a.n));
}
/* The kind a new action of a trigger starts as: the first of the list's order that runs for its events. */
export function auFirstKind(cat, events) {
  const ok = auAllowedKinds(cat, events);
  if (!ok) return 1;
  for (const [, ks] of AU_KIND_GROUPS) for (const k of ks) if (ok.has(k)) return k;
  return 1;
}
/* The kinds of action in three groups, for the kind's list. */
export const AU_KIND_GROUPS = [["notify", [1]], ["config", [2, 3]], ["port", [6, 5, 4, 7, 9, 8, 10]]];
/* A trigger's events in a few words: a group chosen whole by its name, the rest by theirs, past `max` a count. */
export function auEventsSummary(t, events, cat, max = 4) {
  const chosen = new Set((events ?? []).map(Number));
  if (!chosen.size) return t("au.noEvents");
  const parts = [];
  for (const g of AU_GROUPS) {
    const all = (cat?.events ?? []).filter((e) => e.group === g);
    const sel = all.filter((e) => chosen.has(e.n));
    if (!sel.length) continue;
    if (sel.length === all.length && all.length > 2) parts.push(t("au.sumGroup", { g: t("au.g." + g) }));
    else for (const e of sel) parts.push(auEventLabel(t, e.n, cat));
  }
  for (const n of chosen) if (!(cat?.events ?? []).some((e) => e.n === n)) parts.push("#" + n);
  const sep = t("au.sep");
  return parts.length > max ? parts.slice(0, max).join(sep) + t("au.andMore", { n: parts.length - max }) : parts.join(sep);
}
/* An action in words: what it does and to what. */
export function auActionSummary(t, a) {
  const k = Number(a?.ActionType);
  const ports = (v) => ((v ?? []).length ? v.join(t("au.sep")) : t("au.s.noPort"));
  const watch = AU_WATCH.has(k) && (a.LinkStateWatchPort ?? []).length ? t("au.s.watch", { p: a.LinkStateWatchPort.join(t("au.sep")) }) : "";
  const ip = String(a?.SendSyslogDestinationIpAddress ?? "").trim();
  const s = k === 1 ? (ip ? t("au.s.syslog", { to: ip + ":" + (Number(a.SendSyslogDestinationPort) || 514) }) : t("au.s.syslogNone"))
    : k === 2 ? t("au.s.local", { f: String(a.SetLocalTaskFilename || "?").replace(/\.zip$/, "") })
    : k === 3 ? t("au.s.remote", { host: a.SetRemoteTaskHostname || "?", f: String(a.SetRemoteTaskFilename || "?").replace(/\.zip$/, "") })
    : k === 10 ? t("au.s.keepSync", { p: ports(a.LinkStateTargetPort), f: a.LinkStateSyncUpPort || "?" })
    : AU_KINDS[k] ? t("au.s." + AU_KINDS[k], { p: ports(a.LinkStateTargetPort) }) : "#" + k;
  return (a?.Activate ? "" : t("au.s.off")) + s + watch;
}
/* Whether an action of this kind runs for any of the events (the catalogue's per-kind list). */
export function auRunsFor(cat, kind, events) {
  const a = (cat?.actions ?? []).find((x) => x.n === Number(kind));
  return !!a && (events ?? []).some((e) => a.events.includes(Number(e)));
}
/* What keeps a list from being applied: [{ti, ai, field}] (ai -1: the trigger itself). An action switched off, or in a
   trigger switched off, only needs its numbers to be numbers -- the Go www kept placeholders in those. */
export function auProblems(triggers, { ports = [], saved = null } = {}) {
  const out = [], known = new Set(ports);
  const port = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 65535; };
  (triggers ?? []).forEach((tr, ti) => {
    if (String(tr.Name ?? "").length > 80) out.push({ ti, ai: -1, field: "Name" });
    (tr.Actions ?? []).forEach((a, ai) => {
      const on = tr.Activate && a.Activate, k = Number(a.ActionType);
      const bad = (field) => out.push({ ti, ai, field });
      if (k === 1) {
        if (on && !auIsIp(a.SendSyslogDestinationIpAddress)) bad("SendSyslogDestinationIpAddress");
        if (!port(a.SendSyslogDestinationPort)) bad("SendSyslogDestinationPort");
        const sp = Number(a.SendSyslogSourcePort);
        if (!(Number.isInteger(sp) && sp >= 0 && sp <= 65535)) bad("SendSyslogSourcePort");
      }
      if (k === 2 && on && (!a.SetLocalTaskFilename || (saved && !saved.includes(a.SetLocalTaskFilename)))) bad("SetLocalTaskFilename");
      if (k === 3) {
        if (on && !/^[A-Za-z0-9.:\-_]+$/.test(String(a.SetRemoteTaskHostname ?? ""))) bad("SetRemoteTaskHostname");
        if (!port(a.SetRemoteTaskPort)) bad("SetRemoteTaskPort");
        if (on && !String(a.SetRemoteTaskUsername ?? "").trim()) bad("SetRemoteTaskUsername");
        if (on && !a.Password && !a.SetRemoteTaskPasswordHash) bad("Password");
        if (on && !String(a.SetRemoteTaskFilename ?? "").trim()) bad("SetRemoteTaskFilename");
      }
      if (AU_TARGET.has(k) && on && !(a.LinkStateTargetPort ?? []).length) bad("LinkStateTargetPort");
      if (k === 10 && on && !a.LinkStateSyncUpPort) bad("LinkStateSyncUpPort");
      if (on && ports.length) for (const f of ["LinkStateWatchPort", "LinkStateTargetPort"])
        if ((a[f] ?? []).some((p) => !known.has(p))) bad(f);
    });
  });
  return out;
}
/* The list as sent: numbers as numbers, a typed password as `Password` (the agent hashes it), the kept one's
   fingerprint otherwise. */
export function auPayload(triggers) {
  return (triggers ?? []).map((tr) => ({
    ...tr, EventTypes: (tr.EventTypes ?? []).map(Number),
    Actions: (tr.Actions ?? []).map((a) => {
      const b = { ...a, ActionType: Number(a.ActionType) };
      for (const f of ["SendSyslogDestinationPort", "SendSyslogSourcePort", "SetRemoteTaskPort"]) if (f in b) b[f] = Number(b[f]);
      if (b.Password) delete b.SetRemoteTaskPasswordHash; else delete b.Password;
      return b;
    }),
  }));
}
