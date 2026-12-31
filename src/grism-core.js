/* ============================================================
   GRISM Studio — core logic (pure, UI-free)

   Everything here is a pure function or a static catalogue: the GRISM XML
   document model, serialisers, parsers, validators, human-readable summaries
   and formatting helpers. No React, no DOM (except the XML parsers, which are
   passed text and use DOMParser where available).

   Keeping this separate means the regression suite can import and test the
   REAL implementation rather than a copy of it.
   ============================================================ */

/* XML parsing needs a DOMParser. Browsers provide one; under Node (the test
   suite) callers can inject one via setDomParser() so the same code is tested. */
let _DomParser = typeof DOMParser !== "undefined" ? DOMParser : null;
export function setDomParser(impl) { _DomParser = impl; }
function parseXml(text) {
  if (!_DomParser) throw new Error("no DOMParser available — call setDomParser()");
  return new _DomParser().parseFromString(text, "application/xml");
}

/* ============================================================
   GRISM XML Studio (integrated prototype)
   One app, one document model, three workspaces:
     • Templates — start from a known-good pattern
     • Filters   — define F1, F2… as recursive boolean trees
     • Chain     — wire ingress → filter tests → outputs
   Everything writes to a single `doc`; Export renders the whole
   <run>. Filter ids defined in Filters flow into Chain, so the
   chain knows which references are local vs device-side.
   ============================================================ */

/* ===================== shared ids / helpers ===================== */
export let _id = 0;
export const nid = () => `n${++_id}`;
export const esc = (s) => String(s).replace(/[<>&"]/g, (c) =>
  ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
export const splitList = (s) => s.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
// Deep-clone a model object for duplication, regenerating any internal node
// "id" fields (the n… keys used for tree/mod identity) so the copy shares no
// references with the original. The top-level element id/cid is set separately.
export function cloneForDup(obj) {
  if (Array.isArray(obj)) return obj.map(cloneForDup);
  if (obj && typeof obj === "object") {
    const out = {};
    for (const [key, val] of Object.entries(obj)) {
      if (key === "id" && typeof val === "string" && /^n\d+$/.test(val)) out[key] = nid();
      else out[key] = cloneForDup(val);
    }
    return out;
  }
  return obj;
}

/* ===================== field catalogue =====================
   GRISM <find> name list, mirroring g_ftype[] in the firmware's
   tools/common/fc.c. `kind` drives which relations are offered and how the
   value is validated. exists = boolean presence check (no value).

   Six g_ftype entries are deliberately absent, because writing them into a
   <find> does nothing:
     service.google.youtube      match case is an empty stub; never matches.
     ip.addr.hash                these four are filled from binary hash tables
     dns.qry.name.hash           pushed over the GRISM data protocol, not from
     dns.qry.name_public_suffix.hash   a content string in the XML.
     http.request.url.hash
     5-tuple.live                synthesised by the firmware when a filter has
                                 tuple5_live_hashtable_size; not authorable.
   Check the firmware before adding anything here — a name g_ftype does not
   know is dropped with a log line, leaving a filter weaker than the UI shows. */
export const FIELDS = [
  { g: "Ethernet / VLAN", items: [
    { v: "eth.addr", label: "MAC (src or dst)", kind: "mac" },
    { v: "eth.src", label: "Source MAC", kind: "mac" },
    { v: "eth.dst", label: "Destination MAC", kind: "mac" },
    { v: "eth.type", label: "EtherType", kind: "uint16" },
    { v: "vlan.id", label: "VLAN ID", kind: "vlan" },
    { v: "vlan.l2.id", label: "VLAN layer-2 ID", kind: "vlan" },
    { v: "vlan.priority", label: "VLAN priority", kind: "uint8" },
  ]},
  { g: "IPv4", items: [
    { v: "ip", label: "is IPv4", kind: "exists" },
    { v: "ip.addr", label: "IP (src or dst)", kind: "ip" },
    { v: "ip.src", label: "Source IP", kind: "ip" },
    { v: "ip.dst", label: "Destination IP", kind: "ip" },
    { v: "ip.proto", label: "IP protocol", kind: "uint8" },
    { v: "ip.fragment", label: "is IPv4 fragment", kind: "exists" },
    { v: "ip.flags.df", label: "don't-fragment flag", kind: "bit" },
    { v: "ip.flags.mf", label: "more-fragment flag", kind: "bit" },
    { v: "ip.dsfield", label: "DiffServ field", kind: "uint8" },
  ]},
  { g: "IPv6", items: [
    { v: "ipv6", label: "is IPv6", kind: "exists" },
    { v: "ipv6.addr", label: "IPv6 (src or dst)", kind: "ipv6" },
    { v: "ipv6.src", label: "Source IPv6", kind: "ipv6" },
    { v: "ipv6.dst", label: "Destination IPv6", kind: "ipv6" },
    { v: "ipv6.nxt", label: "Next header", kind: "uint8" },
  ]},
  { g: "TCP", items: [
    { v: "tcp", label: "is TCP", kind: "exists" },
    { v: "tcp.port", label: "TCP port (src or dst)", kind: "port" },
    { v: "tcp.srcport", label: "TCP source port", kind: "port" },
    { v: "tcp.dstport", label: "TCP dest port", kind: "port" },
    { v: "tcp.flags.syn", label: "TCP SYN", kind: "bit" },
    { v: "tcp.flags.ack", label: "TCP ACK", kind: "bit" },
    { v: "tcp.flags.fin", label: "TCP FIN", kind: "bit" },
    { v: "tcp.flags.reset", label: "TCP RST", kind: "bit" },
  ]},
  { g: "UDP / SCTP", items: [
    { v: "udp", label: "is UDP", kind: "exists" },
    { v: "udp.port", label: "UDP port (src or dst)", kind: "port" },
    { v: "udp.srcport", label: "UDP source port", kind: "port" },
    { v: "udp.dstport", label: "UDP dest port", kind: "port" },
    { v: "sctp", label: "is SCTP", kind: "exists" },
    { v: "sctp.port", label: "SCTP port (src or dst)", kind: "port" },
    { v: "sctp.srcport", label: "SCTP source port", kind: "port" },
    { v: "sctp.dstport", label: "SCTP dest port", kind: "port" },
    { v: "5-tuple", label: "5-tuple (sip dip proto sp dp)", kind: "tuple" },
  ]},
  { g: "GTP", items: [
    { v: "gtp.cp", label: "GTP control plane", kind: "exists" },
    { v: "gtp.data", label: "GTP data", kind: "exists" },
    /* No plain "gtp.imsi" here: an old field table in the firmware's
       doc/filter.md listed it, but it is not in g_ftype[] (checked across every
       branch), so the device logs "filter find type unsupport" and drops the
       find -- leaving a filter that quietly matches on fewer conditions than
       the UI showed. That table has since been removed in favour of fc.c.
       ip.addr.related.gtp.imsi below is the real, implemented field. */
    { v: "gtp.teid", label: "GTP TEID", kind: "str" },
    { v: "gtp.data.by.s1ap.CellIdentity", label: "S1AP Cell Identity", kind: "num" },
    { v: "gtp.data.by.s1ap.SubscriberProfileIDforRFP", label: "S1AP Subscriber Profile ID for RFP", kind: "num" },
    { v: "ip.addr.related.gtp.imsi", label: "IP related to GTP IMSI", kind: "str" },
    { v: "mec.mapping.ue.ipv4.connected", label: "UE IPv4 in MEC mapping", kind: "exists" },
  ]},
  { g: "Tunnels", items: [
    { v: "gre", label: "is GRE", kind: "exists" },
    { v: "vxlan", label: "is VXLAN", kind: "exists" },
    { v: "vxlan.vni", label: "VXLAN VNI", kind: "uint24" },
    { v: "erspan.spanid", label: "ERSPAN ID", kind: "num" },
    { v: "tunnel.outerlayer.ip.dsfield", label: "Outer layer DiffServ", kind: "uint8" },
    { v: "tunnel.innerlayer1.ip.dsfield", label: "Inner layer 1 DiffServ", kind: "uint8" },
    { v: "tunnel.innerlayer2.ip.dsfield", label: "Inner layer 2 DiffServ", kind: "uint8" },
  ]},
  { g: "VoIP", items: [
    { v: "voip", label: "is SIP or RTP", kind: "exists" },
    { v: "voip.account", label: "VoIP account", kind: "str" },
    { v: "voip.from", label: "VoIP from", kind: "str" },
    { v: "voip.to", label: "VoIP to", kind: "str" },
  ]},
  { g: "DNS", items: [
    { v: "dns.a", label: "DNS type-A address", kind: "ip" },
    { v: "dns.flags.response", label: "DNS response flag", kind: "bit" },
    { v: "dns.count.add_rr", label: "DNS additional RR count", kind: "num" },
    { v: "dns.qry.type", label: "DNS query type", kind: "num" },
    { v: "dns.qry.name", label: "DNS query name", kind: "str" },
    { v: "dns.qry.name_public_suffix", label: "DNS query public suffix", kind: "str" },
    { v: "dns.qry.name.resp.ip.addr", label: "DNS name → response IP", kind: "str" },
  ]},
  { g: "HTTP", items: [
    { v: "http", label: "is HTTP", kind: "exists" },
    { v: "http.request", label: "is HTTP request", kind: "exists" },
    { v: "http.host", label: "HTTP host", kind: "str" },
    { v: "http.request.uri", label: "HTTP request URI", kind: "str" },
    { v: "http.request.method", label: "HTTP method", kind: "str" },
    { v: "http.request.url", label: "HTTP request URL", kind: "str" },
  ]},
  { g: "TLS / SSL", items: [
    { v: "ssl", label: "is SSL", kind: "exists" },
    { v: "ssl.server_name", label: "TLS server name (SNI)", kind: "str" },
    { v: "ssl.server_name_public_suffix", label: "TLS SNI public suffix", kind: "str" },
    { v: "ssl.handshake.type", label: "TLS handshake type", kind: "bit" },
    { v: "ssl.ja3_digest", label: "TLS JA3 digest", kind: "str" },
    { v: "ssl.ja3s_digest", label: "TLS JA3S digest", kind: "str" },
    { v: "tls.handshake.ja4", label: "TLS JA4 (client hello)", kind: "ja4" },
    { v: "tls.handshake.ja4_a", label: "TLS JA4 a (prefix)", kind: "ja4part" },
    { v: "tls.handshake.ja4_b", label: "TLS JA4 b (cipher hash)", kind: "ja4part" },
    { v: "tls.handshake.ja4_c", label: "TLS JA4 c (extension hash)", kind: "ja4part" },
    { v: "tls.handshake.ja4s", label: "TLS JA4S (server hello)", kind: "ja4s" },
    { v: "tls.handshake.ja4s_a", label: "TLS JA4S a (prefix)", kind: "ja4part" },
    { v: "tls.handshake.ja4s_b", label: "TLS JA4S b (cipher)", kind: "ja4part" },
    { v: "tls.handshake.ja4s_c", label: "TLS JA4S c (extension hash)", kind: "ja4part" },
    { v: "quic.tag", label: "QUIC tag", kind: "quictag" },
  ]},
  { g: "ARP / FTP", items: [
    { v: "arp", label: "is ARP", kind: "exists" },
    { v: "arp.request", label: "is ARP request", kind: "exists" },
    { v: "arp.reply", label: "is ARP reply", kind: "exists" },
    { v: "arp.request.target.ip", label: "ARP target IP", kind: "ip" },
    { v: "arp.request.sender.ip", label: "ARP sender IP", kind: "ip" },
    { v: "ftp", label: "is FTP", kind: "exists" },
  ]},
  { g: "ICMP", items: [
    { v: "icmp", label: "is ICMP", kind: "exists" },
    { v: "icmp.type", label: "ICMP type", kind: "num" },
    { v: "icmp.code", label: "ICMP code", kind: "num" },
  ]},
  { g: "Meta / flow / system", items: [
    { v: "regex", label: "Regular expression", kind: "regex" },
    { v: "country.iso_code", label: "Country ISO code", kind: "country" },
    { v: "packet.len", label: "Packet length", kind: "num" },
    { v: "grism.srcport", label: "Ingress port", kind: "grismport" },
    { v: "grism.port.linkdown", label: "Port link down", kind: "grismport" },
    { v: "session.packet.nth", label: "Nth packet in flow", kind: "num" },
    { v: "heartbeat.target.miss.id", label: "Heartbeat miss (target id)", kind: "num" },
    { v: "heartbeat.target.miss.nth", label: "Heartbeat miss (target index)", kind: "num" },
    { v: "flowtable.matched.fid", label: "Flow matched filter id", kind: "fidref" },
    { v: "flowtable.inport", label: "Flow ingress port", kind: "grismport" },
    { v: "dstmac.in.l2gre.mapping.table", label: "dstMAC in l2gre table", kind: "exists" },
    { v: "dstmac.in.vxlan.mapping.table", label: "dstMAC in vxlan table", kind: "exists" },
    { v: "dstip.in.dns.response.ip.table", label: "dstIP in DNS response table", kind: "exists" },
  ]},
];
export const FIELD_INDEX = Object.fromEntries(FIELDS.flatMap((g) => g.items.map((i) => [i.v, i])));

export const RELS = {
  exists: ["==","!="], num: ["==","!=",">=","<="], uint8: ["==","!=",">=","<="],
  uint16: ["==","!=",">=","<="], uint24: ["==","!=",">=","<="], port: ["==","!=",">=","<="],
  vlan: ["==","!=",">=","<="], bit: ["==","!="],
  default: ["==","!="],
};
export const relationsFor = (k) => RELS[k] ?? RELS.default;

export const VAL = {
  mac: (s) => /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/.test(s) ? null : "MAC expected",
  ip: (s) => /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)(\/([0-9]|[12]\d|3[0-2]))?$/.test(s) ? null : "IPv4 or CIDR",
  ipv6: (s) => /^[0-9A-Fa-f:]+(\/\d{1,3})?$/.test(s) && s.includes(":") ? null : "IPv6 address",
  port: (s) => /^\d+$/.test(s) && +s <= 65535 ? null : "Port 0–65535",
  vlan: (s) => /^\d+$/.test(s) && +s >= 1 && +s <= 4094 ? null : "VLAN 1–4094",
  uint8: (s) => /^\d+$/.test(s) && +s <= 255 ? null : "0–255",
  uint16: (s) => /^\d+$/.test(s) && +s <= 65535 ? null : "0–65535",
  uint24: (s) => /^\d+$/.test(s) && +s <= 16777215 ? null : "0–16777215",
  bit: (s) => s === "0" || s === "1" ? null : "0 or 1",
  num: (s) => /^\d+$/.test(s) ? null : "Number",
  ratio: (s) => /^\d+(\.\d+)?$/.test(s) && +s > 0 ? null : "Times the capture's pace, e.g. 25 or 0.5",
  int: (s) => /^-?\d+$/.test(s) ? null : "Integer",
  country: (s) => /^[A-Za-z]{2}$/.test(s) ? null : "ISO code, e.g. TW",
  grismport: (s) => /^[A-Z]\d+$/.test(s) ? null : "Port, e.g. P0",
  fidref: (s) => /^F\d+$/.test(s) ? null : "Filter id, e.g. F1",
  tuple: (s) => s.trim().split(/\s+/).length === 5 ? null : "5 fields: sip dip proto sp dp (- = any)",
  // JA4  = a_b_c, a = proto + tls ver + sni + cipher/ext counts + alpn (10), b/c = 12 hex
  ja4: (s) => /^[tqd][a-z0-9]{2}[di]\d{4}[a-z0-9]{2}_[0-9a-f]{12}_[0-9a-f]{12}$/.test(s)
    ? null : "JA4, e.g. t13d1516h2_8daaf6152771_02713d6af862",
  // JA4S = a_b_c, a = proto + tls ver + ext count + alpn (7), b = 4 hex cipher, c = 12 hex
  ja4s: (s) => /^[tqd][a-z0-9]{2}\d{2}[a-z0-9]{2}_[0-9a-f]{4}_[0-9a-f]{12}$/.test(s)
    ? null : "JA4S, e.g. t130200_1301_234ea6891581",
  // a single a/b/c segment — the device compares one segment, so "_" can never match
  ja4part: (s) => /^[0-9a-z]+$/.test(s) ? null : "One JA4 part, no _",
  // the device only maps "CHLO" to a tag; anything else parses to 0 and can
  // never match, so reject it here rather than let it through silently
  quictag: (s) => /^CHLO$/i.test(s) ? null : "CHLO",
  str: (s) => s && s.length ? null : "Required",
  regex: (s) => s && s.length ? null : "Pattern required",
  exists: () => null,
};
export const validate = (k, v) => (VAL[k] ?? VAL.str)(v ?? "");
export const ph = (k) => ({ ip:"8.8.8.8", ipv6:"2001:db8::1", mac:"12:34:56:78:9a:bc", port:"443",
  vlan:"100", uint8:"6", uint16:"2048", uint24:"1", bit:"1", country:"TW", num:"500",
  grismport:"P0", fidref:"F1", tuple:"- 192.168.1.203 - - 443", regex:"\\x08facebook\\x03com",
  ja4:"t13d1516h2_8daaf6152771_02713d6af862", ja4s:"t130200_1301_234ea6891581",
  ja4part:"8daaf6152771", quictag:"CHLO" }[k] ?? "value");

/* ===================== filter (boolean tree) model ===================== */
/* A new condition starts on the same field as the one before it: conditions in
   a group are nearly always about the same thing, so repeating the previous
   choice saves picking it again. Falls back to ip.addr for the first one. */
export const mkFind = (field = "ip.addr") => {
  const f = FIELD_INDEX[field] ? field : "ip.addr";
  const rels = relationsFor(FIELD_INDEX[f]?.kind ?? "str");
  return { id: nid(), t: "find", field: f, rel: rels[0] ?? "==", val: "" };
};

/* The field the next condition added to this group should start on. */
export const lastFindField = (node) => {
  const kids = node?.children ?? [];
  for (let i = kids.length - 1; i >= 0; i--) {
    if (kids[i]?.t === "find" && kids[i].field) return kids[i].field;
  }
  return "ip.addr";
};
export const mkGroup = (op) => ({ id: nid(), t: op, children: [mkFind()] });
/* A NOT wraps exactly one sub-expression (run.xsd's notType), so what it holds
   decides whether anything can be added to it afterwards. A bare find is a
   dead end -- the editor offers no way to put a second condition beside it --
   so the group goes in first and the condition inside that. */
export const mkNot = () => ({ id: nid(), t: "not", children: [mkGroup("or")] });

export function tUpdate(node, id, fn) {
  if (node.id === id) return fn(node);
  if (!node.children) return node;
  let ch = false;
  const kids = node.children.map((c) => { const u = tUpdate(c, id, fn); if (u !== c) ch = true; return u; });
  return ch ? { ...node, children: kids } : node;
}
export function tRemove(node, id) {
  if (!node.children) return node;
  return { ...node, children: node.children.filter((c) => c.id !== id).map((c) => tRemove(c, id)) };
}
/* XML comments inside a filter or a chain ride on the model (2.354.0): the ones
   above an element as that element's own, kept in the order they came, and
   written back where they stood. A hand-written list labels its entries that
   way (`<!-- 20231125 bitdefender relay server bypass -->` above an address),
   and the serialiser used to drop every one of them. Text verbatim. */
export const commentLines = (list, pad) => (Array.isArray(list) ? list : []).map((c) => `${pad}<!--${c}-->`);
export function serializeCriterion(node, depth) {
  const pad = "  ".repeat(depth);
  const pre = commentLines(node._comments, pad);
  if (node.t === "find") {
    // every find emits relation + content; exists-type fields carry an empty
    // content ("") since they have no value.
    const kind = FIELD_INDEX[node.field]?.kind ?? "str";
    const rel = node.rel || "==";
    const val = kind === "exists" ? "" : node.val;
    // the id first, as hand-written lists put it (<find id="1" name=...>)
    const fid = String(node.findId ?? "").trim();
    const idAttr = fid ? ` id="${esc(fid)}"` : "";
    return [...pre, `${pad}<find${idAttr} name="${node.field}" relation="${rel}" content="${esc(val)}" />`].join("\n");
  }
  // comments after a group's last condition (or in an empty one) stay inside it
  const inner = [...(node.children ?? []).map((c) => serializeCriterion(c, depth + 1)),
    ...commentLines(node._tail, "  ".repeat(depth + 1))].join("\n");
  return [...pre, `${pad}<${node.t}>\n${inner}\n${pad}</${node.t}>`].join("\n");
}
export function serializeFilter(f) {
  const fa = f.fattrs ?? {};
  const attrs = [`id="${f.id}"`, f.name ? `name="${esc(f.name)}"` : null,
    f.alt ? `alt="${esc(f.alt)}"` : null,
    `sessionBase="${f.sessionBase}"`,
    f.matchedlog === "yes" ? `matchedlog="yes"` : null,
    (fa.masking && fa.masking !== "no") ? `masking="${esc(fa.masking)}"` : null,
    fa.maxPackets ? `maxPackets="${esc(fa.maxPackets)}"` : null,
    fa.tuple5_live_hashtable_size ? `tuple5_live_hashtable_size="${esc(fa.tuple5_live_hashtable_size)}"` : null,
    fa.start ? `start="${esc(fa.start)}"` : null,
    fa.position ? `position="${esc(fa.position)}"` : null,
    fa.within ? `within="${esc(fa.within)}"` : null,
    fa.mpslog ? `mpslog="${esc(fa.mpslog)}"` : null,
    f.blockifempty === "yes" ? `blockifempty="yes"` : null].filter(Boolean).join(" ");
  // comments inside <filter> around its condition tree
  const head = commentLines(f._head, "  "), foot = commentLines(f._foot, "  ");
  return [`<filter ${attrs}>`, ...head, serializeCriterion(f.root, 1), ...foot, `</filter>`].join("\n");
}

/* ===================== human-readable summary (Overview page) ===================== */
// A short readable description of a filter's boolean tree, e.g.
// "TCP port == 443 OR UDP port == 443" or "country == CN,RU AND NOT (ip == …)".
/* Which heartbeat target a condition is about.

   The two heartbeat fields name a target in different ways, and the firmware
   resolves both to the same thing -- an index into the configured targets, in
   config order (fc.c:3523 via config_heartbeat_target_seek_idx):

     heartbeat.target.miss.id   the target's own id
     heartbeat.target.miss.nth  that index directly, counted from 0

   An id with no target is worth saying out loud: seek_idx returns 0 when it
   finds nothing, so the filter silently watches the FIRST target instead of
   the one that was meant. */
export function heartbeatTarget(field, val, targets) {
  if (!Array.isArray(targets) || !targets.length) return null;   // nothing to resolve against yet
  const n = Number(String(val ?? "").trim());
  if (!Number.isFinite(n) || String(val ?? "").trim() === "") return null;
  if (field === "heartbeat.target.miss.id") {
    const hit = targets.find((x) => Number(x.id) === n);
    return hit ? { target: hit } : { missing: true };
  }
  if (field === "heartbeat.target.miss.nth") {
    const hit = targets[n];                                      // 0-based, config order
    return hit ? { target: hit } : { missing: true };
  }
  return null;
}

/* How that target reads: the hop it watches, and its description if it has
   one. "P1 → P2" is the same shape the filter editor's picker uses. */
export function heartbeatHopText(hit, tr) {
  if (!hit) return "";
  if (hit.missing) return tr("crit.hbMissing");
  const t = hit.target;
  const hop = [t.sendPort, t.receivePort].every(Boolean) ? `${t.sendPort} → ${t.receivePort}` : "";
  const bits = [hop, t.description].filter(Boolean);
  /* Only when the configuration actually says so. A target list that does not
     carry the flag must not have every target reported as switched off. */
  if (t.enable === false) bits.push(tr("crit.hbOff"));
  return bits.join(" · ");
}

export function describeCriterion(node, t, hbTargets) {
  const tr = t || ((k) => ({ "crit.and": "AND", "crit.or": "OR", "crit.not": "NOT", "crit.matchAll": "(matches all)", "crit.matchAny": "(matches any)",
    "crit.hbMissing": "(no such target in the configuration)", "crit.hbOff": "disabled" }[k] || k));
  if (!node) return "";
  if (node.t === "find") {
    const f = FIELD_INDEX[node.field]; const kind = f?.kind ?? "str";
    const label = f?.label ?? node.field;
    if (kind === "exists") return label;
    const base = `${label} ${node.rel || "=="} ${node.val || "?"}`;
    /* A heartbeat condition names a target by number, which says nothing about
       what is being watched. Resolve it against the configuration so the
       condition reads as the hop it is about. */
    const hop = heartbeatHopText(heartbeatTarget(node.field, node.val, hbTargets), tr);
    return hop ? `${base} (${hop})` : base;
  }
  const AND = tr("crit.and"), OR = tr("crit.or");
  const kids = (node.children ?? []).map((c) => describeCriterion(c, t, hbTargets)).filter(Boolean);
  if (node.t === "not") return `${tr("crit.not")} (${kids.join(", ")})`;
  if (!kids.length) return node.t === "and" ? tr("crit.matchAll") : tr("crit.matchAny");
  const joiner = node.t === "and" ? ` ${AND} ` : ` ${OR} `;
  return kids.length > 1 ? kids.map((k) => (k.includes(` ${AND} `) || k.includes(` ${OR} `) ? `(${k})` : k)).join(joiner) : kids[0];
}
/* What a custom output actually does to a packet, in one short line per
   action. The chain node can only show "O1(P5)": that names the output and
   its port, and says nothing about the rewriting, tagging or encapsulation
   that is the reason for defining an output rather than naming a port.

   The labels are OUT_MODS' own, which is what the outputs tab shows, so the
   two read the same way. */
export function outputActions(o, t) {
  const tr = t || ((k) => k);
  const out = [];
  (o?.mods ?? []).filter((m) => m && m.k).forEach((m) => {
    const meta = OUT_MOD_INDEX[m.k];
    const label = meta?.label ?? m.k;
    const val = String(m.val ?? "").trim();
    /* A VLAN modifier carries the operation as well as the id, and "replace"
       against "add" is the whole difference between two very similar outputs. */
    const op = m.op ? String(m.op) : "";
    const attrs = Object.entries(m.attrs ?? {})
      .filter(([, v]) => v && v !== "no").map(([k, v]) => (v === "yes" ? k : `${k}=${v}`));
    out.push([label, op, val, attrs.join(" ")].filter(Boolean).join(" ").trim());
  });
  // the output's own attributes: encapsulation type, MTU, the stop-after timer
  const oa = o?.oattrs ?? {};
  Object.entries(oa).forEach(([k, v]) => {
    const val = String(v ?? "").trim();
    if (val) out.push(`${k} ${val}`);
  });
  if (!out.length) out.push(tr("ch.tipPlainOut"));
  return out;
}

/* What a chain's own VLAN handling does, for the hover on an ingress or an
   output node. These are attributes on <in> and <out> rather than anything in
   an <output>, so nothing else in the picture shows them -- a chain that tags
   on its way out and strips on its way back in looks exactly like one that
   does not. */
export function vlanOpText(v, t) {
  const tr = t || ((k) => k);
  if (!v || !v.vlantype) return "";
  if (v.vlantype === "stripping") return tr("ch.vlanStrip");
  if (v.vlantype === "tagging") return tr("ch.vlanTag").replace("{id}", String(v.vlanid ?? ""));
  return String(v.vlantype);
}

/* The plain ports a chain names, with whatever the operator called them. The
   O-tokens are somebody else's business (outDestinations); these are the ones
   that are just a port. */
export function plainPorts(ports, descs = {}) {
  return String(ports ?? "").split(",").map((p) => p.trim()).filter(Boolean)
    .filter((p) => !/^O\d+$/.test(p))
    .map((p) => ({ name: p === "0" ? "drop" : p, desc: descs[p] || "" }));
}

/* The same list for a hover, with consecutive ports merged into a range. A tip
   over a chain taking sixteen ports was sixteen rows deep; it is one or two
   when nobody named them.

   Only where the description matches, and that is the whole constraint: a row
   exists to say what the operator called that port, so merging P4 "uplink" into
   P3-P5 would be shortening the tip by deleting the reason it is there. Runs of
   two merge as well -- unlike compactPorts, which weighs "P10-P11" against
   "P10,P11" by width; here the saving is a row, and a row is always worth more
   than two characters. */
export function plainPortRuns(ports, descs = {}) {
  const part = /^([A-Za-z]+)(\d+)$/;
  const out = [];
  let run = null;                  // { pre, first, last, desc }
  const flush = () => {
    if (!run) return;
    out.push({
      name: run.first === run.last ? `${run.pre}${run.first}`
        : `${run.pre}${run.first}-${run.pre}${run.last}`,
      desc: run.desc,
    });
    run = null;
  };
  for (const r of plainPorts(ports, descs)) {
    const m = part.exec(r.name);
    if (!m) { flush(); out.push(r); continue; }
    const pre = m[1], n = Number(m[2]);
    if (run && run.pre === pre && run.desc === r.desc && n === run.last + 1) { run.last = n; continue; }
    flush();
    run = { pre, first: n, last: n, desc: r.desc };
  }
  flush();
  return out;
}

/* The outputs a chain's <out> names, resolved. Plain ports are left out: the
   node already shows them and there is nothing more to say about one. */
export function outDestinations(ports, outputs, t) {
  const by = new Map((outputs ?? []).map((o) => ["O" + o.id, o]));
  return String(ports || "").split(",").map((s) => s.trim()).filter(Boolean)
    .filter((tok) => by.has(tok))
    .map((tok) => {
      const o = by.get(tok);
      return { id: tok, port: o.port || "", name: o.name || o.alt || "", actions: outputActions(o, t) };
    });
}

/* A canvas node is a fixed 150px box -- the layout engine measures everything
   in NODE_W -- and its main line is 14px monospace, about 16 characters. A chain
   taking seven ports wrote "P2,P3,P4,P5,P6,P7,P12" straight through both walls
   of its own node.

   Consecutive ports collapse to a range first, which is how the list would be
   written by hand anyway and is usually all that is needed: "P2-P7,P12" is nine
   characters and loses nothing. A run of two is left alone -- "P10-P11" is
   longer than "P10,P11". */
export function compactPorts(text) {
  const toks = String(text ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const part = /^([A-Za-z]+)(\d+)$/;
  const out = [];
  for (let i = 0; i < toks.length;) {
    const m = part.exec(toks[i]);
    let j = i;
    if (m) {
      let n = Number(m[2]);
      for (; j + 1 < toks.length; j++, n++) {
        const m2 = part.exec(toks[j + 1]);
        if (!m2 || m2[1] !== m[1] || Number(m2[2]) !== n + 1) break;
      }
    }
    out.push(j - i >= 2 ? `${toks[i]}-${toks[j]}` : toks.slice(i, j + 1).join(","));
    i = j + 1;
  }
  return out.join(",");
}

/* What of that actually fits on the node. Whole entries are dropped for a "+N"
   counter rather than cutting mid-name: "P2,P3,P4,P5,P6…" reads as a port list
   that has been truncated, but "P1" cut out of "P12" reads as a different port
   that exists. The full value stays one hover away either way. */
export function fitNodeText(text, maxChars) {
  const s = compactPorts(text);
  if (s.length <= maxChars) return s;
  const toks = s.split(",").filter(Boolean);
  for (let keep = toks.length - 1; keep >= 1; keep--) {
    const cand = `${toks.slice(0, keep).join(",")} +${toks.length - keep}`;
    if (cand.length <= maxChars) return cand;
  }
  return s.slice(0, Math.max(1, maxChars - 1)) + "…";
}

/* How far apart the overview diagram stacks its destination boxes.

   They are spread across the test rows so the edges between the two columns
   stay readable, and rowCount/destCount is what gives that. But it is only a
   wish: a chain with more destinations than rows -- a plain forward fanning out
   to five ports has one row and five of them -- drives the factor below 1 and
   the spacing below the height of a box, and every box is then drawn on top of
   the one before it. So the pitch is floored at a box plus a gap; crowding the
   diagram taller is the lesser evil against a pile nobody can read. */
export function destPitch(rowCount, destCount, boxH, rowH, gap = 12) {
  const rows = Math.max(Number(rowCount) || 0, 1);
  const dests = Math.max(Number(destCount) || 0, 1);
  return Math.max(boxH + gap, (rows / dests) * rowH);
}

/* What a branch node is actually testing, filter by filter, for the hover on
   the chain canvas. The node itself can only show "F1,!F3" -- enough to find
   the filter but not to read the chain -- so this resolves each reference to
   its name and its conditions.

   A reference to a filter that is not defined is reported as such rather than
   skipped: an unresolved id is exactly what someone hovering wants to find. */
/* What a filter's conditions read as. An empty group is the one case where the
   conditions alone do not say what happens: by default it matches everything,
   and blockifempty="yes" turns that around. describeCriterion answers
   "(match any)" either way, which is true of the group and useless about the
   filter -- so anything showing a filter to a reader goes through here. */
export function filterCondText(f, t, hbTargets) {
  const tr = t || ((k) => k);
  if (!f) return "";
  if (!hasAnyFind(f.root)) return tr(f.blockifempty === "yes" ? "ch.tipEmptyBlock" : "ch.tipEmpty");
  return describeCriterion(f.root, t, hbTargets);
}

export function branchConditions(fids, filters, t, hbTargets, deviceFilters) {
  const tr = t || ((k) => k);
  const by = new Map((filters ?? []).map((f) => ["F" + f.id, f]));
  /* Filters the device made for itself -- the live blacklists fed over syslog
     or xmlrpc -- are in no configuration document, so looking one up here finds
     nothing. Calling that "no filter with this id" is wrong twice over: it is
     not missing, and the reader is sent looking for something to fix. When
     get_filter_counter has been read, it says which ones the device really
     holds; without it, the id range is the next best thing. */
  const onDev = new Map((deviceFilters ?? []).map((d) => ["F" + d.id, d]));
  return String(fids || "").split(",").map((s) => s.trim()).filter(Boolean).map((tok) => {
    const neg = tok.startsWith("!");
    const id = tok.replace(/^!/, "");
    const f = by.get(id);
    const dev = !f ? onDev.get(id) : null;
    // a filter of another of the device's files, read beside the document (withFilterHomes): its own name
    // and conditions, and the file it is in
    const df = dev?.f ?? null;
    return {
      id, neg,
      name: f ? (f.name || f.alt || "") : df ? (df.name || df.alt || "") : "",
      cond: f ? filterCondText(f, t, hbTargets) : df ? filterCondText(df, t, hbTargets) : "",
      missing: !f && !dev && !isDeviceFilterId(id),
      device: !!dev || (!f && isDeviceFilterId(id)),
      deviceRefs: dev ? dev.refs : null,
      file: dev?.file ?? "",
      /* An empty <or> matches everything -- legal, and the one case where a
         filter with no conditions is not a mistake but is worth saying. Which
         way round it goes is the filter's own blockifempty: with "yes" the
         same empty group matches nothing instead, and saying "matches
         everything" there is exactly backwards. */
      empty: !!(f || df) && !hasAnyFind((f || df).root),
      blockIfEmpty: !!(f || df) && (f || df).blockifempty === "yes",
    };
  }).map((x) => ({ ...x, cond:
    x.missing ? tr("ch.tipMissing")
    : x.device && x.cond ? tr("ch.tipInFile").replace("{cond}", x.cond).replace("{file}", x.file)
    : x.device ? (x.file ? tr("ch.tipInFileBig").replace("{file}", x.file).replace("{n}", x.deviceRefs === null ? "?" : String(x.deviceRefs))
                  : x.deviceRefs === null ? tr("ch.tipOnDeviceMaybe")
                  : tr("ch.tipOnDevice").replace("{n}", String(x.deviceRefs)))
    : x.cond }));
}

// Flatten a chain's decision tree into readable routing rules, e.g.
// [{ test: "F1", match: "P1", notmatch: "(next)" }, …] plus a terminal.
// Turn a chain's decision tree into a structure the Overview can lay out. Returns
// { root } where each test node is { id, test, op, match, notmatch } and each side
// is one of: { kind:"ports", ports, mode }, { kind:"drop" }, { kind:"default" },
// or { kind:"test", node } (the side continues into another filter test).
export let _cfid = 0;
export function summarizeChain(tree) {
  const build = (node) => {
    if (!node || node.t === "__unset__") return { kind: "default" };
    /* lb rides along: it is the hash a loadBalance out splits on, and the
       overview's hover is the only place in the picture that says so. */
    if (node.t === "out") return node.ports === "0" ? { kind: "drop" } : { kind: "ports", ports: node.ports, mode: node.mode, lb: node.lb };
    if (node.t === "branch") {
      return { kind: "test", node: {
        id: "t" + (++_cfid),
        test: node.fids || "?", op: node.fidOp || "or",
        match: build(node.match), notmatch: build(node.notmatch),
      } };
    }
    return { kind: "default" };
  };
  const top = build(tree);
  // a chain whose root is a plain output (pure forward) → no tests
  if (top.kind !== "test") return { root: null, terminal: top };
  return { root: top.node, terminal: null };
}
// Flat list kept for the text summary / port collection (order of tests).
export function summarizeChainTree(tree) {
  const rules = [];
  (function walk(node) {
    if (!node || node.t === "__unset__") return;
    if (node.t === "out") { rules.push({ terminal: node.ports === "0" ? "drop" : node.ports, terminalMode: node.mode }); return; }
    if (node.t === "branch") {
      const m = node.match, n = node.notmatch;
      const sideText = (s) => !s || s.t === "__unset__" ? "device default" : s.t === "out" ? (s.ports === "0" ? "drop" : s.ports) : "→ next test";
      const sideMode = (s) => s && s.t === "out" ? s.mode : null;
      rules.push({ test: node.fids || "?", op: node.fidOp || "or", match: sideText(m), matchMode: sideMode(m), notmatch: sideText(n), notmatchMode: sideMode(n) });
      if (m && m.t === "branch") walk(m);
      if (n && n.t === "branch") walk(n);
    }
  })(tree);
  return rules;
}
/* A chain sends to "O2", which says nothing about where the traffic ends up --
   the port is on the output. These resolve the reference for anything that
   shows a destination to a reader. */
export function outputIndex(doc) {
  return Object.fromEntries((doc?.outputs ?? []).map((o) =>
    ["O" + o.id, { port: o.port || "", name: o.name || o.alt || "" }]));
}
export function destLabel(tok, index) {
  const i = index?.[String(tok ?? "").trim()];
  return i ? [i.port, i.name].filter(Boolean).join(" · ") : "";
}

// Whole-document overview: counts, per-filter conditions, per-chain routing, ports used.
export function describeDoc(doc, t, hbTargets) {
  const filters = (doc.filters ?? []).map((f) => ({ id: "F" + f.id, name: f.name || f.alt || "", cond: filterCondText(f, t, hbTargets) }));
  const filterNames = Object.fromEntries(filters.map((f) => [f.id, f.name]));
  const outputInfo = outputIndex(doc);
  const chains = (doc.chains ?? []).map((c) => ({ ingress: c.ports || "P0", rules: summarizeChainTree(c.tree), flow: summarizeChain(c.tree) }));
  const portSet = new Set();
  chains.forEach((c) => {
    (c.ingress || "").split(",").map((s) => s.trim()).filter(Boolean).forEach((p) => portSet.add(p));
    c.rules.forEach((r) => { [r.match, r.notmatch, r.terminal].filter(Boolean).forEach((v) => { if (/^[PVLO]?\d/.test(v)) v.split(",").map((s) => s.trim()).forEach((p) => portSet.add(p)); }); });
  });
  const ports = [...portSet].filter((p) => /^[A-Za-z]*\d+$/.test(p)).sort();
  return {
    counts: { filters: filters.length, chains: chains.length, ports: ports.length },
    ports, filters, filterNames, outputInfo, chains,
  };
}
/* ---- the chains as an ordered rules table ----

   The engine walks a chain as a decision tree (fcdata_find_next): at a node
   whose <fid> matches, the node's own <out> fires and the match branch is
   walked; otherwise the notmatch branch is. Listing every root-to-leaf path
   with the match side before the notmatch side gives a table read top to
   bottom, first match wins -- an ACL -- where a row lists only the conditions
   it tested positively and the ones an earlier row failed are implied by the
   order (kept in `implied` for a reader who wants them). A row's actions are
   every <out> on its path; a path that ends with nothing fired is "not
   forwarded", the device's default. Several chains on one ingress all run.

   State filters -- link down, heartbeat miss -- are about the box, not the
   packet, and answer the same for every packet at a moment. The rows a chain
   can never reach whatever those say are marked: a notmatch ladder over the
   same heartbeats usually ends in a leaf that would need every heartbeat
   both missed and not. */
export const STATE_FIELDS = new Set(["grism.port.linkdown", "heartbeat.target.miss.id", "heartbeat.target.miss.nth"]);
export function isStateFilter(f) {
  let any = false, all = true;
  (function w(n) { if (!n) return; if (n.t === "find") { any = true; if (!STATE_FIELDS.has(n.field)) all = false; } (n.children ?? []).forEach(w); })(f?.root);
  return any && all;
}
const RULE_STATE_LIMIT = 10;   // state filters a chain may use before the reachability check is skipped (2^10 passes)
const RULE_NOTE_GENERIC = new Set(["不是的話", "否則", "其他", "else", "otherwise", "not matched", "no match", "default"]);

function fidTokens(fids) {
  return String(fids || "").split(",").map((s) => s.trim()).filter(Boolean).map((tok) => ({ neg: tok.startsWith("!"), id: tok.replace(/^!/, "") }));
}
/* The leaves one assignment of the state filters reaches; null when the chain
   tests no state filter (every leaf is reachable) or too many. */
function reachableLeaves(tree, stateIds) {
  if (!stateIds.length || stateIds.length > RULE_STATE_LIMIT) return null;
  const reached = new Set();
  const verdictOf = (node, assign) => {
    const toks = fidTokens(node.fids);
    const vals = toks.map((k) => (k.id in assign ? (k.neg ? !assign[k.id] : assign[k.id]) : null));
    if (vals.some((v) => v === null)) return null;
    return (node.fidOp || "or") === "and" ? vals.every(Boolean) : vals.some(Boolean);
  };
  const walk = (node, key, assign) => {
    if (!node || node.t !== "branch") { reached.add(key); return; }
    const v = verdictOf(node, assign);
    if (v !== false) walk(node.match, key + "m", assign);
    if (v !== true) walk(node.notmatch, key + "n", assign);
  };
  for (let mask = 0; mask < (1 << stateIds.length); mask++) {
    const assign = {};
    stateIds.forEach((id, i) => { assign[id] = !!(mask & (1 << i)); });
    walk(tree, "", assign);
  }
  return reached;
}
export function chainRules(chain, ctx) {
  const { filters = [], outputs = [], t, hbTargets, deviceFilters } = ctx;
  const byId = new Map(filters.map((f) => ["F" + f.id, f]));
  const outIndex = Object.fromEntries(outputs.map((o) => ["O" + o.id, o]));
  const stateIds = [];
  (function w(n) {
    if (!n || n.t !== "branch") return;
    fidTokens(n.fids).forEach((k) => { const f = byId.get(k.id); if (f && isStateFilter(f) && !stateIds.includes(k.id)) stateIds.push(k.id); });
    w(n.match); w(n.notmatch);
  })(chain.tree);
  const reached = reachableLeaves(chain.tree, stateIds);
  /* A row's note: the alt of the last filter step it passed, else the comment
     beside that step, else what it inherited from the steps above; a bare
     <out>'s own comment on its row. "else" and its kin say nothing. */
  const noteOf = (...cands) => cands.map((c) => String(c || "").trim()).find((c) => c && !RULE_NOTE_GENERIC.has(c.toLowerCase())) || "";
  /* where a step's note came from, for the cell's hover: the fid's alt or the
     comment beside it; a row that inherits one says whose it was */
  const noteSrcOf = (node) => noteOf(node.fidAlt) ? { kind: "alt", fids: node.fids || "" } : noteOf(node.fidNote) ? { kind: "comment", fids: node.fids || "" } : null;
  const step = (node) => ({ fids: node.fids || "", op: node.fidOp || "or", alt: node.fidAlt || "", note: noteOf(node.fidAlt, node.fidNote), noteSrc: noteSrcOf(node),
    toks: branchConditions(node.fids, filters, t, hbTargets, deviceFilters).map((x) => ({ ...x, state: !!byId.get(x.id) && isStateFilter(byId.get(x.id)),
      session: byId.get(x.id)?.sessionBase === "yes" })) });
  const act = (node) => {
    if (node.ports === "0") return { kind: "drop" };
    const ports = node.ports.split(",").map((s) => s.trim()).filter(Boolean);
    if (ports.length === 1 && outIndex[ports[0]]) {
      const o = outIndex[ports[0]];
      return { kind: "out", id: ports[0], port: o.port || "", name: o.name || o.alt || "", mods: outputActions(o, t) };
    }
    return { kind: "ports", ports, mode: ports.length > 1 ? (node.mode === "loadBalance" ? "loadBalance" : "duplicate") : "forward", lb: node.mode === "loadBalance" ? node.lb : "" };
  };
  const rows = [];
  const walk = (node, key, conds, implied, acts, note, noteSrc) => {
    if (!node || node.t === "__unset__") { rows.push({ key, conds, implied, acts, note, noteSrc }); return; }
    if (node.t === "out") {
      const own = noteOf(node.note);
      rows.push({ key, conds, implied, acts: acts.concat([act(node)]), note: own || note, noteSrc: own ? { kind: "out" } : noteSrc });
      return;
    }
    const s = step(node);
    walk(node.match, key + "m", conds.concat([s]), implied, acts, s.note || note, s.note ? s.noteSrc : (noteSrc && { ...noteSrc, inherited: true }));
    walk(node.notmatch, key + "n", conds, implied.concat([s]), acts, note, noteSrc && { ...noteSrc, inherited: true });
  };
  walk(chain.tree, "", [], [], [], "", null);
  rows.forEach((r) => {
    r.unreachable = reached ? !reached.has(r.key) : false;
    const toks = r.conds.flatMap((s) => s.toks);
    r.tags = [];
    if (toks.some((x) => x.state)) r.tags.push("state");
    if (toks.some((x) => x.session)) r.tags.push("session");
    if (toks.some((x) => x.device || (x.empty && x.blockIfEmpty))) r.tags.push("list");
    if (toks.some((x) => x.missing)) r.tags.push("missing");
    if (r.unreachable) r.tags.push("unreachable");
  });
  return rows;
}
/* Every chain of the document as rules, grouped by ingress (chains naming the
   same ports go in one table, each row saying which chain), with the ingress
   actions that run before any chain and the filters no chain names. */
/* ===================== the ACL module's tables =====================
   pywww's AclModule (modules.py) keeps the chains as ordered rule tables:
   tables: [{name, in, in_attrs, attrs, rules: [{conds: [{fids, op, alt}],
   out, attrs, note}]}], every table ending in a row with no conditions -- its
   default, what no row matched. The editor (AclModule.jsx) works on that
   shape; these keep it in order. A row's note, as the Overview reads it, is
   the alt of its last step, or the row's own note when it has no step. */
export const aclDefaultRow = () => ({ conds: [], out: "", attrs: {}, note: "" });
export const aclEmptyRow = () => ({ conds: [{ fids: "", op: "or", alt: "" }], out: "", attrs: {}, note: "" });
export const aclEmptyTable = (ingress = "") => ({ name: "", in: ingress, in_attrs: {}, attrs: {}, rules: [aclDefaultRow()] });
const aclStr = (v) => String(v ?? "").trim();
export function aclFormFromParams(params) {
  const tables = Array.isArray(params?.tables) ? params.tables : [];
  return {
    name: aclStr(params?.name),
    tables: tables.map((t) => {
      const rules = (Array.isArray(t?.rules) ? t.rules : []).map((r) => ({
        conds: (Array.isArray(r?.conds) ? r.conds : []).map((s) => ({ fids: aclStr(s?.fids), op: aclStr(s?.op).toLowerCase() === "and" ? "and" : "or", alt: aclStr(s?.alt) })),
        out: aclStr(r?.out), attrs: { ...(r?.attrs && typeof r.attrs === "object" ? r.attrs : {}) }, note: aclStr(r?.note) }));
      // the default row closes every table
      if (!rules.length || rules[rules.length - 1].conds.length) rules.push(aclDefaultRow());
      return { name: aclStr(t?.name), in: aclStr(t?.in), in_attrs: { ...(t?.in_attrs || {}) }, attrs: { ...(t?.attrs || {}) }, rules };
    }),
  };
}
export const aclRowNote = (r) => (r.conds.length ? r.conds[r.conds.length - 1].alt : r.note) || "";
export const aclSetRowNote = (r, text) => (r.conds.length
  ? { ...r, note: "", conds: r.conds.map((s, i) => (i === r.conds.length - 1 ? { ...s, alt: text } : s)) }
  : { ...r, note: text });
/* the tokens of a group: [{tok: "F7", neg: true}] */
export const aclTokens = (fids) => aclStr(fids).split(",").map((s) => s.trim()).filter(Boolean).map((s) => ({ tok: s.replace(/^!/, "").toUpperCase(), neg: s.startsWith("!") }));
export const aclJoin = (toks) => toks.map((x) => (x.neg ? "!" : "") + x.tok).join(",");
/* The form as the device takes it: a group that names no filter is no condition
   (2.370.0; the user: 有條件沒有篩選器 是可以的), so it is left out, and a row whose
   groups are all empty matches every packet. The row's note is its last group's
   alt: an empty last group's moves to the last group that remains, or becomes the
   row's own note. pywww (1.50.42 / 1.48.47) does the same with what an older
   page sends. */
export function aclParams(form) {
  return {
    ...form,
    tables: (form?.tables || []).map((t) => ({
      ...t,
      rules: t.rules.map((r) => {
        if (!r.conds.some((g) => !aclTokens(g.fids).length)) return r;
        const last = r.conds[r.conds.length - 1];
        const carried = !aclTokens(last.fids).length ? aclStr(last.alt) : "";
        const nr = { ...r, conds: r.conds.filter((g) => aclTokens(g.fids).length) };
        return carried ? aclSetRowNote(nr, carried) : nr;
      }),
    })),
  };
}
/* what still has to be filled in before the device can take the tables: [string] */
export function aclMissing(form, tr = (k) => k) {
  const out = [];
  let noIn = 0;   // the tables with no ingress yet, said once with their count
  (form?.tables || []).forEach((t) => {
    // a table goes by its ingress, not a number (2.363.0; the user: 表1 好像沒必要寫出來 有入口就可以)
    const tn = aclStr(t.in) ? tr("acl.tableIn").replace("{p}", aclStr(t.in)) : tr("acl.tableNoIn");
    if (!aclStr(t.in)) noIn++;
    // one line per table and kind, the rows as ranges: fourteen new rows read
    // "table 1 rows 1–14: ...", not fourteen times the same sentence (2.362.0).
    // A group with no filter is not missing anything: it is no condition (2.370.0,
    // the user: 有條件沒有篩選器 是可以的), left out by aclParams().
    const bad = [];
    t.rules.forEach((r, ri) => {
      if (r.conds.some((s) => aclTokens(s.fids).some((x) => !/^F\d+$/.test(x.tok)))) bad.push(ri + 1);
    });
    const rows = (ns) => tr(ns.length > 1 ? "acl.rowsN" : "acl.rowN").replace("{n}", aclRanges(ns, tr("acl.txSep")));
    if (bad.length) out.push(tn + " " + rows(bad) + ": " + tr("acl.badFilter"));
  });
  if (noIn) out.unshift(noIn > 1 ? tr("acl.missingInN").replace("{n}", String(noIn)) : tr("acl.missingIn"));
  return out;
}

/* The device names an ACL table by its number ("table 2 row 3", "table 2 (V9): row 4 is
   never reached"); the page shows no numbers since 2.363.0, so a message shown beside the
   tables names the table by its ingress instead. Runs on the text deviceMsg() gave: the
   Chinese "表 N" or the English "table N". */
export function aclNameTables(text, tables, lang) {
  const zh = lang === "zh-TW";
  const lab = (n, given) => { const p = given || aclStr(tables?.[n - 1]?.in); return p ? (zh ? "入口 " : "ingress ") + p : (zh ? "未設定入口的表格" : "the table with no ingress"); };
  const s = String(text ?? "");
  return zh
    ? s.replace(/表 ?(\d+)\((.+?)\)/g, (_, n, p) => lab(+n, p)).replace(/表 (\d+) 入口/g, (_, n) => lab(+n)).replace(/表 ?(\d+)/g, (_, n) => lab(+n))
    : s.replace(/\btable (\d+) \((.+?)\)/g, (_, n, p) => lab(+n, p)).replace(/\btable (\d+) ingress\b/g, (_, n) => lab(+n)).replace(/\btable (\d+)\b/g, (_, n) => lab(+n));
}

/* ===================== a chain as a rule table (2.375.0) =====================
   The ACL module is no more a module: the chains tab shows every chain of the
   open file either as its picture or as its rules table (the user, 2026-12-07:
   ACL模組 這樣切換設計在這個環境下會有點怪; 在切換run.xml <-> run1.xml 會出現ACL不見的狀況;
   會建議在鏈結裡面切換ACL嗎? -> 好). One table per chain, in the document's
   order; an edit compiles the table back into that chain's tree, in the
   document, undoable and submitted from Export like any other edit.

   aclRowsOfTree() lists a tree's rows (match side first, as docRules reads
   it) and aclCompile() builds a tree from rows -- pywww's _acl_rows() and
   _acl_compile() (modules.py), ported: the first row's first step is the
   node, under its match side every row goes on with that step satisfied, under
   its notmatch side every row that needs it is out, a row with no step left is
   the leaf and the rows after it on that path are not reached. The two are
   inverses on the trees the Studio holds, but rows of several condition groups
   come back expanded (a row per path), a dead row does not come back at all,
   and a note on a row that forwards nothing has no element to sit on -- so a
   table edited here that the tree alone would not give back is kept as typed,
   in a comment above its chain: <!-- grism-acl {"rules": [...], "sig": "..."} -->,
   written only when it differs from what the tree gives, and set aside as
   soon as the chain's tree no longer has the signature it was written with
   (edited in the picture, or by hand): the chains are the truth. */
export const ACL_MAX_NODES = 4000;
const ACL_MARK_RE = /^\s*grism-acl\s+(\{[\s\S]*\})\s*$/;
const ACL_OLD_MARK_RE = /^\s*grism-module\s+acl#\d+\b/;
const aclNote = (v) => { const t = String(v ?? "").replace(/\s+/g, " ").trim(); return RULE_NOTE_GENERIC.has(t.toLowerCase()) ? "" : t; };
// what may stand inside an XML comment or attribute here
const aclSafe = (v) => String(v ?? "").replace(/--+/g, "—").replace(/\s+/g, " ").trim();
const aclStep = (g) => ({ fids: aclJoin(aclTokens(g.fids)), op: aclStr(g.op).toLowerCase() === "and" ? "and" : "or", alt: aclStr(g.alt) });
const outMulti = (ports) => String(ports ?? "").split(",").filter((p) => p.trim()).length > 1;
function aclOutAttrs(n) {
  const a = {};
  if (n.mode === "loadBalance" && outMulti(n.ports)) { a.type = "loadBalance"; a.lbtype = n.lb || "5thash"; }
  if (n.vlantype) { a.vlantype = String(n.vlantype); if (n.vlanid != null && n.vlanid !== "") a.vlanid = String(n.vlanid); }
  return a;
}

/* a tree's rows: [{conds: [{fids, op, alt}], out, attrs, note}], the last the default */
export function aclRowsOfTree(tree) {
  const rows = [];
  const walk = (n, steps) => {
    if (!n || (n.t !== "out" && n.t !== "branch")) { rows.push({ conds: steps, out: "", attrs: {}, note: "" }); return; }
    if (n.t === "out") { rows.push({ conds: steps, out: aclStr(n.ports), attrs: aclOutAttrs(n), note: steps.length ? "" : aclNote(n.note) }); return; }
    const step = { fids: aclJoin(aclTokens(n.fids)), op: n.fidOp === "and" ? "and" : "or", alt: aclNote(n.fidAlt) || aclNote(n.fidNote) };
    walk(n.match, [...steps, step]);
    walk(n.notmatch, steps);
  };
  walk(tree, []);
  return rows;
}

/* rows -> {tree, unreachable: [row index], steps}; a group naming no filter is
   no condition (aclParams). Throws "acl.tooBig" past ACL_MAX_NODES steps. */
export function aclCompile(rules) {
  const emitted = new Set();
  let count = 0;
  const same = (a, b) => a.fids === b.fids && a.op === b.op;
  const build = (rows, bare) => {
    if (!rows.length) return mkUnset();
    const [i, steps, r] = rows[0];
    if (!steps.length) {
      emitted.add(i);
      if (!aclStr(r.out)) return mkUnset();
      const n = { id: nid(), t: "out", ports: aclStr(r.out), mode: r.attrs?.type === "loadBalance" ? "loadBalance" : "duplicate", lb: r.attrs?.lbtype || "5thash" };
      if (r.attrs?.vlantype) { n.vlantype = r.attrs.vlantype; if (r.attrs.vlanid != null && r.attrs.vlanid !== "") n.vlanid = r.attrs.vlanid; }
      // a note is written before a bare <out> only: beside a <fid> it would read back as the step's
      const note = bare && !r.conds.length ? aclSafe(r.note) : "";
      if (note) { n.note = note; n._cBefore = [` ${note} `]; }
      return n;
    }
    const st = steps[0];
    if (++count > ACL_MAX_NODES) throw new Error("acl.tooBig");
    const matchRows = rows.map(([j, ss, rr]) => [j, ss.filter((x) => !same(x, st)), rr]);
    const notRows = rows.slice(1).filter(([, ss]) => !ss.some((x) => same(x, st)));
    const alt = rows.flatMap(([, ss]) => ss).find((x) => same(x, st) && x.alt)?.alt || "";
    const match = build(matchRows, false), notmatch = build(notRows, true);
    // a step that sends nothing either way does nothing: no step (the chain check would refuse it)
    if (isUnset(match) && isUnset(notmatch)) return mkUnset();
    return { id: nid(), t: "branch", fids: st.fids, fidOp: st.op, fidAlt: aclSafe(alt), match, notmatch };
  };
  const norm = (aclParams({ tables: [{ rules }] }).tables[0].rules || []).map((r) => ({ ...r, conds: r.conds.map(aclStep) }));
  const tree = build(norm.map((r, i) => [i, r.conds, r]), true);
  return { tree, unreachable: norm.map((_, i) => i).filter((i) => !emitted.has(i)), steps: count };
}

/* ---- rows of a table no packet reaches (2.454.0) ----
   The user's P7 table read like the P1 one beside it but for one small word: row 7 was "not F10 OR F7" where P1 had
   "not F10 AND F7", which sent every packet left over to O15 and made row 8 a row nothing reaches (2026-12-23). The
   "or" has its colour and no warning of its own (the user: 或應該不用加警告); the row behind it has one:
     dead    a row the rows above it leave nothing for. aclCompile only sees the steps rows share; this asks whether any
             outcome of the filters reaches the row. By one row above it where one is enough, else by the fewest found.
     never   a row whose own conditions contradict one another.
   A row that forwards nothing (the default row, or the end of a branch every case of which is taken: F1 & F2, F1 & !F2,
   F1) loses nothing by not being reached: it is said only where a single row above it does something else with the
   packets. Filters count as independent, so what is said here is true whatever they test, and what two filters imply
   between them (the same address twice) is not seen. */
function aclSat(cons, budget) {
  // cons: each a list of terms, one of which must hold; a term: [filter, matches] pairs that must all hold
  const val = new Map();
  const go = () => {
    if (--budget.n < 0) return true;              // too much to decide: nothing is claimed
    let best = null;
    for (const terms of cons) {
      const open = [];
      let held = false;
      for (const term of terms) {
        let can = true, all = true;
        for (const [f, v] of term) { const a = val.get(f); if (a === undefined) all = false; else if (a !== v) { can = false; break; } }
        if (can && all) { held = true; break; }
        if (can) open.push(term);
      }
      if (held) continue;
      if (!open.length) return false;
      if (!best || open.length < best.length) best = open;
    }
    if (!best) return true;
    for (const term of best) {
      const set = term.filter(([f]) => !val.has(f));
      set.forEach(([f, v]) => val.set(f, v));
      if (go()) return true;
      set.forEach(([f]) => val.delete(f));
    }
    return false;
  };
  return go();
}
export function aclRowWarnings(rules, limit = 60000) {
  const rows = aclParams({ tables: [{ rules: rules || [] }] }).tables[0].rules.map((r) => ({
    out: aclStr(r.out) + JSON.stringify(aclStr(r.out) ? r.attrs || {} : {}), acts: !!aclStr(r.out),
    groups: r.conds.map((g) => ({ op: g.op === "and" ? "and" : "or", toks: aclTokens(g.fids) })) }));
  const budget = { n: limit };
  const lit = (x, v = true) => [x.tok, x.neg ? !v : v];
  const holds = (r) => r.groups.flatMap((g) => (g.op === "and" ? g.toks.map((x) => [[lit(x)]]) : [g.toks.map((x) => [lit(x)])]));
  const fails = (r) => r.groups.flatMap((g) => (g.op === "and" ? g.toks.map((x) => [lit(x, false)]) : [g.toks.map((x) => lit(x, false))]));
  const fail = rows.map(fails);
  const last = rows.length - 1, found = [];
  rows.forEach((r, i) => {
    if (budget.n < 0 || (i === last && !r.acts)) return;
    const own = holds(r);
    if (r.groups.length && !aclSat(own, budget)) { found.push({ kind: "never", row: i, key: "" }); return; }
    const taken = (js) => !aclSat([...own, ...js.map((j) => fail[j])], budget);
    const above = rows.slice(0, i).map((_, j) => j);
    if (!above.length || !taken(above)) return;
    let by = above.filter((j) => taken([j])).slice(0, 1);
    if (!r.acts && (!by.length || rows[by[0]].out === r.out)) return;
    if (!by.length) { by = above; for (const j of above) { const less = by.filter((x) => x !== j); if (taken(less)) by = less; } }
    if (budget.n >= 0) found.push({ kind: "dead", row: i, by, key: by.join() });
  });
  // the same thing said of several rows is one line
  const list = [];
  found.forEach((w) => {
    const same = list.find((x) => x.kind === w.kind && x.key === w.key);
    if (!same) list.push({ ...w, rows: [w.row] }); else same.rows.push(w.row);
  });
  return { list, rows: rows.length, dead: found.map((w) => w.row) };
}
export function aclWarningText(w, n, tr = (k) => k) {
  const ns = w.rows.filter((i) => i < n - 1), names = [];
  const say = (x) => tr(x.length > 1 ? "acl.rowsN" : "acl.rowN").replace("{n}", aclRanges(x.map((i) => i + 1), tr("acl.txSep")));
  if (ns.length) names.push(say(ns));
  if (ns.length < w.rows.length) names.push(tr("acl.restShort"));
  return tr(w.kind === "never" ? "acl.wNever" : w.by.length > 1 ? "acl.wDeadBy" : "acl.wDead")
    .replace("{rows}", names.join(tr("acl.txSep"))).replace("{by}", w.by ? say(w.by) : "");
}
/* the same for the open file's chains, beside its other warnings: the health pill and the Export page, before a submit */
const aclDocCache = new WeakMap();
export function aclDocWarnings(doc, tr = (k) => k) {
  return (doc?.chains ?? []).flatMap((c) => {
    if (!aclDocCache.has(c)) aclDocCache.set(c, aclRowWarnings(aclTableOfChain(c).rules));
    const { list, rows } = aclDocCache.get(c);
    return list.map((w, i) => ({ id: `rule-${c.cid}-${i}`, scope: `chain:${c.cid}`, label: aclStr(c.ports), msg: aclWarningText(w, rows, tr) }));
  });
}

/* what matters of a tree, hashed: a kept table belongs to the tree it was written with */
export function aclTreeSig(tree) {
  const s = (n) => !n || (n.t !== "out" && n.t !== "branch") ? "-"
    : n.t === "out" ? `o(${aclStr(n.ports)}|${JSON.stringify(aclOutAttrs(n))})`
    : `b(${aclJoin(aclTokens(n.fids))}|${n.fidOp === "and" ? "and" : "or"}|${aclNote(n.fidAlt) || aclNote(n.fidNote)}|${s(n.match)}|${s(n.notmatch)})`;
  const text = s(tree);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0") + text.length.toString(36);
}
// rows as they compare: empty groups out (their note carried), attributes in order, a note only where it shows
const aclCanon = (rules) => JSON.stringify((aclParams({ tables: [{ rules: rules || [] }] }).tables[0].rules || []).map((r) => ({
  c: r.conds.map(aclStep).map((g) => [g.fids, g.op, aclNote(g.alt)]), o: aclStr(r.out),
  a: Object.keys(r.attrs || {}).sort().map((k) => [k, String(r.attrs[k])]).filter(([k]) => (k !== "type" && k !== "lbtype") || outMulti(r.out)),
  n: r.conds.length ? "" : aclNote(r.note) })));

/* a chain's table: its kept rules while they still belong to its tree, else the tree's rows */
const aclName = (c) => aclStr(c?._comment);
export function aclTableOfChain(c) {
  const sig = aclTreeSig(c.tree);
  const kept = c.acl && c.acl.sig === sig && Array.isArray(c.acl.rules) && c.acl.rules.length ? c.acl.rules : null;
  const rules = kept ? c.acl.rules : aclRowsOfTree(c.tree);
  if (!rules.length || rules[rules.length - 1].conds.length) rules.push(aclDefaultRow());
  const in_attrs = c.inVlan?.vlantype ? { vlantype: c.inVlan.vlantype, ...(c.inVlan.vlanid != null && c.inVlan.vlanid !== "" ? { vlanid: String(c.inVlan.vlanid) } : {}) } : {};
  return { name: aclName(c), in: aclStr(c.ports), in_attrs, attrs: {}, rules, _cid: c.cid, _derived: !!c.acl && !kept };
}

/* a table into its chain: the tree compiled from the rows, the ingress, the
   name as the comment above it; what the table does not speak of -- the
   chain's other comments -- kept from the chain it was. */
export function aclChainOfTable(t, prev = null) {
  const { tree, unreachable, steps } = aclCompile(t.rules);
  const c = { ...(prev ?? {}), cid: prev?.cid ?? nid(), ports: aclStr(t.in), tree };
  delete c.inVlan;
  if (t.in_attrs?.vlantype) c.inVlan = { vlantype: t.in_attrs.vlantype, ...(t.in_attrs.vlanid != null && t.in_attrs.vlanid !== "" ? { vlanid: t.in_attrs.vlanid } : {}) };
  const name = aclSafe(t.name);
  if (aclName(prev) !== name) { if (name) c._comment = ` ${name} `; else delete c._comment; }
  if (!isUnset(tree)) delete c._cTail;
  c.acl = { rules: t.rules, sig: aclTreeSig(tree) };
  return { chain: c, unreachable, steps };
}

/* the comment that keeps a chain's table as typed, or null when the tree gives it back by itself */
export function aclMarkOf(c) {
  if (!c?.acl || !Array.isArray(c.acl.rules) || c.acl.sig !== aclTreeSig(c.tree)) return null;
  const typed = aclParams({ tables: [{ rules: c.acl.rules }] }).tables[0].rules;
  if (aclCanon(typed) === aclCanon(aclRowsOfTree(c.tree))) return null;
  const rules = typed.map((r) => ({ conds: r.conds.map((g) => ({ fids: aclJoin(aclTokens(g.fids)), op: g.op === "and" ? "and" : "or", alt: aclSafe(g.alt) })),
    out: aclStr(r.out), attrs: r.attrs || {}, note: aclSafe(r.note) }));
  // "--" cannot stand in a comment: the JSON escapes it
  return ` grism-acl ${JSON.stringify({ rules, sig: c.acl.sig }).replace(/--/g, "-\\u002d")} `;
}

/* After a parse: a chain's kept table out of its comments into `acl`, and the
   ACL module's markers (<!-- grism-module acl#N ... -->, pywww 1.50.36-1.50.43)
   gone -- the head one's tables kept as the chains' typed tables where they
   still compile to the chains' trees, their names as the chains' names. The
   next submit of the file takes the markers out on the device too. */
export function liftAclMarks(doc) {
  const oldTables = [];
  const isOld = (c) => ACL_OLD_MARK_RE.test(String(c ?? ""));
  const takeOld = (c) => {
    const m = /^\s*grism-module\s+acl#\d+\s+(\{[\s\S]*\})\s*$/.exec(String(c ?? ""));
    if (m) { try { (JSON.parse(m[1])?.params?.tables || []).forEach((t) => oldTables.push(t)); } catch { /* a marker that will not read */ } }
  };
  const strip = (item) => {
    if (!item) return false;
    let had = false;
    if (Array.isArray(item._comments)) {
      const keep = item._comments.filter((c) => { if (isOld(c)) { takeOld(c); had = true; return false; } return true; });
      if (keep.length) item._comments = keep; else delete item._comments;
    }
    if (item._comment != null && isOld(item._comment)) {
      takeOld(item._comment); had = true;
      if (item._comments?.length) item._comment = item._comments.pop(); else delete item._comment;
      if (item._comments && !item._comments.length) delete item._comments;
    }
    return had;
  };
  ["filters", "inputs", "outputs", "actions"].forEach((k) => (doc[k] || []).forEach(strip));
  if (Array.isArray(doc._trailing)) {
    doc._trailing = doc._trailing.filter((c) => { if (isOld(c)) { takeOld(c); return false; } return true; });
    if (!doc._trailing.length) delete doc._trailing;
  }
  const fromOld = [];
  (doc.chains || []).forEach((c) => {
    if (strip(c)) fromOld.push(c);
    // the new kept table: the comment line that reads grism-acl {...}
    const lines = [...(c._comments || []), ...(c._comment != null ? [c._comment] : [])];
    const at = lines.findIndex((l) => ACL_MARK_RE.test(String(l)));
    if (at < 0) return;
    try {
      const j = JSON.parse(ACL_MARK_RE.exec(String(lines[at]))[1]);
      if (Array.isArray(j?.rules) && j.sig) c.acl = { rules: aclFormFromParams({ tables: [{ rules: j.rules }] }).tables[0].rules, sig: String(j.sig) };
    } catch { /* not ours to read: dropped all the same */ }
    lines.splice(at, 1);
    delete c._comments; delete c._comment;
    if (lines.length) { c._comment = lines.pop(); if (lines.length) c._comments = lines; }
  });
  // the module's tables onto its chains, by what they compile to
  if (fromOld.length && oldTables.length) {
    const typed = aclFormFromParams({ tables: oldTables }).tables;
    const bySig = new Map();
    typed.forEach((t) => { try { const sg = aclTreeSig(aclCompile(t.rules).tree); if (!bySig.has(sg)) bySig.set(sg, t); } catch { /* too big: left to the tree */ } });
    fromOld.forEach((c) => {
      const t = bySig.get(aclTreeSig(c.tree));
      if (!t) return;
      if (!c.acl) c.acl = { rules: t.rules, sig: aclTreeSig(c.tree) };
      if (t.name && c._comment == null) c._comment = ` ${aclSafe(t.name)} `;
    });
  }
  return doc;
}

// 1,2,3,5,7,8 -> "1–3, 5, 7, 8": a run of three or more as a range
export function aclRanges(ns, sep = ", ") {
  const out = [];
  for (let i = 0; i < ns.length; i++) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    if (j >= i + 2) out.push(`${ns[i]}–${ns[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(ns[k]));
    i = j;
  }
  return out.join(sep);
}

/* ===================== the device's own words, in Chinese =====================
   pywww answers its refusals (ModuleError), validation problems and warnings
   in English, one fixed template each (agent.py validate(), modules.py). The
   Chinese page translates them here (the user, 2026-12-03: 拒絕跟提醒理由要翻譯成
   中文): a `where: message` pair is translated in its two halves, a text made
   of several messages joined by "; " piece by piece, and anything not in the
   table is shown as it came. The English stays for the API. */
const DEV_WHERE_ZH = [
  [/^chain (\d+)/, "鏈結 $1"], [/^filter (\d+)/, "篩選器 $1"], [/^output (\d+)/, "輸出 $1"], [/^input (\d+)/, "輸入 $1"],
  [/^table (\d+) row (\d+) action$/, "表 $1 第 $2 列 動作"], [/^table (\d+) row (\d+)$/, "表 $1 第 $2 列"], [/^table (\d+) ingress$/, "表 $1 入口"],
  [/^table (\d+)$/, "表 $1"], [/^rule (\d+)$/, "規則 $1"], [/^fields$/, "欄位"], [/^base$/, "base"],
];
const DEV_MSG_ZH = [
  // the switch with a GRISM-A (switchgrisma.py, pywww 1.48.80)
  [/^this mode is for a Q16$/, "這個設定方式只有 Q16 能用"],
  [/^(?:one or two links to a GRISM-A|no links)$/, "至少一條、最多兩條接 GRISM-A 的線路"],
  [/^the link goes in one of (.+)$/, "線路只能用這些介面:$1"], [/^(0\/\d+) is named twice$/, "$1 用了兩次"], [/^(0\/\d+): 40G or 100G$/, "$1:只能是 40G 或 100G"],
  [/^(0\/\d+): 1 to (\d+) ports of the GRISM-A$/, "$1:GRISM-A 的介面要有 1 到 $2 個"], [/^(0\/\d+): at least one port of the GRISM-A$/, "$1:至少要選一個 GRISM-A 的介面"],
  [/^(0\/\d+): the first VLAN is a number$/, "$1:起始 VLAN 要填數字"], [/^(0\/\d+): VLAN (\S+) is out of range$/, "$1:VLAN $2 超出範圍"],
  [/^(0\/\d+): (.+) is not among the ports of the GRISM-A named here$/, "$1:$2 不在這裡填的 GRISM-A 介面裡"],
  [/^not a port or a range of ports: (.+)$/, "不是介面或介面範圍:$1"],
  [/^VLAN (\d+) is on both links \((\S+) and (\S+)\): each GRISM-A needs a range of its own$/, "VLAN $1 在 $2 和 $3 兩條線路上都有:每台 GRISM-A 要用不同的一段"],
  [/^VLAN (\S+) are this box's own$/, "VLAN $1 是這台設備自己的介面在用"],
  [/^V ports of this box use the same VLANs: (.+)$/, "這台設備已經有 Vport 用了相同的 VLAN:$1"],
  [/^(0\/\d+): the password of the GRISM-A's account is needed$/, "$1:請填 GRISM-A 帳號的密碼"],
  [/^(0\/\d+): the GRISM-A's address is not a host name or an IPv4 address$/, "$1:GRISM-A 的位址要是主機名稱或 IPv4 位址"],
  [/^(0\/\d+): an account name has no spaces and none of < > &$/, "$1:帳號不能有空白或 < > &"],
  [/^(0\/\d+): the GRISM-A is asked every 1 to 3600 seconds$/, "$1:查詢間隔要在 1 到 3600 秒"],
  [/^the settings were not taken over within 20 s: see the log, then apply again$/, "設定 20 秒內沒有寫入:請看系統紀錄,再套用一次"],
  [/^(run\d*\.xml(?:\.instant)?) uses ([^:]+): these V ports go away with this change, and .*$/, "$1 用到 $2。這次變更會拿掉這些 Vport,而設定裡只要有一個不存在的埠,封包引擎就會整份不載入。請先從設定裡拿掉再套用"],
  [/^(run\d*\.xml(?:\.instant)?) uses ([^:]+)$/, "$1 用到 $2"],
  [/^the switch has its new file, but the settings were not taken over within 20 s: see the log, then apply again$/, "交換器已經換上新的設定檔,但其他設定 20 秒內沒有寫入:請看系統紀錄,再套用一次"],
  [/^the packet engine came up without (.+): restart it once the switch is back$/, "封包引擎啟動時少了 $1:等交換器恢復後,請再重新啟動引擎一次"],
  [/^a change of the switch is still under way$/, "上一次的交換器變更還在進行中"],
  // validate (agent.py)
  // alert e-mail (alertmail.py, pywww 1.50.49 / 1.48.56)
  [/^server: a host name or address$/, "SMTP 伺服器:請填主機名稱或位址"],
  [/^server: needed to send$/, "要寄信需要 SMTP 伺服器"],
  [/^from: an e-mail address$/, "寄件人:請填 e-mail 位址"],
  [/^from: needed to send$/, "要寄信需要寄件人"],
  [/^to: at least one address$/, "至少需要一位收件人"],
  [/^to: at most (\d+) addresses$/, "收件人最多 $1 位"],
  [/^to: (.+) is not an e-mail address$/, "收件人 $1 不是 e-mail 位址"],
  [/^port: 1 to 65535$/, "埠號:1 到 65535"],
  [/^username: up to 128 characters on one line$/, "帳號:一行,最多 128 字元"],
  [/^password: up to 128 characters on one line$/, "密碼:一行,最多 128 字元"],
  [/^the server refused the user name or password \((.+)\)$/, "伺服器拒絕了帳號或密碼($1)"],
  [/^the server does not offer STARTTLS: choose SSL\/TLS or no encryption$/, "伺服器不支援 STARTTLS:請改選 SSL/TLS 或不加密"],
  [/^every recipient was refused: (.+)$/, "所有收件人都被拒收:$1"],
  [/^the sender (\S+) was refused \((.+)\)$/, "寄件人 $1 被拒絕($2)"],
  [/^the server's certificate is not trusted \((.+)\): switch certificate checking off for a server with a CA of its own$/, "伺服器憑證不受信任($1):伺服器若使用自己的 CA,請關閉憑證檢查"],
  [/^TLS failed \((.+)\): check the port and the encryption setting$/, "TLS 失敗($1):請檢查埠號與加密方式"],
  [/^the name (\S+) does not resolve$/, "無法解析主機名稱 $1"],
  [/^(\S+) did not answer within (\d+) s$/, "$1 在 $2 秒內沒有回應"],
  [/^(\S+) refused the connection$/, "$1 拒絕連線"],
  [/^(\S+) closed the connection \((.*)\): check the port and the encryption setting$/, "$1 中斷了連線($2):請檢查埠號與加密方式"],
  [/^the server answered (.+)$/, "伺服器回應 $1"],
  [/^refers to a filter that is not defined: (.+)$/, "引用了不存在的篩選器:$1"],
  // the engine's load order (runrefs.py, pywww 1.50.63 / 1.48.71): a submit naming a filter the engine would not
  // find is refused, since the engine would stop reading the configuration at that chain
  [/^names (F\d+), which this file defines further down: the engine reads a file top down, so the filter has to come before the chain$/,
    "引用的 $1 定義在這個檔案的下方:引擎由上往下讀,篩選器必須寫在鏈結之前"],
  [/^names (F\d+) of run\.xml, which the engine reads after (run\d*\.xml)$/, "引用了 run.xml 的 $1,但引擎在 $2 之後才讀 run.xml"],
  [/^names (F\d+) of (run\d+\.xml), which the engine reads after (run\d*\.xml|instant) and parses whole \((.+)\)$/,
    "引用了 $2 的 $1,但引擎在 $3 之後才讀 $2,而且它不是以 GDP 清單載入($4)"],
  [/^names (F\d+) of (run\d+\.xml), which the engine reads after (run\d*\.xml|instant): it finds the filter if (run\d+\.xml) goes in as a GDP list, which was not checked \((\d+) MB\)$/,
    "引用了 $2 的 $1,引擎在 $3 之後才讀 $2:$2 以 GDP 清單載入時才找得到,檔案太大($5 MB)沒有檢查"],
  [/^(\d+) more$/, "另有 $1 項"],
  [/^the filters the chains name were not checked: (.+)$/, "沒有檢查鏈結引用的篩選器:$1"],
  // a module in one of the configuration files (2.368.0 / pywww 1.50.41, 1.48.46)
  [/^filter (\d+) is also defined in (run\d*\.xml)$/, "篩選器 $1 也定義在 $2"],
  [/^output (\d+) is also defined in (run\d*\.xml)$/, "輸出 $1 也定義在 $2"],
  [/^(run\d*\.xml) is (\d+) bytes, over the (\d+) a module works on$/, "$1 有 $2 位元組,超過模組可處理的 $3"],
  [/^filename: run\.xml or run1\.xml \.\. run15\.xml$/, "檔名只能是 run.xml 或 run1.xml .. run15.xml"],
  [/^refers to an output that is not defined: (.+)$/, "引用了不存在的輸出:$1"],
  [/^no such port on this device: (.+)$/, "裝置上沒有這個埠:$1"],
  [/^no such port or output on this device: (.+)$/, "裝置上沒有這個埠或輸出:$1"],
  [/^not a filter reference: (.+)$/, "不是篩選器編號:$1"],
  [/^not a port or output: (.+)$/, "不是埠或輸出:$1"],
  [/^an empty <fid>$/, "<fid> 是空的"],
  [/^fid type must be and or or$/, "fid 的 type 只能是 and 或 or"],
  [/^a filter with no destination on either side$/, "這個篩選步驟兩側都沒有去處"],
  [/^neither a destination nor a filter$/, "既沒有去處也沒有篩選器"],
  [/^a notmatch branch under a node with no filter$/, "沒有篩選器的節點下有 notmatch 分支"],
  [/^nested deeper than 64$/, "巢狀超過 64 層"],
  [/^duplicate filter id$/, "篩選器編號重複"], [/^duplicate output id$/, "輸出編號重複"],
  [/^a filter needs a numeric id$/, "篩選器需要數字編號"], [/^an output needs a numeric id$/, "輸出需要數字編號"],
  [/^a <find> without a name$/, "<find> 沒有 name"], [/^no <in> port$/, "沒有 <in> 入口埠"],
  [/^port (\S+) is also the ingress of chain (\d+) outside this module$/, "埠 $1 也是模組外鏈結 $2 的入口"],
  [/^port (\S+) is also the ingress of chain (\d+)$/, "埠 $1 也是鏈結 $2 的入口"],
  [/^no condition: this filter matches every packet/, "沒有任何條件:這個篩選器會命中所有封包(blockifempty=\"yes\" 則一個都不命中)"],
  [/^field not in this firmware's catalogue, the engine would drop it: (.+)$/, "這版韌體沒有這個欄位,引擎會略過它:$1"],
  [/^relation (.+) is not one of (.+)$/, "關係 $1 不在 $2 之內"],
  [/^regex does not compile as Python re \((.+)\); the engine's own compiler decides$/, "正規式在 Python re 無法編譯($1);以引擎自己的編譯器為準"],
  [/^not well-formed XML: (.+)$/, "XML 格式不正確:$1"],
  [/^this firmware carries no field catalogue/, "這版韌體沒有欄位目錄(etc/fields.json):<find> 名稱未檢查"],
  [/^replayPcap transmits out of (\S+), which is not a LOOP port/, "replayPcap 會從 $1 送出,它不是 LOOP 埠:封包離開裝置、不會進入任何鏈結"],
  [/^(\d+) find\(s\) hold a line break in their content \(find id ([^)]*)\)/, "$1 個 find 的內容含換行(find id $2):引擎的 fcdata 一個 find 一行,整份設定會載入失敗"],
  [/^(\d+) find\(s\) hold a control character[^(]*\(find id ([^)]*)\)/, "$1 個 find 的內容含控制字元(如 tab;find id $2):這類項目不會命中任何東西"],
  [/^(\d+) find\(s\) are over the entry size of a string list[^(]*\([^)]*\)[^(]*\(find id ([^)]*)\)/, "$1 個 find 超過字串清單的項目長度(http.request.url 511 位元組、名稱清單 255;find id $2):引擎會丟棄它們"],
  [/^(\d+) find\(s\) are over the entry size of a string list/, "$1 個 find 超過字串清單的項目長度:引擎會丟棄它們"],
  // the ACL module's warnings and refusals (modules.py)
  [/^table (\d+) \((.+?)\): row (\d+) is never reached .* and is not written$/, "表 $1($2):第 $3 列永遠不會到達(上面的列已決定了它能命中的所有封包),不會寫入"],
  [/^table (\d+) \((.+?)\): (\d+) rows compile to (\d+) chain steps -- .*$/, "表 $1($2):$3 列編成 $4 個鏈結步驟:多組條件且與前後列沒有共同前綴的列會在每個分支重複,每列少放幾組條件可讓鏈結變小"],
  [/^table (\d+) \((.+?)\) and table (\d+) both take in (\S+): .*$/, "表 $1($2)與表 $3 都以 $4 為入口:該埠的封包會兩張表都走過,兩邊都會動作"],
  [/^a condition group names no filter$/, "有一組條件沒有篩選器"],
  [/^a condition group is an object$/, "條件群組格式不對"],
  [/^no port$/, "沒有埠"],
  [/^at most (\d+) rows$/, "最多 $1 列"], [/^at most (\d+) condition groups$/, "最多 $1 組條件"],
  [/^tables: at most (\d+)$/, "表格最多 $1 張"], [/^tables: a list.*$/, "tables 必須是表格的清單(不帶 tables 套用會讀入裝置現有的鏈結)"],
  [/^a note cannot contain "--" \(it is kept in an XML comment\): (.*)$/, "說明不能含有「--」(它存在 XML 註解裡):$1"],
  [/^a step whose match side fires (\d+) things .*chain editor$/, "有一個步驟的命中側會同時觸發 $1 個去處(<out> 加 <next>,或多個 <next>),它們全都會動作,first-match 表格表達不了;請在鏈結編輯器修改這條鏈結"],
  [/^two notmatch branches under one step$/, "同一步驟下有兩個 notmatch 分支"],
  [/^unexpected <(.+)> in a chain$/, "鏈結裡出現了不該有的 <$1>"],
  [/^a step with neither a filter nor a destination$/, "有一個步驟既沒有篩選器也沒有去處"],
  [/^run\.xml cannot be read: (.*)$/, "run.xml 無法讀取:$1"],
  [/^the table's rules compile to more than (\d+) chain steps: .*$/, "這張表的規則會編成超過 $1 個鏈結步驟:多組條件且與前後列沒有共同前綴的列會在每個分支重複;每列少放幾組條件,或讓各列的群組順序一致"],
  [/^a parameter contains "--", which cannot be kept in an XML comment$/, "有參數含有「--」,XML 註解放不下"],
  [/^no such module: (.+)$/, "沒有這個模組:$1"], [/^no instance (.+) to update$/, "沒有實例 $1 可更新"], [/^no instance (.+)$/, "沒有實例 $1"],
  [/^no free id slot: at most (\d+) module instances$/, "沒有可用的編號區段:模組實例最多 $1 個"],
  [/^the configuration needs more .*$/, "這份設定需要的編號超過一個模組實例擁有的範圍"],
  [/^attribute (\S+) cannot be written$/, "屬性 $1 無法寫入"], [/^attributes are an object$/, "屬性格式不對"],
  [/^(.+) is required$/, "$1 為必填"], [/^not a number: (.+)$/, "不是數字:$1"], [/^(\d+) is outside (\d+)\.\.(\d+)$/, "$1 超出 $2..$3"],
  [/^base: not a <run> document: (.*)$/, "base:不是 <run> 文件:$1"], [/^base: the run\.xml text$/, "base:要是 run.xml 文字"],
  [/^mode: replace or merge$/, "mode 只能是 replace 或 merge"],
  [/^Apply timed out — .*$/, "套用逾時:裝置還在處理或連不上,請直接查看裝置狀態。"],
  [/^Lost contact with the device while applying\..*$/, "套用途中與裝置失去聯繫:請確認仍在登入狀態、裝置連得到。"],
  [/^applying configuration…$/, "套用設定中…"],
  [/^the module has to change settings \((.+)\): that takes a config-level account$/, "這個模組需要更改系統設定($1):要設定等級以上的帳號"],
  [/^the configuration this module would replace could not be kept as a snapshot: nothing was changed$/, "模組要取代的設定存不成快照:什麼都沒改"],
  // the MEC module's refusals
  [/^the RAN and core ports must be two different ports$/, "基地台側埠與核心網側埠必須是兩個不同的埠"],
  [/^at least one rule is required$/, "至少要有一條規則"],
  [/^rules: at most (\d+) rows$/, "規則最多 $1 列"],
  [/^action is breakout, drop, core or ue2ue$/, "動作只能是 breakout、drop、core 或 ue2ue"],
  [/^needs a UE address range, a cell, an SPID or a destination$/, "需要 UE 位址範圍、cell、SPID 或目的地其中之一"],
  [/^the edge port is required for a break-out rule$/, "分流的規則需要邊緣埠"],
  [/^the edge gateway .* is required for a break-out rule$/, "分流的規則需要邊緣閘道(IP,或不回 ARP 的閘道的 MAC)"],
  [/^not an IPv4 address(.*): (.+)$/, "不是 IPv4 位址$1:$2"], [/^not a MAC address: (.+)$/, "不是 MAC 位址:$1"],
  // the storage card's trial and mount (pywww storagetest.py)
  [/^type: a file-system type.*$/, "類型:要是檔案系統類型,例如 nfs4、ext4、vfat"],
  [/^dev: a device \(\/dev\/sda1\) or a network path.*$/, "裝置:要是裝置(/dev/sda1)或網路路徑(伺服器:/路徑),不能有空白"],
  [/^options: comma-separated mount options, no spaces$/, "選項:以逗號分隔的掛載選項,不能有空白"],
  [/^dev: an NFS storage is server:\/path$/, "裝置:NFS 要寫成 伺服器:/路徑"],
  [/^no answer within (\d+) s -- the server does not answer, or a firewall drops the request$/, "$1 秒內沒有回應:伺服器沒有回應,或被防火牆擋下(NFS 用 TCP 2049)"],
  [/^mount did not return within (\d+) s$/, "掛載 $1 秒內沒有完成"],
  [/^mounted, but this box cannot write there: (.*)$/, "掛得上,但這台寫不進去:$1(伺服器端的匯出要允許這台以 root 寫入,例如 no_root_squash)"],
  [/^in use, left as it was: (.*)$/, "使用中,維持原狀:$1"],
  [/^another mount is running$/, "另一個掛載正在進行"],
  [/^no mount\.nfs on this box: .*$/, "這台沒有 mount.nfs,選項直接交給核心,一定要有 addr=<伺服器位址>"],
  [/^a soft mount fails a write .*$/, "soft 掛載在伺服器來不及回應時寫入會失敗、資料遺失:在 T12S 實測斷線 60 秒,側錄中斷約四分鐘 -- 建議用 hard"],
  [/^hard: while its server is away.*$/, "hard:伺服器斷線時寫入會等待,恢復後繼續;這台開機時伺服器若沒回應,開機會等它(目前韌體約一兩分鐘),之後儲存空間留空唯讀"],
  [/^H1 is this box's own memory and is not changed here$/, "H1 是這台自己的記憶體,不在這裡修改"],
  [/^no storage named (\S+) on this box$/, "這台沒有名為 $1 的儲存空間"],
  [/^mounted, but the settings were not written: (.*)$/, "已掛上,但設定沒有寫入:$1"],
  [/^options: this model's kernel has NFS 4\.0 only -- use vers=4\.0$/, "選項:這個機種的核心只有 NFS 4.0,請用 vers=4.0"],
  [/^this box's mount \(busybox\) speaks NFS v2\/v3 only: NFS v4 here takes a firmware with grism_mount$/, "這台的 mount(busybox)只會 NFS v2/v3:要掛 NFS v4,需要帶 grism_mount 的韌體"],
  // pywww's storage card answers (1.50.44 / 1.48.50)
  [/^(\S+) is written to by (.+): take that out of the configuration first \(the engine refuses a configuration whose output names a storage that is off\)$/,
    "$2 還寫在 $1 上:先把它們從設定拿掉(引擎會拒絕輸出指向已停用儲存空間的整份設定)"],
  [/^switching (\S+) on or off takes a reboot on this model .*$/, "這個機種啟用或停用 $1 要重開機(引擎只在開機時算儲存空間):請用「儲存並重新開機」"],
  [/^the watcher did not apply the settings within 15 s: restart the engine once it has$/, "設定 15 秒內還沒生效,引擎沒有重新啟動:生效後請到「服務」重新啟動 grism"],
  // the firmware images kept on the device's disk (pywww fwkeep.py, 1.50.57 / 1.48.64)
  [/^an update is on its way \((.+)\): wait until the box runs it$/, "有一個更新正在進行($1):等裝置執行它之後再說"],
  [/^an image is waiting for the watcher to install it$/, "有一個映像檔正等著安裝"],
  [/^no earlier firmware is kept on this box$/, "這台裝置沒有保留更早的韌體"],
  [/^the kept image is for (\S+), this box is (\S+)$/, "保留的映像是 $1 用的,這台是 $2"],
  [/^the box already runs (\S+)$/, "裝置已經在執行 $1"],
  [/^the kept image of (\S+) is gone from (\S+)$/, "$1 的保留映像已經不在 $2"],
  [/^the kept image of (\S+) is damaged .*$/, "$1 的保留映像已損壞(md5 和保留時不同)"],
  [/^not enough space in (\S+) for the image: it needs (.+), (.+) is free$/, "$1 空間不足:映像需要 $2,只剩 $3"],
  [/^the image could not be put in place: (.*)$/, "映像檔無法放到安裝位置:$1"],
  [/^a firmware download is running$/, "線上更新的下載還在進行"],
  [/^the settings could not be exported: (.*)$/, "設定無法匯出:$1"],
  [/^not kept: the image needs (.+) and (.+) must stay free, (.+) is free on (\S+)$/, "沒有保留:映像需要 $1,且 $4 至少要留 $2 空間,目前只剩 $3"],
  [/^not kept: (.*)$/, "沒有保留:$1"],
];
/* The firmware images the device keeps on its disk (pywww fwkeep.py, get_firmware_kept), as the
   firmware page's 回到上一個版本 card reads them: the image it can go back to, whether it can now, an
   update or a going-back still on its way, and the note of an image that could not be kept. null for an
   answer that is not such a status (an older pywww answers 404, and the card is not shown). */
export function firmwareKeptView(st) {
  if (!st || typeof st !== "object" || !st.running) return null;
  const slot = (m) => (m && typeof m === "object" && m.version ? m : null);
  const back = slot(st.previous);
  const p = st.pending && typeof st.pending === "object" ? st.pending : null;
  return {
    back,
    current: slot(st.current),
    running: String(st.running.version || ""),
    runningKept: !!st.running_kept,
    canBack: !!(st.can_rollback && back),
    why: st.can_rollback ? "" : String(st.why || ""),
    pending: p ? (p.kind === "rollback"
      ? { kind: "rollback", version: String(p.to?.version || "") }
      : { kind: "update", name: String(p.name || "") }) : null,
    note: st.note && st.note.text ? String(st.note.text) : "",
  };
}

/* Whether firmware version a is older than b, part by part (7.6.260922 before 7.6.260922.1, as pywww's
   inner_version_tuple reads them). Different lines (6.6 against 7.6) compare as numbers too. */
export function firmwareOlder(a, b) {
  const parts = (v) => String(v || "").trim().split(".").map((x) => parseInt(x.replace(/\D/g, ""), 10) || 0);
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? -1) - (y[i] ?? -1);
    if (d) return d < 0;
  }
  return false;
}

/* A kept image's time (seconds) as the page shows it: YYYY-MM-DD HH:MM in the browser's zone. */
export function fwKeptTime(sec) {
  const n = Number(sec);
  if (!n) return "";
  const d = new Date(n * 1000), p = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const devSub = (tpl, m) => tpl.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "");
const devOne = (text) => {
  const t = String(text ?? "").trim();
  for (const [re, tpl] of DEV_MSG_ZH) { const m = t.match(re); if (m) return devSub(tpl, m); }
  // a `where: message` pair: both halves
  const w = t.match(/^((?:chain|filter|output|input|table|rule) [^:]*?|fields|base): (.+)$/);
  if (w) {
    let where = w[1];
    for (const [re, tpl] of DEV_WHERE_ZH) { const m = where.match(re); if (m) { where = devSub(tpl, m) + where.slice(m[0].length); break; } }
    where = where.replace(/ > match\b/g, " > 命中").replace(/ > notmatch\b/g, " > 未命中");
    return where + ":" + devOne(w[2]);
  }
  return t;
};
/* The device applies a submitted configuration a moment after the call
   returns: poll get_status until it is no longer loading. Resolves "" when it
   is done, or a note when it timed out or stopped answering, so a screen
   locked behind it can never stay locked. Shared by the Export tab's submit
   and the module pages' apply (2.344.0). */
export async function waitForDeviceApply(onProgress, opts = {}) {
  // a module apply that changes a setting restarts the engine on the ARM64
  // models, during which the status call may fail for a while: the caller
  // raises maxFails for that
  const POLL_MS = 1000, TIMEOUT_MS = opts.timeoutMs || 90000, MAX_FAILS = opts.maxFails || 5;
  const started = Date.now();
  let fails = 0;
  // small initial delay before the first status check
  await new Promise((r) => setTimeout(r, POLL_MS));
  while (true) {
    if (Date.now() - started > TIMEOUT_MS) {
      return "Apply timed out — the device is still working or unreachable. Check its status directly.";
    }
    try {
      const res = await fetch("/grism/task/get_status", { credentials: "include" });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      fails = 0;
      if (!data.loading) return "";
      onProgress?.(data.message || "applying configuration…");
    } catch {
      fails += 1;
      if (fails >= MAX_FAILS) {
        return "Lost contact with the device while applying. Check that you're signed in and the device is reachable.";
      }
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

export function deviceMsg(text, lang) {
  if (lang !== "zh-TW" || text == null || text === "") return text ?? "";
  return String(text).split("; ").map(devOne).join(";");
}

/* What the page's own checks say (the field under a condition, the problem lists of the editors, the settings and the
   capture page, the XML editing), in the page's language (2.453.1): the checks write English, which is what test.js and
   the exports go by, and the page passes what it draws through here. test.js reads this file and asks for a Chinese
   text for every message in it, so a new check cannot be forgotten. */
const PAGE_MSG_ZH = [
  // a value of the wrong kind (VAL)
  [/^MAC expected$/, "要填 MAC 位址"], [/^IPv4 or CIDR$/, "要填 IPv4 位址或網段(CIDR)"], [/^IPv6 address$/, "要填 IPv6 位址"],
  [/^Port (\d+–\d+)$/, "埠號要在 $1"], [/^VLAN (\d+–\d+)$/, "VLAN 要在 $1"], [/^(\d+–\d+)$/, "數值要在 $1"],
  [/^0 or 1$/, "只能是 0 或 1"], [/^Number$/, "要填數字"], [/^Integer$/, "要填整數"],
  [/^Times the capture's pace, e\.g\. 25 or 0\.5$/, "原始速度的倍數,例如 25 或 0.5"],
  [/^ISO code, e\.g\. TW$/, "兩個字母的國碼,例如 TW"], [/^Port, e\.g\. P0$/, "埠名稱,例如 P0"], [/^Filter id, e\.g\. F1$/, "篩選器編號,例如 F1"],
  [/^5 fields: .*$/, "五個欄位,以空白分隔:來源 IP、目的 IP、協定、來源埠、目的埠(- 代表任意)"],
  [/^(JA4S?), e\.g\. (.+)$/, "$1 指紋,例如 $2"], [/^One JA4 part, no _$/, "只填 JA4 的其中一段,不含底線"],
  [/^CHLO$/, "只能是 CHLO"], [/^Required$/, "必填"], [/^Pattern required$/, "要填樣式"], [/^find id (\d+–\d+)$/, "條件的 id 要在 $1"],
  // the pipeline
  [/^chain has no filter test or output$/, "鏈結裡沒有篩選器,也沒有輸出"], [/^filter test has no filter selected$/, "有一個步驟還沒選篩選器"],
  [/^(.+) routes neither side$/, "$1 的符合與不符合都沒有去向"], [/^output has no port set$/, "輸出還沒指定埠"], [/^ingress has no port set$/, "入口還沒指定埠"],
  [/^port(A|B)? must look like (\S+)$/, "埠$1要像 $2 這樣"], [/^the firmware has no "(.+)" mode -- use (.+)$/, "韌體沒有「$1」這個模式,請改用 $2"],
  [/^MTU required$/, "要填 MTU"], [/^add at least one file path$/, "至少要有一個檔案路徑"], [/^at most (\d+) file paths$/, "檔案路徑最多 $1 個"],
  [/^needs a scan directory$/, "要填掃描的資料夾"],
  [/^filter (.+) isn't defined in this config$/, "這份設定裡沒有定義篩選器 $1"], [/^output (.+) isn't defined in this config$/, "這份設定裡沒有定義輸出 $1"],
  [/^positive integer$/, "要填正整數"], [/^id already in use$/, "這個編號已經有人用了"],
  // what the XML reader does not know
  [/^unknown find field "(.*)"$/, "不認得的條件欄位「$1」"], [/^unexpected element <(.*)> in filter$/, "篩選器裡出現了不該有的 <$1>"],
  [/^unknown output modifier <(.*)>$/, "不認得的輸出處理 <$1>"], [/^unknown input element <(.*)>$/, "不認得的輸入元素 <$1>"],
  [/^unknown action element <(.*)>$/, "不認得的動作元素 <$1>"], [/^unexpected top-level <(.*)>$/, "最上層出現了不該有的 <$1>"],
  [/^loaded with (\d+) warnings?$/, "已載入,有 $1 個警告"],
  // the XML itself
  [/^the configuration is empty$/, "設定是空的"], [/^the configuration must start with an XML tag$/, "設定必須以 XML 標籤開頭"],
  [/^the XML could not be parsed$/, "XML 無法解析"], [/^couldn't parse the XML$/, "XML 無法解析"], [/^the XML has no root element$/, "XML 沒有最外層元素"],
  // the browser's own parser error, its boilerplate left out; what it found stays in its words
  [/^This page contains the following errors: ?error on line (\d+) at column (\d+): (.*?) ?(?:Below is a rendering.*)?$/, "第 $1 行第 $2 欄:$3"],
  [/^XML is not well-formed$/, "XML 格式不正確"], [/^no <run> element found$/, "找不到 <run> 元素"], [/^tags aren't balanced$/, "標籤沒有成對"],
  [/^expected a <run> document, found <(.*)>$/, "應該是 <run> 文件,實際是 <$1>"],
  [/^<(.*)> has no attribute "(.*)"$/, "<$1> 沒有「$2」這個屬性"], [/^<(\S*) (.*)="(.*)"> is not a value the schema allows$/, "<$1> 的 $2 不能是「$3」"],
  [/^<(.*)> is missing the required attribute "(.*)"$/, "<$1> 少了必要的屬性「$2」"], [/^<(.*)> does not allow the content "(.*)"$/, "<$1> 的內容不能是「$2」"],
  [/^<(.*)> is not allowed inside <(.*)>$/, "<$2> 裡面不能有 <$1>"],
  // the settings
  [/^send and receive ports are required$/, "要填發送埠與接收埠"], [/^packet data must be hexadecimal$/, "封包內容要是十六進位"],
  [/^packet data needs an even number of hex digits$/, "封包內容的十六進位位數要是偶數"],
  [/^collector address is required$/, "要填收集器位址"], [/^collector address is not a valid IP$/, "收集器位址不是有效的 IP"],
  [/^invalid port$/, "埠號不正確"], [/^invalid port (.*)$/, "埠號不正確:$1"], [/^select at least one interface$/, "至少要選一個介面"],
  [/^matched-log interval must be (\d+) to (\d+) seconds$/, "命中紀錄的間隔要在 $1 到 $2 秒"],
  [/^(IPv[46]) flow table size must be greater than zero$/, "$1 連線表大小要大於 0"],
  [/^countryLocalNetworks: not an IPv4 or IPv6 address or network: (.*)$/, "本地網段:不是 IPv4 或 IPv6 位址或網段:$1"],
  [/^a service needs a name$/, "服務要有名稱"], [/^add at least one protocol and port$/, "至少要有一組協定與埠號"],
  [/^server address is required$/, "要填伺服器位址"], [/^server address is not a valid host or IP$/, "伺服器位址不是有效的主機名稱或 IP"],
  [/^enable either RADIUS or TACACS\+, not both$/, "RADIUS 與 TACACS+ 只能啟用其中一個"],
  // the capture page
  [/^choose at least one interface to capture from$/, "至少要選一個側錄的介面"], [/^choose a storage volume$/, "要選儲存空間"],
  [/^a directory is required$/, "要選資料夾"], [/^seconds to live must be greater than zero$/, "存活秒數要大於 0"],
  // a call that failed
  [/^login failed \((\d+)\)$/, "登入失敗($1)"], [/^device responded (\d+)$/, "裝置回應 $1"], [/^load failed$/, "載入失敗"], [/^submit failed$/, "送出失敗"],
];
export function pageMsg(text, lang) {
  if (lang !== "zh-TW" || text == null || text === "") return text ?? "";
  const s = String(text).trim();
  for (const [re, tpl] of PAGE_MSG_ZH) { const m = s.match(re); if (m) return devSub(tpl, m); }
  return deviceMsg(s, lang);
}
/* a problem of the schema check or of the editors' checks as the XML editing writes it, translated in place */
export const pageProblem = (p, lang) => (p && lang === "zh-TW" ? { ...p, msg: pageMsg(p.msg, lang) } : p);

export function docRules(doc, ctx = {}) {
  const filters = doc?.filters ?? [], outputs = doc?.outputs ?? [];
  /* A table per chain, as the chains tab has them (2.455.0; the user: Grism首頁規則表 不要把chain合併評估). Chains on one
     port used to share a table, their rows numbered on as if the first match of all of them decided, where each chain
     runs by itself. `key` names a table by its ingress and which chain of that ingress it is, so a table the reader
     opened stays open when the file is loaded again (a chain's cid is new at every load). */
  const nth = {};
  const groups = (doc?.chains ?? []).map((c, i) => {
    const ingress = String(c.ports || "P0").split(",").map((s) => s.trim()).filter(Boolean).join(", ");
    nth[ingress] = (nth[ingress] || 0) + 1;
    // the comment above the <chain> ("packets from V101 (Left UG_1)") names the
    // table; a module's marker comment (grism-module acl#1 {...}) is not a name
    const said = String(c._comment || "").trim();
    return { key: `${ingress}#${nth[ingress]}`, ingress, ports: ingress.split(", "), cid: c.cid, pre: [], desc: /^grism-module\b/.test(said) ? "" : said,
      rows: chainRules(c, { ...ctx, filters, outputs }).map((r) => ({ ...r, chain: i + 1, cid: c.cid })) };
  });
  groups.forEach((g) => {
    g.rows.forEach((r, i) => { r.n = i + 1; });
    (doc?.actions ?? []).filter((a) => a.type === "input-packet-process" && g.ports.includes(a.port)).forEach((a) => {
      (a.mods ?? []).filter((m) => m && m.k).forEach((m) => {
        const meta = OUT_MOD_INDEX[m.k];
        g.pre.push({ port: a.port, k: m.k, val: String(m.val ?? "").trim(), label: meta?.label ?? m.k });
      });
    });
  });
  const used = new Set();
  (doc?.chains ?? []).forEach((c) => (function w(n) { if (!n || n.t !== "branch") return; fidTokens(n.fids).forEach((k) => used.add(k.id)); w(n.match); w(n.notmatch); })(c.tree));
  const unusedFilters = filters.filter((f) => !used.has("F" + f.id)).map((f) => ({ id: "F" + f.id, name: f.name || f.alt || "" }));
  // `shared`: some port has more than one chain, which the page says once above the tables
  return { groups, unusedFilters, rows: groups.reduce((n, g) => n + g.rows.length, 0), shared: Object.values(nth).some((n) => n > 1) };
}

// Resolve a fids expression (e.g. "F1", "F1,!F3") to a readable name string
// using the filter-name map, for chain-flow labels. Falls back to the raw id.
export function fidsLabel(fids, names) {
  const toks = String(fids || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!toks.length) return fids || "?";
  const parts = toks.map((tok) => {
    const neg = tok.startsWith("!"); const id = tok.replace(/^!/, "");
    const nm = names[id];
    return (neg ? "!" : "") + id + (nm ? ` ${nm}` : "");
  });
  return parts.join(", ");
}
// Just the filter name(s) for a fids expression (no ids), for the flow-diagram
// name line. Returns "" when none of the referenced filters have a name.
export function namesOnly(fids, names) {
  const toks = String(fids || "").split(",").map((s) => s.trim()).filter(Boolean);
  const nm = toks.map((tok) => { const neg = tok.startsWith("!"); const id = tok.replace(/^!/, ""); const n = names[id]; return n ? (neg ? "not " : "") + n : ""; }).filter(Boolean);
  return nm.join(", ");
}
/* What the inputs of a document do, in one line each: purpose.js puts them under what the chains do. */
export function inputIntent(doc, t) {
  const tr = t || ((k) => k);
  const out = [];
  const inputs = doc?.inputs ?? [];
  const portsOf = (list) => [...new Set(list.map((i) => i.port).filter(Boolean))].join(", ");
  const replay = inputs.filter((i) => i.type === "replayPcap");
  const gen = inputs.filter((i) => i.type !== "replayPcap");
  if (replay.length) {
    /* Where the packets come from: the file names, or the directory being
       watched. A few is enough to recognise the set by. */
    const srcs = [];
    replay.forEach((i) => {
      if ((i.pcapMode || "files") === "files") {
        (i.filepaths ?? []).filter(Boolean).forEach((p) => srcs.push(p.split("/").filter(Boolean).pop()));
      } else if ((i.fields?.scandir || "").trim()) {
        srcs.push((i.fields.scandir || "").trim() + "/");
      }
    });
    const uniq = [...new Set(srcs)];
    const shown = uniq.slice(0, 3).join(", ") + (uniq.length > 3 ? ` +${uniq.length - 3}` : "");
    out.push(tr("intent.replay").replace("{n}", String(replay.length))
      .replace("{ports}", portsOf(replay) || "—")
      .replace("{src}", shown || tr("intent.replayNoSrc")));
    /* The trap in this feature: a replay input transmits out of its port, so
       unless that port loops back the packets never reach the chains. */
    out.push(tr("intent.replayOut"));
  }
  if (gen.length) {
    const protos = [...new Set(gen.map((i) => i.fields?.protocol).filter(Boolean))].join(", ");
    out.push(tr("intent.gen").replace("{n}", String(gen.length))
      .replace("{ports}", portsOf(gen) || "—")
      .replace("{proto}", protos || tr("intent.genAnyProto")));
  }
  return out;
}

/* What the actions do. They act at ingress, before any chain sees the packet,
   or tie two links together -- either way they are easy to forget about when
   reading a chain, so the front page names them. */
export function linkpairIntent(doc, t) {
  const tr = t || ((k) => k);
  const pairs = (doc?.actions ?? []).filter((a) => a.type === "linkpairs");
  if (!pairs.length) return [];
  return [tr("intent.linkpairs").replace("{n}", String(pairs.length)).replace("{pairs}", pairs.map((a) => `${a.portA}-${a.portB}`).join(", "))];
}


// An empty <or>/<and> is legal: by default it matches unconditionally
// (everything). blockifempty="yes" flips that to match nothing. So an
// empty group is NOT an error — only invalid find values are.
export function hasAnyFind(node) {
  if (!node) return false;
  if (node.t === "find") return true;
  return (node.children ?? []).some(hasAnyFind);
}
export const isEmptyFilter = (f) => !hasAnyFind(f.root);
/* A find's id is optional; when given, the engine reads it with atoi() into an
   int (fc.c fcdata_filter_find_parse_line) out of an fcdata line where a space
   ends it, so only a plain number 0..2147483647 means what it says. */
export const FIND_ID_MAX = 2147483647;
export function findIdProblem(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (!/^\d+$/.test(s) || Number(s) > FIND_ID_MAX) return `find id 0–${FIND_ID_MAX}`;
  return null;
}
export function filterProblems(node, out) {
  if (node.t === "find") {
    const f = FIELD_INDEX[node.field]; const kind = f?.kind ?? "str";
    const msg = validate(kind, node.val);
    if (msg) out.push({ id: node.id, msg, label: f?.label ?? node.field });
    const idMsg = findIdProblem(node.findId);
    if (idMsg) out.push({ id: node.id, msg: idMsg, label: f?.label ?? node.field });
  } else {
    (node.children ?? []).forEach((c) => filterProblems(c, out));
  }
  return out;
}

/* ===================== chain (decision tree) model ===================== */
export const UNSET = "__unset__";
export const mkOut = (ports = "P1") => ({ id: nid(), t: "out", ports, mode: "duplicate", lb: "5thash" });
export const mkDrop = () => ({ id: nid(), t: "out", ports: "0", mode: "duplicate", lb: "5thash" });
export const mkUnset = () => ({ id: nid(), t: UNSET });
export const mkBranch = (fids = "F1") => ({ id: nid(), t: "branch", fids, fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") });
export const isUnset = (n) => n && n.t === UNSET;
export const isDrop = (n) => n && n.t === "out" && n.ports === "0";

/* ===================== walking a chain =====================
   What the Simulate page does with a set of filter answers, kept here so the
   check against the device can walk the same way. */
// collect every filter id referenced anywhere in a chain tree (F-tokens, incl. negated)
export function chainFilterRefs(tree, into) {
  (function walk(n) {
    if (!n) return;
    if (n.t === "branch" && n.fids) n.fids.split(",").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
      const id = tok.replace(/^!/, ""); if (/^F\d+$/.test(id)) into.add(id);
    });
    ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
  })(tree);
  return into;
}
// evaluate a branch's fids against the manual filter states
export function evalFids(fids, fidOp, states) {
  const toks = String(fids || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!toks.length) return false;
  const results = toks.map((tok) => {
    const neg = tok.startsWith("!");
    const id = tok.replace(/^!/, "");
    const on = !!states[id]; // default false (not-match)
    return neg ? !on : on;
  });
  return fidOp === "and" ? results.every(Boolean) : results.some(Boolean);
}
// walk a chain tree with the given filter states, producing an ordered path + outcome
export function simulateChain(chain, states, filterAlt) {
  const steps = [];
  let node = chain.tree;
  /* The outcome describes itself with a key rather than a sentence: this runs
     in a Chinese UI, and prose built here cannot be translated where it is
     shown. `text` stays for the cases that are already a port list. */
  let outcome = { kind: "default", key: "sim.noRoute" };
  let guard = 0;
  while (node && guard++ < 200) {
    if (isUnset(node)) { outcome = { kind: "default", key: "sim.unspecified" }; break; }
    if (node.t === "out") {
      if (isDrop(node)) outcome = { kind: "drop", key: "sim.dropped" };
      else outcome = { kind: "out", text: node.ports, mode: node.mode, lb: node.lb };
      break;
    }
    if (node.t === "branch") {
      const matched = evalFids(node.fids, node.fidOp, states);
      const alt = node.fids.split(",").map((t) => { const id = t.trim().replace(/^!/, ""); const neg = t.trim().startsWith("!"); return (neg ? "!" : "") + (filterAlt[id] || id); }).join(node.fidOp === "and" ? " AND " : " OR ");
      // op travels with the step: the hover joins several filters with it
      steps.push({ id: node.id, fids: node.fids, op: node.fidOp, alt, matched });
      const nextNode = matched ? node.match : node.notmatch;
      if (!nextNode || isUnset(nextNode)) {
        outcome = { kind: "default", key: matched ? "sim.matchUnspec" : "sim.notMatchUnspec" };
        break;
      }
      node = nextNode;
      continue;
    }
    break;
  }
  return { steps, outcome };
}


/* Take a test out and join one of its sides to what was above it: that side's
   whole subtree takes the test's place and the other side goes with the test.
   The inverse of inserting a test above a node, so the two round-trip. A side
   that is missing comes back as undecided rather than as nothing. */
export function removeTestKeeping(tree, id, keepSide, fallback = mkUnset()) {
  return cUpdate(tree, id, (n) => (n.t === "branch" ? (n[keepSide] ?? fallback) : n));
}

export function cUpdate(node, id, fn) {
  if (!node) return node;
  if (node.id === id) return fn(node);
  let out = node;
  for (const k of ["child", "match", "notmatch"]) if (node[k]) {
    const u = cUpdate(node[k], id, fn); if (u !== node[k]) out = { ...out, [k]: u };
  }
  return out;
}
export const setSide = (node, bid, side, val) => cUpdate(node, bid, (b) => ({ ...b, [side]: val }));

// A document holds an array of chains. Each chain is one ingress pipeline,
// identified by its <in> port. Templates may still return a single `chain`;
// normalizeDoc upgrades that to a `chains` array so the rest of the app only
// ever deals with the plural form.
/* A new chain is the simplest thing that does something: everything arriving on
   the first port leaves on the second. No filter and no branch -- those are
   added deliberately, and starting with one meant deleting it whenever the
   chain was not about filtering. */
export const mkChain = (ingress = "P0", egress = "P1") => ({
  cid: nid(), ports: ingress, tree: mkOut(egress),
});

/* The first two ports the device offers, which is what a new chain starts from. */
export const firstTwoPorts = (ports) => {
  const list = (ports ?? []).filter(Boolean);
  return [list[0] ?? "P0", list[1] ?? list[0] ?? "P1"];
};
export function normalizeDoc(d) {
  /* Every collection has to exist, even empty: a template that is only an action
     or only an input still has to serialise, and the serialiser walks all four. */
  const base = { filters: [], inputs: [], outputs: [], actions: [], ...d };
  /* A chain always has a first slot to draw and click, if only an undecided
     one: with no tree at all the canvas showed the ingress and nothing that
     could be turned into a route. Both serialise as an empty chain. */
  const whole = (c) => c.cid && c.tree ? c : { ...c, cid: c.cid ?? nid(), tree: c.tree ?? mkUnset() };
  if (base.chains) return { ...base, chains: base.chains.map(whole) };
  const { chain, ...rest } = base;
  return { ...rest, chains: [whole({ ports: chain?.ports ?? "P0", tree: chain?.tree })] };
}

export function vlanAttrs(o) {
  if (!o || !o.vlantype) return "";
  const idAttr = o.vlanid != null && o.vlanid !== "" ? ` vlanid="${esc(o.vlanid)}"` : "";
  return ` vlantype="${o.vlantype}"${idAttr}`;
}
export function serializeChain(chain) {
  const inPorts = chain.ports || "P0";
  const emitOut = (n, pad) => {
    // Load balancing needs somewhere to balance between: with a single destination
    // port the attribute is meaningless, so don't emit it even if the mode is still
    // set from when the node had several ports.
    const multi = String(n.ports || "").split(",").filter((p) => p.trim()).length > 1;
    const attr = (n.mode === "loadBalance" && multi) ? ` type="loadBalance" lbtype="${n.lb}"` : "";
    return `${pad}<out${attr}${vlanAttrs(n)}>${n.ports}</out>`;
  };
  /* A step's comments, by the element they stood above: `_cBefore` its <fid>
     (or a bare <out>), `_cMatch` the match side, `_cNot` the notmatch <next>,
     `_cEnd` after the last element of the block. A side taken out takes the
     comments above it along. */
  function body(node, depth) {
    const pad = "  ".repeat(depth);
    if (!node || isUnset(node)) return null;
    if (node.t === "out") return [...commentLines(node._cBefore, pad), emitOut(node, pad), ...commentLines(node._cEnd, pad)].join("\n");
    const fidType = node.fidOp && node.fidOp !== "or" ? ` type="${node.fidOp}"` : "";
    const fidAlt = node.fidAlt ? ` alt="${esc(node.fidAlt)}"` : "";
    const lines = [...commentLines(node._cBefore, pad), `${pad}<fid${fidType}${fidAlt}>${node.fids}</fid>`];
    if (node.match && !isUnset(node.match)) {
      lines.push(...commentLines(node._cMatch, pad));
      if (node.match.t === "out") lines.push(...commentLines(node.match._cBefore, pad), emitOut(node.match, pad), ...commentLines(node.match._cEnd, pad));
      else { lines.push(`${pad}<next>`); const i = body(node.match, depth+1); if (i) lines.push(i); lines.push(`${pad}</next>`); }
    }
    if (node.notmatch && !isUnset(node.notmatch)) {
      lines.push(...commentLines(node._cNot, pad));
      lines.push(`${pad}<next type="notmatch">`); const i = body(node.notmatch, depth+1); if (i) lines.push(i); lines.push(`${pad}</next>`);
    }
    lines.push(...commentLines(node._cEnd, pad));
    return lines.join("\n");
  }
  /* An unset tree makes body() return null, and interpolating that writes the
     literal text "null" into the config -- well-formed, so nothing downstream
     objects, and the device parses it as chain text. Emit the chain without a
     body instead; chainProblems reports the empty chain. */
  const inner = body(chain.tree, 1);
  // `_cHead`: comments inside <chain> above its <in>; `_cTail`: those of a chain with no body
  const head = commentLines(chain._cHead, "  ").map((l) => l + "\n").join("");
  const tail = commentLines(chain._cTail, "  ").map((l) => "\n" + l).join("");
  return `<chain>\n${head}  <in${vlanAttrs(chain.inVlan)}>${inPorts}</in>` + (inner ? `\n${inner}` : "") + tail + `\n</chain>`;
}
export function chainProblems(tree, out) {
  // A chain whose root is unset routes nothing at all. It used to serialise as
  // the literal text "null"; now it serialises as an empty chain, which is
  // quiet -- so say it here rather than let the user submit a chain that does
  // nothing.
  if (!tree || isUnset(tree)) {
    out.push({ id: tree?.id, msg: `chain has no filter test or output` });
    return out;
  }
  (function walk(n) {
    if (!n) return;
    if (n.t === "branch") {
      if (!String(n.fids || "").trim())
        out.push({ id: n.id, fids: n.fids, msg: `filter test has no filter selected` });
      else if (isUnset(n.match) && isUnset(n.notmatch))
        out.push({ id: n.id, fids: n.fids, msg: `${n.fids} routes neither side` });
    }
    // an explicit out node must send somewhere ("0" = drop is valid, blank is not)
    if (n.t === "out" && !String(n.ports ?? "").trim())
      out.push({ id: n.id, msg: `output has no port set` });
    ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
  })(tree);
  return out;
}
/* deviceIds: "F<id>" of filters the device reports holding (deviceOnlyFilters),
   which are on the device whatever their number. */
export function collectRefs(tree, definedIds, deviceIds) {
  const seen = new Map();
  (function walk(n) {
    if (!n) return;
    if (n.t === "branch" && n.fids) n.fids.split(",").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
      const id = tok.replace(/^!/, "");
      if (!seen.has(id)) {
        const defined = definedIds.has(id);
        // undefined ids at/above the threshold live on the device; below it they're
        // genuinely missing from this configuration
        seen.set(id, { id, defined, onDevice: !defined && (isDeviceFilterId(id) || !!deviceIds?.has(id)) });
      }
    });
    ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
  })(tree);
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/* ===================== templates ===================== */
export const finds = (field, rel, items) => items.map((c) => ({ id: nid(), t: "find", field, rel, val: c }));
/* ============================================================
   SD-WAN tunnel templates

   Kept as the run XML they were authored in and parsed on use, so the template
   loads exactly what would be pasted into a running config.

   The VXLAN one came written as <fid>f1</fid>. The firmware takes either case
   (runxml2fc.c checks for 'F' or 'f'), but this editor resolves fid tokens
   case-sensitively, so a lowercase one reads as a reference to a filter that is
   not in the document. Normalised to F1 -- the device sees the same thing.
   ============================================================ */

const sdwanRun = (label, field, strip, tag) => `<run>
  <action name="${label} endpoint">
    <port>P1</port>
    <ip>192.168.2.1</ip>
    <arp_reply_default_mac/>
    <icmp_reply/>
  </action>
  <filter id="1" name="is ${label}" sessionBase="no">
    <or>
      <find name="${field}" relation="==" content=""/>
    </or>
  </filter>
  <output id="2" name="strip ${label} to P0">
    <port>P0</port>
    <stripping>${strip}</stripping>
  </output>
  <output id="3" name="tag ${label} to P1">
    <port>P1</port>
    <tagging>${tag}</tagging>
  </output>
  <chain>
    <in>P1</in>
    <fid>F1</fid>
    <out>O2</out>
  </chain>
  <chain>
    <in>P0</in>
    <out>O3</out>
  </chain>
</run>`;

/* A replay input on its own. <input type="replayPcap"> transmits out of the
   named port rather than injecting as ingress, and it can only play a file that
   is already on the device -- the template just names the path. */
export const PCAP_REPLAY_XML = `<run>
  <input type="replayPcap" name="replay sample">
    <port>P0</port>
    <filepath>H1/in/sample.pcap</filepath>
    <time>1</time>
    <msinterval>1</msinterval>
  </input>
</run>`;

/* 4G/5G Mobile Edge Computing breakout. P5 is the edge, P6 the eNB, P7 the
   core. Downstream from the core passes straight to the eNB. Upstream from the
   eNB, user traffic from the UE range (F1, together with F3) leaves its GTP
   behind at O1 and goes to the edge on P5, its destination MAC learned by ARP
   through the gateway; the rest carries on to the core. At the edge, ARP for
   a UE address is answered with the default MAC (O3), and what the edge sends
   back is put into GTP again (O2) towards the eNB. */
/* What the edge sends goes back into GTP only when it is for a UE address
   (F4): anything else it puts on the wire -- LLDP, IPv6, IPv4 for anyone
   else -- has no tunnel to go into, and is left unrouted, which discards it,
   rather than handed to gtp2 to be refused and counted as P6's out drops. */
export const MEC_BREAKOUT_XML = `<run>
  <filter id="1" name="src UE addresses" sessionBase="no">
    <or>
      <find name="ip.src" relation="==" content="192.168.1.0/24"/>
    </or>
  </filter>
  <filter id="2" name="ARP for a UE" sessionBase="no">
    <and>
      <find name="arp.request.target.ip" relation="==" content="192.168.1.0/24"/>
      <find name="arp.request.target.ip" relation="!=" content="192.168.1.252"/>
    </and>
  </filter>
  <filter id="3" name="more conditions" sessionBase="no">
    <or>
    </or>
  </filter>
  <filter id="4" name="dest UE addresses" sessionBase="no">
    <or>
      <find name="ip.dst" relation="==" content="192.168.1.0/24"/>
    </or>
  </filter>
  <output id="1" name="to edge, GTP removed" arp_dstip_mac="yes">
    <port>P5</port>
    <stripping>gtp</stripping>
    <gateway>192.168.1.252</gateway>
  </output>
  <output id="2" name="back to eNB in GTP">
    <port>P6</port>
    <tagging>gtp2</tagging>
  </output>
  <output id="3" name="ARP reply">
    <port>P5</port>
    <arp_reply_default_mac/>
  </output>
  <chain>
    <in>P7</in>
    <out>P6</out>
  </chain>
  <chain>
    <in>P6</in>
    <fid type="and">F1,F3</fid>
    <out>O1</out>
    <next type="notmatch">
      <out>P7</out>
    </next>
  </chain>
  <chain>
    <in>P5</in>
    <fid>F2</fid>
    <out>O3</out>
    <next type="notmatch">
      <fid>F4</fid>
      <out>O2</out>
    </next>
  </chain>
</run>`;

/* A DNS block list the device answers itself -- the GRISM XML guide's sample
   under docs/reduce ("DNS Spoofing"), with the finds in their long form. P7
   -> P6 forwards everything. From P6, a DNS request (F2) for a name on the
   list (F1) is answered by the device with a fixed address: an A query
   without EDNS (F3) gets O2's IPv4, an AAAA query without EDNS (F4) O3's
   IPv6, both back out of P6. Any other DNS packet for a listed name -- a
   query carrying EDNS, another record type, a response -- reaches no output
   and is discarded; everything not on the list goes on to P7. */
export const DNS_BLOCKLIST_XML = `<run>
  <filter id="1" name="DNS block list" sessionBase="no">
    <or>
      <find name="dns.qry.name" relation="==" content="www.abc.com"/>
      <find name="dns.qry.name" relation="==" content="www.def.com"/>
    </or>
  </filter>
  <filter id="2" name="DNS request" sessionBase="no">
    <or>
      <find name="dns.flags.response" relation="==" content="0"/>
    </or>
  </filter>
  <filter id="3" name="DNS type A, not EDNS" sessionBase="no">
    <and>
      <find name="dns.qry.type" relation="==" content="1"/>
      <find name="dns.count.add_rr" relation="==" content="0"/>
    </and>
  </filter>
  <filter id="4" name="DNS type AAAA, not EDNS" sessionBase="no">
    <and>
      <find name="dns.qry.type" relation="==" content="28"/>
      <find name="dns.count.add_rr" relation="==" content="0"/>
    </and>
  </filter>
  <output id="2" name="answer A with the fixed IPv4">
    <port>P6</port>
    <dns_response_ipv4>220.134.41.144</dns_response_ipv4>
  </output>
  <output id="3" name="answer AAAA with the fixed IPv6">
    <port>P6</port>
    <dns_response_ipv6>::ffff:dc86:2990</dns_response_ipv6>
  </output>
  <chain>
    <in>P7</in>
    <out>P6</out>
  </chain>
  <chain>
    <in>P6</in>
    <fid>F1</fid>
    <next>
      <fid>F2</fid>
      <next>
        <fid>F3</fid>
        <out>O2</out>
        <next type="notmatch">
          <fid>F4</fid>
          <out>O3</out>
        </next>
      </next>
    </next>
    <next type="notmatch">
      <out>P7</out>
    </next>
  </chain>
</run>`;

export const SDWAN_TEMPLATE_XML = {
  l2gre: sdwanRun("L2GRE", "gre", "gre", "l2gre"),
  vxlan: sdwanRun("VXLAN", "vxlan", "vxlan", "vxlan"),
};


export const TEMPLATES = [
  { id: "starter", title: "Starter (heartbeat + HTTPS)", tag: "Starter",
    title_zh: "入門(heartbeat + HTTPS)", tag_zh: "入門",
    blurb: "Two-way forwarding with heartbeat-miss and HTTPS steering, plus return-path chains for P2/P3.",
    blurb_zh: "雙向轉發,含 heartbeat 中斷與 HTTPS 分流,並有 P2/P3 的回程鏈結。",
    detail: "A protective inline setup. P0 and P1 are the two sides of a link the device sits in the middle of. Normally traffic flows P0→P1 and P1→P0. Two conditions change that: F1 fires when the device stops seeing its heartbeat target (a link-health signal) — this is the bypass/failover trigger; F2 matches encrypted web traffic on port 443. When either matches, traffic is steered to P1/P0 as configured. Anything that matches neither falls through to P2 (from P0) or P3 (from P1) — typically a monitoring or tap port. P2 and P3 then return traffic back into P0/P1 so the link stays intact.",
    detail_zh: "一個保護性的 inline 設定。P0 和 P1 是裝置所夾在中間的鏈路兩側,正常情況下流量 P0→P1、P1→P0。兩個條件會改變路徑:F1 在裝置偵測不到 heartbeat 目標(鏈路健康訊號)時觸發 — 這是 bypass/failover 的觸發條件;F2 比對 port 443 上的加密網頁流量。任一符合時,流量會依設定導向 P1/P0。兩者都不符合的流量會落到 P2(來自 P0)或 P3(來自 P1)— 通常是監控或 tap 埠。P2 和 P3 再把流量送回 P0/P1,讓鏈路維持完整。",
    make: () => ({
      filters: [
        { id: 1, name: "heartbeat miss", sessionBase: "no",
          root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "heartbeat.target.miss.id", rel: "==", val: "1" }] } },
        { id: 2, name: "https(encrypted)", sessionBase: "no",
          root: { id: nid(), t: "or", children: [
            { id: nid(), t: "find", field: "tcp.port", rel: "==", val: "443" },
            { id: nid(), t: "find", field: "udp.port", rel: "==", val: "443" } ] } },
      ],
      chains: [
        { cid: nid(), ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"),
          notmatch: { id: nid(), t: "branch", fids: "F2", fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") } } },
        { cid: nid(), ports: "P1", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P0"),
          notmatch: { id: nid(), t: "branch", fids: "F2", fidOp: "or", match: mkOut("P0"), notmatch: mkOut("P3") } } },
        { cid: nid(), ports: "P2", tree: { id: nid(), t: "out", ports: "P0", mode: "duplicate", lb: "5thash" } },
        { cid: nid(), ports: "P3", tree: { id: nid(), t: "out", ports: "P1", mode: "duplicate", lb: "5thash" } },
      ],
    }) },
  { id: "minimal", title: "Minimal forward", tag: "Basic",
    title_zh: "最小轉發", tag_zh: "基本",
    blurb: "The smallest useful chain: packets from P0 that match F1 go to P1.",
    blurb_zh: "最精簡的實用鏈結:P0 進來、符合 F1 的封包送到 P1。",
    make: () => ({
      filters: [{ id: 1, name: "https", sessionBase: "no",
        root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "tcp.port", rel: "==", val: "443" }] } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"), notmatch: mkUnset() } },
    }) },
  { id: "loadbalance", title: "Load balance", tag: "Basic",
    title_zh: "負載平衡", tag_zh: "基本",
    blurb: "Matched traffic from P0 is spread across P1 and P2 by 5-tuple hash, keeping each session on one port.",
    blurb_zh: "P0 進來、符合的流量以 5-tuple hash 分散到 P1 和 P2,同一連線維持在同一埠。",
    make: () => ({
      filters: [{ id: 1, name: "https", sessionBase: "no",
        root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "tcp.port", rel: "==", val: "443" }] } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or",
        match: { id: nid(), t: "out", ports: "P1,P2", mode: "loadBalance", lb: "5thash" }, notmatch: mkUnset() } },
    }) },
  { id: "ip-blacklist", title: "Block IP blacklist", tag: "L3",
    title_zh: "封鎖 IP 黑名單", tag_zh: "L3",
    blurb: "Divert packets whose IP is on a blacklist.",
    blurb_zh: "把 IP 在黑名單上的封包導向他處。",
    make: () => ({
      filters: [{ id: 1, name: "ip blacklist", sessionBase: "no",
        root: { id: nid(), t: "or", children: finds("ip.addr", "==", ["92.53.120.155","67.229.164.135"]) } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") } },
    }) },
  { id: "block-country", title: "Block by country", tag: "GeoIP",
    title_zh: "依國家封鎖", tag_zh: "GeoIP",
    blurb: "Divert traffic from specific countries. Needs dbip.",
    blurb_zh: "把來自特定國家的流量導向他處。需要 dbip。",
    make: () => ({
      filters: [{ id: 1, name: "blocked countries", sessionBase: "no",
        root: { id: nid(), t: "or", children: finds("country.iso_code", "==", ["CN","RU"]) } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") } },
    }) },
  { id: "block-sni", title: "Block TLS by SNI", tag: "TLS",
    title_zh: "依 SNI 封鎖 TLS", tag_zh: "TLS",
    blurb: "Match HTTPS by TLS server name and divert.",
    blurb_zh: "以 TLS server name 比對 HTTPS 並導向他處。",
    make: () => ({
      filters: [{ id: 1, name: "blocked SNI", sessionBase: "yes",
        root: { id: nid(), t: "or", children: finds("ssl.server_name", "==", ["facebook.com"]) } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") } },
    }) },
  { id: "dns-blocklist", title: "DNS block list, answered by the device", tag: "DNS",
    title_zh: "DNS 封鎖清單,由裝置代答", tag_zh: "DNS",
    blurb: "P7→P6 forwards everything. From P6, a DNS request for a name on the list is answered by the device itself with a fixed address — an A query with O2's IPv4, an AAAA query with O3's IPv6 — back out of P6. Other DNS packets for a listed name (EDNS queries, other record types, responses) are discarded; everything not on the list goes on to P7. The GRISM XML guide's sample (reduce / DNS spoofing).",
    blurb_zh: "P7→P6 全部轉發。P6 進來、查詢名稱在清單上的 DNS 請求由裝置直接代答固定位址:A 查詢回 O2 的 IPv4,AAAA 查詢回 O3 的 IPv6,從 P6 送回。清單上名稱的其他 DNS 封包(帶 EDNS 的查詢、其他記錄類型、回應)會被丟棄;不在清單上的流量繼續送往 P7。出自 GRISM XML 指南的範例(reduce / DNS spoofing)。",
    make: () => parseRun(DNS_BLOCKLIST_XML).doc },
  { id: "rewrite-output", title: "Rewrite via output", tag: "Output",
    title_zh: "透過 output 改寫", tag_zh: "輸出",
    blurb: "Matched traffic goes to an output (O1) that rewrites source IP and adds a VLAN tag, then leaves on P1.",
    blurb_zh: "符合的流量送到 output(O1),改寫來源 IP 並加上 VLAN tag,再從 P1 送出。",
    make: () => ({
      filters: [{ id: 1, name: "to 10.0.0.0/24", sessionBase: "no",
        root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "ip.dst", rel: "==", val: "10.0.0.0/24" }] } }],
      outputs: [{ id: 1, name: "rewrite", port: "P1", mods: [
        { id: nid(), k: "modify_srcip", val: "172.16.10.10" },
        { id: nid(), k: "Q", val: "100" } ] }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("O1"), notmatch: mkOut("P2") } },
    }) },
  { id: "pcap-replay", title: "Replay pcap to a port", tag: "Input",
    title_zh: "重播 pcap 到埠", tag_zh: "輸入",
    blurb: "One input, replaying a pcap out of P0 once with a millisecond between packets. The file is only named here — upload it to the device yourself first, or there is nothing to play.",
    blurb_zh: "一個 input,把 pcap 從 P0 重播一次,每個封包間隔 1 毫秒。範本只指定路徑,pcap 檔要自己先上傳到裝置,否則沒有東西可播。",
    make: () => parseRun(PCAP_REPLAY_XML).doc },
  { id: "ingress-strip", title: "Strip VLAN at ingress", tag: "Action",
    title_zh: "入口移除 VLAN", tag_zh: "動作",
    blurb: "An action strips the VLAN tag from every packet arriving on P0, and the chain forwards them to P1. The filters still see the tag: the firmware matches them first and runs the action afterwards.",
    blurb_zh: "一個 action 移除 P0 進來所有封包的 VLAN tag,鏈結再把它們轉發到 P1。篩選器仍然看得到這個 tag — 韌體是先比對篩選器,之後才執行 action。",
    make: () => ({
      actions: [{ id: 1, name: "strip vlan", type: "input-packet-process", port: "P0",
        mods: [{ id: nid(), k: "stripping", val: "vlan" }], portA: "P1", portB: "P2" }],
      chain: { ports: "P0", tree: mkOut("P1") },
    }) },
  { id: "inline-bidir", title: "Inline (bidirectional)", tag: "Multi-chain",
    title_zh: "Inline(雙向)", tag_zh: "多鏈結",
    blurb: "Two chains form an inline pair: P6→P7 forwards matched traffic, and P7→P6 carries the return path.",
    blurb_zh: "兩條鏈結組成 inline 配對:P6→P7 轉發符合的流量,P7→P6 負責回程。",
    make: () => ({
      filters: [{ id: 1, name: "https", sessionBase: "no",
        root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "tcp.port", rel: "==", val: "443" }] } }],
      chains: [
        { cid: nid(), ports: "P6", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P7"), notmatch: mkOut("P7") } },
        { cid: nid(), ports: "P7", tree: { id: nid(), t: "out", ports: "P6", mode: "duplicate", lb: "5thash" } },
      ],
    }) },
  { id: "vxlan-encap", title: "VXLAN encapsulation", tag: "Output",
    title_zh: "VXLAN 封裝", tag_zh: "輸出",
    blurb: "Matched traffic is wrapped in VXLAN (to a remote VTEP with a VNI) via output O1, then sent out P7.",
    blurb_zh: "符合的流量透過 output O1 封裝成 VXLAN(送到帶 VNI 的遠端 VTEP),再從 P7 送出。",
    make: () => ({
      filters: [{ id: 1, name: "to tunnel", sessionBase: "no",
        root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "ip.dst", rel: "==", val: "10.0.0.0/24" }] } }],
      outputs: [{ id: 1, name: "vxlan out", port: "P7", mods: [
        { id: nid(), k: "vxlan_sip", val: "192.168.1.10" },
        { id: nid(), k: "vxlan_dip", val: "192.168.1.201" },
        { id: nid(), k: "vxlan_vni", val: "100" } ] }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("O1"), notmatch: mkUnset() } },
    }) },
  { id: "sdwan-l2gre", title: "L2GRE tunnel, both directions", tag: "SD-WAN",
    title_zh: "L2GRE 通道,雙向", tag_zh: "SD-WAN",
    blurb: "P1 receives L2GRE; matched traffic is decapsulated out P0. The return path re-tags traffic from P0 back into L2GRE on P1. The action answers ARP and ICMP for the tunnel address.",
    blurb_zh: "P1 收 L2GRE,符合的流量解封裝後從 P0 送出;回程把 P0 進來的流量重新加上 L2GRE 標頭送回 P1。action 負責回應通道位址的 ARP 與 ICMP。",
    make: () => parseRun(SDWAN_TEMPLATE_XML.l2gre).doc },
  { id: "sdwan-vxlan", title: "VXLAN tunnel, both directions", tag: "SD-WAN",
    title_zh: "VXLAN 通道,雙向", tag_zh: "SD-WAN",
    blurb: "The same shape for VXLAN: P1 receives, matched traffic is decapsulated out P0, and the return path re-tags from P0 back onto P1.",
    blurb_zh: "VXLAN 版本的相同結構:P1 收,符合的流量解封裝後從 P0 送出,回程從 P0 重新封裝回 P1。",
    make: () => parseRun(SDWAN_TEMPLATE_XML.vxlan).doc },
  { id: "mec-breakout", title: "4G/5G Mobile Edge Computing breakout", tag: "MEC",
    title_zh: "4G/5G 行動邊緣運算分流", tag_zh: "MEC",
    blurb: "P5: Edge · P6: eNB · P7: Core. User traffic from the UEs leaves GTP and goes to the edge; the rest continues to the core, and what the edge sends to a UE address is put back into GTP towards the eNB — anything else from the edge is discarded. ARP for UE addresses on the edge side is answered with the default MAC.",
    blurb_zh: "P5:Edge · P6:eNB · P7:Core。UE 的使用者流量解除 GTP 後分流到 Edge,其餘繼續送往 Core;Edge 送往 UE 位址的流量重新封裝成 GTP 送回 eNB,其他從 Edge 來的封包則丟棄。Edge 端查詢 UE 位址的 ARP 以預設 MAC 回應。",
    make: () => parseRun(MEC_BREAKOUT_XML).doc },
  { id: "geo-recursive", title: "Geo + protocol, whitelisted", tag: "Recursive",
    title_zh: "地理 + 協定,含白名單", tag_zh: "遞迴",
    blurb: "Recursive filter: geo AND (443 or 53) AND NOT whitelist.",
    blurb_zh: "遞迴篩選器:地理 且 (443 或 53) 且 非白名單。",
    make: () => ({
      filters: [{ id: 1, name: "suspicious geo traffic", sessionBase: "no",
        root: { id: nid(), t: "and", children: [
          { id: nid(), t: "or", children: finds("country.iso_code", "==", ["CN","RU"]) },
          { id: nid(), t: "or", children: [
            { id: nid(), t: "find", field: "tcp.port", rel: "==", val: "443" },
            { id: nid(), t: "find", field: "udp.port", rel: "==", val: "53" }] },
          { id: nid(), t: "not", children: [
            { id: nid(), t: "or", children: finds("ip.addr", "==", ["8.8.8.8","168.95.1.1"]) }] },
        ] } }],
      chain: { ports: "P0", tree: { id: nid(), t: "branch", fids: "F1", fidOp: "or", match: mkOut("P1"), notmatch: mkOut("P2") } },
    }) },
];

/* ===================== output (rewrite / tagging) model ===================== */
/* <output id> is a top-level element, referenced from a chain <out> as O1, O2…
   Required <port>, then an unbounded choice of modifiers. This build covers the
   rewrite family (no encapsulation): modify src/dst ip/port/mac, VLAN Q/QinQ,
   stripping, tagging, maxlen. Each modifier is one row {k, val}. */
export const STRIP_TYPES = ["payload","payload2","vlan","mpls","gre","vxlan","gre-erspan","gtp","grism","mpls-in-udp","mpls-in-gre","udpencap"];
export const TAG_TYPES = ["timestamp","gtp","gtp2","l2gre","vxlan","grism"];
export const NVGRE_TYPES = ["eth","ip"];
export const DIR_CATEGORY = ["month","day","hour","minute"];
export const DIR_TYPE = ["pcap","payload"];
export const YN = ["no","yes"];
export const OUT_MODS = [
  { k: "modify_srcip", label: "Modify source IP", kind: "ip", ph: "10.1.1.1", grp: "rewrite",
    attrs: [{ name: "sessionDir", opts: YN, def: "no" }, { name: "nat", opts: YN, def: "no" }] },
  { k: "modify_dstip", label: "Modify destination IP", kind: "ip", ph: "10.1.1.2", grp: "rewrite",
    attrs: [{ name: "sessionDir", opts: YN, def: "no" }] },
  { k: "modify_srcport", label: "Modify source port", kind: "port", ph: "8080", grp: "rewrite" },
  { k: "modify_dstport", label: "Modify destination port", kind: "port", ph: "80", grp: "rewrite" },
  { k: "modify_srcmac", label: "Modify source MAC", kind: "mac", ph: "d8:fe:e3:a4:d3:78", grp: "rewrite" },
  { k: "modify_dstmac", label: "Modify destination MAC", kind: "mac", ph: "d8:fe:e3:a4:d3:78", grp: "rewrite" },
  { k: "modify_swapmac", label: "Swap source/destination MAC", kind: "flag", grp: "rewrite" },
  { k: "modify_src_default_mac", label: "Source MAC = device MAC", kind: "flag", grp: "rewrite" },
  { k: "modify_dstip2nat", label: "Dest IP from NAT table", kind: "flag", grp: "rewrite" },
  { k: "modify_tcp_syn_mss", label: "Rewrite TCP SYN MSS", kind: "int", ph: "1400", grp: "rewrite" },
  { k: "Q", label: "VLAN tag (Q)", kind: "vlanop", ph: "10", grp: "rewrite", defOp: "add" },
  { k: "QinQ", label: "VLAN tag (QinQ)", kind: "vlanop", ph: "20", grp: "rewrite", defOp: "add" },
  { k: "gateway", label: "Gateway (ARP for MAC)", kind: "ip", ph: "192.168.1.1", grp: "rewrite" },
  { k: "stripping", label: "Strip header/tag", kind: "enum", opts: STRIP_TYPES, grp: "rewrite" },
  { k: "tagging", label: "Add tag", kind: "enum", opts: TAG_TYPES, grp: "rewrite" },
  { k: "maxlen", label: "Max packet length", kind: "num", ph: "64", grp: "rewrite" },
  // ARP / ICMP replies
  { k: "arp_reply_target_mac", label: "ARP reply target MAC", kind: "mac", ph: "00:0c:bd:0b:fd:36", grp: "reply" },
  { k: "arp_reply_default_mac", label: "ARP reply with device MAC", kind: "flag", grp: "reply" },
  { k: "icmp_reply", label: "ICMP reply", kind: "flag", grp: "reply" },
  { k: "icmp_reply_fragment_need", label: "Reply ICMP fragmentation-needed", kind: "flag", grp: "reply",
    attrs: [{ name: "mtu", kind: "num", def: "1400", required: true }] },
  // DNS response / redirect
  { k: "dns_response_ipv4", label: "DNS response IPv4", kind: "ip", ph: "1.2.3.4", grp: "redirect",
    attrs: [{ name: "noswapmac", opts: YN, def: "no" }] },
  { k: "dns_response_ipv6", label: "DNS response IPv6", kind: "ipv6", ph: "2001:db8::1", grp: "redirect" },
  { k: "redirect2safeweb", label: "Redirect to a safe website", kind: "str", ph: "http://safe.example", grp: "redirect",
    attrs: [{ name: "noswapmac", opts: YN, def: "no" }, { name: "redirectPort", kind: "str", def: "" }] },
  // Mirror-to-file (dir) group
  { k: "dir", label: "Write to dir", kind: "str", ph: "/data/capture", grp: "mirror",
    attrs: [{ name: "timeout", kind: "num", def: "0" }, { name: "max_split_size", kind: "num", def: "104857600" },
            { name: "category", opts: DIR_CATEGORY, def: "" }, { name: "type", opts: DIR_TYPE, def: "pcap" }] },
  { k: "dip", label: "Mirror to destination IP", kind: "str", ph: "10.0.0.9", grp: "mirror" },
  { k: "sport", label: "Mirror source port", kind: "port", ph: "0", grp: "mirror" },
  { k: "dport", label: "Mirror dest port", kind: "port", ph: "0", grp: "mirror" },
  // VXLAN encapsulation
  { k: "vxlan_sip", label: "VXLAN source IP", kind: "ip", ph: "192.168.1.10", grp: "vxlan" },
  { k: "vxlan_dip", label: "VXLAN dest IP", kind: "ip", ph: "192.168.1.201", grp: "vxlan" },
  { k: "vxlan_sport", label: "VXLAN source port", kind: "port", ph: "4789", grp: "vxlan" },
  { k: "vxlan_dport", label: "VXLAN dest port", kind: "port", ph: "4789", grp: "vxlan" },
  { k: "vxlan_vni", label: "VXLAN VNI", kind: "uint24", ph: "100", grp: "vxlan" },
  // NVGRE encapsulation
  { k: "nvgre_sip", label: "NVGRE source IP", kind: "ip", ph: "192.168.1.10", grp: "nvgre" },
  { k: "nvgre_dip", label: "NVGRE dest IP", kind: "ip", ph: "192.168.1.201", grp: "nvgre" },
  { k: "nvgre_dmac", label: "NVGRE dest MAC", kind: "mac", ph: "00:0c:bd:0b:fd:36", grp: "nvgre" },
  { k: "nvgre_type", label: "NVGRE type", kind: "enum", opts: NVGRE_TYPES, grp: "nvgre" },
];
export const OUT_MOD_INDEX = Object.fromEntries(OUT_MODS.map((m) => [m.k, m]));
/* The firmware knows two: runxml2fc.c matches "replace" and "add" and nothing
   else. A third value would serialise to an attribute it ignores, leaving the
   packet untouched with nothing on screen to say so -- stripping=vlan is the
   mechanism that actually removes a tag. */
export const VLAN_OPS = ["add","replace"];
export const mkOutputMod = (k) => {
  const meta = OUT_MOD_INDEX[k];
  const mod = { id: nid(), k, val: meta?.opts?.[0] ?? "", op: meta?.kind === "vlanop" ? meta.defOp : undefined };
  if (meta?.attrs) { mod.attrs = {}; meta.attrs.forEach((a) => { mod.attrs[a.name] = a.def ?? ""; }); }
  return mod;
};
export const mkOutput = (id) => ({ id, name: "", port: "P1", mods: [], oattrs: {} });

export function serializeOutput(o) {
  const oa = o.oattrs ?? {};
  const attrs = [`id="${o.id}"`, o.name ? `name="${esc(o.name)}"` : null,
    oa.type ? `type="${esc(oa.type)}"` : null,
    oa.mtu ? `mtu="${esc(oa.mtu)}"` : null,
    oa.stl ? `stl="${esc(oa.stl)}"` : null,
    oa.arp_srcip ? `arp_srcip="${esc(oa.arp_srcip)}"` : null,
    (oa.arp_dstip_mac && oa.arp_dstip_mac !== "no") ? `arp_dstip_mac="${esc(oa.arp_dstip_mac)}"` : null,
    oa["data-tag"] ? `data-tag="${esc(oa["data-tag"])}"` : null,
    oa["data-index"] ? `data-index="${esc(oa["data-index"])}"` : null,
    oa.minbps ? `minbps="${esc(oa.minbps)}"` : null,
    oa.maxbps ? `maxbps="${esc(oa.maxbps)}"` : null,
    o.alt ? `alt="${esc(o.alt)}"` : null].filter(Boolean).join(" ");
  const lines = [`<output ${attrs}>`, `  <port>${esc(o.port)}</port>`];
  (o.mods ?? []).forEach((m) => {
    const meta = OUT_MOD_INDEX[m.k];
    if (!meta) { lines.push(`  <${m.k}>${esc(m.val ?? "")}</${m.k}>`); return; }
    const attrStr = (meta.attrs ?? []).map((a) => {
      const v = m.attrs?.[a.name] ?? a.def ?? "";
      if (!a.required && (v === "" || v === a.def)) return null; // omit empties and defaults
      return `${a.name}="${esc(v)}"`;
    }).filter(Boolean).join(" ");
    const sp = attrStr ? " " + attrStr : "";
    if (meta.kind === "flag") lines.push(`  <${m.k}${sp}/>`);
    else if (meta.kind === "vlanop") {
      /* Always write the type. An absent attribute leaves the firmware's
         vlan.type at its memset 0, which is PACKET_TYPE_VLANID_REPLACE
         (common.h:221) -- so omitting it for "add" shipped the opposite of
         what the card showed, overwriting the customer VLAN instead of
         pushing a second tag. */
      const op = m.op || meta.defOp;
      lines.push(`  <${m.k} type="${op}">${esc(m.val)}</${m.k}>`);
    }
    else lines.push(`  <${m.k}${sp}>${esc(m.val)}</${m.k}>`);
  });
  lines.push(`</output>`);
  return lines.join("\n");
}
export function outputProblems(o, out) {
  if (!/^[A-Z][0-9]+$/.test(o.port || "")) out.push({ id: o.id, msg: `port must look like P1`, label: "port" });
  (o.mods ?? []).forEach((m) => {
    const meta = OUT_MOD_INDEX[m.k]; if (!meta) return;
    if (meta.kind === "enum" || meta.kind === "flag") return;
    if (meta.kind === "vlanop") {
      const op = m.op || meta.defOp;
      // a config written before "remove" was dropped still parses; say so
      if (!VLAN_OPS.includes(op)) {
        out.push({ id: m.id, msg: `the firmware has no "${op}" mode -- use Strip header/tag`, label: meta.label });
        return;
      }
      const msg = validate("vlan", m.val);
      if (msg) out.push({ id: m.id, msg, label: meta.label });
      return;
    }
    const msg = validate(meta.kind, m.val);
    if (msg) out.push({ id: m.id, msg, label: meta.label });
  });
  return out;
}

/* ===================== action model ===================== */
/* <action id type> is a top-level element with two forms this build covers:
   • input-packet-process: <port> + stripping/Q/QinQ/tagging/maxlen (acts on
     packets entering a port, like output modifiers but at ingress)
   • linkpairs: <portA>/<portB> — if one link goes down, the other is forced
     down, and vice versa.
   The schema packs these (plus a heartbeat group) into one xs:choice keyed by
   @type. The UI stays stricter than the schema: picking a type shows only that
   form's fields, so you can't mix linkpairs with stripping. */
export const ACT_STRIP_TYPES = ["payload","payload2","vlan","mpls","gre","vxlan","gre-erspan","gtp","grism","mpls-in-udp","mpls-in-gre","udpencap"];
export const ACT_TAG_TYPES = ["grism","timestamp"];
export const ACT_MODS = [
  { k: "stripping", label: "Strip header/tag", kind: "enum", opts: ACT_STRIP_TYPES },
  { k: "Q", label: "VLAN tag (Q)", kind: "vlan", ph: "10" },
  { k: "QinQ", label: "VLAN tag (QinQ)", kind: "vlan", ph: "20" },
  { k: "tagging", label: "Add tag", kind: "enum", opts: ACT_TAG_TYPES },
  { k: "maxlen", label: "Max packet length", kind: "num", ph: "64" },
  { k: "ip", label: "Interface IP", kind: "ip", ph: "192.168.1.1" },
  { k: "gateway", label: "Gateway", kind: "ip", ph: "192.168.1.1" },
  { k: "netmask", label: "Netmask", kind: "ip", ph: "255.255.255.0" },
  { k: "arp_reply_default_mac", label: "ARP reply (default MAC)", kind: "flag" },
  { k: "icmp_reply", label: "ICMP reply", kind: "flag" },
  /* the box's UDP command port, asked {"type":1} at this action's <ip>: ARM64, engine 2.9.69. A MIPS box answers on
     its Xtunnel addresses by itself and ignores the element */
  { k: "udp_command_reply", label: "UDP check-alive reply (3090)", kind: "flag" },
  { k: "icmp_reply_fragment_need", label: "Reply ICMP fragmentation-needed", kind: "mtu", ph: "" },
];
export const ACT_MOD_INDEX = Object.fromEntries(ACT_MODS.map((m) => [m.k, m]));
export const mkActionMod = (k) => ({ id: nid(), k, val: ACT_MOD_INDEX[k]?.opts?.[0] ?? "", mtu: k === "icmp_reply_fragment_need" ? "1440" : undefined });

export const mkAction = (id) => ({ id, name: "", type: "input-packet-process", port: "P0", mods: [], portA: "P1", portB: "P2" });

export function serializeAction(a) {
  const attrs = [`type="${a.type}"`, a.name ? `name="${esc(a.name)}"` : null].filter(Boolean).join(" ");
  const lines = [`<action ${attrs}>`];
  if (a.type === "linkpairs") {
    lines.push(`  <portA>${esc(a.portA)}</portA>`);
    lines.push(`  <portB>${esc(a.portB)}</portB>`);
  } else { // input-packet-process
    lines.push(`  <port>${esc(a.port)}</port>`);
    (a.mods ?? []).forEach((m) => {
      const meta = ACT_MOD_INDEX[m.k];
      if (meta?.kind === "flag") lines.push(`  <${m.k}/>`);
      else if (meta?.kind === "mtu") lines.push(`  <${m.k} mtu="${esc(m.mtu ?? "")}"/>`);
      else lines.push(`  <${m.k}>${esc(m.val)}</${m.k}>`);
    });
  }
  lines.push(`</action>`);
  return lines.join("\n");
}
export function actionProblems(a, out) {
  if (a.type === "linkpairs") {
    if (!/^[A-Z][0-9]+$/.test(a.portA || "")) out.push({ id: a.id, msg: `portA must look like P1`, label: "portA" });
    if (!/^[A-Z][0-9]+$/.test(a.portB || "")) out.push({ id: a.id, msg: `portB must look like P2`, label: "portB" });
  } else {
    if (!/^[A-Z][0-9]+$/.test(a.port || "")) out.push({ id: a.id, msg: `port must look like P0`, label: "port" });
    (a.mods ?? []).forEach((m) => {
      const meta = ACT_MOD_INDEX[m.k]; if (!meta || meta.kind === "enum" || meta.kind === "flag") return;
      if (meta.kind === "mtu") {
        if (!/^\d+$/.test(m.mtu || "")) out.push({ id: m.id, msg: "MTU required", label: meta.label });
        return;
      }
      const msg = validate(meta.kind, m.val);
      if (msg) out.push({ id: m.id, msg, label: meta.label });
    });
  }
  return out;
}

/* ===================== input model =====================
   <input> has two documented forms keyed by @type:
   • replayPcap: play back pcap files from a path or a scanned directory
   • traffic-gen: synthesise packets (protocol, size, src/dest ip & port ranges)
   Both start with <port>, then an unbounded choice of setting elements. The UI
   shows only the fields relevant to the chosen type (like <action>). Fields are
   held in a flat map; only non-empty ones are emitted. */
export const INPUT_PCAP_FIELDS = [
  { k: "filepath", label: "File path", kind: "str", ph: "H1/in/sample.pcap" },
  { k: "scandir", label: "Scan directory", kind: "str", ph: "H1/in", attrs: ["interval", "minbytes", "timeout"] },
  { k: "time", label: "Play count", kind: "num", ph: "1" },
  { k: "speed", label: "Speed", kind: "num", ph: "10000" },
  /* N times the capture's own timing (0.5 = half speed). A speed or an
     interval wins over it; engines before 2.11.32 / 2.9.35 ignore it. */
  { k: "ratio", label: "Speed ratio (×)", kind: "ratio", ph: "1" },
  { k: "msinterval", label: "Interval (ms)", kind: "num", ph: "1" },
  { k: "playedFilesHandle", label: "After replay", kind: "enum", opts: ["", "delete", "move"] },
  { k: "playedFilesMoveTo", label: "Move played to", kind: "str", ph: "H1/in/played" },
];
export const INPUT_GEN_FIELDS = [
  { k: "protocol", label: "Protocol", kind: "enum", opts: ["UDP", "TCP", "ICMP"] },
  { k: "packet_size", label: "Packet size", kind: "num", ph: "1024" },
  { k: "speed", label: "Speed", kind: "num", ph: "10000" },
  { k: "msinterval", label: "Interval (ms)", kind: "num", ph: "1" },
  /* seconds of traffic, then the generator stops until the next reload;
     empty or 0 keeps the old behaviour of running until then */
  { k: "duration", label: "Duration (s)", kind: "num", ph: "unlimited" },
  { k: "payload_text", label: "Payload text", kind: "str", ph: "abcdefg" },
  { k: "packet_data", label: "Packet data (hex)", kind: "str", ph: "000cbd0b…" },
  { k: "src_mac", label: "Source MAC", kind: "mac", ph: "00:0d:48:28:28:56" },
  { k: "dest_mac", label: "Dest MAC", kind: "mac", ph: "00:0d:48:28:28:57" },
  { k: "src_ip", label: "Source IP", kind: "ip", ph: "10.1.0.99" },
  { k: "src_ip_min", label: "Source IP min", kind: "ip", ph: "10.1.0.0" },
  { k: "src_ip_max", label: "Source IP max", kind: "ip", ph: "10.1.0.99" },
  { k: "src_ip_inc", label: "Source IP inc", kind: "int", ph: "5" },
  { k: "src_ip_random", label: "Source IP random", kind: "t1f0", ph: "0" },
  { k: "dest_ip", label: "Dest IP", kind: "ip", ph: "11.1.1.99" },
  { k: "dest_ip_min", label: "Dest IP min", kind: "ip", ph: "11.1.1.0" },
  { k: "dest_ip_max", label: "Dest IP max", kind: "ip", ph: "11.1.2.99" },
  { k: "dest_ip_inc", label: "Dest IP inc", kind: "int", ph: "2" },
  { k: "dest_ip_random", label: "Dest IP random", kind: "t1f0", ph: "0" },
  { k: "src_port", label: "Source port", kind: "port", ph: "1234" },
  { k: "src_port_min", label: "Source port min", kind: "port", ph: "2" },
  { k: "src_port_max", label: "Source port max", kind: "port", ph: "9999" },
  { k: "src_port_inc", label: "Source port inc", kind: "int", ph: "1" },
  { k: "src_port_random", label: "Source port random", kind: "t1f0", ph: "0" },
  { k: "dest_port", label: "Dest port", kind: "port", ph: "2222" },
  { k: "dest_port_min", label: "Dest port min", kind: "port", ph: "0" },
  { k: "dest_port_max", label: "Dest port max", kind: "port", ph: "65535" },
  { k: "dest_port_inc", label: "Dest port inc", kind: "int", ph: "1" },
  { k: "dest_port_random", label: "Dest port random", kind: "t1f0", ph: "0" },
];
export const INPUT_FIELD_INDEX = Object.fromEntries([...INPUT_PCAP_FIELDS, ...INPUT_GEN_FIELDS].map((f) => [f.k, f]));
export const inputFieldsFor = (type) => type === "traffic-gen" ? INPUT_GEN_FIELDS : INPUT_PCAP_FIELDS;
export const mkInput = (id) => ({ id, name: "", alt: "", type: "replayPcap", port: "P0",
  pcapMode: "files", filepaths: [""], fields: { time: "1" }, scanAttrs: {} });

/* The playback settings of a replay input, in the order the XML carries them:
   one list for the serializer and the editor, so a new one shows up in both
   (the editor had its own copy, and <ratio> was written but never shown). */
export const REPLAY_PLAYBACK_KEYS = ["time", "speed", "ratio", "msinterval"];
export function serializeInput(inp) {
  const attrs = [`type="${inp.type}"`,
    inp.name ? `name="${esc(inp.name)}"` : null,
    inp.alt ? `alt="${esc(inp.alt)}"` : null].filter(Boolean).join(" ");
  const lines = [`<input ${attrs}>`, `  <port>${esc(inp.port)}</port>`];
  if (inp.type === "replayPcap") {
    const mode = inp.pcapMode || "files";
    if (mode === "files") {
      (inp.filepaths || []).map((p) => p.trim()).filter(Boolean).forEach((p) => lines.push(`  <filepath>${esc(p)}</filepath>`));
    } else {
      const dir = (inp.fields?.scandir || "").trim();
      if (dir) {
        const a = inp.scanAttrs || {};
        const at = ["interval", "minbytes", "timeout"].filter((k) => a[k] != null && a[k] !== "").map((k) => ` ${k}="${esc(a[k])}"`).join("");
        lines.push(`  <scandir${at}>${esc(dir)}</scandir>`);
      }
    }
    // shared playback fields
    REPLAY_PLAYBACK_KEYS.forEach((k) => { const v = inp.fields?.[k]; if (v != null && v !== "") lines.push(`  <${k}>${esc(v)}</${k}>`); });
    /* Both modes: input_flush writes playedFilesHandle into the I line whatever
       the source is (runxml2fc.c:124) and main.c applies it once the replay
       count reaches zero, so keeping it for scandir only silently dropped the
       setting from a filepath input on the next submit. */
    {
      const h = inp.fields?.playedFilesHandle;
      if (h) lines.push(`  <playedFilesHandle>${esc(h)}</playedFilesHandle>`);
      if (h === "move") { const mv = inp.fields?.playedFilesMoveTo; if (mv) lines.push(`  <playedFilesMoveTo>${esc(mv)}</playedFilesMoveTo>`); }
    }
    lines.push(`</input>`);
    return lines.join("\n");
  }
  inputFieldsFor(inp.type).forEach((f) => {
    const v = inp.fields?.[f.k];
    if (v == null || v === "") return;
    lines.push(`  <${f.k}>${esc(v)}</${f.k}>`);
  });
  lines.push(`</input>`);
  return lines.join("\n");
}
export function inputProblems(inp, out) {
  if (!/^[A-Z][0-9]+$/.test(inp.port || "")) out.push({ id: inp.id, msg: `port must look like P0`, label: "port" });
  if (inp.type === "replayPcap") {
    const mode = inp.pcapMode || "files";
    if (mode === "files") {
      const paths = (inp.filepaths || []).map((p) => p.trim()).filter(Boolean);
      if (!paths.length) out.push({ id: inp.id + ":src", msg: "add at least one file path", label: "source" });
      if ((inp.filepaths || []).length > 100) out.push({ id: inp.id + ":src", msg: "at most 100 file paths", label: "source" });
    } else if (!(inp.fields?.scandir || "").trim()) {
      out.push({ id: inp.id + ":src", msg: "needs a scan directory", label: "source" });
    }
  }
  inputFieldsFor(inp.type).forEach((f) => {
    const v = inp.fields?.[f.k]; if (v == null || v === "") return;
    if (f.kind === "enum" || f.kind === "str") return;
    const vk = f.kind === "t1f0" ? "bit" : f.kind === "int" ? "num" : f.kind;
    const msg = validate(vk, v);
    if (msg) out.push({ id: inp.id + ":" + f.k, msg, label: f.label });
  });
  return out;
}

/* ===================== whole-document serialiser ===================== */
/* ===================== XML comments on items =====================
   A comment on the line above a <filter>, <input>, <output>, <action> or <chain>
   rides on the item as `_comment`, the comment's inner text verbatim, so a
   configuration that came in with comments goes out byte for byte. The editors
   show and take the text without the padding; a text the user typed is wrapped
   in single spaces and made legal: "--" may not appear inside a comment, so it
   becomes "- -", which is also what stops a typed "-->" from closing it. */
export function xmlCommentText(c) {
  return String(c ?? "").trim();
}
export function xmlCommentFromText(text) {
  const t = String(text ?? "").replace(/-{2,}/g, (m) => m.split("").join(" ")).trim();
  return t ? ` ${t} ` : null;
}

export function serializeRun(doc) {
  const parts = [];
  // re-emit an element's attached comment (if any) on its own line before it
  const withComment = (item, xml) => {
    const indented = xml.split("\n").map((l) => "  " + l).join("\n");
    // the comments above the element, each on a line of its own: the earlier
    // ones (`_comments` -- a module instance's bare marker may be among them)
    // and then the element's own (`_comment`); one comment holding them all
    // would break a marker a module finds its instance by
    const lines = (item && Array.isArray(item._comments)) ? item._comments.map((c) => `  <!--${c}-->`) : [];
    if (item && item._comment != null) lines.push(`  <!--${item._comment}-->`);
    lines.push(indented);
    return lines.join("\n");
  };
  doc.filters.forEach((f) => parts.push(withComment(f, serializeFilter(f))));
  (doc.inputs ?? []).forEach((inp) => parts.push(withComment(inp, serializeInput(inp))));
  (doc.outputs ?? []).forEach((o) => parts.push(withComment(o, serializeOutput(o))));
  (doc.actions ?? []).forEach((a) => parts.push(withComment(a, serializeAction(a))));
  // a chain's table kept as typed (2.375.0), its own line above the chain's comments
  (doc.chains ?? []).forEach((c) => { const m = aclMarkOf(c); parts.push((m ? `  <!--${m}-->\n` : "") + withComment(c, serializeChain(c))); });
  // the comments after the last element: a module instance that writes no
  // element (the ACL module with no chain) keeps its marker there
  (doc._trailing ?? []).forEach((c) => parts.push(`  <!--${c}-->`));
  return `<run>\n${parts.join("\n")}\n</run>`;
}

/* ===================== XML → model parser =====================
   The inverse of serializeRun: takes a <run> string and rebuilds the
   editable document. Mirrors each serializer exactly. Throws on malformed
   XML or an unexpected shape so the caller can surface a clear message
   rather than loading a half-parsed, misleading model. */
/* Give every item a unique positive id, keeping the ones that already are. */
function renumber(list) {
  const taken = new Set();
  (list ?? []).forEach((it) => {
    const id = Number(it?.id);
    if (Number.isInteger(id) && id > 0 && !taken.has(id)) taken.add(id);
  });
  let next = 1;
  (list ?? []).forEach((it) => {
    if (!it) return;
    const id = Number(it.id);
    if (Number.isInteger(id) && id > 0 && taken.has(id) && !it._renumbered) {
      taken.delete(id);          // first claimant keeps it; a later duplicate does not
      it.id = id;
      it._renumbered = true;
      return;
    }
    while (taken.has(next)) next++;
    it.id = next;
    it._renumbered = true;
    taken.add(next);
  });
  (list ?? []).forEach((it) => { if (it) delete it._renumbered; });
  return list;
}

export function parseRun(xmlText) {
  const dom = parseXml(xmlText);
  const perr = dom.querySelector("parsererror");
  if (perr) throw new Error("XML is not well-formed");
  const run = dom.querySelector("run");
  if (!run) throw new Error("no <run> element found");
  const elemChildren = (el) => [...el.children];
  const warnings = [];

  // --- filter criterion (recursive) ---
  function parseCriterion(el) {
    const tag = el.tagName;
    if (tag === "find" || tag === "f") {
      // <f n=… r=… c=…/> is shorthand for <find name=… relation=… content=…/>
      const field = el.getAttribute("name") ?? el.getAttribute("n") ?? "ip.addr";
      const rel = el.getAttribute("relation") ?? el.getAttribute("r") ?? "==";
      const val = el.getAttribute("content") ?? el.getAttribute("c") ?? "";
      if (!FIELD_INDEX[field]) warnings.push(`unknown find field "${field}"`);
      const kind = FIELD_INDEX[field]?.kind ?? "str";
      const node = { id: nid(), t: "find", field, rel: rel || "==", val: kind === "exists" ? "" : val };
      /* <find id="N"> is the condition's own number, optional (run.xsd): the engine
         hands it to the matched-packet syslog (`find_id=`, when the target has that
         subtype on) and the DNS log as the entry that matched. The Studio dropped it
         until 2.451.0, so every submit from the page took a list's ids away. Kept
         verbatim: a value the engine cannot take is flagged, not rewritten. */
      const fidAttr = el.getAttribute("id");
      if (fidAttr != null && fidAttr.trim() !== "") node.findId = fidAttr.trim();
      return node;
    }
    if (tag === "or" || tag === "and" || tag === "not") {
      // a comment rides on the condition below it; the ones after the last stay as the group's `_tail`
      const children = [];
      let pend = [];
      [...el.childNodes].forEach((n) => {
        if (n.nodeType === 8) { pend.push(n.nodeValue); return; }
        if (n.nodeType !== 1) return;
        const c = parseCriterion(n);
        if (pend.length) { c._comments = pend; pend = []; }
        children.push(c);
      });
      const g = { id: nid(), t: tag, children };
      if (pend.length) g._tail = pend;
      return g;
    }
    warnings.push(`unexpected element <${tag}> in filter`);
    return { id: nid(), t: "or", children: [] };
  }
  function parseFilter(el) {
    const id = +(el.getAttribute("id") || 0);
    const name = el.getAttribute("name") || "";
    const alt = el.getAttribute("alt") || "";
    const sessionBase = el.getAttribute("sessionBase") || "no";
    const matchedlog = el.getAttribute("matchedlog") === "yes" ? "yes" : "no";
    const blockifempty = el.getAttribute("blockifempty") === "yes" ? "yes" : "no";
    const fattrs = {};
    ["masking","maxPackets","tuple5_live_hashtable_size","start","position","within","mpslog"].forEach((a) => {
      const v = el.getAttribute(a); if (v != null) fattrs[a] = v;
    });
    const kids = elemChildren(el);
    const first = kids[0];
    // comments inside <filter> above and below its condition tree
    const head = [], foot = [];
    let root;
    if (kids.length && kids.every((k) => k.tagName === "find" || k.tagName === "f")) {
      // finds straight inside <filter>, with no group: the engine ORs them (a filter's
      // conjunction starts as OR, fc.c), while run.xsd wants one group -- so they become
      // one <or>, written back as such. pywww's blank-module placeholder was written so
      // before 1.50.64 / 1.48.72, and kept as it was it made the Export tab's XML editing
      // refuse every edit of the file; a second bare find used to be dropped altogether.
      const children = [];
      let pend = [];
      [...el.childNodes].forEach((n) => {
        if (n.nodeType === 8) { pend.push(n.nodeValue); return; }
        if (n.nodeType !== 1) return;
        const c = parseCriterion(n);
        if (pend.length) { if (children.length) c._comments = pend; else head.push(...pend); pend = []; }
        children.push(c);
      });
      foot.push(...pend);
      root = { id: nid(), t: "or", children };
    } else {
      root = first ? parseCriterion(first) : { id: nid(), t: "or", children: [] };
      let seen = false;
      [...el.childNodes].forEach((n) => {
        if (n.nodeType === 1) { if (n === first) seen = true; return; }
        if (n.nodeType === 8) (seen ? foot : head).push(n.nodeValue);
      });
    }
    // name and alt are both free-text labels; we surface one "name" field but
    // remember which attribute the label came from so we write it back the same way.
    const labelAttr = name ? "name" : alt ? "alt" : "name";
    const f = { id, name, alt, labelAttr, sessionBase, matchedlog, blockifempty, fattrs, root };
    if (head.length) f._head = head;
    if (foot.length) f._foot = foot;
    return f;
  }

  // --- output ---
  function parseOutput(el) {
    const id = +(el.getAttribute("id") || 0);
    const name = el.getAttribute("name") || "";
    const alt = el.getAttribute("alt") || "";
    // output-level attributes
    const oattrs = {};
    ["type","mtu","stl","arp_srcip","arp_dstip_mac","data-tag","data-index","minbps","maxbps"].forEach((a) => {
      const v = el.getAttribute(a); if (v != null) oattrs[a] = v;
    });
    let port = "P1";
    const mods = [];
    elemChildren(el).forEach((c) => {
      const k = c.tagName;
      if (k === "port") { port = c.textContent.trim(); return; }
      const meta = OUT_MOD_INDEX[k];
      if (!meta) { warnings.push(`unknown output modifier <${k}>`); return; }
      if (meta.kind === "vlanop") {
        // no type attribute on the wire means the firmware's default, which is
        // replace -- the same rule the serialiser above now writes explicitly
        mods.push({ id: nid(), k, val: c.textContent.trim(),
          op: c.getAttribute("type") || (meta.kind === "vlanop" ? "replace" : meta.defOp) });
      } else {
        const mod = { id: nid(), k, val: c.textContent.trim() };
        if (meta.attrs) { mod.attrs = {}; meta.attrs.forEach((a) => { const v = c.getAttribute(a.name); mod.attrs[a.name] = v != null ? v : (a.def ?? ""); }); }
        mods.push(mod);
      }
    });
    const labelAttr = name ? "name" : alt ? "alt" : "name";
    return { id, name, alt, labelAttr, port, mods, oattrs };
  }

  // --- input ---
  function parseInput(el) {
    const id = +(el.getAttribute("id") || 0);
    const type = el.getAttribute("type") || "replayPcap";
    const name = el.getAttribute("name") || "";
    const alt = el.getAttribute("alt") || "";
    const inp = { id, name, alt, labelAttr: name ? "name" : alt ? "alt" : "name", type, port: "P0", pcapMode: "files", filepaths: [], fields: {}, scanAttrs: {} };
    elemChildren(el).forEach((c) => {
      const k = c.tagName;
      if (k === "port") { inp.port = c.textContent.trim(); return; }
      if (k === "filepath") { inp.filepaths.push(c.textContent.trim()); return; }
      if (k === "scandir") {
        inp.pcapMode = "scandir";
        inp.fields.scandir = c.textContent.trim();
        ["interval", "minbytes", "timeout"].forEach((a) => { const av = c.getAttribute(a); if (av != null) inp.scanAttrs[a] = av; });
        return;
      }
      if (!INPUT_FIELD_INDEX[k]) { warnings.push(`unknown input element <${k}>`); return; }
      inp.fields[k] = c.textContent.trim();
    });
    // decide the pcap mode: scandir present → scandir; else files
    if (inp.fields.scandir) inp.pcapMode = "scandir";
    else { inp.pcapMode = "files"; if (!inp.filepaths.length) inp.filepaths = [""]; }
    return inp;
  }

  // --- action ---
  function parseAction(el) {
    const id = +(el.getAttribute("id") || 0);
    const type = el.getAttribute("type") || "input-packet-process";
    const name = el.getAttribute("name") || "";
    const a = { id, name, type, port: "P0", mods: [], portA: "P1", portB: "P2" };
    if (type === "linkpairs") {
      elemChildren(el).forEach((c) => {
        if (c.tagName === "portA") a.portA = c.textContent.trim();
        if (c.tagName === "portB") a.portB = c.textContent.trim();
      });
    } else {
      elemChildren(el).forEach((c) => {
        const k = c.tagName;
        if (k === "port") { a.port = c.textContent.trim(); return; }
        const meta = ACT_MOD_INDEX[k];
        if (!meta) { warnings.push(`unknown action element <${k}>`); return; }
        if (meta.kind === "flag") a.mods.push({ id: nid(), k });
        else if (meta.kind === "mtu") a.mods.push({ id: nid(), k, mtu: c.getAttribute("mtu") || "" });
        else a.mods.push({ id: nid(), k, val: c.textContent.trim() });
      });
    }
    return a;
  }

  // --- chain (decision tree) ---
  // Reads <in>, then a sequence of <fid>/<out>/<next> back into the
  // branch/out/unset node shape. A <fid> with a following <out> or <next>
  // for match, and a <next type="notmatch"> for the other side.
  function parseVlan(el, obj) {
    const vt = el.getAttribute("vlantype");
    if (vt) { obj.vlantype = vt; const vid = el.getAttribute("vlanid"); if (vid != null) obj.vlanid = vid; }
    return obj;
  }
  function parseOutNode(el) {
    const n = { id: nid(), t: "out", ports: el.textContent.trim(),
      mode: el.getAttribute("type") === "loadBalance" ? "loadBalance" : "duplicate",
      lb: el.getAttribute("lbtype") || "5thash" };
    return parseVlan(el, n);
  }
  /* A comment beside a step is the only human label the hand-written files
     carry (`<fid>F3</fid><!-- LACP, ARP or VRRP --><out>O102</out>`), so a
     chain's body is walked by raw child nodes: the comment right after a
     <fid> -- or, failing that, right before it -- rides on the branch as
     `fidNote`, the one before a bare <out> on the out node as `note`, both
     only when there is one. The Overview's rules table shows them. Since
     2.354.0 every comment of the body is also kept by position (`_cBefore`,
     `_cMatch`, `_cNot`, `_cEnd`, see serializeChain), which is what the
     serialiser writes back; fidNote and note are for the table alone. */
  const skipBlank = (n) => n.nodeType === 3 && !String(n.nodeValue || "").trim();
  const commentAt = (nodes, i, dir) => {
    for (let j = i + dir; j >= 0 && j < nodes.length; j += dir) {
      const n = nodes[j];
      if (n.nodeType === 8) return String(n.nodeValue || "").trim();
      if (!skipBlank(n)) return "";
    }
    return "";
  };
  /* The comments of a block by the element they stand above, for the elements
     the model keeps (`slots`: element -> key); a comment above an element the
     model drops goes on to the next kept one, and the ones after the last kept
     element come back as the block's end. */
  function placeComments(nodes, target, slots) {
    let pend = [];
    nodes.forEach((n) => {
      if (n.nodeType === 8) { pend.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !slots.has(n) || !pend.length) return;
      target[slots.get(n)] = pend; pend = [];
    });
    if (pend.length) target._cEnd = pend;
  }
  // parse the body of a <chain> or <next> (its child nodes, <in> left out) into a node
  function parseBody(parent) { return parseBodyNodes([...parent.childNodes]); }
  function parseBodyNodes(nodes) {
    const els = nodes.filter((n) => n.nodeType === 1 && n.tagName !== "in");
    if (!els.length) return mkUnset();
    const fidEl = els.find((e) => e.tagName === "fid");
    if (!fidEl) {
      // no fid → a bare <out> terminal
      const outEl = els.find((e) => e.tagName === "out");
      if (!outEl) return mkUnset();
      const o = parseOutNode(outEl);
      const c = commentAt(nodes, nodes.indexOf(outEl), -1);
      if (c) o.note = c;
      placeComments(nodes, o, new Map([[outEl, "_cBefore"]]));
      return o;
    }
    const node = { id: nid(), t: "branch", fids: fidEl.textContent.trim(), fidOp: fidEl.getAttribute("type") || "or",
      fidAlt: fidEl.getAttribute("alt") || "",
      match: mkUnset(), notmatch: mkUnset() };
    const fi = nodes.indexOf(fidEl);
    const fidNote = commentAt(nodes, fi, 1) || commentAt(nodes, fi, -1);
    if (fidNote) node.fidNote = fidNote;
    // walk siblings after the fid: first <out> or plain <next> = match; <next type="notmatch"> = notmatch
    const after = els.slice(els.indexOf(fidEl) + 1);
    let matchEl = null, notEl = null;
    after.forEach((e) => {
      if (e.tagName === "out") { node.match = parseOutNode(e); matchEl = e; }
      else if (e.tagName === "next") {
        const isNot = e.getAttribute("type") === "notmatch";
        const inner = parseBody(e);
        if (isNot) { node.notmatch = inner; notEl = e; } else { node.match = inner; matchEl = e; }
      }
    });
    const slots = new Map([[fidEl, "_cBefore"]]);
    if (matchEl) slots.set(matchEl, "_cMatch");
    if (notEl) slots.set(notEl, "_cNot");
    placeComments(nodes, node, slots);
    return node;
  }
  function parseChain(el) {
    const inEl = elemChildren(el).find((c) => c.tagName === "in");
    const ports = inEl ? inEl.textContent.trim() : "P0";
    const chain = { cid: nid(), ports, tree: null };
    if (inEl) { const iv = {}; parseVlan(inEl, iv); if (iv.vlantype) chain.inVlan = iv; }
    // comments above <in> are the chain's own (`_cHead`); the body starts after it
    const nodes = [...el.childNodes];
    const at = inEl ? nodes.indexOf(inEl) : -1;
    const head = nodes.slice(0, at + 1).filter((n) => n.nodeType === 8).map((n) => n.nodeValue);
    if (head.length) chain._cHead = head;
    const rest = nodes.slice(at + 1);
    chain.tree = parseBodyNodes(rest);
    if (isUnset(chain.tree)) {
      const tail = rest.filter((n) => n.nodeType === 8).map((n) => n.nodeValue);
      if (tail.length) chain._cTail = tail;
    }
    return chain;
  }

  const filters = [], outputs = [], actions = [], chains = [], inputs = [];
  // Walk raw child nodes so we can capture comments that precede a top-level
  // element and attach them to that element as `_comment` (round-tripped on output).
  let pendingComment = [];
  [...run.childNodes].forEach((node) => {
    if (node.nodeType === 8) { // Comment node
      pendingComment.push(node.nodeValue);
      return;
    }
    if (node.nodeType !== 1) return; // ignore text/whitespace
    const el = node;
    // the last comment above the element is its own; earlier ones ride along
    // as `_comments`, written back as separate lines (a module's bare marker
    // sits above the next element's own marker)
    const comment = pendingComment.length ? pendingComment[pendingComment.length - 1] : null;
    const earlier = pendingComment.length > 1 ? pendingComment.slice(0, -1) : null;
    pendingComment = [];
    let parsed = null;
    switch (el.tagName) {
      case "filter": parsed = parseFilter(el); filters.push(parsed); break;
      case "input": parsed = parseInput(el); inputs.push(parsed); break;
      case "output": parsed = parseOutput(el); outputs.push(parsed); break;
      case "action": parsed = parseAction(el); actions.push(parsed); break;
      case "chain": parsed = parseChain(el); chains.push(parsed); break;
      default: warnings.push(`unexpected top-level <${el.tagName}>`);
    }
    if (parsed && comment != null) parsed._comment = comment;
    if (parsed && earlier) parsed._comments = earlier;
  });
  // A parser must not invent content. Loading a device config that has no
  // <chain> once produced a default P0→F1→P1 here, which serialised straight
  // back out on the next Export/Submit and silently added forwarding the device
  // never had. Both tabs render their own empty state, so return what the XML
  // actually said and let the UI offer the "+ New" button.
  /* Ids are how the editor tells two items apart -- which one an edit patches,
     which one delete removes, which React key a row gets, which entry the
     change diff looks up. <input> and <action> deliberately carry no id on the
     wire (the firmware does not need one), and a hand-written config can leave
     one off anywhere, so anything that arrives without a unique id gets one
     here. Ids the XML did give are kept, so a device round trip does not
     renumber what the user is looking at. */
  [filters, inputs, outputs, actions, chains].forEach(renumber);
  const doc = { filters, inputs, outputs, actions, chains };
  // comments after the last element (a module instance with no element keeps
  // its marker there) go back where they were
  if (pendingComment.length) doc._trailing = pendingComment;
  liftAclMarks(doc);
  return { doc, warnings };
}

/* A device that was never configured has no run.xml at all — the web server
   answers 404 — and one whose configuration was cleared serves an empty body or
   a bare <run></run>. None of those is an error, and none of them should leave
   the previous document on screen: that is the starter template on a fresh page,
   which would then be what Export and Submit act on. All three mean the same
   thing, so say so once, here, and let the caller render an empty document.

   `empty` is also true for a well-formed <run> that simply holds nothing, so the
   UI can tell "the device has no configuration" apart from "loaded 12 filters". */
export function parseRunOrEmpty(text) {
  const blank = { filters: [], inputs: [], outputs: [], actions: [], chains: [] };
  if (!String(text ?? "").trim())
    return { doc: blank, warnings: [], empty: true };
  const parsed = parseRun(text);
  const d = parsed.doc;
  const empty = ["filters", "inputs", "outputs", "actions", "chains"]
    .every((k) => (d[k]?.length ?? 0) === 0);
  return { ...parsed, empty };
}

/* ===================== XML formatter (pure text re-indent) =====================
   Beautifies XML by recomputing indentation from tag open/close, WITHOUT
   parsing into the model — so every element is preserved, including ones the
   tool doesn't recognise. Requires well-formed tag nesting; throws otherwise
   so the caller can leave the user's text untouched and show a message. */
export function formatXml(xml, indentUnit = "  ") {
  // normalise: put each tag on its own line, collapse whitespace between tags
  const normalized = xml
    .replace(/\r\n?/g, "\n")
    .replace(/>\s*</g, ">\n<")   // break between adjacent tags
    .trim();
  const rawLines = normalized.split("\n").map((l) => l.trim()).filter((l) => l.length);

  let depth = 0;
  const out = [];
  for (const line of rawLines) {
    const isClose = /^<\//.test(line);
    const isSelfClose = /\/>\s*$/.test(line);
    const isDecl = /^<[?!]/.test(line);                 // <?xml ...?>, <!-- -->
    // a line that opens and closes on itself: <tag ...>text</tag>
    const isComplete = /^<([\w:-]+)(\s[^>]*)?>.*<\/\1>\s*$/.test(line);
    const opensBlock = /^<[\w:-]/.test(line) && !isClose && !isSelfClose && !isDecl && !isComplete;

    if (isClose) depth = Math.max(0, depth - 1);
    out.push(indentUnit.repeat(depth) + line);
    if (opensBlock) depth += 1;
  }
  if (depth !== 0) throw new Error("tags aren't balanced");
  return out.join("\n");
}

export function tmplText(tpl, field, lang) {
  if (lang === "zh-TW" && tpl[field + "_zh"]) return tpl[field + "_zh"];
  return tpl[field] || "";
}

/* ============================================================
   System status tab — device health from get_system_status
   ============================================================ */
// Parse the uname string into a friendly host + kernel summary.
export function parseUname(uname) {
  const parts = String(uname || "").split(/\s+/);
  // "Linux GRISM-HL1 5.15.72-... #1 SMP ... aarch64"
  return { host: parts[1] || "", kernel: parts[2] || "", arch: parts[parts.length - 1] || "" };
}
// Bytes (KB units from the API) → human string. mem_usage/disk are in KB.
export function fmtKB(kb) {
  const n = Number(kb) || 0;
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " GB";
  if (n >= 1024) return (n / 1024).toFixed(0) + " MB";
  return n + " KB";
}
export function pct(used, total) { const t = Number(total) || 0; return t ? Math.min(100, Math.round((Number(used) / t) * 100)) : 0; }
// Format a duration in seconds as "1y 2d 3h 4m 5s", dropping leading zero units.
export function fmtUptime(sec) {
  let s = Math.max(0, Math.floor(Number(sec) || 0));
  const y = Math.floor(s / 31536000); s -= y * 31536000;
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const parts = [];
  if (y) parts.push(y + "y");
  if (d || y) parts.push(d + "d");
  if (h || d || y) parts.push(h + "h");
  if (m || h || d || y) parts.push(m + "m");
  parts.push(s + "s");
  return parts.join(" ");
}
// Summarise the raw status JSON into display-ready pieces (pure → testable).
export function summarizeStatus(s) {
  if (!s) return null;
  const u = parseUname(s.uname);
  // cpu_usage is [average, cpu0, cpu1, ...] (pywww system_status.py): the first is not a core.
  const usage = Array.isArray(s.cpu_usage) ? s.cpu_usage.map((v) => Number(v) || 0) : [];
  const cpuOverall = usage[0] || 0, cpu = usage.slice(1);
  // mem_usage is [total, free] in KB — used is the difference, not the second value.
  const mem = Array.isArray(s.mem_usage) ? s.mem_usage : [0, 0];
  const memTotal = Number(mem[0]) || 0, memFree = Number(mem[1]) || 0;
  const memUsed = Math.max(0, memTotal - memFree);
  const disks = (Array.isArray(s.disk_usage) ? s.disk_usage : []).map((d) => ({
    dev: d[0], mount: d[1], total: Number(d[2]) || 0, used: Number(d[3]) || 0, avail: Number(d[4]) || 0,
    pctText: String(d[5] || "").replace(/%+/g, "%"), pct: pct(d[3], d[2]),
  }));
  const procs = (Array.isArray(s.process) ? s.process : []).map((p) => ({
    name: p[0], pid: p[1], core: p[2], state: p[3], rss: p[4], cpu: Number(p[5]) || 0,
  })).sort((a, b) => b.cpu - a.cpu);
  const temps = s.Temperature && typeof s.Temperature === "object" ? Object.entries(s.Temperature) : [];
  const fans = Array.isArray(s.Fan) ? s.Fan : [];
  const psus = Array.isArray(s.Rpsu) ? s.Rpsu : [];
  return { u, datetime: s.datetime, uptime: s.uptime_s != null ? fmtUptime(s.uptime_s) : s.uptime, loadavg: s.loadavg,
    cpu, cpuOverall, memTotal, memUsed, memFree, memPct: pct(memUsed, memTotal), disks, procs, temps, fans, psus };
}

/* Memory that is spoken for the moment grism starts and is never going to come
   back: the hugepages reserved for DPDK, and the flow tables it allocates.

   Both are part of what the status page calls used, and neither says anything
   about how the device is coping -- a box that reserves 8GB of hugepages and
   4GB of flow tables out of 16GB reads as 87% used while it is idle. Taking
   them off both sides answers the question the number is there for: how much
   of what is left is in use.

   The flow tables only count where they came from the OS: on MIPS they are
   allocated from bootmem, reserved before Linux boots, so they are not in
   MemTotal and subtracting them would remove memory it never counted. The
   firmware says which, in memory.in_os_total.

   Sizes are in KB throughout, as the status page has them. */
export function fixedMemory(status, stats, args) {
  const mem = stats?.memory ?? null;
  const hugepages = parseSize(args?.hugepagesSetupSize) / 1024;      // bytes → KB
  const inOs = mem ? Number(mem.in_os_total) === 1 : false;
  const tables = mem ? (Number(mem.flow) || 0) + (Number(mem.flowv6) || 0) + (Number(mem.dedup) || 0) : 0;
  const tablesKB = tables / 1024;
  const total = Number(status?.memTotal) || 0;
  const used = Number(status?.memUsed) || 0;
  // only what the OS actually counted may come off its total
  const fixed = Math.min(total, hugepages + (inOs ? tablesKB : 0));
  const restTotal = Math.max(0, total - fixed);
  const restUsed = Math.max(0, used - fixed);
  return {
    hugepages, tables: tablesKB, tablesInOs: inOs,
    flow: mem ? (Number(mem.flow) || 0) / 1024 : 0,
    flowv6: mem ? (Number(mem.flowv6) || 0) / 1024 : 0,
    dedup: mem ? (Number(mem.dedup) || 0) / 1024 : 0,
    fixed, restTotal, restUsed,
    restPct: pct(restUsed, restTotal),
    /* Only worth showing where something can actually come off the total. On
       MIPS nothing can -- no hugepages, and the tables are bootmem, outside
       the total already -- so the card stays the plain one it has always
       been rather than listing figures it cannot act on. */
    known: fixed > 0,
  };
}

/* "8G", "512M", "1024" (bytes) as bytes. The configuration writes the
   hugepage reservation the way the DPDK tools take it. */
export function parseSize(v) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([KMGT]?)B?\s*$/i.exec(String(v ?? ""));
  if (!m) return 0;
  const mult = { "": 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 }[m[2].toUpperCase()];
  return Math.round(Number(m[1]) * mult);
}


export const IFCFG_FIELDS = ["enable", "ip", "name", "eth", "netmask", "gateway", "garp_interval", "bypassfilter"];
/* What the page actually sets. garp_interval and bypassfilter are read (they
   are part of the section) but never shown and never edited here, so writing
   them back would replace whatever they hold with whatever this page last
   happened to read -- stale if they were changed elsewhere since, and empty if
   the value was whitespace, which trim() turns into nothing. A configSet that
   omits them leaves them exactly as they are. */
export const IFCFG_WRITE_FIELDS = IFCFG_FIELDS.filter((k) => k !== "garp_interval" && k !== "bypassfilter");
// Pull the management ifcfgs sections out of a parsed config document. Returns an
// array of { role, fields{} } for each <ifcfgs><find role="management*">.
export function parseMgmtIfaces(xmlText) {
  try {
    const dom = parseXml(xmlText);
    if (dom.querySelector("parsererror")) return [];
    const finds = [...dom.querySelectorAll("ifcfgs > find")].filter((f) => /^management/.test(f.getAttribute("role") || ""));
    return finds.map((f) => {
      const fields = {};
      IFCFG_FIELDS.forEach((k) => { const el = f.querySelector(":scope > " + k); fields[k] = el ? el.textContent.trim() : ""; });
      return { role: f.getAttribute("role"), fields };
    });
  } catch { return []; }
}
/* Xtunnel interfaces (2.356.0): the ifcfgs of role ft, ft1 .. ft7 -- an address on a
   data port that the MIPS engine answers ARP for and takes tunnelled traffic on
   (UDP 3060/3070 encapsulation, VXLAN 4789), and the source address of a log
   sent out of that port. The 6.5 console set them on its Xtunnel page; the Studio
   never had one, so a box updated from 6.5 kept them working with no way to
   change them. The dpdk engine does not use them and its configs carry none. */
export function parseXtunnelIfaces(xmlText) {
  try {
    const dom = parseXml(xmlText);
    if (dom.querySelector("parsererror")) return [];
    const finds = [...dom.querySelectorAll("ifcfgs > find")].filter((f) => /^ft\d*$/.test(f.getAttribute("role") || ""));
    return finds.map((f) => {
      const fields = {};
      ["enable", "ip", "name", "netmask", "gateway"].forEach((k) => { const el = f.querySelector(":scope > " + k); fields[k] = el ? el.textContent.trim() : ""; });
      return { role: f.getAttribute("role"), fields };
    });
  } catch { return []; }
}
export const isIPv4 = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(s ?? "").trim()) && String(s).trim().split(".").every((n) => Number(n) <= 255);
/* What stops an Xtunnel row from being applied: an enabled one needs a port and an
   address; any address given must be one. Keys of i18n. */
export function xtunnelProblems(row) {
  const f = row.fields, on = /^true$/i.test(f.enable), out = [];
  if (on && !f.name) out.push("set.xtNoPort");
  if (on && !f.ip) out.push("set.xtNoIp");
  if (f.ip && !isIPv4(f.ip)) out.push("set.xtBadIp");
  if (f.netmask && !isIPv4(f.netmask)) out.push("set.xtBadMask");
  if (f.gateway && !isIPv4(f.gateway)) out.push("set.xtBadGw");
  return out;
}
/* The rows that changed, as the 6.5 console sent them: one <find> each. An empty
   address or mask is left out -- an emptied element changes nothing on the device
   -- while an emptied gateway is "no gateway" (the device writes it for the exact
   role). The device matches a role by substring, "ft" being part of "ft1": a value
   goes to the first entry that matches, which is the role itself in every shipped
   file (ft before ft1). */
export function buildXtunnelConfigSet(rows) {
  const esc = (s) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const finds = rows.map((r) => {
    const f = r.fields;
    const parts = [`<enable>${/^true$/i.test(f.enable) ? "true" : "false"}</enable>`];
    if (f.name) parts.push(`<name>${esc(f.name)}</name>`);
    if (f.ip) parts.push(`<ip>${esc(f.ip)}</ip>`);
    if (f.netmask) parts.push(`<netmask>${esc(f.netmask)}</netmask>`);
    parts.push(`<gateway>${esc(f.gateway)}</gateway>`);
    return `        <find role="${esc(r.role)}">${parts.join("")}</find>`;
  }).join("\n");
  return `<configSet reboot="no">\n    <ifcfgs>\n${finds}\n    </ifcfgs>\n</configSet>`;
}
// Build the minimal <configSet> holding just one management ifcfgs section.
export function buildMgmtConfigSet(iface) {
  const esc = (s) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const lines = IFCFG_WRITE_FIELDS.map((k) => `            <${k}>${esc(iface.fields[k])}</${k}>`).join("\n");
  return `<configSet reboot="no">\n    <ifcfgs>\n        <find role="${esc(iface.role)}">\n${lines}\n        </find>\n    </ifcfgs>\n</configSet>`;
}


export function fmtNum(n) {
  const v = Number(n) || 0;
  if (v >= 1e12) return (v / 1e12).toFixed(2) + "T";
  if (v >= 1e9) return (v / 1e9).toFixed(2) + "G";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(2) + "K";
  return String(v);
}
// Link speed (Mbps from the API) as an integer with unit: 100000 → "100 Gbps".
export function fmtSpeed(mbps) {
  const v = Number(mbps) || 0;
  if (v >= 1000 && v % 1000 === 0) return (v / 1000) + " Gbps";
  if (v >= 1000) return Math.round(v / 1000) + " Gbps";
  return Math.round(v) + " Mbps";
}
// Bytes → human string.
export function fmtBytes(n) {
  let v = Number(n) || 0; const units = ["B", "KB", "MB", "GB", "TB", "PB"]; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(2)) + " " + units[i];
}


export function toks(fids) { return String(fids || "").split(",").map((s) => s.trim()).filter(Boolean).length; }

export const NODE_W = 150, NODE_H = 52, H_GAP = 34, V_GAP = 60, PH_H = 40;
export function layoutChain(root, sides = null, keep = null) {
  const placed = [], edges = [];
  const inNode = { id: "__in__", t: "in", ports: root.ports, child: root.tree };
  /* A chain is usually a spine: one side of each test ends the packet's journey
     and the other carries on. Giving both sides a column of their own made the
     drawing 184px wider per test, so the continuing side keeps its parent's
     column and the terminating side steps aside -- alternating left and right
     down the spine, so the drawing stays balanced instead of trailing off one
     way. A real fork, both sides continuing, still spreads out.

     Positions here are the node's own left edge, and each subtree reports how
     far it reaches either side of that, row by row, so a branch hanging left is
     as easy to account for as one hanging right. */
  const ends = (n) => !n || n.t === "out" || n.t === UNSET;
  const goesOn = (n) => !!n && !ends(n);
  /* { on, aside } where one side carries the chain on, null for a fork. A test
     whose sides both end, one of them still to be decided -- what inserting a
     test leaves -- draws the decided side under it and the undecided one
     aside, so a chain built a test at a time comes out as a spine. */
  const spineChild = (n) => {
    if (!n || !n.match || !n.notmatch) return null;
    const mOn = goesOn(n.match), nOn = goesOn(n.notmatch);
    if (mOn !== nOn) return mOn ? { on: n.match, aside: n.notmatch } : { on: n.notmatch, aside: n.match };
    if (!mOn) {
      const mU = n.match.t === UNSET, nU = n.notmatch.t === UNSET;
      if (mU !== nU) return mU ? { on: n.notmatch, aside: n.match } : { on: n.match, aside: n.notmatch };
    }
    return null;
  };
  // which way this level's aside hangs; alternating keeps the spine centred
  const asideGoesLeft = (depth) => depth % 2 === 1;
  /* By depth alone, a test inserted into the spine moves every test below it
     one level down -- and flips each of their asides to the other side, so the
     whole drawing rearranges around the one thing that changed. `sides` is a
     Map the caller keeps from one layout of a chain to the next: a test stays
     on the side it was first given, and a test seen for the first time goes
     opposite its spine parent, which for a chain laid out afresh is the same
     alternation as before. */
  const hangsLeft = new Map();
  /* A test placed off to one side of its parent -- one that took the place of
     an aside, or of one side of a fork -- hangs its own aside further that way,
     so what it grows does not fold back across its neighbour. */
  const slots = keep?.slots ?? null;
  (function assign(node, depth, parentLeft, slotKey) {
    if (!node) return;
    if (node.t === "in") { assign(node.child, depth, null, node.id + ":flow"); return; }
    if (ends(node)) return;
    const sp = spineChild(node);
    const kidKey = (k) => node.id + ":" + (k === node.match ? "match" : "notmatch");
    if (!sp) {
      assign(node.match, depth + 1, null, kidKey(node.match));
      assign(node.notmatch, depth + 1, null, kidKey(node.notmatch));
      return;
    }
    const slotDx = slotKey ? slots?.get(slotKey)?.dx : undefined;
    const left = sides?.has(node.id) ? sides.get(node.id)
      : slotDx ? slotDx < 0
      : sides && parentLeft != null ? !parentLeft : asideGoesLeft(depth);
    hangsLeft.set(node.id, left); sides?.set(node.id, left);
    assign(sp.on, depth + 1, left, kidKey(sp.on));
    // an aside that has grown tests of its own hangs outwards the same way
    if (goesOn(sp.aside)) assign(sp.aside, depth + 1, !left, kidKey(sp.aside));
  })(inNode, 0, null, null);

  /* What was drawn stays where it was drawn. `keep` is the caller's memo from
     one layout of a chain to the next: for each slot -- a test's match or
     notmatch side, the ingress's one child -- how far from its parent it was
     first placed, and what sat in it then. Whatever occupies a slot is placed
     there: a test inserted above a node takes that node's place, the node goes
     under it, and nothing else moves. Without this an edit could re-centre a
     fork or turn it into a spine, and nodes it had nothing to do with jumped
     sideways. A slot is only recorded the first time, so taking an edit back
     (or undoing it) puts the drawing back exactly as it was. */
  const seen = keep?.seen ? new Set(keep.seen) : null;

  /* Each subtree's reach, row by row from its own row down: { l, r } measured
     from the subtree root's left edge. One row's reach is what decides how
     close a neighbour may come on that row, so an aside that is a subtree
     clears the spine beside it wherever the two meet. */
  const boxes = new Map();          // id -> { rows, kids: [{ node, dx, kind }], dirty }
  const reachL = (rows) => Math.min(...rows.map((c) => c.l));
  const reachR = (rows) => Math.max(...rows.map((c) => c.r));
  const below = (kids) => {
    const rows = [];
    for (const k of kids) k.rows.forEach((c, i) => {
      const l = c.l + k.dx, r = c.r + k.dx;
      rows[i] = rows[i] ? { l: Math.min(rows[i].l, l), r: Math.max(rows[i].r, r) } : { l, r };
    });
    return rows;
  };
  function box(node) {
    if (boxes.has(node.id)) return boxes.get(node.id);
    const own = { l: 0, r: NODE_W };
    let kids = [], sp = null;
    if (node.t === "in") {
      if (node.child) kids = [{ node: node.child, dx: 0, kind: "flow" }];
    } else if (!ends(node)) {
      sp = spineChild(node);
      if (sp) {
        const on = box(sp.on).rows, aside = box(sp.aside).rows;
        const rowsBoth = Math.min(on.length, aside.length);
        let dx;
        if (hangsLeft.get(node.id)) {
          dx = -(H_GAP + NODE_W);
          for (let i = 0; i < rowsBoth; i++) dx = Math.min(dx, on[i].l - H_GAP - aside[i].r);
        } else {
          dx = NODE_W + H_GAP;
          for (let i = 0; i < rowsBoth; i++) dx = Math.max(dx, on[i].r + H_GAP - aside[i].l);
        }
        kids = [{ node: sp.aside, dx, kind: sp.aside === node.match ? "match" : "notmatch" },
                { node: sp.on, dx: 0, kind: sp.on === node.match ? "match" : "notmatch" }];
      } else if (node.match && node.notmatch) {
        // a real fork: the two blocks side by side, the node centred over them
        const m = box(node.match).rows, n2 = box(node.notmatch).rows;
        const gap = reachR(m) + H_GAP - reachL(n2);
        const centre = (reachL(m) + gap + reachR(n2)) / 2;
        const shift = centre - NODE_W / 2;
        kids = [{ node: node.match, dx: -shift, kind: "match" },
                { node: node.notmatch, dx: gap - shift, kind: "notmatch" }];
      } else if (node.match || node.notmatch) {
        const only = node.match ?? node.notmatch;
        kids = [{ node: only, dx: 0, kind: only === node.match ? "match" : "notmatch" }];
      }
    }
    // a subtree is "changed" when something in it was not there last time
    let dirty = !!seen && !seen.has(node.id);
    for (const k of kids) {
      const b = box(k.node), was = slots?.get(node.id + ":" + k.kind);
      k.rows = b.rows;
      k.changed = !was || was.occ !== k.node.id || b.dirty;
      if (was) k.dx = was.dx;
      dirty ||= k.changed;
    }
    /* Two slots placed where they were may now meet: what changed grew, or
       moved down a row. What gives way is what changed -- a spine's aside
       whatever happened, since moving the spine would move everything under
       it -- pushed outwards just far enough to clear on every row. */
    if (kids.length === 2) {
      const [a, b] = kids[0].dx <= kids[1].dx ? kids : [kids[1], kids[0]];
      let need = -Infinity;
      for (let i = 0; i < Math.min(a.rows.length, b.rows.length); i++) need = Math.max(need, a.rows[i].r + H_GAP - b.rows[i].l);
      const short = need - (b.dx - a.dx);
      if (short > 0) {
        const moveA = sp ? a.node === sp.aside
          : a.changed !== b.changed ? a.changed : null;
        if (moveA === true) a.dx -= short;
        else if (moveA === false) b.dx += short;
        else { a.dx -= short / 2; b.dx += short / 2; }
      }
    }
    if (slots) for (const k of kids) {
      const key = node.id + ":" + k.kind;
      if (!slots.has(key)) slots.set(key, { dx: k.dx, occ: k.node.id });
    }
    const out = { rows: [own, ...below(kids)], kids, dirty };
    boxes.set(node.id, out);
    return out;
  }

  function place(node, x, y, parent, kind) {
    placed.push({ ...node, _x: x, _y: y });
    if (parent) edges.push({ from: parent.id, to: node.id, kind });
    for (const k of box(node).kids) place(k.node, x + k.dx, y + NODE_H + V_GAP, node, k.kind);
  }

  place(inNode, 0, 0, null, null);
  if (keep) keep.seen = new Set(placed.map((n) => n.id));
  // the drawing is laid out around the spine, so shift it back to x = 0
  const minX = Math.min(...placed.map((n) => n._x));
  placed.forEach((n) => { n._x -= minX; });
  const totalW = Math.max(...placed.map((n) => n._x + NODE_W));
  const totalH = Math.max(...placed.map((n) => n._y)) + NODE_H;
  // spineX: the ingress's left edge, for a caller that wants the drawing centred on it
  return { placed, edges, totalW, totalH, spineX: -minX };
}

/* Collapsible multi-select: a header (click to expand) showing the picked
   count, a select/clear-all row, and the checkbox list. Used for filter and
   port pickers, which can get long. */
/* Collapsible optional section for the inspector — defaults collapsed. Shows a
   small "set" hint on the header when it contains a configured value, so a
   collapsed section with an active setting is still discoverable. */

/* ===================== undo/redo document snapshot =====================
   Snapshot the parts of the doc that the editors change. Every key is
   normalised to an array: if a template omits e.g. `outputs`, JSON.stringify
   would drop the key entirely, and restoring that snapshot with
   {...doc, ...parts} would leave a newly added output in place — undo would
   appear to do nothing. */
export const docSnapshot = (d) => JSON.stringify({
  filters: d.filters ?? [], inputs: d.inputs ?? [], outputs: d.outputs ?? [],
  actions: d.actions ?? [], chains: d.chains ?? [],
});

/* ===================== port ordering =====================
   Device port lists arrive in whatever order the config happens to hold them.
   Sort them predictably for the pickers: virtual ports (V*) first, then physical
   ports (P*), then anything else — each group by its numeric suffix ascending, so
   V0, V1, V2 … P0, P1, … P10 (not P1, P10, P2). */
export function comparePortNames(a, b) {
  const parse = (n) => {
    const m = String(n).match(/^([A-Za-z]*)(\d*)$/);
    return { prefix: (m?.[1] ?? String(n)).toUpperCase(), num: m?.[2] === "" ? null : Number(m[2]) };
  };
  const rank = (p) => (p === "V" ? 0 : p === "P" ? 1 : 2);
  const pa = parse(a), pb = parse(b);
  if (rank(pa.prefix) !== rank(pb.prefix)) return rank(pa.prefix) - rank(pb.prefix);
  if (pa.prefix !== pb.prefix) return pa.prefix.localeCompare(pb.prefix);
  if (pa.num === null || pb.num === null) return String(a).localeCompare(String(b));
  return pa.num - pb.num;
}
export const sortPortNames = (names) => [...names].sort(comparePortNames);

/* ===================== change tracking =====================
   Compare the working document against the one that was loaded, so the UI can
   point at exactly what the user changed rather than just saying "modified".
   Items are matched by id (cid for chains); anything added, removed or edited is
   reported per section. */
const SECTION_KEYS = { filters: "id", inputs: "id", outputs: "id", actions: "id", chains: "cid" };

/* Two items are "the same" when they describe the same configuration — which is
   what they serialise to, not how they happen to look in memory. Comparing the
   objects directly would report edits that aren't there, because parsing fills in
   defaults (alt, fattrs, fidAlt…) and hands out fresh cid/node ids every time. */
const SECTION_SERIALIZERS = {
  filters: serializeFilter, inputs: serializeInput, outputs: serializeOutput,
  actions: serializeAction, chains: serializeChain,
};

function canonicalItem(item, section) {
  const ser = SECTION_SERIALIZERS[section];
  // the comment above the element is part of what the item serialises to
  // (serializeRun writes it), so an edited comment is a change like any other
  const comment = item && item._comment != null ? `<!--${item._comment}-->` : "";
  if (ser) { try { return comment + ser(item); } catch { /* fall through to the raw shape */ } }
  return JSON.stringify(item);
}

export function diffDoc(baseDoc, curDoc) {
  const out = {};
  let total = 0;
  for (const [section, key] of Object.entries(SECTION_KEYS)) {
    const base = baseDoc?.[section] ?? [];
    const cur = curDoc?.[section] ?? [];
    const added = [], removed = [], changed = [];

    if (key === "cid") {
      // Chains have no stable identifier of their own, so match them on content:
      // a chain whose text is already in the baseline hasn't been touched.
      const pool = new Map();
      base.forEach((x) => { const c = canonicalItem(x, section); pool.set(c, (pool.get(c) ?? 0) + 1); });
      cur.forEach((x) => {
        const c = canonicalItem(x, section);
        if (pool.get(c) > 0) pool.set(c, pool.get(c) - 1);
        else added.push(x[key]);
      });
      pool.forEach((n, c) => { for (let i = 0; i < n; i++) removed.push(c); });
    } else {
      const baseById = new Map(base.map((x) => [x[key], x]));
      const curById = new Map(cur.map((x) => [x[key], x]));
      curById.forEach((item, id) => {
        if (!baseById.has(id)) added.push(id);
        else if (canonicalItem(baseById.get(id), section) !== canonicalItem(item, section)) changed.push(id);
      });
      baseById.forEach((_, id) => { if (!curById.has(id)) removed.push(id); });
    }

    /* Order is part of the file: a chain dragged to another place (in the chain
       list, or a table in the rules view -- 2.375.3, the user: 規則表移動入口位置
       不會跳出 尚未提交的通知), or a filter, changes what is submitted, and the sync
       pill said so while this count did not. Among the items both have, one whose
       place differs from the baseline's is `moved`. */
    const moved = [];
    {
      const tag = (x) => (key === "cid" ? canonicalItem(x, section) : String(x[key]));
      const addedSet = new Set(added), gone = new Map();
      if (key === "cid") removed.forEach((c) => gone.set(c, (gone.get(c) ?? 0) + 1));
      else removed.forEach((id) => gone.set(String(id), 1));
      const baseKept = [];
      base.forEach((x) => { const tg = tag(x); if (gone.get(tg) > 0) gone.set(tg, gone.get(tg) - 1); else baseKept.push(tg); });
      const curKept = cur.filter((x) => !addedSet.has(x[key]));
      curKept.forEach((x, i) => { if (baseKept[i] !== tag(x) && !changed.includes(x[key])) moved.push(x[key]); });
    }

    const n = added.length + removed.length + changed.length + moved.length;
    total += n;
    out[section] = { added, removed, changed, moved, count: n,
      // ids still present in the document, for badging list rows
      touched: new Set([...added, ...changed, ...moved]) };
  }
  out.total = total;
  return out;
}

/* True when a section has any change at all — handy for tab badges. */
export const sectionChanged = (diff, section) => (diff?.[section]?.count ?? 0) > 0;

/* ===================== traffic statistics shaping =====================
   The statistics endpoint returns parallel arrays (values, concurrent counts and
   byte counts share an index). These helpers zip them into rows the UI can render
   and sort, and translate protocol numbers into names. */

export const IP_PROTOCOLS = {
  1: "ICMP", 2: "IGMP", 6: "TCP", 17: "UDP", 41: "IPv6", 47: "GRE", 50: "ESP", 51: "AH",
  58: "ICMPv6", 89: "OSPF", 103: "PIM", 112: "VRRP", 132: "SCTP",
};
export const protocolName = (n) => IP_PROTOCOLS[n] ? `${IP_PROTOCOLS[n]} (${n})` : String(n);

/* The engine's live 5-tuple tables (get_tuple5live): one per filter with a
   tuple5_live_hashtable_size, holding the connections grism_syslogd pushed
   from a firewall's blocks, each as [sip, sport, dip, dport, protocol, seconds
   left]. The flat list is ordered by what goes first, so it reads as a
   countdown; `tables` says which filters have a table at all. */
export function parseTuple5Live(payload) {
  const tables = (Array.isArray(payload?.tuple5live) ? payload.tuple5live : [])
    .filter((t) => Number.isFinite(Number(t?.filter_id)))
    .map((t) => ({
      filterId: Number(t.filter_id),
      // the table's size and fill, and the pushes that found it full (engines 2.11.52 / 2.9.62; 0 / null before)
      size: Number(t.size) || 0,
      used: Number(t.used) || 0,
      replaced: Number(t.replaced) || 0,
      replacedAgo: t.replaced_ago == null || Number(t.replaced_ago) < 0 ? null : Number(t.replaced_ago),
      rows: (Array.isArray(t.tuple5) ? t.tuple5 : [])
        .filter((r) => Array.isArray(r) && r.length >= 6)
        .map((r) => ({ filterId: Number(t.filter_id), sip: String(r[0]), sport: Number(r[1]), dip: String(r[2]),
          dport: Number(r[3]), proto: Number(r[4]), left: Number(r[5]) }))
        // an entry in its last second reads 0 and is as good as gone: not shown, not counted (the user, 2026-11-27)
        .filter((r) => r.left > 0),
    }));
  const rows = tables.flatMap((t) => t.rows).sort((a, b) => a.left - b.left || a.sip.localeCompare(b.sip) || a.sport - b.sport);
  return { ts: Number(payload?.ts) || null, tables, rows };
}
/* Whether a live table wants a bigger tuple5_live_hashtable_size: a push
   replaced a live entry within the last five minutes ("replacing"), or the
   table is at least nine tenths full ("nearly-full"). null where the engine
   does not say (one before 2.11.52 / 2.9.62) or there is nothing to say. */
export function tuple5TableIssue(t) {
  if (!t || !t.size) return null;
  if (t.replaced > 0 && t.replacedAgo != null && t.replacedAgo <= 300) return "replacing";
  if (t.used >= Math.ceil(t.size * 0.9)) return "nearly-full";
  return null;
}
/* The Blocked page's search: a substring of either address, "ip:port", a port on
   its own, the protocol's name or number, or the filter ("F7002" or "7002"). */
export function filterTuple5Rows(rows, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return rows ?? [];
  return (rows ?? []).filter((r) => [
    r.sip, r.dip, `${r.sip}:${r.sport}`, `${r.dip}:${r.dport}`, String(r.sport), String(r.dport),
    protocolName(r.proto), `f${r.filterId}`, String(r.filterId),
  ].some((s) => String(s).toLowerCase().includes(q)));
}
/* One page of a list, the page number clamped to what the list has. */
export function pageSlice(rows, page, per) {
  const all = rows ?? [];
  const pages = Math.max(1, Math.ceil(all.length / per));
  const p = Math.min(Math.max(1, Number(page) || 1), pages);
  return { page: p, pages, rows: all.slice((p - 1) * per, p * per), total: all.length };
}

/* Well-known ports worth naming in the port breakdown. */
export const PORT_SERVICES = {
  20: "FTP-data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 67: "DHCP",
  68: "DHCP", 80: "HTTP", 110: "POP3", 123: "NTP", 143: "IMAP", 161: "SNMP", 389: "LDAP",
  443: "HTTPS", 445: "SMB", 514: "Syslog", 547: "DHCPv6", 587: "SMTP", 993: "IMAPS",
  995: "POP3S", 1812: "RADIUS", 3306: "MySQL", 3389: "RDP", 5060: "SIP", 8080: "HTTP-alt",
};
export const portLabel = (p) => PORT_SERVICES[p] ? `${p} (${PORT_SERVICES[p]})` : String(p);

/* Zip parallel arrays into [{ key, concurrent, bytes }], busiest first. */
export function zipBreakdown(keys, concurrent, bytes) {
  const k = Array.isArray(keys) ? keys : [];
  return k.map((key, i) => ({
    key,
    concurrent: Number(concurrent?.[i]) || 0,
    bytes: Number(bytes?.[i]) || 0,
  })).sort((a, b) => b.concurrent - a.concurrent || b.bytes - a.bytes);
}

/* Shape one session family (v4 or v6) for display. */
export function summarizeSessions(s, { v6 = false } = {}) {
  if (!s) return null;
  const total = Number(s.total) || 0;
  const concurrent = Number(s.concurrent) || 0;
  return {
    total,
    concurrent,
    // share of all sessions seen that are still open
    usage: total ? concurrent / total : 0,
    netflowCount: Number(s.netflow_count) || 0,
    netflowEps: Number(s.netflow_eps) || 0,
    protocols: v6
      ? zipBreakdown(s.next_hdr, s.next_hdr_concurrent, s.next_hdr_concurrent_bytes)
      : zipBreakdown(s.protocols, s.protocols_concurrent, s.protocols_concurrent_bytes),
    tcp: zipBreakdown(s.tcp_ports, s.tcp_ports_concurrent, s.tcp_ports_concurrent_bytes),
    udp: zipBreakdown(s.udp_ports, s.udp_ports_concurrent, s.udp_ports_concurrent_bytes),
  };
}

/* Merge the filter counters into rows with a hit rate. */
export function summarizeFilterCounters(list) {
  return (Array.isArray(list) ? list : []).map((f) => {
    const tried = Number(f.try_count) || 0, matched = Number(f.matched_count) || 0;
    return {
      id: f.id, refs: Number(f.count) || 0, tried, matched,
      perSecond: Number(f.matched_per_second) || 0,
      rate: tried ? matched / tried : 0,
    };
  }).sort((a, b) => b.matched - a.matched || b.tried - a.tried);
}

/* Each filter's state on the device, from two readings of get_filter_counter:
   every packet tried matched -> match; none did -> not-match; some did ->
   partial, with `share` the part that matched; nothing reached it -> idle,
   shown as not-match. The first reading has nothing to compare with, so it
   goes by the device's matched-per-second. A count that went down (counters
   cleared) reads as no movement. */
export function liveFilterStates(prev, list) {
  const next = new Map(), filters = {};
  (Array.isArray(list) ? list : []).forEach((f) => {
    const id = "F" + f.id;
    const tried = Number(f.try_count) || 0, matched = Number(f.matched_count) || 0;
    const perSecond = Number(f.matched_per_second) || 0;
    next.set(id, { tried, matched });
    const was = prev?.get(id);
    const dTried = was ? Math.max(0, tried - was.tried) : 0;
    const dMatched = was ? Math.max(0, matched - was.matched) : 0;
    let state, idle, share;
    if (was) {
      idle = dTried === 0 && dMatched === 0;
      share = dTried > 0 ? Math.min(1, dMatched / dTried) : (dMatched > 0 ? 1 : 0);
      state = dMatched === 0 ? "notmatch" : share >= 1 ? "match" : "partial";
    } else {
      state = perSecond > 0 ? "match" : "notmatch"; idle = perSecond === 0; share = state === "match" ? 1 : 0;
    }
    filters[id] = { state, idle, share, dTried, dMatched, perSecond, tried, matched };
  });
  return { filters, next };
}

/* The share of a branch's traffic that matches, from each filter's share.
   The filters of one branch are taken as independent -- the counters give
   no joint figure -- so AND multiplies and OR is one minus the product of
   the misses; a negated filter is its complement. */
export function branchShare(fids, fidOp, shareOf) {
  const toks = String(fids || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!toks.length) return 0;
  const ps = toks.map((tok) => {
    const p = Math.max(0, Math.min(1, Number(shareOf(tok.replace(/^!/, ""))) || 0));
    return tok.startsWith("!") ? 1 - p : p;
  });
  return fidOp === "and" ? ps.reduce((a, b) => a * b, 1) : 1 - ps.reduce((a, b) => a * (1 - b), 1);
}

/* Every way through a chain that carries some traffic, with the share that
   takes it: a branch whose filters partly match sends both ways. Each leaf
   has the steps it took and its outcome, in simulateChain's shapes. */
export function chainLeaves(chain, shareOf, filterAlt = {}) {
  const leaves = [];
  const altOf = (fids, op) => String(fids || "").split(",").map((t) => {
    const id = t.trim().replace(/^!/, ""); const neg = t.trim().startsWith("!");
    return (neg ? "!" : "") + (filterAlt[id] || id);
  }).join(op === "and" ? " AND " : " OR ");
  const walk = (node, share, steps, guard) => {
    if (share <= 0) return;
    if (!node || guard > 200) { leaves.push({ share, steps, outcome: { kind: "default", key: "sim.noRoute" } }); return; }
    if (isUnset(node)) { leaves.push({ share, steps, outcome: { kind: "default", key: "sim.unspecified" } }); return; }
    if (node.t === "out") {
      leaves.push({ share, steps, outcome: isDrop(node) ? { kind: "drop", key: "sim.dropped" } : { kind: "out", text: node.ports, mode: node.mode, lb: node.lb } });
      return;
    }
    if (node.t === "branch") {
      const p = branchShare(node.fids, node.fidOp, shareOf);
      const alt = altOf(node.fids, node.fidOp);
      [[true, p], [false, 1 - p]].forEach(([matched, s]) => {
        if (s <= 0) return;
        const st = [...steps, { id: node.id, fids: node.fids, op: node.fidOp, alt, matched, share: s }];
        const next = matched ? node.match : node.notmatch;
        if (!next || isUnset(next)) { leaves.push({ share: share * s, steps: st, outcome: { kind: "default", key: matched ? "sim.matchUnspec" : "sim.notMatchUnspec" } }); return; }
        walk(next, share * s, st, guard + 1);
      });
      return;
    }
    leaves.push({ share, steps, outcome: { kind: "default", key: "sim.noRoute" } });
  };
  walk(chain?.tree, 1, [], 0);
  return leaves;
}

/* Each port's movement between two readings of get_statistics_json: packets
   in and out, drops and errors, as deltas (0 on the first sighting, and 0
   for a counter that went down -- a clear, not traffic), plus the link. */
export function portReadings(prev, rows) {
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const next = new Map(), ports = {};
  (rows ?? []).forEach((r) => {
    const name = String(r?.name ?? "");
    if (!name) return;
    const now = { in: num(r.inPackets), out: num(r.outPackets), inDrops: num(r.inDrops), inErrors: num(r.inErrors), outDrops: num(r.outDrops) };
    next.set(name, now);
    const was = prev?.get(name);
    const d = (k) => (was ? Math.max(0, now[k] - was[k]) : 0);
    ports[name] = { in: d("in"), out: d("out"), inDrops: d("inDrops"), inErrors: d("inErrors"), outDrops: d("outDrops"),
      link: num(r.linkStatus) === 1, first: !was };
  });
  return { ports, next };
}

/* What the device is doing that the configuration does not account for, and
   the other way round, from one interval's readings: the ports' movement
   (portReadings), the filters' (liveFilterStates) and the configuration the
   device runs. Each finding names what and where; the page puts it in words.

   Expected traffic follows the chains: an ingress port that is moving runs
   its chain with the share each filter matched, so every way through it
   that carries a fair number of packets should end at a port that is
   sending, and the filter it asks first should have been tried.
   Traffic nothing explains -- out of a port no path reaches, in on a port no
   chain takes, an input whose port is quiet -- is reported as such. */
export function liveFindings({ doc, readings, filters, loopPorts = [], disabledPorts = [], mgmtPorts = [], portOptions = [], hbSendPorts = [], hbReceivePorts = [], hbPorts = [], inlines = [] }) {
  const out = [];
  const reads = readings ?? {};
  const r = (p) => reads[p];
  const moving = (p, dir) => (r(p)?.[dir] ?? 0) > 0;
  const chains = doc?.chains ?? [];
  const tokens = (text) => String(text ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const chainsOn = (p) => chains.filter((c) => tokens(c.ports).includes(p));
  const shareOf = (fid) => {
    const f = filters?.[fid];
    if (!f) return 0;                    // the device does not hold it: it never matches
    return f.share ?? (f.dTried > 0 ? f.dMatched / f.dTried : f.state === "match" ? 1 : 0);
  };
  const outPort = new Map((doc?.outputs ?? []).map((o) => ["O" + o.id, String(o.port ?? "").trim()]));
  const disabled = new Set(disabledPorts), mgmt = new Set(mgmtPorts), known = new Set(portOptions);
  // the data ports: what the device listed, or failing that everything but management
  const consider = (p) => (known.size ? known.has(p) : !mgmt.has(p));
  const activeIn = Object.keys(reads).filter((p) => consider(p) && moving(p, "in"));

  /* The inline devices drawn on the panel are taken as really wired: what
     comes in on one of their ports is what the device sent back. */
  const inlineAt = (p) => (inlines ?? []).find((d) => d.portA === p || d.portB === p);
  // in on a port no chain takes -- bar a heartbeat's receive port, where the
  // probes coming back are the traffic expected
  const hbRecv = new Set(hbReceivePorts);
  activeIn.forEach((p) => {
    if (chainsOn(p).length || hbRecv.has(p)) return;
    const dev = inlineAt(p);
    out.push(dev ? { kind: "inlineBackNoChain", sev: "warn", port: p, dev: dev.name || "inline", n: r(p).in }
      : { kind: "ingressNoChain", sev: "warn", port: p, n: r(p).in });
  });

  // along the chains of every moving ingress
  const expected = new Set();          // ports some path sends to
  const lostTo = new Set();            // ...whose link is down: that traffic is being lost
  let unknownDest = false;             // a path the device decides itself: no telling where it went
  const agree = [];
  activeIn.forEach((p) => chainsOn(p).forEach((chain) => {
    if (chain.tree?.t === "branch") {
      tokens(chain.tree.fids).map((t) => t.replace(/^!/, "")).forEach((fid) => {
        if (!(fid in (filters ?? {}))) { out.push({ kind: "filterMissing", sev: "error", port: p, fid }); return; }
        const f = filters[fid];
        if (f.dTried === 0 && f.dMatched === 0) out.push({ kind: "filterNotTried", sev: "warn", port: p, fid });
      });
    }
    const N = r(p).in;
    chainLeaves(chain, shareOf).forEach(({ share, outcome }) => {
      if (outcome.kind === "out") {
        const dests = [...new Set(tokens(outcome.text).map((t) => (/^O\d+$/.test(t) ? outPort.get(t) || "" : t)).filter(Boolean))];
        dests.forEach((d) => expected.add(d));
        const dead = dests.filter((d) => disabled.has(d));
        dead.forEach((d) => out.push({ kind: "egressDisabled", sev: "error", port: d, from: p }));
        const live = dests.filter((d) => !disabled.has(d));
        live.filter((d) => r(d) && r(d).link === false).forEach((d) => lostTo.add(d));
        const silent = live.filter((d) => !moving(d, "out") && !lostTo.has(d));
        /* Silence only means something when this way carried enough packets
           to be noticed: a few percent of a trickle may well be nothing in
           three seconds. A load balancer spreads them, so one of its ports
           moving is enough. */
        const enough = N * share >= 10;
        const lb = outcome.mode === "loadBalance";
        if (enough && (lb ? live.length > 0 && silent.length === live.length : silent.length > 0)) {
          silent.forEach((d) => out.push({ kind: "egressSilent", sev: "warn", port: d, from: p, share }));
        } else {
          // a destination whose link is down is not agreeing: its traffic is lost
          const reached = live.filter((d) => !lostTo.has(d) && moving(d, "out"));
          if (reached.length) agree.push({ from: p, to: reached, share });
        }
      } else if (outcome.kind !== "drop") {
        unknownDest = true;
      }
    });
  }));

  // out of a port nothing sends to
  const inputPorts = new Set((doc?.inputs ?? []).map((i) => String(i.port ?? "").trim()).filter(Boolean));
  const hb = new Set(hbSendPorts);
  if (!unknownDest) {
    Object.keys(reads).filter((p) => consider(p) && moving(p, "out") && !expected.has(p) && !inputPorts.has(p) && !hb.has(p))
      .forEach((p) => out.push({ kind: "egressUnexpected", sev: "info", port: p, n: r(p).out }));
  }

  // an input whose port is not transmitting
  (doc?.inputs ?? []).forEach((i) => {
    const p = String(i.port ?? "").trim();
    if (p && consider(p) && r(p) && !moving(p, "out") && r(p).link !== false) out.push({ kind: "inputSilent", sev: "warn", port: p, id: "I" + i.id, name: i.name || i.alt || "" });
  });

  // a chain ingress the device cannot take packets on
  chains.forEach((c) => tokens(c.ports).forEach((p) => {
    if (disabled.has(p)) out.push({ kind: "ingressDisabled", sev: "error", port: p });
  }));

  /* A link down on any port the configuration uses, with what it is used
     for: a chain's ingress or destination, an input's port, a heartbeat's,
     an inline device's side. An error when a measured path is sending there
     right now -- that traffic is being lost -- and a warning otherwise. A
     port nothing uses is allowed to have no cable in it. */
  const roles = new Map();
  const role = (p, k, extra) => { p = String(p ?? "").trim(); if (!p || p === "0" || disabled.has(p)) return;
    if (!roles.has(p)) roles.set(p, []); if (!roles.get(p).some((x) => x.k === k && x.dev === extra)) roles.get(p).push({ k, dev: extra }); };
  chains.forEach((c) => {
    tokens(c.ports).forEach((p) => role(p, "ingress"));
    (function walk(n) {
      if (!n) return;
      if (n.t === "out") tokens(n.ports).forEach((t) => role(/^O\d+$/.test(t) ? outPort.get(t) : t, "egress"));
      ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
    })(c.tree);
  });
  (doc?.inputs ?? []).forEach((i) => role(i.port, "input"));
  (hbPorts ?? []).forEach((p) => role(p, "heartbeat"));
  (inlines ?? []).forEach((d) => { role(d.portA, "inline", d.name || "inline"); role(d.portB, "inline", d.name || "inline"); });
  roles.forEach((list, p) => {
    if (!r(p) || r(p).link !== false) return;
    out.push({ kind: "linkDown", sev: lostTo.has(p) || list.some((x) => x.k === "inline") ? "error" : "warn", port: p, roles: list });
  });

  // the counters that mean trouble whatever the configuration
  Object.keys(reads).filter(consider).forEach((p) => {
    if (r(p).inDrops > 0) out.push({ kind: "drops", sev: "warn", port: p, n: r(p).inDrops });
    if (r(p).inErrors > 0) out.push({ kind: "errors", sev: "warn", port: p, n: r(p).inErrors });
    /* Out drops are ordinary on some setups, so only a port some chain sends
       to is looked at -- a warning while traffic is being sent there now. */
    if ((r(p).outDrops ?? 0) > 0 && (expected.has(p) || roles.get(p)?.some((x) => x.k === "egress"))) {
      out.push({ kind: "outDrops", sev: expected.has(p) ? "warn" : "info", port: p, n: r(p).outDrops });
    }
  });

  /* A LOOP port hands back what it sends -- the counters agree to the
     packet -- so a difference is packets lost inside the device. */
  (loopPorts ?? []).forEach((p) => {
    if (!consider(p) || disabled.has(p) || !r(p)) return;
    const sent = r(p).out, got = r(p).in;
    if (sent > 0 && got === 0) out.push({ kind: "loopNoReturn", sev: "error", port: p, n: sent });
    else if (sent > 0 && sent - got >= 10 && (sent - got) / sent > 0.05) {
      out.push({ kind: "loopLoss", sev: "warn", port: p, sent, got, pct: Math.round(((sent - got) / sent) * 100) });
    }
  });

  /* An inline device drawn on the panel is a promise: what leaves by one of
     its ports comes back in on the other. Both directions are checked, and
     the counters are read in one call, so the two sides are the same
     interval: nothing back at all, a share missing, more back than went, or
     traffic coming back that nothing sent. */
  const inlineOk = [];
  (inlines ?? []).forEach((dev) => {
    const name = dev.name || "inline";
    [[dev.portA, dev.portB], [dev.portB, dev.portA]].forEach(([x, y]) => {
      if (!r(x) || !r(y)) return;
      const sent = r(x).out, got = r(y).in;
      if (sent > 0 && got === 0) {
        out.push({ kind: "inlineNoReturn", sev: "error", dev: name, port: x, back: y, n: sent });
      } else if (sent > 0) {
        const missing = sent - got;
        if (missing >= 10 && missing / sent > 0.05) {
          out.push({ kind: "inlineLoss", sev: "info", dev: name, port: x, back: y, sent, got, pct: Math.round((missing / sent) * 100) });
        } else if (got - sent >= 10 && (got - sent) / sent > 0.05) {
          out.push({ kind: "inlineExtra", sev: "info", dev: name, port: x, back: y, sent, got });
        } else {
          inlineOk.push({ dev: name, port: x, back: y, sent, got });
        }
      } else if (got > 0) {
        out.push({ kind: "inlineUnsolicited", sev: "info", dev: name, port: x, back: y, n: got });
      }
    });
  });

  /* A filter the device keeps asking and never matches: worth a look, not
     wrong -- and only once it has been asked often enough for "never" to
     mean something; a handful of tries on a quiet link says nothing. */
  const referenced = new Set();
  chains.forEach((c) => chainFilterRefs(c.tree, referenced));
  Object.entries(filters ?? {}).forEach(([fid, f]) => {
    if (referenced.has(fid) && f.dTried >= 50 && f.dMatched === 0) out.push({ kind: "filterNoMatch", sev: "info", fid, n: f.dTried });
  });

  const rank = { error: 0, warn: 1, info: 2 };
  const seen = new Set();
  const findings = out.filter((f) => { const k = [f.kind, f.port, f.from, f.fid, f.id, f.dev, f.back].join("|"); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => rank[a.sev] - rank[b.sev]);
  return { findings, agree, inlineOk, checked: activeIn.length };
}

/* Which filter ids the device itself holds, from get_filter_counter, with how
   many entries each carries. Used to tell a filter the device made from one
   that is genuinely missing. */
export const deviceFilterList = (payload) =>
  (Array.isArray(payload?.filter_counter) ? payload.filter_counter : [])
    .map((f) => ({ id: f.id, refs: Number(f.count) || 0 }));

/* The filter ids a run.xml defines, read straight off its text. */
export const runXmlFilterIds = (xml) =>
  [...String(xml ?? "").matchAll(/<filter\b[^>]*?\bid="(\d+)"/g)].map((m) => Number(m[1]));

/* The filters the device runs that this document does not define -- a list
   loaded live beside run.xml (run1.xml and up), an instant config, or one the
   device made itself -- so that a chain can name them. The device reports
   nothing but each one's id and size, which is all a row can show. A
   filter of the device's own run.xml is not among them even when this
   document leaves it out: submitting replaces that file, so such a filter is
   on its way out, not one to build on. */
export function deviceOnlyFilters(deviceFilters, docFilters, runXmlIds) {
  const own = new Set([...(docFilters ?? []).map((f) => Number(f.id)), ...(runXmlIds ?? []).map(Number)]);
  const seen = new Set();
  return (deviceFilters ?? []).filter((d) => {
    const id = Number(d.id);
    if (!Number.isInteger(id) || own.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  }).sort((a, b) => Number(a.id) - Number(b.id));
}

/* The filters of the device's other configuration files (2.373.0; the user, on
   .160, where run.xml's chains name eleven filters of run1.xml: 如果看到另一個
   xml檔案的filter 還是沒辦法觀看跟編輯). Two sources: the files small enough to
   open, read whole beside the document (sideDocs: {file: {filters, chains}}),
   which give each filter itself; and the file list, where pywww 1.50.43 /
   1.48.49 names every run*.xml's filter ids (runFileFilterHomes), which gives
   at least the file of a list too big to open. */
export function runFileFilterHomes(payload) {
  const m = new Map(), seen = new Set();
  for (const f of Array.isArray(payload?.files) ? payload.files : []) {
    const name = String(f?.name ?? "").trim();
    if ((!isMainRunFile(name) && !isExtraRunFile(name)) || seen.has(name)) continue;
    seen.add(name);
    for (const raw of Array.isArray(f?.filters) ? f.filters : []) {
      const id = Number(raw);
      if (Number.isInteger(id) && !m.has(id)) m.set(id, name);
    }
  }
  return m;
}

/* id -> {file, f} for a document open on `openFile`: the other files' filters
   (f null where only the file is known). The open file's own device copy is
   not among them -- what the document dropped from it is on its way out, as
   deviceOnlyFilters says -- nor is an id the document defines itself. */
export function otherFileFilters(sideDocs, homes, openFile, docFilters) {
  const own = new Set((docFilters ?? []).map((f) => Number(f.id)));
  const out = new Map();
  const files = Object.keys(sideDocs ?? {}).sort((a, b) => runFileOrder(a) - runFileOrder(b));
  for (const file of files) {
    if (file === openFile) continue;
    for (const f of sideDocs[file]?.filters ?? []) {
      const id = Number(f.id);
      if (!own.has(id) && !out.has(id)) out.set(id, { file, f });
    }
  }
  for (const [id, file] of homes ?? []) {
    if (file === openFile || own.has(id) || out.has(id)) continue;
    out.set(id, { file, f: null });
  }
  return out;
}
const runFileOrder = (name) => (isMainRunFile(name) ? 0 : (Number(/^run(\d+)\.xml$/.exec(name)?.[1]) || 99));

/* The engine's own list of filters (deviceFilterList: id and size) with what
   the files say about each -- `file`, and the filter `f` where it was read --
   and the other files' filters the engine does not report (refs null), so the
   chain pictures, the rules table and the filters page name them. */
export function withFilterHomes(deviceFilters, others) {
  const seen = new Set();
  const out = (deviceFilters ?? []).map((d) => {
    const id = Number(d.id);
    seen.add(id);
    const o = others?.get(id);
    return o ? { ...d, file: o.file, f: o.f } : d;
  });
  for (const [id, o] of others ?? []) if (!seen.has(id)) out.push({ id, refs: null, file: o.file, f: o.f });
  return out.sort((a, b) => Number(a.id) - Number(b.id));
}

/* The chains of other files that name filter `id`: [{file, cids}] -- what a
   change to that filter reaches beyond the open document. */
export function filterUsersElsewhere(sideDocs, openFile, id) {
  const tok = "F" + id;
  const out = [];
  for (const file of Object.keys(sideDocs ?? {}).sort((a, b) => runFileOrder(a) - runFileOrder(b))) {
    if (file === openFile) continue;
    const chains = (sideDocs[file]?.chains ?? []).filter((c) => chainFilterRefs(c.tree, new Set()).has(tok));
    if (chains.length) out.push({ file, cids: chains.map((c) => c.cid), ins: chainIngresses(chains) });
  }
  return out;
}

/* The open document's own chains that name filter `id`, by their ingress ports
   (what the chain list calls them; a chain's cid is the editor's own). */
export const docChainsUsing = (doc, id) =>
  chainIngresses((doc?.chains ?? []).filter((c) => chainFilterRefs(c.tree, new Set()).has("F" + id)));
const chainIngresses = (chains) => [...new Set(chains.map((c) => compactPorts(c.ports || "") || "?"))];

/* Flatten flow_service into service rows with their busiest hosts.
   Each host entry is [ip, sessions, bytes]. */
export function summarizeFlowServices(fs) {
  const groups = [];
  for (const scope of ["public", "private"]) {
    (fs?.[scope] ?? []).forEach((svc) => {
      const hosts = (svc.host ?? []).map((h) => ({
        ip: h?.[0] ?? "", sessions: Number(h?.[1]) || 0, bytes: Number(h?.[2]) || 0,
      })).sort((a, b) => b.bytes - a.bytes);
      groups.push({
        scope, name: svc.name ?? "",
        hosts,
        sessions: hosts.reduce((n, h) => n + h.sessions, 0),
        bytes: hosts.reduce((n, h) => n + h.bytes, 0),
      });
    });
  }
  return groups.sort((a, b) => b.bytes - a.bytes);
}

/* Country counters, busiest first, with each row's share of the total bytes. The
   firmware's list always carries iso_code / packets / bytes; since engines 2.11.44 /
   2.9.47 each row also has its flow count and, in the remote-side mode, the split by
   direction (in_* is remote -> local, in_flows the flows the remote end opened). A
   field that is not there reads as 0, so an older box's answer makes the rows it
   always did. */
export function summarizeCountries(list) {
  const num = (v) => Number(v) || 0;
  const rows = (Array.isArray(list) ? list : []).map((c) => ({
    iso: c.iso_code ?? "", packets: num(c.packets), bytes: num(c.bytes), flows: num(c.flows),
    inPackets: num(c.in_packets), inBytes: num(c.in_bytes), outPackets: num(c.out_packets), outBytes: num(c.out_bytes),
    inFlows: num(c.in_flows), outFlows: num(c.out_flows),
  })).sort((a, b) => b.bytes - a.bytes);
  const totalBytes = rows.reduce((n, r) => n + r.bytes, 0);
  const totalPackets = rows.reduce((n, r) => n + r.packets, 0);
  const totalFlows = rows.reduce((n, r) => n + r.flows, 0);
  return { rows: rows.map((r) => ({ ...r, share: totalBytes ? r.bytes / totalBytes : 0 })), totalBytes, totalPackets, totalFlows };
}

/* The rest of get_country_counter's answer: how the box attributes a flow -- "both",
   each end's country as always, or "remote", the remote end's alone, once a port has a
   side or a local network is set -- and the three totals that are not a country: both
   ends local, a remote end the database has no country for, and the flows neither a
   list nor a port side could place (counted under both countries as before). An older
   firmware answers none of it: mode "both", no extras. */
export function summarizeCountryExtras(data) {
  const num = (v) => Number(v) || 0;
  const bucket = (b) => (b && typeof b === "object" ? { packets: num(b.packets), bytes: num(b.bytes), flows: num(b.flows) } : null);
  const mode = data?.mode === "remote" ? "remote" : "both";
  return { mode, local: bucket(data?.local), unknown: bucket(data?.unknown), undirected: bucket(data?.undirected),
    ports: Array.isArray(data?.ports) ? sortPortNames(data.ports.map(String)) : [] };
}

/* Whether the device's engine can count some ports only: its answer names the ports it
   counts (an empty list for all), an older one has no such field and would take the
   setting without a word. */
export const countryPortsKnown = (data) => Array.isArray(data?.ports);

/* Whether it counts IPv6 flows, and takes IPv6 networks among the local ones: an older engine
   skips such an entry without a word. */
export const countryIpv6Known = (data) => data?.ipv6 === true;

/* An IPv6 address as inet_pton() reads it, no zone. */
function isIpv6Address(s) {
  const v4 = s.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) {
    if (v4[2].split(".").some((o) => Number(o) > 255)) return false;
    s = `${v4[1]}0:0`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return false;
  const groups = halves.map((h) => (h === "" ? [] : h.split(":")));
  const n = groups.flat().length;
  return groups.flat().every((g) => /^[0-9a-f]{1,4}$/i.test(g)) && (halves.length === 2 ? n <= 7 : n === 8);
}

/* args.countryLocalNetworks as the device takes it: IPv4 or IPv6 addresses or networks, any of
   space, comma or semicolon between them. What does not parse is reported, not dropped
   in silence, since the device skips such an entry without a word. */
export function parseCountryLocalNetworks(text) {
  const ok = [], bad = [], v6 = [];
  String(text ?? "").split(/[\s,;]+/).filter(Boolean).forEach((e) => {
    if (e.includes(":")) {
      const [addr, len, ...more] = e.split("/");
      if (!more.length && isIpv6Address(addr) && (len === undefined || (/^\d{1,3}$/.test(len) && Number(len) <= 128))) { ok.push(e); v6.push(e); }
      else bad.push(e);
      return;
    }
    const m = e.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
    const octets = m ? m.slice(1, 5).map(Number) : [];
    const prefix = m && m[5] !== undefined ? Number(m[5]) : 32;
    if (m && octets.every((o) => o <= 255) && prefix <= 32) ok.push(e); else bad.push(e);
  });
  return { ok, bad, v6 };
}

/* Packet-type counters → rows, non-zero first so oddities stand out. */
export function summarizePacketTypes(pt) {
  return Object.entries(pt ?? {})
    .map(([key, v]) => ({ key, count: Number(v) || 0 }))
    .sort((a, b) => b.count - a.count);
}

/* ===================== device-side filter ids =====================
   Filters numbered below this threshold are expected to be defined in the
   configuration; anything at or above it is created dynamically on the device
   (by the syslog patch-filter service and friends), so a reference to one that
   isn't in the XML is normal rather than a mistake. */
export const DEVICE_FILTER_ID_MIN = 1000;

/* True when an undefined filter reference should be treated as living on the
   device rather than reported as missing. `id` may be "F1234" or 1234. */
export function isDeviceFilterId(id) {
  const n = typeof id === "number" ? id : Number(String(id).replace(/^!?F/i, ""));
  return Number.isFinite(n) && n >= DEVICE_FILTER_ID_MIN;
}

/* Percentage formatter that keeps small ratios readable: session usage is often a
   tiny fraction (44 of 2.4M), where "0%" would be useless. */
export function fmtPct(ratio) {
  const p = (Number(ratio) || 0) * 100;
  if (p === 0) return "0%";
  if (p >= 10) return p.toFixed(0) + "%";
  if (p >= 1) return p.toFixed(1) + "%";
  if (p >= 0.01) return p.toFixed(2) + "%";
  return p.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") + "%";
}

/* ===================== country names =====================
   Intl.DisplayNames turns an ISO-3166 alpha-2 code into a localised country name,
   so we don't ship (and don't have to maintain) a translation table. A small set
   of codes the platform data doesn't cover is handled explicitly, and anything
   unresolved falls back to the raw code. */
const EXTRA_REGIONS = { EU: "European Union", AP: "Asia/Pacific", ZZ: "Unknown" };
const _regionNames = new Map();
export function countryName(iso, lang = "en") {
  const code = String(iso || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return String(iso ?? "");
  if (EXTRA_REGIONS[code]) return EXTRA_REGIONS[code];
  try {
    if (!_regionNames.has(lang)) {
      _regionNames.set(lang, new Intl.DisplayNames([lang], { type: "region" }));
    }
    return _regionNames.get(lang).of(code) || code;
  } catch { return code; }
}

/* Read a cookie value by name. Returns "" when absent or unreadable (HttpOnly). */
export function readCookie(name, cookieString) {
  const src = cookieString ?? (typeof document !== "undefined" ? document.cookie : "");
  for (const part of String(src).split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      try { return decodeURIComponent(part.slice(eq + 1).trim()); }
      catch { return part.slice(eq + 1).trim(); }
    }
  }
  return "";
}

/* The device records the signed-in account in this (readable) cookie. */
export const USERNAME_COOKIE = "X-PacketX-Username";
export const signedInUser = (cookieString) => readCookie(USERNAME_COOKIE, cookieString);

/* Where a Studio GRISM Manager serves reaches its device: api-path.js (a module of its own, which GRISM-A Studio's
   bundle shares without the rest of this file). */
export { prefixApiPath } from "./api-path.js";

/* Pull a username out of whatever get_current_user returns. The endpoint may hand
   back a bare string, or an object using any of a few plausible key names, so we
   accept the common shapes rather than depending on one exact contract. */
export function extractUsername(payload) {
  if (payload == null) return "";
  if (typeof payload === "string") {
    const s = payload.trim();
    if (!s || s.startsWith("<")) return "";        // empty, or an HTML error page
    try {
      const j = JSON.parse(s);
      return extractUsername(j);
    } catch { return s; }                           // a bare username in the body
  }
  if (typeof payload !== "object") return "";
  const src = payload.args ?? payload.data ?? payload;
  for (const k of ["username", "user", "Username", "User", "name", "login"]) {
    const v = src?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/* What the account is allowed to do. get_current_user answers
   {"username":"guest","priv":1}, and pywww's inner_check_admin refuses every
   write for priv 1 -- guest, or a TACACS account the server would not authorize.
   Anything else (15 is what a local login gets) is full access. A body that
   does not say, from firmware whose endpoint predates the field, is read as
   full access: that is how it behaved before this existed. */
export const PRIV_READONLY = 1;

/* Account levels: four points on the TACACS+ priv-lvl scale, the numbers
   pywww keeps. view reads everything and changes nothing; operator also runs
   the packet path -- filters, chains, replays, clears, bypass; config also
   changes the device's settings; admin also manages accounts, sign-in
   servers, management access, firmware, backup and restore, and the power. */
export const PRIV = { VIEW: 1, OPERATOR: 5, CONFIG: 10, ADMIN: 15 };
export const PRIV_ROLES = [["view", PRIV.VIEW], ["operator", PRIV.OPERATOR], ["config", PRIV.CONFIG], ["admin", PRIV.ADMIN]];
/* The level at or below a number; an unknown value is an administrator, which
   is what every account was before there were levels. */
export function privLevel(priv, fallback = PRIV.ADMIN) {
  const n = Number(priv);
  if (priv == null || String(priv).trim() === "" || !Number.isFinite(n)) return fallback;
  let level = PRIV.VIEW;
  for (const [, p] of PRIV_ROLES) if (n >= p) level = p;
  return level;
}
export const privRole = (priv) => (PRIV_ROLES.find(([, p]) => p === privLevel(priv)) ?? PRIV_ROLES[3])[0];
export const roleToPriv = (role) => (PRIV_ROLES.find(([r]) => r === String(role ?? "").trim().toLowerCase()) ?? PRIV_ROLES[3])[1];
export const privAtLeast = (priv, need) => privLevel(priv) >= need;

export function extractPriv(payload) {
  if (payload == null) return null;
  if (typeof payload === "string") {
    const t = payload.trim();
    if (!t || t.startsWith("<")) return null;
    try { return extractPriv(JSON.parse(t)); } catch { return null; }
  }
  if (typeof payload !== "object") return null;
  const src = payload.args ?? payload.data ?? payload;
  for (const k of ["priv", "userpriv", "Userpriv", "privilege"]) {
    const v = src?.[k];
    if (v === 0 || (typeof v === "number" && Number.isFinite(v))) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

export function isReadOnlyPriv(priv) {
  return priv != null && Number(priv) === PRIV_READONLY;
}

/* Which requests change something on the device.

   A read-only account is refused by pywww, but being refused one request at a
   time is not the same as the page knowing: the buttons stay live, the errors
   read as faults, and a half-applied sequence looks like a bug rather than a
   permission. So the page stops these itself -- named by path, because the
   method does not separate them (plenty of reads are POSTs here).

   Login and logout are writes by any reading and must stay allowed, or a
   read-only session could not end. So is changing your own password: it writes
   to the account, not to the configuration the account may not touch. */
const WRITE_PATHS = [
  /^\/grism\/task\/submit/, /^\/grism\/task\/set_/, /^\/grism\/task\/del_/,
  /^\/grism\/task\/save_/, /^\/grism\/task\/restore/,
  /* Powering the device down is a GET with no prefix the rules above share, so
     it has to be named: without it, halt was the one write that reached the
     device from a read-only session. */
  /^\/grism\/task\/reboot/, /^\/grism\/task\/halt/,
  /^\/grism\/task\/upload/, /^\/grism\/task\/update_download/,
  /^\/grism\/task\/(create|delete|change|add|remove|clear|reset|start|stop)_/,
  /^\/create_user/, /^\/delete_user/, /^\/set_user_priv/,
  /* the timezone and the SNMP community are set outside /grism/task/ */
  /^\/grism\/set_/,
];

/* The level a request needs, by path -- what pywww enforces, so the page can
   refuse with a reason instead of relaying a bare 401. 0 is anyone signed in. */
const ADMIN_PATHS = [
  /^\/(list_user|create_user|delete_user|set_user_priv)/,
  /^\/grism\/task\/(update|upload_component|halt|backup|download_backup|restore|get_mgmt_access|set_mgmt_access|get_local_login_hosts|set_local_login_hosts)/,
  /^\/grism\/task\/(get_api_tokens|create_api_token|delete_api_token)/,   // API tokens stand in for sign-ins
];
const CONFIG_PATHS = [
  /^\/grism\/task\/submit_config/, /^\/grism\/set_/,
  /^\/grism\/get_snmp_v3_users/,                                  // the v3 user list (no passwords, still config's)
  /^\/grism\/task\/(get_webhooks|set_webhooks|test_webhook)/,
  /^\/grism\/task\/(get_alert_email|set_alert_email|test_alert_email)/,   // the SMTP account
  /^\/grism\/task\/set_(alert_rules|service_state|im_speed|t12s_speed|debug_core)/,
  /^\/grism\/task\/(reboot|clear_log|restart_grism|test_alert_trap|get_core_file|del_core_file)/,
  /^\/grism\/task\/get_audit/,                                     // the audit trail (config, as pywww has it)
  /^\/grism\/task\/(set|submit)_(switch_interface|cpss_)/,       // the Q16's switch
];
export function minPrivForRequest(url, method = "GET") {
  let path = String(url ?? "");
  try { path = new URL(path, "http://d/").pathname; } catch { /* keep it as given */ }
  if (path === "/direct_login" || path === "/logout" || path === "/change_password") return 0;
  if (ADMIN_PATHS.some((re) => re.test(path))) return PRIV.ADMIN;
  if (CONFIG_PATHS.some((re) => re.test(path))) return PRIV.CONFIG;
  return isWriteRequest(url, method) ? PRIV.OPERATOR : 0;
}

export function isWriteRequest(url, method = "GET") {
  let path = String(url ?? "");
  try { path = new URL(path, "http://d/").pathname; } catch { /* keep it as given */ }
  if (path === "/direct_login" || path === "/logout") return false;
  if (WRITE_PATHS.some((re) => re.test(path))) return true;
  // an unknown POST to the task API is a write until something says otherwise
  return String(method).toUpperCase() === "POST" && /^\/grism\/task\//.test(path)
    && !/^\/grism\/task\/get_/.test(path);
}

/* What to select after removing one item from a list.

   The item that takes its place: the one after it, or the last one when what
   was removed was itself last. Every one of these lists deletes whatever is
   currently open, and they all used to fall back to `find(x => x.id !== id)`
   -- the first item that is not the removed one, which is the first item --
   so deleting the ninth filter dropped you back at the first and you had to
   scroll back to where you were working, every time.

   Chains are keyed by cid rather than id, hence the key parameter. */
export function selectAfterRemoval(items, removedKey, key = "id") {
  const list = Array.isArray(items) ? items : [];
  const i = list.findIndex((x) => x?.[key] === removedKey);
  if (i < 0) return list[0]?.[key] ?? null;       // not there: leave it on the first
  const rest = list.filter((_, k) => k !== i);
  if (!rest.length) return null;                   // nothing left to select
  return (rest[i] ?? rest[rest.length - 1])[key];
}

/* ===================== interface (port) settings =====================
   Ports come from get_config's `interfaces` list; their live link state comes from
   the statistics feed, keyed by port name. Only description and enable are
   editable — everything else is shown for context. */

/* The LOOP ports, by the interface they belong to -- the description that says LOOP too is anybody's to change. */
export const loopPortSet = (cfg) => new Set((cfg?.interfaces ?? []).filter(isLoopIface).flatMap((i) => (i.ports ?? []).map((p) => p.name).filter(Boolean)));

/* An ARM64 engine up to 2.9.80 knows a LOOP port by its description being LOOP: with any other word there it does not
   start again after its next stop. (On MIPS, 2.11 and up, the hardware says which they are.) */
/* The engine that writes the key exchange into the TLS log (2.9.82 / 2.11.65). An ARM64 box updated in place keeps showing its old
   config.json until the next change or reboot, so the missing key alone does not say that the engine cannot. */
export const logsKeyExchange = (engine) => { const m = /^2\.(9|11)\.(\d+)/.exec(String(engine ?? "")); return !!m && Number(m[2]) >= (m[1] === "9" ? 82 : 65); };
export const loopByDescription = (engine) => { const m = /^2\.9\.(\d+)/.exec(String(engine ?? "")); return !!m && Number(m[1]) < 81; };

/* The ports that have been given a side, by name: {P0: "wan", P1: "lan"}. */
export const portSides = (cfg) => Object.fromEntries(parseInterfacePorts(cfg).filter((p) => p.side === "wan" || p.side === "lan").map((p) => [p.name, p.side]));

/* Flatten get_config's interfaces into one list of ports, keeping the parent
   interface's type/name and, for virtual ports, their member ports and VLAN id. */
export function parseInterfacePorts(cfg) {
  const out = [];
  (cfg?.interfaces ?? []).forEach((iface) => {
    const type = iface.type || "";
    (iface.ports ?? []).forEach((p) => {
      if (!p.name) return;
      const row = {
        name: p.name,
        ifaceName: iface.name || "",
        type,
        description: p.description ?? "",
        enable: p.enable !== false,
        // "wan" / "lan" / "" -- the side of the network the port faces, which the
        // country statistics go by; a file from before the key has none
        side: typeof p.side === "string" ? p.side.trim().toLowerCase() : "",
        virtual: /^V/i.test(p.name),
      };
      if (row.virtual) {
        row.memberPorts = p.port ?? "";
        row.vlanid = p.vlanid ?? "";
      }
      out.push(row);
    });
  });
  return out.sort((a, b) => comparePortNames(a.name, b.name));
}

/* Merge the live figures from get_statistics_json into the port rows. */
export function mergePortStats(ports, statistics) {
  const byName = new Map((statistics ?? []).map((s) => [s.name, s]));
  return ports.map((p) => {
    const s = byName.get(p.name);
    return {
      ...p,
      ifidx: s?.ifidx ?? null,
      linkUp: s ? Number(s.linkStatus) === 1 : null,
      speed: s?.speed ?? null,
    };
  });
}

/* Build the configSet that applies description/enable for the changed ports.
   Mirrors the shape get_config_xml uses for port settings. The side goes in only
   where it changed (`base` is what the device reported): the engine takes a side at
   a reload, and a description edit must not cost one. */
export function buildPortConfigSet(ports, base) {
  const was = new Map((base ?? []).map((p) => [p.name, p]));
  const body = ports.map((p) => {
    const o = was.get(p.name);
    const sideChanged = o ? (p.side ?? "") !== (o.side ?? "") : !!p.side;
    return `  <interfaces><ports><find name="${esc(p.name)}">` +
      `<description>${esc(p.description ?? "")}</description>` +
      `<enable>${p.enable ? "True" : "False"}</enable>` +
      (sideChanged ? `<side>${esc(p.side ?? "")}</side>` : "") +
      `</find></ports></interfaces>`;
  }).join("\n");
  return `<configSet reboot="no">\n${body}\n</configSet>`;
}

/* Which ports differ from the values the device reported. */
export function changedPorts(original, edited) {
  const base = new Map((original ?? []).map((p) => [p.name, p]));
  return (edited ?? []).filter((p) => {
    const o = base.get(p.name);
    if (!o) return false;
    return (o.description ?? "") !== (p.description ?? "") || !!o.enable !== !!p.enable
      || (o.side ?? "") !== (p.side ?? "");
  });
}

/* The ports whose side changed: those cost an engine reload, which the page says. */
export function sideChangedPorts(original, edited) {
  const base = new Map((original ?? []).map((p) => [p.name, p]));
  return (edited ?? []).filter((p) => base.has(p.name) && (base.get(p.name).side ?? "") !== (p.side ?? ""));
}

/* ===================== generic <args> settings =====================
   Time servers, name servers, deduplication and the fragmentation-correlation
   toggles all live under <args>, so one builder covers them. Booleans are written
   as True/False the way the device's own config dump does. */
const argVal = (v) => (typeof v === "boolean" ? (v ? "True" : "False") : esc(String(v ?? "")));

export function buildArgsConfigSet(args) {
  const body = Object.entries(args)
    .map(([k, v]) => `    <${k}>${argVal(v)}</${k}>`)
    .join("\n");
  return `<configSet reboot="no">\n  <args>\n${body}\n  </args>\n</configSet>`;
}

/* The in-tunnel decapsulation switches live under <filters><in-tunnels>. */
export function buildInTunnelsConfigSet(tunnels) {
  const body = Object.entries(tunnels)
    .map(([k, v]) => `      <${k}>${v ? "True" : "False"}</${k}>`)
    .join("\n");
  return `<configSet reboot="no">\n  <filters>\n    <in-tunnels>\n${body}\n    </in-tunnels>\n  </filters>\n</configSet>`;
}

/* Each service is enabled or disabled through its own <services><find name=…>. */
export function buildServicesConfigSet(services) {
  const body = (services ?? [])
    .map((s) => `  <services><find name="${esc(s.name)}"><enable>${s.enable ? "True" : "False"}</enable></find></services>`)
    .join("\n");
  return `<configSet reboot="no">\n${body}\n</configSet>`;
}

/* Internal daemons the operator has no reason to toggle from here — they're
   either managed by the platform or would cut off the very session being used. */
export const HIDDEN_SERVICES = new Set([
  "bsem_wd_feed", "telnetd", "ftpd", "statistics_backup",
  // xmlrpc is not a service of its own: it is the interface grism itself
  // listens on, so a row for it would be a second row for grism.
  "xmlrpc",
]);

/* Services as the UI needs them, in the order the device reports. */
export function parseServices(cfg) {
  return (cfg?.services ?? []).map((s) => ({
    name: s.name ?? "",
    description: s.description ?? "",
    enable: s.enable === true,
  })).filter((s) => s.name && !HIDDEN_SERVICES.has(s.name));
}

/* get_version answers "<version>-<revision>": the firmware version, then the
   commit the image was built from.

   The version itself is <line>.<YYMMDD>.<build> -- the build number exists
   because more than one image can be cut in a day and the date alone stopped
   telling them apart. Older images have no fourth part, so it is optional. */
export function parseFirmwareVersion(text) {
  const raw = String(text ?? "").trim();
  const cut = raw.indexOf("-");
  const version = (cut >= 0 ? raw.slice(0, cut) : raw).trim();
  const revision = cut >= 0 ? raw.slice(cut + 1).trim() : "";
  const parts = version.split(".");
  return {
    version, revision,
    line: parts.slice(0, 2).join("."),
    date: parts[2] ?? "",
    build: parts[3] ?? "",
  };
}

/* What a flow-table setting is actually worth in sessions.

   Neither field is the number of sessions it will hold. The v4 figure is a
   count of hash buckets and each holds FLOW_CACHE_NODE_TOP of them, which the
   firmware has fixed at 16 -- so the engine reports capacity as
   flowCacheBaseSize * 16 (src/statistics.c on MIPS). On arm64 the tables are
   per packet-core and the engine multiplies both by cores-1, core 0 being the
   control core that forwards nothing (tools/common/statistics.c).

   So the same 150000 means 2.4M sessions on a MIPS box and, on a 24-core arm64
   one, 55.2M. Typing a number and getting a capacity two orders of magnitude
   away from it is not something anyone should have to know to read. */
export const FLOW_CACHE_NODE_TOP = 16;         // mirrors the firmware's #define
export function flowTableCapacity(value, { family, cores, perCore }) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const buckets = family === "v6" ? 1 : FLOW_CACHE_NODE_TOP;
  const c = Number(cores);
  /* cores-1, and only where the tables are per-core. A config that does not
     say how many cores it has gets no multiplier rather than a wrong one. */
  const workers = perCore && Number.isFinite(c) && c > 1 ? c - 1 : 1;
  return { total: n * buckets * workers, buckets, workers };
}

/* Which phase the update overlay should be in after one poll of get_version.

   Three states, in the order a reader expects to see them: updating while the
   device still answers, rebooting once it has gone, done when it is back.

   `version` must be the PARSED version, the same thing wasVersion holds.
   get_version answers "<version>-<revision>"; comparing that whole string
   against a parsed wasVersion made them differ on the first poll every time,
   so the overlay went straight to done about a second in -- before the upload
   had even finished. The arm64 line masked it with its ten-second hold, MIPS
   had nothing to mask it.

   What counts as gone is nothing answering at all -- `reachable`, not a 200.
   An HTTP status is the device saying it is still there: applying an image
   rewrites pywww underneath the running manage.py, and nginx then answers 500
   (or 502 while runserver is restarting) for several seconds on a MIPS box.
   Counting that as "it went down" is what made the next good answer read as
   "rebooted" while the box had not begun to -- the G8S report of 2026-11-25:
   the overlay said the update was finished while the watcher was still
   applying the configSet, syncing and about to reboot. Nothing in that window
   proves a boot either: `get_version` reads /data/ftproot/version, which only
   grism_init writes, at boot, from the image's own etc/version -- so on the
   MIPS line a changed version is itself proof the device restarted.

   A run of failures, not one, and long enough that a slow box answering late
   is not read as a reboot: unpacking an image takes a MIPS core to 100% for
   half a minute, where nginx can miss a probe or two, while the reboot itself
   is gone for a minute or more (109 s on .188). The arm64 line, which never
   goes away for that long, is finished by its hold and the version instead. */
export const UPDATE_DOWN_TICKS = 8;            // × 2s, well past any reload

/* Set while an update, a restore or a factory reset holds the page.

   Such a flow expects the device to go away and come back, and what it comes
   back with is an empty session store: pywww keeps its sessions in a sqlite
   file under /data, which is a tmpfs seeded afresh at every boot. So the first
   authenticated poll after the device answers again gets a 404 -- and the
   sign-out that normally follows one unmounted the whole settings tab, overlay
   and all, leaving the reader at the sign-in screen with "session expired" and
   no word that the update had finished. Measured on the G8S at .150 on
   2026-11-25: the device was back at 155 s, the overlay was gone by 174 s and
   never said done.

   A mutable holder rather than React state: the fetch wrapper that acts on
   those 404s is installed once by the app above, and the flow that knows about
   the restart is a tab below it. Whoever sets it must clear it. */
export const deviceRestartHold = { active: false };
export function nextUpdatePhase(wait, { reachable, ok, goneFor, version, sessionAlive = null, now }) {
  if (!wait || wait.phase === "done") return wait?.phase ?? null;
  if (!reachable) {
    return goneFor >= UPDATE_DOWN_TICKS ? "rebooting" : wait.phase;
  }
  /* Still inside the hold a restart-only update keeps: say what is happening
     rather than that it is over. */
  if (wait.holdUntil && now < wait.holdUntil) return "rebooting";
  /* A device that restarts its services may never be unreachable long enough
     to count as gone, so what says the update landed is the version it now
     reports. Only useful when the image is a different build; the
     down-then-up rule below still covers a reflash of the same one. */
  if (wait.wasVersion && version && version !== wait.wasVersion) return "done";
  /* Back from being gone, and only once the API answers again: after a reboot
     nginx is listening before pywww is, and a 502 then is not a finished
     update. The device is also still answering for the first moments of an
     update, which is why it must have gone away first. */
  if (wait.phase !== "rebooting" || !ok) return wait.phase;
  /* And the session says whether it really did go: pywww keeps its sessions in
     a sqlite file under /data, a tmpfs seeded afresh at every boot, so a
     session that still works is a device that never rebooted -- a MIPS box
     unpacking an image answers nothing for a spell and then answers again,
     with the configSet, the sync and the reboot still ahead of it. Say it is
     still updating rather than finished; `null` is a probe that could not tell,
     where coming back from a long silence is evidence enough; "pending" is a
     probe whose answer is on its way (the manager's next poll, below). */
  if (sessionAlive === "pending") return "rebooting";
  return sessionAlive === true ? "updating" : "done";
}

/* The same question under GRISM Manager, which answers get_current_user itself
   (the Studio's account there is the manager's), so the session says nothing
   about the node. What does is the manager's own reading of the node's uptime:
   a device that rebooted counts from zero again, one that only went quiet
   kept counting. `uptimeBefore` is what the manager showed when the wait
   began, `uptimeNow` what it shows at a poll after the device answered again,
   `elapsed` the seconds between -- a stale reading from the manager's
   15-second poll is covered by the slack. Answers as sessionAlive does: true
   = no reboot, false = rebooted, null = cannot tell (and then coming back from
   a long silence is evidence enough). A proxied probe that the manager
   answered itself -- the node unreachable -- carries X-GM-Proxy, and counts as
   the device being gone, where a status from the node itself does not. */
export const PROXY_GONE_HEADER = "x-gm-proxy";
export const MANAGER_UPTIME_SLACK_S = 30;
export function managedSessionAlive(uptimeBefore, uptimeNow, elapsed) {
  const b = Number(uptimeBefore), n = Number(uptimeNow), e = Number(elapsed);
  if (!Number.isFinite(b) || !Number.isFinite(n) || uptimeBefore == null || uptimeNow == null) return null;
  return n >= b + (Number.isFinite(e) ? e : 0) - MANAGER_UPTIME_SLACK_S;
}

/* How long the page stays held after an update that restarts services rather
   than the device.

   The version file is rewritten as the services come back, so the page can see
   the new version within a second or two -- while nginx is still reloading and
   the API is still answering 500. Reporting "complete" then is true of the
   image and useless to the reader, who clicks something and gets an error. The
   hold runs to the end regardless. */
export const FIRMWARE_RESTART_HOLD_SECONDS = 10;
export const firmwareHoldLeft = (holdUntil, now) => {
  const ms = Number(holdUntil) - Number(now);
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
};

/* A QSFP56 cage's port mode (HL1, H1) as one line, from what get_port_mode answers:
   "1 × 100G" with the firmware's protocol name beside it, or the per-lane
   list when the cage is in a mix the guide has no name for ("custom"). The
   backend reads it out of the boot firmware's saved Setup; this only words it. */
export const laneSpeedLabel = (mbps) => (!mbps ? "—" : mbps >= 1000 ? `${mbps / 1000}G` : `${mbps}M`);
export function portModeLabel(d) {
  if (!d || !d.supported) return "";
  const active = (d.cage_portm || []).filter((p) => p.speed > 0);
  if (!active.length) return "—";
  if (d.mode && d.mode !== "custom") return `${d.ports} × ${laneSpeedLabel(d.speed)}`;
  return active.map((p) => `${p.portm} ${laneSpeedLabel(p.speed)}`).join(" · ");
}

/* The FEC codes of the boot firmware's Setup (its own menu's words), and what
   the port-mode card would write for a pick: the picked mode (the current one
   when none is picked) with the FEC chosen for it -- else, when the mode stays,
   the FEC it runs now, else the picked mode's default (the first the device
   lists; the PAM4 modes list RS-FEC alone). `changed` is what enables Apply,
   `label` the "was → will be" line, FEC named on both sides whenever it is
   part of the change or not none. */
export const FEC_NAMES = { "0": "none", "1": "BASE-R", "2": "RS-FEC", "3": "BASE-R+RS-FEC" };
export function portModeTarget(d, pick, fec, noneWord = "none") {
  if (!d || !d.supported) return null;
  const mode = pick || d.mode;
  const entry = (d.modes || []).find((m) => m.mode === mode);
  const fecs = entry ? (entry.fecs || (entry.fec ? [entry.fec] : [])) : [];
  const now = String(d.fec ?? "0");
  let f = fec || (mode === d.mode ? now : fecs[0]) || fecs[0] || "0";
  if (fecs.length && !fecs.includes(f)) f = fecs[0];
  const changed = mode !== d.mode || f !== now;
  const name = (m) => (m && m !== "custom" ? m.replace("x", " × ") : portModeLabel(d));
  const sayFec = f !== now || f !== "0";
  const word = (m, c) => name(m) + (sayFec ? ` · FEC ${c === "0" ? noneWord : (FEC_NAMES[c] || c)}` : "");
  return { mode, fec: f, fecs, changed, label: changed ? `${word(d.mode, now)} → ${word(mode, f)}` : "" };
}

/* Which product line a device is, from the version it reports.

   The two lines update differently: on MIPS (6.5.x) an image needs the device
   restarted, on arm64 (7.6.x) the watcher restarts the services it replaced
   and the box never goes down. The page has to say which, and has to know when
   the update is finished, so it needs to tell them apart -- and the version
   line is the only thing every device reports that says. */
export const firmwareRestartsOnly = (version) => {
  const major = Number(String(version ?? "").trim().split(".")[0]);
  return Number.isFinite(major) && major >= 7;
};

/* What a manual update may replace, and what the file for it looks like. The
   device decides the same thing again on its side -- this list is what the
   page offers and what it tells the reader to expect, not the authority. */
export const COMPONENT_TARGETS = [
  { id: "grism-studio", labelKey: "set.upStudio", noteKey: "set.upStudioNote",
    file: "grism-studio.tgz", marker: "index.html" },
  /* pywww and the nginx.conf in front of it are one component: a view is only
     reachable if nginx lists it, so an update that carried one without the
     other would install an endpoint that answers nothing. */
  { id: "pywww", labelKey: "set.upPywww", noteKey: "set.upPywwwNote",
    file: "pywww.tgz", marker: "pywww/manage.py" },
  { id: "sshd", labelKey: "set.upSshd", noteKey: "set.upSshdNote",
    file: "ssh-<version>.tgz", marker: "usr/sbin/sshd", accept: ".tgz" },
  /* Not an archive: one database file, named for the month it was cut. */
  { id: "mmdb", labelKey: "set.upMmdb", noteKey: "set.upMmdbNote",
    file: "dbip-country-<YYYY-MM>.mmdb", accept: ".mmdb" },
];

/* What to say once a component is in. The country database is opened by the
   engine at every full load, and since pywww 1.50.65 / 1.48.73 its upload asks
   for one instead of restarting the engine -- the answer says which way it
   went. An older pywww answers nothing, having restarted grism. */
export function uploadDoneKey(target, answer) {
  if (target === "grism-studio") return "set.upDoneStudio";
  if (target !== "mmdb") return "set.upDone";
  const r = answer && typeof answer === "object" ? answer.reload : undefined;
  if (r === undefined) return "set.upDoneMmdbRestart";
  return { asked: "set.upDoneMmdbReload", unused: "set.upDoneMmdbUnused",
    stopped: "set.upDoneMmdbStopped", failed: "set.upDoneMmdbFailed" }[r] ?? "set.upDone";
}

/* How old the installed country database is. The file's own timestamp is when
   it was copied onto the device, which says nothing -- the month it was cut is
   in its name (dbip-country-2025-10.mmdb), so that is what gets read. A name
   that carries no date is shown as it stands rather than as nothing. */
export function countryDbDate(name) {
  const m = /(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(name ?? ""));
  if (!m) return "";
  return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
}

/* The packet application is what the box is. Switching it off leaves a device
   that boots, answers the web page and forwards nothing, which is not a state
   anyone wants and not one the page should offer -- so it has no toggle. */
export const ALWAYS_ON_SERVICES = new Set(["grism"]);

/* A few OIDs worth having on the page, taken from PACKETX-MIB and checked
   against a running device. The tree is
   .1.3.6.1.4.1.49584 (packetx) > 2 model > 1 grism, and the interface
   counters are a table: one row per port, column then row index.

   The index is NOT the port number -- it starts at 0, so P1 is row 1 and a
   device whose first port is P0 lines up only by accident. Walk the name
   column first and read the index off that.

   Three groups: the interfaces; the box itself (grismSystem, there where the
   device's own MIB file defines it -- sub-snmpd and the file come with one
   image); and what any network management system reads without our MIB, the
   standard HOST-RESOURCES-MIB of net-snmp's agent. */
export const MIB_ROOT = ".1.3.6.1.4.1.49584";
export const MIB_FLOW_ENTRY = MIB_ROOT + ".2.1.2.1.1";

/* The box's MIB file, and which one it is: the firmware's own (pywww 1.50.60 / 1.48.67, state null), the old web
   console's 2017 copy some boxes still hold ("old", no alert traps), or none at all ("none"). An answer that is not
   a MIB -- a page, a manager's own 404 -- is none. */
export async function fetchMib(fetchFn = fetch) {
  for (const path of ["/grism/task/get_mib", "/data/PACKETX-MIB.txt"]) {
    try {
      const r = await fetchFn(path, { credentials: "include", cache: "no-store" });
      const text = r.ok ? await r.text() : "";
      if (/PACKETX-MIB\s+DEFINITIONS/.test(text)) return { text, state: /grismAlertRaised/.test(text) ? null : "old" };
    } catch { /* the next one, else none */ }
  }
  return { text: "", state: "none" };
}

export const MIB_SYSTEM = MIB_ROOT + ".2.1.6";
export const MIB_HOST = ".1.3.6.1.2.1.25";
export const SNMP_EXAMPLES = [
  { key: "snmp.exPorts", oid: MIB_ROOT + ".2.1.1.0" },
  { key: "snmp.exName", oid: MIB_FLOW_ENTRY + ".3", walk: true },
  { key: "snmp.exLink", oid: MIB_FLOW_ENTRY + ".4", row: true },
  { key: "snmp.exInBytes", oid: MIB_FLOW_ENTRY + ".11", row: true },
  { key: "snmp.exInMbps", oid: MIB_FLOW_ENTRY + ".12", row: true },
  { key: "snmp.exOutBytes", oid: MIB_FLOW_ENTRY + ".30", row: true },
  { key: "snmp.exOutMbps", oid: MIB_FLOW_ENTRY + ".31", row: true },
  { key: "snmp.exSessions", oid: MIB_ROOT + ".2.1.3.2.0" },
  { key: "snmp.exSessionsV6", oid: MIB_ROOT + ".2.1.4.2.0" },
  { group: "sys", key: "snmp.exCpu", oid: MIB_SYSTEM + ".1.0" },
  { group: "sys", key: "snmp.exPacketCpu", oid: MIB_SYSTEM + ".2.0" },
  { group: "sys", key: "snmp.exMemory", oid: MIB_SYSTEM + ".3.0" },
  { group: "sys", key: "snmp.exDiskMount", oid: MIB_SYSTEM + ".4.1.2", walk: true },
  { group: "sys", key: "snmp.exDiskUsage", oid: MIB_SYSTEM + ".4.1.5", walk: true },
  { group: "sys", key: "snmp.exFanSpeed", oid: MIB_SYSTEM + ".5.1.2", walk: true },
  { group: "sys", key: "snmp.exFanStatus", oid: MIB_SYSTEM + ".5.1.3", walk: true },
  { group: "sys", key: "snmp.exPower", oid: MIB_SYSTEM + ".6.1.2", walk: true },
  { group: "sys", key: "snmp.exFanFault", oid: MIB_ROOT + ".4.1.0" },
  { group: "sys", key: "snmp.exOverheat", oid: MIB_ROOT + ".4.2.0" },
  { group: "std", key: "snmp.exStdCpu", oid: MIB_HOST + ".3.3.1.2", walk: true },
  { group: "std", key: "snmp.exStdName", oid: MIB_HOST + ".2.3.1.3", walk: true },
  { group: "std", key: "snmp.exStdSize", oid: MIB_HOST + ".2.3.1.5", walk: true },
  { group: "std", key: "snmp.exStdUsed", oid: MIB_HOST + ".2.3.1.6", walk: true },
];

/* The groups a device answers, in the page's order, by the MIB file it carries ("" while unread or none). */
export const snmpExampleGroups = (mib) => ["if", ...(/\bgrismSystem\s+OBJECT IDENTIFIER/.test(mib || "") ? ["sys"] : []), "std"]
  .map((id) => ({ id, rows: SNMP_EXAMPLES.filter((e) => (e.group || "if") === id) }));

/* The command that goes with an example, ready to paste. */
export const snmpCommand = (ex, host, community) => {
  const c = community || "public";
  const h = host || "<device>";
  return `${ex.walk ? "snmpwalk" : "snmpget"} -v2c -c ${c} ${h} ${ex.oid}${ex.row ? ".<index>" : ""}`;
};

/* ===================== SNMPv3 users =====================
   pywww 1.50.31 / 1.48.36: /grism/get_snmp_v3_users and set_snmp_v3_users
   read and write the rouser / rwuser / createuser lines of snmpd.conf. The
   device never hands a password out, only whether one is set, so a row's
   password fields start empty and stay empty to keep what is there. The rules
   are the device's own (pywww snmpv3.py): net-snmp 5.5.2.1 knows SHA / MD5 and
   AES-128 / DES, takes 8 characters at least, and its createuser line is split
   on blanks -- so no blanks, quotes, backslash or '#'. */
export const SNMPV3_DEFAULT_USERS = ["packetxsnmp-r", "packetxsnmp-w"];
const SNMPV3_NAME_RE = /^[A-Za-z0-9_.-]{1,32}$/;
const SNMPV3_PASS_RE = /^[!$-&(-[\]-~]{8,64}$/;

export function parseSnmpV3(payload) {
  const users = (Array.isArray(payload?.users) ? payload.users : []).map((u) => ({
    name: String(u?.name ?? ""), orig: String(u?.name ?? ""),
    access: u?.access === "rw" ? "rw" : "ro",
    level: u?.level === "priv" ? "priv" : "auth",
    auth: String(u?.auth ?? "SHA").toUpperCase(),
    priv: String(u?.priv ?? "").toUpperCase(),
    authSet: !!u?.auth_set, privSet: !!u?.priv_set,
    authPass: "", privPass: "",
  }));
  return {
    users,
    kept: payload?.kept === true,
    max: Number(payload?.max) || 8,
    minPassword: Number(payload?.min_password) || 8,
    authProtocols: Array.isArray(payload?.auth_protocols) ? payload.auth_protocols : ["SHA", "MD5"],
    privProtocols: Array.isArray(payload?.priv_protocols) ? payload.priv_protocols : ["AES", "DES"],
  };
}

/* A row added on the page: read-only, and encrypted, which is what a
   management station should use when it can. */
export const mkSnmpV3User = () => ({
  name: "", orig: "", access: "ro", level: "priv", auth: "SHA", priv: "AES",
  authSet: false, privSet: false, authPass: "", privPass: "",
});

/* A password is kept only for the user it belonged to: a renamed row is a
   new user as far as the device is concerned. */
const snmpV3Keeps = (u, field) => u.orig !== "" && u.orig === u.name.trim() && (field === "auth" ? u.authSet : u.privSet);

/* What stops the list from being applied, one entry per problem:
   {row (1-based, 0 for the list), key (i18n), detail}. */
export function snmpV3Problems(users, max = 8) {
  const out = [];
  if (users.length > max) out.push({ row: 0, key: "snmp.v3TooMany", detail: String(max) });
  const seen = new Set();
  users.forEach((u, i) => {
    const row = i + 1, name = u.name.trim();
    if (!SNMPV3_NAME_RE.test(name)) out.push({ row, key: "snmp.v3BadName" });
    else if (seen.has(name)) out.push({ row, key: "snmp.v3Twice", detail: name });
    seen.add(name);
    if (u.level === "priv" && !u.priv) out.push({ row, key: "snmp.v3PrivNeeded" });
    if (u.authPass) { if (!SNMPV3_PASS_RE.test(u.authPass)) out.push({ row, key: "snmp.v3BadPass" }); }
    else if (!snmpV3Keeps(u, "auth")) out.push({ row, key: "snmp.v3NeedAuthPass" });
    if (u.priv) {
      if (u.privPass) { if (!SNMPV3_PASS_RE.test(u.privPass)) out.push({ row, key: "snmp.v3BadPass" }); }
      else if (!snmpV3Keeps(u, "priv")) out.push({ row, key: "snmp.v3NeedPrivPass" });
    }
  });
  return out;
}

/* The body set_snmp_v3_users takes: a password only where one was typed, and
   every user read-only -- SNMP write access is off (pywww 1.50.32 / 1.48.37
   refuses a read-write user), so one the box still has as read-write is saved
   read-only. */
export function buildSnmpV3Body(users) {
  return {
    users: users.map((u) => {
      const o = { name: u.name.trim(), access: "ro", level: u.level, auth: u.auth, priv: u.priv || "" };
      if (u.authPass) o.auth_pass = u.authPass;
      if (u.priv && u.privPass) o.priv_pass = u.privPass;
      return o;
    }),
  };
}

export function snmpV3Changed(users, base) {
  // a read-write user left on the box is a change to save: it goes read-only
  if ((users ?? []).some((u) => u.access === "rw")) return true;
  const strip = (l) => (l ?? []).map((u) => [u.name.trim(), u.access, u.level, u.auth, u.priv || "", u.authPass, u.privPass]);
  return JSON.stringify(strip(users)) !== JSON.stringify(strip(base));
}

/* The shipped users are on the box with the shipped passwords as long as the
   page never set them: the same on every box, and written in the firmware. */
export const snmpV3OnDefaults = (v3) => !!v3 && !v3.kept && v3.users.some((u) => SNMPV3_DEFAULT_USERS.includes(u.orig));

/* The XML-RPC interface is grism's own, not a daemon beside it, and the port
   is fixed in the firmware rather than configurable: src/main.c and
   dpdk/init.c both set xargs->port = 9125. Everything on this page that asks
   the device anything goes through it. */
export const XMLRPC_PORT = 9125;

/* What the device says is actually running, beside what the configuration says
   should be. The two disagree more often than one would like: a service can be
   enabled and dead, or disabled and still up until the next boot. */
export function parseServiceStatus(payload) {
  const raw = payload?.service_status ?? {};
  const out = {};
  Object.entries(raw).forEach(([name, v]) => {
    const state = String(v?.state ?? "unknown");
    out[name] = { state, pids: Array.isArray(v?.pids) ? v.pids : [],
      // what it is listening on, when it listens on anything
      ports: Array.isArray(v?.ports) ? v.ports.map(String) : [] };
  });
  return out;
}

/* Reading a row: what the configuration asks for against what is there.
   "unknown" is its own answer -- some services have no process of their own
   (xmlrpc runs inside grism, backup is a cron job), and saying "stopped" for
   those would be a claim rather than a reading. */
export function serviceRowState(service, status) {
  const st = status?.[service?.name];
  if (!st || st.state === "unknown") return { state: "unknown", mismatch: false };
  const running = st.state === "running";
  return {
    state: running ? "running" : "stopped",
    pids: st.pids ?? [],
    ports: st.ports ?? [],
    // enabled but not there, or switched off and still up
    mismatch: !!service?.enable !== running,
  };
}

/* Which services the user toggled. */
export function changedServices(original, edited) {
  const base = new Map((original ?? []).map((s) => [s.name, s]));
  return (edited ?? []).filter((s) => base.has(s.name) && !!base.get(s.name).enable !== !!s.enable);
}

/* The timezone endpoint returns [{ "Asia/Taipei": 0 }, …]; flatten to names. */
export function parseTimezones(payload) {
  return (payload?.timezone ?? [])
    .flatMap((entry) => Object.keys(entry ?? {}))
    .filter(Boolean);
}

/* The same payload marks the zone currently in use with a 1, e.g.
   { "Asia/Taipei": 1 }. Returns "" when nothing is flagged. */
export function currentTimezone(payload) {
  for (const entry of payload?.timezone ?? []) {
    for (const [name, active] of Object.entries(entry ?? {})) {
      if (Number(active) === 1) return name;
    }
  }
  return "";
}

/* ===================== XML syntax highlighting =====================
   Split XML into typed tokens so the raw-configuration view can colour it.
   Returns [{ type, text }] covering the input exactly, in order. */
export function tokenizeXml(text) {
  const out = [];
  const src = String(text ?? "");
  const re = /(<!--[\s\S]*?-->)|(<\/?)([A-Za-z_][\w.:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?>)/g;
  let last = 0, m;
  while ((m = re.exec(src)) !== null) {
    if (m.index > last) out.push({ type: "text", text: src.slice(last, m.index) });
    if (m[1]) { out.push({ type: "comment", text: m[1] }); last = re.lastIndex; continue; }
    out.push({ type: "punct", text: m[2] });
    out.push({ type: "tag", text: m[3] });
    // attributes: name="value" pairs, anything else passes through as punctuation
    const attrs = m[4] ?? "";
    const ar = /([A-Za-z_][\w.:-]*)(\s*=\s*)("[^"]*"|'[^']*')|(\s+)/g;
    let al = 0, am;
    while ((am = ar.exec(attrs)) !== null) {
      if (am.index > al) out.push({ type: "punct", text: attrs.slice(al, am.index) });
      if (am[4]) out.push({ type: "punct", text: am[4] });
      else {
        out.push({ type: "attr", text: am[1] });
        out.push({ type: "punct", text: am[2] });
        out.push({ type: "value", text: am[3] });
      }
      al = ar.lastIndex;
    }
    if (al < attrs.length) out.push({ type: "punct", text: attrs.slice(al) });
    out.push({ type: "punct", text: m[5] });
    last = re.lastIndex;
  }
  if (last < src.length) out.push({ type: "text", text: src.slice(last) });
  return out.filter((t) => t.text !== "");
}

/* ===================== heartbeat =====================
   The device sends a canned frame out one port and expects it back on another;
   a target that stops returning frames is reported as down. Settings are written
   back in full — the whole <heartbeat> block replaces what's there — so targets
   can be added, edited or removed in one submit. */

/* The stock probe frame the device ships with — a new target starts from this so
   it works without the operator having to craft one by hand. */
export const DEFAULT_HEARTBEAT_PACKET =
  "000d48285134000d482851338137ffff0030000000004004eca2c613010" +
  "2c61301010000000000000000000000000000000000000000000000000000";

export const mkHeartbeatTarget = (id = 1) => ({
  id, enable: true, sendPort: "P0", receivePort: "P0", description: "",
  packetData: DEFAULT_HEARTBEAT_PACKET,
});

export function parseHeartbeat(cfg) {
  const hb = cfg?.heartbeat ?? {};
  return {
    enable: hb.enable === true,
    frequency: hb.frequency ?? 500,
    maxAllowTimeouts: hb.maxAllowTimeouts ?? 3,
    targets: (hb.target ?? []).map((t) => ({
      id: Number(t.id) || 0,
      enable: t.enable === true,
      sendPort: t.sendPort ?? "",
      receivePort: t.receivePort ?? "",
      packetData: t.packetData ?? "",
      description: t.description ?? "",
    })),
  };
}

export function buildHeartbeatConfigSet(hb) {
  const targets = (hb.targets ?? []).map((t) =>
    `    <target>` +
    `<enable>${t.enable ? "true" : "false"}</enable>` +
    `<sendPort>${esc(t.sendPort ?? "")}</sendPort>` +
    `<receivePort>${esc(t.receivePort ?? "")}</receivePort>` +
    `<packetData>${esc(t.packetData ?? "")}</packetData>` +
    `<description>${esc(t.description ?? "")}</description>` +
    `<id>${Number(t.id) || 0}</id>` +
    `</target>`
  ).join("\n");
  return `<configSet reboot="no">\n  <heartbeat>\n` +
    `    <enable>${hb.enable ? "true" : "false"}</enable>\n` +
    `    <frequency>${Number(hb.frequency) || 0}</frequency>\n` +
    `    <maxAllowTimeouts>${Number(hb.maxAllowTimeouts) || 0}</maxAllowTimeouts>\n` +
    (targets ? targets + "\n" : "") +
    `  </heartbeat>\n</configSet>`;
}

/* get_heartbeat_status returns [[n, up], …], a row for each enabled target,
   where n is the target's position in the whole list -- the switched-off ones
   counted -- and not its id. Keep the raw rows in order. */
export function parseHeartbeatStatus(payload) {
  return (payload?.heartbeat_status ?? [])
    .filter((row) => Array.isArray(row) && row.length >= 2)
    .map((row) => ({ index: Number(row[0]), up: row[1] === true }));
}

/* Line the status rows up with their targets so each one can be labelled. Up
   to 2.461.1 the position was read as one among the enabled targets, so with
   the first target off every state sat one target too low and one had none. */
export function heartbeatStatusRows(targets, status) {
  return (status ?? []).map((s) => {
    const t = targets?.[s.index];
    return { ...s, id: t?.id ?? null, description: t?.description ?? "",
      sendPort: t?.sendPort ?? "", receivePort: t?.receivePort ?? "" };
  });
}

/* The same rows seen from the ports' side, for the interface list: which ports
   carry a probe, in which direction, and whether it is coming back. A target
   sending and receiving on one port (the common loop test) lands in both lists
   of the same mark. Ports the device is not probing get no entry at all, so the
   marks disappear entirely on a device with heartbeat switched off. */
export function heartbeatPortMarks(rows = []) {
  const marks = {};
  const at = (port) => {
    if (!marks[port]) marks[port] = { send: [], recv: [], up: 0, down: 0 };
    return marks[port];
  };
  rows.forEach((r, i) => {
    const label = r.id ?? i + 1;
    const seen = new Set();
    [["send", r.sendPort], ["recv", r.receivePort]].forEach(([dir, port]) => {
      if (!port) return;
      const m = at(port);
      m[dir].push(label);
      /* count the target once per port, or a loop test would read as two */
      if (!seen.has(port)) { seen.add(port); m[r.up ? "up" : "down"] += 1; }
    });
  });
  return marks;
}


export function heartbeatProblems(hb, problems = []) {
  // Targets are written back positionally and the device itself ships configs with
  // repeated ids, so ids are not required to be unique.
  (hb.targets ?? []).forEach((t, i) => {
    const where = `heartbeat #${i + 1}`;
    if (!t.sendPort || !t.receivePort) problems.push({ scope: where, msg: "send and receive ports are required" });
    if (!/^[0-9a-fA-F]*$/.test(t.packetData ?? "")) problems.push({ scope: where, msg: "packet data must be hexadecimal" });
    if ((t.packetData ?? "").length % 2 !== 0) problems.push({ scope: where, msg: "packet data needs an even number of hex digits" });
  });
  return problems;
}

/* ===================== extra service settings =====================
   A couple of services carry more than an on/off switch. */
export function parseServiceExtras(cfg) {
  const find = (n) => (cfg?.services ?? []).find((s) => s.name === n) ?? {};
  const b = find("backup"), x = find("xmlrpc");
  return {
    xmlrpc: { localhost_only: x.localhost_only === true },
    backup: {
      host: b.host ?? "", port: b.port ?? 21, user: b.user ?? "",
      pass: b.pass ?? "", dir: b.dir ?? "", crontab: b.crontab ?? "0 0 * * *",
    },
  };
}

/* grism_syslogd, the receiver that turns a firewall's syslog verdicts into
   entries of a live 5-tuple filter (scripts/grism_syslogd.py). Its UDP port
   and the filter its blocks go into are keys of its service entry; the filter
   id key is fortinet_5t_block_filter_id since 2026-11-27 and a configuration
   from before still carries trend_micro_5t_block_filter_id -- the device sets
   a key only where its JSON has it, so the page writes the name it found.
   null where the device has no such service. */
export const SYSLOGD_FILTER_KEYS = ["fortinet_5t_block_filter_id", "trend_micro_5t_block_filter_id"];
export const SYSLOGD_LIVE_KEYS = ["fortinet_5t_block_live_seconds", "trend_micro_5t_block_live_seconds"];
export function parseSyslogd(cfg) {
  const s = (cfg?.services ?? []).find((x) => x.name === "grism_syslogd");
  if (!s) return null;
  const filterKey = SYSLOGD_FILTER_KEYS.find((k) => k in s) ?? SYSLOGD_FILTER_KEYS[0];
  const liveKey = SYSLOGD_LIVE_KEYS.find((k) => k in s) ?? SYSLOGD_LIVE_KEYS[0];
  return {
    enable: s.enable === true,
    port: String(s.port ?? 5144),
    filterId: String(s[filterKey] ?? 10000),
    filterKey,
    live: String(s[liveKey] ?? 10),      // how many seconds a pushed connection stays in the table
    liveKey,
  };
}
/* What stops a save: a port outside 1..65535, a filter id that is not a positive
   integer, a hold time outside 1..86400 s. */
export function syslogdProblems(d) {
  const out = [];
  const port = Number(d?.port);
  if (!/^\d+$/.test(String(d?.port ?? "")) || port < 1 || port > 65535) out.push("port");
  if (!/^\d+$/.test(String(d?.filterId ?? "")) || Number(d.filterId) < 1) out.push("filterId");
  const live = Number(d?.live);
  if (!/^\d+$/.test(String(d?.live ?? "")) || live < 1 || live > 86400) out.push("live");
  return out;
}
export function buildSyslogdConfigSet(d) {
  const key = SYSLOGD_FILTER_KEYS.includes(d.filterKey) ? d.filterKey : SYSLOGD_FILTER_KEYS[0];
  const lkey = SYSLOGD_LIVE_KEYS.includes(d.liveKey) ? d.liveKey : SYSLOGD_LIVE_KEYS[0];
  return `<configSet reboot="no">\n  <services><find name="grism_syslogd">` +
    `<enable>${d.enable ? "True" : "False"}</enable>` +
    `<port>${Number(d.port)}</port>` +
    `<${key}>${Number(d.filterId)}</${key}>` +
    `<${lkey}>${Number(d.live)}</${lkey}>` +
    `</find></services>\n</configSet>`;
}
export const syslogdChanged = (base, d) => !!base && !!d &&
  (base.enable !== d.enable || String(base.port) !== String(d.port) || String(base.filterId) !== String(d.filterId)
    || String(base.live) !== String(d.live));

export function buildServiceExtrasConfigSet(extras) {
  const b = extras.backup ?? {};
  return `<configSet reboot="no">\n` +
    `  <services><find name="xmlrpc"><localhost_only>${extras.xmlrpc?.localhost_only ? "True" : "False"}</localhost_only></find></services>\n` +
    `  <services><find name="backup">` +
    `<host>${esc(b.host ?? "")}</host>` +
    `<port>${Number(b.port) || 21}</port>` +
    `<user>${esc(b.user ?? "")}</user>` +
    `<pass>${esc(b.pass ?? "")}</pass>` +
    `<dir>${esc(b.dir ?? "")}</dir>` +
    `<crontab>${esc(b.crontab ?? "")}</crontab>` +
    `</find></services>\n</configSet>`;
}

/* The target list is a fixed set of slots that the device rewrites positionally,
   so adding one doesn't grow the list: the first disabled slot is taken over and
   its contents replaced. Only when every slot is in use does the list extend.

     1+ 2- 3-   add 9   ->   1+ 9+ 3-      (slot two reused)
     1+ 9+ 3-   remove  ->   1+ 9- 3-      (slot two switched off, id kept) */
export function insertHeartbeatTarget(targets, target) {
  const list = targets ?? [];
  const free = list.findIndex((t) => !t.enable);
  if (free < 0) return [...list, target];
  const next = list.slice();
  next[free] = target;
  return next;
}

/* ===================== logging (NetFlow / syslog / DPI) =====================
   The device exports flow records as NetFlow or syslog, and can additionally log
   DNS, HTTP and TLS metadata. Each exporter has a list of targets (collector
   address, port, which interfaces, optional filter). Blank values come back as a
   single space, so everything is trimmed on the way in. */

const s_ = (v) => String(v ?? "").trim();
const n_ = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/* alert_device: the alerts the device raises on itself (Settings → Alerts),
   sent by pywww rather than the engine */
export const SYSLOG_SYSTEM_SUBTYPES = ["alert_dropped_packets", "alert_heartbeat_miss", "alert_power_failure", "alert_device", "common"];
export const SYSLOG_MATCHED_SUBTYPES = ["sip", "dip", "sport", "dport", "protocol", "find_id", "find_content"];

const parseTarget = (t) => ({
  enable: t?.enable === true,
  dip: s_(t?.dip), dport: n_(t?.dport, 514),
  interfaces: s_(t?.interfaces) || "all", filter: s_(t?.filter),
});

export const mkLogTarget = (dport = 514) => ({ enable: true, dip: "", dport, interfaces: "all", filter: "" });
export const mkNetflowTarget = () => ({ ...mkLogTarget(9995), version: 9 });
/* A fresh target is only useful if it actually carries something, so the fields
   and events people normally want are on from the start. */
export const SYSLOG_SYSTEM_DEFAULTS = SYSLOG_SYSTEM_SUBTYPES;   // report every system event by default

export const mkSyslogTarget = (type = "matched") => {
  const keys = type === "system" ? SYSLOG_SYSTEM_SUBTYPES : SYSLOG_MATCHED_SUBTYPES;
  const on = type === "system" ? SYSLOG_SYSTEM_DEFAULTS : SYSLOG_MATCHED_SUBTYPES;
  return { ...mkLogTarget(514), type, subtype: Object.fromEntries(keys.map((k) => [k, on.includes(k)])) };
};

export function parseLogging(cfg) {
  const log = cfg?.log ?? {}, nf = log.netflow ?? {}, sl = log.syslog ?? {};
  const dpi = (key) => {
    const d = cfg?.[key] ?? {}, s = d.syslog ?? {};
    return {
      enable: d.enable === true, port: s_(s.port) || "M0",
      targets: (s.target ?? []).map(parseTarget),
      ...(key === "dpidnslog" ? {
        active_timeout: n_(s.active_timeout, 30), inactive_timeout: n_(s.inactive_timeout, 10),
        response_only: s.response_only === true, noerror_only: s.noerror_only === true,
      } : {}),
      ...(key === "dpissllog" ? { ja3: s.ja3 === true, ja4: s.ja4 === true, kex: "kex" in s ? s.kex === true : null } : {}),   // null: not in this device's file
    };
  };
  return {
    enable: log.enable === true,
    type: s_(log.type) || "netflow",
    netflow: {
      port: s_(nf.port) || "M0",
      engine_type: n_(nf.engine_type), engine_id: n_(nf.engine_id),
      active_timeout: n_(nf.active_timeout, 7200), inactive_timeout: n_(nf.inactive_timeout, 60),
      tcp_fin_rst_timeout: n_(nf.tcp_fin_rst_timeout, 5),
      targets: (nf.target ?? []).map((t) => ({ ...parseTarget(t), version: n_(t?.version, 9) })),
    },
    syslog: {
      enable: sl.enable === true, port: s_(sl.port) || "M0",
      targets: (sl.target ?? []).map((t) => ({
        ...parseTarget(t), type: s_(t?.type) || "matched",
        subtype: Object.fromEntries(
          (s_(t?.type) === "system" ? SYSLOG_SYSTEM_SUBTYPES : SYSLOG_MATCHED_SUBTYPES)
            .map((k) => [k, t?.subtype?.[k] === true])),
      })),
    },
    dns: dpi("dpidnslog"), http: dpi("dpihttplog"), ssl: dpi("dpissllog"),
    /* The matched-log options are <args>, not <log>, but they belong to the
       matched collectors on the page, so they ride in the same state. A file
       without the keys runs the engine's defaults: de-duplication on, 60 s,
       no blocked= -- the interval stays empty here so it is not sent back. */
    matched: {
      dedup: cfg?.args?.matchedLogDedup !== false,
      interval: cfg?.args?.matchedLogInterval === undefined || cfg?.args?.matchedLogInterval === null ? "" : String(cfg.args.matchedLogInterval),
      blocked: cfg?.args?.matchedLogBlocked === true,
    },
    /* The two reassembly switches the TLS log depends on, <args> too: they are
       set under Packet processing, and offered beside the TLS log while off. */
    reasm: { tcp: cfg?.args?.tcpSegmentDataReassemble === true, quic: cfg?.args?.quicInitialReassemble === true },
  };
}

/* The reassembly switches worth suggesting beside the TLS log: while the log is
   on, the ones the device has off (`base`), so a line stays put once ticked. */
export const tlsLogAdvice = (log, base) =>
  !log?.ssl?.enable ? [] : [["tcp", "set.tcpSeg"], ["quic", "set.quicInit"]].filter(([k]) => base?.reasm?.[k] === false);

/* The matched-log options as their own <args> configSet; an empty interval is
   left out (an emptied element changes nothing on the device anyway), so the
   switches can be applied on a box whose file has no interval yet. */
const matchedLogArgs = (m) => {
  const iv = String(m?.interval ?? "").trim();
  return {
    matchedLogDedup: m?.dedup !== false,
    matchedLogBlocked: m?.blocked === true,
    ...(iv !== "" ? { matchedLogInterval: iv } : {}),
  };
};
export const buildMatchedLogArgsConfigSet = (m) => buildArgsConfigSet(matchedLogArgs(m));

/* What the logging page's Apply sends: the <log> configSet, and one <args>
   with the matched-log options and the reassembly switches only when those
   changed -- an <args> change is a full reload, the <log> one is not. */
export function loggingConfigSets(log, base) {
  const out = [buildLoggingConfigSet(log)], args = {};
  if (JSON.stringify(log?.matched ?? {}) !== JSON.stringify(base?.matched ?? log?.matched ?? {}))
    Object.assign(args, matchedLogArgs(log.matched));
  [["tcp", "tcpSegmentDataReassemble"], ["quic", "quicInitialReassemble"]].forEach(([k, arg]) => {
    if (typeof log?.reasm?.[k] === "boolean" && log.reasm[k] !== (base?.reasm?.[k] ?? log.reasm[k])) args[arg] = log.reasm[k];
  });
  if (Object.keys(args).length) out.push(buildArgsConfigSet(args));
  return out;
}

/* What the device is set to do, for the system status page: the time and
   name servers, the timezone, and -- of the packet handling, the log outputs
   and the services -- only what is switched on. A switch that is off says
   nothing about the device, and listing every one of them would bury the few
   that are on.

   `zone` comes from get_time_zone, everything else from get_config. Labels
   are i18n keys (or plain names where the settings page shows a plain name),
   so the page translates them the same way the settings page does. */
export const SETTINGS_TUNNELS = ["GTP", "GRE", "IPV4", "VXLAN", "MPLS_IN_UDP", "MPLS_IN_GRE", "L2MPLS_IN_UDP", "L2MPLS_IN_GRE"];
export function summarizeSettings(cfg, zone = "") {
  const a = cfg?.args ?? {};
  const list = (...v) => v.map(s_).filter(Boolean);
  const on = (k) => a[k] === true;

  const packet = [];
  if (on("deduplication")) packet.push({ key: "set.dedup", detail: s_(a.deduplicationPorts), all: !s_(a.deduplicationPorts) });
  [["ipFragmentCorrelation", "set.ipFrag"], ["tcpSegmentDataReassemble", "set.tcpSeg"],
    ["quicInitialReassemble", "set.quicInit"], ["sctpDataChunkReconstruct", "set.sctpChunk"],
    ["tryRunXmltoGdp", "set.liveUpdate"]].forEach(([k, key]) => { if (on(k)) packet.push({ key }); });
  const tun = cfg?.filters?.["in-tunnels"] ?? {};
  const tunnels = SETTINGS_TUNNELS.filter((k) => tun[k] === true);
  if (tunnels.length) packet.push({ key: "set.inTunnels", detail: tunnels.join(", ") });
  if (on("s1cCorrelation")) packet.push({ key: "set.mec" });
  const sdwan = [on("grel2Correlation") && "GRE", on("vxlanCorrelation") && "VXLAN"].filter(Boolean);
  if (sdwan.length) packet.push({ key: "set.sdwan", detail: sdwan.join(", ") });
  if (on("encapsulationEncrypt")) packet.push({ key: "set.sdwanEncrypt" });
  const hb = parseHeartbeat(cfg);
  if (hb.enable) packet.push({ key: "set.heartbeat", count: hb.targets.filter((t) => t.enable).length });

  /* each output with the collectors it actually sends to */
  const lg = parseLogging(cfg);
  const dest = (t) => (t.dport ? `${t.dip}:${t.dport}` : t.dip);
  const live = (targets) => (targets ?? []).filter((t) => t.enable && t.dip);
  let logging = [];
  if (lg.enable) logging.push({ label: "NetFlow", targets: live(lg.netflow.targets).map((t) => `${dest(t)} v${t.version}`) });
  if (lg.syslog.enable) logging.push({ key: "set.lgSyslogTitle",
    targets: live(lg.syslog.targets).map((t) => ({ dest: dest(t), type: t.type === "system" ? "system" : "matched" })) });
  [["dns", "set.lgDns"], ["http", "set.lgHttp"], ["ssl", "set.lgTls"]].forEach(([k, key]) => {
    if (lg[k].enable) logging.push({ key, targets: live(lg[k].targets).map(dest) });
  });
  // an output switched on with nowhere to send sends nothing: not worth a line
  logging = logging.filter((x) => x.targets.length > 0);

  /* the management interfaces that are up, as the settings page names them */
  const management = (cfg?.ifcfgs ?? [])
    .filter((f) => /^management/i.test(f?.role ?? "") && f.enable === true && s_(f.ip))
    .map((f) => ({ name: s_(f.name), ip: s_(f.ip), netmask: s_(f.netmask), gateway: s_(f.gateway) }));

  /* the login server, when one is in use (the device uses one at a time) */
  const v = parseViews(cfg);
  const auth = v.tacacsLogin && v.tacacsHost ? { type: "TACACS+", host: v.tacacsHost, port: v.tacacsPort }
    : v.radiusLogin && v.radiusHost ? { type: "RADIUS", host: v.radiusHost, port: v.radiusPort } : null;

  return {
    management,
    auth,
    timeServers: list(a.timeServer, a.timeServer2),
    zone: s_(zone),
    nameServers: list(a.resolveNameServer, a.resolveNameServer2),
    packet,
    logging,
    services: parseServices(cfg).filter((x) => x.enable).map((x) => x.name),
  };
}

const bool_ = (v) => (v ? "True" : "False");
const tagsFor = (t, pad) =>
  `${pad}<enable>${bool_(t.enable)}</enable>\n` +
  `${pad}<dip>${esc(t.dip ?? "")}</dip>\n` +
  `${pad}<dport>${n_(t.dport, 514)}</dport>\n` +
  `${pad}<interfaces>${esc(t.interfaces || "all")}</interfaces>\n` +
  `${pad}<filter>${esc(t.filter ?? "")}</filter>`;

export function buildLoggingConfigSet(log) {
  const nf = log.netflow, sl = log.syslog;
  const nfTargets = nf.targets.map((t) =>
    `      <target>\n${tagsFor(t, "        ")}\n        <version>${n_(t.version, 9)}</version>\n      </target>`).join("\n");
  const slTargets = sl.targets.map((t) => {
    const keys = t.type === "system" ? SYSLOG_SYSTEM_SUBTYPES : SYSLOG_MATCHED_SUBTYPES;
    const sub = keys.map((k) => `          <${k}>${bool_(t.subtype?.[k])}</${k}>`).join("\n");
    return `      <target>\n${tagsFor(t, "        ")}\n        <type>${esc(t.type)}</type>\n` +
      `        <subtype>\n${sub}\n        </subtype>\n      </target>`;
  }).join("\n");

  const dpiBlock = (tag, d, extra = "") => {
    const targets = d.targets.map((t) => `      <target>\n${tagsFor(t, "        ")}\n      </target>`).join("\n");
    return `  <${tag}>\n    <enable>${bool_(d.enable)}</enable>\n    <type>syslog</type>\n` +
      `    <syslog>\n      <port>${esc(d.port)}</port>\n${extra}` +
      (targets ? targets + "\n" : "") + `    </syslog>\n  </${tag}>`;
  };

  return `<configSet reboot="no">\n` +
    `  <log>\n    <enable>${bool_(log.enable)}</enable>\n    <type>${esc(log.type)}</type>\n` +
    `    <netflow>\n      <port>${esc(nf.port)}</port>\n` +
    `      <engine_type>${n_(nf.engine_type)}</engine_type>\n` +
    `      <engine_id>${n_(nf.engine_id)}</engine_id>\n` +
    `      <active_timeout>${n_(nf.active_timeout, 7200)}</active_timeout>\n` +
    `      <inactive_timeout>${n_(nf.inactive_timeout, 60)}</inactive_timeout>\n` +
    `      <tcp_fin_rst_timeout>${n_(nf.tcp_fin_rst_timeout, 5)}</tcp_fin_rst_timeout>\n` +
    (nfTargets ? nfTargets + "\n" : "") + `    </netflow>\n` +
    `    <syslog>\n      <enable>${bool_(sl.enable)}</enable>\n      <port>${esc(sl.port)}</port>\n` +
    (slTargets ? slTargets + "\n" : "") + `    </syslog>\n  </log>\n` +
    dpiBlock("dpidnslog", log.dns,
      `      <active_timeout>${n_(log.dns.active_timeout, 30)}</active_timeout>\n` +
      `      <inactive_timeout>${n_(log.dns.inactive_timeout, 10)}</inactive_timeout>\n` +
      `      <response_only>${bool_(log.dns.response_only)}</response_only>\n` +
      `      <noerror_only>${bool_(log.dns.noerror_only)}</noerror_only>\n`) + "\n" +
    dpiBlock("dpihttplog", log.http) + "\n" +
    dpiBlock("dpissllog", log.ssl,
      `      <ja3>${bool_(log.ssl.ja3)}</ja3>\n      <ja4>${bool_(log.ssl.ja4)}</ja4>\n` +
      (typeof log.ssl.kex === "boolean" ? `      <kex>${bool_(log.ssl.kex)}</kex>\n` : "")) +
    `\n</configSet>`;
}

export function loggingProblems(log, problems = []) {
  const check1 = (where, targets) => (targets ?? []).forEach((t, i) => {
    if (!t.enable) return;
    if (!t.dip) problems.push({ scope: `${where} #${i + 1}`, msg: "collector address is required" });
    else if (validate("ip", t.dip)) problems.push({ scope: `${where} #${i + 1}`, msg: "collector address is not a valid IP" });
    if (validate("port", String(t.dport))) problems.push({ scope: `${where} #${i + 1}`, msg: "invalid port" });
    if (t.interfaces !== undefined && String(t.interfaces).trim() === "")
      problems.push({ scope: `${where} #${i + 1}`, msg: "select at least one interface" });
  });
  const iv = String(log.matched?.interval ?? "").trim();
  if (iv !== "" && !(Number.isInteger(Number(iv)) && Number(iv) >= 1 && Number(iv) <= 86400))
    problems.push({ scope: "syslog", msg: "matched-log interval must be 1 to 86400 seconds" });
  check1("netflow", log.netflow?.targets);
  check1("syslog", log.syslog?.targets);
  check1("dns log", log.dns?.targets);
  check1("http log", log.http?.targets);
  check1("tls log", log.ssl?.targets);
  return problems;
}

/* ===================== log source / interface choices =====================
   Records leave through a management interface or a data port. LOOP ports only
   carry traffic back into the device, so they're never a sensible source, and
   they aren't something you'd scope logging to either. */
const isLoopIface = (iface) => (iface?.type || "").toUpperCase() === "LOOP";

/* Data ports traffic can arrive on. LOOP ports are excluded by default because
   they're never a sensible *source* for an exporter, but logging can still be
   scoped to them, so callers can ask for the full list. */
/* `enabledOnly` leaves out the ports the device has turned off -- a Q16 carries
   sixteen V-ports and a disabled P3 it cannot forward on, and offering all of
   them to pick from is offering a choice that does not work.

   Absent means enabled: only an explicit false hides a port. A config that
   predates the field, or one that omits it, must not lose every port it has. */
export function dataPortNames(cfg, { includeLoop = false, enabledOnly = false } = {}) {
  const names = (cfg?.interfaces ?? [])
    .filter((i) => includeLoop || !isLoopIface(i))
    .flatMap((i) => i.ports ?? [])
    .filter((p) => !enabledOnly || p?.enable !== false)
    .map((p) => p.name)
    .filter(Boolean);
  return sortPortNames([...new Set(names)]);
}

/* The ports a picker should offer: the ones that work, plus any the document
   already names. A port turned off after a chain was written still has to be
   visible there -- hiding it would leave a chain whose ingress the page cannot
   show and the operator cannot correct. */
export function portChoices(enabled, inUse) {
  const seen = new Set(enabled ?? []);
  const extra = (Array.isArray(inUse) ? inUse : String(inUse ?? "").split(","))
    .map((s) => String(s).trim()).filter(Boolean)
    .filter((p) => !seen.has(p) && !/^O\d+$/.test(p) && p !== "0" && p !== "S");
  return extra.length ? sortPortNames([...(enabled ?? []), ...new Set(extra)]) : (enabled ?? []);
}

/* What the operator called each port, keyed by port name.
   A dozen ports named P0..P11 are told apart by nothing else, so every list
   that offers one to choose from should carry this -- see ifacePortLabel. */
export function portDescriptions(cfg) {
  const out = {};
  (cfg?.interfaces ?? []).forEach((i) => (i.ports ?? []).forEach((p) => {
    // a LOOP port nobody described is still to be told from the others in a list: the shipped files say nothing
    const d = String(p?.description ?? "").trim() || (isLoopIface(i) ? "LOOP" : "");
    if (p?.name && d) out[p.name] = d;
  }));
  return out;
}

/* A port as it should read wherever one is offered: "P4 — uplink", or just
   "P4" when it was never named. An <option> takes no markup, which is why
   this is one string and not two spans. */
export function ifacePortLabel(name, descs) {
  const n = String(name ?? "");
  const d = String(descs?.[n] ?? "").trim();
  return d ? `${n} — ${d}` : n;
}

/* Enabled management interfaces, e.g. M0 / M1. */
export function managementPortNames(cfg) {
  return (cfg?.ifcfgs ?? [])
    .filter((f) => /^management/i.test(f.role ?? "") && f.enable === true && f.name)
    .map((f) => f.name);
}

/* Ports a log exporter can send from. */
export const logSourcePorts = (cfg) => [...managementPortNames(cfg), ...dataPortNames(cfg)];

/* The interfaces field is either "all" or a comma list. Selecting every data port
   is the same as "all", so it collapses back to that. */
export function interfacesToList(value, allPorts) {
  const v = String(value ?? "").trim();
  if (v.toLowerCase() === "all") return [...allPorts];
  if (!v) return [];                                  // cleared, not "everything"
  return v.split(",").map((x) => x.trim()).filter(Boolean);
}

export function listToInterfaces(selected, allPorts) {
  const chosen = [...new Set(selected)].filter((p) => allPorts.includes(p));
  if (chosen.length === 0) return "";                       // nothing picked yet
  if (chosen.length === allPorts.length) return "all";      // everything is just "all"
  return sortPortNames(chosen).join(",");
}

/* ===================== flow engine =====================
   Flow tracking itself (v4/v6 on-off plus table sizes) lives under <args>, while
   the three timeouts that decide when a flow is considered finished are carried
   inside <netflow> in the device's XML. They belong together in the UI even
   though they're written back to two different places. */
/* countryLocalNetworks rides with the flow card: the country statistics are a
   by-product of the flow table, and the setting says which addresses are this
   site's own. countryPorts beside it: the ports whose traffic they count, empty
   for every one (engines 2.11.58 / 2.9.72; an older one ignores it, see
   countryPortsKnown). */
export const FLOW_ARGS = ["flow", "flowv6", "flowCacheBaseSize", "flowv6TableSize", "countryLocalNetworks", "countryPorts"];
export const FLOW_TIMEOUTS = ["active_timeout", "inactive_timeout", "tcp_fin_rst_timeout"];

export function parseFlowArgs(cfg) {
  const a = cfg?.args ?? {};
  return {
    flow: a.flow === true,
    flowv6: a.flowv6 === true,
    flowCacheBaseSize: n_(a.flowCacheBaseSize, 0),
    flowv6TableSize: n_(a.flowv6TableSize, 0),
    countryLocalNetworks: typeof a.countryLocalNetworks === "string" ? a.countryLocalNetworks : "",
    countryPorts: typeof a.countryPorts === "string" ? formatPortList(parsePortList(a.countryPorts)) : "",
  };
}

export function flowProblems(flow, problems = []) {
  if (flow.flow && !(flow.flowCacheBaseSize > 0))
    problems.push({ scope: "flow", msg: "IPv4 flow table size must be greater than zero" });
  if (flow.flowv6 && !(flow.flowv6TableSize > 0))
    problems.push({ scope: "flow", msg: "IPv6 flow table size must be greater than zero" });
  const { bad } = parseCountryLocalNetworks(flow.countryLocalNetworks);
  if (bad.length)
    problems.push({ scope: "flow", msg: `countryLocalNetworks: not an IPv4 or IPv6 address or network: ${bad.join(", ")}` });
  return problems;
}

/* ===================== flow service catalogue =====================
   statisticsFlowService tells the device which protocol/port combinations to
   group together when it reports per-service traffic. The wire format packs each
   service into one semicolon-separated chunk: the protocol/port pairs first, then
   the display name last, e.g.

     TCP/443,UDP/443,HTTPS;UDP/53,TCP/53,DNS                              */
export function parseFlowServices(value) {
  return String(value ?? "").split(";").map((chunk) => chunk.trim()).filter(Boolean)
    .map((chunk) => {
      const parts = chunk.split(",").map((p) => p.trim()).filter(Boolean);
      const ports = [], rest = [];
      parts.forEach((p) => {
        const m = p.match(/^([A-Za-z]+)\/(\d+)$/);
        if (m) ports.push({ proto: m[1].toUpperCase(), port: Number(m[2]) });
        else rest.push(p);
      });
      return { name: rest.join(" ") || "", ports };
    })
    .filter((s) => s.ports.length || s.name);
}

export function buildFlowServices(services) {
  return (services ?? [])
    .filter((s) => s.ports?.length && s.name)
    .map((s) => [...s.ports.map((p) => `${p.proto}/${p.port}`), s.name].join(","))
    .join(";");
}

export const mkFlowService = () => ({ name: "", ports: [{ proto: "TCP", port: 80 }] });

export function flowServiceProblems(services, problems = []) {
  (services ?? []).forEach((s, i) => {
    const where = `service #${i + 1}`;
    if (!s.name.trim()) problems.push({ scope: where, msg: "a service needs a name" });
    if (!s.ports?.length) problems.push({ scope: where, msg: "add at least one protocol and port" });
    (s.ports ?? []).forEach((p) => {
      if (validate("port", String(p.port))) problems.push({ scope: where, msg: `invalid port ${p.port}` });
    });
  });
  return problems;
}

/* ===================== login authentication (RADIUS / TACACS+) ===================== */
export function parseViews(cfg) {
  const v = cfg?.views ?? {};
  return {
    radiusLogin: v.radiusLogin === true, radiusHost: s_(v.radiusHost),
    radiusPort: n_(v.radiusPort, 1812), radiusSecret: s_(v.radiusSecret),
    tacacsLogin: v.tacacsLogin === true, tacacsHost: s_(v.tacacsHost),
    tacacsPort: n_(v.tacacsPort, 49), tacacsSecret: s_(v.tacacsSecret),
  };
}

export function buildViewsConfigSet(v) {
  const row = (k, val) => `    <${k}>${typeof val === "boolean" ? bool_(val) : esc(String(val))}</${k}>`;
  return `<configSet reboot="no">\n  <views>\n` +
    [["radiusLogin", v.radiusLogin], ["radiusHost", v.radiusHost], ["radiusPort", n_(v.radiusPort, 1812)],
     ["radiusSecret", v.radiusSecret], ["tacacsLogin", v.tacacsLogin], ["tacacsHost", v.tacacsHost],
     ["tacacsPort", n_(v.tacacsPort, 49)], ["tacacsSecret", v.tacacsSecret]]
      .map(([k, val]) => row(k, val)).join("\n") +
    `\n  </views>\n</configSet>`;
}

export function viewsProblems(v, problems = []) {
  const one = (on, host, port, label) => {
    if (!on) return;
    if (!host) problems.push({ scope: label, msg: "server address is required" });
    else if (validate("ip", host) && !/^[\w.-]+$/.test(host))
      problems.push({ scope: label, msg: "server address is not a valid host or IP" });
    if (validate("port", String(port))) problems.push({ scope: label, msg: "invalid port" });
  };
  one(v.radiusLogin, v.radiusHost, v.radiusPort, "RADIUS");
  one(v.tacacsLogin, v.tacacsHost, v.tacacsPort, "TACACS+");
  // only one external authentication server can be in charge at a time
  if (v.radiusLogin && v.tacacsLogin)
    problems.push({ scope: "login", msg: "enable either RADIUS or TACACS+, not both" });
  return problems;
}

/* ===================== firmware update =====================
   update_download_check returns "downloaded,total" in bytes. The download is only
   finished when both numbers agree and the total is non-zero — a total of 0 means
   the device hasn't started (or has lost) the transfer. */
export function parseDownloadProgress(text) {
  const [a, b] = String(text ?? "").trim().split(",");
  const done = n_(a, 0), total = n_(b, 0);
  return { done, total, ratio: total > 0 ? Math.min(1, done / total) : 0, complete: total > 0 && done >= total };
}

/* update_check answers with a version string when an update is available, and
   with something else (empty, "no", an error page) when there isn't. */
/* Where the device looks for releases. It is a Synology FileStation, reached
   by host and port out of <args>; both are editable because the box in the lab
   is not the box at a customer site. */
export const DEFAULT_UPDATE_SERVER = { server: "update.packetx.biz", port: "1069" };

export const parseUpdateServer = (cfg) => ({
  server: String(cfg?.args?.updateServer ?? "").trim() || DEFAULT_UPDATE_SERVER.server,
  port: String(cfg?.args?.updateServerPort ?? "").trim() || DEFAULT_UPDATE_SERVER.port,
});

/* Why this address cannot be saved, or "" when it can. A host name or an IP:
   the device resolves whatever it is given, so the only thing worth refusing
   is something that cannot be either. */
export function updateServerProblem({ server, port } = {}) {
  const host = String(server ?? "").trim();
  if (!host) return "address required";
  if (/\s/.test(host) || !/^[A-Za-z0-9._-]+$/.test(host)) return "not a valid host or IP";
  const p = String(port ?? "").trim();
  if (!/^\d+$/.test(p) || +p < 1 || +p > 65535) return "port must be 1-65535";
  return "";
}

export function parseUpdateCheck(text, ok = true) {
  const v = String(text ?? "").trim();
  if (/^\d+(\.\d+)+$/.test(v)) return { version: v };
  /* "already the latest version" is the only other thing a successful check
     says. Everything else is a reason it could not be made -- and those two
     used to be one case on the page, so a device that could not reach the
     release server at all reported itself as up to date. */
  if (ok) return { upToDate: true };
  return { error: v };
}

/* Where the device answers after a factory reset. Every other setting is
   discarded, so whatever management address it is reachable on now is gone and
   the session dies with it — the UI has to say this before the reset, not after,
   and say where to continue. Kept here rather than inside the translations so
   the address appears once. */
export const FACTORY_MGMT_IP = "192.168.1.150";

/* ===================== internal accounts =====================
   The device stores password hashes, never the password: every account call
   sends a plain SHA-256 hex digest of it, unsalted. Web Crypto is async, so is
   this. Available in the browser and under Node, so it can be tested.

   Verified against the device's own account: sha256("packetx") is
   5ba7ad93c78984d6afe97b5e053865165019fd10e1faaec2e5831731ded3a30c. */
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* The device answers an unauthenticated request to the account endpoints with
   404, not 401. Reading that as "this firmware has no account management" was
   wrong — every device tested serves them once signed in — and it turned a
   lapsed session into a message telling the user the feature did not exist.
   Treat both as "sign in again"; anything else reports its status. */
export function accountsErrorKey(status) {
  return (status === 404 || status === 401) ? "set.acctSignIn" : null;
}

/* This account is the device's own and the server refuses to delete it; say so
   in the UI rather than offering a button that cannot work. */
/* No account is special by name any more: the device keeps at least one
   administrator, and that is the only rule. The constant stays for pages
   written against the old one. */
export const UNDELETABLE_USER = "packetx";

/* GET /list_user answers {"user_list":[["packetx","admin"], ...]} — pairs, not
   objects. Anything malformed is dropped rather than rendered as "undefined". */
export function parseUserList(payload) {
  let data = payload;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch { return []; } }
  const rows = data?.user_list;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => Array.isArray(r) && typeof r[0] === "string" && r[0].trim())
    .map((r) => {
      const role = typeof r[1] === "string" ? r[1] : "";
      // the level is the third column; a pywww from before levels sends two
      return { name: r[0].trim(), role, priv: r.length > 2 ? privLevel(r[2]) : roleToPriv(role) };
    });
}
/* One's own level is not changed from here -- a slip would lock the page
   on the spot -- and the last administrator can be neither demoted nor
   deleted: the device refuses, so the page does not offer it. */
export const userLevelFixed = (name, me) => !!me && name === me;
export const isLastAdmin = (user, users) =>
  privLevel(user?.priv) === PRIV.ADMIN && (users ?? []).filter((u) => privLevel(u.priv) === PRIV.ADMIN).length === 1;

/* Why a new account cannot be created, or null when it can. Checked here so the
   button can stay disabled instead of relying on the server to say no. */
export function newUserProblem(name, pass, confirm, existing = []) {
  const n = String(name ?? "").trim();
  if (!n) return "name required";
  if (!/^[A-Za-z0-9._-]+$/.test(n)) return "letters, digits, . _ - only";
  if (existing.some((u) => u.name.toLowerCase() === n.toLowerCase())) return "already exists";
  if (!pass) return "password required";
  if (pass !== confirm) return "passwords do not match";
  return null;
}

/* With RADIUS or TACACS+ login enabled the device authenticates against that
   server, and these local accounts only get a look in when it cannot be reached.
   Creating one and finding it rejected is a confusing way to learn that, so the
   UI says it up front. */
export function internalAccountsNoteKey({ radiusLogin, tacacsLogin } = {}) {
  // One message whichever is on. Naming the server, and having a separate
  // wording for "both", read as though internal and remote accounts worked side
  // by side. They do not: remote auth takes over entirely and these are only
  // reachable when it is not.
  return (radiusLogin || tacacsLogin) ? "set.acctFallbackOnly" : null;
}

/* Same, for changing the signed-in account's own password.

   `username` must be the account the device says is signed in. The cookie that
   carries it is HttpOnly, so document.cookie cannot see it — reading it there
   and falling back to a default meant every password change was aimed at that
   default account instead of the user's own. Without a name, refuse. */
export function changePasswordProblem(oldPass, next, confirm, username) {
  if (!String(username ?? "").trim()) return "signed-in account unknown";
  if (!oldPass) return "current password required";
  if (!next) return "new password required";
  if (next !== confirm) return "passwords do not match";
  if (next === oldPass) return "new password matches the old one";
  return null;
}



/* ===================== instant packet capture =====================
   A short-lived capture: one output writing to a storage volume, and one chain
   feeding it from the chosen ingress ports. It is submitted as a complete <run>
   to submit_instant, which the device applies alongside the running config and
   tears down once the output's seconds-to-live expire. */

export function buildInstantCapture({ ports, filter, stl, storage, dir }) {
  const inPorts = (Array.isArray(ports) ? ports : String(ports ?? "").split(","))
    .map((p) => String(p).trim()).filter(Boolean).join(",");
  const fid = String(filter ?? "").trim();
  return `<run>` +
    `<output id="777" stl="${n_(stl, 5)}">` +
      `<port>${esc(storage ?? "")}</port>` +
      `<dir>${esc(dir ?? "snapshot")}</dir>` +
    `</output>` +
    `<chain>` +
      `<in>${esc(inPorts)}</in>` +
      (fid ? `<fid>${esc(fid)}</fid>` : "") +
      `<out>O777</out>` +
    `</chain>` +
  `</run>`;
}

/* Which of a chain's outputs change the packet. Everything but the mirror
   group writes on it -- a rewrite, an encapsulation, a generated reply -- while
   dir/dip/sport/dport only copy it somewhere. */
/* VLAN tagging is left out on purpose. It changes the packet, but it is what
   the detour this page offers adds -- warning about an output we just created
   would be the page objecting to its own advice -- and a tag is not what makes
   a capture misleading about the traffic. An output that tags and does
   something else still counts. */
const OUT_MODS_NOT_A_RISK = new Set(["Q", "QinQ"]);
const rewritesPacket = (o) => (o?.mods ?? []).some((m) => m && m.k && !OUT_MODS_NOT_A_RISK.has(m.k)
  && (OUT_MOD_INDEX[m.k]?.grp ?? "rewrite") !== "mirror");

/* A capture is another output on the same packet as everything else the chains
   do with it, so an output that rewrites the packet can reach it first and the
   file then holds the rewritten bytes rather than what arrived. This finds the
   custom outputs the chosen ingress ports already feed, so the page can say so.
   Only a warning: whether the rewrite lands before the capture is the device's
   business, and a capture that might show rewritten packets is still worth
   taking when that is understood. */
export function captureRewriteRisk(doc, ports) {
  const chosen = new Set((Array.isArray(ports) ? ports : String(ports ?? "").split(","))
    .map((p) => String(p).trim()).filter(Boolean));
  if (!chosen.size) return [];
  const byId = new Map((doc?.outputs ?? []).map((o) => ["O" + o.id, o]));
  const found = new Map();                       // O-id -> { id, port, name, via:Set }
  for (const c of doc?.chains ?? []) {
    const ins = String(c.ports || "").split(",").map((p) => p.trim()).filter(Boolean);
    const via = ins.filter((p) => chosen.has(p));
    if (!via.length) continue;
    (function walk(n) {
      if (!n) return;
      if (n.t === "out" && n.ports) {
        String(n.ports).split(",").map((x) => x.trim()).filter(Boolean).forEach((tok) => {
          const o = byId.get(tok);
          if (!o || !rewritesPacket(o)) return;
          const hit = found.get(tok) ?? { id: tok, port: o.port || "", name: o.name || o.alt || "", via: new Set() };
          via.forEach((p) => hit.via.add(p));
          found.set(tok, hit);
        });
      }
      ["match", "notmatch"].forEach((k) => walk(n[k]));
      (n.children ?? []).forEach(walk);
    })(c.tree);
  }
  return [...found.values()].map((h) => ({ ...h, via: [...h.via] }))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/* Every port the configuration already names -- a chain's ingress, somewhere a
   chain sends to, and the port an output, input or action sits on. A LOOP port
   that appears in none of them is free to carry a detour; one that appears in
   any of them already has traffic of its own. */
function portsInUse(doc) {
  const used = new Set();
  const add = (v) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean).forEach((p) => used.add(p));
  for (const c of doc?.chains ?? []) {
    add(c.ports);
    (function walk(n) {
      if (!n) return;
      if (n.t === "out") add(n.ports);
      ["match", "notmatch"].forEach((k) => walk(n[k]));
      (n.children ?? []).forEach(walk);
    })(c.tree);
  }
  /* An output names a port of its own, which is where its traffic actually
     leaves -- "O2" in a chain says nothing about it. Detouring through that
     port would put the detour in the middle of somebody else's egress. */
  for (const o of doc?.outputs ?? []) add(o.port);
  for (const i of doc?.inputs ?? []) add(i.port);
  for (const a of doc?.actions ?? []) { add(a.port); add(a.portA); add(a.portB); }
  return used;
}

/* VLAN ids the configuration already uses, so a detour tag collides with
   nothing: what outputs and chains add, and what filters match on. */
function vlansInUse(doc) {
  const used = new Set();
  const n = (v) => { const x = parseInt(v, 10); if (Number.isFinite(x)) used.add(x); };
  for (const o of doc?.outputs ?? []) (o.mods ?? []).forEach((m) => { if (m?.k === "Q" || m?.k === "QinQ") n(m.val); });
  for (const a of doc?.actions ?? []) (a.mods ?? []).forEach((m) => { if (m?.k === "Q" || m?.k === "QinQ") n(m.val); });
  for (const f of doc?.filters ?? []) (function walk(node) {
    if (!node) return;
    if (node.t === "find" && /vlan/i.test(node.field ?? "")) n(node.val);
    (node.children ?? []).forEach(walk);
  })(f.root);
  for (const c of doc?.chains ?? []) {
    n(c.inVlan?.vlanid);
    (function walk(node) {
      if (!node) return;
      if (node.t === "out") n(node.vlanid);
      ["match", "notmatch"].forEach((k) => walk(node[k]));
    })(c.tree);
  }
  return used;
}

/* Rewrite the configuration so the outputs that would change the packet sit
   behind a LOOP port: the chain the capture is on sends to the LOOP port, and
   a chain coming back from it sends to the output. The packet is captured on
   its first pass and rewritten on its second.

   When there is a free LOOP port for every output, each output gets one of its
   own (method "loop"): the chain sends to that LOOP port in the output's place
   and a plain chain from it reaches the output -- no tag, no filter, no extra
   output, nothing for anyone reading the result to puzzle out.

   Only when there are fewer free LOOP ports than outputs (method "vlan") does
   one LOOP port carry all of them, with one chain bringing them all back. What
   tells them apart is a VLAN tag: an output per destination adds one on the
   way to the LOOP port, and the chain coming back strips it with
   <in vlantype="stripping">, so no action is needed for that.

   The tag is on an output rather than on the <out> element because one <out>
   carries one tag: <out>O9,O10</out> could not tell two rewriting outputs
   apart, and <out>O9,P5</out> would have tagged the copy going to P5 as well.

   The ordering is the firmware's: fcdata_find matches the filters, then
   work_action and work_in_handle apply the ingress actions and the chain's own
   in-vlan handling, then the packet is emitted (dpdk/main.c, src/main.c). So
   the filters still see the tag that the same chain is about to strip.

   Only the chains the capture is actually on are changed; anything else still
   reaches the output directly, which is what it did before.

   Returns { ok, method, loop, loops, need, free, pairs, doc } -- `loops` the
   LOOP ports the plan takes, `loop` the first of them -- or { ok: false } when
   there is no free LOOP port to route through. */
export function buildLoopFix(doc, ports, loopPorts) {
  const risky = captureRewriteRisk(doc, ports);
  const used = portsInUse(doc);
  const free = [...new Set((loopPorts ?? []).map((p) => String(p).trim()).filter((p) => p && !used.has(p)))];
  if (!risky.length) return { ok: false, need: 0, free: free.length, pairs: [] };
  if (!free.length) return { ok: false, need: 1, free: 0, pairs: [] };

  const chosen = new Set((Array.isArray(ports) ? ports : String(ports ?? "").split(","))
    .map((p) => String(p).trim()).filter(Boolean));
  const next = JSON.parse(JSON.stringify(doc ?? {}));
  next.filters = next.filters ?? []; next.chains = next.chains ?? []; next.outputs = next.outputs ?? [];
  // the chains the capture is on send each rewriting output's share to its detour instead
  const reroute = (byOutput) => {
    for (const c of next.chains) {
      const ins = String(c.ports || "").split(",").map((p) => p.trim()).filter(Boolean);
      if (!ins.some((p) => chosen.has(p))) continue;
      (function walk(n) {
        if (!n) return;
        if (n.t === "out" && n.ports) {
          // each destination swaps for its own detour; anything else is left alone
          n.ports = String(n.ports).split(",").map((x) => x.trim()).filter(Boolean)
            .map((tok) => byOutput.get(tok)?.detour ?? tok).join(",");
        }
        ["match", "notmatch"].forEach((k) => walk(n[k]));
        (n.children ?? []).forEach(walk);
      })(c.tree);
    }
  };

  if (free.length >= risky.length) {
    const pairs = risky.map((r, i) => ({ output: r.id, port: r.port, name: r.name, via: r.via,
                                         loop: free[i], vlan: null, filter: null, detour: free[i] }));
    reroute(new Map(pairs.map((p) => [p.output, p])));
    pairs.forEach((p) => next.chains.push({ cid: nid(), ports: p.loop, tree: mkOut(p.output) }));
    return { ok: true, method: "loop", loop: pairs[0].loop, loops: pairs.map((p) => p.loop),
             need: risky.length, free: free.length, pairs, doc: next };
  }

  const loop = free[0];
  const takenVlan = vlansInUse(doc);
  const nextVlan = (() => { let v = 3001; return () => { while (takenVlan.has(v)) v += 1; takenVlan.add(v); return v++; }; })();
  let nextFilterId = Math.max(0, ...(doc?.filters ?? []).map((f) => Number(f.id) || 0)) + 1;
  let nextOutId = Math.max(0, ...(doc?.outputs ?? []).map((o) => Number(o.id) || 0)) + 1;

  const pairs = risky.map((r) => {
    const vlan = nextVlan();
    const filter = {
      id: nextFilterId++, name: `${loop} vlan ${vlan}`, sessionBase: "no", matchedlog: "no",
      blockifempty: "no", fattrs: {},
      root: { id: nid(), t: "or", children: [{ id: nid(), t: "find", field: "vlan.id", rel: "==", val: String(vlan) }] },
    };
    /* The tag goes on an output of its own rather than on the <out> element.
       One <out> carries one tag, so a node that sends to two rewriting outputs
       -- <out>O9,O10</out> -- could not tell them apart, and a node that also
       sends to a plain port would have tagged that copy too. An output per
       destination has neither problem. */
    const detour = {
      id: nextOutId++, name: `${loop} vlan ${vlan} for ${r.id}`, port: loop,
      mods: [{ id: nid(), k: "Q", op: "add", val: String(vlan), attrs: {} }], oattrs: {},
    };
    next.filters.push(filter);
    next.outputs.push(detour);
    return { output: r.id, port: r.port, name: r.name, via: r.via, loop, vlan,
             filter: "F" + filter.id, detour: "O" + detour.id };
  });

  reroute(new Map(pairs.map((p) => [p.output, p])));

  /* One chain back, testing each tag in turn: the chain strips the tag on the
     way in, and every packet that came through the detour matches exactly one
     of the filters. */
  const back = pairs.reduceRight((rest, p) => ({
    id: nid(), t: "branch", fids: p.filter, fidOp: "or",
    match: mkOut(p.output), notmatch: rest,
  }), mkUnset());
  next.chains.push({ cid: nid(), ports: loop, inVlan: { vlantype: "stripping" }, tree: back });
  return { ok: true, method: "vlan", loop, loops: [loop], need: risky.length, free: free.length, pairs, doc: next };
}

export function captureProblems(opts, problems = []) {
  const ports = Array.isArray(opts.ports) ? opts.ports : [];
  if (ports.length === 0) problems.push({ scope: "capture", msg: "choose at least one interface to capture from" });
  if (!opts.storage) problems.push({ scope: "capture", msg: "choose a storage volume" });
  if (!String(opts.dir ?? "").trim()) problems.push({ scope: "capture", msg: "a directory is required" });
  if (!(n_(opts.stl, 0) > 0)) problems.push({ scope: "capture", msg: "seconds to live must be greater than zero" });
  return problems;
}

/* Storage volumes offered for capture — only the ones that are switched on. */
export function parseStorages(payload) {
  const list = Array.isArray(payload) ? payload : (payload?.storages ?? payload?.storage ?? []);
  return (list ?? [])
    .filter((s) => s && s.name && s.enable !== false)
    .map((s) => ({
      name: s.name,
      // KB in use. The device sends df's "1%" as usage and the KB as used, so
      // reading usage first turned every volume into "0 KB used".
      usage: n_(s.used ?? s.usage, 0),
      available: n_(s.available ?? s.avail ?? s.free, 0),
      dir: s.dir ?? "",
      // a network storage whose server does not answer (pywww 1.50.47 / 1.48.53): listed, not asked
      silent: s.silent === true,
    }));
}

/* ---- the storage card (Settings > System, 2.377.0) ----
   A storage is an entry of config.json's "storages": device, file-system
   type and mount options, mounted on its directory at boot. get_storages
   lists them all, with df's figures for a mounted one and -- pywww 1.50.44 /
   1.48.50 on -- "dir" and what is mounted there now ("mounted", "source").
   H1 is the box's memory and is not edited; a disk mounted inside H1 is a
   row of its own named "H1/sda1", not editable either. */
export function parseStorageRows(payload) {
  const list = Array.isArray(payload) ? payload : (payload?.storages ?? []);
  return (list ?? []).filter((s) => s && s.name).map((s) => {
    const used = n_(s.used, 0), available = n_(s.available, 0);
    const sub = String(s.name).includes("/");
    return {
      name: String(s.name), enable: s.enable === true, sub,
      editable: !sub && s.editable !== false && s.name !== "H1",
      type: String(s.type ?? ""), dev: String(s.dev ?? ""), options: String(s.options ?? ""),
      dir: String(s.dir ?? ""),
      // null: an older pywww that does not say; then df's row is the evidence
      mounted: typeof s.mounted === "boolean" ? s.mounted : (s.enable === true && (used > 0 || available > 0) ? true : null),
      source: String(s.source ?? ""),
      // the running configuration's outputs that write to it ([] when the pywww does not say)
      usedBy: Array.isArray(s.used_by) ? s.used_by.map(String) : [],
      silent: s.silent === true,
      used, available, total: used + available,
    };
  });
}
/* Mount options as a list of key[=value]; get and set one key, keeping the
   rest in place, so the NFS helper fields can write addr=, clientaddr= and
   vers= into options the reader also typed by hand. */
export function mountOptGet(opts, key) {
  for (const o of String(opts ?? "").split(",")) {
    const i = o.indexOf("=");
    if ((i < 0 ? o : o.slice(0, i)).trim() === key) return i < 0 ? "" : o.slice(i + 1).trim();
  }
  return null;
}
export function mountOptSet(opts, key, value) {
  const parts = String(opts ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const at = parts.findIndex((o) => (o.includes("=") ? o.slice(0, o.indexOf("=")) : o) === key);
  if (value === null || value === undefined || value === "") {
    if (at >= 0) parts.splice(at, 1);
  } else if (at >= 0) parts[at] = `${key}=${value}`;
  else parts.push(`${key}=${value}`);
  return parts.join(",");
}
/* "server:/path" apart; an NFS device that is not one gives empty parts. */
export function nfsDevParts(dev) {
  const m = /^([^:/\s][^:\s]*):(\/.*)$/.exec(String(dev ?? "").trim());
  return m ? { server: m[1], path: m[2] } : { server: "", path: "" };
}
/* The MIPS line's kernels (the SDK's 3.10) are built without NFS 4.1 -- a
   vers=4.1 mount oopsed in .189's kernel -- so 4.0 there; the arm64 line 4.2. */
export const defaultNfsVers = (fwVersion) => (firmwareRestartsOnly(fwVersion) ? "4.2" : "4.0");
export const nfsVersChoices = (fwVersion) => (firmwareRestartsOnly(fwVersion) ? ["4.2", "4.1", "4.0"] : ["4.0"]);
/* What a new NFS storage starts with: neither line has mount.nfs, so the
   options go to the kernel as they are and must carry the server's address
   (addr=) and this box's (clientaddr=). hard,timeo=600 is what a card's H2
   on its host runs (GRISM Manager's DEPLOY.md). */
export function nfsDefaultOptions({ vers, server, client }) {
  let o = `vers=${vers || "4.2"},proto=tcp`;
  if (server) o = mountOptSet(o, "addr", server);
  if (client) o = mountOptSet(o, "clientaddr", client);
  return o + ",hard,timeo=600,noatime";
}
const stgIpNum = (s) => String(s).split(".").reduce((a, n) => a * 256 + Number(n), 0);
/* This box's address toward a server: the enabled management address whose
   network holds it, else the first enabled one. ifaces: [{ip, netmask, enable}]. */
export function pickClientAddr(server, ifaces) {
  const on = (ifaces ?? []).filter((f) => f && isIPv4(f.ip) && !/^false$/i.test(String(f.enable ?? "true")));
  if (isIPv4(server)) {
    const s = stgIpNum(server);
    const hit = on.find((f) => isIPv4(f.netmask) && ((stgIpNum(f.ip) ^ s) & stgIpNum(f.netmask)) === 0);
    if (hit) return hit.ip;
  }
  return on.length ? on[0].ip : "";
}
const STG_TYPE_RE = /^[a-z0-9][a-z0-9._-]{0,15}$/;
const STG_DEV_RE = /^[A-Za-z0-9_.,:/@+=[\]-]{1,255}$/;
const STG_OPT_RE = /^[A-Za-z0-9_.,:/@+=-]{0,255}$/;
/* What stops a storage from being applied -- the rules pywww's storagetest
   checks again. Keys of i18n. A storage switched off may keep half-typed
   settings: only what is given is checked then. */
export function storageProblems(d, fwVersion = "") {
  const out = [], on = !!d.enable;
  const type = String(d.type ?? "").trim(), dev = String(d.dev ?? "").trim(), opts = String(d.options ?? "").trim();
  if (on && !type) out.push("stg.noType");
  else if (type && !STG_TYPE_RE.test(type)) out.push("stg.badType");
  if (on && !dev) out.push("stg.noDev");
  else if (dev && !STG_DEV_RE.test(dev)) out.push("stg.badDev");
  if (opts && !STG_OPT_RE.test(opts)) out.push("stg.badOpts");
  if ((type === "nfs4" || type === "nfs") && dev) {
    const p = nfsDevParts(dev);
    if (!p.server || !p.path) out.push("stg.badNfsDev");
    else if (on && mountOptGet(opts, "addr") === null) out.push("stg.noAddr");
    if (fwVersion && !firmwareRestartsOnly(fwVersion)
        && /(^|,)\s*((nfs)?vers=4\.[1-9]|minorversion=[1-9])/.test(opts)) out.push("stg.mips40");
  }
  return out;
}
/* What applying it takes. Both engines count their storages when they start
   and set each one's recorder up again at every reload: a storage that stays
   on is mounted and reloaded, one switched on or off needs the engine
   started again -- an engine restart on arm64, a reboot on MIPS, whose
   engine cannot start twice in one boot. */
export function storageApplyKind(base, draft, fwVersion) {
  if (!!base?.enable === !!draft?.enable) return "reload";
  return firmwareRestartsOnly(fwVersion) ? "restart" : "reboot";
}
/* The configSet the device records a storage's settings with (what the 6.5
   console sent, reboot left to the caller). An emptied element changes
   nothing, so emptied options go in as "defaults", mount's own word for none,
   and an empty type or device is left out. */
export function buildStorageConfigSet(draft, base) {
  const esc = (s) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const type = String(draft.type ?? "").trim(), dev = String(draft.dev ?? "").trim();
  const opts = String(draft.options ?? "").trim() || (String(base?.options ?? "").trim() ? "defaults" : "");
  const parts = [`<enable>${draft.enable ? "True" : "False"}</enable>`];
  if (type) parts.push(`<type>${esc(type)}</type>`);
  if (opts) parts.push(`<options>${esc(opts)}</options>`);
  if (dev) parts.push(`<dev>${esc(dev)}</dev>`);
  return `<configSet reboot="no"><storages><find name="${esc(draft.name)}">${parts.join("")}</find></storages></configSet>`;
}

/* nginx refuses a request body over this (client_max_body_size 1G) before
   pywww ever sees it, so a bigger file can only end in a bare 413. */
export const UPLOAD_MAX_BYTES = 1024 * 1024 * 1024;

/* Will these files fit where they are going? availableKB is df's free figure
   for the volume (null when it is not known, and then the device decides). A
   file that replaces one of the same name gives that file's bytes back. */
export function uploadSpaceCheck(files, availableKB, existing = []) {
  const have = new Map((existing ?? []).filter((f) => !f.isDir).map((f) => [f.name, n_(f.bytes, 0)]));
  const need = (files ?? []).reduce((s, f) => s + n_(f.size, 0), 0);
  const tooBig = (files ?? []).filter((f) => n_(f.size, 0) > UPLOAD_MAX_BYTES).map((f) => f.name);
  if (availableKB === null || availableKB === undefined) return { need, free: null, fits: true, tooBig };
  const back = (files ?? []).reduce((s, f) => s + (have.get(f.name) ?? 0), 0);
  const free = n_(availableKB, 0) * 1024 + back;
  return { need, free, fits: need <= free, tooBig };
}

/* get_storage_file_list rows are [kind, name, bytes, modified], where kind is 0
   for a directory and 1 for a file. Listing a volume without a directory answers
   a bare array; listing a directory answers { file_list: [...] }. Directories sort
   first so a listing reads top-down, then files newest first. */
export function parseStorageFiles(payload, { storage, dir } = {}) {
  const rows = Array.isArray(payload) ? payload : (payload?.file_list ?? []);
  return (rows ?? [])
    .filter((r) => Array.isArray(r) && r.length >= 2)
    // an upload in progress is written to ".upload-XXXX.part" and renamed when
    // it completes; it is not a file anyone can use yet
    .filter((r) => !/^\.upload-.*\.part$/.test(String(r[1])))
    .map((r) => {
      const name = String(r[1]);
      const isDir = Number(r[0]) === 0;
      return {
        name, isDir,
        bytes: n_(r[2], 0),
        modified: String(r[3] ?? ""),
        href: isDir ? "" : captureFileHref(storage, dir, name),
      };
    })
    .sort((a, b) => (a.isDir === b.isDir
      ? (a.isDir ? a.name.localeCompare(b.name)
                 : (b.modified.localeCompare(a.modified) || a.name.localeCompare(b.name)))
      : (a.isDir ? -1 : 1)));
}

/* Directory names for a storage volume. */
export const parseStorageDirs = (payload) =>
  parseStorageFiles(payload).filter((r) => r.isDir).map((r) => r.name);

/* The capture page's folder dropdown: the volume's top-level folders in name
   order (an ext filesystem's lost+found is nobody's capture folder), with the
   folder now chosen kept in the list when it is deeper than the top -- walked
   into below -- or not listed (yet). */
export function captureFolderChoices(topDirs, dir) {
  const cur = String(dir ?? "").replace(/^\/+|\/+$/g, "");
  const list = [...new Set((Array.isArray(topDirs) ? topDirs : []).map((d) => String(d ?? "").trim())
    .filter((d) => d && d !== "lost+found"))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  if (cur && !list.includes(cur)) list.push(cur);
  return list;
}

/* What the capture page remembers of its last use: interfaces, filter,
   seconds, the volume and, per volume, the folder last used on it. Kept per
   device -- a GRISM Manager serves every node's Studio from one origin, so one
   key would hand one node's ports and folders to another. */
export const capturePrefKey = (apiBase) => (apiBase ? `capture@${apiBase}` : "capture");
export function restoredCapture(saved) {
  const s = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  const stl = Math.trunc(Number(s.stl));
  const dirs = s.dirs && typeof s.dirs === "object" && !Array.isArray(s.dirs)
    ? Object.fromEntries(Object.entries(s.dirs).filter(([k, v]) => k && typeof v === "string")) : {};
  return {
    ports: Array.isArray(s.ports) ? [...new Set(s.ports.filter((p) => typeof p === "string" && p))] : [],
    filter: typeof s.filter === "string" ? s.filter : "",
    stl: stl >= 1 && stl <= 3600 ? stl : 5,
    storage: typeof s.storage === "string" ? s.storage : "",
    dirs,
  };
}
/* The folder to open a volume on: the one last used there, else the default. */
export const captureDirFor = (saved, storage, fallback = "snapshot") =>
  saved?.dirs && Object.prototype.hasOwnProperty.call(saved.dirs, storage) ? saved.dirs[storage] : fallback;

/* Path helpers for walking into and back out of directories. */
export const joinDir = (dir, name) => [dir, name].map((p) => String(p ?? "").replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/");
export const parentDir = (dir) => String(dir ?? "").replace(/^\/+|\/+$/g, "").split("/").slice(0, -1).join("/");
export const dirCrumbs = (dir) => {
  const parts = String(dir ?? "").replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join("/") }));
};

/* The path an <input> filepath uses, e.g. H1/snapshot/capture.pcap */
/* The management-access allow list as typed: entries split on commas, spaces
   or new lines, each an IPv4 address or a network in CIDR form. Normalised the
   way pywww stores them (a /32 is the bare address), duplicates dropped.
   bad holds the first entry that is neither. */
export function parseAllowList(text) {
  const entries = [];
  for (const tok of String(text ?? "").split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(tok);
    const octets = m ? m.slice(1, 5).map(Number) : [];
    const len = m && m[5] !== undefined ? Number(m[5]) : 32;
    if (!m || octets.some((o) => o > 255) || len > 32) return { entries, bad: tok };
    const n = ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3];
    const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
    const net = (n & mask) >>> 0;
    const addr = [net >>> 24, (net >>> 16) & 255, (net >>> 8) & 255, net & 255].join(".");
    const e = len === 32 ? addr : `${addr}/${len}`;
    if (!entries.includes(e)) entries.push(e);
  }
  return { entries, bad: null };
}

/* Whether ip falls inside one of the entries -- what saving the list would do
   to the session saving it. */
export function allowListCovers(entries, ip) {
  const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? ""));
  if (!m) return false;
  const n = ((Number(m[1]) << 24) >>> 0) + (Number(m[2]) << 16) + (Number(m[3]) << 8) + Number(m[4]);
  return entries.some((e) => {
    const [a, l] = e.split("/"); const len = l === undefined ? 32 : Number(l);
    const p = a.split(".").map(Number);
    const net = ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
    const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
    return ((n & mask) >>> 0) === ((net & mask) >>> 0);
  });
}

export const storagePath = (storage, dir, name) =>
  [storage, dir, name].map((p) => String(p ?? "").replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/");

/* The other way round: the volume and directory a stored path lives in --
   "H1/sda1/raw.pcap" is volume H1, directory "sda1". null for an empty path or
   one with no file part. */
export function storageLocationOf(path) {
  const parts = String(path ?? "").split("/").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  return { storage: parts[0], dir: parts.slice(1, -1).join("/") };
}

/* A .tmp file is still being written by the device — downloading it would give a
   truncated capture, so it isn't offered until the device renames it. */
export const isPartialCapture = (name) => /\.tmp$/i.test(String(name ?? "").trim());

/* The Go app's file manager served these; it is gone, and nginx answers 404
   for anything it does not list, so the link goes to pywww now. The three parts
   travel separately rather than as one path, because that is what the endpoint
   checks -- a volume, an optional directory under it, and a file name. */
const trimSlashes = (p) => String(p ?? "").replace(/^\/+|\/+$/g, "");
export const captureFileHref = (storage, dir, name) => {
  const q = new URLSearchParams({ name: trimSlashes(storage), dir: trimSlashes(dir), filename: trimSlashes(name) });
  return `/grism/task/download_storage_file?${q}`;
};

/* ===================== live capture: pcap parsing =====================
   The capture page tails the .tmp file the device is writing and decodes the
   packets in the browser. The firmware writes classic pcap with pre-swapped
   header constants, so a MIPS (big-endian) build produces a little-endian
   file and an arm64 build a big-endian one -- the reader takes its byte order
   from the magic instead of assuming either. */

/* Incremental pcap reader. feed() takes the next slice of the file (in order)
   and returns the complete records in it; a record cut off mid-way stays
   buffered until the rest arrives, which is the normal state of a tail. After
   an error the reader stays stopped -- the tail resyncs by starting a fresh
   reader on the next file, whose rotation guarantees a clean header. */
export function createPcapReader() {
  let buf = new Uint8Array(0);
  const r = { le: true, nanos: false, linktype: 1, headerSeen: false, error: null };
  r.feed = (chunk) => {
    const out = [];
    if (r.error || !chunk) return out;
    const c = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    if (c.length) {
      const n = new Uint8Array(buf.length + c.length);
      n.set(buf, 0); n.set(c, buf.length);
      buf = n;
    }
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let off = 0;
    if (!r.headerSeen) {
      if (buf.length < 24) return out;
      const m = view.getUint32(0, true);
      if (m === 0xa1b2c3d4 || m === 0xa1b23c4d) r.le = true;
      else if (m === 0xd4c3b2a1 || m === 0x4d3cb2a1) r.le = false;
      else { r.error = "not a pcap file"; return out; }
      r.nanos = m === 0xa1b23c4d || m === 0x4d3cb2a1;
      r.linktype = view.getUint32(20, r.le);
      r.headerSeen = true;
      off = 24;
    }
    while (buf.length - off >= 16) {
      const caplen = view.getUint32(off + 8, r.le);
      const origlen = view.getUint32(off + 12, r.le);
      /* the firmware's snaplen is 65535; anything larger means we are not
         looking at a record boundary, and walking on would never recover */
      if (caplen > 0x40000 || origlen > 0x40000) { r.error = "corrupt record"; break; }
      if (buf.length - off - 16 < caplen) break;
      const sec = view.getUint32(off, r.le);
      const frac = view.getUint32(off + 4, r.le);
      out.push({
        tsMs: sec * 1000 + frac / (r.nanos ? 1e6 : 1e3),
        caplen, origlen,
        data: buf.slice(off + 16, off + 16 + caplen),
      });
      off += 16 + caplen;
    }
    if (off) buf = buf.slice(off);
    return out;
  };
  return r;
}

const hx8 = (b) => b.toString(16).padStart(2, "0");
export const macStr = (u8, o) => Array.from(u8.slice(o, o + 6), hx8).join(":");
export const ip4Str = (u8, o) => `${u8[o]}.${u8[o + 1]}.${u8[o + 2]}.${u8[o + 3]}`;
export function ip6Str(u8, o) {
  const g = [];
  for (let i = 0; i < 8; i++) g.push((u8[o + i * 2] << 8) | u8[o + i * 2 + 1]);
  // standard "::" compression: the longest run of zero groups, min length 2
  let best = -1, bestLen = 0, run = -1;
  for (let i = 0; i < 8; i++) {
    if (g[i] === 0) { if (run < 0) run = i; const len = i - run + 1; if (len > bestLen) { best = run; bestLen = len; } }
    else run = -1;
  }
  if (bestLen < 2) return g.map((x) => x.toString(16)).join(":");
  return g.slice(0, best).map((x) => x.toString(16)).join(":") + "::" +
         g.slice(best + bestLen).map((x) => x.toString(16)).join(":");
}

const TCP_FLAG_NAMES = [[0x20, "URG"], [0x10, "ACK"], [0x08, "PSH"], [0x04, "RST"], [0x02, "SYN"], [0x01, "FIN"]];
const tcpFlagStr = (f) => TCP_FLAG_NAMES.filter(([m]) => f & m).map(([, n]) => n).join(", ");

const DNS_TYPES = { 1: "A", 2: "NS", 5: "CNAME", 6: "SOA", 12: "PTR", 15: "MX", 16: "TXT", 28: "AAAA", 33: "SRV", 65: "HTTPS", 255: "ANY" };
const ICMP_TYPES = { 0: "Echo reply", 3: "Destination unreachable", 5: "Redirect", 8: "Echo request", 11: "Time exceeded" };
const ICMP6_TYPES = { 1: "Destination unreachable", 128: "Echo request", 129: "Echo reply", 133: "Router solicitation", 134: "Router advertisement", 135: "Neighbor solicitation", 136: "Neighbor advertisement", 137: "Redirect" };

/* A DNS name, following compression pointers. Pointer offsets are relative to
   the start of the DNS message (base), not the packet. The jump budget is the
   guard: a crafted pointer loop must cost a few iterations, not the page. */
function dnsName(u8, off, end, base) {
  const parts = [];
  let jumps = 0, next = -1, o = off;
  while (o < end) {
    const len = u8[o];
    if (len === 0) { if (next < 0) next = o + 1; break; }
    if ((len & 0xc0) === 0xc0) {
      if (o + 1 >= end) break;
      if (next < 0) next = o + 2;
      if (++jumps > 20) break;
      o = base + (((len & 0x3f) << 8) | u8[o + 1]);
      continue;
    }
    if (o + 1 + len > end) break;
    parts.push(String.fromCharCode(...u8.subarray(o + 1, o + 1 + len)));
    o += 1 + len;
  }
  return { name: parts.join("."), next: next < 0 ? end : next };
}

function decodeDns(u8, o, end, layers) {
  if (end - o < 12) return null;
  const u16 = (i) => (u8[i] << 8) | u8[i + 1];
  const flags = u16(o + 2);
  const qr = flags >> 15, rcode = flags & 0xf;
  const qd = u16(o + 4), an = u16(o + 6);
  const fields = [
    ["Transaction ID", "0x" + u16(o).toString(16).padStart(4, "0")],
    ["Type", qr ? "response" : "query"],
    ["Questions", qd], ["Answers", an],
  ];
  if (qr && rcode) fields.push(["Reply code", rcode]);
  let p = o + 12;
  const qs = [];
  for (let i = 0; i < Math.min(qd, 10) && p < end; i++) {
    const { name, next } = dnsName(u8, p, end, o);
    if (next + 4 > end) break;
    const t = DNS_TYPES[u16(next)] || String(u16(next));
    qs.push(`${t} ${name}`);
    fields.push(["Query", `${name} (${t})`]);
    p = next + 4;
  }
  const answers = [];
  for (let i = 0; i < Math.min(an, 10) && p < end; i++) {
    const { name, next } = dnsName(u8, p, end, o);
    if (next + 10 > end) break;
    const t = u16(next), rdlen = u16(next + 8), rd = next + 10;
    if (rd + rdlen > end) break;
    let val = "";
    if (t === 1 && rdlen === 4) val = ip4Str(u8, rd);
    else if (t === 28 && rdlen === 16) val = ip6Str(u8, rd);
    else if (t === 2 || t === 5 || t === 12) val = dnsName(u8, rd, end, o).name;
    answers.push(val || name);
    fields.push(["Answer", `${name} ${DNS_TYPES[t] || t}${val ? " " + val : ""}`]);
    p = rd + rdlen;
  }
  layers.push({ name: "DNS", fields });
  return qr ? `response ${answers.filter(Boolean).join(", ") || qs.join(", ")}`
            : `query ${qs.join(", ")}`;
}

/* One captured packet, decoded layer by layer for the live view. Every read is
   bounds-checked against what was captured: a snaplen-truncated packet decodes
   as far as its bytes go and stops, it does not throw.

   A packet inside a tunnel -- GRE (L2GRE, plain IP, ERSPAN) or VXLAN -- is
   decoded through to what it carries: src/dst/proto/info and f describe that
   packet, `via` names the tunnel, and the layers run outermost first. */
export function decodePacket(u8, linktype = 1, depth = 0) {
  const layers = [];
  /* f holds the same packet as values rather than as text, so the filter can
     compare on them -- ip.addr == 10.0.0.0/8, tcp.port >= 1024 -- instead of
     hunting substrings in the row. */
  const f = { len: u8.length, vlan: [] };
  const res = { src: "", dst: "", proto: "", info: "", layers, f };
  const u16 = (i) => i + 1 < u8.length ? (u8[i] << 8) | u8[i + 1] : 0;
  if (linktype !== 1 || u8.length < 14) {
    res.proto = "DATA";
    res.info = `${u8.length} bytes` + (linktype !== 1 ? ` (link type ${linktype})` : "");
    f.proto = res.proto;
    return res;
  }
  res.src = macStr(u8, 6); res.dst = macStr(u8, 0);
  f.ethSrc = res.src; f.ethDst = res.dst;
  let o = 12, etype = u16(12);
  const vlans = [];
  while ((etype === 0x8100 || etype === 0x88a8) && o + 6 <= u8.length) {
    f.vlan.push(u16(o + 2) & 0x0fff);
    vlans.push(u16(o + 2) & 0x0fff);
    o += 4; etype = u16(o);
  }
  /* At or below 1500 the field is a length, not a type: the frame is IEEE
     802.3 and an LLC header follows. Calling it a type produced protocols like
     "0x0026" for the STP and SNAP frames any switch port carries. */
  const is8023 = etype <= 1500;
  layers.push({ name: is8023 ? "IEEE 802.3" : "Ethernet",
    fields: [["Destination", macStr(u8, 0)], ["Source", macStr(u8, 6)],
             is8023 ? ["Length", etype] : ["Type", "0x" + etype.toString(16).padStart(4, "0")]] });
  vlans.forEach((v) => layers.push({ name: "802.1Q VLAN", fields: [["VLAN ID", v]] }));
  const l3 = o + 2;

  if (is8023) {
    if (l3 + 3 > u8.length) { res.proto = "LLC"; f.proto = "LLC"; res.info = `${Math.max(0, u8.length - l3)} bytes`; return res; }
    const dsap = u8[l3], ssap = u8[l3 + 1];
    layers.push({ name: "LLC", fields: [["DSAP", "0x" + hx8(dsap)], ["SSAP", "0x" + hx8(ssap)], ["Control", "0x" + hx8(u8[l3 + 2])]] });
    if (dsap === 0xaa && ssap === 0xaa && l3 + 8 <= u8.length) {
      const oui = Array.from(u8.subarray(l3 + 3, l3 + 6), hx8).join(":");
      const pid = "0x" + u16(l3 + 6).toString(16).padStart(4, "0");
      layers.push({ name: "SNAP", fields: [["OUI", oui], ["PID", pid]] });
      res.proto = "SNAP"; res.info = `OUI ${oui}, PID ${pid}`; f.proto = res.proto;
    } else {
      const LSAP = { 0x06: "IP", 0x42: "STP", 0xe0: "IPX", 0xf0: "NetBIOS", 0xfe: "OSI" };
      res.proto = LSAP[dsap] || "LLC";
      res.info = dsap === 0x42 ? "Spanning Tree BPDU" : `DSAP 0x${hx8(dsap)}, SSAP 0x${hx8(ssap)}`;
      f.proto = res.proto;
    }
    return res;
  }
  return decodeNetwork(u8, l3, etype, res, depth);
}

/* How many tunnels deep the decode follows. A packet is free to nest them
   without end, and each level is another decode of the same bytes. */
const TUNNEL_DEPTH = 2;
const GRE_TYPES = { 0x0800: "IPv4", 0x86dd: "IPv6", 0x6558: "Ethernet", 0x88be: "ERSPAN", 0x880b: "PPP", 0x8847: "MPLS" };
const hex4 = (n) => n.toString(16).padStart(4, "0");

/* Everything above the link layer, from the network header at l3 whose
   ethertype is etype. Apart from decodePacket it is what a tunnel that
   carries a network header directly -- plain GRE -- is decoded with. */
function decodeNetwork(u8, l3, etype, res, depth) {
  const { layers, f } = res;
  const u16 = (i) => i + 1 < u8.length ? (u8[i] << 8) | u8[i + 1] : 0;
  const u32 = (i) => ((u16(i) << 16) >>> 0) + u16(i + 2);
  /* What a tunnel carries is a packet in its own right. Decode it and let the
     row be about that -- the conversation, rather than the two tunnel
     endpoints that are the same on every row -- with the tunnel's own headers
     kept as the leading layers. The carried packet's fields become the row's,
     and the tunnel's hang off them as .outer so the filter can ask about
     either. `type` is the ethertype when a network header follows directly,
     0 for a whole Ethernet frame.

     Nothing is decrypted, and nothing needs to be: with Encapsulation Encrypt
     on, the engine has already decrypted a tunnel packet by the time any
     output -- the capture included -- sees it. It leaves the outer IP header
     as it arrived, so that header's length runs past the end of the frame;
     the caller's end is the frame's, never the header's alone. */
  const carried = (from, to, type = 0) => {
    if (depth >= TUNNEL_DEPTH || to - from < (type === 0x86dd ? 40 : type ? 20 : 14)) return;
    const sub = u8.subarray(from, to);
    const d = type
      ? decodeNetwork(sub, 0, type, { src: "", dst: "", proto: "", info: "", layers: [], f: { len: sub.length, vlan: [] } }, depth + 1)
      : decodePacket(sub, 1, depth + 1);
    for (const l of d.layers) layers.push(l);
    res.src = d.src; res.dst = d.dst; res.proto = d.proto; res.info = d.info;
    res.via = d.via ? `${f.proto}/${d.via}` : f.proto;
    let g = d.f;
    res.f = g;
    g.len = f.len;                    // one frame, however much of it is tunnel
    while (g.outer) g = g.outer;
    g.outer = f;
  };

  if (etype === 0x0806 && l3 + 28 <= u8.length) {           // ARP
    const op = u16(l3 + 6);
    const sip = ip4Str(u8, l3 + 14), tip = ip4Str(u8, l3 + 24);
    layers.push({ name: "ARP", fields: [["Operation", op === 1 ? "request" : op === 2 ? "reply" : op], ["Sender MAC", macStr(u8, l3 + 8)], ["Sender IP", sip], ["Target MAC", macStr(u8, l3 + 18)], ["Target IP", tip]] });
    res.src = sip; res.dst = tip; res.proto = "ARP";
    f.ipSrc = sip; f.ipDst = tip; f.proto = "ARP";
    f.ipSrcN = u32(l3 + 14); f.ipDstN = u32(l3 + 24);
    res.info = op === 1 ? `Who has ${tip}? Tell ${sip}` : op === 2 ? `${sip} is at ${macStr(u8, l3 + 8)}` : `op ${op}`;
    return res;
  }

  let l4 = -1, ipProto = -1, l4end = u8.length;
  if (etype === 0x0800 && l3 + 20 <= u8.length) {            // IPv4
    const ihl = (u8[l3] & 0xf) * 4;
    const totlen = u16(l3 + 2), fragfl = u16(l3 + 6);
    const fragoff = fragfl & 0x1fff;
    ipProto = u8[l3 + 9];
    res.src = ip4Str(u8, l3 + 12); res.dst = ip4Str(u8, l3 + 16);
    f.ipSrc = res.src; f.ipDst = res.dst; f.ipProto = ipProto; f.ttl = u8[l3 + 8];
    f.ipSrcN = u32(l3 + 12); f.ipDstN = u32(l3 + 16);
    layers.push({ name: "IPv4", fields: [["Source", res.src], ["Destination", res.dst], ["Protocol", protocolName(ipProto)], ["TTL", u8[l3 + 8]], ["Total length", totlen], ...(fragfl & 0x4000 ? [["Flags", "DF"]] : []), ...(fragoff || (fragfl & 0x2000) ? [["Fragment offset", fragoff * 8]] : [])] });
    l4 = l3 + ihl;
    l4end = Math.min(u8.length, l3 + totlen);
    if (fragoff > 0) {                                        // not the first fragment: no L4 header in it
      res.proto = protocolName(ipProto).split(" ")[0]; f.proto = res.proto;
      res.info = `Fragment (offset ${fragoff * 8})`;
      return res;
    }
  } else if (etype === 0x86dd && l3 + 40 <= u8.length) {      // IPv6
    res.src = ip6Str(u8, l3 + 8); res.dst = ip6Str(u8, l3 + 24);
    f.ipSrc = res.src; f.ipDst = res.dst; f.ttl = u8[l3 + 7];
    let next = u8[l3 + 6];
    layers.push({ name: "IPv6", fields: [["Source", res.src], ["Destination", res.dst], ["Next header", protocolName(next)], ["Hop limit", u8[l3 + 7]], ["Payload length", u16(l3 + 4)]] });
    let p = l3 + 40;
    for (let i = 0; i < 8 && (next === 0 || next === 43 || next === 44 || next === 60); i++) {
      if (p + 8 > u8.length) break;
      const hlen = next === 44 ? 8 : (u8[p + 1] + 1) * 8;
      next = u8[p]; p += hlen;
    }
    ipProto = next; l4 = p; f.ipProto = ipProto;
    l4end = Math.min(u8.length, l3 + 40 + u16(l3 + 4));
  } else {
    /* GRISM's own heartbeat frames use the IPX ethertype, so a capture on one
       of these devices is full of them -- name what will actually be seen. */
    const ETHERTYPES = { 0x8137: "IPX", 0x8035: "RARP", 0x8847: "MPLS", 0x88cc: "LLDP", 0x8809: "LACP" };
    res.proto = ETHERTYPES[etype] || "0x" + etype.toString(16).padStart(4, "0");
    f.proto = res.proto;
    res.info = `${u8.length - l3} bytes`;
    return res;
  }

  if (ipProto === 6 && l4 + 20 <= u8.length) {                // TCP
    const sport = u16(l4), dport = u16(l4 + 2);
    const doff = (u8[l4 + 12] >> 4) * 4, flags = u8[l4 + 13];
    const paylen = Math.max(0, l4end - l4 - doff);
    layers.push({ name: "TCP", fields: [["Source port", portLabel(sport)], ["Destination port", portLabel(dport)], ["Sequence", u32(l4 + 4)], ["Acknowledgment", u32(l4 + 8)], ["Flags", tcpFlagStr(flags) || "none"], ["Window", u16(l4 + 14)], ["Payload", paylen]] });
    res.proto = "TCP"; f.proto = "TCP";
    f.tcpSrc = sport; f.tcpDst = dport; f.tcpFlags = tcpFlagStr(flags);
    res.info = `${sport} → ${dport} [${tcpFlagStr(flags) || "none"}] Len=${paylen}`;
    if ((sport === 53 || dport === 53) && paylen > 14) {
      const dns = decodeDns(u8, l4 + doff + 2, l4end, layers);  // DNS over TCP: 2-byte length first
      if (dns) { res.proto = "DNS"; f.proto = "DNS"; res.info = dns; }
    }
    if (paylen > 0) layers.push({ name: "Payload", fields: [["Length", paylen]] });
  } else if (ipProto === 17 && l4 + 8 <= u8.length) {         // UDP
    const sport = u16(l4), dport = u16(l4 + 2), ulen = u16(l4 + 4);
    layers.push({ name: "UDP", fields: [["Source port", portLabel(sport)], ["Destination port", portLabel(dport)], ["Length", Math.max(0, ulen - 8)]] });
    res.proto = "UDP"; f.proto = "UDP";
    f.udpSrc = sport; f.udpDst = dport;
    res.info = `${sport} → ${dport} Len=${Math.max(0, ulen - 8)}`;
    if (sport === 53 || dport === 53 || sport === 5353 || dport === 5353) {
      const dns = decodeDns(u8, l4 + 8, l4end, layers);
      if (dns) { res.proto = sport === 5353 || dport === 5353 ? "MDNS" : "DNS"; f.proto = res.proto; res.info = dns; }
    }
    /* VXLAN: its destination port, and the flag that says a VNI is present.
       The reserved bits are for a receiver to ignore, so they are. */
    if (dport === 4789 && (u8[l4 + 8] & 0x08) && l4 + 16 <= l4end) {
      const vni = u32(l4 + 12) >>> 8;
      layers.push({ name: "VXLAN", fields: [["VNI", vni]] });
      res.proto = "VXLAN"; f.proto = "VXLAN";
      res.info = `VNI ${vni}, ${l4end - l4 - 16} bytes`;
      carried(l4 + 16, l4end);
    }
  } else if (ipProto === 1 && l4 + 4 <= u8.length) {          // ICMP
    const t = u8[l4], code = u8[l4 + 1];
    const name = ICMP_TYPES[t] || `type ${t}`;
    layers.push({ name: "ICMP", fields: [["Type", `${t} (${name})`], ["Code", code], ...(t === 0 || t === 8 ? [["Identifier", u16(l4 + 4)], ["Sequence", u16(l4 + 6)]] : [])] });
    res.proto = "ICMP"; f.proto = "ICMP"; f.icmpType = t;
    res.info = name + (t === 0 || t === 8 ? ` id=${u16(l4 + 4)} seq=${u16(l4 + 6)}` : "");
  } else if (ipProto === 58 && l4 + 4 <= u8.length) {         // ICMPv6
    const t = u8[l4];
    const name = ICMP6_TYPES[t] || `type ${t}`;
    layers.push({ name: "ICMPv6", fields: [["Type", `${t} (${name})`], ["Code", u8[l4 + 1]]] });
    res.proto = "ICMPv6"; f.proto = "ICMPv6"; f.icmpType = t; res.info = name;
  } else if (ipProto === 47 && l4 + 4 <= u8.length) {         // GRE
    const gfl = u16(l4), gtype = u16(l4 + 2);
    const gname = GRE_TYPES[gtype];
    const gf = [["Protocol type", gname ? `${gname} (0x${hex4(gtype)})` : "0x" + hex4(gtype)]];
    let g = l4 + 4;
    if (gfl & 0xc000) g += 4;                                 // checksum and offset
    if (gfl & 0x2000) { gf.push(["Key", u32(g)]); g += 4; }
    if (gfl & 0x1000) { gf.push(["Sequence", u32(g)]); g += 4; }
    layers.push({ name: "GRE", fields: gf });
    res.proto = "GRE"; f.proto = "GRE";
    res.info = `${gname || "0x" + hex4(gtype)}, ${Math.max(0, l4end - g)} bytes`;
    /* Version 0 only, and not with a source route: PPTP's GRE and a route
       list both put something else where the payload would start. */
    if ((gfl & 0x4007) === 0 && g <= l4end) {
      if (gtype === 0x6558) carried(g, l4end);                // L2GRE: a whole frame
      else if (gtype === 0x0800 || gtype === 0x86dd) carried(g, l4end, gtype);
      else if (gtype === 0x88be) {
        /* ERSPAN. Type II says so with the sequence bit and puts eight bytes
           of its own in front of the mirrored frame; type I has neither. */
        res.proto = "ERSPAN"; f.proto = "ERSPAN";
        if (gfl & 0x1000) {
          if (g + 8 > l4end) return res;
          layers.push({ name: "ERSPAN", fields: [["Session", u16(g + 2) & 0x03ff], ["VLAN", u16(g) & 0x0fff]] });
          g += 8;
        }
        carried(g, l4end);
      }
    }
  } else {
    res.proto = protocolName(ipProto).split(" ")[0]; f.proto = res.proto;
    res.info = `${Math.max(0, l4end - l4)} bytes`;
  }
  return res;
}

/* The row as the filter's plain words see it: the columns, lowercased. The
   tunnel a packet came out of is one of them, so "gre" still finds it now that
   the protocol column names what it carried. */
export const packetRowText = (d) =>
  `${d.src} ${d.dst} ${d.proto}${d.via ? " " + d.via : ""} ${d.info}`.toLowerCase();

/* A packet that came out of a tunnel answers for the tunnel too: its own
   fields, then those of each set of headers it was carried in (f.outer). So
   ip.addr finds the tunnel endpoints as well as the hosts talking through
   them, vlan.id either tag, and "proto == gre" the packet itself. The frame
   length is the exception -- there is one frame, and f.len is all of it. */
const acrossTunnels = (read) => (f) => {
  if (!f.outer) return read(f);
  let all = [];
  for (let x = f; x; x = x.outer) all = all.concat(read(x));
  return all;
};
const fieldReaders = (table, whole = []) => Object.fromEntries(Object.entries(table)
  .map(([name, read]) => [name, whole.includes(name) ? read : acrossTunnels(read)]));

/* The fields a filter term can name, and how to read one off a decoded packet.
   The names are the ones anyone who has used Wireshark will try first; a field
   that can hold two values at once (either end of a conversation) answers with
   both, and a comparison against it holds when either side matches. */
export const PACKET_FIELDS = fieldReaders({
  "eth.src": (f) => f.ethSrc, "eth.dst": (f) => f.ethDst,
  "eth.addr": (f) => [f.ethSrc, f.ethDst],
  "ip.src": (f) => f.ipSrc, "ip.dst": (f) => f.ipDst,
  "ip.addr": (f) => [f.ipSrc, f.ipDst],
  "ip.proto": (f) => f.ipProto, "ip.ttl": (f) => f.ttl,
  "vlan": (f) => f.vlan, "vlan.id": (f) => f.vlan,
  "tcp.srcport": (f) => f.tcpSrc, "tcp.dstport": (f) => f.tcpDst,
  "tcp.port": (f) => [f.tcpSrc, f.tcpDst], "tcp.flags": (f) => f.tcpFlags,
  "udp.srcport": (f) => f.udpSrc, "udp.dstport": (f) => f.udpDst,
  "udp.port": (f) => [f.udpSrc, f.udpDst],
  "port": (f) => [f.tcpSrc, f.tcpDst, f.udpSrc, f.udpDst],
  "icmp.type": (f) => f.icmpType,
  "proto": (f) => f.proto, "frame.len": (f) => f.len, "len": (f) => f.len,
}, ["frame.len", "len"]);
/* The same addresses as numbers (set at decode time), so a CIDR term is one
   mask-and-compare per packet instead of re-parsing the dotted string. IPv6
   has no numeric form here and simply never matches a v4 prefix. */
const PACKET_FIELDS_N = fieldReaders({
  "ip.src": (f) => f.ipSrcN, "ip.dst": (f) => f.ipDstN,
  "ip.addr": (f) => [f.ipSrcN, f.ipDstN],
});

/* An IPv4 address as a number, for prefix comparisons. IPv6 is compared as
   text: "ip.addr == 2001:db8::1" is exact, and a v6 prefix is a substring
   term away, which is not worth 128-bit arithmetic here. */
function ip4num(v) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(v ?? "").trim());
  if (!m) return null;
  let n = 0;
  for (let i = 1; i <= 4; i++) { const b = Number(m[i]); if (b > 255) return null; n = n * 256 + b; }
  return n;
}
/* "10.0.0.0/8" as a test, so a filter can name a network and not just a host. */
function cidrTest(value) {
  const m = /^(.+)\/(\d{1,2})$/.exec(String(value ?? "").trim());
  if (!m) return null;
  const base = ip4num(m[1]), bits = Number(m[2]);
  if (base === null || bits > 32) return null;
  const mask = bits === 0 ? 0 : (-1 << (32 - bits)) >>> 0;
  const want = (base & mask) >>> 0;
  return (v) => {
    const n = typeof v === "number" ? v : ip4num(v);
    return n !== null && ((n & mask) >>> 0) === want;
  };
}

/* One "field op value" test. Strings compare case-insensitively and exactly;
   "contains" is the substring form. A field with two values matches when
   either does -- and != is read as "neither", which is what someone filtering
   "ip.addr != 10.0.0.1" means, whatever a stricter reading would say. */
function fieldTerm(name, op, value) {
  const read = PACKET_FIELDS[name];
  if (!read) return null;
  let cidr = (op === "==" || op === "!=") ? cidrTest(value) : null;
  // prefer the numeric form of the address when the decode provides one
  const readN = cidr ? PACKET_FIELDS_N[name] : null;
  const num = Number(value);
  const numeric = value !== "" && Number.isFinite(num);
  const low = String(value).toLowerCase();
  const one = (v) => {
    if (v === undefined || v === null || v === "") return false;
    if (cidr) return cidr(v);
    if (op === "contains") return String(v).toLowerCase().includes(low);
    if (numeric && typeof v === "number") {
      switch (op) {
        case "==": return v === num; case "!=": return v !== num;
        case ">": return v > num; case ">=": return v >= num;
        case "<": return v < num; case "<=": return v <= num;
      }
    }
    const sv = String(v).toLowerCase();
    switch (op) {
      case "==": return sv === low; case "!=": return sv !== low;
      case ">": return sv > low; case ">=": return sv >= low;
      case "<": return sv < low; case "<=": return sv <= low;
    }
    return false;
  };
  return (ctx) => {
    const v = (readN ? readN(ctx.f || {}) : undefined) ?? read(ctx.f || {});
    const vals = Array.isArray(v) ? v.filter((x) => x !== undefined && x !== null) : [v];
    if (!vals.length) return false;
    // "neither end is that" rather than "some end is not that"
    return op === "!=" ? vals.every(one) : vals.some(one);
  };
}

/* The filter box over the packet list. Two kinds of term: a named field with a
   comparison -- ip.addr == 10.0.0.0/8, tcp.port >= 1024, proto == dns -- and a
   bare substring matched against the row as it is displayed. not / and / or and
   parentheses go over the top of both. Juxtaposition means and, so "tcp 443"
   reads the way anyone would expect it to, and a phrase that contains an
   operator word is quoted.

   Returns a matcher, or the reason one could not be built -- an expression that
   does not parse has to say so, because the alternative is a list that has
   quietly stopped showing anything and no way to tell that from "no matches".
   The haystack is expected already lowercased; the needles are lowercased here. */
export function parseFilterExpr(text) {
  const src = String(text ?? "").trim();
  if (!src) return { ok: true, empty: true, test: () => true, fields: [] };

  const toks = [];
  const re = /\s*(\(|\)|"([^"]*)"|'([^']*)'|[<>!=]=|[<>=]|[^\s()<>=]+)/gy;
  let m, at = 0;
  re.lastIndex = 0;
  while (at < src.length && (m = re.exec(src))) {
    at = re.lastIndex;
    if (m[2] !== undefined || m[3] !== undefined) { toks.push({ t: "s", v: m[2] ?? m[3] }); continue; }
    const raw = m[1];
    if (raw === "(" || raw === ")") { toks.push({ t: raw }); continue; }
    if (/^([<>!=]=|[<>=])$/.test(raw)) { toks.push({ t: "op", v: raw === "=" ? "==" : raw }); continue; }
    // "!tcp" is the same as "not tcp"; the bang binds to what follows it
    let word = raw;
    while (word.startsWith("!") && word.length > 1) { toks.push({ t: "not" }); word = word.slice(1); }
    const low = word.toLowerCase();
    if (low === "and" || low === "&&") toks.push({ t: "and" });
    else if (low === "or" || low === "||") toks.push({ t: "or" });
    else if (low === "not" || low === "!") toks.push({ t: "not" });
    else if (low === "contains") toks.push({ t: "op", v: "contains" });
    else toks.push({ t: "s", v: word });
  }

  let i = 0;
  const peek = () => toks[i];
  const fail = (code) => { throw new Error(code); };
  const parseOr = () => {
    let left = parseAnd();
    while (peek()?.t === "or") { i++; const right = parseAnd(), l = left; left = (s) => l(s) || right(s); }
    return left;
  };
  const parseAnd = () => {
    let left = parseNot();
    for (;;) {
      const p = peek();
      if (!p || p.t === "or" || p.t === ")") break;
      if (p.t === "and") i++;
      const right = parseNot(), l = left;
      left = (s) => l(s) && right(s);
    }
    return left;
  };
  const parseNot = () => {
    if (peek()?.t === "not") { i++; const inner = parseNot(); return (s) => !inner(s); }
    return parseAtom();
  };
  const parseAtom = () => {
    const p = peek();
    if (!p) fail("operand");
    if (p.t === "(") {
      i++;
      const inner = parseOr();
      if (peek()?.t !== ")") fail("unbalanced");
      i++;
      return inner;
    }
    if (p.t === ")") fail("unbalanced");
    if (p.t === "and" || p.t === "or" || p.t === "op") fail("operand");
    i++;
    /* A known field name followed by a comparison is a field term. A name we
       do not know is left as a substring, so a filter never breaks because it
       happens to contain a dot. */
    const next = peek();
    if (next?.t === "op") {
      const name = p.v.toLowerCase();
      if (!PACKET_FIELDS[name]) fail("field");
      i++;
      const val = peek();
      if (!val || val.t !== "s") fail("operand");
      i++;
      const term = fieldTerm(name, next.v, val.v);
      if (!term) fail("field");
      return term;
    }
    const needle = p.v.toLowerCase();
    // an empty quoted string would match every row, which is never the intent
    if (!needle) fail("operand");
    return (ctx) => ctx.text.includes(needle);
  };

  try {
    const built = parseOr();
    if (i < toks.length) fail("unbalanced");
    /* Called with a packet, or with just its text -- the text form keeps the
       plain substring case (and its tests) readable. */
    const test = (ctx) => built(typeof ctx === "string" ? { text: ctx, f: {} } : ctx);
    return { ok: true, test };
  } catch (e) {
    const k = e.message;
    return { ok: false, error: k === "operand" || k === "field" ? k : "unbalanced" };
  }
}

/* A capture file is not simply un-.tmp'd when it closes. The firmware inserts
   the time the capture ended (fcdata_output_pcap_dir_file_close splits the name
   at its last underscore), so raw_<start>_<usec>.pcap.tmp is renamed to
   raw_<start>_<end>_<usec>.pcap -- and a live view that rebuilt the name by
   dropping ".tmp" asked for a file that was never there.

   So resolve it against the listing instead of rebuilding it. All that is
   relied on is that the finished file keeps the head and the tail of the name
   it was written under, which leaves the date format free to change.

   An empty capture is unlinked rather than renamed, so no match is a real
   answer: the file is gone, not missing. */
export function finishedCaptureName(tmpName, names = []) {
  const t = String(tmpName ?? "");
  if (!isPartialCapture(t)) return "";
  const stem = t.replace(/\.tmp$/i, "");
  const cut = stem.lastIndexOf("_");
  if (cut < 0) return names.includes(stem) ? stem : "";
  const head = stem.slice(0, cut), tail = stem.slice(cut);
  return (names ?? [])
    .filter((n) => n !== t && n.startsWith(head) && n.endsWith(tail))
    // the untouched name is the same shape, so prefer the longer match: that is
    // the one carrying the end timestamp
    .sort((a, b) => b.length - a.length)[0] || "";
}

/* Wall-clock time of a capture, to the microsecond, as every packet analyser
   prints it. Local time, because that is what the device's own log lines and
   the file name are in. */
export function fmtPacketTime(tsMs) {
  const d = new Date(tsMs);
  const p2 = (n) => String(n).padStart(2, "0");
  const us = String(Math.min(999999, Math.round((tsMs % 1000) * 1000))).padStart(6, "0");
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${us}`;
}

/* Classic hex+ascii dump for the packet detail pane. */
export function hexDump(u8, max = 4096) {
  const lines = [];
  const n = Math.min(u8.length, max);
  for (let o = 0; o < n; o += 16) {
    const row = u8.subarray(o, Math.min(o + 16, n));
    const hex = Array.from(row, hx8).join(" ");
    const ascii = Array.from(row, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    lines.push(o.toString(16).padStart(4, "0") + "  " + hex.padEnd(47) + "  " + ascii);
  }
  if (u8.length > max) lines.push(`… ${u8.length - max} more bytes`);
  return lines;
}

/* ===================== traffic generator defaults =====================
   A newly created generator should produce sensible traffic straight away, so
   the fields that must be filled in get a working starting value. The MAC
   addresses come from the device itself — see parsePortMacs. */
export const TRAFFIC_GEN_DEFAULTS = {
  protocol: "UDP",
  packet_size: "512",
  payload_text: "packetx",
  src_ip: "10.0.1.99",
  dest_ip: "10.0.1.100",
  src_port: "5000",
  dest_port: "5001",
};

/* get_port_mac rows are [index, mac, portName]. */
export function parsePortMacs(payload) {
  const rows = payload?.port_mac ?? [];
  return rows
    .filter((r) => Array.isArray(r) && r.length >= 3)
    .map((r) => ({ index: n_(r[0], 0), mac: String(r[1] ?? ""), port: String(r[2] ?? "") }))
    .filter((r) => r.mac);
}

/* Version strings as the daemons print them: "nginx version: nginx/1.22.1",
   "NET-SNMP version:  5.5.2.1". The label repeats what the row already says,
   so the column keeps the number and the tooltip keeps the whole line. */
export function shortVersion(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return "";
  /* Keep what it is, drop the boilerplate: "nginx version: nginx/1.30.0"
     reads as "nginx 1.30.0". A bare number under a column headed "version"
     says nothing about which of the two programs behind pyhttpd it belongs
     to. */
  const m = /^([A-Za-z0-9_.-]+) version:?\s*(.+)$/i.exec(raw);
  const name = m ? m[1] : "";
  const body = (m ? m[2] : raw).trim();
  // "nginx/1.22.1" -> "nginx 1.22.1", but leave "OpenSSH_10.2p1, OpenSSL ..." alone
  const slash = /^([A-Za-z0-9_.-]+)\/(\S+)$/.exec(body);
  if (slash) return `${slash[1]} ${slash[2]}`;
  return name ? `${name} ${body}` : body;
}

/* Every port's hardware address, keyed by port name./* Every port's hardware address, keyed by port name. The payload keeps the
   data ports and the management ones in separate lists (port_mac and
   management_port_mac) with the same [index, mac, name] shape; the settings
   page shows one table, so they come back as one map. */
export function portMacMap(payload) {
  const out = {};
  const take = (rows) => (rows ?? [])
    .filter((r) => Array.isArray(r) && r.length >= 3)
    .forEach((r) => { const name = String(r[2] ?? "").trim(), mac = String(r[1] ?? "").trim();
      if (name && mac) out[name] = mac; });
  take(payload?.port_mac);
  take(payload?.management_port_mac);
  return out;
}

/* Seed a generator: the stock defaults plus the first two device MACs, so the
   frames it emits carry real addresses rather than placeholders. */
export function trafficGenDefaults(macPayload) {
  const macs = parsePortMacs(macPayload);
  return {
    ...TRAFFIC_GEN_DEFAULTS,
    ...(macs[0] ? { src_mac: macs[0].mac } : {}),
    ...(macs[1] ? { dest_mac: macs[1].mac } : {}),
  };
}

/* A custom output is only identifiable by its id unless we show what the author
   called it and where it actually sends traffic. */
export function outputLabel(o) {
  const name = String(o?.name || o?.alt || "").trim();
  const port = String(o?.port || "").trim();
  return name && port ? `${name} · ${port}` : (name || port);
}

/* ===================== searching the document (2.376.0) =====================
   The pipeline's 搜尋 (the user, 2026-12-07: 封包處理內新增搜尋功能 例如我想知道
   鏈結 有哪幾個地方有P1輸出 或是篩選器哪裡有出現ip 192.168.1.19等). What the
   query is decides how it compares:
   - a port or an id (P1, V12, M0, F12, O3, I2, A1): token for token, so P1 is
     not P10 -- a chain's ingress and destinations, the rows that name a filter,
     an output's port (and the rows that send to that output), a find whose
     content is that port;
   - an IPv4 address: a find whose content is that address, or a network, a
     mask, a range or an octet pattern holding it ("within"), and the chain
     rows that test such a filter;
   - anything else: a case-blind substring of names, notes, comments, a find's
     field and content, an output's or input's settings.
   `others`: the filters of the device's other files read beside the document
   ([{f, file}], withFilterHomes) -- searched too, each result naming its file
   (scope "file:<file>:F<id>"), and the open file's rows that test them found.
   Returns [{kind, scope, id, title, file?, hits: [{text, how}]}], scope for gotoScope. */
const SEARCH_TOKEN_RE = /^[A-Za-z]{1,5}\d+$/;
const ipv4Num = (v) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.some((x) => x > 255) ? null : (((o[0] << 24) >>> 0) + (o[1] << 16) + (o[2] << 8) + o[3]) >>> 0;
};
/* whether a find's content holds an address: "exact", "within" (a network, a
   mask, a range, an octet pattern) or null; several values, comma or space apart */
export function ipCovers(content, ip) {
  let best = null;
  for (const raw of String(content ?? "").split(/[\s,;]+/).filter(Boolean)) {
    const v = raw.trim();
    const n = ipv4Num(v);
    if (n !== null) { if (n === ip) return "exact"; continue; }
    let m = /^([\d.]+)\/(\d{1,2})$/.exec(v);
    if (m) {
      const base = ipv4Num(m[1]), bits = Number(m[2]);
      if (base !== null && bits <= 32) {
        const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
        if (((base & mask) >>> 0) === ((ip & mask) >>> 0)) { if (bits === 32) return "exact"; best = "within"; }
      }
      continue;
    }
    m = /^([\d.]+)\/([\d.]+)$/.exec(v);
    if (m) {
      const base = ipv4Num(m[1]), mask = ipv4Num(m[2]);
      if (base !== null && mask !== null && ((base & mask) >>> 0) === ((ip & mask) >>> 0)) best = "within";
      continue;
    }
    m = /^([\d.]+)-([\d.]+)$/.exec(v);
    if (m && ipv4Num(m[1]) !== null && ipv4Num(m[2]) !== null) {
      if (ip >= ipv4Num(m[1]) && ip <= ipv4Num(m[2])) best = "within";
      continue;
    }
    // octets: N, N-M or * each (10.0.0.1-50, 10.*.1.1)
    const parts = v.split(".");
    if (parts.length === 4 && parts.every((x) => /^(\*|\d{1,3}(-\d{1,3})?)$/.test(x))) {
      const ipo = [ip >>> 24, (ip >>> 16) & 255, (ip >>> 8) & 255, ip & 255];
      if (parts.every((x, i) => x === "*" || (x.includes("-") ? (ipo[i] >= +x.split("-")[0] && ipo[i] <= +x.split("-")[1]) : +x === ipo[i]))) best = "within";
    }
  }
  return best;
}
const searchToks = (v) => String(v ?? "").split(/[\s,;]+/).map((x) => x.replace(/^!/, "").trim().toUpperCase()).filter(Boolean);

export function searchDoc(doc, query, t = (k) => k, others = []) {
  const q = String(query ?? "").trim();
  if (!q) return [];
  const ip = ipv4Num(q);
  const mode = ip !== null ? "ip" : SEARCH_TOKEN_RE.test(q) ? "token" : "text";
  const tok = q.toUpperCase(), low = q.toLowerCase();
  const word = new RegExp(`(^|[^A-Za-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9])`, "i");
  // free text: a substring; a token query in free text is a whole word (P1 is not in "P10")
  const inText = (v) => { const s = String(v ?? ""); return s && (mode === "token" ? word.test(s) : mode === "text" ? s.toLowerCase().includes(low) : s.includes(q)); };
  const inToks = (v) => searchToks(v).includes(tok);
  const out = [];
  const push = (kind, scope, id, title, hits) => { if (hits.length) out.push({ kind, scope, id, title, hits }); };
  const findText = (f) => `${f.field} ${f.rel} ${f.val}`;
  const fieldLabelOf = (f) => FIELD_INDEX[f.field]?.label ?? "";

  // filters: what each one holds, and for an address, which ones hold it
  const ipFilters = new Map();   // "F12" -> "exact" | "within"
  const own = new Set((doc.filters ?? []).map((f) => Number(f.id)));
  [...(doc.filters ?? []).map((f) => ({ f, file: "" })), ...(others ?? []).filter((o) => o?.f && !own.has(Number(o.f.id)))].forEach(({ f, file }) => {
    const hits = [];
    if (mode === "token" && tok === "F" + f.id) hits.push({ text: t("srch.self"), how: "exact" });
    ["name", "alt", "_comment"].forEach((k) => { if (mode !== "ip" && inText(f[k])) hits.push({ text: `${t("srch.f." + k)}: ${String(f[k]).trim()}`, how: "text" }); });
    (function walk(n) {
      if (!n) return;
      if (n.t === "find") {
        if (mode === "ip") {
          const how = ipCovers(n.val, ip);
          if (how) { hits.push({ text: findText(n), how }); const k = "F" + f.id; if (ipFilters.get(k) !== "exact") ipFilters.set(k, how); }
        } else if (mode === "token" ? inToks(n.val) || inText(n.val) : inText(findText(n)) || inText(fieldLabelOf(n))) {
          hits.push({ text: findText(n), how: mode === "token" && inToks(n.val) ? "exact" : "text" });
        }
        return;
      }
      (n.children ?? []).forEach(walk);
    })(f.root);
    if (file) { if (hits.length) out.push({ kind: "filter", scope: `file:${file}:F${f.id}`, id: f.id, file, title: `${filterLabel(f)} (${file})`, hits }); }
    else push("filter", "F" + f.id, f.id, filterLabel(f), hits);
  });

  // outputs: their port and settings; for a port, the outputs that send there
  const outVia = new Map();      // "O3" -> its port, when that port is the token searched for
  (doc.outputs ?? []).forEach((o) => {
    const hits = [];
    if (mode === "token" && tok === "O" + o.id) hits.push({ text: t("srch.self"), how: "exact" });
    if (mode === "token" && inToks(o.port)) { hits.push({ text: `${t("srch.port")}: ${o.port}`, how: "exact" }); outVia.set("O" + o.id, o.port); }
    if (mode === "text" && inText(o.port)) hits.push({ text: `${t("srch.port")}: ${o.port}`, how: "text" });
    ["name", "alt", "_comment"].forEach((k) => { if (mode !== "ip" && inText(o[k])) hits.push({ text: `${t("srch.f." + k)}: ${String(o[k]).trim()}`, how: "text" }); });
    (o.mods ?? []).forEach((m) => {
      const v = [m.val, ...Object.values(m.attrs ?? {})].filter((x) => x != null && x !== "").join(" ");
      if (mode === "ip" ? ipCovers(v, ip) : mode === "token" ? inToks(v) : inText(`${m.k} ${v}`)) hits.push({ text: `${m.k} ${v}`.trim(), how: mode === "ip" ? ipCovers(v, ip) : mode === "token" ? "exact" : "text" });
    });
    push("output", "O" + o.id, o.id, `O${o.id}${outputLabel(o) ? " — " + outputLabel(o) : ""}`, hits);
  });

  // chains: the ingress, and every row (as the rules table reads it) that names the token,
  // sends to it (or to an output that does), tests a filter holding the address, or carries the text
  const condText = (conds) => conds.map((g) => aclTokens(g.fids).map((x) => (x.neg ? "!" : "") + x.tok).join(g.op === "and" ? " & " : " | ")).join(` ${t("acl.and")} `);
  const actText = (r) => (r.out === "" ? t("acl.actNone") : r.out === "0" ? t("acl.actDrop") : r.out);
  (doc.chains ?? []).forEach((c) => {
    const hits = [];
    if (mode === "token" && inToks(c.ports)) hits.push({ text: `${t("srch.ingress")} ${c.ports}`, how: "exact" });
    if (mode !== "ip" && inText(c._comment)) hits.push({ text: `${t("srch.f._comment")}: ${String(c._comment).trim()}`, how: "text" });
    aclRowsOfTree(c.tree).forEach((r, i) => {
      const where = `${t("srch.row").replace("{n}", String(i + 1))}: ${condText(r.conds) || t("acl.noCond")} → ${actText(r)}`;
      const condToks = r.conds.flatMap((g) => aclTokens(g.fids));
      let how = null, why = "";
      if (mode === "token") {
        if (condToks.some((x) => x.tok === tok)) how = "exact";
        else if (r.out && r.out !== "0" && inToks(r.out)) how = "exact";
        else {
          const via = searchToks(r.out).find((d) => outVia.has(d));
          if (via) { how = "exact"; why = t("srch.via").replace("{o}", via).replace("{p}", outVia.get(via)); }
        }
      } else if (mode === "ip") {
        const f = condToks.find((x) => !x.neg && ipFilters.has(x.tok));
        if (f) { how = ipFilters.get(f.tok); why = t("srch.uses").replace("{f}", f.tok); }
      } else if (inText(r.out) || r.conds.some((g) => inText(g.alt) || inText(g.fids)) || inText(r.note)) how = "text";
      if (how) hits.push({ text: where + (why ? ` (${why})` : ""), how });
    });
    push("chain", "chain:" + c.cid, c.cid, `${t("srch.ingress")} ${c.ports || "?"}${aclStr(c._comment) ? " — " + aclStr(c._comment) : ""}`, hits);
  });

  // inputs and actions: their ports and settings
  (doc.inputs ?? []).forEach((n) => {
    const hits = [];
    if (mode === "token" && (tok === "I" + n.id || inToks(n.port))) hits.push({ text: tok === "I" + n.id ? t("srch.self") : `${t("srch.port")}: ${n.port}`, how: "exact" });
    if (mode === "text") {
      [n.type, n.port, n.name, n.alt, ...(n.filepaths ?? []), ...Object.values(n.fields ?? {})].forEach((v) => { if (inText(v)) hits.push({ text: String(v), how: "text" }); });
    }
    if (mode === "ip") Object.values(n.fields ?? {}).forEach((v) => { const how = ipCovers(v, ip); if (how) hits.push({ text: String(v), how }); });
    push("input", "I" + n.id, n.id, `I${n.id} ${n.name || n.alt || n.type}`, hits);
  });
  (doc.actions ?? []).forEach((a) => {
    const hits = [];
    const ports = a.type === "linkpairs" ? `${a.portA},${a.portB}` : a.port;
    if (mode === "token" && (tok === "A" + a.id || inToks(ports))) hits.push({ text: tok === "A" + a.id ? t("srch.self") : `${t("srch.port")}: ${ports}`, how: "exact" });
    if (mode === "text") [a.type, a.name, ports, ...(a.mods ?? []).map((m) => `${m.k} ${m.val ?? m.mtu ?? ""}`)].forEach((v) => { if (inText(v)) hits.push({ text: String(v).trim(), how: "text" }); });
    if (mode === "ip") (a.mods ?? []).forEach((m) => { const how = ipCovers(m.val, ip); if (how) hits.push({ text: `${m.k} ${m.val}`, how }); });
    push("action", "A" + a.id, a.id, `A${a.id} ${a.name || a.type}`, hits);
  });
  const order = { chain: 0, filter: 1, output: 2, input: 3, action: 4 };
  return out.sort((x, y) => order[x.kind] - order[y.kind]);
}

/* Same idea for a filter: "F12" alone says nothing about what it matches. */
export const filterLabel = (f) => {
  const name = String(f?.name || f?.alt || "").trim();
  return name ? `F${f.id} — ${name}` : `F${f.id}`;
};

/* ===================== XML validation =====================
   formatXml only notices unbalanced tags. Before submitting the device's whole
   configuration it's worth catching everything a parser would reject — stray
   "&", mismatched names, junk before the root — and saying where. */
export function xmlError(text) {
  const src = String(text ?? "").trim();
  if (!src) return "the configuration is empty";
  if (!src.startsWith("<")) return "the configuration must start with an XML tag";
  let doc;
  try { doc = parseXml(src); }
  catch (e) { return String(e.message || e); }

  // Browsers and linkedom both report failures as a <parsererror> element rather
  // than by throwing, so the document has to be inspected for one.
  const err = doc.getElementsByTagName("parsererror")[0];
  if (err) {
    const msg = (err.textContent || "").replace(/\s+/g, " ").trim();
    return msg ? msg.slice(0, 200) : "the XML could not be parsed";
  }
  if (!doc.documentElement) return "the XML has no root element";

  // linkedom is lenient about closing tags, so keep the balance check as well.
  try { formatXml(src); }
  catch (e) { return String(e.message || e); }
  return "";
}

/* ===================== GRISM document validation =====================
   Well-formed XML can still be a nonsense pipeline — an output with no port, a
   chain referencing a filter that isn't defined. Parse the text and run the same
   checks the editors use, so the author hears about it before applying. */
export function grismXmlProblems(xmlText) {
  const out = [];
  // Check well-formedness first: some parsers silently close dangling tags, so
  // relying on parseRun to fail would give different answers in different hosts.
  const bad = xmlError(xmlText);
  if (bad) return [{ scope: "xml", msg: bad }];
  let doc, parseWarnings = [];
  // parseRun answers {doc, warnings}; reading .filters off the wrapper left
  // every list undefined, so these checks quietly passed anything well-formed.
  try {
    const parsed = parseRun(xmlText);
    doc = parsed.doc;
    parseWarnings = parsed.warnings ?? [];
  } catch (e) { return [{ scope: "run", msg: String(e.message || e) }]; }

  // parseRun already notices an unknown field name, a stray element inside a
  // filter, or an unexpected top-level tag. Those were being dropped, so a
  // typo like <filtr> or name="nosuch.field" read as a clean document.
  //
  // Reported under their own scope, not "run": these say the vocabulary is
  // unfamiliar, which is usually a typo but can also mean the firmware knows a
  // field this build's FIELDS list has not caught up with. Worth saying loudly,
  // not worth refusing to submit over -- that would strand a legitimate file
  // with no way out but sftp.
  parseWarnings.forEach((msg) => out.push({ scope: "vocab", msg }));

  // filterProblems walks a filter's tree, so it needs .root -- handing it the
  // filter itself found no .t, fell through to .children, and checked nothing.
  (doc.filters ?? []).forEach((f) =>
    filterProblems(f.root, []).forEach((p) => out.push({ ...p, scope: `F${f.id}` })));
  (doc.inputs ?? []).forEach((i) => inputProblems(i, out));
  (doc.outputs ?? []).forEach((o) => outputProblems(o, out));
  (doc.actions ?? []).forEach((a) => actionProblems(a, out));
  // chainProblems walks a chain's tree and pushes into its second argument;
  // passing the chain and then doc meant it walked an object with no .t, found
  // nothing, and would have pushed into doc had it found anything.
  (doc.chains ?? []).forEach((c, i) =>
    chainProblems(c.tree, []).forEach((p) => out.push({ ...p, scope: `chain ${c.id ?? i + 1}` })));
  return out;
}

/* ============================================================
   Extra running-config files (run1.xml … run15.xml)

   Besides run.xml a device can carry up to fifteen more xml files, usually
   filter blacklists dropped in over sftp. They are listed by
   /grism/task/get_running_filelist, read with /grism/task/get_running_file,
   written with /grism/task/submitxml and removed with /grism/task/del_running.
   ============================================================ */

/* The device accepts any run*.xml, but the UI offers only this range so the
   names stay predictable and a typo cannot invent a file nobody expects. */
export const EXTRA_RUN_FILE_MAX = 15;

export const extraRunFileNames = () =>
  Array.from({ length: EXTRA_RUN_FILE_MAX }, (_, i) => `run${i + 1}.xml`);

/* run.xml itself is edited on the Export pane and is deliberately not one of
   these; js files belong to the older console and are ignored here. */
export const isExtraRunFile = (name) => {
  const m = /^run(\d{1,2})\.xml$/.exec(String(name ?? "").trim());
  if (!m) return false;
  const n = Number(m[1]);
  return n >= 1 && n <= EXTRA_RUN_FILE_MAX;
};

/* Names still free, in run1…run15 order, for the "add a file" picker. */
export const freeExtraRunFileNames = (existing) => {
  const taken = new Set((existing ?? []).map((n) => String(n).trim()));
  return extraRunFileNames().filter((n) => !taken.has(n));
};

/* Anything past this is offered as a download instead of being opened: these
   run to tens of megabytes and would wedge a textarea. */
export const EXTRA_RUN_FILE_EDIT_LIMIT = 1024 * 1024;

/* What the listing endpoint returns, reduced to the files this pane manages,
   as {name, size}. Newer devices send a files array carrying the sizes; older
   ones only send file_list, and a missing size shows as unknown rather than
   pretending the file is empty. */
export const extraRunFileIndex = (name) => {
  const m = /^run(\d{1,2})\.xml$/.exec(String(name ?? "").trim());
  return m ? Number(m[1]) : 0;
};

export const extraRunFilesFrom = (payload) => {
  const withSizes = Array.isArray(payload?.files) ? payload.files : null;
  const files = withSizes
    ? withSizes
        .filter((f) => isExtraRunFile(f?.name))
        .map((f) => ({ name: String(f.name).trim(), size: Number.isFinite(Number(f.size)) ? Number(f.size) : null }))
    : (Array.isArray(payload?.file_list) ? payload.file_list : [])
        .filter(isExtraRunFile).map((name) => ({ name, size: null }));
  // The device lists names alphabetically, which puts run10 between run1 and
  // run2. Order by the number so the pane reads run1…run15.
  return files.sort((a, b) => extraRunFileIndex(a.name) - extraRunFileIndex(b.name));
};

/* Too big to open, or size unknown so we must not guess. */
export const isExtraRunFileEditable = (size) =>
  typeof size === "number" && Number.isFinite(size) &&
  size >= 0 && size <= EXTRA_RUN_FILE_EDIT_LIMIT;

/* The file the pipeline editor works on (Studio 2.368.0; the user: 在載入裝置設定
   那邊新增切換xml 例如 run.xml->run1.xml ... 如果xml太大也不允許切換). run.xml
   always; one of run1..run15.xml when the device lists it at no more than
   EXTRA_RUN_FILE_EDIT_LIMIT, the line past which the other-files pane will not
   open one either: the editor draws every condition of a filter, and a list of
   tens of thousands of entries stalls the page (the parse and the checks of a
   3 MB list take ~2 s on every edit). A size the device does not report -- an
   older pywww -- counts as too big. The modules, the capture and the Overview
   go by run.xml whatever is open. */
export const MAIN_RUN_FILE = "run.xml";
export const isMainRunFile = (name) => String(name ?? MAIN_RUN_FILE) === MAIN_RUN_FILE;

/* What the file picker offers, from get_running_filelist: run.xml first, then
   run1..run15.xml in number order, each {name, size, why} -- why "" when it
   opens, "big" past the limit, "unknown" with no size. */
export function runFileChoices(payload) {
  const rows = Array.isArray(payload?.files) ? payload.files : [];
  const main = rows.find((f) => String(f?.name ?? "").trim() === MAIN_RUN_FILE);
  const size = main && Number.isFinite(Number(main.size)) ? Number(main.size) : null;
  return [{ name: MAIN_RUN_FILE, size, why: "" },
    ...extraRunFilesFrom(payload).map((f) => ({ ...f,
      why: f.size === null ? "unknown" : isExtraRunFileEditable(f.size) ? "" : "big" }))];
}

/* Why the editor cannot open this file now, "" when it can: "gone" (the
   device no longer lists it), "big" or "unknown" (as above). run.xml always
   opens -- with none on the device it is an empty configuration. */
export function runFileOpenProblem(name, choices) {
  if (isMainRunFile(name)) return "";
  const c = (choices ?? []).find((x) => x.name === name);
  return c ? c.why : "gone";
}

/* Which file a pre-submit snapshot holds: a snapshot of run1..run15.xml
   carries the file's name as its description, run.xml's none (as every
   snapshot did before), so the history of each file is its own and a
   snapshot of a list cannot be loaded into run.xml by mistake. */
// a list's snapshot is described by its file name -- the Studio's own, or
// "run1.xml: before module acl#1 ..." when a module apply made it (pywww 1.50.41)
export const snapshotFile = (f) => {
  const m = /^(run(?:[1-9]|1[0-5])\.xml)(?::|$)/.exec(String(f?.description ?? "").trim());
  return m ? m[1] : MAIN_RUN_FILE;
};
export const snapshotsOf = (files, file) =>
  autoSaves(files).filter((f) => snapshotFile(f) === (file || MAIN_RUN_FILE));

/* An id for something new: one past the highest of `ids` (only those under
   `below`, so a module's slot from 8000 does not pull a new filter into it),
   skipping any in `taken` -- the filters the device runs from its other files,
   which a new filter of this file must not collide with. */
export function nextFreeId(ids, taken = [], below = Infinity) {
  const nums = (ids ?? []).map(Number).filter((n) => Number.isFinite(n));
  const used = new Set([...nums, ...(taken ?? []).map(Number)]);
  let n = Math.max(0, ...nums.filter((i) => i < below)) + 1;
  while (used.has(n)) n += 1;
  return n;
}

/* The filters of this document the device already runs from another file:
   the device's filter ids, less those of this file's own running copy, met
   with the document's. Nothing when the running copy is not known (a
   template: submitting it replaces run.xml, whatever ids it shares). */
export function crossFileFilterClashes(docFilters, deviceFilters, fileRunningXml) {
  if (fileRunningXml == null) return [];
  const own = new Set(runXmlFilterIds(fileRunningXml));
  const elsewhere = new Set((deviceFilters ?? []).map((d) => Number(d.id)).filter((id) => !own.has(id)));
  return (docFilters ?? []).map((f) => Number(f.id)).filter((id) => elsewhere.has(id));
}

/* Uploading a file from this computer into one of the fifteen names. A
   device whose pywww streams a submit to disk says so in get_capabilities
   (agent.submit_file: pywww 1.50.39 / 1.48.44) and takes any size its /data
   has room for, up to nginx's 1 GB a request; an older one takes the form
   submit alone, whose data field it holds in memory, so that way is kept to
   small files. An older pywww also answers 200 to a streamed submit while
   writing nothing, which is why the capability decides and never the
   answer. */
export const EXTRA_RUN_FILE_FORM_MAX = 16 * 1024 * 1024;
export const EXTRA_RUN_FILE_UPLOAD_MAX = 1000 * 1024 * 1024;

/* The name an uploaded file goes in as: its own when it is one of the
   fifteen (a list kept as run3.xml goes back as run3.xml), else the first
   free one, else none -- every name is taken and the user picks the one to
   replace. */
export const uploadRunFileTarget = (fileName, existing) => {
  const own = String(fileName ?? "").trim().split(/[\\/]/).pop();
  if (isExtraRunFile(own)) return own;
  return freeExtraRunFileNames(existing)[0] ?? "";
};

/* How a file of this size reaches the device -- {way: "stream" | "form"} --
   or why it cannot, as {problem: <i18n key>}. */
export const runFileUploadWay = (size, canStream) => {
  const n = Number(size);
  if (!(n > 0)) return { problem: "xf.upEmpty" };
  if (n > EXTRA_RUN_FILE_UPLOAD_MAX) return { problem: "xf.upTooBig" };
  if (canStream) return { way: "stream" };
  if (n <= EXTRA_RUN_FILE_FORM_MAX) return { way: "form" };
  return { problem: "xf.upNeedsStream" };
};

/* The start of a file, enough to tell a run document from anything else
   picked by mistake without reading a list of hundreds of MB: past a BOM,
   the XML declaration, comments and a doctype, the first element must be
   <run>. "" when it is, else an i18n key. */
export const runXmlHeadProblem = (head) => {
  let s = String(head ?? "").replace(/^﻿/, "");
  for (;;) {
    s = s.replace(/^\s+/, "");
    if (s.startsWith("<?")) { const e = s.indexOf("?>"); if (e < 0) return "xf.upNotRun"; s = s.slice(e + 2); continue; }
    if (s.startsWith("<!--")) { const e = s.indexOf("-->"); if (e < 0) return "xf.upNotRun"; s = s.slice(e + 3); continue; }
    if (s.startsWith("<!")) { const e = s.indexOf(">"); if (e < 0) return "xf.upNotRun"; s = s.slice(e + 1); continue; }
    break;
  }
  return /^<run[\s>/]/.test(s) ? "" : "xf.upNotRun";
};

export const formatFileSize = (bytes) => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

/* One line for a problem from grismXmlProblems. Vocabulary complaints carry no
   filter or field to name, so they read as the message alone. */
export const problemLine = (p) =>
  p.scope === "vocab" || p.scope === "run" || p.scope === "xml"
    ? String(p.msg)
    : `${[p.scope, p.label].filter(Boolean).join(" ")} — ${p.msg}`;

/* Why this text is not an XML document rooted at the expected element, or ""
   when it is. Well-formed is not the same as being the right document: pasting
   a run.xml into the device-settings box, or anything else entirely, parses
   perfectly well and would otherwise be sent to the device as-is. */
export const rootElementError = (xmlText, expected) => {
  const bad = xmlError(xmlText);
  if (bad) return bad;
  let root = "";
  try { root = parseXml(String(xmlText).trim()).documentElement?.nodeName ?? ""; }
  catch { return "the XML could not be parsed"; }
  return root === expected ? "" : `expected a <${expected}> document, found <${root}>`;
};

/* Why this text is not a usable GRISM config at all, or "" when it is.

   Distinct from the per-field checks: a bad address in a filter is worth
   showing but not worth refusing, since these files are fragments. A document
   with no <run> in it is not a config the device can take, so submitting it
   should be refused outright. */
export const grismStructureError = (xmlText) => {
  const bad = xmlError(xmlText);
  if (bad) return bad;
  const structural = grismXmlProblems(xmlText)
    .find((p) => p.scope === "run" || p.scope === "xml");
  return structural ? structural.msg : "";
};

export const extraRunFileHref = (name) =>
  `/grism/task/get_running_file?filename=${encodeURIComponent(name)}`;

/* Why a new file cannot be created, or "" when it can. */
export const newExtraRunFileProblem = (name, existing) => {
  const n = String(name ?? "").trim();
  if (!n) return "set.xfNamePick";
  if (!isExtraRunFile(n)) return "set.xfNameRange";
  if ((existing ?? []).some((e) => String(e).trim() === n)) return "set.xfNameTaken";
  return "";
};

/* ============================================================
   Validation against the device's own run.xsd

   The device serves its schema at /data/run.xsd (build.sh puts doc/run.xsd
   there), so the check is against the same firmware the config is going to --
   no second copy of the vocabulary to keep in step.

   Not a complete XSD implementation. It reads the parts that catch what goes
   wrong in practice: which elements may appear where, which attributes each
   element declares, and which values an enumerated type allows. Anything the
   schema does not pin down is left alone rather than guessed at.
   ============================================================ */

const XSD_NS = "http://www.w3.org/2001/XMLSchema";

/* Read run.xsd into {elements, complexTypes, simpleTypes} that validateAgainstXsd
   can walk. Returns null if the text is not a schema we can read, so callers can
   fall back rather than reject everything. */
export function parseXsd(xsdText) {
  let dom;
  try { dom = parseXml(String(xsdText ?? "")); } catch { return null; }
  if (!dom?.documentElement || dom.querySelector("parsererror")) return null;

  const local = (el) => String(el.tagName || "").replace(/^.*:/, "");
  const kids = (el, name) => [...el.children].filter((c) => local(c) === name);
  const deep = (el, name) => {
    const out = [];
    const walk = (n) => [...n.children].forEach((c) => { if (local(c) === name) out.push(c); walk(c); });
    walk(el);
    return out;
  };

  const root = dom.documentElement;
  if (local(root) !== "schema") return null;

  const simpleTypes = {};   // name -> {enums: Set|null}
  const complexTypes = {};  // name -> {children, attrs, anyChildren}
  const elements = {};      // name -> {typeName, inline, substitutes}
  const groups = {};        // name -> element (resolved lazily)

  const readSimple = (el) => {
    const enums = deep(el, "enumeration").map((e) => e.getAttribute("value"));
    return { enums: enums.length ? new Set(enums) : null };
  };

  /* Which element names may appear inside, which attributes are declared, and
     how to descend into each child. Walks the content model -- sequence, choice,
     group -- but stops at an element declaration rather than recursing into its
     own type, or a filter would appear to allow everything nested anywhere
     beneath it and nothing would ever be reported.

     minOccurs/maxOccurs and ordering are not enforced: a config that lists its
     criteria in an unexpected order still works on the device, and refusing it
     would be worse than letting it through. */
  const readComplex = (el) => {
    const children = new Set();
    const childDefs = {};
    const attrs = {};
    let anyChildren = false;
    const walkModel = (node) => {
      [...node.children].forEach((c) => {
        const t = local(c);
        if (t === "element") {
          const name = c.getAttribute("name") || c.getAttribute("ref");
          if (!name) return;
          children.add(name);
          if (c.getAttribute("name")) {
            const nested = kids(c, "complexType")[0];
            childDefs[name] = { typeName: c.getAttribute("type") || "", inline: nested ? readComplex(nested) : null };
          }
          return;   // do not descend: the child's own type is its business
        }
        if (t === "any") { anyChildren = true; return; }
        if (t === "group") {
          const ref = c.getAttribute("ref");
          if (ref) children.add("@group:" + ref); else walkModel(c);
          return;
        }
        if (t === "attribute") {
          const n = c.getAttribute("name");
          if (n) attrs[n] = { type: c.getAttribute("type") || "", required: c.getAttribute("use") === "required" };
          return;
        }
        // sequence, choice, all, simpleContent, extension, complexContent
        walkModel(c);
      });
    };
    walkModel(el);
    const ext = deep(el, "extension")[0];
    return {
      children, childDefs, attrs, anyChildren,
      textType: ext ? ext.getAttribute("base") || "" : "",
      hasSimpleContent: !!kids(el, "simpleContent").length,
    };
  };

  kids(root, "simpleType").forEach((el) => {
    const n = el.getAttribute("name"); if (n) simpleTypes[n] = readSimple(el);
  });
  kids(root, "complexType").forEach((el) => {
    const n = el.getAttribute("name"); if (n) complexTypes[n] = readComplex(el);
  });
  kids(root, "group").forEach((el) => {
    const n = el.getAttribute("name"); if (n) groups[n] = readComplex(el);
  });
  kids(root, "element").forEach((el) => {
    const n = el.getAttribute("name"); if (!n) return;
    const inlineComplex = kids(el, "complexType")[0];
    elements[n] = {
      typeName: el.getAttribute("type") || "",
      inline: inlineComplex ? readComplex(inlineComplex) : null,
      substitutes: el.getAttribute("substitutionGroup") || "",
    };
  });

  // <f substitutionGroup="find"/> is <find> under another name
  Object.entries(elements).forEach(([name, e]) => {
    if (e.substitutes && elements[e.substitutes] && !e.typeName && !e.inline) {
      elements[name] = { ...elements[e.substitutes], substitutes: e.substitutes };
    }
  });

  // fold group refs into the child sets that reference them
  const fold = (t, seen = new Set()) => {
    const out = new Set();
    t.children.forEach((n) => {
      if (!n.startsWith("@group:")) { out.add(n); return; }
      const g = n.slice(7);
      if (seen.has(g) || !groups[g]) return;
      seen.add(g);
      const inner = fold(groups[g], seen);
      inner.forEach((x) => out.add(x));
      Object.assign(t.childDefs, groups[g].childDefs);
    });
    t.children = out;
    return out;
  };
  // Collect every type once -- inline child types nest arbitrarily deep, and a
  // type can be reached by more than one path, so walk with a seen set.
  const allTypes = [];
  const collect = (t, seen) => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    allTypes.push(t);
    Object.values(t.childDefs || {}).forEach((d) => collect(d.inline, seen));
  };
  const seen = new Set();
  Object.values(complexTypes).forEach((t) => collect(t, seen));
  Object.values(groups).forEach((t) => collect(t, seen));
  Object.values(elements).forEach((e) => collect(e.inline, seen));
  allTypes.forEach((t) => fold(t));

  if (!elements.run) return null;
  return { elements, complexTypes, simpleTypes };
}

/* Check a run.xml against a schema from parseXsd. Returns a list of
   {scope, msg} -- empty when the document satisfies what the schema pins down.

   Only reports what the schema is explicit about. An element whose type the
   schema does not name is walked no further rather than guessed at, so a gap in
   the schema never turns into a false complaint about a working config. */
export function validateAgainstXsd(xmlText, schema) {
  if (!schema) return [];
  const bad = xmlError(xmlText);
  if (bad) return [{ scope: "xml", msg: bad }];

  let dom;
  try { dom = parseXml(String(xmlText).trim()); } catch { return [{ scope: "xml", msg: "the XML could not be parsed" }]; }
  const root = dom.documentElement;
  if (!root) return [{ scope: "xml", msg: "the XML has no root element" }];
  const rootName = String(root.tagName).replace(/^.*:/, "");
  if (rootName !== "run") return [{ scope: "run", msg: `expected a <run> document, found <${rootName}>` }];

  const out = [];
  const MAX = 50;                       // a truncated list still tells the author what to fix
  const typeOf = (def) => {
    if (!def) return null;
    if (def.inline) return def.inline;
    if (def.typeName && schema.complexTypes[def.typeName]) return schema.complexTypes[def.typeName];
    return null;
  };
  const enumsFor = (typeName) => schema.simpleTypes[typeName]?.enums ?? null;

  const where = (path) => path.join(" > ");

  const visit = (el, def, path) => {
    if (out.length >= MAX) return;
    const type = typeOf(def);
    const name = String(el.tagName).replace(/^.*:/, "");

    if (type) {
      // attributes the schema does not declare
      for (const attr of [...el.attributes]) {
        const an = String(attr.name).replace(/^.*:/, "");
        if (an.startsWith("xmlns")) continue;
        const spec = type.attrs[an];
        if (!spec) {
          out.push({ scope: "xsd", msg: `<${name}> has no attribute "${an}"`, at: where(path) });
          continue;
        }
        const allowed = enumsFor(spec.type);
        if (allowed && attr.value !== "" && !allowed.has(attr.value)) {
          out.push({ scope: "xsd", msg: `<${name} ${an}="${attr.value}"> is not a value the schema allows`, at: where(path) });
        }
      }
      for (const [an, spec] of Object.entries(type.attrs)) {
        if (spec.required && !el.hasAttribute(an)) {
          out.push({ scope: "xsd", msg: `<${name}> is missing the required attribute "${an}"`, at: where(path) });
        }
      }
      // text content against an enumerated simpleContent base
      if (type.hasSimpleContent) {
        const allowed = enumsFor(type.textType);
        const text = (el.textContent || "").trim();
        if (allowed && text && !allowed.has(text)) {
          out.push({ scope: "xsd", msg: `<${name}> does not allow the content "${text.slice(0, 40)}"`, at: where(path) });
        }
      }
    }

    for (const child of [...el.children]) {
      if (out.length >= MAX) return;
      const cn = String(child.tagName).replace(/^.*:/, "");
      if (!type) { continue; }                 // schema says nothing about this branch
      if (type.anyChildren) continue;
      // <f> is declared with substitutionGroup="find", so it stands wherever
      // find does; without this the shorthand form reads as an illegal element
      const head = schema.elements[cn]?.substitutes || "";
      if (!type.children.has(cn) && !(head && type.children.has(head))) {
        out.push({ scope: "xsd", msg: `<${cn}> is not allowed inside <${name}>`, at: where(path) });
        continue;
      }
      // a nested declaration wins; otherwise it is a reference to a global element
      const cdef = type.childDefs[cn] ?? schema.elements[cn] ?? (head ? schema.elements[head] : null) ?? null;
      visit(child, cdef, [...path, cn]);
    }
  };

  visit(root, schema.elements.run, ["run"]);
  return out;
}

/* One line for a validateAgainstXsd finding, naming where it sits. */
export const xsdProblemLine = (p) => (p.at ? `${p.at}: ${p.msg}` : p.msg);

/* ============================================================
   Pickers for filter conditions
   ============================================================ */

/* Every two-letter region the platform can name, derived rather than written
   out: Intl already carries the ISO 3166-1 list, and a copy here would be one
   more thing to keep current. EXTRA_REGIONS covers the non-ISO codes the
   device's database also emits. */
let _countryOptions = new Map();
export function countryOptions(lang = "en") {
  if (_countryOptions.has(lang)) return _countryOptions.get(lang);
  const out = [];
  try {
    const names = new Intl.DisplayNames([lang], { type: "region", fallback: "none" });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        let name;
        try { name = names.of(code); } catch { name = undefined; }
        if (name) out.push({ code, name });
      }
    }
  } catch { /* no Intl data: the field stays a plain text box */ }
  Object.entries(EXTRA_REGIONS).forEach(([code, name]) => {
    if (!out.some((o) => o.code === code)) out.push({ code, name });
  });
  // by code, not by name: the codes are what the config stores and what the
  // user is looking for, and sorting by name reorders the whole list the
  // moment the interface language changes.
  out.sort((x, y) => x.code.localeCompare(y.code));
  _countryOptions.set(lang, out);
  return out;
}

/* Management interface names from the device config, e.g. M0.

   grism.port.linkdown accepts these as well as the data ports: the firmware's
   port-name lookup falls back to 1000 + N for anything starting with M, so a
   management interface going down is something a filter can match on. */
export const mgmtPortNames = (cfg) =>
  (cfg?.ifcfgs ?? [])
    .filter((i) => String(i?.role ?? "").toLowerCase() === "management" && i?.name)
    .map((i) => String(i.name));

/* Which fields the firmware resolves through that same port-name lookup, and
   which of them a management interface makes sense for. */
export const PORT_PICKER_FIELDS = new Set(["grism.srcport", "grism.port.linkdown", "flowtable.inport"]);
export const MGMT_PORT_FIELDS = new Set(["grism.port.linkdown"]);

export const portOptionsForField = (field, dataPorts, mgmtPorts) => [
  ...(dataPorts ?? []),
  ...(MGMT_PORT_FIELDS.has(field) ? (mgmtPorts ?? []) : []),
];


/* ============================================================
   Line diff, for showing what an edit changed
   ============================================================ */

/* Longest common subsequence over lines, after trimming the common head and
   tail -- which for a configuration that was edited in one place is nearly all
   of it, and turns an O(n*m) table into a small one.

   Returns rows of { kind: "same" | "add" | "del", text, a, b } where a and b
   are 1-based line numbers in the old and new text, null where the line does
   not exist on that side. */
export function diffLines(oldText, newText) {
  const A = String(oldText ?? "").replace(/\r\n/g, "\n").split("\n");
  const B = String(newText ?? "").replace(/\r\n/g, "\n").split("\n");
  let head = 0;
  while (head < A.length && head < B.length && A[head] === B[head]) head += 1;
  let tail = 0;
  while (tail < A.length - head && tail < B.length - head
         && A[A.length - 1 - tail] === B[B.length - 1 - tail]) tail += 1;
  const a = A.slice(head, A.length - tail);
  const b = B.slice(head, B.length - tail);

  // LCS table over what is left
  const n = a.length, m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const rows = [];
  for (let i = 0; i < head; i++) rows.push({ kind: "same", text: A[i], a: i + 1, b: i + 1 });
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { rows.push({ kind: "same", text: a[i], a: head + i + 1, b: head + j + 1 }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { rows.push({ kind: "del", text: a[i], a: head + i + 1, b: null }); i++; }
    else { rows.push({ kind: "add", text: b[j], a: null, b: head + j + 1 }); j++; }
  }
  while (i < n) { rows.push({ kind: "del", text: a[i], a: head + i + 1, b: null }); i++; }
  while (j < m) { rows.push({ kind: "add", text: b[j], a: null, b: head + j + 1 }); j++; }
  for (let k = 0; k < tail; k++) {
    rows.push({ kind: "same", text: A[A.length - tail + k], a: A.length - tail + k + 1, b: B.length - tail + k + 1 });
  }
  return rows;
}

/* The same rows with untouched stretches collapsed to a { kind: "gap", count }
   marker, keeping `context` lines either side of every change -- a run.xml is
   hundreds of lines and an edit is usually a handful. */
export function collapseDiff(rows, context = 3) {
  const keep = new Array(rows.length).fill(false);
  rows.forEach((r, i) => {
    if (r.kind === "same") return;
    for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) keep[k] = true;
  });
  const out = [];
  let skipped = 0;
  rows.forEach((r, i) => {
    if (keep[i]) {
      if (skipped) { out.push({ kind: "gap", count: skipped }); skipped = 0; }
      out.push(r);
    } else skipped += 1;
  });
  if (skipped) out.push({ kind: "gap", count: skipped });
  return out;
}

/* How much changed, for a heading that does not make the reader count. */
export const diffStat = (rows) => ({
  added: (rows ?? []).filter((r) => r.kind === "add").length,
  removed: (rows ?? []).filter((r) => r.kind === "del").length,
});

/* ============================================================
   Saved configurations (etc/save-config)

   A snapshot of run.xml kept on the device, listed by
   /grism/task/get_save_xml_list, read with get_save_xml, written with
   save_xml and removed with del_xml.
   ============================================================ */

/* The name the device has always used:
     <type>.0_<slot>.0_<epoch ms>.0_<base64 description>.0_<size>.xml
   The separator cannot occur inside base64, whose alphabet has no "." or "_". */
const SAVE_XML_SEP = ".0_";
export const SAVE_XML_TYPE = "map";
/* Snapshots taken automatically before a submit live in the same directory --
   there is only one -- but under their own type, so neither list ever shows
   the other's files. The device does not care what the type says; only these
   two readers do. */
export const AUTO_SAVE_TYPE = "pre";
/* Nothing on the device enforces a count -- pywww writes what it is given and
   this is the only thing that prunes -- so the limit is only about how far back
   it is useful to reach. A snapshot of .189's is 6KB against 26GB free, which
   is to say the number can be whatever is wanted. */
export const AUTO_SAVE_KEEP = 10;

/* Descriptions are stored beside the files now, because this encoding cannot
   carry most of them: btoa throws on anything outside latin-1, so a Chinese
   description was never expressible. The name still gets one when it happens
   to fit, so the older console keeps showing something; anything else leaves
   the slot empty and the sidecar carries it. */
const latin1Base64 = (text) => {
  const s = String(text ?? "");
  if (!s || /[^\x20-\xff]/.test(s)) return "";
  try { return btoa(s); } catch { return ""; }
};

export function buildSaveXmlName({ description = "", slot = 1, timestamp = 0, size = 0, type = SAVE_XML_TYPE } = {}) {
  return [type, String(slot), String(timestamp), latin1Base64(description), String(size)]
    .join(SAVE_XML_SEP) + ".xml";
}

export function parseSaveXmlName(name) {
  const out = { type: "", slot: null, saved: null, description: "", size: null };
  const raw = String(name ?? "");
  const stem = /\.xml$/i.test(raw) ? raw.slice(0, -4) : raw;
  const parts = stem.split(SAVE_XML_SEP);
  if (parts.length < 2) return out;
  out.type = parts[0];
  const num = (s) => { const n = parseInt(s, 10); return Number.isNaN(n) ? null : n; };
  if (parts.length >= 5) out.size = num(parts[4]);
  if (parts.length >= 3) { out.slot = num(parts[1]); out.saved = num(parts[2]); }
  const encoded = parts.length >= 4 ? parts[3] : (parts.length === 2 ? parts[1] : "");
  if (encoded) { try { out.description = atob(encoded); } catch { out.description = ""; } }
  return out;
}

/* Normalise whatever the device sent. Newer firmware answers a files array
   with the description, size and modification time already resolved; older
   firmware only lists names, and then everything has to come from the name. */
export function savedConfigsFrom(payload) {
  const rows = Array.isArray(payload?.files) ? payload.files : null;
  const num = (v, fallback = null) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const list = rows
    ? rows.map((f) => ({
        name: String(f?.name ?? ""),
        description: String(f?.description ?? ""),
        size: num(f?.size),
        mtime: num(f?.mtime),
        slot: num(f?.slot, parseSaveXmlName(f?.name).slot),
        saved: num(f?.saved, parseSaveXmlName(f?.name).saved),
        type: parseSaveXmlName(f?.name).type,
      }))
    : (Array.isArray(payload?.save_xml_list) ? payload.save_xml_list : []).map((name) => {
        const m = parseSaveXmlName(name);
        return { name: String(name), description: m.description, size: m.size, mtime: null,
                 slot: m.slot, saved: m.saved, type: m.type };
      });
  return list.filter((f) => f.name)
    .sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0) || a.name.localeCompare(b.name));
}

/* The two halves of that directory. A save the user made and a snapshot taken
   on their behalf answer different questions, so neither list shows the
   other's files. */
export const isAutoSave = (f) => (f?.type ?? parseSaveXmlName(f?.name).type) === AUTO_SAVE_TYPE;
export const autoSaves = (files) => (files ?? []).filter(isAutoSave);
export const userSaves = (files) => (files ?? []).filter((f) => !isAutoSave(f));

/* Which snapshots to delete to stay within the limit, oldest first. Called
   after writing a new one, so `keep` is the number that survives. */
export function autoSavesToPrune(files, keep = AUTO_SAVE_KEEP) {
  const rows = autoSaves(files).slice()
    .sort((a, b) => (b.saved ?? 0) - (a.saved ?? 0) || String(b.name).localeCompare(String(a.name)));
  return rows.slice(Math.max(0, keep)).map((f) => f.name);
}

/* Lowest slot not already taken, so names stay tidy as saves come and go
   rather than climbing forever. */
export const nextSaveSlot = (files) => {
  const taken = new Set((files ?? []).map((f) => f.slot).filter((n) => Number.isFinite(n)));
  let n = 1;
  while (taken.has(n)) n += 1;
  return n;
};

/* Epoch seconds as something readable, in the viewer's own timezone. */
export const formatSavedTime = (epochSeconds, lang = "en") => {
  const n = Number(epochSeconds);
  if (!Number.isFinite(n) || n <= 0) return "";
  try {
    return new Date(n * 1000).toLocaleString(lang, {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    });
  } catch { return ""; }
};


/* ============================================================
   LAN bypass (G8S and T12S)

   Both carry relay pairs that close when the box stops forwarding, so traffic
   keeps flowing through it. Which pair covers which ports is fixed by the
   hardware, and the endpoints are named after the model.
   ============================================================ */

export const BYPASS_MODELS = {
  G8S:  { key: "g8s",  pairs: [{ n: 1, ports: ["P0", "P1"] }, { n: 2, ports: ["P4", "P5"] }] },
  T12S: { key: "t12s", pairs: [{ n: 1, ports: ["P8", "P9"] }, { n: 2, ports: ["P10", "P11"] }] },
  /* G8 (SCB3240) has one pair, on the two right-hand ports, and it is not the
     newer sysfs hardware: the mode is an i2c register written through the
     endpoint pair that carries no model in its name, and its values are 7 for
     bypassed and 9 for normal rather than 1 and 0. */
  G8:   { key: "", on: "7", off: "9", pairs: [{ n: 1, ports: ["P6", "P7"] }] },
};

/* The bypass hardware this model has, or null. Matched as a substring because
   the model reads "G8S" in the config and "GRISM-G8S" on screen -- longest
   name first, or a G8S would match the G8 entry and be given one pair on the
   wrong ports. */
export function bypassSupport(model) {
  const m = String(model ?? "").toUpperCase();
  const names = Object.keys(BYPASS_MODELS).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (m.includes(name)) return { model: name, ...BYPASS_MODELS[name] };
  }
  return null;
}

export const bypassStatusUrl = (key, n) =>
  key ? `/grism/task/get_${key}_hwbypass${n}_status` : "/grism/task/get_hwbypass_status";
export const bypassModeUrl = (key, n) =>
  key ? `/grism/task/set_${key}_hwbypass${n}_mode` : "/grism/task/set_hwbypass_mode";

/* What to send for each state, and what comes back. Most boards speak 1 and 0;
   G8's i2c register speaks 7 and 9. Anything else is a device that could not
   tell us, which is not the same as "normal" -- a relay whose state is unknown
   must not be drawn as though it were closed. */
export const bypassValue = (hw, bypassed) => (bypassed ? (hw?.on ?? "1") : (hw?.off ?? "0"));

export const parseBypassStatus = (text, hw) => {
  const t = String(text ?? "").trim();
  if (t === (hw?.on ?? "1")) return true;
  if (t === (hw?.off ?? "0")) return false;
  return null;
};


/* ============================================================
   T12S port speed

   Four ports share a QLM and change together. The mode lives in the U-Boot
   environment and only takes effect at boot, so every change reboots.
   ============================================================ */

export const PORT_SPEEDS = ["1000", "10000"];

/* Which models can switch port speed, in groups of four cages that change
   together, and what the request calls each group. A T12S switches QLMs; the
   IM8724 builds switch the SFP cages of a PIM half, and which halves are
   populated is what the model name says -- an F4T4 is an IM8724 with none, so
   it is absent here.

   The group names are also the interface names in the device config, which is
   how the current speed is read back. */
export const SPEED_SWITCHES = {
  T12S: { url: "/grism/task/set_t12s_speed", groups: [
    { name: "qlm5_6", ports: ["P0", "P1", "P2", "P3"] },
    { name: "qlm3",   ports: ["P4", "P5", "P6", "P7"] },
    { name: "qlm2",   ports: ["P8", "P9", "P10", "P11"] },
  ] },
  T20: { url: "/grism/task/set_im_speed", groups: [
    { name: "pim0_sfp_left",  ports: ["P0", "P1", "P2", "P3"] },
    { name: "pim0_sfp_right", ports: ["P4", "P5", "P6", "P7"] },
    { name: "pim1_sfp_left",  ports: ["P8", "P9", "P10", "P11"] },
    { name: "pim1_sfp_right", ports: ["P12", "P13", "P14", "P15"] },
  ] },
  F2T12: { url: "/grism/task/set_im_speed", groups: [
    { name: "pim1_sfp_left",  ports: ["P2", "P3", "P4", "P5"] },
    { name: "pim1_sfp_right", ports: ["P6", "P7", "P8", "P9"] },
  ] },
  T12: { url: "/grism/task/set_im_speed", groups: [
    { name: "pim1_sfp_left",  ports: ["P0", "P1", "P2", "P3"] },
    { name: "pim1_sfp_right", ports: ["P4", "P5", "P6", "P7"] },
  ] },
};

/* The switch this model has, or null. Longest name first: "F2T12" and "T12S"
   both contain "T12", and either read as a T12 would be offered two groups on
   ports that belong to something else. */
export function speedSwitch(model) {
  const m = String(model ?? "").toUpperCase();
  const names = Object.keys(SPEED_SWITCHES).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (m.includes(name)) return { model: name, ...SPEED_SWITCHES[name] };
  }
  return null;
}

export const hasSpeedSwitch = (model) => !!speedSwitch(model);

/* What each group is set to now, read from the interfaces in the device config
   rather than from link state -- a port with nothing plugged in still belongs
   to a group running at 10G. Returns { <group>: "1000" | "10000" }. */
export function groupSpeeds(cfg, spec) {
  const out = {};
  for (const iface of cfg?.interfaces ?? []) {
    const group = (spec?.groups ?? []).find((g) => g.name === iface?.name);
    if (!group) continue;
    const speed = (iface.ports ?? []).map((p) => String(p?.speed ?? "")).find(Boolean);
    if (PORT_SPEEDS.includes(speed)) out[group.name] = speed;
  }
  return out;
}

export const formatPortSpeed = (speed) =>
  speed === "10000" ? "10G" : speed === "1000" ? "1G" : "";

/* ============================================================
   SD-WAN tunnel correlation

   grel2CorrelationPort and vxlanCorrelationPort are NOT UDP port numbers.
   The firmware splits them on commas and resolves each token as an interface
   port name (src/main.c: grism_config_interface_port_name_seek_idx), logging
   the ones it finds and silently dropping the ones it does not -- so a typo
   leaves correlation quietly doing nothing.
   ============================================================ */

/* ============================================================
   MEC (S1AP / GTP correlation)
   ------------------------------------------------------------
   s1cCorrelation builds the S1AP item table; flowExtensionGtpTunnelhdr adds
   the GTP tunnel header to the flow extension, and the sweep that clears idle
   entries runs on the cron below -- but only while s1cCorrelation is on
   (main.c:1458). The GTP decapsulation flag lives with the other in-tunnels.
   ============================================================ */

/* ============================================================
   Switch interface (cpss)
   ------------------------------------------------------------
   Only the boards with a Marvell switch in front of the packet engine have
   this: <args><cpss> says so. The switch is driven by a config file, and
   /usr/marvell/default.config is a symlink to whichever of the two the device
   is using -- normal.config, which the Studio edits field by field, or
   custom.config, which it edits as text. Either way applying restarts the cpss
   service, which takes about twenty seconds and drops every link while it
   happens.
   ============================================================ */

export const SWITCH_MODES = ["normal", "grism-a", "custom"];
export const SWITCH_RESTART_SECONDS = 20;

/* The four ports that can bond four lanes into one, each swallowing the three
   next to it when it does (views.py's hundred_g_mapping). Both 40G and 100G
   take all four lanes -- 4x10G and 4x25G -- so both do the swallowing, which
   is what the back end forces whether or not the page says so. So it says so.
   A port listed here is not independent. */
export const BOND_SPEEDS = ["40000", "100000"];
export const LANE_GROUPS = {
  "0/1": ["0/0", "0/2", "0/3"],
  "0/5": ["0/4", "0/6", "0/7"],
  "0/9": ["0/8", "0/10", "0/11"],
  "0/13": ["0/12", "0/14", "0/15"],
};

export function parseSwitchInterfaces(payload) {
  const rows = Array.isArray(payload?.interfaces) ? payload.interfaces : [];
  return rows.map((r) => ({
    name: String(r?.name ?? ""),
    enable: r?.enable === true,
    link: r?.link === true,
    speed: String(r?.speed ?? ""),
    speedSupport: Array.isArray(r?.speed_support) ? r.speed_support.map(String) : [],
    fec: String(r?.fec ?? ""),
    fecSupport: Array.isArray(r?.fec_support) ? r.fec_support.map(String) : [],
    fecBySpeed: r?.fec_support_by_speed && typeof r.fec_support_by_speed === "object" ? r.fec_support_by_speed : null,
    fecOper: String(r?.fec_oper ?? ""),
    state: String(r?.state ?? ""),
    gbicPn: String(r?.gbic_part_number ?? ""),
    gbicSn: String(r?.gbic_serial ?? ""),
    rx: String(r?.gbic_rx_power ?? ""),
    tx: String(r?.gbic_tx_power ?? ""),
  })).filter((r) => r.name);
}

/* The FEC a front port can run at each speed (lanes of 10G or 25G NRZ): FC-FEC
   for 10G and 25G lanes, RS-FEC for 25G lanes, so 100G (4 x 25G) has RS or
   nothing. A pair the switch cannot run leaves the port in reset and says
   nothing -- 0/13 at 100G with FC did that on the Q16 (2026-11-13). A device
   that names the choices (fec_support_by_speed, pywww 1.47.5) is believed;
   an older one gets this table. */
export const SWITCH_FEC_BY_SPEED = {
  "1000": ["None"], "10000": ["None", "FC"], "25000": ["None", "FC", "RS"],
  "40000": ["None", "FC"], "100000": ["None", "RS"],
};

export function switchFecChoices(row, speed = row?.speed) {
  const by = row?.fecBySpeed?.[speed] ?? SWITCH_FEC_BY_SPEED[speed];
  return Array.isArray(by) ? by.map(String) : (row?.fecSupport ?? []);
}

/* A changed speed keeps the FEC when the new speed can run it, else none. */
export const switchSpeedPatch = (row, speed) =>
  ({ speed, fec: switchFecChoices(row, speed).includes(row.fec) ? row.fec : "None" });

/* Enabled ports, not lent to a bond, whose speed cannot run their FEC. */
export function switchFecProblems(rows, lent) {
  return (rows ?? []).filter((r) => r.enable && !(lent && lent.has(r.name)) && r.fec
    && SWITCH_FEC_BY_SPEED[r.speed] && !switchFecChoices(r).includes(r.fec));
}

/* The switch did not build the port: what it was asked for, it refused. */
export const switchPortNotBuilt = (r) => !!r && r.enable && /^reset$/i.test(r.state);

/* Which ports this setting will take down with it, so the page can say it
   before the switch restarts rather than after. */
export function bondVictims(rows) {
  const out = {};
  (rows ?? []).forEach((r) => {
    const group = LANE_GROUPS[r.name];
    if (group && BOND_SPEEDS.includes(r.speed)) out[r.name] = { speed: r.speed, ports: group };
  });
  return out;
}

/* The switch calls its ports 0/N; the front of the box calls the same port VN.
   One is what the configuration file says, the other is what is silkscreened
   next to the cage, and the traffic page speaks the second. */
export const switchPanelName = (name) => {
  const m = /^0\/(\d+)$/.exec(String(name ?? ""));
  return m ? "V" + m[1] : String(name ?? "");
};

/* The bonds in front-panel terms, read from the statistics the traffic page
   already has: the engine reports a bonded master at 40G or 100G and each port
   whose lanes it took at nothing at all. That is the whole signal, so the page
   does not ask the switch -- get_switch_interface walks the transceiver of
   every cage over I2C, which is not a thing to do beside a five-second poll.

   Which ports can bond is a property of the chassis, so the layout says. */
export function statsBonds(stats, model) {
  const groups = panelLayout(model).bondGroups;
  if (!groups) return [];
  const by = new Map((stats ?? []).filter((s) => s && s.name).map((s) => [String(s.name), s]));
  return Object.entries(groups).flatMap(([master, members]) => {
    const speed = String(by.get(master)?.speed ?? "");
    if (!BOND_SPEEDS.includes(speed)) return [];
    return [{ master, speed,
      members: [master, ...members].sort((a, c) => Number(a.slice(1)) - Number(c.slice(1))) }];
  });
}

/* The bond a front-panel port belongs to, if any -- for the traffic table,
   where a bonded-away port otherwise reads as an ordinary port that is down. */
export const bondTag = (bonds, name) =>
  (bonds ?? []).find((b) => b.members.includes(name)) ?? null;

/* Redraw the panel with each bond as a single cage covering the four it took.
   Four ports bonded into one is not four ports that happen to be down, and a
   panel that draws them as cages with dark lamps says the wrong thing. */
export function bondPanelLayout(layout, bonds) {
  if (!layout || !(bonds ?? []).length) return layout;
  const by = new Map(layout.cages.map((c) => [c.name, c]));
  const eaten = new Set();
  const merged = [];
  bonds.forEach((b) => {
    const cages = b.members.map((n) => by.get(n)).filter(Boolean);
    if (cages.length < 2) return;            // nothing to merge on this chassis
    const x = Math.min(...cages.map((c) => c.x));
    const y = Math.min(...cages.map((c) => c.y));
    const w = Math.max(...cages.map((c) => c.x + c.w)) - x;
    const h = Math.max(...cages.map((c) => c.y + c.h)) - y;
    b.members.forEach((n) => eaten.add(n));
    merged.push({ name: b.master, x, y, w, h, kind: by.get(b.master)?.kind ?? layout.kind,
      bond: b.speed, members: b.members, ...(b.ga ? { ga: b.ga } : {}),
      /* where the cages it covers actually are, so the drawing can still show
         four openings in one port rather than one large empty box */
      slots: cages.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })) });
  });
  if (!merged.length) return layout;
  return { ...layout, cages: [...layout.cages.filter((c) => !eaten.has(c.name)), ...merged] };
}

/* systemctl show, as the page needs it. "unknown" is its own answer: the probe
   failing is not the same claim as the service being down. */
export function cpssService(payload) {
  const p = payload ?? {};
  const active = String(p.active ?? "unknown");
  return {
    active,
    sub: String(p.sub ?? ""),
    enabled: String(p.enabled ?? ""),
    since: String(p.since ?? ""),
    pid: String(p.pid ?? "0") === "0" ? "" : String(p.pid),
    // the file the switch reads, and the mode <args> records (pywww 1.48.31; "" before)
    config: String(p.config ?? ""),
    configured: String(p.configured ?? ""),
    running: active === "active",
    known: active !== "unknown" && active !== "",
    /* "failed", or active with a sub-state that is not running (activating,
       auto-restart): both mean the switch is not answering right now. */
    broken: active === "failed" || active === "inactive" ||
      (active === "active" && !!p.sub && p.sub !== "running"),
  };
}

/* "-inf dBm" is what a cage with no light in it reads. It is the absence of a
   measurement rather than a very small one, so the page shows a dash. */
export const dbmText = (v) => {
  const s = String(v ?? "").trim();
  return !s || /inf/i.test(s) ? "" : s;
};

/* What the apply button sends: the same shape the device answered with, since
   set_switch_interface reads its own output back. */
export const switchInterfacePayload = (rows) => ({
  interfaces: (rows ?? []).map((r) => ({
    name: r.name, enable: !!r.enable, speed: r.speed, fec: r.fec,
  })),
});

export const switchIfaceChanged = (base, cur) => {
  const was = new Map((base ?? []).map((r) => [r.name, r]));
  return (cur ?? []).filter((r) => {
    const b = was.get(r.name);
    return b && (b.enable !== r.enable || b.speed !== r.speed || b.fec !== r.fec);
  });
};

/* The file the mode maps to; the symlink is repointed at it. */
export const switchModeFile = (mode) => (mode === "custom" || mode === "grism-a" ? mode + ".config" : "normal.config");

/* The mode the switch is in, read off the file it loads (pywww 1.48.31's
   `config` in get_cpss_service and `active` in get_switch_interface):
   normal.config is the per-port mode, grism-a.config the one with a GRISM-A (its
   per-port settings are normal.config's), anything else -- custom.config or one of
   the preset files -- is edited as text. "" is not known (an older pywww, or no
   link at all). */
export const switchModeOfFile = (file) => (!file ? "" : file === "normal.config" ? "normal" : file === "grism-a.config" ? "grism-a" : "custom");

/* Why the mode shown may not be the one a reader expects: the switch reads a
   file that is neither of the two this page edits, or <args> records another
   mode than the switch is in. The page follows the switch, and says so: a Q8
   whose link pointed at a custom.config left from months before while <args>
   said normal had its per-port settings applied and changed nothing, since
   the restart re-read the other file (2026-11-27). */
export function switchModeIssue(file, configured) {
  if (!file) return null;
  if (!["normal.config", "custom.config", "grism-a.config"].includes(file)) return { kind: "file", file };
  const mode = switchModeOfFile(file);
  if (configured && configured !== mode) return { kind: "args", mode, configured };
  return null;
}

/* ---- the mode with a GRISM-A (pywww 1.48.80 switchgrisma.py): what the form checks and draws ---- */
export const GA_CAGES = LANE_GROUPS;
export const GA_MAX_PORTS = 54;                       // of one GRISM-A, as the device has it

/* "P1-8, p20" -> {ports: ["P1" .. "P8", "P20"], bad: ""}, in the order written: extend_grism counts VLANs along it. */
export function gaExpand(text) {
  const ports = [];
  for (const part of String(text ?? "").split(/[,\s]+/).filter(Boolean)) {
    const m = /^P(\d+)-P?(\d+)$/i.exec(part);
    let more;
    if (m && +m[1] <= +m[2] && +m[2] - +m[1] < 1000) more = Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => "P" + (+m[1] + i));
    else if (/^P\d+(_\d)?$/i.test(part)) more = [part.toUpperCase()];
    else return { ports: [], bad: part };
    more.forEach((p) => { if (!ports.includes(p)) ports.push(p); });
  }
  return { ports, bad: "" };
}
export const gaVlan = (link, i) => Number(link.vlan || 0) + (Number(link.vlan) ? i : 0);

/* ["V101", "V102", "V120"] -> "V101-V102, V120". */
export function gaRanges(names) {
  const runs = [], num = (n) => /^([A-Z]+)(\d+)$/.exec(n);
  [...(names ?? [])].sort((a, b) => (num(a)?.[2] ?? 0) - (num(b)?.[2] ?? 0)).forEach((n) => {
    const m = num(n), last = runs[runs.length - 1], l = last && num(last[1]);
    if (m && l && m[1] === l[1] && +m[2] === +l[2] + 1) last[1] = n; else runs.push([n, n]);
  });
  return runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ");
}

/* What has to stand in the GRISM-A's configuration for a link. The port the cable is in is not known here. */
export const gaSnippet = (link) => `<extend_grism><in>${gaRanges(gaExpand(link.ports).ports).replace(/-P/g, "-").replace(/ /g, "")}</in><out>P?</out><vlan_id_start>${link.vlan}</vlan_id_start></extend_grism>`;

/* Where the GRISM-A is, of one slot: asked for its ports' links or not, its address and account when somebody gave them
   (an image's own are nobody's answer), how often. */
const gaServer = (slot) => ({ ask: slot?.enable === true, ip: slot?.known ? slot.ip : "", user: slot?.known ? slot.user : "", pass: "",
  every: slot?.interval == null ? "" : String(slot.interval) });

/* A further link: a cage that is free, and the next hundred for its VLANs. */
export function gaNewLink(links, info) {
  const slot = (info?.servers ?? [])[(links ?? []).length], cage = Object.keys(GA_CAGES).find((c) => !(links ?? []).some((l) => l.port === c)) ?? "0/1";
  const now = (info?.cages ?? []).find((c) => c.port === cage) ?? {}, speed = BOND_SPEEDS.includes(String(now.speed)) ? String(now.speed) : "40000";
  return { port: cage, speed, fec: BOND_SPEEDS.includes(String(now.speed)) && switchFecChoices({ speed }).includes(now.fec) ? now.fec : "None",
    ports: "P1-48", vlan: String(101 + 100 * (links ?? []).length), off: [], ...gaServer(slot) };
}

/* get_switch_interface_grisma -> the form's links; one new link where the mode was never used. */
export function gaDraft(info) {
  const links = (info?.active ? info.trunks ?? [] : []).map((t) => {
    const slot = (info.servers ?? []).find((s) => s.name === t.server);
    return { port: t.port, speed: String(t.speed), fec: t.fec, ports: gaRanges(t.ports).replace(/-P/g, "-"), vlan: String(t.vlan), off: t.ports.filter((p) => !(t.use ?? t.ports).includes(p)), ...gaServer(slot) };
  });
  return links.length ? links : [gaNewLink([], info)];
}

/* What keeps the form from being sent, as keys "name" or "name:detail" (set.ga.p.<name>). The device checks it all again. */
export function gaProblems(links, info) {
  const out = [], vlans = new Map();
  (links ?? []).forEach((l, i) => {
    const { ports, bad } = gaExpand(l.ports), vlan = Number(l.vlan), last = vlan + ports.length - 1, slot = (info?.servers ?? []).find((s) => s.name === "ga" + (i + 1));
    if (bad) out.push("ports:" + bad); else if (!ports.length || ports.length > GA_MAX_PORTS) out.push("count:" + GA_MAX_PORTS);
    else if (!ports.some((p) => !l.off.includes(p))) out.push("pick:" + l.port);
    if (!vlan || vlan < 2 || last > 4094) out.push("vlan:" + l.port);
    else {
      for (let v = vlan; v <= last; v++) if (vlans.has(v) && vlans.get(v) !== i) { out.push("overlap:" + v); break; } else vlans.set(v, i);
      if (last >= 1000 && vlan <= 1015) out.push("own:1000-1015");
    }
    const ip = l.ip.trim(), user = l.user.trim(), every = String(l.every ?? "");
    if (!l.ask) return;
    if (!/^[A-Za-z0-9._-]{1,253}$/.test(ip) || !user || /[<>&\s]/.test(user)) out.push("server:" + l.port);
    else if (!l.pass && !(slot?.password && ip === slot.ip && user === slot.user)) out.push("pass:" + l.port);
    if (every !== "" && (!/^\d{1,4}$/.test(every) || +every < 1 || +every > 3600)) out.push("every:" + l.port);
  });
  return [...new Set(out)];
}

/* What "Switch mapping" leaves to the links while the mode is on (the user, 2026-12-31: the two overlap): the slots of the
   links, set on the switch's page, and those nobody uses -- a further GRISM-A is a further link. null = the mode is not on,
   every slot is edited there as on any other model. */
export function gaMapping(info, servers) {
  if (!info?.active || !(info.trunks ?? []).length) return null;
  const links = info.trunks.map((t) => {
    const slot = (info.servers ?? []).find((s) => s.name === t.server), use = t.use ?? t.ports;
    return { server: t.server, port: t.port, ip: slot?.enable ? slot.ip : "", count: use.length, ports: gaRanges(use),
      vports: gaRanges(t.ports.map((p, i) => [p, "V" + (t.vlan + i)]).filter(([p]) => use.includes(p)).map(([, v]) => v)) };
  });
  const ours = new Set(links.map((l) => l.server));
  return { links, edit: (servers ?? []).filter((s) => !ours.has(s.name) && s.enable).map((s) => s.name) };
}

/* The same links for the front panel on the traffic page: each cage group as one port, and the state of every V port behind
   it. `info` is get_switch_interface_grisma?state=1 (pywww 1.48.83; without its `state` the link itself is not known), `rows`
   the port statistics. The engine says "up" for every V port of a GRISM-A that does not answer, so then it is not known. */
export function gaPanel(info, rows) {
  if (!info?.active) return [];
  const by = new Map((rows ?? []).filter((r) => r?.name).map((r) => [String(r.name), r])), n = (x) => Number(/(\d+)$/.exec(x)?.[1] ?? 0);
  return [...(info.trunks ?? [])].sort((a, b) => n(a.port) - n(b.port)).map((t) => {
    const slot = (info.servers ?? []).find((s) => s.name === t.server), far = info.state?.servers?.[t.server], own = info.state?.ports?.[t.port];
    const say = far?.say ?? (slot?.enable ? null : "off"), use = new Set(t.use ?? t.ports), asked = say === "ok" || say === null;
    const ports = t.ports.map((p, i) => {
      const v = "V" + (Number(t.vlan) + i), row = by.get(v), there = far?.ports?.[p];
      const state = !use.has(p) ? "unused" : !row || !asked || (say === "ok" && !there) ? "unknown" : there && there[0] === false ? "off" : Number(row.linkStatus) === 1 ? "up" : "down";
      const moves = state === "up" || state === "unknown" ? panelPortState(row && { ...row, linkStatus: 1 }) : { rx: 0, tx: 0 };
      return { p, v, state, rx: moves.rx > 0, tx: moves.tx > 0 };
    });
    // the port the cable is in over there: the only other one that is up at the link's speed
    const ends = Object.entries(far?.ports ?? {}).filter(([p, s]) => !t.ports.includes(p) && s[1] && String(s[2]) === String(t.speed)).map(([p]) => p);
    const used = ports.filter((p) => p.state !== "unused");
    return { port: t.port, master: switchPanelName(t.port), cages: [t.port, ...(LANE_GROUPS[t.port] ?? [])].map(switchPanelName).sort((a, b) => n(a) - n(b)),
      speed: String(t.speed), speedText: Number(t.speed) / 1000 + "G", server: t.server, ip: slot?.ip ?? "", link: own ? own.link === true : null, say,
      uplink: ends.length === 1 ? ends[0] : "", ports, used: used.length, up: asked ? used.filter((p) => p.state === "up").length : null,
      vports: gaRanges(used.map((p) => p.v)), rx: own?.link !== false && ports.some((p) => p.rx), tx: own?.link !== false && ports.some((p) => p.tx) };
  });
}
/* The V ports in the order of the cages (2.482.0): a link's V ports stand where the four cages it took stood, so V101-V148 come before V4
   when the cable is in V0-V3's, and after V11 when it is in V12-V15's. Without a link the rows stay as they came. */
export function gaOrder(vRows, links) {
  if (!links?.length) return vRows;
  const n = (x) => Number(/(\d+)$/.exec(x)?.[1] ?? 0), at = new Map(links.flatMap((l) => l.ports.map((p, i) => [p.v, [n(l.cages[0]), i]]))), key = (r) => at.get(r.name) ?? [n(r.name), 0];
  return vRows.map((r, i) => [r, key(r), i]).sort(([, a, i], [, b, j]) => a[0] - b[0] || a[1] - b[1] || i - j).map(([r]) => r);
}
/* Where they are drawn under the panel `L`: a box a link, its ports in two rows (the first over the second, as on the GRISM-A), a gap
   after every twelve. The first cable goes straight down; another one round the right side, so that none crosses. */
export function gaPanelLayout(L, links) {
  const W = 26, H = 17, GAP = 2, TOP = 15, ROW = H + 7, GRID = 154, UP = { x: 97, w: 40 }, BOX = 73, CABLE = 22, NEXT = 20;
  const columns = Math.max(1, ...links.map((l) => Math.ceil(l.ports.length / 2))), colX = (c) => GRID + c * (W + GAP) + Math.floor(c / 6) * 7;
  const w = Math.max(L.width - 2, colX(columns - 1) + W + 13), side = links.length > 1 ? 13 : 0;
  const blocks = links.map((link, k) => {
    const y = L.height + CABLE + k * (BOX + NEXT), cage = L.cages.find((c) => c.ga === link), from = cage ? cage.x + cage.w / 2 : UP.x + UP.w / 2, start = cage ? cage.y + cage.h : L.height;
    const to = UP.x + UP.w / 2, lane = L.height + (k ? 6 : 14), right = 1 + w + side / 2 + 1;
    return { link, x: 1, y, w, h: BOX, up: { ...UP, y: y + TOP, h: ROW + H },
      cable: k ? `M ${from} ${start} V ${lane} H ${right} V ${y - NEXT / 2} H ${to} V ${y + TOP}` : `M ${from} ${start} V ${lane} H ${to} V ${y + TOP}`,
      ports: link.ports.map((port, i) => ({ port, x: colX(Math.floor(i / 2)), y: y + TOP + (i % 2) * ROW, w: W, h: H, top: i % 2 === 0 })) };
  });
  return { width: Math.max(L.width, w + 2 + side), height: L.height + CABLE + links.length * BOX + (links.length - 1) * NEXT + 1, blocks };
}

/* ============================================================
   MEC mapping table — the S1AP/NGAP item table, a page at a time
   ------------------------------------------------------------
   get_s1ap_items answers with the rows the filters matched, windowed by the
   offset/limit the caller asked for (statistics.c). The counts matter as much
   as the rows: `matched` is how many rows the filters accepted in total, which
   is the only way to know how many pages there are, and `truncated` says the
   firmware's 64KB buffer ended the page rather than the data -- a short page
   that is not the last one.
   ============================================================ */

/* A plain grouped number: 51,234. fmtNum compacts to 51.23K, which is right
   for a counter tile and wrong for "showing 1-50 of 51,234" -- a row count the
   reader may want to compare or type into the page box. */
export const fmtCount = (n) => {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

/* The UE address filter is matched by ipv4_in_ipv4str (src/utils-inline.h:95):
   an address on its own, or a subnet as a.b.c.d/24 or a.b.c.d/255.255.255.0.
   Anything else makes inet_addr fail and every row drop out, which looks like
   an empty table rather than a typo -- so check it here. */
export function s1apUeFilterProblem(text) {
  const raw = String(text ?? "").trim();
  if (!raw || raw === "all") return null;
  const [addr, mask, ...rest] = raw.split("/");
  if (rest.length) return { kind: "syntax" };
  const isIp = (v) => /^\d{1,3}(\.\d{1,3}){3}$/.test(v) && v.split(".").every((o) => +o >= 0 && +o <= 255);
  if (!isIp(addr)) return { kind: "syntax" };
  if (mask === undefined) return null;
  if (/^\d{1,2}$/.test(mask)) return +mask <= 32 ? null : { kind: "prefix" };
  return isIp(mask) ? null : { kind: "mask" };
}

export const s1apIdleProblem = (text) => {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  return /^\d+$/.test(raw) ? null : { kind: "syntax" };
};

/* The query the page sends. Built here so the filters, the window and the
   "all" default are one testable thing rather than string concatenation
   spread through the component. */
export function s1apQuery({ page = 1, size = S1AP_PAGE_DEFAULT, ue = "", all = false, idleOp = "le", idleSecs = "", sort = null } = {}) {
  const { offset, limit } = s1apWindow(page, size);
  const q = new URLSearchParams();
  /* Three states, and the firmware spells them differently: a filter is the
     address or subnet itself; empty means every row that has a UE address;
     and the literal "all" is the only way to include the rows that do not
     have one yet (statistics.c). Empty is the default because a row with no
     UE address says nothing about a subscriber. */
  const typed = String(ue ?? "").trim();
  q.set("ue-ipv4", typed || (all ? "all" : ""));
  const secs = String(idleSecs ?? "").trim();
  if (/^\d+$/.test(secs) && +secs > 0) {
    q.set("max-idle", secs);
    // great-than=1 keeps rows idle for longer than this; anything else keeps
    // the rows at or below it (statistics.c)
    q.set("great-than", idleOp === "gt" ? "1" : "0");
  }
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  // ordered by the device, over every matching row, before the page is cut
  if (sort && S1AP_SORT_KEYS.includes(sort.key)) {
    q.set("sort", sort.key);
    q.set("order", sort.order === "desc" ? "desc" : "asc");
  }
  return q.toString();
}

/* What the MEC table can be ordered by (statistics.c spells them the same). */
export const S1AP_SORT_KEYS = ["ue-ipv4", "idle", "ul-bytes", "dl-bytes"];

/* A click on a column header: the same column flips its direction, another
   one starts the way it is most often wanted -- addresses and idle time up
   (most recently active first), traffic down (busiest first). */
export function s1apNextSort(current, key) {
  if (current?.key === key) return { key, order: current.order === "asc" ? "desc" : "asc" };
  return { key, order: key === "ue-ipv4" || key === "idle" ? "asc" : "desc" };
}

/* Seconds since a row was last touched, in a form that reads at a glance:
   "42s", "7m 12s", "3h 05m", "2d 04h". Idle time is the column an operator
   scans for stale entries, so it has to be comparable at a glance. */
export function fmtIdle(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), rs = s % 60;
  if (m < 60) return `${m}m ${String(rs).padStart(2, "0")}s`;
  const h = Math.floor(m / 60), rm = m % 60;
  if (h < 24) return `${h}h ${String(rm).padStart(2, "0")}m`;
  const d = Math.floor(h / 24), rh = h % 24;
  return `${d}d ${String(rh).padStart(2, "0")}h`;
}

export const S1AP_PAGE_SIZES = [25, 50, 100, 200];
export const S1AP_PAGE_DEFAULT = 50;

const s1apNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export function parseS1apItems(payload) {
  const p = payload ?? {};
  const rows = Array.isArray(p.s1ap_items) ? p.s1ap_items : [];
  const pair = (v) => (Array.isArray(v) ? [s1apNum(v[0]), s1apNum(v[1])] : [0, 0]);
  const page = pair(p.s1ap_items_page);
  /* A firmware without paging answers without these; then what came back is
     all there was, and the row count is the best "matched" available. */
  const matched = p.s1ap_items_matched == null ? rows.length : s1apNum(p.s1ap_items_matched);
  return {
    ts: s1apNum(p.ts),
    rows: rows.map((r) => ({
      mmeid: r?.mmeid ?? "", enbid: r?.enbid ?? "",
      reqIp: r?.["erab5-req-ipv4"] ?? "", reqTeid: r?.["erab5-req-teid"] ?? "",
      resIp: r?.["erab5-res-ipv4"] ?? "", resTeid: r?.["erab5-res-teid"] ?? "",
      spid: r?.spid ?? "", plmnid: r?.plmnid ?? "", cellid: r?.cellid ?? "",
      ueIp: r?.["ue-ipv4"] ?? "", idle: s1apNum(r?.idle),
      /* the UE's data-plane traffic since its IP was learned; null from a
         firmware that does not count it, so the page can tell "none yet"
         from "not counted" */
      traffic: r && r["ul-packets"] != null ? {
        ulPackets: s1apNum(r["ul-packets"]), ulBytes: s1apNum(r["ul-bytes"]),
        dlPackets: s1apNum(r["dl-packets"]), dlBytes: s1apNum(r["dl-bytes"]),
      } : null,
    })),
    matched,
    offset: page[0],
    returned: page[1] || rows.length,
    truncated: !!s1apNum(p.s1ap_items_truncated),
    used: pair(p.s1ap_items_count)[0],
    capacity: pair(p.s1ap_items_count)[1],
    teid: pair(p.s1ap_items_teid_count),
    sip: pair(p.s1ap_items_sip_count),
    /* the order the device actually applied; null when it did not -- no
       order asked for, or a firmware from before ordering */
    sort: Array.isArray(p.s1ap_items_sort) && p.s1ap_items_sort[0]
      ? { key: String(p.s1ap_items_sort[0]), order: p.s1ap_items_sort[1] === "desc" ? "desc" : "asc" } : null,
  };
}

/* How many pages `matched` rows make at this size -- at least one, so an empty
   table still reads as "page 1 of 1" rather than "page 1 of 0". */
export const s1apPageCount = (matched, size) =>
  Math.max(1, Math.ceil(Math.max(0, s1apNum(matched)) / Math.max(1, s1apNum(size) || 1)));

/* Keep a page number inside the table. Used on every move, and again when the
   table shrinks under the reader -- page 40 of a table that now has 12 pages
   is page 12, not an empty screen. */
export const s1apClampPage = (page, matched, size) =>
  Math.min(s1apPageCount(matched, size), Math.max(1, Math.floor(s1apNum(page)) || 1));

/* The window to ask the device for. */
export function s1apWindow(page, size) {
  const n = Math.max(1, s1apNum(size) || 1);
  return { offset: (Math.max(1, Math.floor(s1apNum(page)) || 1) - 1) * n, limit: n };
}

/* The page numbers a pager should offer: the ends, the current neighbourhood,
   and a gap marker where numbers were left out. */
export function s1apPageList(current, pages, span = 2) {
  const last = Math.max(1, Math.floor(s1apNum(pages)) || 1);
  const cur = Math.min(last, Math.max(1, Math.floor(s1apNum(current)) || 1));
  const want = new Set([1, last]);
  for (let i = cur - span; i <= cur + span; i++) if (i >= 1 && i <= last) want.add(i);
  const nums = [...want].sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    const prev = nums[i - 1];
    // a gap that hides exactly one number is worse than the number itself
    if (i > 0 && n - prev === 2) out.push(prev + 1);
    else if (i > 0 && n - prev > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

/* What a typed page number means. Anything that is not a page is no move at
   all, rather than jumping to 1 and losing the reader's place. */
export function s1apParsePage(text, matched, size) {
  const raw = String(text ?? "").trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = +raw;
  if (n < 1) return null;
  return s1apClampPage(n, matched, size);
}

export const MEC_ARG_KEYS = [
  "s1cCorrelation", "flowExtensionGtpTunnelhdr",
  "s1apItemsClearIdleCron", "s1apItemsClearIdleMax",
  "nrCellIdentityBits",
];

/* The firmware's cron is not the usual dialect: each field is compared with a
   single atoi (main.c:1478-1496), so "*" or one integer and nothing else: a
   step expression reads as 0. The month field is tm_mon, which is 0-based.
   All five fields must be present or the sweep never runs at all. */
export const CRON_FIELDS = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day", min: 1, max: 31 },
  { name: "month", min: 0, max: 11 },   // tm_mon: January is 0
  { name: "weekday", min: 0, max: 6 },  // tm_wday: Sunday is 0
];

export function cronProblem(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return { kind: "empty" };
  const parts = raw.split(/\s+/);
  if (parts.length !== 5) return { kind: "fields", got: parts.length };
  for (let i = 0; i < 5; i++) {
    const f = CRON_FIELDS[i], v = parts[i];
    if (v === "*") continue;
    if (!/^\d+$/.test(v)) return { kind: "syntax", field: f.name, value: v };
    const n = +v;
    if (n < f.min || n > f.max) return { kind: "range", field: f.name, value: v, min: f.min, max: f.max };
  }
  return null;
}

/* The MEC sweep's cron in words. The firmware's reading is not cron's: every
   field that is not * has to match (main.c grism_s1ap_items_clear_idle), so a
   day of the month and a weekday together mean both, not either; the month
   counts from 0; and the time is the device's own. null when the text is not
   a cron the firmware would take. `tr` supplies the phrases. */
export function describeCron(text, tr) {
  if (cronProblem(text)) return null;
  const [mi, ho, da, mo, wd] = String(text).trim().split(/\s+/).map((v) => (v === "*" ? null : +v));
  const pad = (n) => String(n).padStart(2, "0");
  const fill = (k, vars) => Object.entries(vars).reduce((s, [a, b]) => s.split("{" + a + "}").join(b), tr(k));
  const wdName = (n) => tr("cron.wdNames").split(",")[n];
  const moName = (n) => tr("cron.moNames").split(",")[n];
  const time = mi !== null && ho !== null ? fill("cron.at", { t: pad(ho) + ":" + pad(mi) })
    : mi !== null ? fill("cron.hourly", { m: pad(mi) })
      : ho !== null ? fill("cron.inHour", { h: pad(ho) })
        : tr("cron.everyMinute");
  let date;
  if (mo !== null && da !== null) date = fill("cron.yearly", { mon: moName(mo), d: da });
  else if (mo !== null) date = fill("cron.inMonth", { mon: moName(mo) });
  else if (da !== null) date = fill("cron.monthly", { d: da });
  else if (wd !== null) date = fill("cron.weekly", { wd: wdName(wd) });
  else date = tr("cron.everyDay");
  if (wd !== null && (mo !== null || da !== null)) date += fill("cron.andWeekday", { wd: wdName(wd) });
  return fill("cron.when", { date, time });
}

/* Seconds as days, hours, minutes and seconds, with the weeks or months that
   comes to once it is a week or more: 604800 -> "7 days (1 week)". */
export function fmtDuration(sec, tr) {
  const s = Math.floor(Number(sec));
  if (!Number.isFinite(s) || s < 0) return "";
  const [wk, dy, hr, mn, sc] = tr("dur.units").split(",");
  // "none" rather than "": an empty translation falls back to the English one
  const pl = tr("dur.plural") === "none" ? "" : tr("dur.plural");
  const unit = (n, u) => n + " " + u + (n === 1 ? "" : pl);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const parts = [[d, dy], [h, hr], [m, mn], [r, sc]].filter(([n]) => n > 0).map(([n, u]) => unit(n, u));
  const main = parts.length ? parts.join(" ") : unit(0, sc);
  const days = s / 86400;
  const approx = (n) => Math.round(n * 10) / 10;
  let also = "";
  if (days >= 28) {
    const mths = approx(days / 30);
    also = (Number.isInteger(days / 30) ? "" : tr("dur.about") + " ") + fill2(tr("dur.months"), mths, pl);
  } else if (days >= 7) {
    const w = days / 7;
    also = Number.isInteger(w) ? unit(w, wk) : tr("dur.about") + " " + approx(w) + " " + wk + pl;
  }
  return also ? tr("dur.with").split("{main}").join(main).split("{also}").join(also) : main;
}
function fill2(pattern, n, pl) {
  return pattern.split("{n}").join(n).split("{s}").join(n === 1 ? "" : pl);
}

/* What stops a MEC submit. */
export function mecProblems(v) {
  const out = [];
  const cron = cronProblem(v?.s1apItemsClearIdleCron);
  // an absent cron is not an error: it only means the sweep does not run.
  // `scope` says which control the message belongs beside; the problem's own
  // `field` is the cron field that is wrong, and spreading it over a key of
  // the same name is how the message went missing the first time.
  if (cron && cron.kind !== "empty") out.push({ ...cron, scope: "cron" });
  const max = String(v?.s1apItemsClearIdleMax ?? "").trim();
  if (max !== "" && !/^\d+$/.test(max)) out.push({ scope: "max", kind: "syntax" });
  // the 5G cell id is the top N bits of a 36-bit identity, kept in 32 bits
  const bits = String(v?.nrCellIdentityBits ?? "").trim();
  if (bits !== "" && !(/^\d+$/.test(bits) && Number(bits) >= 1 && Number(bits) <= 32)) out.push({ scope: "nrbits", kind: "range" });
  return out;
}

/* ============================================================
   Deduplication ports
   ------------------------------------------------------------
   A comma list of interface port names, resolved the same way the tunnel
   correlation lists are (main.c:906) -- a name the device does not have is
   dropped without a word. Empty means every port except LOOP ones, which the
   firmware skips deliberately; naming a LOOP port explicitly does dedupe it.
   ============================================================ */

export function dedupProblems(v, knownPorts = []) {
  const out = [];
  const known = new Set(knownPorts);
  if (!known.size) return out;
  for (const p of parsePortList(v?.deduplicationPorts)) {
    if (!known.has(p)) out.push({ kind: "unknownPort", port: p });
  }
  return out;
}

export const SDWAN_ARG_KEYS = [
  "grel2Correlation", "grel2CorrelationPort",
  "vxlanCorrelation", "vxlanCorrelationPort",
  "encapsulationEncrypt", "encapsulationEncryptKeyTimeout",
];

export const parsePortList = (s) =>
  String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export const formatPortList = (list) => [...new Set(list)].join(",");

export const togglePortInList = (s, port) => {
  const list = parsePortList(s);
  return formatPortList(list.includes(port) ? list.filter((p) => p !== port) : [...list, port]);
};

/* What stops a submit. Each problem names the tunnel it belongs to so the card
   can put the message beside the right block. */
export function sdwanProblems(v, knownPorts = []) {
  const out = [];
  const known = new Set(knownPorts);
  for (const [tunnel, on, raw] of [
    ["l2gre", !!v?.grel2Correlation, v?.grel2CorrelationPort],
    ["vxlan", !!v?.vxlanCorrelation, v?.vxlanCorrelationPort],
  ]) {
    const ports = parsePortList(raw);
    if (on && !ports.length) out.push({ tunnel, kind: "noPorts" });
    if (known.size) for (const p of ports) {
      if (!known.has(p)) out.push({ tunnel, kind: "unknownPort", port: p });
    }
  }
  const t = String(v?.encapsulationEncryptKeyTimeout ?? "").trim();
  if (t !== "" && !/^\d+$/.test(t)) out.push({ tunnel: "encrypt", kind: "timeout" });
  return out;
}

/* ============================================================
   L2GRE correlation table

   The device maps an inner source MAC to the tunnel it was seen inside, so a
   session can be followed back to the endpoint carrying it. Each row arrives as
   a fixed array: [table index, inner MAC, outer source MAC, outer dest MAC,
   outer source IP, outer dest IP, seconds since the entry was last refreshed]
   (src/statistics.c). The index is an internal slot number and is not shown.
   ============================================================ */

export function parseL2greCorrelation(payload) {
  const raw = Array.isArray(payload?.gre_l2_correlation_table) ? payload.gre_l2_correlation_table : [];
  const rows = raw
    .filter((r) => Array.isArray(r) && r.length >= 6)
    .map((r) => ({
      innerMac: String(r[1] ?? ""),
      outerSrcMac: String(r[2] ?? ""),
      outerDstMac: String(r[3] ?? ""),
      outerSrcIp: String(r[4] ?? ""),
      outerDstIp: String(r[5] ?? ""),
      ageSec: Number.isFinite(Number(r[6])) ? Number(r[6]) : null,
    }));
  const n = Number(payload?.gre_l2_correlation_table_count);
  return {
    rows,
    // the device's own count, which is what decides whether there is a page to
    // show -- it counts what it put in the array
    count: Number.isFinite(n) ? n : rows.length,
    hidden: Number(payload?.gre_l2_correlation_table_non_displayed_count) || 0,
    ts: Number(payload?.ts) || null,
  };
}

/* ============================================================
   Suggested names

   A name is optional everywhere, and an unnamed element shows as a bare id in
   the chain flow, the health panel and the simulator. These read what the
   element already says about itself and propose a short label for it -- nothing
   is applied until the user takes it.
   ============================================================ */

const firstFind = (node) => {
  if (!node) return null;
  if (node.t === "find") return node;
  for (const c of node.children ?? []) { const f = firstFind(c); if (f) return f; }
  return null;
};
const countFinds = (node) =>
  !node ? 0 : (node.t === "find" ? 1 : (node.children ?? []).reduce((n, c) => n + countFinds(c), 0));

export function suggestFilterName(f) {
  const find = firstFind(f?.root);
  if (!find) return "";
  const val = String(find.val ?? "").trim();
  const rel = find.rel && find.rel !== "==" ? ` ${find.rel}` : " ";
  const head = `${find.field}${val ? rel + val : ""}`.trim();
  const more = countFinds(f.root) - 1;
  return more > 0 ? `${head} +${more}` : head;
}

export function suggestOutputName(o) {
  const mods = (o?.mods ?? []).filter((m) => m && m.k);
  const strip = mods.find((m) => m.k === "stripping");
  const tag = mods.find((m) => m.k === "tagging");
  const port = o?.port || "";
  if (strip) return `strip ${strip.val} to ${port}`.trim();
  if (tag) return `tag ${tag.val} to ${port}`.trim();
  if (mods.length) {
    const k = mods[0].k;
    const family = k.includes("_") ? k.split("_")[0] : k.replace(/_/g, " ");
    return `${family} to ${port}`.trim();
  }
  return port ? `to ${port}` : "";
}

export function suggestActionName(a) {
  if (!a) return "";
  if (a.type === "linkpairs") return `link ${a.portA}-${a.portB}`;
  const mods = (a.mods ?? []).filter((m) => m && m.k);
  const port = a.port || "";
  if (!mods.length) return port ? `on ${port}` : "";
  const m = mods[0];
  const val = String(m.val ?? "").trim();
  const what = m.k === "stripping" || m.k === "tagging" ? `${m.k.replace(/ping$/, "")} ${val}`
    : `${m.k.replace(/_/g, " ")}${val ? " " + val : ""}`;
  return `${what} on ${port}`.trim();
}

export function suggestInputName(i) {
  if (!i) return "";
  const port = i.port || "";
  if (i.type === "replayPcap") {
    const first = (i.filepaths ?? []).find(Boolean) || "";
    const file = first.split("/").filter(Boolean).pop() || "";
    return file ? `replay ${file}` : (port ? `replay to ${port}` : "replay");
  }
  return port ? `${i.type} on ${port}` : String(i.type ?? "");
}

export const SUGGESTORS = {
  filter: suggestFilterName, output: suggestOutputName,
  action: suggestActionName, input: suggestInputName,
};
export const suggestName = (kind, item) => {
  const s = (SUGGESTORS[kind]?.(item) ?? "").trim();
  return s.length > 40 ? s.slice(0, 39) + "…" : s;
};

/* ============================================================
   The switch in front of the VPorts

   A VPort is the device's side of a VLAN trunk from a switch: the switch tags
   each of its ports with a VLAN, the device reads the tag to decide which VPort
   a packet arrived on, and tags what it sends back the same way. So a VPort's
   link state is really the switch port's, and the device has to ask the switch
   over the network -- which is what these server entries are for, and why each
   carries a table pairing one side with the other.

   Two kinds, because there are two kinds of switch:

     grism_A_servers     every model. A P4 or SDN switch, reached with a user
                         and a password, mapping switch port name -> VPort.
                         Two slots, ga1 and ga2, fixed by the firmware.
     adsn_agent_servers  Q16 and Q8 only, alongside their own cpss switch. The
                         ADSN agent, reached on a port with no credentials,
                         mapping VPort -> switch port number.

   Mapping rows are sent as add/delete against what the device already holds,
   not as a whole list -- that is what <mapping type="…"> means -- so the rows
   nobody touched are left alone.
   ============================================================ */

export const A_SERVER_SLOTS = ["ga1", "ga2"];
export const ADSN_AGENT_SLOTS = ["agent1"];

/* Only the boards that carry a Marvell switch of their own run an ADSN agent
   beside it. Matched the way the other model tables are. */
export const hasAdsnAgent = (model) => /\bQ(16|8)\b|Q16|Q8/.test(String(model ?? "").toUpperCase());

const mapRows = (rows, a, b) => (rows ?? [])
  .map((m) => ({ [a]: String(m?.[a === "switchPort" ? "virtual_port" : "name"] ?? "").trim(),
                 [b]: String(m?.[b === "vport" ? "vport" : "port"] ?? "").trim() }))
  .filter((m) => m[a] || m[b]);

/* Which API the device calls on an A server. Both ends are SDN switches; what
   differs is the protocol they speak: with aph the device logs in at
   /grism/auth/direct_login and reads /grism/task/ports/status (GRISM-APH),
   without it /direct_login then /interface/features (GRISM-A). The flag only
   exists on the arm64 firmware -- a config that has never carried it speaks
   GRISM-A and has no choice to offer. */
export const A_SERVER_KINDS = { true: "aph", false: "a" };
export const aServerKind = (srv) => (srv?.aph ? "aph" : "a");

export function parseAServers(cfg) {
  return (cfg?.grism_A_servers ?? []).map((s) => ({
    name: String(s?.name ?? "").trim(),
    enable: s?.enable === true,
    aph: s?.aph === true,
    /* whether this firmware knows the flag at all -- MIPS builds have no APH
       path, and offering the choice there would promise something the device
       cannot do */
    hasAph: !!s && Object.prototype.hasOwnProperty.call(s, "aph"),
    ip: String(s?.ip ?? "").trim(),
    user: String(s?.user ?? "").trim(),
    interval: String(s?.interval ?? ""),
    mapping: mapRows(s?.mapping, "switchPort", "vport"),
  })).filter((s) => s.name);
}

export function parseAdsnAgents(cfg) {
  return (cfg?.adsn_agent_servers ?? []).map((s) => ({
    name: String(s?.name ?? "").trim(),
    enable: s?.enable === true,
    ip: String(s?.ip ?? "").trim(),
    port: String(s?.port ?? "").trim(),
    interval: String(s?.interval ?? ""),
    mapping: mapRows(s?.mapping, "vport", "port"),
  })).filter((s) => s.name);
}

/* Which rows have to be added and which removed to get from one mapping table
   to another. A row is its pair: changing either side is a delete and an add,
   because that is all the device understands. */
export function mappingDiff(base, now, keys) {
  const key = (m) => keys.map((k) => String(m?.[k] ?? "").trim()).join("\u0000");
  const had = new Map((base ?? []).map((m) => [key(m), m]));
  const has = new Map((now ?? []).map((m) => [key(m), m]));
  return {
    add: [...has].filter(([k]) => !had.has(k)).map(([, m]) => m),
    remove: [...had].filter(([k]) => !has.has(k)).map(([, m]) => m),
  };
}

const sameScalars = (a, b, keys) => keys.every((k) => String(a?.[k] ?? "") === String(b?.[k] ?? ""));

/* One <find> per server that changed. The scalars go in whole -- the device
   takes the last value for each, so sending the ones that did not change costs
   nothing -- and the mapping rows go in as the add/delete the firmware parses.
   passhash is only sent when a new password was typed: the config holds a hash
   and there is nothing to send back otherwise. */
/* The value one past this one, for the row a mapping card adds. Mappings run
   in sequence -- P1→V1, P2→V2 -- so the useful blank row is the previous one
   stepped on, not an empty pair. The trailing number is what moves; anything
   in front of it, and the width it was padded to, stay as they were. */
export function nextMappingValue(v) {
  const m = /^(.*?)(\d+)$/.exec(String(v ?? "").trim());
  if (!m) return "";
  const next = String(Number(m[2]) + 1);
  // "V09" steps to "V10", not "V010"
  return m[1] + (m[2].length > 1 && m[2].startsWith("0") ? next.padStart(m[2].length, "0") : next);
}

/* The row to add after these ones: the last row stepped on, or blanks when
   there is nothing to step from. */
export function nextMappingRow(rows, keys) {
  const last = (rows ?? [])[(rows ?? []).length - 1];
  return Object.fromEntries(keys.map((k) => [k, last ? nextMappingValue(last[k]) : ""]));
}

export function buildAServersConfigSet(now, base, passwords = {}) {
  const parts = [];
  for (const s of now ?? []) {
    const was = (base ?? []).find((b) => b.name === s.name) ?? { mapping: [] };
    const diff = mappingDiff(was.mapping, s.mapping, ["switchPort", "vport"]);
    const pass = passwords[s.name];
    const changed = !sameScalars(was, s, ["enable", "ip", "user", "interval", "aph"]) ||
      diff.add.length || diff.remove.length || pass;
    if (!changed) continue;
    let body = `<enable>${s.enable ? "True" : "False"}</enable>` +
      `<ip>${esc(s.ip)}</ip><user>${esc(s.user)}</user>`;
    if (s.hasAph) body += `<aph>${s.aph ? "True" : "False"}</aph>`;
    if (pass) body += `<passhash>${esc(pass)}</passhash>`;
    body += `<interval>${esc(String(s.interval))}</interval>`;
    for (const m of diff.add) {
      body += `<mapping type="add"><virtual_port>${esc(m.switchPort)}</virtual_port>` +
        `<vport>${esc(m.vport)}</vport></mapping>`;
    }
    for (const m of diff.remove) {
      body += `<mapping type="delete"><virtual_port>${esc(m.switchPort)}</virtual_port>` +
        `<vport>${esc(m.vport)}</vport></mapping>`;
    }
    parts.push(`  <grism_A_servers><find name="${esc(s.name)}">${body}</find></grism_A_servers>`);
  }
  return parts.length ? `<configSet reboot="no">\n${parts.join("\n")}\n</configSet>` : "";
}

export function buildAdsnAgentsConfigSet(now, base) {
  const parts = [];
  for (const s of now ?? []) {
    const was = (base ?? []).find((b) => b.name === s.name) ?? { mapping: [] };
    const diff = mappingDiff(was.mapping, s.mapping, ["vport", "port"]);
    if (sameScalars(was, s, ["enable", "ip", "port", "interval"]) &&
        !diff.add.length && !diff.remove.length) continue;
    let body = `<enable>${s.enable ? "True" : "False"}</enable>` +
      `<ip>${esc(s.ip)}</ip><port>${esc(String(s.port))}</port>` +
      `<interval>${esc(String(s.interval))}</interval>`;
    for (const m of diff.add) {
      body += `<mapping type="add"><name>${esc(m.vport)}</name><port>${esc(String(m.port))}</port></mapping>`;
    }
    for (const m of diff.remove) {
      body += `<mapping type="delete"><name>${esc(m.vport)}</name><port>${esc(String(m.port))}</port></mapping>`;
    }
    parts.push(`  <adsn_agent_servers><find name="${esc(s.name)}">${body}</find></adsn_agent_servers>`);
  }
  return parts.length ? `<configSet reboot="no">\n${parts.join("\n")}\n</configSet>` : "";
}

/* What cannot be submitted, and why. Only an enabled server is checked hard:
   a slot left switched off is allowed to be half-filled, which is how both
   slots ship. */
export function switchServerProblems(servers, { vports = [], kind = "a" } = {}) {
  const out = [];
  const known = new Set(vports);
  for (const s of servers ?? []) {
    const where = s.name;
    if (s.enable && !s.ip) out.push({ scope: where, kind: "noIp" });
    if (s.ip && !/^[A-Za-z0-9._-]+$/.test(s.ip)) out.push({ scope: where, kind: "badIp" });
    const iv = String(s.interval ?? "").trim();
    if (iv !== "" && (!/^\d+$/.test(iv) || +iv < 1)) out.push({ scope: where, kind: "badInterval" });
    if (kind === "adsn") {
      const p = String(s.port ?? "").trim();
      if (s.enable && (!/^\d+$/.test(p) || +p < 1 || +p > 65535)) out.push({ scope: where, kind: "badPort" });
    }
    const seen = new Set();
    (s.mapping ?? []).forEach((m, row) => {
      const vport = String(m.vport ?? "").trim();
      const other = String(kind === "adsn" ? m.port : m.switchPort ?? "").trim();
      if (!vport || !other) out.push({ scope: where, row, kind: "incomplete" });
      if (vport && seen.has(vport)) out.push({ scope: where, row, kind: "duplicate", vport });
      if (vport) seen.add(vport);
      /* A VPort the device does not have is a row that can never match -- but
         it is not a reason to refuse the whole card: every device ships with
         sample rows (V1000_SAMPLE) that are exactly this, and a VPort may yet
         be added. Said on the row, not in the way. */
      if (vport && known.size && !known.has(vport)) out.push({ scope: where, row, kind: "unknownVport", vport, warn: true });
      if (kind === "adsn" && other && !/^\d+$/.test(other)) out.push({ scope: where, row, kind: "badSwitchPort" });
    });
  }
  return out;
}

/* ============================================================
   Virtual ports

   A VPORT groups physical ports under one name, optionally on a VLAN. They are
   added and removed through <interfaces><find type="VPORT">, and only take
   effect after a restart -- so the whole set of changes goes in one configSet,
   and the caller restarts the device afterwards through /grism/task/reboot
   rather than through the configSet's own reboot attribute.
   ============================================================ */

export function parseVports(cfg) {
  const iface = (cfg?.interfaces ?? []).find((i) => (i?.type || "").toUpperCase() === "VPORT");
  return (iface?.ports ?? []).map((p) => ({
    name: String(p?.name ?? ""),
    ports: String(p?.port ?? ""),
    vlanid: p?.vlanid == null || p.vlanid === 0 ? "" : String(p.vlanid),
    description: String(p?.description ?? ""),
  })).filter((v) => v.name);
}

export const vportPortList = (s) =>
  String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/* What stops a submit. Each problem names the row it belongs to. */
export function vportProblems({ adds = [], deletes = [], existing = [], devicePorts = [] } = {}) {
  const out = [];
  const known = new Set(devicePorts);
  const kept = existing.filter((v) => !deletes.includes(v.name)).map((v) => v.name);
  const seen = new Set(kept);
  adds.forEach((a, i) => {
    const name = String(a?.name ?? "").trim();
    if (!name) out.push({ row: i, kind: "noName" });
    else if (!/^V\d+$/.test(name)) out.push({ row: i, kind: "badName", name });
    else if (seen.has(name)) out.push({ row: i, kind: "duplicate", name });
    if (name) seen.add(name);
    const ports = vportPortList(a?.ports);
    if (!ports.length) out.push({ row: i, kind: "noPorts" });
    if (known.size) for (const p of ports) {
      if (!known.has(p)) out.push({ row: i, kind: "unknownPort", port: p });
    }
    /* The VLAN id is what a virtual port is for: it is the tag the group is
       addressed by, and a member added without one is not reachable as a
       virtual port at all. So it is required, not optional. */
    const v = String(a?.vlanid ?? "").trim();
    if (v === "") out.push({ row: i, kind: "noVlan" });
    else if (!(/^\d+$/.test(v) && +v >= 1 && +v <= 4094)) out.push({ row: i, kind: "badVlan", vlan: v });
  });
  return out;
}

export function buildVportConfigSet({ adds = [], deletes = [] } = {}) {
  const rows = [
    ...adds.map((a) => {
      const vlan = String(a?.vlanid ?? "").trim();
      return `      <ports type="add"><name>${esc(String(a?.name ?? "").trim())}</name>` +
        `<port>${esc(vportPortList(a?.ports).join(","))}</port>` +
        `<vlanid>${esc(vlan)}</vlanid></ports>`;
    }),
    ...deletes.map((n) => `      <ports type="delete" name="${esc(n)}" />`),
  ];
  return `<configSet reboot="no">\n  <interfaces>\n    <find type="VPORT">\n${rows.join("\n")}\n    </find>\n  </interfaces>\n</configSet>`;
}

/* The next virtual port, following on from the one before it: the same members,
   the name and VLAN stepped by one. Adding a group of them is the common case,
   and they are almost always consecutive. */
export function nextVport(prev) {
  if (!prev) return { name: "", ports: "", vlanid: "" };
  const m = /^V(\d+)$/.exec(String(prev.name ?? "").trim());
  const vlan = String(prev.vlanid ?? "").trim();
  return {
    name: m ? "V" + (Number(m[1]) + 1) : "",
    ports: String(prev.ports ?? ""),
    vlanid: /^\d+$/.test(vlan) && +vlan < 4094 ? String(+vlan + 1) : "",
  };
}

/* ============================================================
   T12S front panel

   Drawn from the product photo: a management RJ45, then two stacked 2x2 blocks
   of SFP cages, then four on their own at the right. The odd-numbered port of
   each pair is the upper cage, which is how the silkscreen reads -- P1 above
   P0, P3 above P2, and so on.
   ============================================================ */

const T12S_BLOCKS = [
  { x: 130, top: ["P1", "P3"], bottom: ["P0", "P2"] },
  { x: 230, top: ["P5", "P7"], bottom: ["P4", "P6"] },
];
const T12S_RIGHT = ["P8", "P9", "P10", "P11"];

/* How much room a port button on the simulate page can take. Sizing by count
   rather than by a fixed width is what keeps a 32-port device on one row and
   still gives a 12-port one a target worth clicking. */
export function panelDensity(portCount) {
  const n = Number(portCount) || 0;
  // thresholds are about columns, not ports: the panel stacks two per column,
  // so 12 ports is six columns and has width to spare at the roomy size
  if (n <= 12) return "lg";
  if (n <= 20) return "md";
  if (n <= 32) return "sm";
  return "xs";
}

/* Which models have their chassis drawn. Named for what it decides, rather
   than borrowing the speed switch's predicate, which is about something else. */
export const hasFrontPanel = (model) => !!panelModel(model);
export function panelModel(model) {
  const m = String(model ?? "").toUpperCase();
  if (m.includes("T12S")) return "T12S";
  if (m.includes("G8S")) return "G8S";
  if (m.includes("Q16")) return "Q16";
  if (m.includes("T4G12")) return "T4G12";
  if (m.includes("F3T1G4")) return "F3T1G4";
  // after G8S, or a G8S matches here and is drawn with four jacks too few
  if (m.includes("G8")) return "G8";
  /* The IM8724 builds. F2T12 before T12 for the same reason; T12S is already
     matched above, so a T12S never reaches here. */
  if (m.includes("T20")) return "T20";
  if (m.includes("F2T12")) return "F2T12";
  if (m.includes("F4T4")) return "F4T4";
  if (m.includes("T12")) return "T12";
  return null;
}

/* The G8S: eight copper jacks in four stacked pairs, odd above even, with the
   management port on the RIGHT after the console block -- the mirror of the
   T12S -- and the two bypass lamps on the left. */
export function g8sPanelLayout() {
  const JACK_W = 40, JACK_H = 17, PAIR_GAP = 18, GAP_Y = 7, TOP_Y = 15, X0 = 120;
  const cages = [];
  [["P1", "P0"], ["P3", "P2"], ["P5", "P4"], ["P7", "P6"]].forEach(([top, bottom], i) => {
    const x = X0 + i * (JACK_W + PAIR_GAP);
    cages.push({ name: top, x, y: TOP_Y, w: JACK_W, h: JACK_H, kind: "rj45" });
    cages.push({ name: bottom, x, y: TOP_Y + JACK_H + GAP_Y, w: JACK_W, h: JACK_H, kind: "rj45" });
  });
  return {
    model: "G8S", kind: "rj45",
    width: 408, height: TOP_Y * 2 + JACK_H * 2 + GAP_Y + 2,
    mgmt: { x: 352, y: TOP_Y + JACK_H + GAP_Y, w: 28, h: 17 },
    // the bypass pairs the device actually has, as the front panel labels them
    lamps: [
      { id: "BYP-1", x: 76, y: TOP_Y + 9, pair: 1 },
      { id: "BYP-2", x: 76, y: TOP_Y + JACK_H + GAP_Y + 9, pair: 2 },
    ],
    cages,
  };
}

/* The G8 (SCB3240): eight copper jacks in one row, in two blocks of four, with
   the management jack on the right -- drawn from the product photo, where the
   numbers run left to right rather than stacking in pairs as they do on a G8S.
   The bypass relay covers the two right-hand ports, so the lamp sits beside
   them rather than in the LED column, where nothing would say which pair it
   belongs to. */
export function g8PanelLayout() {
  const JACK_W = 40, JACK_H = 17, GAP_X = 4, BLOCK_GAP = 18, TOP_Y = 17, X0 = 104;
  const cages = [];
  let x = X0;
  ["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7"].forEach((name, i) => {
    if (i === 4) x += BLOCK_GAP;
    cages.push({ name, x, y: TOP_Y, w: JACK_W, h: JACK_H, kind: "rj45" });
    x += JACK_W + GAP_X;
  });
  const mgmtX = x + BLOCK_GAP;
  return {
    model: "G8", kind: "rj45",
    width: mgmtX + 28 + 14,
    height: TOP_Y * 2 + JACK_H + 2,
    mgmt: { x: mgmtX, y: TOP_Y, w: 28, h: JACK_H },
    /* one relay pair, P6 and P7; the lamp is placed under them */
    lamps: [{ id: "BYPASS", x: X0 + BLOCK_GAP + 6 * (JACK_W + GAP_X) + 8, y: TOP_Y + JACK_H + 5, pair: 1 }],
    cages,
  };
}

/* The IM8724 chassis, in its four builds. One box: two PIM slots side by side,
   then the SD/USB/reset strip, then the XOR module's four cages on the right.
   What fills the PIM slots is what the model name says -- a 2x4 block of SFP+
   cages, a pair of 40G cages, or nothing at all.

   Numbering runs left to right and top to bottom, as printed: the top row of a
   block is even, the bottom row odd. The management jack is drawn on the strip
   in the middle, where the USB socket is on the box.

   Each 2x4 block is also two speed groups -- its left half and its right half,
   four ports each -- which is what SPEED_SWITCHES splits. */
const IM_BUILDS = {
  T20:   { pim0: { kind: "sfp8", from: 0 },  pim1: { kind: "sfp8", from: 8 },  xor: 16 },
  F2T12: { pim0: { kind: "qsfp2", from: 0 }, pim1: { kind: "sfp8", from: 2 },  xor: 10 },
  T12:   { pim0: { kind: "empty" },          pim1: { kind: "sfp8", from: 0 },  xor: 8 },
  F4T4:  { pim0: { kind: "qsfp2", from: 0 }, pim1: { kind: "qsfp2", from: 2 }, xor: 4 },
};

export function imPanelLayout(model) {
  const build = IM_BUILDS[model] ?? IM_BUILDS.T20;
  const W = 34, H = 17, GAP_X = 3, GAP_Y = 7, TOP_Y = 15, SLOT_W = 4 * (W + GAP_X);
  const MID_Y = TOP_Y + (H + GAP_Y) / 2;          // a single row sits between the two
  const X0 = 30, SLOT_GAP = 22;
  const cages = [];
  const block = (x0, spec) => {
    if (spec.kind === "sfp8") {
      for (let i = 0; i < 4; i++) {
        const x = x0 + i * (W + GAP_X);
        cages.push({ name: "P" + (spec.from + i * 2), x, y: TOP_Y, w: W, h: H, kind: "sfp" });
        cages.push({ name: "P" + (spec.from + i * 2 + 1), x, y: TOP_Y + H + GAP_Y, w: W, h: H, kind: "sfp" });
      }
    } else if (spec.kind === "qsfp2") {
      /* 40G cages: one row, and wider -- they take four lanes and look it */
      const QW = 52;
      for (let i = 0; i < 2; i++) {
        cages.push({ name: "P" + (spec.from + i), x: x0 + 6 + i * (QW + 8), y: MID_Y, w: QW, h: H, kind: "sfp" });
      }
    }
  };
  block(X0, build.pim0);
  block(X0 + SLOT_W + SLOT_GAP, build.pim1);
  /* the strip with the SD slot, the USB socket and reset; the management jack
     is drawn here, standing in for the USB */
  const stripX = X0 + 2 * (SLOT_W + SLOT_GAP);
  const mgmt = { x: stripX + 16, y: MID_Y, w: 28, h: H };
  // the XOR module: two columns of two, numbered down each column as printed
  const xorX = stripX + 78;
  for (let i = 0; i < 2; i++) {
    const x = xorX + i * (W + GAP_X);
    cages.push({ name: "P" + (build.xor + i * 2), x, y: TOP_Y, w: W, h: H, kind: "sfp" });
    cages.push({ name: "P" + (build.xor + i * 2 + 1), x, y: TOP_Y + H + GAP_Y, w: W, h: H, kind: "sfp" });
  }
  return {
    model, kind: "sfp", lamps: [],
    width: xorX + 2 * (W + GAP_X) + 16,
    height: TOP_Y * 2 + H * 2 + GAP_Y + 2,
    mgmt, cages,
  };
}

/* The Q16: sixteen SFP cages in two blocks of eight, odd above even, with the
   management jack to their right. The numbers printed on the box are 0-15 and
   the device reports those cages as V0-V15 -- the physical front ports are
   aggregated, so P0-P7 are the groups behind them, not the slots. Drawing the
   cage by the name the statistics use is what lets a lit cage mean anything. */
export function q16PanelLayout() {
  const CAGE_W = 40, CAGE_H = 17, GAP_X = 2, GAP_Y = 7, TOP_Y = 15;
  const X0 = 96, BLOCK_GAP = 16;
  const cages = [];
  [0, 1].forEach((b) => {
    const x0 = X0 + b * (4 * (CAGE_W + GAP_X) + BLOCK_GAP);
    for (let i = 0; i < 4; i++) {
      const n = b * 8 + i * 2;                       // 0,2,4,6 then 8,10,12,14
      const x = x0 + i * (CAGE_W + GAP_X);
      cages.push({ name: "V" + (n + 1), x, y: TOP_Y, w: CAGE_W, h: CAGE_H, kind: "sfp" });
      cages.push({ name: "V" + n, x, y: TOP_Y + CAGE_H + GAP_Y, w: CAGE_W, h: CAGE_H, kind: "sfp" });
    }
  });
  const afterCages = X0 + 2 * (4 * (CAGE_W + GAP_X)) + BLOCK_GAP;
  return {
    model: "Q16", kind: "sfp",
    // no bypass pairs on this chassis
    lamps: [],
    /* the four that can bond four lanes into one port, and what each takes
       with it -- the switch's own grouping, in the names on the box */
    bondGroups: Object.fromEntries(Object.entries(LANE_GROUPS)
      .map(([m, g]) => [switchPanelName(m), g.map(switchPanelName)])),
    width: afterCages + 60,
    height: TOP_Y * 2 + CAGE_H * 2 + GAP_Y + 2,
    // MGMT sits to the right of the cages, level between the two rows
    mgmt: { x: afterCages + 14, y: TOP_Y + (CAGE_H + GAP_Y) / 2, w: 28, h: 17 },
    cages,
  };
}

/* The T4G12 (ET2500): eight copper jacks in a block of four columns, four more
   in a block of two, then two SFP cages each holding an upper and a lower port.
   Numbering runs down each column -- P0 above P1 -- which is the opposite of
   every other chassis here, where the odd number sits on top. It is printed
   that way on the box, so it is drawn that way.

   The management interface is not on the chassis at all: it is a USB network
   adapter in the front USB socket, so it is drawn outside the case, plugged in
   rather than built in. */
export function t4g12PanelLayout() {
  const W = 34, H = 17, GAP_X = 3, GAP_Y = 7, TOP_Y = 15;
  const X0 = 60, BLOCK_GAP = 14;
  const cages = [];
  const column = (x, top, bottom, kind) => {
    cages.push({ name: top, x, y: TOP_Y, w: W, h: H, kind });
    cages.push({ name: bottom, x, y: TOP_Y + H + GAP_Y, w: W, h: H, kind });
  };
  let x = X0;
  for (let i = 0; i < 4; i++) { column(x, "P" + (i * 2), "P" + (i * 2 + 1), "rj45"); x += W + GAP_X; }
  x += BLOCK_GAP;
  for (let i = 0; i < 2; i++) { column(x, "P" + (8 + i * 2), "P" + (9 + i * 2), "rj45"); x += W + GAP_X; }
  x += BLOCK_GAP;
  // the two SFP cages: each is one column carrying an upper and a lower port
  for (let i = 0; i < 2; i++) { column(x, "P" + (12 + i * 2), "P" + (13 + i * 2), "sfp"); x += W + GAP_X; }
  const usbX = x + BLOCK_GAP + 10;
  return {
    model: "T4G12", kind: "rj45",
    lamps: [],
    width: usbX + 54,
    height: TOP_Y * 2 + H * 2 + GAP_Y + 2,
    // an adapter in the USB socket, drawn clear of the chassis
    mgmt: { x: usbX, y: TOP_Y + (H + GAP_Y) / 2, w: 30, h: 17, kind: "usb" },
    cages,
  };
}

/* The F3T1G4 (ERS5511): four cages in a row -- three SFP28 at 25G and one
   SFP+ at 10G -- then four copper jacks in two stacked columns, odd above
   even. P8-P11 are LOOP ports inside the box with no cage on the front, so
   they are not drawn.

   The management block is eight RJ45 in two rows of four, and they are a
   switch hub whose uplink is M0 -- one interface behind eight sockets. So the
   block is drawn as eight jacks but carries a single link state, which is the
   only state anything here can report. */
export function f3t1g4PanelLayout() {
  const W = 34, H = 17, GAP_X = 3, GAP_Y = 7, TOP_Y = 15;
  const X0 = 52, BLOCK_GAP = 16;
  const MID_Y = TOP_Y + (H + GAP_Y) / 2;          // a single row sits between the two
  const cages = [];
  let x = X0;
  // the fibre row: P0-P2 are SFP28, P3 is the SFP+ beside them
  ["P0", "P1", "P2"].forEach((n) => { cages.push({ name: n, x, y: MID_Y, w: W, h: H, kind: "sfp" }); x += W + GAP_X; });
  cages.push({ name: "P3", x, y: MID_Y, w: W, h: H, kind: "sfp" });
  x += W + BLOCK_GAP;
  // the copper columns, odd on top as on the box
  for (let i = 0; i < 2; i++) {
    cages.push({ name: "P" + (5 + i * 2), x, y: TOP_Y, w: W, h: H, kind: "rj45" });
    cages.push({ name: "P" + (4 + i * 2), x, y: TOP_Y + H + GAP_Y, w: W, h: H, kind: "rj45" });
    x += W + GAP_X;
  }
  /* The hub is one physical block on the box -- a frame with eight sockets in
     it -- so it is drawn as a frame with eight sockets in it, and the link
     light goes in the frame where the light is. */
  const mgmtX = x + BLOCK_GAP;
  const MW = 22, MH = 14, MGAP = 2, PAD = 5, ROW_GAP = 3;
  const jacks = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      jacks.push({ x: mgmtX + PAD + col * (MW + MGAP), y: TOP_Y + PAD + row * (MH + ROW_GAP), w: MW, h: MH });
    }
  }
  const mgmtW = 4 * MW + 3 * MGAP + PAD * 2;
  const mgmtH = 2 * MH + ROW_GAP + PAD * 2;
  return {
    model: "F3T1G4", kind: "sfp",
    lamps: [],
    width: mgmtX + mgmtW + 14,
    height: TOP_Y * 2 + H * 2 + GAP_Y + 2,
    mgmt: { x: mgmtX, y: TOP_Y, w: mgmtW, h: mgmtH, jacks },
    cages,
  };
}

export function t12sPanelLayout() {
  const CAGE_W = 40, CAGE_H = 17, GAP_X = 2, GAP_Y = 7, TOP_Y = 15;
  const cages = [];
  for (const b of T12S_BLOCKS) {
    b.top.forEach((n, i) => cages.push({ name: n, x: b.x + i * (CAGE_W + GAP_X), y: TOP_Y, w: CAGE_W, h: CAGE_H, kind: "sfp" }));
    b.bottom.forEach((n, i) => cages.push({ name: n, x: b.x + i * (CAGE_W + GAP_X), y: TOP_Y + CAGE_H + GAP_Y, w: CAGE_W, h: CAGE_H, kind: "sfp" }));
  }
  const rightX = 392;
  T12S_RIGHT.forEach((n, i) => cages.push({
    name: n, x: rightX + i * (CAGE_W + 12), y: TOP_Y + (CAGE_H + GAP_Y) / 2, w: CAGE_W, h: CAGE_H, kind: "sfp",
  }));
  return {
    model: "T12S", kind: "sfp",
    lamps: [
      { id: "BYP-1", x: 24, y: TOP_Y + 9, pair: 1 },
      { id: "BYP-2", x: 24, y: TOP_Y + CAGE_H + GAP_Y + 9, pair: 2 },
    ],
    width: rightX + T12S_RIGHT.length * (CAGE_W + 12) + 12,
    height: TOP_Y * 2 + CAGE_H * 2 + GAP_Y + 2,
    // the management port sits immediately left of P0
    // level with the lower row, where it sits on the box: beside P0, not P1
    mgmt: { x: 76, y: TOP_Y + CAGE_H + GAP_Y, w: 28, h: 17 },
    cages,
  };
}

/* What a cage should show: whether the link is up, and whether anything is
   moving in either direction. */
export function panelPortState(stat) {
  if (!stat) return { present: false, link: false, rx: 0, tx: 0, speed: null };
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const link = Number(stat.linkStatus) === 1;
  /* The device formats Mbps to two decimals, so a link carrying a couple of
     packets a second reports 0.00 and would read as idle. The packet counters
     in the same row are exact, so take activity from whichever says yes.
     Nothing moves on a link that is down, whatever the counters say. */
  const rx = link ? num(stat.inMbps) || num(stat.inPps) : 0;
  const tx = link ? num(stat.outMbps) || num(stat.outPps) : 0;
  return { present: true, link, rx, tx, speed: stat.speed == null ? null : Number(stat.speed) };
}

/* V ports the packet engine is sending to while the switch's own port has no link.

   On a box with a switch in front of the engine (<args><cpss>) a V port's output is what the
   engine handed to the switch, so the table goes on counting whether or not the cage sends
   anything. A frame for a port with no link is thrown away by the switch, and nothing on the
   page said so. `prev` is the last answer: a port stays in it while its link is down, because
   light traffic is nothing in one poll and a few packets in the next. */
export function unsentVports(prev, rows, hasSwitch) {
  if (!hasSwitch) return [];
  const was = new Map((prev ?? []).map((p) => [p.name, p.pps]));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  return (rows ?? []).filter((r) => /^V\d/i.test(r?.name ?? "") && r.linkStatus != null && Number(r.linkStatus) !== 1)
    .map((r) => ({ name: r.name, pps: num(r.outPps) || was.get(r.name) || 0 }))
    .filter((p) => p.pps > 0)
    .sort((x, y) => comparePortNames(x.name, y.name));
}

export const panelLayout = (model) => {
  const m = panelModel(model);
  if (m === "G8S") return g8sPanelLayout();
  if (m === "Q16") return q16PanelLayout();
  if (m === "T4G12") return t4g12PanelLayout();
  if (m === "F3T1G4") return f3t1g4PanelLayout();
  if (m === "G8") return g8PanelLayout();
  if (["T20", "F2T12", "T12", "F4T4"].includes(m)) return imPanelLayout(m);
  return t12sPanelLayout();
};

/* What moved since the last poll, per port and per direction.

   The rates alone cannot answer this: they are rounded to two decimals, so a
   port carrying a few packets a second reads 0.00 Mbps and looks idle, and a
   steady stream reads the same number twice in a row and looks frozen. The
   packet counters only ever go up, so a counter that grew is traffic that
   arrived -- which is the thing the page is being asked to show.

   Returns the next sample map alongside the verdict so the caller keeps one
   ref and no state that can disagree with it. */
export function portMovement(prev, rows) {
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const next = new Map();
  const moved = {};
  (rows ?? []).forEach((r) => {
    const name = String(r?.name ?? "");
    if (!name) return;
    const sample = { in: num(r.inPackets), out: num(r.outPackets) };
    next.set(name, sample);
    const was = prev?.get(name);
    if (!was) return;                    // first sighting: nothing to compare
    /* A counter that went down is the device's counters having been cleared,
       not traffic. Say nothing rather than flashing the whole table. */
    const din = sample.in - was.in, dout = sample.out - was.out;
    if (din > 0 || dout > 0) moved[name] = { in: din > 0, out: dout > 0 };
  });
  return { moved, next };
}

export const panelStates = (stats, model) => {
  const by = new Map((stats ?? []).filter((s) => s && s.name).map((s) => [String(s.name), s]));
  return Object.fromEntries(panelLayout(model).cages.map((c) => [c.name, panelPortState(by.get(c.name))]));
};


/* ===================== alerts ===================== */
/* The device samples itself (pywww alerts.py) and holds the alerts that are
   up; these describe its rules for the page. Every rule has enable and
   sustain (seconds the condition must hold); the measured ones also have a
   threshold and a clear margin -- how far below the threshold the value has
   to fall before the alert clears -- and in drops a floor in drops/s. */
export const ALERT_RULE_META = {
  cpu: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  memory: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  disk: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  temperature: { unit: "°C", fields: ["threshold", "clear", "sustain"] },
  fan: { fields: ["sustain"] },
  grism_zombie: { fields: ["sustain"] },
  service_down: { fields: ["sustain"] },
  in_drops: { unit: "%", fields: ["threshold", "clear", "min_pps", "sustain"] },
  /* how full the MEC mapping table and its TEID and UE-address indexes are;
     one alert each, named by its subject */
  mec_table: { unit: "%", fields: ["threshold", "clear", "sustain"] },
  /* a filter list file (run<N>.xml) the engine could not load or apply live:
     one alert per file, cleared when the next load of that file succeeds */
  list_load: { fields: ["sustain"] },
  /* a packet core found a port's receive queue over three quarters full
     (inQueueFull): it is behind, and the NIC drops frames it does not count;
     one alert per port, kept `clear` seconds after the last time */
  rx_queue: { fields: ["threshold", "clear", "sustain"] },
};
export const ALERT_RULE_ORDER = Object.keys(ALERT_RULE_META);
const ALERT_LIMITS = { threshold: [0, 1000], clear: [0, 1000], sustain: [0, 86400], min_pps: [0, 100000000] };

export function parseAlertRules(payload) {
  const byId = new Map((payload?.rules ?? []).map((r) => [r.id, r]));
  return ALERT_RULE_ORDER.filter((id) => byId.has(id)).map((id) => {
    const r = byId.get(id), out = { id, enable: r.enable === true };
    for (const f of ALERT_RULE_META[id].fields) out[f] = r[f] ?? "";
    return out;
  });
}

/* What stops a save: the field of the rule that is wrong. */
export function alertRulesProblems(rules) {
  const out = [];
  for (const r of rules ?? []) {
    for (const f of ALERT_RULE_META[r.id]?.fields ?? []) {
      const raw = String(r[f] ?? "").trim(), v = Number(raw), [lo, hi] = ALERT_LIMITS[f];
      const whole = f === "sustain" || f === "min_pps";
      if (raw === "" || !Number.isFinite(v) || v < lo || v > hi || (whole && !Number.isInteger(v)))
        out.push({ id: r.id, field: f });
    }
    if (!out.some((p) => p.id === r.id) && ALERT_RULE_META[r.id]?.fields.includes("clear")
        && Number(r.clear) >= Number(r.threshold))
      out.push({ id: r.id, field: "clear" });
  }
  return out;
}

/* SNMP trap targets (SNMPv2c): where the alerts, and the system traps of
   packetx_trap_dispatcher, are sent. */
export const MAX_TRAP_TARGETS = 8;
/* Whether packetx_trap_dispatcher -- the boot / shutdown / power traps -- is
   switched on; null when the configuration does not list it at all. */
export function trapDispatcherEnabled(cfg) {
  const s = (cfg?.services ?? []).find((x) => x?.name === "packetx_trap_dispatcher");
  return s ? s.enable === true : null;
}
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

/* E-mail for the alerts (pywww alertmail.py): one SMTP server and up to eight
   recipients. The password is never read back: a kept one shows as ********,
   which the device takes as "keep it"; an emptied field clears it. */
export const MAX_MAIL_RECIPIENTS = 8;
export const MAIL_KEEP = "********";
export const MAIL_SECURITY = ["starttls", "ssl", "none"];
export const MAIL_PORTS = { starttls: 587, ssl: 465, none: 25 };
const MAIL_ADDR = /^[^\s@<>,;:"()[\]\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
/* uiLang: what a device that has never saved its mail settings writes in */
export function parseAlertEmail(p, uiLang = "en") {
  const fresh = !p?.enable && !s_(p?.server);
  const ui = String(uiLang ?? "").startsWith("zh") ? "zh" : "en";
  return {
    enable: p?.enable === true, server: s_(p?.server), port: n_(p?.port, 587),
    security: MAIL_SECURITY.includes(p?.security) ? p.security : "starttls", verify: p?.verify !== false,
    username: s_(p?.username), password: p?.password_set ? MAIL_KEEP : "",
    from: s_(p?.from), to: Array.isArray(p?.to) ? p.to.map(String) : [],
    cleared: p?.cleared !== false, lang: fresh ? ui : (p?.lang === "zh" ? "zh" : "en"),
  };
}
/* The fields that would be refused: only an enabled set must be complete, a
   test needs the same (test = true) */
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
  const to = m.to ?? [];
  if ((need && to.length === 0) || to.length > MAX_MAIL_RECIPIENTS || to.some((a) => !MAIL_ADDR.test(a))) out.push("to");
  for (const k of ["username", "password"]) if (String(m[k] ?? "").length > 128 || /[\r\n]/.test(String(m[k] ?? ""))) out.push(k);
  return out;
}
export const alertEmailPayload = (m) => ({
  enable: !!m.enable, server: String(m.server ?? "").trim(), port: Number(m.port), security: m.security,
  verify: !!m.verify, username: String(m.username ?? "").trim(), password: String(m.password ?? ""),
  from: String(m.from ?? "").trim(), to: (m.to ?? []).map((a) => String(a).trim()).filter(Boolean),
  cleared: !!m.cleared, lang: m.lang === "zh" ? "zh" : "en",
});
/* A new encryption choice takes its usual port along -- unless the port was
   set to something of its own. */
export function alertEmailSecurity(m, security) {
  const usual = Object.values(MAIL_PORTS).includes(Number(m.port));
  return { ...m, security, port: usual ? MAIL_PORTS[security] : m.port };
}

export const alertRulesPayload = (rules) => ({
  rules: (rules ?? []).map((r) => {
    const out = { id: r.id, enable: !!r.enable };
    for (const f of ALERT_RULE_META[r.id]?.fields ?? []) out[f] = Number(r[f]);
    return out;
  }),
});

export function parseAlerts(payload) {
  const one = (a) => ({
    key: s_(a?.key), rule: s_(a?.rule), subject: s_(a?.subject), value: a?.value ?? null,
    detail: a?.detail ?? null, threshold: a?.threshold ?? null,
    since: Number(a?.since) || 0, fired: Number(a?.fired) || 0, ts: Number(a?.ts) || 0,
    kind: s_(a?.kind), acked: a?.acked === true,
  });
  return {
    active: (payload?.active ?? []).map(one),
    events: (payload?.events ?? []).map(one),
    updated: Number(payload?.updated) || 0,
    running: payload?.running !== false,
  };
}

/* The figure an alert is about, as it reads beside its title. */
export function alertValueText(a) {
  if (a == null || a.value == null) return "";
  switch (a.rule) {
    case "cpu": case "memory": case "disk": return `${a.value}%`;
    case "temperature": return `${a.value} °C`;
    case "in_drops": return `${a.value}%` + (a.detail != null && a.detail !== "" ? ` · ${a.detail}/s` : "");
    // detail is "used/size": 1080000/1200000
    case "mec_table": return `${a.value}%` + (a.detail ? ` · ${String(a.detail).replace("/", " / ")}` : "");
    case "list_load": case "rx_queue": return a.detail ? String(a.detail) : "";
    case "grism_zombie": return a.detail ? `Z: ${a.detail}` : "";
    default: return "";
  }
}

export const alertUnacked = (alerts) => (alerts?.active ?? []).filter((a) => !a.acked).length;

/* ---------------------------------------------------------------- system log
   log.txt read as rows for the log page's 事件 view: `YYYY-MM-DD HH:MM:SS
   [LEVEL] text`, and a line that is not one carried on the line before it.
   Every program of the box writes the one file and none names itself, so the
   source is worked out from the text -- pywww prefixes its own lines, the
   watcher and the boot scripts have a handful of shapes, everything else is
   the packet engine -- and the page says it is a guess. */
export const LOG_SOURCES = ["engine", "system", "web", "alert"];
const LOG_LINE_RE = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) \[(\w+)\] ?(.*)$/;
const LOG_LEVEL = { INFO: "info", WARN: "warn", WARNING: "warn", ERROR: "error", CRITICAL: "error", DEBUG: "info" };
const LOG_SYSTEM_RE = new RegExp("^(" + [
  "(grism|sshd|pywww|nginx|snmpd|sub-snmpd|lldpd|cpss|grism_syslogd)( start| stop|:)", "grism_watcher",
  "create hugepage", "wait \\d+ seconds", "ipopt_drop", "linux_on_cpu0", "ssh:", "nginx:", "ntpd ", "/usr/", "/bin/",
  "update ", "update firmware", "reboot", "halt", "storage ", "grism_mount", "mount ", "time zone", "set time", "watcher",
  "grism reload$", "reload grism", "killall", "tar ", "sync", "debug core", "core dump", "portmode", "port mode",
  "logkeep:",
].join("|") + ")", "i");
const IP_RE = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7})$/i;

export function logSource(text) {
  if (text.startsWith("pywww ")) return /^pywww alert /.test(text) ? "alert" : "web";
  return LOG_SYSTEM_RE.test(text) ? "system" : "engine";
}

/* A piece of the log: its rows, and `lead` -- the lines before its first dated
   one, which carry on a row of the piece before it (a window read from the
   middle of the file starts with them). */
export function parseLogChunk(text) {
  const rows = [], lead = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = LOG_LINE_RE.exec(line);
    if (!m) {
      if (!line.trim()) continue;
      if (rows.length) rows[rows.length - 1].text += "\n" + line;
      else lead.push(line);
      continue;
    }
    const ts = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    rows.push({ ts, level: LOG_LEVEL[m[7].toUpperCase()] ?? "info", src: logSource(m[8]), text: m[8] });
  }
  return { rows, lead: lead.join("\n") };
}

export function parseLogText(text) { return parseLogChunk(text).rows; }

/* Lines in a row that say the same thing -- the same level, source and words,
   the numbers aside -- are one event with a count: twenty-three "packet work
   service (core N)" at an engine start, a warning repeated every minute while
   a condition lasts. Oldest first in, newest first out. */
const LOG_NUMS_RE = /\d+/g, LOG_HEXPAIRS_RE = /[0-9a-f]{2,}(?::[0-9a-f]{2,})+/gi;
const logGroupKey = (r) => r.level + "|" + r.src + "|"
  + (r.text.includes(":") ? r.text.replace(LOG_HEXPAIRS_RE, "#") : r.text).replace(LOG_NUMS_RE, "#");

/* `asc` (oldest first) with `rows` added after it; `lead`, the lines before
   the first of them, carries on the last row already there. The groups are
   copied before they change: the old array stays as it was. */
export function appendLogGroups(asc, rows, lead = "") {
  const out = asc.slice();
  let prev = out.length ? out[out.length - 1] : null, own = false;
  if (lead && prev) {
    prev = { ...prev, lastText: prev.lastText + "\n" + lead, ...(prev.count === 1 ? { text: prev.text + "\n" + lead } : {}) };
    out[out.length - 1] = prev; own = true;
  }
  rows.forEach((r, i) => {
    const key = logGroupKey(r);
    if (prev && prev.key === key) {
      if (!own) { prev = { ...prev }; out[out.length - 1] = prev; own = true; }
      prev.count++; prev.lastTs = r.ts; prev.lastText = r.text;
      return;
    }
    // id: the place of its first line, which stays put as the file grows -- the
    // same words at the same second can come back later, so the text is no key
    prev = { ...r, id: r.seq ?? i, key, count: 1, lastTs: r.ts, lastText: r.text };
    out.push(prev); own = true;
  });
  return out;
}

export function groupLogRows(rows) { return appendLogGroups([], rows).reverse(); }

/* The log is read by byte ranges. nginx serves log.txt as a file and answers
   Range, so the page reads the last part of it first and then only what was
   added: a 10 MB log.txt fetched and parsed whole every 10 s cost a second
   of the browser's time each time, half a GB of its memory and 8 Mbit/s of
   the link (2026-12-10). A window is a stretch of whole lines [start, end) of
   the file; `aligned` says `end` is a line's start (it always is, unless a
   read from the middle of a line found no line break at all). Rows carry a
   `seq` that stays put as the window grows either way, the groups' ids. */
export function emptyLogWindow(mode = "rows") {
  return { mode, start: 0, end: 0, total: 0, aligned: true, lead: "", asc: [], nRows: 0, seqLo: 0, seqHi: 0, text: "" };
}

/* The whole lines of `bytes`, read from `start` of the file: the partial first
   line left out when `dropFirst` (a read from the middle), the partial last
   one left for the next read. */
const LOG_DECODER = typeof TextDecoder === "function" ? new TextDecoder("utf-8") : null;
export function cutLogBytes(bytes, start, dropFirst) {
  let i = 0;
  if (dropFirst) {
    const nl = bytes.indexOf(10);
    if (nl < 0) return { from: start + bytes.length, to: start + bytes.length, text: "", aligned: false };
    i = nl + 1;
  }
  const last = bytes.lastIndexOf(10);
  if (last < i) return { from: start + i, to: start + i, text: "", aligned: true };
  return { from: start + i, to: start + last + 1, text: LOG_DECODER.decode(bytes.subarray(i, last + 1)), aligned: true };
}

const lineCount = (t) => { let n = 0; for (let i = t.indexOf("\n"); i >= 0; i = t.indexOf("\n", i + 1)) n++; return n; };

/* `text`, whole lines, added after the window's end (`end`, `total` and
   `aligned` set by the caller). */
export function logWindowAppend(win, text) {
  if (!text) return win;
  if (win.mode === "text") return { ...win, text: win.text + text, nRows: win.nRows + lineCount(text) };
  const { rows, lead } = parseLogChunk(text);
  let seq = win.seqHi;
  rows.forEach((r) => { r.seq = seq++; });
  const out = { ...win, nRows: win.nRows + rows.length, seqHi: seq };
  if (lead && !win.asc.length) out.lead = win.lead ? win.lead + "\n" + lead : lead;
  out.asc = appendLogGroups(win.asc, rows, win.asc.length ? lead : "");
  return out;
}

/* What the page does with a read; the fetching is SystemLog.jsx's. Each takes
   `bytes` read from `start` of the file and the file's `total` size. */
export function logWindowFromTail(mode, bytes, start, total) {
  const c = cutLogBytes(bytes, start, start > 0);
  return logWindowAppend({ ...emptyLogWindow(mode), start: c.from, end: c.to, total, aligned: c.aligned }, c.text);
}

/* Where the next read for what was added starts: the line break before `end`
   comes along, so a file emptied and grown again past `end` is not taken for
   the same file (the byte there would not be a line break). */
export const logAppendFrom = (win) => (win.aligned && win.end > 0 ? win.end - 1 : win.end);

/* The window with what was added; null when the file is not the one the
   window was read from -- shorter than the window, rotated, emptied -- and
   has to be read afresh. */
export function logWindowGrow(win, bytes, start, total) {
  if (total < win.end || start !== logAppendFrom(win)) return null;
  let b = bytes, pos = start;
  if (win.aligned && win.end > 0) {
    if (b[0] !== 10) return null;
    b = b.subarray(1); pos++;
  }
  const c = cutLogBytes(b, pos, !win.aligned);
  if (!c.text && c.to === win.end && c.aligned === win.aligned) return total === win.total ? win : { ...win, total };
  return logWindowAppend({ ...win, end: c.to, total, aligned: c.aligned }, c.text);
}

/* The window with `bytes`, read from `start` up to the window's start, put
   before it; null when they do not end in the line break before it. */
export function logWindowEarlier(win, bytes, start) {
  if (start + bytes.length !== win.start || start >= win.start) return null;
  if (bytes[bytes.length - 1] !== 10) return null;
  const c = cutLogBytes(bytes, start, start > 0);
  return logWindowPrepend({ ...win, start: c.from }, c.text);
}

/* `text`, whole lines, read before the window's start (`start` set by the
   caller). The window's own lead lines belong to the last row of it. */
export function logWindowPrepend(win, text) {
  if (!text) return win;
  if (win.mode === "text") return { ...win, text: text + win.text, nRows: win.nRows + lineCount(text) };
  const { rows, lead } = parseLogChunk(text);
  let newLead = lead;
  if (win.lead) {
    if (rows.length) rows[rows.length - 1].text += "\n" + win.lead;
    else newLead = lead ? lead + "\n" + win.lead : win.lead;
  }
  let seq = win.seqLo - rows.length;
  const seqLo = seq;
  rows.forEach((r) => { r.seq = seq++; });
  const early = appendLogGroups([], rows);
  let asc;
  const a = early[early.length - 1], b = win.asc[0];
  if (a && b && a.key === b.key) {
    asc = early.slice(0, -1);
    asc.push({ ...a, count: a.count + b.count, lastTs: b.lastTs, lastText: b.lastText });
    for (let i = 1; i < win.asc.length; i++) asc.push(win.asc[i]);
  } else asc = early.concat(win.asc);
  return { ...win, asc, nRows: win.nRows + rows.length, seqLo, lead: newLead };
}

export function filterLogGroups(groups, { sev = "", src = "", q = "", since = 0 } = {}) {
  const needle = q.trim().toLowerCase();
  return groups.filter((g) =>
    (!sev || (sev === "error" ? g.level === "error" : g.level !== "info"))
    && (!src || g.src === src)
    && (!since || g.lastTs >= since)
    && (!needle || g.text.toLowerCase().includes(needle) || g.lastText.toLowerCase().includes(needle)));
}

/* The audit trail's kinds, first match wins -- the same table as ACTIONS in
   pywww's audit.py, which a box with that module answers get_audit from; this
   copy reads log.txt for a box without it. */
export const AUDIT_ACTIONS = [
  ["signin", /^(login\b|logout\b|sign-in )|invalid( \(local login host\))?$|^tacacs |^radius /i],
  ["account", /^(create user|delete user|set user|change password|api token|set local login hosts|restore: (accounts|the backup's accounts|www\.json))/i],
  ["alert", /^(ack alert|test alert)/i],
  ["packet", /^(submit|save save-config|delete save-config|describe save-config|module |reload config \(module|rollback|confirm)/i],
  ["firmware", /^(update\b|download failed|download: no such release|upload component)/i],
  ["system", /^(reboot|halt|restart grism|backup|restore|cleared the system log|delete core|debug core|factory)/i],
  ["file", /^(download |delete |upload )/i],
  ["config", /^(set |reload config|alert e-mail|webhooks|storage|port mode|start |stop |restarted |snmp)/i],
];
export const AUDIT_ACTION_KEYS = [...AUDIT_ACTIONS.map(([k]) => k), "other"];
const AUDIT_FAILED = /\b(refused|failed|fail|invalid|could not|not allowed|denied)\b/i;
export function auditAction(detail) {
  return (AUDIT_ACTIONS.find(([, re]) => re.test(detail)) ?? ["other"])[0];
}

/* The request lines of parsed log rows as audit entries, newest first: what
   the page shows for a box whose pywww keeps no trail of its own. */
export function auditFromLog(rows) {
  const out = [];
  rows.forEach((r, i) => {
    const m = /^pywww (\S+) (\S*) ([\s\S]+)$/.exec(r.text);
    if (!m || !IP_RE.test(m[1])) return;
    const detail = m[3].trim();
    out.push({ id: i + 1, ts: r.ts / 1000, who: m[2], ip: m[1], action: auditAction(detail), detail, level: r.level,
      ok: r.level === "info" && !AUDIT_FAILED.test(detail) });
  });
  return out.reverse();
}

export function filterAudit(entries, { action = "", q = "", since = 0, failed = false } = {}) {
  const needle = q.trim().toLowerCase();
  return entries.filter((e) => (!action || e.action === action) && (!failed || !e.ok)
    && (!since || e.ts * 1000 >= since)
    && (!needle || `${e.who} ${e.ip} ${e.detail}`.toLowerCase().includes(needle)));
}

/* The query string of a get_audit request for the page's filters. */
export function auditQuery({ action = "", q = "", since = 0, failed = false } = {}, extra = {}) {
  const p = new URLSearchParams();
  if (action) p.set("action", action);
  if (q.trim()) p.set("q", q.trim());
  if (since) p.set("from", String(Math.floor(since / 1000)));
  if (failed) p.set("failed", "1");
  for (const [k, v] of Object.entries(extra)) if (v !== "" && v != null) p.set(k, String(v));
  return p.toString();
}
