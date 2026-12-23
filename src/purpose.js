/* What a configuration does, in sentences, read off its rules (2.456.0; the user: 針對首頁這份設定在做什麼 的推測
   有可能在更精準嗎? -> 照這個方向做).

   The page used to say a sentence for each word it met in the document -- "heartbeat" anywhere was a failover,
   "443" anywhere web traffic, an unused filter as good as one in a chain. Nothing here goes by words: every
   sentence comes from a chain's rows as the engine walks them, so it can name the rows it stands on (`refs`), and
   what cannot be told from the rows is left out.

   How it reads:
   - policy(): a table with the filters that are not about the packet decided -- link down and heartbeat misses by an
     assumed set of failures, an empty filter by its blockifempty -- which leaves the packet's own conditions, top to
     bottom, down to the row every other packet takes. With no failure that is what the box does; with some, what it
     does then. The failure sentences are found by asking, not by the filter being there.
   - the ports' parts: the two ends of a line (each sends to the other), a device in line (a heartbeat target's two
     ports; or a port each end reaches by the same condition), a MEC box's base-station, core and edge sides (GTP taken
     off and put on), a tunnel (wrapped, unwrapped); the rest is read table by table.
   - lines, or tables, that do the same are told once.

   readPurpose() answers [{text, refs: [{ports, rows, at}], sub: [...], more}]: `at` the chains' places in the document,
   which are the rules tables' (docRules gives one a chain), `more` how many sentences were left out of `sub`. */
import { ACT_MODS, FIELD_INDEX, chainRules, describeCriterion, hasAnyFind, heartbeatTarget, isStateFilter, inputIntent, linkpairIntent } from "./grism-core.js";

const EVENTS_MAX = 8;      // failures a line's every combination is tried for (2^8)
const ITEMS_MAX = 4;       // conditions named in one sentence
const SUBS_MAX = 8;        // sentences under one heading
const NONE = { drop: false, sends: [], mode: "" };

const uniq = (a) => [...new Set(a)];
const portKey = (p) => { const m = String(p).match(/^([A-Za-z]*)(\d+)(.*)$/); return m ? [m[1], Number(m[2]), m[3]] : [String(p), 0, ""]; };
export const byPort = (a, b) => { const x = portKey(a), y = portKey(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); };
const splitPorts = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

/* what one <out> of a custom output is for, out of its modifiers */
function outputKind(o, tunnels) {
  const mods = (o?.mods ?? []).filter((m) => m && m.k);
  const has = (k, v) => mods.some((m) => m.k === k && (v === undefined || String(m.val ?? "").trim() === v));
  const val = (k) => String(mods.find((m) => m.k === k)?.val ?? "").trim();
  const off = has("stripping", "gtp"), on = has("tagging", "gtp2");
  if (off && on) return { k: "ue2ue" };
  if (off) return { k: "edge", gw: val("gateway") || val("modify_dstmac") };
  if (on) return { k: "ran" };
  if (has("arp_reply_target_mac") || has("arp_reply_default_mac")) return { k: "arp" };
  if (has("icmp_reply")) return { k: "ping" };
  if (has("dns_response_ipv4") || has("dns_response_ipv6")) return { k: "dns", ip: val("dns_response_ipv4") || val("dns_response_ipv6") };
  if (has("redirect2safeweb")) return { k: "safeweb", ip: val("redirect2safeweb") };
  const wrap = has("tagging", "l2gre") ? "L2GRE" : has("tagging", "vxlan") || mods.some((m) => m.k.startsWith("vxlan_")) ? "VXLAN" : mods.some((m) => m.k.startsWith("nvgre_")) ? "NVGRE" : "";
  const bare = ["gre", "vxlan"].find((v) => has("stripping", v));
  if (wrap && bare) return { k: "relay", tun: wrap };
  if (wrap) return { k: "wrap", tun: wrap, vlan: val("Q") || val("QinQ") };
  if (bare && tunnels) return { k: "unwrap", tun: bare === "gre" ? "L2GRE" : "VXLAN" };
  if (has("dip")) return { k: "mirrorip", ip: val("dip") };
  const strip = mods.filter((m) => m.k === "stripping" && String(m.val).trim() !== "vlan").map((m) => String(m.val).trim());
  return strip.length ? { k: "strip", what: strip.join(", ") } : { k: "plain" };
}
const TUNNEL = new Set(["wrap", "unwrap", "relay"]);

function reader(doc, ctx) {
  const { t, hbTargets = [], deviceFilters = [], loopPorts = [], portDescs = {} } = ctx;
  const zh = t.lang === "zh-TW";
  const F = (key, vars = {}) => t(key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const sep = zh ? "、" : ", ", list = (a) => a.join(sep);
  const filters = new Map((doc.filters ?? []).map((f) => ["F" + f.id, f]));
  const held = new Map((deviceFilters ?? []).map((d) => ["F" + d.id, d]));
  const outputs = new Map((doc.outputs ?? []).map((o) => ["O" + o.id, o]));
  const filterOf = (id) => filters.get(id) ?? held.get(id)?.f ?? null;
  const tunnels = (doc.outputs ?? []).some((o) => { const k = outputKind(o, false).k; return k === "wrap" || k === "relay"; });

  /* ---- filters ---- */
  const kinds = new Map();
  const kindOf = (id) => {
    if (!kinds.has(id)) {
      const f = filterOf(id), n = held.get(id)?.refs;
      kinds.set(id, !f ? "packet" : !hasAnyFind(f.root) ? (n > 0 ? "packet" : f.blockifempty === "yes" ? "never" : "always") : isStateFilter(f) ? "state" : "packet");
    }
    return kinds.get(id);
  };
  // a failure: a port's link, or a heartbeat target's miss
  const events = new Map();
  const eventOf = (n) => {
    const v = String(n.val ?? "").trim();
    if (n.field === "grism.port.linkdown") { const k = "link:" + v; if (!events.has(k)) events.set(k, { k, port: v }); return k; }
    const hit = heartbeatTarget(n.field, n.val, hbTargets)?.target;
    const k = hit ? "hb:" + hit.id : `hb:${n.field}:${v}`;
    if (!events.has(k)) events.set(k, { k, hb: hit ?? null, num: v });
    return k;
  };
  const holds = (n, down) => {
    if (n.t === "find") { const hit = down.has(eventOf(n)); return n.rel === "!=" ? !hit : hit; }
    const kids = (n.children ?? []).filter((c) => c.t === "find" || hasAnyFind(c)).map((c) => holds(c, down));
    return n.t === "not" ? !kids.some(Boolean) : n.t === "and" ? kids.every(Boolean) : kids.some(Boolean);
  };
  const eventsIn = (f) => { const s = []; (function w(n) { if (!n) return; if (n.t === "find") s.push(eventOf(n)); (n.children ?? []).forEach(w); })(f?.root); return s; };

  /* ---- tables ---- */
  const tables = (doc.chains ?? []).map((c, i) => {
    const rows = chainRules(c, { ...ctx, filters: doc.filters ?? [], outputs: doc.outputs ?? [] }).map((r, j) => ({ ...r, n: j + 1 }));
    const ev = new Set();
    rows.forEach((r) => [...r.conds, ...r.implied].forEach((s) => s.toks.forEach((k) => { if (kindOf(k.id) === "state") eventsIn(filterOf(k.id)).forEach((e) => ev.add(e)); })));
    return { i, cid: c.cid, ports: uniq(splitPorts(c.ports || "P0")), rows, events: [...ev] };
  });
  const send = (tok) => {
    const o = outputs.get(tok);
    if (o) { const port = String(o.port ?? "").trim(); return { port, ...outputKind(o, tunnels), out: tok }; }
    return { port: tok, k: "plain" };
  };
  const actsOf = (row) => {
    const r = { drop: false, sends: [], mode: "" };
    row.acts.forEach((a) => {
      if (a.kind === "drop") { r.drop = true; return; }
      const toks = a.kind === "out" ? [a.id] : a.ports;
      toks.map(send).filter((s) => s.port && s.port !== "0").forEach((s) => r.sends.push(s));
      if (a.mode === "loadBalance") r.mode = "lb";
    });
    if (r.sends.length) r.drop = false;
    return r;
  };
  const sigSend = (s) => [s.k, s.port, s.gw, s.vlan, s.ip, s.what].filter(Boolean).join("|");
  const sigAct = (a) => (a.drop ? "drop" : a.sends.map(sigSend).sort().join("&") + a.mode);
  const cache = new Map();
  const policy = (tb, down = new Set()) => {
    const key = tb.i + "/" + [...down].filter((e) => tb.events.includes(e)).sort().join(",");
    if (cache.has(key)) return cache.get(key);
    const rows = [];
    for (const r of tb.rows) {
      const steps = [];
      let dead = false;
      for (const s of r.conds) {
        const and = s.op === "and", keep = [];
        let v = null;
        for (const k of s.toks) {
          const kind = kindOf(k.id);
          if (kind === "packet") { keep.push({ id: k.id, neg: k.neg, tok: k }); continue; }
          let x = kind === "state" ? holds(filterOf(k.id).root, down) : kind === "always";
          if (k.neg) x = !x;
          if (and ? !x : x) { v = x; break; }
        }
        if (v === null && !keep.length) v = and;
        if (v === false) { dead = true; break; }
        if (v === true) continue;
        const sig = (keep.length > 1 ? (and ? "&" : "|") : "") + keep.map((k) => (k.neg ? "!" : "") + k.id).sort().join(",");
        if (!steps.some((x) => x.sig === sig)) steps.push({ op: and ? "and" : "or", toks: keep, sig });
      }
      if (dead || rows.some((e) => e.steps.every((x) => steps.some((y) => y.sig === x.sig)))) continue;   // an earlier row has every such packet
      rows.push({ n: r.n, steps, act: actsOf(r), note: r.note });
      if (!steps.length) break;
    }
    const last = rows.length && !rows[rows.length - 1].steps.length ? rows.pop() : { n: null, steps: [], act: NONE, note: "" };
    while (rows.length && sigAct(rows[rows.length - 1].act) === sigAct(last.act)) rows.pop();                // it says what the rest gets anyway
    const p = { rows, rest: last };
    cache.set(key, p);
    return p;
  };
  const tablesOn = (p) => tables.filter((tb) => tb.ports.includes(p));
  const mainOf = (p) => tablesOn(p)[0] ?? null;
  const everySend = (tb) => tb.rows.flatMap((r) => actsOf(r).sends);

  /* ---- words ---- */
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  const portName = (p) => {
    const d = cut(String(portDescs?.[p] ?? "").trim(), 24), loop = loopPorts.includes(p);
    return !outputs.has(p) && /^O\d+$/.test(p) ? F("rd.noFilter", { id: p }) : loop ? `${p}(LOOP)` : d && d.toUpperCase() !== p.toUpperCase() ? `${p}(${d})` : p;
  };
  const ports = (a) => list(uniq(a).sort(byPort).map(portName));
  const finds = (n, into = []) => { if (n?.t === "find") into.push(n); (n?.children ?? []).forEach((c) => finds(c, into)); return into; };
  const shortCond = (f) => {
    const all = finds(f.root), one = all[0];
    if (all.length > 1 && f.root.t !== "not" && all.every((x) => x.field === one.field && (x.rel || "==") === "==") && !(f.root.children ?? []).some((c) => c.t === "not")) {
      const label = FIELD_INDEX[one.field]?.label ?? one.field, two = list(all.slice(0, 2).map((x) => x.val));
      if (all.length === 2 && two.length < 50) return `${label} ${two}`;
      return F("rd.condMany", { what: `${label} ${two.length < 40 ? two : cut(String(one.val), 40)}`, n: all.length });
    }
    return cut(describeCriterion(f.root, t, hbTargets), 60);
  };
  const tokText = (k) => {
    const f = filterOf(k.id), name = String(f?.name || f?.alt || "").trim();
    if (!f && k.tok.missing) return (k.neg ? t("rd.not") : "") + F("rd.noFilter", { id: k.id });
    const what = f ? (cut(name, 50) || (hasAnyFind(f.root) ? shortCond(f) : t("rd.aList"))) : t("rd.aList");
    return (k.neg ? t("rd.not") : "") + `${what}(${k.id})`;
  };
  const stepText = (s, wrap) => { const x = s.toks.map(tokText).join(t(s.op === "and" ? "rd.and" : "rd.or")); return wrap && s.toks.length > 1 && s.op === "or" ? `(${x})` : x; };
  const nameless = (r) => r.steps.every((s) => s.toks.every((k) => { const f = filterOf(k.id); return !(f?.name || f?.alt) && !(f && hasAnyFind(f.root)); }));
  const condText = (r) => r.steps.map((s) => stepText(s, r.steps.length > 1)).join(t("rd.and")) + (r.note && nameless(r) ? F("rd.quote", { note: cut(r.note, 40) }) : "");
  const condList = (rs, without) => { const x = uniq(rs.map((q) => condText(without?.length ? { ...q, steps: q.steps.filter((y) => !without.some((z) => z.sig === y.sig)) } : q))); return x.length > ITEMS_MAX ? F("rd.condList", { list: list(x.slice(0, ITEMS_MAX)), n: x.length }) : list(x); };
  const eventText = (k) => {
    const e = events.get(k);
    if (e.port !== undefined) return F("rd.linkDown", { port: portName(e.port) });
    if (e.hb) return F("rd.hbMiss", { what: e.hb.description ? `${e.hb.sendPort}-${e.hb.receivePort}「${cut(e.hb.description, 30)}」` : `${e.hb.sendPort}-${e.hb.receivePort}` });
    // no target to resolve it by: a filter about this one alone has the author's name for it
    const f = [...filters.values()].find((x) => (x.name || x.alt) && finds(x.root).length === 1 && isStateFilter(x) && eventsIn(x)[0] === k && finds(x.root)[0].rel !== "!=");
    return f ? F("rd.hbNamed", { name: cut(f.name || f.alt, 40) }) : F("rd.hbMiss", { what: `#${e.num}` });
  };
  /* what is done with the packets of a row. `rest` is what the others get: more of the same is "also" */
  const actText = (a, ingress, rest) => {
    if (a.drop) return t("rd.drop");
    if (!a.sends.length) return t("rd.none");
    const special = a.sends.filter((s) => s.k !== "plain");
    if (a.sends.length === 1 && special.length) {
      const s = special[0];
      return F("rd.k." + s.k, { port: portName(s.port), gw: s.gw ? F("rd.gw", { gw: s.gw }) : "", vlan: s.vlan ? F("rd.vlan", { vlan: s.vlan }) : "", ip: s.ip, what: s.what });
    }
    const to = uniq(a.sends.map((s) => s.port)), disk = to.filter((p) => /^H\d/.test(p)), wire = to.filter((p) => !disk.includes(p));
    const had = rest && !a.mode ? uniq(rest.sends.map((s) => s.port)) : [];
    if (had.length && had.every((p) => to.includes(p)) && to.length > had.length) return F("rd.also", { ports: ports(to.filter((p) => !had.includes(p))) });
    if (!disk.length && ingress && wire.length === 1 && ingress.length === 1 && wire[0] === ingress[0]) return t("rd.back");
    const w = !wire.length ? "" : F(a.mode === "lb" && to.length > 1 ? "rd.lb" : wire.length > 1 ? "rd.dup" : "rd.to", { ports: ports(wire) });
    return [w, disk.length ? F("rd.disk", { ports: list(disk) }) : ""].filter(Boolean).join(t("rd.andAlso"));
  };
  return { t, F, list, ports, portName, tables, tablesOn, mainOf, policy, everySend, actsOf, sigAct, sigSend, condText, condList, eventText, actText, events, kindOf, filterOf, hbTargets };
}

/* rows [2,3,4] of tables on the same ports; the page writes them */
const refOf = (tb, ns) => ({ ports: tb.ports, at: [tb.i], rows: uniq(ns.filter(Boolean)).sort((a, b) => a - b) });
function joinRefs(refs) {
  const by = new Map();
  refs.forEach((r) => { const k = r.at.join(), e = by.get(k) ?? { ports: r.ports, at: r.at, rows: [] }; by.set(k, { ...e, rows: uniq([...e.rows, ...r.rows]).sort((a, b) => a - b) }); });
  const same = new Map();   // tables whose rows are the same numbers go together
  by.forEach((e) => { if (!e.rows.length) return; const k = e.rows.join(), o = same.get(k); same.set(k, { rows: e.rows, ports: uniq([...(o?.ports ?? []), ...e.ports]).sort(byPort), at: [...(o?.at ?? []), ...e.at] }); });
  return [...same.values()];
}
const say = (text, refs = [], sub = []) => ({ text, refs: joinRefs(refs), sub: sub.length > SUBS_MAX ? sub.slice(0, SUBS_MAX) : sub, more: Math.max(0, sub.length - SUBS_MAX) });

/* ---- the devices in line, and the lines ---- */
function layout(R) {
  const { tables, tablesOn, mainOf, policy, everySend, actsOf, hbTargets, events } = R;
  const ing = new Set(tables.flatMap((tb) => tb.ports));
  const seen = new Set([...ing, ...tables.flatMap((tb) => everySend(tb).map((s) => s.port))]);
  tables.forEach((tb) => policy(tb));                                         // every event is known from here on
  const devs = [];
  const devOf = (p) => devs.find((d) => d.a === p || d.b === p) ?? null;
  const farOf = (p) => { const d = devOf(p); return d ? (d.a === p ? d.b : d.a) : null; };
  const addDev = (a, b, ev) => {
    const d = devOf(a);
    if (d && d === devOf(b)) { if (ev && !d.events.includes(ev)) d.events.push(ev); return; }
    if (d || devOf(b) || a === b) return;
    const [x, y] = [a, b].sort(byPort);
    devs.push({ a: x, b: y, events: ev ? [ev] : [] });
  };
  events.forEach((e) => { const h = e.hb; if (h && h.sendPort && h.receivePort && h.sendPort !== h.receivePort && ing.has(h.receivePort) && seen.has(h.sendPort)) addDev(h.sendPort, h.receivePort, e.k); });
  /* No target to ask: a device shows in what its failure changes. The port before it sends to what the port behind it
     would have sent to -- and the same seen from the other side. */
  const one = (tb, down) => { const s = policy(tb, down).rest.act.sends; return s.length === 1 && s[0].k === "plain" ? s[0].port : null; };
  events.forEach((e) => {
    if (e.port !== undefined || e.hb) return;
    const guess = [];
    ing.forEach((p) => { const tb = mainOf(p), x = one(tb), z = one(tb, new Set([e.k])); if (!x || !z || x === z) return;
      ing.forEach((q) => { if (q !== p && q !== x && one(mainOf(q)) === z) guess.push([x, q]); }); });
    const both = guess.filter(([x, q]) => guess.some(([a, b]) => a === q && b === x));
    if (new Set(both.map((g) => [...g].sort().join())).size === 1) addDev(both[0][0], both[0][1], e.k);
  });

  // MEC: the side whose packets lose their GTP is the base station's
  const mec = { ran: [], tables: [] };
  tables.forEach((tb) => { if (everySend(tb).some((s) => s.k === "edge" || s.k === "ue2ue")) { mec.tables.push(tb); mec.ran.push(...tb.ports); } });

  const lines = [], end = new Set(), special = new Set(mec.ran);
  const plainTo = (p, q) => { const tb = mainOf(p); return !!tb && everySend(tb).some((s) => s.port === q && (s.k === "plain" || s.k === "strip")); };
  const free = (p) => ing.has(p) && !end.has(p) && !special.has(p) && !devOf(p);
  const addLine = (a, b) => { if (a !== b && free(a) && free(b)) { const [x, y] = [a, b].sort(byPort); lines.push({ a: x, b: y }); end.add(x); end.add(y); } };
  const rest = (p) => { const tb = mainOf(p); return tb ? policy(tb).rest.act.sends.map((s) => s.port) : []; };
  R.linkpairs.forEach(([a, b]) => { if (plainTo(a, b) && plainTo(b, a)) addLine(a, b); });
  const all = [...ing].sort(byPort);
  all.forEach((a) => all.forEach((b) => { if (rest(a).includes(b) && rest(b).includes(a)) addLine(a, b); }));
  // through its devices to the other end
  const walk = (a) => { let p = a; for (let i = 0; i < 20; i++) { const next = rest(p).find((q) => farOf(q)); if (!next) return rest(p).find((q) => ing.has(q)) ?? null; p = farOf(next); if (!ing.has(p)) return null; } return null; };
  all.forEach((a) => { const b = free(a) && rest(a).some((q) => farOf(q)) ? walk(a) : null; if (b && b !== a && plainTo(b, a) || b && walk(b) === a) addLine(a, b); });
  const mates = (a) => all.filter((b) => b !== a && free(b) && plainTo(a, b) && plainTo(b, a));
  all.forEach((a) => { if (!free(a)) return; const m = mates(a); if (m.length === 1 && mates(m[0]).length === 1) addLine(a, m[0]); });

  // a device no heartbeat watches: both ends reach a port by the same condition, and get their packets back from it
  lines.forEach((l) => {
    const A = mainOf(l.a), B = mainOf(l.b);
    const sig = (r) => r.conds.map((s) => s.op + s.fids).join("/");
    A.rows.forEach((ra) => { const rb = B.rows.find((x) => sig(x) === sig(ra)); if (!rb) return;
      const sa = actsOf(ra).sends, sb = actsOf(rb).sends;
      if (sa.length !== sb.length) return;
      sa.forEach((x, i) => { const y = sb[i];
        if (free(x.port) && free(y.port) && x.port !== y.port && plainTo(x.port, l.a) && plainTo(y.port, l.b)) addDev(x.port, y.port, null); }); });
  });
  const L = { devs, devOf, farOf, lines, mec, end, ing };
  /* A failure whose heartbeat target is not known here: it is the device's that the traffic then leaves out, where
     that is one device and it is the only thing that changes. */
  events.forEach((e) => { if (e.port !== undefined || devs.some((d) => d.events.includes(e.k))) return;
    const out = new Set();
    lines.forEach((l) => [[l.a, l.b], [l.b, l.a]].forEach(([a, b]) => {
      const was = path(R, L, a, b, new Set()).hops.flatMap((h) => h.devs), now = path(R, L, a, b, new Set([e.k])).hops.flatMap((h) => h.devs);
      const gone = was.filter((d) => !now.includes(d));
      if (gone.length === 1 && now.every((d) => was.includes(d))) out.add(gone[0]); else if (gone.length || now.length !== was.length) out.add(null);
    }));
    if (out.size === 1 && [...out][0]) [...out][0].events.push(e.k); });
  return L;
}

/* From one end of a line towards the other, taking what every packet without an exception takes. */
function path(R, L, a, b, down) {
  const hops = [];
  let p = a;
  for (let i = 0; i < 20; i++) {
    const tb = R.mainOf(p);
    if (!tb) return { hops, end: "lost" };
    const act = R.policy(tb, down).rest.act, to = uniq(act.sends.map((s) => s.port));
    if (!to.length) return { hops, end: act.drop ? "drop" : "none" };
    if (to.includes(b)) return { hops, end: "through" };
    const ds = uniq(to.map((q) => L.devOf(q)).filter(Boolean));
    if (!ds.length) return { hops, end: "lost" };
    hops.push({ devs: ds, mode: act.mode === "lb" ? "lb" : ds.length > 1 ? "dup" : "" });
    const far = to.map((q) => L.farOf(q)).filter(Boolean);
    if (ds.length > 1 || !R.policy(R.mainOf(far[0]) ?? R.tables[0], down).rest.act.sends.length) {
      // back from it by a condition (a VLAN, say): it is enough that it can reach the other end
      return { hops, end: far.every((q) => R.mainOf(q) && R.everySend(R.mainOf(q)).some((s) => s.port === b)) ? "through" : "lost" };
    }
    p = far[0];
  }
  return { hops, end: "lost" };
}
const sigPath = (x) => x.hops.map((h) => h.devs.map((d) => d.a).sort().join("+") + h.mode).join(">") + ":" + x.end;
const devText = (R, L, d) => {
  const h = R.hbTargets.find((x) => (x.sendPort === d.a && x.receivePort === d.b) || (x.sendPort === d.b && x.receivePort === d.a));
  return `${d.a}-${d.b}` + (h?.description ? `「${h.description}」` : "");
};

function lineStory(R, L, l) {
  const { F, t, list, policy } = R;
  const A = R.mainOf(l.a), B = R.mainOf(l.b), none = new Set();
  const inline = uniq([A, B].flatMap((tb) => R.everySend(tb).map((s) => L.devOf(s.port))).filter(Boolean));
  const more = (ds) => { const s = new Set(ds); let grew = true; while (grew) { grew = false; for (const d of [...s]) for (const q of [d.a, d.b]) { const tb = R.mainOf(q); if (tb) R.everySend(tb).forEach((x) => { const y = L.devOf(x.port); if (y && !s.has(y)) { s.add(y); grew = true; } }); } } return [...s]; };
  const devs = more(inline).sort((x, y) => byPort(x.a, y.a));
  const tbs = uniq([A, B, ...devs.flatMap((d) => [R.mainOf(d.a), R.mainOf(d.b)]).filter(Boolean)]);
  const evs = uniq(tbs.flatMap((tb) => tb.events));
  const go = (down) => [path(R, L, l.a, l.b, down), path(R, L, l.b, l.a, down)];
  const [ab, ba] = go(none);
  const names = (ds) => list(ds.map((d) => devText(R, L, d)));
  const hopDevs = (x) => x.hops.flatMap((h) => h.devs);
  const restRefs = (down) => [A, B].map((tb) => refOf(tb, [policy(tb, down).rest.n]));
  const sub = [];
  const add = (text, refs) => { if (!sub.some((s) => s.text === text)) sub.push(say(text, refs)); };

  // which way the packets go, everything up
  const way = (x) => {
    if (x.end !== "through") return x.end === "drop" ? t("rd.drop") : x.end === "none" ? t("rd.none") : "";
    if (!x.hops.length) return t("rd.straight");
    if (x.hops.length === 1 && x.hops[0].devs.length > 1) return F(x.hops[0].mode === "lb" ? "rd.viaLb" : "rd.viaDup", { devs: names(x.hops[0].devs) });
    return F(hopDevs(x).length > 1 ? "rd.viaAll" : "rd.viaOne", { n: hopDevs(x).length, devs: names(hopDevs(x)) });
  };
  const even = sigPath(ab) === sigPath(ba) || sigPath(ab) === sigPath({ ...ba, hops: [...ba.hops].reverse() });
  const head = even ? way(ab) : t("rd.uneven");
  if (!even) { [[l.a, ab, A], [l.b, ba, B]].forEach(([p, x, tb]) => { const w = way(x); if (w) add(F("rd.from", { ports: R.ports([p]), what: w }), [refOf(tb, [policy(tb).rest.n])]); }); }

  // the exceptions of each end, told once where both have them
  const hasDev = ab.hops.length > 0 || ba.hops.length > 0;
  const phrase = (act, from, to, rest) => {
    const plain = act.sends.every((s) => s.k === "plain" || s.k === "strip"), dest = uniq(act.sends.map((s) => s.port));
    if (act.sends.length && plain && dest.length === 1 && dest[0] === to) return t(rest.sends.some((s) => L.devOf(s.port)) ? "rd.bypass" : "rd.pass");
    const ds = uniq(dest.map((p) => L.devOf(p)).filter(Boolean));
    if (act.sends.length && plain && ds.length === dest.length) return F("rd.toDev", { devs: names(ds) });
    return R.actText(act, [from], rest);
  };
  const side = (tb, from, to) => { const p = policy(tb); return p.rows.map((r) => ({ r, tb, text: phrase(r.act, from, to, p.rest.act), sig: r.steps.map((s) => s.sig).join("&") })); };
  const xa = side(A, l.a, l.b), xb = side(B, l.b, l.a), both = [], alone = [];
  xa.forEach((x) => { const y = xb.find((z) => !z.used && z.sig === x.sig && z.text === x.text); if (y) { y.used = true; both.push({ ...x, twin: y }); } else alone.push({ ...x, from: l.a }); });
  xb.filter((y) => !y.used).forEach((y) => alone.push({ ...y, from: l.b }));
  const group = (xs, wrap) => { const by = new Map(); xs.forEach((x) => { const k = (x.from ?? "") + "|" + x.text; by.set(k, [...(by.get(k) ?? []), x]); });
    by.forEach((g) => add(wrap(g[0], F("rd.rule", { what: g[0].text, conds: R.condList(g.map((x) => (x.twin && x.twin.r.note !== x.r.note ? { ...x.r, note: "" } : x.r))) })),
      g.flatMap((x) => [refOf(x.tb, [x.r.n]), ...(x.twin ? [refOf(x.twin.tb, [x.twin.r.n])] : [])]))); };
  group(both, (_, s) => s);
  group(alone, (x, s) => F("rd.from", { ports: R.ports([x.from]), what: s }));
  // copies made on the way
  const copies = [[A, l.a, l.b], [B, l.b, l.a]].map(([tb, from, to]) => {
    const r = policy(tb).rest, dest = uniq(r.act.sends.map((s) => s.port)), extra = dest.filter((p) => p !== to && !L.devOf(p));
    return extra.length && dest.length > extra.length ? { from, ports: R.ports(extra), ref: refOf(tb, [r.n]) } : null;
  }).filter(Boolean);
  if (copies.length === 2 && copies[0].ports === copies[1].ports) add(F("rd.copiedBoth", { ports: copies[0].ports }), copies.map((c) => c.ref));
  else copies.forEach((c) => add(F("rd.copied", { from: R.ports([c.from]), ports: c.ports }), [c.ref]));
  // what a device's own tables do beyond passing the packets on
  devs.forEach((d) => [d.a, d.b].forEach((q) => { const tb = R.mainOf(q); if (!tb) return; const p = policy(tb);
    p.rows.forEach((r) => { if (r.act.sends.length && r.act.sends.every((s) => s.port === l.a || s.port === l.b || L.end.has(s.port) || L.devOf(s.port))) return;
      add(F("rd.from", { ports: R.ports([q]), what: F("rd.rule", { what: R.actText(r.act, [q], p.rest.act), conds: R.condText(r) }) }), [refOf(tb, [r.n])]); }); }));

  /* What failures change, asked of the rows. The devices one after the other: every combination tried, and "a device
     that does not answer is passed over" said only if that is what happens each time. */
  const evOf = (d) => d.events, watched = hopDevs(ab).filter((d) => evOf(d).length);
  const stateText = (x, down) => {
    const kept = policy(A, down).rows.filter((r) => r.act.sends.length), w = way(x);
    if (x.end === "through") return x.hops.length ? w : t("rd.nowStraight");
    if (x.end === "lost") return "";
    return kept.length ? F("rd.onlyThese", { conds: R.condList(kept), rest: x.end === "drop" ? t("rd.drop") : t("rd.none") }) : F("rd.allNone", { rest: x.end === "drop" ? t("rd.drop") : t("rd.none") });
  };
  const serial = even && watched.length && watched.length === hopDevs(ab).length && ab.hops.every((h) => h.devs.length === 1);
  let told = new Set();
  if (serial && watched.length <= EVENTS_MAX) {
    const n = watched.length;
    let holds = true;
    for (let m = 1; holds && m < 1 << n; m++) {
      const out = watched.filter((_, i) => m & (1 << i)), left = watched.filter((_, i) => !(m & (1 << i)));
      const [x, y] = go(new Set(out.flatMap(evOf)));
      holds = x.end === "through" && y.end === "through" && hopDevs(x).join() === left.join() && hopDevs(y).length === left.length && hopDevs(y).every((d) => left.includes(d));
    }
    if (holds) { add(n > 1 ? t("rd.skipAny") : F("rd.skipOne", { dev: names(watched) }), [A, B].map((tb) => refOf(tb, tb.rows.filter((r) => r.tags.includes("state")).map((r) => r.n)))); told = new Set(watched.flatMap(evOf)); }
  }
  const lb = ab.hops.length === 1 && ab.hops[0].devs.length > 1 ? ab.hops[0].devs : null;
  if (lb && lb.every((d) => evOf(d).length)) {
    const ok = lb.every((d) => { const [x, y] = go(new Set(evOf(d))); const left = lb.filter((q) => q !== d); return [x, y].every((z) => z.end === "through" && z.hops.length === 1 && z.hops[0].devs.length === left.length && left.every((q) => z.hops[0].devs.includes(q))); });
    if (ok) {
      const refs = lb.flatMap((d) => restRefs(new Set(evOf(d))));
      add(t(lb.length > 2 ? "rd.lbLeft" : "rd.lbOther"), refs);
      const down = new Set(lb.flatMap(evOf)), [x] = go(down);
      if (stateText(x, down)) add(F("rd.whenAll", { what: stateText(x, down) }), [refOf(A, [...policy(A, down).rows.filter((r) => r.act.sends.length && !policy(A).rows.some((z) => z.n === r.n)).map((r) => r.n), policy(A, down).rest.n]), refOf(B, [policy(B, down).rest.n])]);
      told = new Set([...down]);
      const every = new Set(evs), [z] = go(every);
      if (every.size > down.size && sigPath(z) !== sigPath(x) && stateText(z, every)) {
        const kept = (tb) => policy(tb, every).rows.filter((r) => r.act.sends.length && !policy(tb).rows.some((q) => q.n === r.n));
        const only = kept(A);
        add(F("rd.whenEvery", { what: z.end !== "through" && only.length ? F("rd.onlyThese", { conds: R.condList(only), rest: z.end === "drop" ? t("rd.drop") : t("rd.none") }) : stateText(z, every) }), [A, B].map((tb) => refOf(tb, [...kept(tb).map((r) => r.n), policy(tb, every).rest.n])));
        evs.forEach((e) => told.add(e));
      }
    }
  }
  evs.filter((e) => !told.has(e)).forEach((e) => {
    const down = new Set([e]), [x, y] = go(down);
    if (sigPath(x) !== sigPath(ab)) { const s = stateText(x, down); if (s) add(F("rd.when", { what: R.eventText(e), then: s }), restRefs(down)); }
    else if (sigPath(y) !== sigPath(ba)) { const s = stateText(y, down); if (s) add(F("rd.when", { what: R.eventText(e), then: F("rd.from", { ports: R.ports([l.b]), what: s }) }), restRefs(down)); }
  });
  const covered = new Set([A, B, ...devs.flatMap((d) => [R.mainOf(d.a), R.mainOf(d.b)]).filter(Boolean)].map((tb) => tb.i));
  return { l, head, sub, covered, sig: head.replace(/\s/g, "") + "#" + sub.map((s) => s.text).join("#"), hasDev, refs: ab.hops.length ? [] : restRefs(none) };
}

/* rows of the same kind of action together, in the order the first of each stands */
function groupRows(xs) {
  const by = new Map();
  xs.forEach((x) => by.set(x.key, [...(by.get(x.key) ?? []), x]));
  return [...by.values()];
}

function mecStory(R, L) {
  const { F, t, policy } = R, m = L.mec, out = [];
  const ran = uniq(m.ran).sort(byPort), covered = new Set(m.tables.map((tb) => tb.i));
  const rest = uniq(m.tables.flatMap((tb) => policy(tb).rest.act.sends.filter((s) => s.k === "plain").map((s) => s.port)));
  const others = R.tables.filter((tb) => !covered.has(tb.i));
  const cores = others.filter((tb) => tb.ports.every((p) => rest.includes(p)) || (policy(tb).rest.act.sends.some((s) => s.k === "plain" && ran.includes(s.port)) && !R.everySend(tb).some((s) => s.k === "ran" || s.k === "arp")));
  const core = uniq([...rest, ...cores.flatMap((tb) => tb.ports)]).filter((p) => !ran.includes(p)).sort(byPort);
  const items = m.tables.flatMap((tb) => policy(tb).rows.map((r) => ({ tb, r, one: r.act.sends.length === 1 ? r.act.sends[0] : null })));
  items.forEach((x) => { const k = x.one?.k; x.key = r_key(x, k); });
  function r_key(x, k) { return k === "edge" || k === "ue2ue" ? k : x.one && k === "plain" && core.includes(x.one.port) ? "core" : R.sigAct(x.r.act); }
  const sub = [];
  groupRows(items).forEach((g) => {
    const refs = g.map((x) => refOf(x.tb, [x.r.n])), rs = g.map((x) => x.r), key = g[0].key;
    if (key === "edge") {
      const to = groupRows(g.map((x) => ({ ...x, key: R.sigSend(x.one) })));
      const each = to.map((q) => `${R.condList(q.map((x) => x.r))} → ${R.portName(q[0].one.port)}${q[0].one.gw ? F("rd.gw", { gw: q[0].one.gw }) : ""}`);
      sub.push(say(F("rd.edge", { items: each.join(t("rd.semi")) }), refs));
    } else sub.push(say(F("rd.rule", { what: key === "ue2ue" ? t("rd.ue2ue") : key === "core" ? t("rd.toCore") : R.actText(rs[0].act, ran, null), conds: R.condList(rs) }), refs));
  });
  // what comes back from the edge hosts
  const lbo = new Set(m.tables.flatMap((tb) => R.everySend(tb).filter((s) => s.k === "edge").map((s) => s.port)));
  const edges = others.filter((tb) => { const ks = R.everySend(tb).map((s) => s.k); return ks.includes("ran") || (ks.includes("arp") && tb.ports.some((p) => lbo.has(p))); });
  const back = [], arp = [], lost = [];
  edges.forEach((tb) => { covered.add(tb.i); const p = policy(tb);
    [...p.rows, p.rest].forEach((r) => { const ks = r.act.sends.map((s) => s.k); if (ks.includes("ran")) back.push({ tb, r }); else if (ks.includes("arp")) arp.push({ tb, r }); else if (r.steps.length || r.act.drop || r.act.sends.length) lost.push({ tb, r }); }); });
  const portsOf = (xs) => R.ports(xs.flatMap((x) => x.tb.ports)), refsOf = (xs) => xs.map((x) => refOf(x.tb, [x.r.n])), conds = (xs) => R.condList(xs.map((x) => x.r).filter((r) => r.steps.length));
  if (back.length) { const c = conds(back); sub.push(say(F(c ? "rd.edgeBackIf" : "rd.edgeBack", { ports: portsOf(back), ran: R.ports(ran), conds: c }), refsOf(back))); }
  if (arp.length) sub.push(say(F("rd.edgeArp", { ports: portsOf(arp), conds: conds(arp) }), refsOf(arp)));
  groupRows(lost.map((x) => ({ ...x, key: x.tb.i + R.sigAct(x.r.act) }))).forEach((g) => { if (!g[0].r.act.sends.length && !g[0].r.act.drop) return;
    const c = conds(g); sub.push(say(F("rd.from", { ports: portsOf(g), what: c ? F("rd.rule", { what: R.actText(g[0].r.act, g[0].tb.ports, null), conds: c }) : R.actText(g[0].r.act, g[0].tb.ports, null) }), refsOf(g))); });
  cores.forEach((tb) => { covered.add(tb.i); policy(tb).rows.forEach((r) => sub.push(say(F("rd.from", { ports: R.ports(tb.ports), what: F("rd.rule", { what: R.actText(r.act, tb.ports, policy(tb).rest.act), conds: R.condText(r) }) }), [refOf(tb, [r.n])]))); });
  out.push(say(F(core.length ? "rd.mec" : "rd.mecNoCore", { ran: R.ports(ran), core: R.ports(core) })
    + t(rest.length ? "rd.mecRest" : m.tables.every((tb) => policy(tb).rest.act.drop) ? "rd.mecDrop" : "rd.mecNone"),
  m.tables.map((tb) => refOf(tb, [policy(tb).rest.n])), sub));
  return { out, covered };
}

/* A table that is neither a line's nor MEC's: tables that do the same are told together. */
function tableStory(R, L, tbs, also) {
  const { F, t, policy } = R, tb = tbs[0], p = policy(tb), ing = uniq(tbs.flatMap((x) => x.ports)).sort(byPort);
  const sends = tbs.flatMap((x) => R.everySend(x)), tun = uniq(sends.filter((s) => TUNNEL.has(s.k)).map((s) => s.tun));
  const refs = (n) => tbs.map((x) => refOf(x, [n]));
  const back = p.rest.act.sends.length === 1 && p.rest.act.sends[0].k === "plain" && tbs.every((x) => { const r = policy(x).rest.act; return x.ports.length === 1 && r.sends[0].port === x.ports[0]; });
  const what = (a, rest) => R.actText(a, ing, rest);
  if (!p.rows.length) return say(F(also ? "rd.inAlso" : "rd.in", { ports: R.ports(ing), what: back ? t("rd.back") : what(p.rest.act) }), refs(p.rest.n));
  const groups = groupRows(p.rows.map((r) => ({ r, key: (r.act.sends.length === 1 && r.act.sends[0].k !== "plain" ? r.act.sends[0].k + r.act.sends[0].port : "") || R.sigAct(r.act) })));
  const quiet = !p.rest.act.sends.length;
  if (groups.length === 1 && !tun.length) {
    const g = groups[0], c = R.condList(g.map((x) => x.r));
    return say(F(quiet && g[0].r.act.sends.length ? "rd.inOnly" : "rd.inOne", { ports: R.ports(ing), conds: c, what: what(g[0].r.act, p.rest.act), rest: back ? t("rd.back") : what(p.rest.act) }), [...g.flatMap((x) => refs(x.r.n)), ...refs(p.rest.n)]);
  }
  const all = quiet && !tun.length ? p.rows[0].steps.filter((x) => p.rows.every((r) => r.steps.some((y) => y.sig === x.sig))) : [];
  const lead = all.length && p.rows.every((r, i) => r.steps.length > all.length || i === p.rows.length - 1) ? all : [];
  const sub = groups.map((g) => { const last = g.some((x) => x.r.steps.length === lead.length), c = R.condList(g.map((x) => x.r).filter((r) => r.steps.length > lead.length), lead), w = what(g[0].r.act, p.rest.act);
    return say(last ? F(c ? "rd.ruleRest" : "rd.leftIs", { what: w, conds: c }) : F("rd.rule", { what: w, conds: c }), g.flatMap((x) => refs(x.r.n))); });
  if (lead.length) return say(F("rd.inWith", { ports: R.ports(ing), conds: R.condText({ steps: lead }), rest: what(p.rest.act) }), [...p.rows, p.rest].flatMap((r) => refs(r.n)), sub);
  sub.push(say(F("rd.restIs", { rest: back ? t("rd.back") : what(p.rest.act) }), refs(p.rest.n)));
  if (tun.length) {
    const to = uniq(sends.filter((s) => TUNNEL.has(s.k)).map((s) => s.port));
    const arm = ing.length === 1 && to.length === 1 && to[0] === ing[0];
    return say(F(arm ? "rd.tunnelArm" : "rd.tunnel", { kind: tun.join("/"), ports: R.ports(ing), to: R.ports(to) }), [], sub);
  }
  return say(F("rd.inMany", { ports: R.ports(ing) }), [], sub);
}

/* What a failure changes at the tables that are not a line's. */
function failures(R, tbs) {
  const { F, t, policy } = R, by = new Map();
  tbs.forEach((tb) => tb.events.forEach((e) => {
    const was = policy(tb), now = policy(tb, new Set([e]));
    const flat = (p) => [...p.rows, p.rest].filter((r) => r.act.sends.length);
    const sig = (p) => [...p.rows, p.rest].map((r) => r.steps.map((s) => s.sig).join("&") + ">" + R.sigAct(r.act)).join("\n");
    if (sig(was) === sig(now)) return;
    const gone = flat(was).filter((r) => !flat(now).some((q) => R.sigAct(q.act) === R.sigAct(r.act)));
    const what = !flat(now).length && flat(was).length ? t("rd.stops")
      : R.sigAct(was.rest.act) !== R.sigAct(now.rest.act) ? F("rd.restBecomes", { what: R.actText(now.rest.act, tb.ports, null) })
      : gone.length ? F("rd.noMore", { what: uniq(gone.map((r) => R.actText(r.act, tb.ports, null))).join(t("rd.semi")) }) : "";
    if (!what) return;
    const g = by.get(e + "|" + what) ?? { events: [e], what, tbs: [], refs: [] };
    g.tbs.push(tb); g.refs.push(refOf(tb, now.rest.n ? [now.rest.n] : [])); by.set(e + "|" + what, g);
  }));
  const merged = new Map();
  by.forEach((g) => { const k = g.what + "|" + g.tbs.map((x) => x.i).join(); const m = merged.get(k); if (m) m.events.push(...g.events); else merged.set(k, g); });
  return [...merged.values()].map((g) => say(F("rd.whenAt", { what: g.events.map(R.eventText).join(t("rd.or")), ports: R.ports(g.tbs.flatMap((x) => x.ports)), then: g.what }), g.refs));
}

/* What is done to every packet as it comes in, before any chain: ports whose packets get the same go together. */
export function ingressIntent(doc, t) {
  const F = (key, vars = {}) => t(key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const sep = t.lang === "zh-TW" ? "、" : ", ", at = new Map(), by = new Map();
  (doc?.actions ?? []).filter((a) => a.type !== "linkpairs").forEach((a) => {
    const v = (k) => { const m = (a.mods ?? []).find((x) => x && x.k === k); return m ? String(m.val ?? "").trim() : null; }, does = [];
    if (v("ip")) does.push(F("rd.at.ip", { ip: v("ip") }));
    if (v("arp_reply_default_mac") !== null) does.push(t("rd.k.arp"));
    if (v("icmp_reply") !== null) does.push(t("rd.k.ping"));
    if (v("udp_command_reply") !== null) does.push(t("rd.at.udp"));
    if (v("icmp_reply_fragment_need") !== null) does.push(t("rd.at.mtu"));
    if (v("stripping")) does.push(F("rd.at.strip", { what: v("stripping") }));
    ["Q", "QinQ"].forEach((k) => { if (v(k)) does.push(F("rd.at.vlan", { vlan: v(k) })); });
    if (v("tagging")) does.push(F("rd.at.tag", { what: v("tagging") }));
    if (v("maxlen")) does.push(F("rd.at.maxlen", { n: v("maxlen") }));
    (a.mods ?? []).filter((m) => m && m.k && !ACT_MODS.some((x) => x.k === m.k)).forEach((m) => does.push(`${m.k} ${m.val ?? ""}`.trim()));
    const p = splitPorts(a.port).join(",");
    if (p && does.length) at.set(p, uniq([...(at.get(p) ?? []), ...does]));
  });
  at.forEach((does, p) => { const k = does.join(sep); by.set(k, [...(by.get(k) ?? []), ...p.split(",")]); });
  return by.size ? [F("rd.at", { list: [...by].map(([k, ps]) => `${uniq(ps).sort(byPort).join(sep)} ${k}`).join(t("rd.semi")) })] : [];
}

export function readPurpose(doc, ctx = {}) {
  const t = ctx.t || Object.assign((k) => k, { lang: "en" });
  const own = [...inputIntent(doc, t), ...ingressIntent(doc, t), ...linkpairIntent(doc, t)].map((text) => say(text));
  if (!(doc?.chains ?? []).length) return own;
  const R = reader(doc, { ...ctx, t });
  R.linkpairs = (doc.actions ?? []).filter((a) => a.type === "linkpairs").map((a) => [String(a.portA ?? "").trim(), String(a.portB ?? "").trim()]);
  const L = layout(R), { F } = R, out = [], covered = new Set();

  if (L.mec.tables.length) { const m = mecStory(R, L); out.push(...m.out); m.covered.forEach((i) => covered.add(i)); }
  const lineTables = new Set();
  const stories = L.lines.map((l) => lineStory(R, L, l));
  stories.forEach((s) => s.covered.forEach((i) => { covered.add(i); lineTables.add(i); }));
  groupRows(stories.map((s) => ({ ...s, key: s.sig }))).forEach((g) => {
    const s = g[0], names = R.list(g.map((x) => `${R.portName(x.l.a)}↔${R.portName(x.l.b)}`));
    const sub = s.sub.map((x, i) => ({ ...x, refs: joinRefs(g.flatMap((y) => y.sub[i].refs)) }));      // of every line alike
    out.push(say(F(g.length > 1 ? "rd.lines" : "rd.line", { names, n: g.length, how: s.head }), g.flatMap((x) => x.refs), sub));
  });
  const left = R.tables.filter((tb) => !covered.has(tb.i));
  const sig = (tb) => { const p = R.policy(tb), hair = tb.ports.length === 1; return [...p.rows, p.rest].map((r) => r.n + r.steps.map((s) => s.sig).join("&") + ">" + (hair && !r.steps.length && r.act.sends.length === 1 && r.act.sends[0].port === tb.ports[0] && r.act.sends[0].k === "plain" ? "back" : R.sigAct(r.act))).join("\n"); };
  const tunnel = (tb) => R.everySend(tb).some((s) => TUNNEL.has(s.k));
  const taken = (tb) => tb.ports.some((p) => L.end.has(p) || L.devOf(p)) || R.tablesOn(tb.ports[0])[0] !== tb;
  groupRows(left.map((tb) => ({ tb, key: (taken(tb) ? "also" : "") + sig(tb) }))).sort((x, y) => tunnel(y[0].tb) - tunnel(x[0].tb))
    .forEach((g) => out.push(tableStory(R, L, g.map((x) => x.tb), taken(g[0].tb))));
  out.push(...failures(R, R.tables.filter((tb) => !lineTables.has(tb.i))));
  out.push(...own);

  // a chain asks for it, and it never says yes: a sentence above would otherwise have to
  const idle = uniq(R.tables.flatMap((tb) => tb.rows.flatMap((r) => r.conds.flatMap((s) => s.toks.map((k) => k.id))))).filter((id) => R.kindOf(id) === "never");
  if (idle.length) out.push(say(F("rd.emptyLists", { list: R.list(idle.map((id) => { const f = R.filterOf(id), n = f?.name || f?.alt; return n ? `${n}(${id})` : id; })) }),
    R.tables.flatMap((tb) => { const ns = tb.rows.filter((r) => r.conds.some((s) => s.toks.some((k) => idle.includes(k.id)))).map((r) => r.n); return ns.length ? [refOf(tb, ns)] : []; })));
  return out;
}

/* for the checks alone: what the sentences are made from */
export const _parts = { reader, layout, path };
