/* ============================================================
   GRISM Manager — the pure logic of its pages (no React), tested by test.js.
   ============================================================ */

/* What a node's status means on the page. "unknown" is a node nobody has
   asked yet since the manager started; everything but online is a problem. */
import { deviceMsg } from "../grism-core.js";
export const NODE_STATUSES = ["online", "unknown", "offline", "auth", "cert", "error"];

export function statusTone(status) {
  if (status === "online") return "ok";
  if (status === "unknown" || !status) return "dim";
  return "bad";
}

export const nodeStatus = (n) => n?.state?.status || "unknown";
export const nodeAlerts = (n) => (n?.state?.alerts || []).length;

export function isProblem(n) {
  return nodeStatus(n) !== "online" || nodeAlerts(n) > 0;
}

/* The node itself cannot be reached or signed in to: what turns its name red in the list. An alert does not (the
   user, 2026-12-16: 告警 名稱不用變成紅色): the alerts column has its count. */
export const isDown = (n) => statusTone(nodeStatus(n)) === "bad";

/* A node's Studio opens through the manager only while the node is online
   (the user's rule, 2026-11-26): a page that signs in and then fails call by
   call tells less than the status does. The manager refuses the page too. */
/* A GRISM-A switch (line "grism-a", its GRISM-A agent; GRISM-A-series agent/): managed like a node,
   but no Studio of the manager's opens over it -- its own web page opens in a tab of its own: the agent's
   web UI at the node's own port (https://<address>:<port>/ -- 443 since agent 0.19.0, 8443 before) once the manager says the agent serves one
   (`web_ui`, from its capabilities' agent.ui -- agent 0.3.0, phase 3), else the Go www on its port 443. */
export const isGrismA = (n) => String(n?.line || "").toLowerCase() === "grism-a";
/* ... unless the switch carries a GRISM-A Studio PacketX signed (agent 0.21.7, Studio 2.423.0; manager 0.22.0): the
   manager then serves that one at /n/<id>/grism-studio/ in this page, as a GRISM node's own Studio (the user,
   2026-12-14: 從manager開啟GRISM-A Studio 可以像GRISM一樣同頁面直接開啟). */
export const gaStudioHere = (n) => isGrismA(n) && n?.studio?.source === "node";
export const canOpenStudio = (n) => nodeStatus(n) === "online" && (!isGrismA(n) || gaStudioHere(n));

/* 多節點 (manager 0.42.0; the user, 2026-12-31): up to four nodes' Studios open in one page. `open`: in the order they were
   opened, each with a colour of its own; `slots`: where each sits, the first one, two or four of them on screen; `cur`: the
   one worked in. A node keeps its slot while others come and go, so nothing on screen moves by itself. */
export const MW_MAX = 4;
export const mwEmpty = () => ({ open: [], slots: [null, null, null, null], cur: null });
const mwSwap = (slots, a, b) => { const x = [...slots]; [x[a], x[b]] = [x[b], x[a]]; return x; };
/** The nodes on screen, by place (null: a free place), `n` places at once. */
export const mwShown = (s, n) => (n === 1 ? [s.cur] : s.slots.slice(0, n));
/** `s` with the current one on screen and no free place there while another node waits behind. */
export function mwFit(s, n) {
  let slots = [...s.slots];
  for (let i = 0; i < n && n > 1; i++) if (slots[i] == null) { const j = slots.findIndex((id, k) => k >= n && id != null); if (j > 0) slots = mwSwap(slots, i, j); }
  const at = slots.indexOf(s.cur);
  if (n > 1 && at >= n) slots = mwSwap(slots, n - 1, at);
  return { ...s, slots };
}
/** For another number at once, picked on the page: the places in the order of the tabs again. */
export const mwOrder = (s, n) => mwFit({ ...s, slots: [0, 1, 2, 3].map((i) => s.open[i]?.id ?? null) }, n);
/** Node `id` on screen and worked in: in its place, or in the place of the one worked in before. */
export function mwShow(s, id, n) {
  const at = s.slots.indexOf(id), was = s.slots.indexOf(s.cur);
  if (at < 0) return s;
  return { ...s, cur: id, slots: n > 1 && at >= n ? mwSwap(s.slots, was >= 0 && was < n ? was : 0, at) : s.slots };
}
/** Opened (once: a node open already is shown), or the same object when there are four. */
export function mwOpen(s, id, n) {
  if (s.open.some((o) => o.id === id)) return mwShow(s, id, n);
  const free = s.slots.indexOf(null);
  if (s.open.length >= MW_MAX || free < 0) return s;
  const slots = [...s.slots], hue = [0, 1, 2, 3].find((h) => !s.open.some((o) => o.hue === h));
  slots[free] = id;
  return mwShow({ open: [...s.open, { id, hue }], slots, cur: s.cur ?? id }, id, n);
}
export function mwClose(s, id, n) {
  const i = s.open.findIndex((o) => o.id === id);
  if (i < 0) return s;
  const open = s.open.filter((o) => o.id !== id), slots = s.slots.map((x) => (x === id ? null : x));
  const near = mwShown({ ...s, slots }, n).find((x) => x != null && x !== id);
  return mwFit({ open, slots, cur: s.cur !== id ? s.cur : near ?? (open[i] ?? open[i - 1])?.id ?? null }, n);
}
/** What a reload of the page finds again: ids alone are believed. */
export function mwRead(text) {
  let v; try { v = JSON.parse(text || "null"); } catch { return mwEmpty(); }
  let s = mwEmpty();
  for (const id of (Array.isArray(v?.slots) ? v.slots : []).slice(0, MW_MAX)) if (Number.isInteger(id) && id > 0) s = mwOpen(s, id, MW_MAX);
  return s.slots.includes(v?.cur) && v.cur != null ? { ...s, cur: v.cur } : s;
}
/** How many places a page of w x h has room for: a Studio is made for some 750 px at least. */
export const MW_MIN = { w: 1480, h: 640 };
export const mwRoom = (w, h) => (w < MW_MIN.w ? 1 : h < MW_MIN.h ? 2 : 4);
/** What closing the frame of a Studio would lose: "busy" (an update or an apply it is waiting for), "unsaved", "unknown" (a
    Studio before 2.480.0 cannot be asked) or "". */
export function paneLeft(win) {
  try {
    if (!win?.document?.getElementById("root")?.childElementCount) return "";
    if (win.document.querySelector(".apply-overlay")) return "busy";
    return typeof win.GRISM_UNSAVED === "function" ? (win.GRISM_UNSAVED() ? "unsaved" : "") : "unknown";
  } catch { return "unknown"; }
}

export function deviceConsoleUrl(n) {
  const a = String(n?.address || "").trim();
  const host = a.includes(":") && !a.startsWith("[") ? "[" + a + "]" : a;
  const port = Number(n?.port) || 0;
  return "https://" + host + (n?.web_ui && port && port !== 443 ? ":" + port : "") + "/";
}

/* The backup list by whose backups they are (manager 0.21.0; the user, 2026-12-09: 備份清單如果所有節點都顯示
   可能會很多): the manager itself first, then the managed nodes by name, then nodes no longer managed whose
   backups are still kept. Each group: { key, node_id, name, host, gone, node, items (newest first), bytes,
   latest }. Only groups that hold a backup. */
export function backupGroups(rows, nodes) {
  const byId = new Map((nodes || []).map((n) => [n.id, n]));
  const groups = new Map();
  for (const b of rows || []) {
    const host = b.node_id === 0;
    const n = host ? null : byId.get(b.node_id);
    const key = host ? "host" : n ? "n" + b.node_id : "gone:" + b.node_id + ":" + b.node_name;
    let g = groups.get(key);
    if (!g) {
      g = { key, node_id: b.node_id, name: n ? n.name : b.node_name, host, gone: !host && !n, node: n || null, items: [], bytes: 0 };
      groups.set(key, g);
    }
    g.items.push(b);
    g.bytes += Number(b.size) || 0;
  }
  const list = [...groups.values()];
  for (const g of list) {
    g.items.sort((a, b) => (b.ts - a.ts) || (b.id - a.id));
    g.latest = g.items[0];
  }
  return list.sort((a, b) => (Number(b.host) - Number(a.host)) || (Number(a.gone) - Number(b.gone))
    || String(a.name).localeCompare(String(b.name)));
}

/* Every backup of the groups but each group's newest: what "keep the newest of each" ticks. */
export const olderBackupIds = (groups) => (groups || []).flatMap((g) => g.items.slice(1).map((b) => b.id));

/* Why a node's backup cannot be put back on its node now (an i18n key), or "": it goes back to the node it
   came from only, of the same model, while that node answers. The manager's own backups are another thing. */
export function restoreProblem(b, node) {
  if (!b || b.node_id === 0) return "";
  if (!node) return "bk.rsGone";
  if (b.model && node.model && b.model !== node.model) return "bk.rsModel";
  if (nodeStatus(node) !== "online") return "bk.rsOffline";
  return "";
}

/* Which Studio a node is opened with through the manager (manager 0.20.0): its
   own build when PacketX signed it, else the manager's copy, and why --
   `n.studio` from the node's view. { version, own, why } with `why` an i18n
   key (node.studioWhy.<reason>) and {v} the node's own version where known;
   null for a manager that does not say. */
export function studioOf(n) {
  const s = n && n.studio;
  if (!s || typeof s !== "object" || (isGrismA(n) && !gaStudioHere(n))) return null;   // no manager copy of GRISM-A's
  if (s.source === "node") return { version: s.version || "", own: true, why: "", v: s.version || "" };
  const reason = ["setting", "unchecked", "unreachable", "unsigned", "signature", "older"].includes(s.reason) ? s.reason : "error";
  return { version: s.version || "", own: false, why: "node.studioWhy." + reason, v: s.node_version || "" };
}

/* A node's model as the pages show it: a GRISM-A switch's agent says GRISM-AH6T48, shown AH6T48 (the user,
   2026-12-14: manager顯示GRISM-A的型號 也改成AH6T48 x86_64); the model itself -- what images and backups are matched
   by -- is untouched. */
export function modelName(n) {
  const m = String(n?.model || "");
  return isGrismA(n) ? m.replace(/^GRISM-(?=A)/, "") : m;
}

/* The line a node runs, named the way the release notes name it: the 7.x
   line is the arm64 one, 6.x the MIPS64 one, whatever the capabilities say; a GRISM-A switch is an x86_64
   whitebox but for the AT4G ones (Edgecore's AS4610, a 32-bit ARM: the package's armel). */
export function lineName(n) {
  if (isGrismA(n)) return /^(GRISM-)?AT4G\d/.test(String(n?.model || "")) ? "ARMv7" : "x86_64";
  const fw = String(n?.firmware || "");
  if (fw.startsWith("7.")) return "ARM64";
  if (fw.startsWith("6.")) return "MIPS64";
  const l = String(n?.line || "").toLowerCase();
  if (l === "dpdk") return "ARM64";
  if (l) return "MIPS64";
  return "";
}

export function matchesQuery(n, q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return true;
  const hay = [n.name, n.address, n.model, n.firmware, lineName(n), nodeStatus(n), ...(n.tags || [])]
    .map((x) => String(x || "").toLowerCase());
  return s.split(/\s+/).every((w) => hay.some((h) => h.includes(w)));
}

export function filterNodes(nodes, q, show) {
  return (nodes || []).filter((n) => matchesQuery(n, q) && (show === "problems" ? isProblem(n)
    : show === "online" ? nodeStatus(n) === "online" : true));
}

const SORTERS = {
  name: (n) => String(n.name || "").toLowerCase(),
  status: (n) => [NODE_STATUSES.indexOf(nodeStatus(n)) === 0 ? 1 : 0, String(n.name || "").toLowerCase()],
  address: (n) => String(n.address || "").split(".").map((x) => x.padStart(3, "0")).join("."),
  model: (n) => String(n.model || "").toLowerCase(),
  firmware: (n) => String(n.firmware || ""),
  cpu: (n) => Number(n?.state?.system?.cpu_avg ?? -1),
  traffic: (n) => Number(n?.state?.in_mbps || 0) + Number(n?.state?.out_mbps || 0),
  alerts: (n) => nodeAlerts(n),
};

function cmp(a, b) {
  if (Array.isArray(a)) {
    for (let i = 0; i < a.length; i++) { const c = cmp(a[i], b[i]); if (c) return c; }
    return 0;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/* Problems first when sorting by status (a node that is down is what one opens
   the page for); every other key ties on the name, so the order is stable. */
export function sortNodes(nodes, key = "name", dir = 1) {
  const f = SORTERS[key] || SORTERS.name;
  return [...(nodes || [])].sort((a, b) => cmp(f(a), f(b)) * dir || cmp(SORTERS.name(a), SORTERS.name(b)));
}

/* Traffic in Mb/s as the node reports it, in a unit a person reads. */
export function fmtMbps(v) {
  const x = Number(v) || 0;
  if (x <= 0) return "0";
  if (x < 1) return (x * 1000).toFixed(x * 1000 < 10 ? 1 : 0) + " kb/s";
  if (x < 1000) return x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0) + " Mb/s";
  return (x / 1000).toFixed(x < 10000 ? 2 : 1) + " Gb/s";
}

/* "12 s", "3 min", "2 h", "5 d" ago; a time in the future (a clock skew) is "now". */
export function fmtAgo(ts, now = Date.now() / 1000) {
  const t = Number(ts) || 0;
  if (!t) return "";
  const d = Math.max(0, now - t);
  if (d < 60) return Math.floor(d) + " s";
  if (d < 3600) return Math.floor(d / 60) + " min";
  if (d < 86400) return Math.floor(d / 3600) + " h";
  return Math.floor(d / 86400) + " d";
}

/** What a running Feed sync says it is at ("count 12/2558") as {what, n}, or null. */
export function feedStep(p) {
  const m = /^(domains|count|networks|threats)(?: (\d+\/\d+))?$/.exec(String(p || ""));
  return m ? { what: m[1], n: m[2] || "" } : null;
}

/** What the Feed's threat lists cost in points when they are all downloaded: what they took here, else one point a thousand
 *  rows of what the Feed says it has (an entry stands under each of its kinds, hence the 15% more), else the size of 2026-12. */
export function feedThreatPoints(v) {
  const had = (v.threat_lists || []).reduce((n, l) => n + (l.points || 0), 0);
  return had || (v.threat_rows ? Math.ceil(v.threat_rows * 1.15 / 1000) : 2500);
}

/** The Feed card's connection fields (host, key, certificate check) against what is saved: the request that saves them,
 *  or null while there is nothing to save or the key is still missing (another host needs its key typed again). */
export function feedEdit(v, f) {
  const key = String(f.key || "").trim(), host = f.host === null || f.host === undefined ? v.host : String(f.host).trim() || v.default_host;
  const moved = host !== v.host, check = f.verify === null || f.verify === undefined ? v.verify : f.verify;
  const needsKey = moved && !!v.key_set && !key;
  if (needsKey || (!key && !moved && check === v.verify)) return { needsKey, body: null };
  return { needsKey, body: { ...(moved ? { host } : {}), ...(check !== v.verify ? { verify: check } : {}), ...(key ? { key, enabled: true } : {}) } };
}

/** What the active queries' card would save: the networks one to a line (commas and spaces too), or no body when nothing changed. */
export const PROBE_KINDS = ["certs", "tls", "ssh", "macs", "names", "snmp"];      // what is asked of the networks named; a platform's machines are asked of the platform
export function probeEdit(v, f) {
  const list = (x) => [...new Set(String(x || "").split(/[\s,;]+/).filter(Boolean))];
  const nets = list(f.nets), skip = list(f.skip), dns = list(f.dns), on = Object.fromEntries(PROBE_KINDS.map((k) => [k, !!f[k]]));
  const needsNets = PROBE_KINDS.some((k) => on[k]) && !nets.length;
  const same = PROBE_KINDS.every((k) => on[k] === !!v[k]) && nets.join() === v.nets.join() && skip.join() === v.skip.join() && dns.join() === (v.dns || []).join();
  // the communities saved are never shown: a line typed here takes the place of all of them (a community may hold a space or a comma)
  const communities = [...new Set(String(f.communities || "").split("\n").map((x) => x.trim()).filter(Boolean))];
  const needsCommunity = on.snmp && !communities.length && !v.communities_set;
  return { nets, skip, dns, needsNets, needsCommunity, body: (same && !communities.length) || needsNets || needsCommunity ? null : { ...on, nets, skip, dns, ...(communities.length ? { communities } : {}) } };
}

/* ---- Bypass switching (manager 0.45.0): the page's side of bypass.py ---- */
export const bypassForm = (s) => ({ ...s, interval: String(s.interval), timeout: String(s.timeout), misses: String(s.misses), answers: String(s.answers), switches: s.switches.map((r) => ({ ...r })) });
/** The interfaces to choose from. Their addresses are the host's (設定 › 一般); one without any is offered too, and says so. */
export const bypassIfaces = (v, chosen = "") => v.interfaces.filter((i) => i.iface === chosen || !/^(lo|veth|docker|br-|virbr|tun|tap)/.test(i.iface)).map((i) => ({ ...i, own: i.addresses || [] }));
/** What is typed, as the manager takes it: {body: null while nothing changed or something is missing, missing: [what], own: the address
    the interface has, ask: what a test of the answer sends or null, span: [from, to] seconds from the last answer to the switching}. */
export function bypassEdit(v, f) {
  const n = (x) => (String(x).trim() === "" ? NaN : Number(x)), s = v.settings;
  const own = v.interfaces.find((i) => i.iface === f.iface)?.addresses?.join(", ") || "";
  const body = { enabled: !!f.enabled, iface: f.iface, target: f.target.trim(), interval: n(f.interval), timeout: n(f.timeout), misses: n(f.misses), answers: n(f.answers),
    switches: f.switches.map((r) => ({ node: r.node, down: r.down, up: r.up || "" })) };
  const nums = ["interval", "timeout", "misses", "answers"], bad = nums.some((k) => !(body[k] > 0)), missing = [];
  if (body.enabled) {
    if (!body.iface) missing.push("iface");
    else if (!own && !(s.enabled && s.iface === body.iface)) missing.push("address");
    if (!body.target) missing.push("target");
  }
  if (bad) missing.push("numbers");
  else if (body.timeout > body.interval) missing.push("timeout");
  if (body.switches.some((r) => !r.down)) missing.push("rows");
  const same = Object.keys(body).every((k) => (k === "switches" ? JSON.stringify(body[k]) === JSON.stringify(s[k].map((r) => ({ node: r.node, down: r.down, up: r.up || "" }))) : body[k] === s[k]));
  const round = (x) => Math.round(x * 10) / 10;
  return { body: same || missing.length ? null : body, missing, own, ask: own && body.target && body.timeout > 0 ? { iface: body.iface, target: body.target, timeout: body.timeout } : null,
    span: bad ? null : [round((body.misses - 1) * body.interval + body.timeout), round(body.misses * body.interval + body.timeout)] };
}
const bypassWhy = (why, say) => {                                    // "no answer" is what the sentence before it says already
  if (!why || why === "no answer") return "";
  const w = say(why);
  return (/[\u4e00-\u9fff]/.test(w) ? ":" : ": ") + w;
};
/** What a test of the answer found, as a text key and what goes into it. */
export function bypassTried(r, say) {
  const got = r.ms.filter((x) => x !== null), why = bypassWhy(r.why, say), x = { ip: r.target, n: r.asked, m: got.length, why };
  if (got.length === r.asked) return { key: "bp.t.all", tone: "ok", x: { ...x, a: (got.reduce((a, b) => a + b, 0) / got.length).toFixed(1), b: Math.max(...got).toFixed(1) } };
  if (got.length) return { key: "bp.t.some", tone: "warn", x };
  return { key: BYPASS_LOCAL.test(r.why) ? "bp.t.local" : "bp.t.none", tone: "bad", x };
}
const BYPASS_LOCAL = /on this host$|has no IP address$|^this host does not let/;
/** One row of the switching records: {title, detail, tone}; the manager's own line where its data does not say enough (an older manager's). */
export function bypassLogRow(e, t, say) {
  const d = e.data || {}, f = (key, x) => Object.entries(x).reduce((a, [k, n]) => a.replace(`{${k}}`, n), t(key)), node = e.node || (/^(.+?): /.exec(e.text) || [])[1] || "?", x = d.config;                      // a node that is gone is still named in the line
  const k = e.kind.slice(7);
  if (k === "down" && d.target) return { title: f("bp.e.down", { ip: d.target }), detail: f("bp.e.downX", { n: d.missed ?? "?", why: bypassWhy(d.why, say) }), tone: "bad" };
  if (k === "up" && d.target) return { title: f(d.first ? "bp.e.first" : "bp.e.up", { ip: d.target }), detail: "", tone: "ok" };
  if (k === "switch" && x) return { title: f(d.same ? "bp.e.same" : "bp.e.switch", { node, x }), tone: "",
    detail: [d.took !== undefined && f("bp.e.took", { s: d.took }), d.rev && f("bp.e.rev", { n: d.rev }), d.tries > 1 && f("bp.e.tries", { n: d.tries })].filter(Boolean).join(" · ") };
  if ((k === "fail" || k === "left") && x) return { title: f("bp.e." + k, { node, x }), detail: say(d.why || ""), tone: "bad" };
  if (k === "local" && d.why) return { title: t("bp.e.local"), detail: say(d.why), tone: "warn" };
  return { title: e.text, detail: "", tone: "" };
}
/** Where it stands: {id: off | wait | up | miss | down | local, tone}. */
export function bypassState(v) {
  if (!v.enabled) return { id: "off", tone: "" };
  if (v.state === "down") return { id: "down", tone: "bad" };
  if (v.local) return { id: "local", tone: "warn" };
  if (v.state === "wait") return { id: "wait", tone: "warn" };
  return v.missed ? { id: "miss", tone: "warn" } : { id: "up", tone: "ok" };
}
/** Changes when a switch was switched or the state moved: time to read the switches again. */
export const bypassMoved = (v) => JSON.stringify([v.state, Object.entries(v.results || {}).map(([k, r]) => [k, r.state, r.at])]);
/** The configurations of a row its switch does not have; none while the switch could not be asked. */
export const bypassLacks = (r, n) => (n?.names ? [...new Set([r.down, r.up])].filter((x) => x && !n.names.includes(x)) : []);
const BYPASS_SAY = [
  [/^bypass switching is switched off on this manager/, "bp.y.part"],
  [/^no answer$/, "bp.y.none"], [/^no answer to ARP$/, "bp.y.arp"], [/^no link$/, "bp.y.link"], [/nothing answers on UDP 3090$/, "bp.y.closed"], [/not a GRISM's$/, "bp.y.odd"],
  [/^there is no interface (?<x>\S+) on this host$/, "bp.y.noIface"], [/^(?<x>\S+) is switched off on this host$/, "bp.y.off"], [/^(?<x>\S+) has no IP address$/, "bp.y.noIp"],
  [/^(?<x>\S+) answers again$/, "bp.y.again"], [/^(?<x>\S+) stopped answering$/, "bp.y.silent"], [/^Bypass switching was changed/, "bp.y.changed"],
  [/^GRISM address (?<x>\S+) is not on (?<y>[^:]+):/, "bp.y.net"], [/^(?<x>\S+) is this host's own address/, "bp.y.self"], [/^GRISM address '?(?<x>[^' ]+)'? is not/, "bp.y.target"],
  [/^interval: /, "bp.y.interval"], [/^timeout: /, "bp.y.timeout"], [/^misses: |^answers: /, "bp.y.count"], [/^the timeout cannot be longer/, "bp.n.timeout"], [/^(?<x>.+) is not a GRISM-A switch of this manager$/, "bp.y.notA"],
];
/** The manager's words on it, as a text key and what goes into it; null for anything else. */
export function bypassSay(text) {
  for (const [re, key] of BYPASS_SAY) { const m = re.exec(String(text || "")); if (m) return { key, x: { ...m.groups } }; }
  return null;
}

/** The manager's words on such settings, as a text key and what goes into it; null for anything else. */
export function probeError(text) {
  const x = String(text || ""), one = /^(.+): (not an address or a|too large a) network$/.exec(x), m = (re) => (re.exec(x) || [])[1];
  if (one) return { key: one[2].startsWith("not") ? "probe.e.form" : "probe.e.large", x: one[1] };
  for (const [re, key] of [[/at least one network/, "probe.e.nets"], [/^at most \d+ networks/, "probe.e.many"], [/^at most \d+ DNS servers/, "probe.e.dnsMany"], [/^an SNMP community first/, "probe.e.community"], [/^at most \d+ SNMP communities/, "probe.e.communityMany"], [/^an SNMP community has at most/, "probe.e.communityLong"], [/refused this account/, "vmp.e.login"], [/may not read the virtual machines/, "vmp.e.perm"],
    [/is no VMware ESXi or vCenter/, "vmp.e.notVmware"], [/is no Proxmox VE/, "vmp.e.notProxmox"], [/in the list already/, "vmp.e.twice"], [/takes an API token/, "vmp.e.token"], [/an account and its password/, "vmp.e.account"], [/^at most \d+ platforms/, "vmp.e.many"]]) if (re.test(x)) return { key };
  for (const [re, key] of [[/^(.+): not the address of a DNS server$/, "probe.e.dns"], [/^(.+): not a host name or an address$/, "vmp.e.address"], [/^(.+) shows another certificate/, "vmp.e.cert"], [/^(.+) is not answering in time$/, "vmp.e.down"], [/^cannot reach (\S+?):? /, "vmp.e.down"]]) if (m(re) !== undefined) return { key, x: m(re) };
  return null;
}

/** What the manager says of a plugin that failed, as a text key; null for anything else. */
export const pluginError = (text) => (/ClickHouse needs a CPU with AVX2/.test(String(text || "")) ? { key: "pl.e.avx2" }
  : /does not reach packages\.clickhouse\.com/.test(String(text || "")) ? { key: "pl.e.noNet" }
    : /no licence, and this version of the plugin/.test(String(text || "")) ? { key: "pl.e.license" } : null);

/** Where a feature stands: on, off, never (not switched on here yet), installing, removing, failed, or stopped (it should run and does not). */
export function featureState(p, busy = "") {
  const h = p.host || {}, host = h.state === "pending" || h.state === "running" ? h.action : "";
  if (p.removing || host === "remove") return "removing";
  if (!p.enabled) return busy === p.name ? "installing" : p.error && h.state === "failed" ? "failed" : p.installed ? "off" : "never";
  if (p.running) return "on";
  return host === "install" ? "installing" : h.action === "install" && h.state === "failed" ? "failed" : "stopped";
}

/** The entries typed into one line: by commas, or line breaks; an application's name may hold spaces. */
export const splitEntries = (text) => [...new Set(String(text || "").split(/[,，、;；\n]+/).map((x) => x.trim()).filter(Boolean))];

/** A feature's page (an iframe of this origin) asking for one of the settings' cards; null for any other message. */
export function settingsAsked(e, origin, list) {
  const d = e && e.origin === origin && e.data;
  const c = d && d.gm === "settings" && list.find((x) => x.s === d.s && x.t === d.t);
  return c ? { s: c.s, t: c.t, ...((c.f || []).some((f) => [f].flat()[0] === d.key) ? { key: d.key } : {}) } : null;
}

/** The manager's words on a Feed that failed, as a text key and what goes into it; null for anything else. */
export function feedError(text) {
  const x = String(text || "");
  const until = /points are used up until (.+)$/.exec(x);
  const app = /no application is called '([^]*?)'(?:; there is: (.+))?$/.exec(x), wide = /^(\S+): that network is too wide/.exec(x);
  if (app) return { key: app[2] ? "feed.e.appNear" : "feed.e.app", x: app[1], near: app[2] || "" };
  if (wide) return { key: "feed.e.wide", x: wide[1] };
  if (/application list is not here yet/.test(x)) return { key: "feed.e.appsLater" };
  return /refused (?:this|the API) key/.test(x) ? { key: "feed.e.key" } : /1 GB of free disk space/.test(x) ? { key: "feed.e.disk" } : until ? { key: "feed.e.points", until: until[1] }
    : /is not answering/.test(x) ? { key: "feed.e.down" } : /no application source/.test(x) ? { key: "feed.e.source" }
    : /not an API key/.test(x) ? { key: "feed.e.form" } : /is no PacketX Feed/.test(x) ? { key: "feed.e.notFeed" }
    : /is not trusted/.test(x) ? { key: "feed.e.cert" } : /over https only/.test(x) ? { key: "feed.e.https" }
    : /not a host name or an address/.test(x) ? { key: "feed.e.host" } : /typed again/.test(x) ? { key: "feed.keyAgain" } : null;
}

export function fmtTime(ts) {
  const t = Number(ts) || 0;
  if (!t) return "";
  const d = new Date(t * 1000);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* The add-a-node form, checked before anything is sent: keys of the problems
   (the page names them in its own language). */
export function nodeFormProblems(f) {
  const out = [];
  if (String(f.name || "").trim().length > 64) out.push("nameLong");     // blank: the manager names it after its model
  const a = String(f.address || "").trim();
  if (!a) out.push("address");
  else if (!/^[0-9A-Za-z.:[\]-]+$/.test(a)) out.push("addressBad");
  const port = Number(f.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) out.push("port");
  if (!String(f.username || "").trim()) out.push("username");
  if (!String(f.password || "")) out.push("password");
  const m = String(f.manager_address || "").trim();
  if (m && !/^[0-9A-Fa-f.:]+$/.test(m)) out.push("managerAddress");
  return out;
}

/* A password against the manager's policy, the same rules the server applies
   (security.policy_problems): keys of what is missing. */
export function passwordProblems(pw, username, policy) {
  const p = policy || {};
  const s = String(pw || "");
  const out = [];
  if (s.length < Number(p.min_length || 0)) out.push("length");
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((rx) => rx.test(s)).length;
  if (classes < Number(p.min_classes || 0)) out.push("classes");
  if (username && s.toLowerCase() === String(username).toLowerCase()) out.push("name");
  return out;
}

/* An API error's detail as text: FastAPI answers {"detail": "..."} or, for a
   node that could not be added, {"detail": {"code", "message"}}. */
export function errorText(body, status) {
  const d = body && typeof body === "object" ? body.detail : null;
  if (typeof d === "string") return d;
  if (d && typeof d === "object" && d.message) return d.message;
  if (Array.isArray(d) && d.length) return d.map((x) => x.msg || JSON.stringify(x)).join("; ");
  return status ? "HTTP " + status : "error";
}

export const errorCode = (body) => (body && body.detail && typeof body.detail === "object" ? body.detail.code || "" : "");

export const PRIV_LEVELS = [1, 5, 10, 15];
export const roleOf = (priv) => ({ 1: "view", 5: "operator", 10: "config", 15: "admin" })[priv] || "view";

/* The fleet in numbers, from /api/v1/summary: how many answer, how many do not. */
export function summaryCounts(s) {
  const st = (s && s.status) || {};
  const total = Number(s?.nodes || 0);
  const online = Number(st.online || 0);
  return { total, online, problem: total - online - Number(st.unknown || 0), unknown: Number(st.unknown || 0),
           alerts: Number(s?.alerts || 0) };
}

/* ---------------- firmware ---------------- */

/* Release numbers compare as numbers, part by part: 7.6.261111.1 < 7.6.261111.10. */
export function versionCompare(a, b) {
  const pa = String(a || "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/* The model a node's images are kept under: its own, and for a GRISM-A switch the package of its CPU ("GRISM-A x86_64",
   manager 0.23.0: one package fits every model). */
export function imageModel(n) {
  return n?.image_model || n?.model || "";
}

/* The nodes the library has a newer release for (`update` in the manager's node view). */
export function nodesWithUpdate(nodes) {
  return (nodes || []).filter((n) => n.update && n.update.version);
}

/* The images there are for one model, newest release first (then newest upload): the first is the one a
   firmware job gives that model's nodes, as the manager's newest_for picks it. */
export function imagesFor(images, model) {
  return (images || []).filter((i) => i.model === model)
    .sort((a, b) => versionCompare(b.version, a.version) || (b.uploaded || 0) - (a.uploaded || 0) || (b.id || 0) - (a.id || 0));
}

/* The managed nodes that run an image: its model, its release and its revision. */
export function nodesRunning(img, nodes) {
  return (nodes || []).filter((n) => imageModel(n) === img.model && n.firmware === img.version && sameRevision(img.revision, n.revision));
}

/* The image library by model (manager 0.21.4; the user, 2026-12-10: 映像檔多的話有點亂 幫我整理, 另外幫我新增只保留
   最新的其他刪除的選項): one group a model, by name, each { model, arch, items (newest first, as imagesFor),
   newest, older (the ids "keep only the newest" deletes), bytes, nodes (managed nodes of that model) }. */
export function imageGroups(images, nodes) {
  const models = [...new Set((images || []).map((i) => i.model))].sort((a, b) => String(a).localeCompare(String(b)));
  return models.map((model) => {
    const items = imagesFor(images, model);
    return { model, arch: items[0].arch || "", items, newest: items[0], older: items.slice(1).map((i) => i.id),
             bytes: items.reduce((a, i) => a + (Number(i.size) || 0), 0),
             nodes: (nodes || []).filter((n) => imageModel(n) === model) };
  });
}

/* What a batch update would do: per selected node, the image its model gets
   (the one chosen for that model, else the newest), and whether the node runs it
   already. `choice` maps a model to an image id. */
export function firmwarePlan(nodes, selected, images, choice = {}) {
  const sel = new Set(selected || []);
  return (nodes || []).filter((n) => sel.has(n.id)).map((n) => {
    const list = imagesFor(images, imageModel(n));
    const img = list.find((i) => i.id === choice[imageModel(n)]) || list[0] || null;
    const same = !!img && img.version === n.firmware && sameRevision(img.revision, n.revision);
    return { node: n, image: img, same };
  });
}

/* Two revisions, either possibly shortened, name one commit (the manager's same_revision). */
export function sameRevision(a, b) {
  const x = String(a || "").trim(), y = String(b || "").trim();
  if (!x || !y) return true;
  const n = Math.min(x.length, y.length, 40);
  return n >= 7 && x.slice(0, n) === y.slice(0, n);
}

/* The image per model a plan sends to /api/v1/firmware/jobs. */
export function planImages(plan) {
  const out = {};
  (plan || []).forEach((p) => { if (p.image) out[p.image.model || p.node.model] = p.image.id; });
  return Object.values(out);
}

export function jobTone(state) {
  return state === "done" || state === "skipped" ? "ok" : state === "failed" || state === "interrupted" ? "bad"
    : state === "running" ? "run" : "dim";
}

/* An item's upload, 0-100, or null when it is not uploading. */
export function uploadPercent(item) {
  if (!item || item.stage !== "upload" || !item.total) return null;
  return Math.max(0, Math.min(100, Math.round((100 * (item.sent || 0)) / item.total)));
}

export function fmtDurationS(s) {
  const x = Math.max(0, Math.round(Number(s) || 0));
  if (x < 60) return x + " s";
  return Math.floor(x / 60) + " min " + String(x % 60).padStart(2, "0") + " s";
}

/* ---------------- the daily backup ---------------- */

/* The schedule is kept as a minute of the UTC day; the page shows and takes it in
   the browser's own time. `offset` is minutes east of UTC (-Date#getTimezoneOffset()). */
export function utcMinuteToLocal(utcMinute, offset) {
  const m = (((Number(utcMinute) || 0) + (Number(offset) || 0)) % 1440 + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}

export function localToUtcMinute(hhmm, offset) {
  const mt = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!mt || Number(mt[1]) > 23 || Number(mt[2]) > 59) return null;
  return (((Number(mt[1]) * 60 + Number(mt[2]) - (Number(offset) || 0)) % 1440) + 1440) % 1440;
}

/* ---------------- the host's settings ---------------- */

/* The settings as the page edits them: the time servers as one line, every
   number a string. */
export function hostSettingsToForm(s) {
  const x = s || {};
  return {
    ntp: (x.ntp || []).join(", "),
    syslog: (x.syslog || []).map((t) => ({ host: t.host || "", port: String(t.port || 514), proto: t.proto || "udp" })),
    access: (x.access || []).map((r) => ({ src: r.src || "", sport: r.sport || "", dport: r.dport || "" })),
  };
}

export function hostFormToSettings(f) {
  return {
    ntp: String(f.ntp || "").split(/[,\s]+/).map((v) => v.trim()).filter(Boolean),
    syslog: (f.syslog || []).filter((t) => String(t.host || "").trim())
      .map((t) => ({ host: String(t.host).trim(), port: Number(t.port) || 514, proto: t.proto === "tcp" ? "tcp" : "udp" })),
    access: (f.access || []).filter((r) => String(r.src || "").trim())
      .map((r) => ({ src: String(r.src).trim(), sport: String(r.sport || "").trim(), dport: String(r.dport || "").trim() })),
  };
}

function ipv4ToInt(ip) {
  const p = String(ip || "").trim().split(".");
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
  return p.reduce((a, x) => a * 256 + Number(x), 0);
}

/* Whether an access list lets `ip` reach `port` -- the manager's own check
   (hostcfg.admits), so the page warns before the save is refused. */
export function accessAdmits(access, ip, port) {
  if (!access || !access.length) return true;
  const a = ipv4ToInt(ip);
  if (a == null) return false;
  return access.some((r) => {
    const [net, bits = "32"] = String(r.src || "").trim().split("/");
    const n = ipv4ToInt(net), b = Number(bits);
    if (n == null || !(b >= 0 && b <= 32)) return false;
    const mask = b === 0 ? 0 : (0xffffffff << (32 - b)) >>> 0;
    const inNet = ((a & mask) >>> 0) === ((n & mask) >>> 0);
    const ports = String(r.dport || "").split(/[,\s]+/).filter(Boolean);
    return inNet && (!ports.length || ports.includes(String(port)));
  });
}

/* ---------------- the sign-in server ---------------- */

const SOURCE_NAMES = { local: "local", tacacs: "TACACS+", radius: "RADIUS" };
export function sourceName(s) { return SOURCE_NAMES[s] || s || ""; }

export function authToForm(a) {
  const x = a || {};
  const servers = (x.servers || []).map((s) => ({ host: s.host || "", port: String(s.port || "") }));
  return {
    mode: x.mode || "local", servers: servers.length ? servers : [{ host: "", port: "" }], secret: "",
    timeout: String(x.timeout || 5), default_priv: Number(x.default_priv) || 1, fallback: x.fallback !== false,
    require_ma: x.require_ma !== false, local_hosts: (x.local_hosts || []).join(", "),
  };
}

export function formToAuth(f) {
  const out = {
    mode: f.mode,
    servers: (f.servers || []).filter((s) => String(s.host || "").trim())
      .map((s) => ({ host: String(s.host).trim(), port: Number(s.port) || (f.mode === "tacacs" ? 49 : 1812) })),
    timeout: Number(f.timeout) || 5, default_priv: Number(f.default_priv) || 1, fallback: !!f.fallback,
    require_ma: !!f.require_ma, local_hosts: String(f.local_hosts || "").split(/[,\s]+/).map((v) => v.trim()).filter(Boolean),
  };
  if (f.secret) out.secret = f.secret;      // none: the one the manager keeps
  return out;
}

/* ---------------- the host's management interfaces ---------------- */

/* One row per interface that is not a card's link: what it has now, and what
   the manager is to set (system = the installer's own file decides). */
export function mgmtToForm(interfaces, mgmt) {
  return (interfaces || []).filter((x) => !x.card).map((x) => {
    const m = (mgmt || {})[x.iface];
    const cur = (x.addresses || [])[0] || "";
    return {
      iface: x.iface, state: x.state, addresses: x.addresses || [], gateway_now: x.gateway || "",
      mode: m ? m.mode : "system",
      address: m && m.mode === "static" ? m.address : cur,
      gateway: m && m.mode === "static" ? m.gateway || "" : x.gateway || "",
      dns: m && m.mode === "static" ? (m.dns || []).join(", ") : "",
    };
  });
}

export function formToMgmt(rows) {
  const out = {};
  for (const r of rows || []) {
    if (r.mode === "dhcp") out[r.iface] = { mode: "dhcp" };
    else if (r.mode === "static") {
      out[r.iface] = { mode: "static", address: String(r.address || "").trim(), gateway: String(r.gateway || "").trim(),
        dns: String(r.dns || "").split(/[,\s]+/).map((v) => v.trim()).filter(Boolean) };
    }
  }
  return out;
}

export function mgmtChanged(rows, mgmt) {
  return JSON.stringify(formToMgmt(rows)) !== JSON.stringify(normMgmt(mgmt));
}

function normMgmt(mgmt) {
  const out = {};
  for (const [k, m] of Object.entries(mgmt || {})) {
    out[k] = m.mode === "dhcp" ? { mode: "dhcp" } : { mode: "static", address: m.address, gateway: m.gateway || "", dns: m.dns || [] };
  }
  return out;
}

/* ---------------- this host ---------------- */

export function fmtBps(v) {
  if (v == null) return "–";
  const units = [["Gbps", 1e9], ["Mbps", 1e6], ["kbps", 1e3]];
  for (const [u, d] of units) if (v >= d) return `${(v / d).toFixed(v >= d * 100 ? 0 : 1)} ${u}`;
  return `${Math.round(v)} bps`;
}

/* "8.0 GT/s x4 (of 32.0 GT/s x4)" from sysfs's link fields; the maximum only when it differs. */
export function pcieText(p) {
  if (!p) return "–";
  const sp = (x) => String(x || "").replace(" PCIe", "");
  const now = `${sp(p.speed)} x${p.width}`;
  const max = `${sp(p.max_speed)} x${p.max_width}`;
  return now === max || !p.max_speed ? now : `${now} (${max})`;
}

/* What a vendor leaves in an unset DMI serial field. */
export function placeholderSerial(s) {
  const v = String(s || "").trim();
  return !v || /^0123456789/.test(v) || /^(to be filled|default string|not specified|system serial number)/i.test(v) || /^0+$/.test(v);
}

/* ---------------- traffic charts ---------------- */

export const RANGES = ["1h", "6h", "24h", "7d", "30d"];
export const RANGE_SECONDS = { "1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000 };

/* Clean y-axis steps from 0 to at least `max`: 1, 2, 2.5, 5 x 10^n. */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  const out = [];
  for (let i = 0; i <= count + 1; i++) {
    const v = +(step * i).toPrecision(12);
    out.push(v);
    if (v >= max) break;
  }
  return out;
}

/* Time-axis ticks at round local times, about one per `px` pixels. */
export function timeTicks(from, to, width, px = 110) {
  const span = to - from;
  if (!(span > 0) || !(width > 0)) return [];
  const want = Math.max(2, Math.floor(width / px));
  const steps = [300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 345600, 604800];
  const step = steps.find((x) => span / x <= want) || 604800;
  const tz = -new Date(from * 1000).getTimezoneOffset() * 60;   // local midnight, local hours
  const out = [];
  for (let t = Math.ceil((from + tz) / step) * step - tz; t <= to; t += step) out.push(t);
  return out;
}

const pad2 = (n) => String(n).padStart(2, "0");
const DAYISH = 86400 * 1.05;     // a 24-hour view starts at a bucket boundary, so it spans a little more than a day
export function fmtTick(t, span) {
  const d = new Date(t * 1000);
  return span <= DAYISH ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`;
}

export function fmtWhen(t, span) {
  const d = new Date(t * 1000);
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return span <= DAYISH ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

/* A line's path: one subpath per run of points no further apart than `gap` seconds. */
export function linePath(points, x, y, gap) {
  let d = "", prev = null;
  for (const [t, v] of points) {
    d += `${prev === null || t - prev > gap ? "M" : "L"}${x(t).toFixed(1)},${y(v).toFixed(1)}`;
    prev = t;
  }
  return d;
}

/* A port's history as the chart's two series. A point is the mean of its slot (a minute, ten minutes, an hour) and
   `peak` the highest reading in it: the busiest ports' table goes by the latter, and over ten minutes a short
   burst all but vanishes in the mean. */
export function portSeries(points, labels) {
  return [["in", 1, 1, 3], ["out", 2, 2, 4]].map(([key, slot, mean, peak]) => ({ key, slot, label: labels[key],
    points: points.map((p) => [p[0], p[mean]]), peak: points.map((p) => [p[0], Math.max(p[peak] ?? 0, p[mean])]) }));
}

/* The highest of the series' peaks, {i: the series, t, v}; the first one where it was reached more than once. */
export function topPeak(series) {
  let out = null;
  series.forEach((s, i) => { for (const [t, v] of s.peak || []) if (v > (out ? out.v : 0)) out = { i, t, v }; });
  return out;
}

/* What wants looking at on the Traffic page (history.py WATCH). These two say how a port is used, not that it fails. */
export const WATCH_NOTE = new Set(["nolink", "unused"]);

const pctText = (p) => (p >= 10 ? Math.round(p) : p >= 1 ? +p.toFixed(1) : +p.toFixed(2)) + "%";

/* One reason in words. `w` is the port's row, `span` the range, for the time's form. */
export function watchText(y, w, t, span) {
  const fill = (key, o) => Object.entries(o).reduce((x, [k, v]) => x.replace(`{${k}}`, v), t(key));
  if (y.kind === "drops") return fill("tr.txt.drops", { n: fmtCount(y.n), pct: pctText(y.share) });
  if (y.kind === "full") return fill("tr.txt.full", { pct: pctText(y.pct), dir: t("tr." + y.dir), bps: fmtBps(y.bps), when: fmtWhen(y.t, span) });
  if (y.kind === "silent") return fill(y.dirs.length > 1 ? "tr.txt.silentBoth" : y.dirs[0] === "in" ? "tr.txt.silentIn" : "tr.txt.silentOut",
    { when: fmtWhen(y.since, 7 * 86400), bps: fmtBps(y.was) }) + (w.link === 0 ? t("tr.txt.linkGone") : "");
  return fill("tr.txt." + y.kind, { n: fmtCount(y.n) });
}

/* A node's traffic against the period before: {text, big} -- a change worth a glance stands out, of either sign. */
export function changeText(cur, prev, t) {
  if (cur == null || prev == null) return { text: "–", big: false };
  if (cur < 10e3 && prev < 10e3) return { text: "–", big: false };            // next to nothing both times
  if (prev < 1e3) return { text: t("tr.chg.new"), big: true };
  const x = cur / prev;
  if (x >= 2) return { text: t("tr.chg.times").replace("{x}", x >= 10 ? Math.round(x) : x.toFixed(1)), big: true };
  const p = Math.round((x - 1) * 100);
  if (Math.abs(p) < 5) return { text: t("tr.chg.same"), big: false };
  return { text: (p > 0 ? "+" : "−") + Math.abs(p) + "%", big: Math.abs(p) >= 50 };
}

/* The nearest of sorted `times` to `t`. */
export function nearestIndex(times, t) {
  if (!times.length) return -1;
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid; else hi = mid;
  }
  return Math.abs(times[lo] - t) <= Math.abs(times[hi] - t) ? lo : hi;
}

export function fmtCount(v) {
  if (v == null) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(1) + "G";
  if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
  if (a >= 1e4) return (v / 1e3).toFixed(1) + "K";
  return String(Math.round(v * 10) / 10);
}

/* The BMC's LAN: the form starts from what the manager set, else from what the BMC has now. */
export function bmcToForm(lan, set) {
  if (!lan) return null;
  const prefix = (mask) => (mask || "").split(".").reduce((n, o) => n + ((Number(o) >>> 0).toString(2).match(/1/g) || []).length, 0);
  if (set) return { lan, mode: set.mode, address: set.address || "", gateway: set.gateway || "" };
  const has = lan.ip && lan.ip !== "0.0.0.0";
  return { lan, mode: lan.source === "dhcp" ? "dhcp" : "static", address: has ? `${lan.ip}/${prefix(lan.mask)}` : "",
    gateway: lan.gateway && lan.gateway !== "0.0.0.0" ? lan.gateway : "" };
}

export function bmcFromForm(f) {
  return f.mode === "dhcp" ? { mode: "dhcp" } : { mode: "static", address: f.address.trim(), gateway: f.gateway.trim() };
}

/* Whether the form says something other than what is set (or, with nothing set, than what the BMC has). */
export function bmcChanged(f, set) {
  const want = JSON.stringify(bmcFromForm(f));
  return want !== JSON.stringify(bmcFromForm(bmcToForm(f.lan, set)));
}

/* A SHA-256 fingerprint as browsers show it: AB:CD:... */
export function fmtFingerprint(hex) {
  const h = String(hex || "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  return h ? h.match(/.{1,2}/g).join(":") : "–";
}

/* ---- the bell (manager 0.28.0): what a notice says, and where it leads ---- */
const NOTICE_UNIT = { cpu: "%", memory: "%", disk: "%", in_drops: "%", out_drops: "%", mec_table: "%", flow_table: "%", temperature: " °C", port_errors: "/s" };
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? "") + "");
const day_ = (ts) => fmtTime(ts).slice(0, 10);

/** {title, detail} of a notice in the page's language, out of its kind and figures; one this page does not know (a newer
    plugin's) says its own text. `kinds`: the threat lists' kinds, {c2: {zh, en}}. */
export function noticeWords(n, t, kinds = {}, L = "zh") {
  const d = n.data || {}, node = n.node || "", k = n.kind || "";
  const has = (key) => { const x = t(key); return x && x !== key && !x.startsWith("?") ? x : ""; };
  const own = { title: n.text || k, detail: "" };
  if (k === "node.alert") {
    const rule = d.rule || "", name = has("nt.r." + rule);
    if (!name) return own;
    if (rule === "certificate") {
      const out = Number(d.not_after) * 1000 < Date.now();
      return { title: `${node}: ${name}`, detail: d.not_after ? fill(t(out ? "nt.cert.out" : "nt.cert.early"), { d: day_(out ? d.not_after : d.not_before) }) : d.text || "" };
    }
    const num = d.value != null && d.value !== "" && rule in NOTICE_UNIT ? `${d.value}${NOTICE_UNIT[rule]}` : "";
    return { title: `${node}: ${name}${d.subject ? " " + d.subject : ""}`, detail: [num, d.detail].filter(Boolean).join(" · ") };
  }
  if (k.startsWith("node.")) return has("nt." + k) ? { title: fill(t("nt." + k), { node }), detail: d.error || "" } : own;
  if (k === "host") return { title: n.text, detail: "" };
  if (k.startsWith("netflow.")) {
    const what = has("nt.b." + k.slice(8));
    if (!what) return own;
    const more = has("nt.b." + k.slice(8) + (k === "netflow.inbound.repeat" && d.grew_n ? ".grew" : ".d"));
    const num = (x) => Number(x || 0).toLocaleString();
    return { title: `${n.subject}: ${what}`, detail: fill(more, { ports: num(d.dports), hosts: num(d.hosts), flows: num(d.flows), peakFlows: num(d.peak_flows), peakPkts: num(d.peak_pkts), noack: num(d.peak_noack),
      dsts: num(Array.isArray(d.dsts) ? d.dsts.length : d.dsts), count: num(d.count), port: d.port ?? "", grew: num(d.grew_n), app: d.app || d.ja4 || "", names: (d.names || d.top_dsts || []).slice(0, 3).join(", ") }).replace(/\s*[,:·、]\s*$/, "") };
  }
  if (k === "threat.out") {
    const kind = kinds[d.kind]?.[L] || d.kind || "";
    return { title: fill(t(d.met ? "nt.ti.met" : "nt.ti.asked"), { ip: n.subject, what: d.what || "" }),
      detail: [kind, has("nt.ti." + d.level), (d.mal || []).join(", "), d.count > 1 ? fill(t("nt.ti.more"), { n: d.count - 1 }) : ""].filter(Boolean).join(" · ") };
  }
  if (k === "syslog.matched" || k === "syslog.matched.many") {
    const f = `F${d.filter}${d.name ? ` ${d.name}` : ""}`, top = (d.top || []).slice(0, 3).join(", ");
    return k.endsWith("many") ? { title: fill(t("nt.m.many"), { f, n: d.hosts }), detail: top }
      : { title: fill(t("nt.m.one"), { ip: n.subject, f }), detail: [top + (d.entries > (d.top || []).length ? " …" : ""), d.blocked ? t("nt.m.blocked") : ""].filter(Boolean).join(" · ") };
  }
  if (k === "syslog.line") return { title: [d.host, d.app].filter(Boolean).join(" · "), detail: d.line || n.text };
  if (k === "syslog.grism") {
    const key = d.what === "flows" && d.v6 ? "nt.g.flows6" : "nt.g." + d.what;
    return has(key) ? { title: `${d.host}: ${fill(t(key), { ...d, why: has("nt.g.why." + d.why) || d.why })}`, detail: "" } : own;
  }
  if (k === "bypass.down") return { title: fill(t("nt.w.bp.down"), { ip: n.subject }), detail: (d.to || []).map((x) => `${x.node} → ${x.name}`).join(", ") };
  if (k === "bypass.fail") return { title: fill(t("nt.w.bp.fail"), { node, x: n.subject }), detail: d.why || "" };
  if (k === "bypass.unready") {
    const y = d.why && bypassSay(d.why);
    return d.gone ? { title: fill(t("nt.w.bp.gone"), { x: d.name }), detail: "" } : d.why ? { title: t("nt.w.bp.local"), detail: y ? fill(t(y.key), y.x) : d.why } : { title: fill(t("nt.w.bp.lacks"), { node, x: n.subject }), detail: "" };
  }
  if (k.startsWith("work.")) {
    const what = has("nt.w." + k.slice(5));
    if (!what) return own;
    if (k === "work.license") return { title: fill(t("nt.w.license" + (["trial", "grace", "expired"].includes(d.state) ? "." + d.state : "")), { plugin: PAID_NAMES[d.plugin] || d.plugin, n: d.days }), detail: "" };
    if (k === "work.ai") return { title: fill(t(d.state === "holding" ? "nt.w.ai.keep" : d.what === "capture" ? "nt.w.ai.cap" : "nt.w.ai"), { node, who: d.who || "" }), detail: "" };
    const more = k === "work.firmware" && d.to ? `${d.from || "?"} → ${d.to}` : k.startsWith("work.login") ? (d.who ? fill(t("nt.w.who"), { who: d.who }) : "") : k === "work.config" ? d.what || "" : d.why || "";
    return { title: fill(what, { node: node || d.plugin || "", ip: d.ip || "", who: d.who || "", plugin: d.plugin || "" }).trim(), detail: more };
  }
  return own;
}

/* What can be ticked under 設定 › 通知管理 (manager 0.29.0): notices.py's ITEMS, in the page's cards. test.js compares the two. */
export const NOTICE_GROUPS = [
  { id: "node", items: ["node.offline", "node.error", "node.auth", "node.cert", ...["cpu", "memory", "disk", "temperature", "fan", "psu", "service_down", "grism_zombie", "in_drops", "out_drops", "rx_queue",
    "port_errors", "link_down", "optics", "flow_table", "mec_table", "list_load", "icmp", "certificate", "other"].map((r) => "alert." + r)] },
  { id: "work", items: ["work.license", "work.ai", "work.firmware.fail", "work.backup.fail", "work.restore.fail", "work.plugin.fail", "work.online", "work.firmware", "work.config", "work.engine", "work.login.node", "work.login.manager"] },
  { id: "host", items: ["disk", "space", "memory", "temp", "hw", "service", "time", "card"].map((x) => "host." + x) },
  { id: "bypass", needs: ["bypass"], items: ["bypass.down", "bypass.fail", "bypass.unready"] },
  { id: "behaviour", needs: ["netflow"], items: ["scan.ports", "scan.hosts", "scan.target", "flood.flows", "flood.target", "flood.syn", "flood.pkts", "server.outbound", "server.newstack", "client.direct", "inbound.repeat", "other"].map((x) => "netflow." + x) },
  { id: "threat", needs: ["netflow", "syslog"], items: ["threat.out"], level: "threat" },
  { id: "syslog", needs: ["syslog"], items: ["matched", "syslog.line", "grism.flows", "grism.drops", "grism.bypass", "grism.msg"], level: "syslog" },
];
export const NOTICE_LEVELS = { threat: ["high", "medium", "low"], syslog: ["error", "warning"] };
const GRISMA_RULES = ["psu", "out_drops", "port_errors", "link_down", "optics", "flow_table", "icmp"];      // only a GRISM-A switch raises these
/** The key of an item's words: an alert's and a behaviour's are the ones the bell says them with. */
export const noticeItemKey = (id) => (id.endsWith(".other") ? "nt.i." + id : id.startsWith("alert.") ? "nt.r." + id.slice(6) : id.startsWith("netflow.") ? "nt.b." + id.slice(8) : "nt.i." + id);
export const noticeItemTag = (id) => (id.startsWith("alert.") && GRISMA_RULES.includes(id.slice(6)) ? "GRISM-A" : "");
/** A card's own tick: "all", "none" or "some" of its items. */
export const noticeGroupState = (g, on) => { const n = g.items.filter((i) => on[i]).length; return n === 0 ? "none" : n === g.items.length ? "all" : "some"; };

/* The paid plugins' licences (manager 0.40.0, license.py). `st` is a plugin's {state, days, until, was}. */
export const PAID_NAMES = { netflow: "NetFlow", syslog: "Syslog" };
const licDay = (ts) => { const d = new Date((ts - 1) * 1000), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
/** {key, x: {n, d}, tone} of a plugin's licence, for its row and its card; null for a free one. */
export function licenseState(st) {
  if (!st || st.state === "free") return null;
  const x = { n: st.days, d: st.until ? licDay(st.until) : "" };
  if (st.state === "licensed") return st.until ? { key: st.days <= 30 ? "lic.s.left" : "lic.s.until", x, tone: st.days <= 30 ? "warn" : "ok" } : { key: "lic.s.good", x, tone: "ok" };
  if (st.state === "grace") return { key: "lic.s.grace", x, tone: "bad" };
  if (st.state === "trial") return { key: st.until ? "lic.s.trial" : "lic.s.canTry", x, tone: st.until && st.days <= 7 ? "warn" : "" };
  return { key: st.was === "trial" ? "lic.s.trialOver" : "lic.s.over", x, tone: "bad" };
}
/** What stands over a plugin's own page: only what somebody has to know now. */
export function licenseStrip(st) {
  if (!st) return null;
  const x = { n: st.days, d: st.until ? licDay(st.ended || st.until) : "" };
  if (st.state === "expired") return { key: st.was === "trial" ? "lic.strip.trialOver" : "lic.strip.over", x, tone: "bad" };
  if (st.state === "grace") return { key: "lic.strip.grace", x, tone: "warn" };
  if (st.days !== null && st.until && st.days <= 7) return { key: st.state === "trial" ? "lic.strip.trial" : "lic.strip.soon", x, tone: "warn" };
  return null;
}
/** The manager's refusal of a licence, in the page's words; null for one it does not know. */
export function licenseError(msg) {
  const s = String(msg || ""), id = (s.match(/^licence (\S+) /) || [])[1] || "";
  let m;
  if ((m = s.match(/is for another host \((.+)\); this one is (\S+)$/))) return { key: "lic.e.host", x: { id, x: m[1], h: m[2] } };
  if ((m = s.match(/ ended on (\S+)$/))) return { key: "lic.e.ended", x: { id, d: m[1] } };
  if (/ is here already$/.test(s)) return { key: "lic.e.dup", x: { id } };
  if (/to be pasted whole$/.test(s)) return { key: "lic.e.cut", x: {} };
  if (/signature does not verify/.test(s)) return { key: "lic.e.sig", x: {} };
  if (/does not know: update the manager$/.test(s)) return { key: "lic.e.newer", x: {} };
  return /no licence in this text|too long|at most|not a licence/.test(s) ? { key: "lic.e.none", x: {} } : null;
}

/** Where a click on a notice leads: {tab, node} or a plugin's page with the place in it; the event log when that plugin is not there
    or the page is not this account's (`priv`). */
export function noticeGo(n, running, priv = 15) {
  const d = n.data || {}, px = (name, hash, q) => ({ tab: "px:" + name, hash, q: { range: "24h", ...q } });
  if (n.source === "node") return { tab: "nodes", node: n.node_id };
  if (n.source === "host") return { tab: "host" };
  if (n.source === "bypass") return { tab: priv >= 10 && running("bypass") ? "bypass" : "events" };
  if (n.source === "work") {
    if (n.kind === "work.ai") return { tab: priv >= 5 ? "proposals" : "events" };
    const page = { "work.firmware.fail": "firmware", "work.backup.fail": "backups", "work.restore.fail": "backups", "work.plugin.fail": "plugins", "work.license": "plugins", "work.login.manager": "audit" }[n.kind];
    return page ? { tab: priv >= 15 ? page : "events" } : n.node_id ? { tab: "nodes", node: n.node_id } : { tab: "events" };
  }
  if (n.kind === "netflow.inbound.repeat" && running("netflow")) return px("netflow", "inbound", { svc: d.service || "" });       // where it can be marked as expected
  if (n.source === "behaviour" && running("netflow")) return px("netflow", "behaviour", { host: n.subject });
  if (n.source === "threat") {
    if (running("netflow")) return px("netflow", "threats", { host: n.subject });
    if (running("syslog")) return px("syslog", d.met ? "tls" : "dns", {});
  }
  if (n.source === "matched" && running("syslog")) return px("syslog", "matched", { filter: `${n.node_id || 0}:${d.filter}`, source: n.kind === "syslog.matched" ? n.subject : "" });
  if (n.source === "syslog" && running("syslog")) {
    const q = { flows: "flows_percent=", drops: `interface=${d.port},drop_packets_${d.why}`, bypass: "bypass_active=", msg: d.msg }[d.what] || String(d.line || "").slice(0, 40);
    return px("syslog", "lines", { q });
  }
  return { tab: "events" };
}

/** The address of a plugin's page, opened at a place in it ({hash, q}). */
export function pluginSrc(name, lang, theme, go, place = "") {
  const q = new URLSearchParams({ lang: lang === "zh-TW" ? "zh" : "en", theme, ...(place ? { in: place } : {}) });
  for (const [k, v] of Object.entries(go?.q || {})) if (v != null && v !== "") q.set(k, v);
  return `/px/${encodeURIComponent(name)}/ui/index.html?${q}${go?.hash ? "#" + go.hash : ""}`;
}

/** "3 分鐘前": how long ago, in the page's words. */
export function agoText(ts, t, now = Date.now() / 1000) {
  const s = Math.max(0, now - Number(ts || 0));
  return s < 60 ? t("nt.ago.now") : s < 3600 ? fill(t("nt.ago.m"), { n: Math.floor(s / 60) }) : s < 86400 ? fill(t("nt.ago.h"), { n: Math.floor(s / 3600) }) : fill(t("nt.ago.d"), { n: Math.floor(s / 86400) });
}

/** What the bell itself shows: the unread ones in red or amber by the worst of them, else how many are still in force. */
export function bellState(v) {
  const unread = Number(v?.unread) || 0, active = Number(v?.active_n) || 0, cap = (n) => (n > 99 ? "99+" : String(n));
  return unread ? { tone: v.worst === "critical" ? " hot" : " warm", count: cap(unread) } : active ? { tone: "", count: cap(active) } : { tone: "", count: "" };
}

/** What an AI tool is told to reach this manager (the MCP card, manager 0.38.0): the command of Claude Code, and the entry most other tools take. */
export const MCP_DAYS = ["30", "90", "365", ""];                 // "": without an end
export function mcpSetup(url, token) {
  const bearer = `Bearer ${token}`;
  return {
    claude: `claude mcp add --scope user --transport http grism-manager ${url} --header "Authorization: ${bearer}"`,
    json: JSON.stringify({ mcpServers: { "grism-manager": { type: "http", url, headers: { Authorization: bearer } } } }, null, 2),
  };
}

/** What stands between a tool and this manager's certificate: {trust: it is signed by itself, so the tool has to be told; name: it is not made for the
    address this page was opened with; renew: this manager made it and can make it again}. `host` as in location.hostname. */
export function mcpCertificate(c, host) {
  if (!c) return { trust: false, name: false, renew: false };
  const h = String(host || "").replace(/^\[|\]$/g, "").toLowerCase();
  const covers = c.names.some((n) => { const x = n.toLowerCase(); return x === h || (x.startsWith("*.") && h.split(".").slice(1).join(".") === x.slice(2)); });
  return { trust: !!c.self_signed, name: !covers, renew: !covers && !!c.ours };
}

/** The manager's words on a token, as a text key and what goes into it; null for anything else. */
export function mcpError(text) {
  const x = String(text || ""), m = /^(.+): not an address or a network$/.exec(x);
  if (m) return { key: "probe.e.form", x: m[1] };
  for (const [re, key] of [[/^a name first/, "mcp.e.name"], [/of that name already/, "mcp.e.twice"], [/^at most \d+ tokens/, "mcp.e.many"], [/^at most \d+ addresses/, "mcp.e.hosts"], [/left alone/, "mcp.e.cert"]])
    if (re.test(x)) return { key };
  return null;
}

/* ---- what an AI tool proposed (Proposals.jsx, manager 0.39.0) ---- */
export const PROPOSAL_HOLDS = [60, 180, 600, 1800];
export const proposalTone = (state) => ({ waiting: "wait", applying: "wait", holding: "trial", running: "trial", done: "ok", failed: "bad", reverted: "off", stopped: "off" })[state] || "off";
/** Time left, m:ss; hours for what waits longer than one. */
export function fmtLeft(s) {
  const n = Math.max(0, Math.ceil(Number(s) || 0)), p = (x) => String(x).padStart(2, "0");
  return n >= 3600 ? `${Math.floor(n / 3600)}:${p(Math.floor((n % 3600) / 60))}:${p(n % 60)}` : `${Math.floor(n / 60)}:${p(n % 60)}`;
}
export const countOf = (lines, mark) => (lines || []).filter((x) => x[0] === mark).length;
/** What a change does, from the manager's own comparison: [{text, bad}]. */
export function proposalDoes(c, t) {
  const out = [], say = (key, o, bad) => out.push({ text: fill(t(key), o), bad: !!bad }), sep = "、";
  if (!c) return out;
  if (c.lost_ports?.length) say("pp.d.lost", { x: c.lost_ports.join(sep) }, true);
  for (const [k, pre] of [["filters", "F"], ["outputs", "O"]])
    for (const what of ["added", "removed", "changed"]) if (c[k]?.[what]?.length) say(`pp.d.${k}.${what}`, { x: c[k][what].map((i) => pre + i).join(sep) }, what === "removed");
  const a = [...(c.chains?.added || [])], r = [...(c.chains?.removed || [])], both = a.filter((p) => { const i = r.indexOf(p); if (i < 0) return false; r.splice(i, 1); return true; });
  const left = [...a]; for (const p of both) left.splice(left.indexOf(p), 1);
  if (both.length) say("pp.d.chains.changed", { x: both.join(sep) });
  if (left.length) say("pp.d.chains.added", { x: left.join(sep) });
  if (r.length) say("pp.d.chains.removed", { x: r.join(sep) }, true);
  for (const k of ["inputs", "actions"]) if (c[k]?.added || c[k]?.removed) say(`pp.d.${k}`, { a: c[k].added, r: c[k].removed });
  if (!out.length) say("pp.d.none", {});
  return out;
}
/** Which packets a capture takes. */
export function captureWhat(s, t) {
  if (s.filter) return fill(t("pp.c.filter"), { x: s.filter });
  const x = [s.ip && s.peer ? fill(t("pp.c.between"), { a: s.ip, b: s.peer }) : s.ip ? fill(t("pp.c.ip"), { x: s.ip }) : "", s.l4port ? fill(t("pp.c.port"), { x: s.l4port }) : ""].filter(Boolean);
  return x.length ? x.join(" · ") : t("pp.c.all");
}
/* The manager's words on a proposal, in the page's language; a node's own words in them by the Studio's table (deviceMsg). */
const PROPOSAL_ZH = [
  [/^nobody decided in time$/, () => "時限內沒有人處理"], [/^nobody kept it in time$/, () => "時限內沒有人按保留"],
  [/^kept on the node itself(?: by (.+))?$/, (m) => (m[1] ? `由 ${m[1]} 在設備上保留` : "已在設備上保留")],
  [/^taken back by (.+)$/, (m) => `由 ${m[1]} 還原`], [/^taken back on the node itself$/, () => "已在設備上還原"], [/^rolled back on request by (.+)$/, (m) => `由 ${m[1]} 在設備上還原`],
  [/^the node runs the file from before again$/, () => "設備執行的是原本的設定"], [/^it did not reach the node \((.*)\)$/, (m) => `沒有送達設備(${m[1]})`],
  [/^(\S+) on (.+) is neither the old one nor the proposed one: somebody changed it meanwhile$/, (m) => `${m[2]} 的 ${m[1]} 既不是原本的,也不是提議的內容:期間有人改過`],
  [/^(\S+) on (.+) was changed after this was proposed: the AI tool has to look at it again$/, (m) => `${m[2]} 的 ${m[1]} 在提議之後被改過,沒有套用。請讓 AI 重新查看後再提議`],
  [/^the packet engine did not load it: (.*)$/s, (m, dev) => `封包引擎無法載入:${dev(m[1])}`],
  [/^stopped by GRISM Manager at ([\d,]+) MB, before (\S+) is full$/, (m) => `到 ${m[1]} MB 時自動停止,避免 ${m[2]} 寫滿`], [/^stopped by (.+)$/, (m) => `由 ${m[1]} 停止`],
  [/^the node refused it: (.*)$/s, (m, dev) => `設備拒絕:${dev(m[1])}`], [/^the node took it without holding it: an older web API\. Look at its configuration$/, () => "設備的網頁版本較舊,直接套用了而沒有保留還原的機會。請查看它的設定"],
  [/^(\S+) on (.+) is not there any more$/, (m) => `${m[2]} 上已經沒有 ${m[1]}`], [/^(\S+) on (.+) has room for only ([\d,]+) MB now: make room first$/, (m) => `${m[2]} 的 ${m[1]} 目前只能再寫 ${m[3]} MB,請先清出空間`],
  [/^the node has not answered since \((.*)\): look at it$/, (m) => `設備之後就沒有回應(${m[1]}),請查看設備`],
  [/^this proposal is (\w+)(?: already|: there is nothing to keep or take back)$/, (m, dev, t) => `這個提議目前是「${t("pp.s." + m[1])}」,不能再做這個動作`], [/^this capture is not running$/, () => "側錄已經不在進行"],
  [/^proposal (\d+) is still going on on (.+): finish that first$/, (m) => `${m[2]} 還有另一個提議正在進行,請先處理完`],
  [/^on (.+) another change \((.+)\) still waits to be kept or taken back: finish that first$/, (m) => `${m[1]} 有另一個變更(${m[2]})等待保留或還原,請先處理完`],
  [/^(.+) is being worked on \((.+)\): try again afterwards$/, (m) => `${m[1]} 正在作業中(${m[2]}),請稍後再試`], [/^(.+) is (offline|error|auth)$/, (m) => `${m[1]} 目前無法使用(${m[2] === "offline" ? "離線" : "異常"})`],
  [/^there is no such node any more$/, () => "這個節點已經移除"], [/^no such proposal$/, () => "找不到這個提議"],
  [/^(.*); it takes the change back by itself when the time is up$/s, (m) => `${m[1]};時限到時設備會自動還原`], [/^(.*); whether the capture started is not known$/s, (m) => `${m[1]};無法確認側錄是否已開始`],
  [/^already so before the change: (.*)$/s, (m, dev) => `變更前就有:${dev(m[1])}`],
];
export function proposalWhy(text, t, lang) {
  const x = String(text || "");
  if (lang !== "zh-TW") return x;
  for (const [re, f] of PROPOSAL_ZH) { const m = re.exec(x); if (m) return f(m, (y) => deviceMsg(y, lang), t); }
  return deviceMsg(x, lang);
}
