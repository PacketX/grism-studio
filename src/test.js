/* ============================================================
   GRISM Studio — regression test suite

   Run:  node test.js

   These import and exercise the REAL implementation from grism-core.js and
   i18n.js, so the suite can never drift out of sync with the shipped code.
   (The previous suite re-implemented the logic, which let a bug slip through
   once the copy and the original diverged.)
   ============================================================ */

import * as C from "./grism-core.js";
import { DOMParser as XmlDomParser } from "linkedom";
C.setDomParser(XmlDomParser);   // browsers have DOMParser; Node needs one injected
import { I18N, makeT } from "./i18n.js";
import { readPurpose } from "./purpose.js";
import * as MG from "./manager/mgr-core.js";
import { MI18N, makeMT } from "./manager/manager-i18n.js";
import * as GA from "./grisma/grisma-core.js";
import { AI18N, makeAT } from "./grisma/grisma-i18n.js";
import { readFileSync, existsSync } from "node:fs";

let _pass = 0, _fail = 0;
const check = (name, cond) => { if (cond) { _pass++; } else { _fail++; console.log("  FAIL:", name); } };
const group = (name) => console.log("\n== " + name + " ==");

/* ---------- field catalogue ---------- */
group("field catalogue");
check("FIELD_INDEX built from FIELDS", Object.keys(C.FIELD_INDEX).length > 20);
check("icmp fields present", !!C.FIELD_INDEX["icmp"] && !!C.FIELD_INDEX["icmp.type"] && !!C.FIELD_INDEX["icmp.code"]);
check("icmp.type is numeric", C.FIELD_INDEX["icmp.type"].kind === "num");
check("S1AP CellIdentity present", !!C.FIELD_INDEX["gtp.data.by.s1ap.CellIdentity"]);
check("S1AP CellIdentity is integer", C.FIELD_INDEX["gtp.data.by.s1ap.CellIdentity"].kind === "num");
check("S1AP SubscriberProfileIDforRFP is integer", C.FIELD_INDEX["gtp.data.by.s1ap.SubscriberProfileIDforRFP"]?.kind === "num");
check("num kind has comparison relations", C.relationsFor("num").includes(">=") && C.relationsFor("num").includes("<="));
// gtp.imsi came from an old field table in the firmware's doc/filter.md and is
// not in g_ftype[]: the device logs "filter find type unsupport" and drops the
// find, so the filter silently matches on fewer conditions than the UI showed.
check("no bogus gtp.imsi field", !C.FIELD_INDEX["gtp.imsi"]);
check("the real IMSI field is still offered", !!C.FIELD_INDEX["ip.addr.related.gtp.imsi"]);
// fields that exist in g_ftype[] and are genuinely authorable from XML
for (const f of ["quic.tag", "tunnel.outerlayer.ip.dsfield", "tunnel.innerlayer1.ip.dsfield",
                 "tunnel.innerlayer2.ip.dsfield", "heartbeat.target.miss.nth",
                 "mec.mapping.ue.ipv4.connected"])
  check(`${f} offered`, !!C.FIELD_INDEX[f]);
check("tunnel dsfields are uint8 like ip.dsfield",
  ["tunnel.outerlayer.ip.dsfield", "tunnel.innerlayer1.ip.dsfield", "tunnel.innerlayer2.ip.dsfield"]
    .every((f) => C.FIELD_INDEX[f].kind === C.FIELD_INDEX["ip.dsfield"].kind));
// these are in g_ftype[] but doing nothing / not authorable - see the note on FIELDS
for (const f of ["service.google.youtube", "ip.addr.hash", "dns.qry.name.hash",
                 "dns.qry.name_public_suffix.hash", "http.request.url.hash", "5-tuple.live"])
  check(`${f} deliberately not offered`, !C.FIELD_INDEX[f]);
check("quic.tag accepts CHLO", C.validate("quictag", "CHLO") === null);
check("quic.tag rejects anything else", C.validate("quictag", "SHLO") !== null);
const JA4_FIELDS = ["tls.handshake.ja4", "tls.handshake.ja4_a", "tls.handshake.ja4_b", "tls.handshake.ja4_c",
                    "tls.handshake.ja4s", "tls.handshake.ja4s_a", "tls.handshake.ja4s_b", "tls.handshake.ja4s_c"];
check("all 8 JA4/JA4S fields present", JA4_FIELDS.every((f) => !!C.FIELD_INDEX[f]));
check("JA4 fields sit in the TLS / SSL group",
  JA4_FIELDS.every((f) => C.FIELDS.find((g) => g.g === "TLS / SSL").items.some((i) => i.v === f)));
// the device only implements R_EQ / R_NOTEQ for these, so no >= / <= must be offered
check("JA4 fields offer only == and !=",
  JA4_FIELDS.every((f) => JSON.stringify(C.relationsFor(C.FIELD_INDEX[f].kind)) === JSON.stringify(["==", "!="])));

/* ---------- validation ---------- */
group("value validation");
check("valid IPv4 accepted", C.validate("ip", "192.168.1.1") === null);
check("bad IPv4 rejected", C.validate("ip", "999.1.1.1") !== null);
check("CIDR accepted", C.validate("ip", "10.0.0.0/8") === null);
check("valid port accepted", C.validate("port", "443") === null);
check("out-of-range port rejected", C.validate("port", "70000") !== null);
check("valid MAC accepted", C.validate("mac", "12:34:56:78:9a:bc") === null);
check("integer accepted", C.validate("num", "12345") === null);
check("non-integer rejected", C.validate("num", "1.5") !== null);
check("VLAN range enforced", C.validate("vlan", "4095") !== null && C.validate("vlan", "100") === null);
check("valid JA4 accepted", C.validate("ja4", "t13d1516h2_8daaf6152771_02713d6af862") === null);
check("JA4 with wrong digest length rejected", C.validate("ja4", "t13d1516h2_8daaf615277_02713d6af862") !== null);
check("JA4S not accepted as JA4", C.validate("ja4", "t130200_1301_234ea6891581") !== null);
check("valid JA4S accepted", C.validate("ja4s", "t130200_1301_234ea6891581") === null);
check("JA4S with 12-hex cipher rejected", C.validate("ja4s", "t130200_8daaf6152771_234ea6891581") !== null);
check("JA4 part accepted", C.validate("ja4part", "8daaf6152771") === null && C.validate("ja4part", "t13d1516h2") === null);
check("JA4 part with _ rejected", C.validate("ja4part", "8daaf6152771_02713d6af862") !== null);
check("empty JA4 part rejected", C.validate("ja4part", "") !== null);

/* ---------- filter serialisation ---------- */
group("filter serialisation");
{
  const f = { id: 1, name: "https", sessionBase: "no",
    root: { id: "n1", t: "or", children: [
      { id: "n2", t: "find", field: "tcp.port", rel: "==", val: "443" },
      { id: "n3", t: "find", field: "udp.port", rel: "==", val: "443" }] } };
  const xml = C.serializeFilter(f);
  check("filter has id attr", xml.includes('id="1"'));
  check("filter has name attr", xml.includes('name="https"'));
  check("find emits name/relation/content", xml.includes('<find name="tcp.port" relation="==" content="443" />'));
  check("or wrapper emitted", xml.includes("<or>") && xml.includes("</or>"));
  const s1ap = C.serializeFilter({ id: 2, sessionBase: "no",
    root: { id: "r", t: "or", children: [{ id: "a", t: "find", field: "gtp.data.by.s1ap.CellIdentity", rel: ">=", val: "7" }] } });
  check("S1AP find serialises with integer content", s1ap.includes('name="gtp.data.by.s1ap.CellIdentity" relation=">=" content="7"'));
}

/* ---------- filter problems ---------- */
group("filter validation");
{
  const bad = { id: "r", t: "or", children: [{ id: "a", t: "find", field: "ip.addr", rel: "==", val: "not-an-ip" }] };
  check("invalid value reported", C.filterProblems(bad, []).length === 1);
  const good = { id: "r", t: "or", children: [{ id: "a", t: "find", field: "ip.addr", rel: "==", val: "8.8.8.8" }] };
  check("valid value clean", C.filterProblems(good, []).length === 0);
  check("empty filter detected", C.isEmptyFilter({ root: { id: "r", t: "or", children: [] } }) === true);
  check("non-empty filter not flagged", C.isEmptyFilter({ root: good }) === false);
}

/* ---------- tree edit helpers ---------- */
group("tree edit helpers");
{
  const tree = { id: "r", t: "or", children: [{ id: "a", t: "find", field: "ip", rel: "==", val: "" }] };
  const updated = C.tUpdate(tree, "a", (n) => ({ ...n, val: "1.1.1.1" }));
  check("tUpdate changes the target node", updated.children[0].val === "1.1.1.1");
  check("tUpdate is immutable", tree.children[0].val === "");
  const removed = C.tRemove(tree, "a");
  check("tRemove drops the node", removed.children.length === 0);
}

/* ---------- chain serialisation ---------- */
group("chain serialisation");
{
  const chain = { cid: "c1", ports: "P0", tree: { id: "b", t: "branch", fids: "F1", fidOp: "or",
    match: { id: "m", t: "out", ports: "P1", mode: "duplicate" },
    notmatch: { id: "n", t: "out", ports: "P2", mode: "duplicate" } } };
  const xml = C.serializeChain(chain);
  check("chain in port", xml.includes("<in>P0</in>"));
  check("default fid type omitted", xml.includes("<fid>F1</fid>"));
  check("match out emitted", xml.includes("<out>P1</out>"));
  check("notmatch wrapped in next", xml.includes('<next type="notmatch">'));
  const andChain = C.serializeChain({ ...chain, tree: { ...chain.tree, fidOp: "and" } });
  check("non-default fid type kept", andChain.includes('<fid type="and">F1</fid>'));
  const lb = C.serializeChain({ ...chain, tree: { ...chain.tree,
    match: { id: "m", t: "out", ports: "P1,P2", mode: "loadBalance", lb: "5thash" } } });
  check("loadBalance attrs emitted", lb.includes('type="loadBalance"') && lb.includes('lbtype="5thash"'));
  // a single destination port has nothing to balance between
  const lb1 = C.serializeChain({ ...chain, tree: { ...chain.tree,
    match: { id: "m", t: "out", ports: "P1", mode: "loadBalance", lb: "5thash" } } });
  check("single-port loadBalance not emitted", !lb1.includes('type="loadBalance"'));
  check("single-port out still serialised", lb1.includes("<out>P1</out>"));
}

/* ---------- chain problems / refs ---------- */
group("chain validation");
{
  const refs = C.collectRefs({ id: "b", t: "branch", fids: "F1,!F3", fidOp: "or",
    match: { id: "m", t: "out", ports: "P1" }, notmatch: C.mkUnset() }, new Set(["F1"]));
  check("refs collected", refs.length === 2);
  check("defined ref marked", refs.find((r) => r.id === "F1").defined === true);
  check("undefined ref marked", refs.find((r) => r.id === "F3").defined === false);
  // filter ids at/above the threshold are created on the device, so an undefined
  // reference to one is expected rather than a mistake
  check("ids below the threshold are local", C.isDeviceFilterId("F1") === false && C.isDeviceFilterId("F999") === false);
  check("ids at/above the threshold are device-side", C.isDeviceFilterId("F1000") && C.isDeviceFilterId("F10001"));
  check("bare numbers accepted", C.isDeviceFilterId(1000) && !C.isDeviceFilterId(999));
  check("negated refs accepted", C.isDeviceFilterId("!F1000") === true);
  const mixed = C.collectRefs({ t: "branch", fids: "F1,F5,F1000",
    match: { t: "out", ports: "P1" }, notmatch: C.mkUnset() }, new Set(["F1"]));
  check("defined ref is not device-side", mixed.find((r) => r.id === "F1").onDevice === false);
  check("low undefined ref is not device-side", mixed.find((r) => r.id === "F5").onDevice === false);
  check("high undefined ref is device-side", mixed.find((r) => r.id === "F1000").onDevice === true);
  // a list loaded live beside run.xml can have any id: the device's own report says it is there
  const live = C.collectRefs({ t: "branch", fids: "F5,F6", match: { t: "out", ports: "P1" }, notmatch: C.mkUnset() },
    new Set(), new Set(["F5"]));
  check("a low id the device reports is device-side", live.find((r) => r.id === "F5").onDevice === true);
  check("a low id it does not report is still missing", live.find((r) => r.id === "F6").onDevice === false);
}

/* ---------- filters the device holds beyond this document ---------- */
group("device-only filters");
{
  const dev = C.deviceFilterList({ filter_counter: [
    { id: 1, count: 0, try_count: 5, matched_count: 2 }, { id: 7211, count: 100001, try_count: 900, matched_count: 300 },
    { id: 3, count: 0 }, { id: 7214, count: 200040 }, { id: 7211, count: 1 }, { id: "x" }] });
  check("the size comes through", dev[1].refs === 100001);
  const extra = C.deviceOnlyFilters(dev, [{ id: 1 }], C.runXmlFilterIds('<run><filter id="3" name="a"></filter><filter name="b" id="9"/></run>'));
  check("only what neither this document nor run.xml defines", extra.map((d) => d.id).join() === "7211,7214");
  check("one row per id, the first report", extra[0].refs === 100001);
  check("run.xml ids read whatever the attribute order", C.runXmlFilterIds('<filter name="b" id="9"/><filter id="3">').join() === "9,3");
  check("nothing without the counters", C.deviceOnlyFilters([], [{ id: 1 }], []).length === 0
    && C.deviceOnlyFilters(undefined, undefined, undefined).length === 0);
  check("a filter added here leaves the list", C.deviceOnlyFilters(dev, [{ id: 1 }, { id: 7214 }], [3]).map((d) => d.id).join() === "7211");
}

/* ---------- the filters of the device's other files (2.373.0) ---------- */
group("filters of other files");
{
  const homes = C.runFileFilterHomes({ files: [
    { name: "run.xml", size: 21839, filters: [3, 104] }, { name: "run1.xml", size: 8040, filters: [1000, 10001, 2001] },
    { name: "run2.xml", size: 180000000, filters: [30001] }, { name: "common.js", size: 9, filters: [5] }, { name: "run1.xml", filters: [77] }] });
  check("the list says which file each id is in", homes.get(10001) === "run1.xml" && homes.get(30001) === "run2.xml" && homes.get(3) === "run.xml");
  check("not a run file, not a second listing", !homes.has(5) && !homes.has(77));
  check("an older pywww says nothing", C.runFileFilterHomes({ files: [{ name: "run1.xml", size: 9 }] }).size === 0 && C.runFileFilterHomes(null).size === 0);
  const run1 = C.normalizeDoc(C.parseRunOrEmpty('<run><filter id="1000" alt="bypass_iplist"><or><find name="ip.addr">10.0.0.1</find></or></filter>'
    + '<filter id="10001" name="block list"><or><find name="ip.addr">10.0.0.2</find></or></filter></run>').doc);
  const runx = C.normalizeDoc(C.parseRunOrEmpty('<run><filter id="3" alt="lacp"><or><find name="eth.type">0x8809</find></or></filter>'
    + '<chain><in>P0</in><fid>F1000</fid><next type="match"><out>P1</out></next><next type="notmatch"><fid>!F3</fid><next type="match"><out>0</out></next></next></chain></run>').doc);
  const side = { "run.xml": { filters: runx.filters, chains: runx.chains }, "run1.xml": { filters: run1.filters, chains: run1.chains } };
  // open on run.xml: run1.xml's filters, the read one with itself, the big list's by file only
  const o = C.otherFileFilters(side, homes, "run.xml", runx.filters);
  check("from run.xml: run1.xml's filters with themselves", o.get(1000)?.file === "run1.xml" && o.get(1000)?.f?.alt === "bypass_iplist");
  check("…a list too big to read by its file alone", o.get(30001)?.file === "run2.xml" && o.get(30001)?.f === null);
  check("…the listed id run1.xml no longer has still named", o.get(2001)?.file === "run1.xml" && o.get(2001)?.f === null);
  check("…never the open file's own", !o.has(3) && !o.has(104));
  // open on run1.xml: run.xml's filters are the others
  const o1 = C.otherFileFilters(side, homes, "run1.xml", run1.filters);
  check("from run1.xml: run.xml's filters", o1.get(3)?.file === "run.xml" && !o1.has(1000));
  check("an id the document defines itself is its own", !C.otherFileFilters(side, homes, "run.xml", [...runx.filters, { id: 1000 }]).has(1000));
  const named = C.withFilterHomes([{ id: 1000, refs: 1 }, { id: 7001, refs: 4 }], o);
  check("the engine's list with the files'", named.find((d) => d.id === 1000).file === "run1.xml" && named.find((d) => d.id === 7001).file === undefined);
  check("…and what the engine does not report", named.some((d) => Number(d.id) === 10001 && d.refs === null && d.f));
  check("…in id order", named.map((d) => Number(d.id)).join() === [...named.map((d) => Number(d.id))].sort((a, b) => a - b).join());
  const bc = C.branchConditions("F1000,!F30001", runx.filters, (k) => k, [], named);
  check("a chain names the other file's filter with its own name and conditions",
    bc[0].name === "bypass_iplist" && bc[0].file === "run1.xml" && bc[0].cond === "ch.tipInFile" && bc[0].device && !bc[0].missing);
  check("…a big list by its file", bc[1].file === "run2.xml" && bc[1].cond === "ch.tipInFileBig");
  const users = C.filterUsersElsewhere(side, "run1.xml", 1000);
  check("who uses run1.xml's filter: run.xml's chain, by its ingress", users.length === 1 && users[0].file === "run.xml" && users[0].cids.length === 1 && users[0].ins.join() === "P0");
  check("…nobody else", C.filterUsersElsewhere(side, "run1.xml", 10001).length === 0);
  check("the open document's own chains naming it", C.docChainsUsing(runx, 1000).length === 1 && C.docChainsUsing(runx, 3).length === 1 && C.docChainsUsing(runx, 9).length === 0);
}

/* ---------- searching the document (2.376.0) ---------- */
group("search");
{
  const ip = (v) => v.split(".").reduce((a, o) => a * 256 + +o, 0);
  check("an address covers itself", C.ipCovers("192.168.1.19", ip("192.168.1.19")) === "exact");
  check("a /24 holds it, a /28 elsewhere does not", C.ipCovers("192.168.1.0/24", ip("192.168.1.19")) === "within" && C.ipCovers("192.168.1.32/28", ip("192.168.1.19")) === null);
  check("a mask, a range, an octet range and a wildcard", C.ipCovers("192.168.0.0/255.255.0.0", ip("192.168.1.19")) === "within"
    && C.ipCovers("192.168.1.10-192.168.1.20", ip("192.168.1.19")) === "within" && C.ipCovers("192.168.1.1-50", ip("192.168.1.19")) === "within"
    && C.ipCovers("192.*.1.19", ip("192.168.1.19")) === "within" && C.ipCovers("192.168.1.190", ip("192.168.1.19")) === null);
  check("several values in one content", C.ipCovers("10.0.0.1, 192.168.1.19", ip("192.168.1.19")) === "exact");
  const doc = C.normalizeDoc(C.parseRunOrEmpty(`<run>
  <filter id="1" name="lan"><or><find name="ip.src" relation="==" content="192.168.1.0/24"/></or></filter>
  <filter id="2" name="host"><or><find name="ip.addr" relation="==" content="192.168.1.19"/><find name="ip.addr" relation="==" content="192.168.1.190"/></or></filter>
  <filter id="3" alt="vlan"><or><find name="vlan.id" relation="==" content="100"/></or></filter>
  <output id="1" name="to P1"><port>P1</port></output>
  <output id="2"><port>P10</port></output>
  <chain><in>P0</in><fid>F1</fid><next type="match"><out>P1</out></next><next type="notmatch"><fid>!F2</fid><next type="match"><out>O1</out></next><next type="notmatch"><out>P10</out></next></next></chain>
  <chain><in>P1</in><fid>F3</fid><next type="match"><out>O2</out></next></chain>
</run>`).doc);
  const tr = (k) => ({ "srch.row": "row {n}", "srch.via": "via {o} to {p}", "srch.uses": "uses {f}", "srch.ingress": "ingress", "acl.and": "and", "acl.actNone": "none", "acl.actDrop": "drop", "acl.noCond": "any", "srch.self": "itself", "srch.port": "port" }[k] ?? k);
  const p1 = C.searchDoc(doc, "P1", tr);
  const ch0 = p1.find((r) => r.kind === "chain" && r.title.includes("P0"));
  check("P1: the rows that send to P1, directly and through an output", ch0 && ch0.hits.length === 2 && ch0.hits.some((h) => /via O1 to P1/.test(h.text)), JSON.stringify(ch0?.hits));
  check("…not the row that sends to P10", !ch0.hits.some((h) => /→ P10/.test(h.text)));
  check("…the chain whose ingress is P1", p1.some((r) => r.kind === "chain" && r.hits.some((h) => h.text === "ingress P1")));
  check("…the output on P1, not the one on P10", p1.some((r) => r.kind === "output" && r.id === 1) && !p1.some((r) => r.kind === "output" && r.id === 2));
  const byIp = C.searchDoc(doc, "192.168.1.19", tr);
  const f1 = byIp.find((r) => r.kind === "filter" && r.id === 1), f2 = byIp.find((r) => r.kind === "filter" && r.id === 2);
  check("an address: the filter holding its network, within", f1 && f1.hits[0].how === "within");
  check("…the filter naming it, exact, and not for 192.168.1.190", f2 && f2.hits.length === 1 && f2.hits[0].how === "exact");
  check("…the chain rows testing such a filter positively", byIp.some((r) => r.kind === "chain" && r.hits.some((h) => /uses F1/.test(h.text))));
  const f3 = C.searchDoc(doc, "F3", tr);
  check("F3: the filter itself and the row naming it", f3.some((r) => r.kind === "filter" && r.id === 3) && f3.some((r) => r.kind === "chain" && r.hits.length === 1));
  check("text: names and fields, case-blind", C.searchDoc(doc, "VLAN", tr).some((r) => r.kind === "filter" && r.id === 3) && C.searchDoc(doc, "", tr).length === 0);
  check("results by kind: chains, filters, outputs", p1.map((r) => r.kind).join() === "chain,chain,output", p1.map((r) => r.kind).join());
  // a filter of another file: found with its file, and the rows of this one that test it
  const side = C.normalizeDoc(C.parseRunOrEmpty(`<run><filter id="9" name="list"><or><find name="ip.dst" relation="==" content="10.9.0.0/16"/></or></filter></run>`).doc).filters[0];
  const d2 = { ...doc, chains: [...doc.chains, C.normalizeDoc({ chains: [{ ports: "P5", tree: { id: C.nid(), t: "branch", fids: "F9", fidOp: "or", match: C.mkOut("P6"), notmatch: C.mkUnset() } }] }).chains[0]] };
  const r9 = C.searchDoc(d2, "10.9.1.1", tr, [{ f: side, file: "run1.xml" }]);
  check("another file's filter: found, named with its file, scope opening that file", r9.some((r) => r.kind === "filter" && r.file === "run1.xml" && r.scope === "file:run1.xml:F9"));
  check("…and this file's row testing it", r9.some((r) => r.kind === "chain" && r.hits.some((h) => /uses F9/.test(h.text))));
  check("…a filter the document defines itself is not searched twice", C.searchDoc(doc, "192.168.1.19", tr, [{ f: doc.filters[1], file: "run1.xml" }]).filter((r) => r.kind === "filter" && r.id === 2).length === 1);
}

/* ---------- order is a change (2.375.3) ---------- */
group("moving items is a change");
{
  const mk = (ports, fid) => ({ cid: C.nid(), ports, tree: { id: C.nid(), t: "branch", fids: fid, fidOp: "or", match: C.mkOut("P1"), notmatch: C.mkUnset() } });
  const base = C.normalizeDoc({ filters: [{ id: 1, name: "a", root: C.mkGroup("or") }, { id: 2, name: "b", root: C.mkGroup("or") }], inputs: [], outputs: [], actions: [],
    chains: [mk("V1", "F1"), mk("V2", "F2"), mk("V3", "F1")] });
  const swapped = { ...base, chains: [base.chains[1], base.chains[0], base.chains[2]] };
  const d = C.diffDoc(base, swapped);
  check("two chains swapped: two moved, counted", d.chains.moved.length === 2 && d.chains.count === 2 && d.total === 2, JSON.stringify(d.chains));
  check("…the third in its place is not", !d.chains.touched.has(base.chains[2].cid));
  check("nothing moved, nothing counted", C.diffDoc(base, base).total === 0);
  const fswap = { ...base, filters: [base.filters[1], base.filters[0]] };
  check("filters swapped: moved too", C.diffDoc(base, fswap).filters.moved.length === 2);
  const added = { ...base, chains: [mk("V9", "F2"), ...base.chains] };
  const da = C.diffDoc(base, added);
  check("a chain added in front moves nothing else", da.chains.added.length === 1 && da.chains.moved.length === 0, JSON.stringify(da.chains));
  const gone = { ...base, chains: [base.chains[0], base.chains[2]] };
  check("a chain removed moves nothing else", C.diffDoc(base, gone).chains.moved.length === 0 && C.diffDoc(base, gone).chains.removed.length === 1);
}

/* ---------- a chain as a rule table (2.375.0) ---------- */
group("chains as rule tables");
{
  const row = (conds, out = "", note = "", attrs = {}) => ({ conds: conds.map((g) => (typeof g === "string" ? { fids: g, op: "or", alt: "" } : g)), out, attrs, note });
  // a plain first-match table comes back as it was typed
  const simple = [row(["F1"], "P1"), row(["!F2"], "0"), row(["F3,F4"], "P2,P3", "", { type: "loadBalance", lbtype: "sip" }), row([], "P9")];
  const c1 = C.aclCompile(simple);
  check("compile: one step per row, the default last", c1.tree.t === "branch" && c1.tree.fids === "F1" && c1.tree.notmatch.fids === "!F2"
    && c1.tree.notmatch.notmatch.match.mode === "loadBalance" && c1.tree.notmatch.notmatch.notmatch.ports === "P9" && c1.unreachable.length === 0 && c1.steps === 3);
  check("…and flattens back to the same rows", JSON.stringify(C.aclRowsOfTree(c1.tree)) === JSON.stringify(simple.map((r) => ({ ...r, attrs: r.attrs }))),
    JSON.stringify(C.aclRowsOfTree(c1.tree)));
  // several groups in a row come back expanded; the typed table is what is kept
  const multi = [row(["F1", "F2"], "P1"), row(["F3"], "P2"), row([], "")];
  const c2 = C.aclCompile(multi);
  const back = C.aclRowsOfTree(c2.tree);
  check("a row of two groups: the tree gives more rows back", back.length > multi.length, String(back.length));
  check("…the rows after it under both sides of its first step", c2.tree.fids === "F1" && c2.tree.match.fids === "F2" && c2.tree.match.notmatch.fids === "F3" && c2.tree.notmatch.fids === "F3");
  // a row no path reaches
  const dead = [row(["F1"], "P1"), row(["F1"], "P2"), row([], "")];
  check("a row behind one that takes all of it is unreachable", JSON.stringify(C.aclCompile(dead).unreachable) === "[1]");
  check("a row past a row with no condition is unreachable", JSON.stringify(C.aclCompile([row([], "P1"), row(["F1"], "P2"), row([], "")]).unreachable) === "[1,2]");
  check("an empty group is no condition", C.aclCompile([row([{ fids: "", op: "or", alt: "x" }], "P1"), row([], "")]).tree.ports === "P1");
  check("a step that sends nothing either way is no step", C.isUnset(C.aclCompile([row(["F1"], ""), row([], "")]).tree));
  // chain <-> table, through the document's XML
  const ch = C.aclChainOfTable({ name: "ingress V1", in: "V1", in_attrs: {}, attrs: {}, rules: multi }).chain;
  const doc = C.normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [ch] });
  const xml = C.serializeRun(doc);
  check("a table the tree would not give back is kept above its chain", /<!-- grism-acl \{"rules":/.test(xml) && /<!-- ingress V1 -->\n  <chain>/.test(xml));
  const re = C.parseRun(xml).doc;
  const t2 = C.aclTableOfChain(re.chains[0]);
  check("…and read back as typed", t2.rules.length === 3 && t2.rules[0].conds.length === 2 && t2.name === "ingress V1" && !t2._derived && !re.chains[0]._comments);
  check("…the round trip is stable", C.serializeRun(re) === xml);
  const plain = C.aclChainOfTable({ name: "", in: "V2", in_attrs: {}, attrs: {}, rules: simple }).chain;
  check("a table the tree gives back needs no comment", !/grism-acl/.test(C.serializeRun(C.normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [plain] }))));
  // the chain edited in its picture: the kept table is set aside
  const edited = { ...re.chains[0], tree: { ...re.chains[0].tree, fids: "F7" } };
  const t3 = C.aclTableOfChain(edited);
  check("a chain edited elsewhere reads from its tree, and says so", t3._derived && t3.rules[0].conds[0].fids === "F7");
  check("…and its stale comment is not written", !/grism-acl/.test(C.serializeRun(C.normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [edited] }))));
  // a note on a row that forwards nothing lives in the kept table only; "--" cannot stand in a comment
  const noted = C.aclChainOfTable({ name: "a--b", in: "V3", in_attrs: {}, attrs: {}, rules: [row([{ fids: "F1", op: "or", alt: "x--y" }], "P1"), row([], "", "nothing -- here")] }).chain;
  const nx = C.serializeRun(C.normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [noted] }));
  check("no '--' inside a comment or attribute", !/<!--(?:(?!-->)[\s\S])*--(?!>)/.test(nx.replace(/<!--/g, "\u0001").replace(/\u0001/g, "<!--")) && !/alt="[^"]*--/.test(nx), nx);
  check("…the note of a row that forwards nothing survives the round trip", C.aclTableOfChain(C.parseRun(nx).doc.chains[0]).rules.at(-1).note === "nothing — here");
  // the ACL module's markers: gone, their tables onto the chains they compile to
  const head = JSON.stringify({ slot: 0, version: 1, params: { name: "", tables: [{ name: "from module", in: "V9", in_attrs: {}, attrs: {}, rules: multi }] } });
  const old = C.parseRun(`<run>
  <filter id="1" name="a"><or><find name="ip.src" relation="==" content="1.1.1.1"/></or></filter>
  <!-- grism-module acl#1 ${head} -->
  ${C.serializeChain({ ...C.aclChainOfTable({ name: "", in: "V9", in_attrs: {}, attrs: {}, rules: multi }).chain, acl: undefined }).split("\n").join("\n  ")}
  <!-- grism-module acl#2 {"slot":1,"version":1,"params":{"name":"","tables":[]}} -->
</run>`).doc;
  check("the module's markers are gone", !old.chains[0]._comment?.includes("grism-module") && !old._trailing && !/grism-module/.test(C.serializeRun(old)), JSON.stringify({ c: old.chains[0]._comment, t: old._trailing }));
  const ot = C.aclTableOfChain(old.chains[0]);
  check("…its table is the chain's typed table, with its name", ot.rules.length === 3 && ot.rules[0].conds.length === 2 && ot.name === "from module" && !ot._derived);
  check("a MEC marker stays", /grism-module mec#1/.test(C.serializeRun(C.parseRun('<run>\n  <!-- grism-module mec#1 {"slot":0} -->\n  <filter id="8001" name="x"><or></or></filter>\n</run>').doc)));
  // the in-attributes and out-attributes of a table go into the chain and back
  const va = C.aclChainOfTable({ name: "", in: "P0", in_attrs: { vlantype: "add", vlanid: "10" }, attrs: {}, rules: [row([], "P1", "", { vlantype: "strip" })] }).chain;
  check("ingress and output VLAN marks carried", va.inVlan?.vlantype === "add" && va.inVlan.vlanid === "10" && va.tree.vlantype === "strip"
    && JSON.stringify(C.aclTableOfChain(va).in_attrs) === '{"vlantype":"add","vlanid":"10"}');
  let big = false;
  try { C.aclCompile(Array.from({ length: 13 }, (_, i) => row([`F${i}`, `F${100 + i}`, `F${200 + i}`], "P1")).concat([row([], "")])); } catch (e) { big = e.message === "acl.tooBig"; }
  check("a table past the step budget is refused", big || C.ACL_MAX_NODES > 4096);
}

/* ---------- whole-document round trip ---------- */
group("run round trip");
{
  const doc = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "starter").make());
  const xml = C.serializeRun(doc);
  check("run wraps everything", xml.startsWith("<run>") && xml.trim().endsWith("</run>"));
  check("starter has filters", xml.includes("<filter "));
  check("starter has chains", xml.includes("<chain>"));
  const { doc: back, warnings } = C.parseRun(xml);
  check("parses back without warnings", warnings.length === 0);
  check("filter count preserved", back.filters.length === doc.filters.length);
  check("chain count preserved", back.chains.length === doc.chains.length);
  const again = C.serializeRun(C.normalizeDoc(back));
  check("serialise → parse → serialise is stable", again === xml);
}
{
  // A device config with filters but no <chain> must come back with no chain.
  // parseRun used to invent P0→F1→P1 here, which serialised straight back out
  // and silently added forwarding the device never had.
  const noChain = `<run>
  <filter id="1" sessionBase="no"><and><find name="ip.src" relation="==" content="10.0.0.1" /></and></filter>
</run>`;
  const { doc: d, warnings: w } = C.parseRun(noChain);
  check("no <chain> in, no chain invented", d.chains.length === 0);
  check("chainless config parses without warnings", w.length === 0);
  check("chainless config does not grow a <chain> on re-serialise", !C.serializeRun(d).includes("<chain"));
  check("chainless round trip is byte-stable", C.serializeRun(C.parseRun(C.serializeRun(d)).doc) === C.serializeRun(d));

  // XML comments on items: what the editors write, how it serialises, and that an imported one comes back
  check("a typed comment is padded and made legal", C.xmlCommentFromText(" keep -- this --> ") === " keep - - this - -> " && C.xmlCommentFromText("  ") === null);
  check("a comment shows without its padding", C.xmlCommentText(" hello ") === "hello" && C.xmlCommentText(undefined) === "");
  const withC = { ...d, filters: d.filters.map((f, i) => i === 0 ? { ...f, _comment: C.xmlCommentFromText("first filter") } : f),
    chains: (d.chains ?? []).map((c, i) => i === 0 ? { ...c, _comment: " the chain " } : c) };
  const xmlC = C.serializeRun(withC);
  check("the comment is written on the line above its element", /\n  <!-- first filter -->\n  <filter /.test(xmlC));
  const backC = C.parseRun(xmlC).doc;
  check("an imported comment lands on its item", backC.filters[0]._comment === " first filter " && (backC.filters[1] ?? {})._comment === undefined);
  check("commented round trip is byte-stable", C.serializeRun(backC) === xmlC);
  // and an empty document stays empty rather than sprouting a starter filter
  const { doc: e } = C.parseRun("<run>\n</run>");
  check("empty run invents no filter", e.filters.length === 0);
  check("empty run invents no chain", e.chains.length === 0);
}

/* ---------- every template is valid and round trips ---------- */
group("empty device config");
// A device that was never configured 404s; one that was cleared serves an empty
// body. Neither must leave the starter template on screen as if it came from the
// device -- Export and Submit would then act on the template.
for (const [label, text] of [["404 (no body)", ""], ["empty body", "   \n\t "],
                             ["bare run", "<run></run>"], ["self-closing run", "<run/>"]]) {
  const r = C.parseRunOrEmpty(text);
  check(`${label} yields an empty document`,
    r.empty === true && r.doc.filters.length === 0 && r.doc.chains.length === 0 &&
    r.doc.inputs.length === 0 && r.doc.outputs.length === 0 && r.doc.actions.length === 0);
  check(`${label} is not an error`, Array.isArray(r.warnings));
}
check("parseRun still throws on empty input, so the guard has to be parseRunOrEmpty",
  (() => { try { C.parseRun(""); return false; } catch { return true; } })());
{
  const real = `<run><filter id="1" sessionBase="no"><and>` +
               `<find name="ip.src" relation="==" content="10.0.0.1" /></and></filter></run>`;
  const r = C.parseRunOrEmpty(real);
  check("a real config is not flagged empty", r.empty === false && r.doc.filters.length === 1);
}
check("an empty document serialises to an empty run",
  !C.serializeRun(C.parseRunOrEmpty("").doc).includes("<filter"));
check("and stays empty through a round trip",
  C.parseRunOrEmpty(C.serializeRun(C.parseRunOrEmpty("").doc)).empty === true);

group("templates");
for (const tpl of C.TEMPLATES) {
  const doc = C.normalizeDoc(tpl.make());
  const problems = [
    ...doc.filters.flatMap((f) => C.filterProblems(f.root, [])),
    ...doc.chains.flatMap((c) => C.chainProblems(c.tree, [])),
    ...(doc.outputs ?? []).flatMap((o) => C.outputProblems(o, [])),
    ...(doc.actions ?? []).flatMap((a) => C.actionProblems(a, [])),
    ...(doc.inputs ?? []).flatMap((i) => C.inputProblems(i, [])),
  ];
  check(`template "${tpl.id}" validates`, problems.length === 0);
  const { warnings } = C.parseRun(C.serializeRun(doc));
  check(`template "${tpl.id}" round trips`, warnings.length === 0);
}
{
  // the DNS block-list sample: what it answers with, and the shape of its chain
  const d = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "dns-blocklist").make());
  const o2 = d.outputs.find((o) => o.id === 2), o3 = d.outputs.find((o) => o.id === 3);
  check("dns-blocklist: O2 answers A with the IPv4, O3 AAAA with the IPv6, both on P6",
    o2?.port === "P6" && o2.mods.some((m) => m.k === "dns_response_ipv4" && m.val === "220.134.41.144")
    && o3?.port === "P6" && o3.mods.some((m) => m.k === "dns_response_ipv6" && m.val === "::ffff:dc86:2990"));
  const c6 = d.chains.find((c) => c.ports === "P6");
  check("dns-blocklist: listed name -> request -> A to O2, else AAAA to O3; not listed to P7",
    c6?.tree.fids === "F1" && c6.tree.notmatch?.ports === "P7"
    && c6.tree.match?.fids === "F2" && c6.tree.match.match?.fids === "F3" && c6.tree.match.match.match?.ports === "O2"
    && c6.tree.match.match.notmatch?.fids === "F4" && c6.tree.match.match.notmatch.match?.ports === "O3");
  check("dns-blocklist: the return path P7 -> P6 is a plain forward",
    d.chains.find((c) => c.ports === "P7")?.tree.ports === "P6" && d.filters.length === 4);
}

/* ---------- outputs ---------- */
group("output serialisation");
{
  const o = { id: 1, name: "rewrite", port: "P1", oattrs: {},
    mods: [{ id: "m1", k: "sip", val: "10.0.0.1" }] };
  const xml = C.serializeOutput(o);
  check("output id/name", xml.includes('id="1"') && xml.includes('name="rewrite"'));
  check("output port", xml.includes("<port>P1</port>"));
  check("modifier emitted", xml.includes("10.0.0.1"));
  check("missing port reported", C.outputProblems({ id: 1, port: "", mods: [] }, []).length > 0);
}

/* ---------- actions ---------- */
group("action serialisation");
{
  const a = { id: 1, name: "strip", type: "input-packet-process", port: "P0", mods: [{ id: "m", k: "strip", val: "vlan" }] };
  const xml = C.serializeAction(a);
  check("action type attr", xml.includes('type="input-packet-process"'));
  check("action port", xml.includes("<port>P0</port>"));
  const lp = C.serializeAction({ id: 2, type: "linkpairs", portA: "P1", portB: "P2", mods: [] });
  check("linkpairs ports", lp.includes("<portA>P1</portA>") && lp.includes("<portB>P2</portB>"));
  check("bad port reported", C.actionProblems({ id: 1, type: "input-packet-process", port: "x", mods: [] }, []).length > 0);
  const src = '<run><action type="input-packet-process"><port>V1</port><ip>192.168.1.161</ip><netmask>255.255.255.0</netmask><arp_reply_default_mac/><icmp_reply/><udp_command_reply/></action></run>';
  const got = C.parseRun(src);
  check("udp_command_reply is known", !(got.warnings ?? []).some((w) => /udp_command_reply/.test(w)) && got.doc.actions[0].mods.some((m) => m.k === "udp_command_reply"));
  check("udp_command_reply is written back", C.serializeRun(got.doc).includes("<udp_command_reply/>") && C.actionProblems(got.doc.actions[0], []).length === 0);
}

/* ---------- inputs: replayPcap files vs scandir ---------- */
group("replayPcap input modes");
{
  const files = { id: 1, type: "replayPcap", port: "P0", pcapMode: "files",
    filepaths: ["a.pcap", "b.pcap", "c.pcap"], fields: { time: "1" }, scanAttrs: {} };
  const s1 = C.serializeInput(files);
  check("files: three filepath elements", (s1.match(/<filepath>/g) || []).length === 3);
  check("files: no scandir", !s1.includes("scandir"));
  check("files: no playedFiles", !s1.includes("playedFiles"));
  const scan = { id: 2, type: "replayPcap", port: "P0", pcapMode: "scandir", filepaths: [],
    fields: { scandir: "H1/in", playedFilesHandle: "move", playedFilesMoveTo: "H1/done" }, scanAttrs: {} };
  const s2 = C.serializeInput(scan);
  check("scandir: element emitted", s2.includes("<scandir>H1/in</scandir>"));
  check("scandir: handle emitted", s2.includes("<playedFilesHandle>move</playedFilesHandle>"));
  check("scandir: moveTo emitted for move", s2.includes("<playedFilesMoveTo>H1/done</playedFilesMoveTo>"));
  check("scandir: no filepath", !s2.includes("<filepath>"));
  const del = C.serializeInput({ ...scan, fields: { scandir: "H1/in", playedFilesHandle: "delete", playedFilesMoveTo: "x" } });
  check("moveTo omitted when handle is delete", !del.includes("playedFilesMoveTo"));
  check("removed legacy fields gone", !s1.includes("sessionCompleteness") && !s2.includes("sorting") && !s2.includes("reverseSession"));
  check("files: empty list reported", C.inputProblems({ id: 3, type: "replayPcap", port: "P0", pcapMode: "files", filepaths: [""], fields: {} }, []).length > 0);
  check("files: over 100 paths reported", C.inputProblems({ id: 4, type: "replayPcap", port: "P0", pcapMode: "files", filepaths: Array(101).fill("a.pcap"), fields: {} }, []).some((p) => /100/.test(p.msg)));
  // <ratio>: N times the capture's own pace, between speed and interval in the XML
  const fast = C.serializeInput({ ...files, fields: { time: "1", ratio: "25" } });
  check("ratio emitted after time", /<time>1<\/time>\s*<ratio>25<\/ratio>/.test(fast));
  const back = C.parseRun(`<run><input type="replayPcap"><port>P8</port><filepath>a.pcap</filepath><ratio>0.5</ratio></input></run>`);
  check("ratio parsed back, no warning", back.doc.inputs[0].fields.ratio === "0.5" && !back.warnings.some((w) => /ratio/.test(w)));
  check("every playback key the editor shows is a field, and ratio is one", C.REPLAY_PLAYBACK_KEYS.includes("ratio")
    && C.REPLAY_PLAYBACK_KEYS.every((k) => C.INPUT_FIELD_INDEX[k]));
  check("ratio: half speed is fine", C.inputProblems({ ...files, fields: { ratio: "0.5" } }, []).length === 0);
  check("ratio: zero and text reported", C.inputProblems({ ...files, fields: { ratio: "0" } }, []).length > 0
    && C.inputProblems({ ...files, fields: { ratio: "fast" } }, []).length > 0);
}

/* ---------- inputs: traffic-gen duration ---------- */
group("traffic-gen duration");
{
  const gen = { id: 5, type: "traffic-gen", port: "P8", fields: { protocol: "UDP", packet_size: "512", duration: "30" } };
  const s = C.serializeInput(gen);
  check("duration emitted", s.includes("<duration>30</duration>"));
  check("unset duration not emitted", !C.serializeInput({ ...gen, fields: { protocol: "UDP" } }).includes("duration"));
  check("duration is a traffic-gen field only", C.inputFieldsFor("traffic-gen").some((f) => f.k === "duration")
    && !C.inputFieldsFor("replayPcap").some((f) => f.k === "duration"));
  const doc = C.parseRun(`<run><input type="traffic-gen"><port>P8</port><duration>30</duration></input></run>`);
  check("duration parsed back", doc.doc.inputs[0].fields.duration === "30" && !doc.warnings.some((w) => /duration/.test(w)));
  check("negative duration reported", C.inputProblems({ ...gen, fields: { duration: "-5" } }, []).length > 0);
  check("30 seconds is fine", C.inputProblems(gen, []).length === 0);
}

/* ---------- human-readable summaries ---------- */
group("doc summary (Overview)");
{
  const https = { t: "or", children: [
    { t: "find", field: "tcp.port", rel: "==", val: "443" },
    { t: "find", field: "udp.port", rel: "==", val: "443" }] };
  check("criterion joins with OR", C.describeCriterion(https).includes(" OR "));
  const zh = makeT("zh-TW");
  check("criterion translates connectors", C.describeCriterion(https, zh).includes(" 或 "));
  check("exists field needs no value", C.describeCriterion({ t: "or", children: [{ t: "find", field: "ip", rel: "==", val: "" }] }) === "is IPv4");
  const rec = { t: "and", children: [
    { t: "or", children: [{ t: "find", field: "country.iso_code", rel: "==", val: "CN" }] },
    { t: "not", children: [{ t: "find", field: "ip.addr", rel: "==", val: "8.8.8.8" }] }] };
  check("AND + NOT described", C.describeCriterion(rec).includes("AND") && C.describeCriterion(rec).includes("NOT"));
  check("fidsLabel adds names", C.fidsLabel("F1", { F1: "heartbeat miss" }) === "F1 heartbeat miss");
  check("fidsLabel keeps negation", C.fidsLabel("!F2", { F2: "https" }) === "!F2 https");
  check("namesOnly drops the id", C.namesOnly("F1", { F1: "heartbeat miss" }) === "heartbeat miss");
  check("namesOnly empty when unnamed", C.namesOnly("F9", {}) === "");
  check("toks counts fids", C.toks("F1,!F3") === 2);
}

/* ---------- chain flow tree (match-side continuation) ---------- */
group("summarizeChain tree");
{
  // F1 notmatch → F4; F4 MATCH → F2; F2 MATCH → F3 (continuation on the match side)
  const deep = { t: "branch", fids: "F1", match: { t: "out", ports: "V2" },
    notmatch: { t: "branch", fids: "F4",
      match: { t: "branch", fids: "F2",
        match: { t: "branch", fids: "F3", match: { t: "out", ports: "V3" }, notmatch: { t: "out", ports: "V2" } },
        notmatch: { t: "out", ports: "V3" } },
      notmatch: { t: "out", ports: "V2" } } };
  const fl = C.summarizeChain(deep);
  check("F1 match is a port", fl.root.match.kind === "ports" && fl.root.match.ports === "V2");
  check("F1 notmatch continues to F4", fl.root.notmatch.kind === "test" && fl.root.notmatch.node.test === "F4");
  check("F4 MATCH continues to F2", fl.root.notmatch.node.match.kind === "test" && fl.root.notmatch.node.match.node.test === "F2");
  check("F2 MATCH continues to F3", fl.root.notmatch.node.match.node.match.node.test === "F3");
  check("F2 notmatch is a port", fl.root.notmatch.node.match.node.notmatch.ports === "V3");
  const fwd = C.summarizeChain({ t: "out", ports: "P0" });
  check("pure forward has no root test", fwd.root === null && fwd.terminal.ports === "P0");
}

/* ---------- inferred intent ---------- */
group("readPurpose: what the configuration does, read from its rules (2.456.0)");
{
  const zh = makeT("zh-TW"), en = makeT("en"), P = (xml, ctx = {}) => readPurpose(C.normalizeDoc(C.parseRun(xml).doc), { t: zh, ...ctx });
  const all = (r) => r.flatMap((s) => [s.text, ...s.sub.map((x) => x.text)]), has = (r, ...w) => all(r).some((s) => w.every((x) => s.includes(x)));
  const f = (id, body, attrs = "") => `<filter id="${id}"${attrs}><or>${body}</or></filter>`, find = (n, v) => `<find name="${n}" relation="==" content="${v}"/>`;

  // a line with one device in it, the heartbeat going around it
  const hb = f(1, find("heartbeat.target.miss.id", 1), ' name="IPS down"') + f(2, find("ip.addr", "8.8.8.8"));
  const io = (a, dev, b) => `<chain><in>${a}</in><fid>F1</fid><out>${b}</out><next type="notmatch"><out>${dev}</out></next></chain>`;
  const line = `<run>${hb}${io("P0", "P2", "P1")}${io("P1", "P3", "P0")}<chain><in>P2</in><out>P0</out></chain><chain><in>P3</in><out>P1</out></chain></run>`;
  const l1 = P(line), l2 = P(line, { hbTargets: [{ id: 1, sendPort: "P2", receivePort: "P3", enable: true, description: "IPS" }] });
  check("a line, its device found from what the failure changes", l1[0].text === "P0↔P1 線路:流量經過串接在 P2-P3 的設備", l1[0].text);
  check("with the target known, by the target and its name", l2[0].text === "P0↔P1 線路:流量經過串接在 P2-P3「IPS」 的設備", l2[0].text);
  check("and what the failure does, with the rows it is read from", l1[0].sub[0].text === "P2-P3 的 heartbeat 中斷時直通" && JSON.stringify(l1[0].sub[0].refs.map((r) => [r.ports, r.rows, r.at])) === '[[["P0","P1"],[1],[0,1]]]', JSON.stringify(l1[0].sub));
  check("a filter no chain names says nothing", !all(l1).some((s) => s.includes("8.8.8.8")));

  // two devices, one after the other: said once, because every combination was tried
  const two = `<run>${f(1, find("heartbeat.target.miss.id", 1))}${f(2, find("heartbeat.target.miss.id", 2))}` + [["P0", "P2", "P4", "P1"], ["P1", "P3", "P5", "P0"]].map(([a, d1, d2, b]) =>
    `<chain><in>${a}</in><fid type="and">F1,F2</fid><out>${b}</out><next type="notmatch"><fid>F1</fid><out>${d2}</out><next type="notmatch"><out>${d1}</out></next></next></chain>`).join("")
    + `<chain><in>P3</in><fid>F2</fid><out>P1</out><next type="notmatch"><out>P4</out></next></chain><chain><in>P2</in><fid>F2</fid><out>P0</out><next type="notmatch"><out>P5</out></next></chain><chain><in>P5</in><out>P1</out></chain><chain><in>P4</in><out>P0</out></chain></run>`;
  const hb2 = [{ id: 1, sendPort: "P2", receivePort: "P3" }, { id: 2, sendPort: "P4", receivePort: "P5" }], t2 = P(two, { hbTargets: hb2 });
  check("two devices in line", t2.length === 1 && t2[0].text === "P0↔P1 線路:流量依序經過串接的 2 台設備(P2-P3、P4-P5)" && t2[0].sub.map((x) => x.text).join() === "其中任何一台 heartbeat 中斷就跳過那一台,全部中斷時直通", JSON.stringify(t2.map((x) => [x.text, x.sub.map((y) => y.text)])));
  const broken = P(two.replace("<out>P0</out><next type=\"notmatch\"><fid>F1</fid><out>P5</out>", "<out>0</out><next type=\"notmatch\"><fid>F1</fid><out>P5</out>"), { hbTargets: hb2 });
  check("one direction that does not get through with both down: the sentence is not said", !has(broken, "全部中斷時直通"), JSON.stringify(all(broken)));

  // exceptions: both ends alike once, one end's by its port
  const exc = `<run>${f(1, find("ip.src", "10.1.1.0/24"), ' name="blocked"')}${f(2, find("vlan.id", "1443"))}
    <chain><in>P0</in><fid>F1</fid><out>0</out><next type="notmatch"><fid>F2</fid><out>P9</out><next type="notmatch"><out>P1</out></next></next></chain><chain><in>P1</in><fid>F1</fid><out>0</out><next type="notmatch"><out>P0</out></next></chain></run>`;
  const x = P(exc);
  check("a plain line and its exceptions", x[0].text === "P0↔P1 線路:雙向直通" && x[0].sub.map((s) => s.text).join("|") === "丟棄:blocked(F1)|從 P0 進來的:送往 P9:VLAN ID == 1443(F2)", JSON.stringify(x[0].sub.map((s) => s.text)));
  check("VLAN 1443 is not web traffic", !has(x, "HTTP") && !has(x, "網頁"));
  check("in English", P(exc, { t: en })[0].text === "Line P0↔P1: straight through both ways");

  const span = P(`<run>${f(7, "", ' blockifempty="yes" name="block list"')}<chain><in>V3</in><fid>F7</fid><out>0</out><next type="notmatch"><out>V4,V2</out></next></chain></run>`);
  check("a mirror port copied on, and the empty list named as such", span[0].text === "V3 進來的流量:複製到 V2、V4" && span[1].text === "目前是空的、不會命中任何封包:block list(F7)", JSON.stringify(all(span)));
  check("the same list once the device holds entries: it drops", has(P(`<run><chain><in>V3</in><fid>F7</fid><out>0</out><next type="notmatch"><out>V4</out></next></chain></run>`, { deviceFilters: [{ id: 7, refs: 12, f: { id: 7, name: "block list", blockifempty: "yes", root: { t: "or", children: [] } } }] }), "V3 進來的流量:送往 V4;符合 block list(F7) 的丟棄"));
  check("load balancing", has(P("<run><chain><in>P0</in><out type=\"loadBalance\">P1,P2</out></chain></run>"), "分散到 P1、P2(負載平衡)"), JSON.stringify(all(P("<run><chain><in>P0</in><out type=\"loadBalance\">P1,P2</out></chain></run>"))));
  check("no chains and nothing else yields nothing", readPurpose({ filters: [], chains: [] }, { t: zh }).length === 0);

  /* The role a box plays is read from what the outputs its chains use do to packets, and it comes first: a MEC box
     (.154) strips GTP towards the edge and puts it back on the way home; an SD-WAN hub (.189) wraps and unwraps a
     tunnel -- on one port, when it is single-armed. */
  const mecXml = `<run>
    <filter id="1"><or><find name="ip.src" relation="==" content="10.45.0.0/16"/></or></filter>
    <filter id="4"><or><find name="gtp.data.by.s1ap.CellIdentity" relation="==" content="16384"/></or></filter>
    <output id="1" arp_dstip_mac="yes"><port>P3</port><stripping>gtp</stripping><gateway>10.45.255.254</gateway></output>
    <output id="2"><port>P4</port><tagging>gtp2</tagging></output>
    <output id="3"><port>P4</port><stripping>gtp</stripping><tagging>gtp2</tagging></output>
    <chain><in>P5</in><out>P4</out></chain>
    <chain><in>P4</in><fid type="and">F1,F4</fid><out>O1</out><next type="notmatch"><fid>F1</fid><out>O3</out><next type="notmatch"><out>P5</out></next></next></chain>
    <chain><in>P3</in><out>O2</out></chain></run>`;
  const mec = P(mecXml);
  check("MEC breakout: which side is which", mec[0].text === "MEC 分流:基地台側 P4、核心網側 P5;沒有命中規則的 UE 流量照走核心網", mec[0].text);
  check("the edge port and its gateway, with the cell condition", has(mec, "去掉 GTP、直接交給邊緣:", "16384", "→ P3(閘道 10.45.255.254)"));
  check("UE to UE is not an edge port", has(mec, "UE 對 UE 直接送回、不經過核心網") && !has(mec, "→ P4"));
  check("and what comes back from the edge", has(mec, "從 P3 回來的流量重新包上 GTP,從 P4 送回 UE"));
  check("MEC does not read as SD-WAN", !has(mec, "SD-WAN") && mec.length === 1);
  const sdwanXml = `<run>
    <filter id="1"><or><find name="gre" relation="==" content=""/></or></filter>
    <filter id="3"><or><find name="dstmac.in.l2gre.mapping.table" relation="==" content=""/></or></filter>
    <filter id="6" name="arp for us"><or><find name="arp.dst.proto_ipv4" relation="==" content="10.0.0.6"/></or></filter>
    <filter id="10"><or><find name="grism.port.linkdown" relation="==" content="P1"/></or></filter>
    <output id="11"><port>P1</port><stripping>gre</stripping><tagging>l2gre</tagging><Q type="replace">921</Q></output>
    <output id="12"><port>P1</port><stripping>gre</stripping></output>
    <output id="13"><port>P1</port><tagging>l2gre</tagging><Q type="replace">921</Q></output>
    <output id="14"><port>P1</port><arp_reply_target_mac>02:01:00:00:00:00</arp_reply_target_mac></output>
    <chain><in>P1</in><fid>!F10</fid><next><fid>F1</fid><next><fid>F3</fid><out>O11</out><next type="notmatch"><out>O12</out></next></next>
      <next type="notmatch"><fid>F6</fid><out>O14</out><next type="notmatch"><out>O13</out></next></next></next><next type="notmatch">ELSE</next></chain></run>`;
  const sd = P(sdwanXml.replace("ELSE", "<out>P2</out>"));
  check("single-armed SD-WAN", sd[0].text === "SD-WAN L2GRE 隧道,單臂接在 P1:", sd[0].text);
  check("wrapped, unwrapped, relayed and answered, each with its own conditions", has(sd, "在隧道之間轉送") && has(sd, "解封裝,從 P1 送出") && has(sd, "其餘:封裝進隧道,從 P1 送出(VLAN 921)") && has(sd, "代答 ARP:arp for us(F6)"), JSON.stringify(all(sd)));
  check("the link's failure is what the rows say it is: over to P2", has(sd, "P1 斷線時,從 P1 進來的流量其餘的改為送往 P2"), JSON.stringify(all(sd)));
  const stops = P(sdwanXml.replace("ELSE", "<out>0</out>"));
  check("and where nothing is forwarded then, that -- no failover", has(stops, "P1 斷線時,從 P1 進來的流量全部停止轉送") && !has(stops, "P2"), JSON.stringify(all(stops)));

  /* Inputs and actions are the parts of a configuration where the device does something of its own rather than
     forwarding what arrives -- including on a document with no chains at all. */
  const E = (d) => readPurpose({ filters: [], chains: [], ...d }, { t: en }).map((s) => s.text);
  const rp = E({ inputs: [
    { id: 1, type: "replayPcap", port: "L1", pcapMode: "files", filepaths: ["H1/in/sample.pcap", "H1/in/b.pcap"] },
    { id: 2, type: "replayPcap", port: "L2", pcapMode: "scandir", fields: { scandir: "H1/in" } }] });
  check("a replay-only document still describes itself", rp.length === 2);
  check("it names the ports, the count and the files", rp[0].includes("L1, L2") && rp[0].includes("2 replay") && rp[0].includes("sample.pcap") && rp[0].includes("H1/in/"), rp[0]);
  check("and warns that a replay transmits rather than injects", /loops back/.test(rp[1]), rp[1]);
  check("a replay with no file yet says so", E({ inputs: [{ id: 1, type: "replayPcap", port: "L1", filepaths: [""] }] })[0].includes("no source set yet"));
  const gen = E({ inputs: [{ id: 1, type: "traffic-gen", port: "P3", fields: { protocol: "UDP" } }] });
  check("a generator is described with its protocol", gen.length === 1 && gen[0].includes("P3") && gen[0].includes("UDP"), gen[0]);
  const acts = E({ actions: [
    { id: 1, type: "input-packet-process", port: "P0", mods: [{ k: "stripping", val: "vlan" }, { k: "maxlen", val: "64" }] },
    { id: 3, type: "input-packet-process", port: "P4", mods: [{ k: "stripping", val: "vlan" }, { k: "maxlen", val: "64" }] },
    { id: 2, type: "linkpairs", portA: "P1", portB: "P2" }] });
  check("an ingress action names what it does, ports alike together, before any chain", acts[0] === "Done as packets come in, before any chain: P0, P4 vlan taken off, cut to 64 bytes", acts[0]);
  check("a link pair is described as the pair it is", acts[1].includes("P1-P2"), acts[1]);
  check("an empty action does not pretend to do something", E({ actions: [{ id: 1, type: "input-packet-process", port: "P0", mods: [] }] }).length === 0);
}

/* ---------- XML formatting ---------- */
group("formatXml");
{
  const out = C.formatXml('<configSet reboot="no"><ifcfgs><find role="management"><enable>True</enable></find></ifcfgs></configSet>');
  check("nested indentation", out.includes("  <ifcfgs>") && out.includes('    <find role="management">') && out.includes("      <enable>True</enable>"));
  check("complete element stays on one line", out.includes("<enable>True</enable>"));
  let threw = false; try { C.formatXml("<a><b></a>"); } catch { threw = true; }
  check("unbalanced XML throws", threw);
}

/* ---------- system status ---------- */
group("factory reset");
check("factory management address is the documented one", C.FACTORY_MGMT_IP === "192.168.1.150");
check("it is a bare address, not a URL", /^\d+\.\d+\.\d+\.\d+$/.test(C.FACTORY_MGMT_IP));
// the address is composed into the UI, so it must not be duplicated in the
// translations - a second copy is one that can drift
for (const lang of ["en", "zh-TW"])
  check(`${lang} strings do not hardcode the address`,
    !Object.values(I18N[lang]).some((v) => typeof v === "string" && v.includes(C.FACTORY_MGMT_IP)));
// the reset takes the address with it, so the restore wording ("reload this
// page") would be wrong here; factory gets its own body
for (const lang of ["en", "zh-TW"])
  check(`${lang} has a factory-specific wait body`,
    !!I18N[lang]["set.factoryResetBody"] && I18N[lang]["set.factoryResetBody"] !== I18N[lang]["set.bkRestoringBody"]);
for (const lang of ["en", "zh-TW"])
  check(`${lang} has the factory address label`, !!I18N[lang]["set.factoryIp"]);
// a reset that keeps the management addresses has its own wording: the box
// comes back where it is, so neither the factory address nor "continue at the
// factory address" may appear in it
for (const lang of ["en", "zh-TW"]) {
  for (const k of ["set.factoryKeepIp", "set.factoryKeepNote", "set.factoryIpKept", "set.factoryBodyKeep", "set.factoryResetBodyKeep"])
    check(`${lang} has ${k}`, !!I18N[lang][k]);
  check(`${lang} keep-address wait body differs from the factory one`,
    I18N[lang]["set.factoryResetBodyKeep"] !== I18N[lang]["set.factoryResetBody"]);
}

group("device request methods");
{
  // The device's Django routes are individually wrapped in csrf_exempt in
  // urls.py. update_download_update is not, so a POST to it is rejected by
  // CsrfViewMiddleware before the handler runs and the install never starts.
  // Its siblings (update_check, update_download, update_download_check) are all
  // plain GETs; this one has to be too.
  const jsx = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  const call = jsx.match(/fetch\("\/grism\/task\/update_download_update"[^)]*\)/);
  check("update_download_update is still called", !!call);
  check("update_download_update is not POSTed", !!call && !/method:\s*"POST"/.test(call[0]));
}

group("pickers offer only the ports that work");
/* .152 is a Q16: sixteen V-ports and a disabled P3, none of which it can
   forward on, and every picker was offering all twenty-four. */
{
  const cfg = { interfaces: [
    { type: "ETH",  ports: [{ name: "P0", enable: true }, { name: "P1", enable: true },
                            { name: "P3", enable: false }] },
    { type: "CPSS", ports: [{ name: "V0", enable: false }, { name: "V1", enable: false }] },
    { type: "LOOP", ports: [{ name: "P8", enable: true }, { name: "P9", enable: false }] },
  ] };
  check("disabled ports are left out",
    C.dataPortNames(cfg, { includeLoop: true, enabledOnly: true }).join() === "P0,P1,P8");
  check("without the flag nothing changes",
    C.dataPortNames(cfg, { includeLoop: true }).join() === "V0,V1,P0,P1,P3,P8,P9");
  check("a disabled LOOP port goes too",
    !C.dataPortNames(cfg, { includeLoop: true, enabledOnly: true }).includes("P9"));

  /* Absent means enabled. A config without the field must not lose every port
     it has -- that would empty every picker on the device. */
  const old = { interfaces: [{ type: "ETH", ports: [{ name: "P0" }, { name: "P1" }] }] };
  check("a config with no enable field keeps its ports",
    C.dataPortNames(old, { enabledOnly: true }).join() === "P0,P1");

  // the bar: a workspace's pages are always in view and nothing in the workspaces' row folds or moves
  {
    const bar = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
    const top = bar.slice(bar.indexOf('<header className="topbar top-main">'), bar.indexOf("</header>"));
    check("bar: the workspaces' row holds no page tabs, no document tools and no fold",
      top.length > 500 && !/className=\{?"tab[" ]|ws-tabs|load-btn|health-wrap|topbar-undo|ws-caret/.test(top) && /AlertBell/.test(top) && /acct-wrap/.test(top));
    check("bar: inputs, outputs and actions are plain pages of the pipeline",
      /editorKeys = \["chain", "filters", "inputs", "outputs", "actions", "simulate", "export"\]/.test(bar) && !/advOpen|navOpen/.test(bar));
    check("bar: every workspace is in the first row, the overview too, and the row has no frame", /\{WORKSPACES\.map\(\(w\) =>/.test(top) && !/workspace === "overview" && <button className="tab/.test(bar)
      && !/border:|background/.test(readFileSync(new URL("./GrismStudio.css", import.meta.url), "utf8").match(/\n\.ws-switch\{[^}]*\}/)[0]));
    check("bar: a workspace opens on the page it was left on", /lastTab\.current\[wid\]/.test(bar));
  }

  // a port turned off after a chain was written still has to be visible
  const enabled = ["P0", "P1", "P8"];
  check("a port still in use is added back",
    C.portChoices(enabled, "P0,P3").join() === "P0,P1,P3,P8");
  check("and only once", C.portChoices(enabled, "P0,P0,P3").filter((p) => p === "P3").length === 1);
  check("nothing in use leaves the list alone",
    C.portChoices(enabled, "").join() === "P0,P1,P8"
    && C.portChoices(enabled, null).join() === "P0,P1,P8");
  check("an array of ports in use works the same",
    C.portChoices(enabled, ["P3"]).join() === "P0,P1,P3,P8");
  /* O-tokens and the two standalone values are not ports and must not be
     added to a port list by this. */
  check("output references and drop are not ports",
    C.portChoices(enabled, "O2,0,S,P3").join() === "P0,P1,P3,P8");
}

group("the hover merges consecutive ports, but only where it may");
/* A tip over a chain taking sixteen ports was sixteen rows. The merge has one
   rule: a row exists to carry the operator's name for that port, so ports whose
   descriptions differ never merge -- shortening the tip by deleting the reason
   it is there would be no improvement. */
{
  const n = (rows) => rows.map((r) => r.name).join(" | ");
  const d = (rows) => rows.map((r) => `${r.name}=${r.desc}`).join(" | ");

  check("an unnamed run becomes one row",
    n(C.plainPortRuns("P0,P1,P2,P3")) === "P0-P3");
  check("a run of two merges as well -- a row is worth more than two characters",
    n(C.plainPortRuns("P10,P11")) === "P10-P11");
  check("a gap breaks the run",
    n(C.plainPortRuns("P0,P1,P2,P5,P6")) === "P0-P2 | P5-P6");
  check("a different prefix breaks it too",
    n(C.plainPortRuns("P1,P2,Q3,Q4")) === "P1-P2 | Q3-Q4");
  check("one port is one row", n(C.plainPortRuns("P7")) === "P7");
  check("nothing in, nothing out",
    C.plainPortRuns("").length === 0 && C.plainPortRuns(null).length === 0);

  // the constraint: descriptions must survive the merge intact
  const descs = { P3: "uplink", P4: "uplink", P5: "span", P6: "" };
  check("ports sharing a description merge and keep it",
    d(C.plainPortRuns("P3,P4", descs)) === "P3-P4=uplink");
  check("a differently named port in the middle splits the run",
    d(C.plainPortRuns("P3,P4,P5,P6", descs)) === "P3-P4=uplink | P5=span | P6=");
  check("a named port never merges into unnamed neighbours",
    n(C.plainPortRuns("P2,P3,P4,P5", { P4: "uplink" })) === "P2-P3 | P4 | P5");
  check("no port is lost whatever the descriptions", (() => {
    const all = "P0,P1,P2,P3,P4,P5,P6,P7";
    const rows = C.plainPortRuns(all, { P3: "a", P6: "b" });
    const back = rows.flatMap((r) => {
      const m = /^P(\d+)-P(\d+)$/.exec(r.name);
      if (!m) return [r.name];
      const out = [];
      for (let i = +m[1]; i <= +m[2]; i++) out.push("P" + i);
      return out;
    });
    return back.join(",") === all;
  })());
  // O-tokens are outDestinations' business and must still be dropped
  check("output references stay out of it",
    n(C.plainPortRuns("O1,P2,P3")) === "P2-P3");
}

group("the chain row shows every ingress port");
/* The row read "P2 → P0, P1, P8 +2" for a chain whose ingress was
   P2,P3,P4,P5,P6,P7,P12: it rendered ports[0] and dropped the rest, while the
   destination beside it had carried a "+N" all along. */
{
  const ports = "P2,P3,P4,P5,P6,P7,P12";
  const entries = C.compactPorts(ports).split(",").filter(Boolean);
  check("six consecutive ports collapse to two entries",
    entries.length === 2 && entries[0] === "P2-P7" && entries[1] === "P12");
  check("so nothing has to be hidden at all", entries.length <= 3);
  check("a single port is still a single port",
    C.compactPorts("P4").split(",").filter(Boolean).join() === "P4");
  check("no ingress at all yields nothing to show",
    C.compactPorts("").split(",").filter(Boolean).length === 0);
  // what the row would show for a list that cannot be ranged
  const wide = C.compactPorts("P1,P3,P5,P7,P9").split(",").filter(Boolean);
  check("an unrangeable list keeps every entry for the +N to count",
    wide.length === 5 && wide.slice(0, 3).join(",") === "P1,P3,P5");

  const jsx4 = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  check("the row no longer takes only the first port",
    !/\.split\(","\)\[0\]\.trim\(\)/.test(jsx4));
}

group("what a flow table setting is actually worth");
/* Mirrors the firmware: src/statistics.c reports v4 capacity as
   flowCacheBaseSize * FLOW_CACHE_NODE_TOP and v6 as flowv6TableSize, while
   tools/common/statistics.c on arm64 multiplies both by cores-1. The numbers
   below are the two lab devices' own settings. */
{
  check("the bucket size matches the firmware's", C.FLOW_CACHE_NODE_TOP === 16);

  // .189, a MIPS T12S: 150000 / 500000, cores 16 but the tables are not per-core
  const m4 = C.flowTableCapacity(150000, { family: "v4", cores: 16, perCore: false });
  const m6 = C.flowTableCapacity(500000, { family: "v6", cores: 16, perCore: false });
  check("MIPS v4 is sixteen to one", m4.total === 2400000 && m4.buckets === 16 && m4.workers === 1);
  check("MIPS v6 is one to one", m6.total === 500000 && m6.buckets === 1 && m6.workers === 1);

  // .152, an arm64 Q16: 23000 / 30000 across 24 cores, one of which forwards nothing
  const d4 = C.flowTableCapacity(23000, { family: "v4", cores: 24, perCore: true });
  const d6 = C.flowTableCapacity(30000, { family: "v6", cores: 24, perCore: true });
  check("arm64 v4 is per packet core as well",
    d4.total === 23000 * 16 * 23 && d4.workers === 23);
  check("arm64 v6 is per packet core", d6.total === 30000 * 23 && d6.buckets === 1);

  // core 0 forwards nothing, so it is cores-1 and never cores
  check("the control core does not count",
    C.flowTableCapacity(1, { family: "v6", cores: 8, perCore: true }).total === 7);
  check("a single core leaves the figure alone",
    C.flowTableCapacity(1000, { family: "v6", cores: 1, perCore: true }).total === 1000);
  check("an unknown core count multiplies by nothing rather than by NaN",
    C.flowTableCapacity(1000, { family: "v6", perCore: true }).total === 1000
    && C.flowTableCapacity(1000, { family: "v6", cores: "", perCore: true }).total === 1000);
  check("nothing in, nothing to say",
    C.flowTableCapacity(0, { family: "v4", cores: 8, perCore: true }) === null
    && C.flowTableCapacity("", { family: "v4" }) === null
    && C.flowTableCapacity(-5, { family: "v4" }) === null);
}

group("the update overlay walks its three phases");
/* Measured on .188 before the fix: submitted at +0s showing "更新中", at +1s
   already "更新完成" -- before the 25MB upload had finished, let alone the
   reboot. get_version answers "<version>-<revision>" and the poll compared
   that whole string against a parsed wasVersion, so they differed on the first
   tick every time. The arm64 line hid it behind its ten-second hold. */
{
  const reboot = { phase: "updating", wasVersion: "6.6.261001.1", holdUntil: 0 };
  const T = 1000000;
  const step = (w, o) => C.nextUpdatePhase(w, { now: T, ...o });
  const up = (version = "") => ({ reachable: true, ok: true, goneFor: 0, version });
  const down = (goneFor) => ({ reachable: false, ok: false, goneFor, version: "" });

  // the raw body is exactly what used to be passed in, and must not finish it
  const RAW = "6.6.261001.1\n-d7a2f97960aa340b722767d34d1cbaa24eb0d83f";
  check("the parsed version is not the raw body",
    C.parseFirmwareVersion(RAW).version !== RAW.trim());
  check("the device answering its own version is not 'done'",
    step(reboot, up(C.parseFirmwareVersion(RAW).version)) === "updating");

  // MIPS: up → gone → back
  check("still reachable means still updating",
    step(reboot, up("6.6.261001.1")) === "updating");
  check("one failed read is not a reboot",
    step(reboot, down(1)) === "updating" && step(reboot, down(2)) === "updating");
  check("a run of failures is",
    step(reboot, down(C.UPDATE_DOWN_TICKS)) === "rebooting");
  const gone = { ...reboot, phase: "rebooting" };
  check("back up after being gone is done",
    step(gone, up("6.6.261001.1")) === "done");
  check("a reflash of the same version still completes",
    step(gone, up(reboot.wasVersion)) === "done");

  /* The G8S report of 2026-11-25: the watcher rewrites pywww under the running
     manage.py, nginx answers 500 for several seconds, and that used to count
     as the device going away -- so the next good answer read as "rebooted"
     while the watcher was still applying the configSet and about to reboot.
     An answer with a status is the device saying it is there. */
  const reloading = { reachable: true, ok: false, version: "" };
  check("the web service reloading is not the device going away",
    step(reboot, { ...reloading, goneFor: 0 }) === "updating"
    && step(reboot, { ...reloading, goneFor: 9 }) === "updating");
  check("a 5xx run does not finish an update",
    step({ ...reboot, phase: "rebooting" }, { ...reloading, goneFor: 0 }) === "rebooting");
  /* And the run has to be longer than a MIPS box unpacking an image can go
     without answering, since the reboot itself is gone for a minute or more. */
  check("the long run of silence is what says it rebooted",
    step(reboot, down(C.UPDATE_DOWN_TICKS - 1)) === "updating"
    && C.UPDATE_DOWN_TICKS >= 8);

  // arm64: never goes away, so the version it reports is what finishes it
  const held = { phase: "updating", wasVersion: "7.6.260930.4", holdUntil: T + 5000 };
  check("inside the hold it says rebooting",
    step(held, up("7.6.261001.1")) === "rebooting");
  check("past the hold a new version finishes it",
    C.nextUpdatePhase(held, { ...up("7.6.261001.1"), now: T + 6000 }) === "done");
  check("past the hold the same version does not",
    C.nextUpdatePhase(held, { ...up("7.6.260930.4"), now: T + 6000 }) === "updating");

  check("done is terminal",
    step({ ...reboot, phase: "done" }, down(9)) === "done");
  check("no wait, no phase", C.nextUpdatePhase(null, up("x")) === null);

  // under GRISM Manager: the manager's reading of the node's uptime stands in for the session
  const backUp = { phase: "rebooting", wasVersion: "", holdUntil: 0 };
  check("a pending manager reading keeps the overlay at rebooting",
    step(backUp, { ...up(""), sessionAlive: "pending" }) === "rebooting");
  check("uptime that kept counting = no reboot", C.managedSessionAlive(9740, 9740 + 120, 120) === true);
  check("a stale manager poll within the slack still reads as no reboot", C.managedSessionAlive(9740, 9740 + 100, 120) === true);
  check("uptime from zero again = rebooted", C.managedSessionAlive(9740, 75, 180) === false);
  check("a device that had just booted and rebooted again", C.managedSessionAlive(40, 70, 200) === false);
  check("no reading, no verdict", C.managedSessionAlive(null, 75, 180) === null && C.managedSessionAlive(9740, undefined, 180) === null);
  check("rebooted reads as done", step(backUp, { ...up(""), sessionAlive: false }) === "done");
  check("the proxy's gone header has a known name", C.PROXY_GONE_HEADER === "x-gm-proxy");

  // the poll must hand in a parsed version -- this is the regression itself
  const jsx3 = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  check("the poll parses get_version before comparing",
    /version = parseFirmwareVersion\(await res\.text\(\)\)\.version/.test(jsx3));
  // and must tell an answered status from nothing answering at all
  check("the poll counts an HTTP status as reachable",
    /reachable = true;\s*\n\s*ok = res\.ok;/.test(jsx3));
  check("the poll gives its probe a timeout",
    /get_version"[\s\S]{0,200}AbortSignal\.timeout\(/.test(jsx3));

  /* The device comes back with its sessions emptied (/data is a tmpfs), and
     the 404 that follows used to sign the reader out -- which unmounted the
     settings tab and the overlay with it, so a correct "done" was never seen.
     .150, 2026-11-25: back at 155 s, overlay gone by 174 s. */
  check("a restart hold exists and starts off", C.deviceRestartHold.active === false);
  check("the sign-out watcher honours it",
    /!alive && authRef\.current\.who && !deviceRestartHold\.active/.test(jsx3));
  check("the overlay sets and clears it",
    /deviceRestartHold\.active = !!wait;/.test(jsx3)
    && /return \(\) => \{ deviceRestartHold\.active = false; \};/.test(jsx3));
  /* And a 5xx to the upload itself is pywww being replaced mid-request, not a
     refusal: dropping the hold there left the flow with no overlay at all. */
  check("only a 4xx drops the hold", /if \(!res\.ok && res\.status < 500\)/.test(jsx3));

  /* The session is the proof that it rebooted. A MIPS box unpacking an image
     answers nothing for a spell and then answers again with the configSet, the
     sync and the reboot still ahead of it -- and its session still works,
     because pywww's sessions sit on the /data tmpfs and only a boot empties
     them. Measured on .150 on 2026-11-25: silent from 13 s, answering again at
     20 s, silent again, rebooted at ~90 s, back at 158 s. */
  check("answering again with the session intact is not a finished update",
    step(gone, { ...up("6.6.261001.1"), sessionAlive: true }) === "updating");
  check("answering again with the session gone is",
    step(gone, { ...up("6.6.261001.1"), sessionAlive: false }) === "done");
  check("a probe that cannot tell still finishes it",
    step(gone, { ...up("6.6.261001.1"), sessionAlive: null }) === "done"
    && step(gone, up("6.6.261001.1")) === "done");
  check("the session says nothing while the device has not gone away",
    step(reboot, { ...up("6.6.261001.1"), sessionAlive: false }) === "updating");
  check("a new version finishes it whatever the session says",
    step(gone, { ...up("6.6.261125.1"), sessionAlive: true }) === "done");
  check("the poll probes the session only when it decides something",
    /waitPhase === "rebooting"[\s\S]{0,400}get_current_user/.test(jsx3));
}

group("the HL1's port mode is worded from what the device read");
{
  const one = { supported: true, mode: "1x100G", ports: 1, speed: 100000,
    cage_portm: [{ portm: "P2", protocol: "CAUI_4_C2M", speed: 100000, lanes: 4 }, { portm: "P3", protocol: "INACTIVE", speed: 0, lanes: 0 },
                 { portm: "P4", protocol: "INACTIVE", speed: 0, lanes: 0 }, { portm: "P5", protocol: "INACTIVE", speed: 0, lanes: 0 }] };
  check("one 100G port", C.portModeLabel(one) === "1 × 100G", C.portModeLabel(one));
  const four = { ...one, mode: "4x25G", ports: 4, speed: 25000, cage_portm: ["P2", "P3", "P4", "P5"].map((p) => ({ portm: p, protocol: "25GAUI_C2M", speed: 25000, lanes: 1 })) };
  check("four 25G ports", C.portModeLabel(four) === "4 × 25G", C.portModeLabel(four));
  const mix = { ...one, mode: "custom", cage_portm: [{ portm: "P2", protocol: "25GAUI_C2M", speed: 25000, lanes: 1 }, { portm: "P3", protocol: "INACTIVE", speed: 0 },
                                                       { portm: "P4", protocol: "LAUI_2_C2M", speed: 50000, lanes: 2 }, { portm: "P5", protocol: "INACTIVE", speed: 0 }] };
  check("a mix the guide has no name for lists the lanes", C.portModeLabel(mix) === "P2 25G · P4 50G", C.portModeLabel(mix));
  check("an unsupported board words to nothing", C.portModeLabel({ supported: false }) === "" && C.portModeLabel(null) === "");
  check("lane speeds: 100000 -> 100G, 25000 -> 25G, 0 -> dash", C.laneSpeedLabel(100000) === "100G" && C.laneSpeedLabel(25000) === "25G" && C.laneSpeedLabel(0) === "—");
  const jsx4 = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  check("the interfaces section asks the device for it and shows the card", /get_port_mode/.test(jsx4) && /id="sec-portmode"/.test(jsx4));
  check("the card says the change is still made at the console", /set\.portModeHow/.test(jsx4));
  check("the lane column is the cage's lane number with the firmware name as a note, and the GRISM port has a column", /set\.portModeLaneN/.test(jsx4) && /set\.portModePort/.test(jsx4));
  check("the mode is changed only where the device says it can write, behind a confirm, then the page holds for the reboot",
    /portMode\.writable \?/.test(jsx4) && /setConfirm\(\{ kind: "portMode" \}\)/.test(jsx4) && /set_port_mode/.test(jsx4)
    && /setWait\(\{ title: tr\("set\.portModeApplying"\)/.test(jsx4));
  // the FEC goes with the mode: what the card would write for a pick
  const dev = { ...four, fec: "0", modes: [{ mode: "1x100G", fec: "0", fecs: ["0", "2"] }, { mode: "4x25G", fec: "0", fecs: ["0", "1", "2"] },
                                              { mode: "4x50G", fec: "2", fecs: ["2"] }, { mode: "4x10G", fec: "0", fecs: ["0", "1"] }] };
  let w = C.portModeTarget(dev, "", "");
  check("nothing picked: the current mode and FEC, nothing to apply", w.mode === "4x25G" && w.fec === "0" && !w.changed && w.label === "" && w.fecs.length === 3);
  w = C.portModeTarget(dev, "", "2");
  check("the FEC alone: a change, named on both sides", w.changed && w.mode === "4x25G" && w.fec === "2" && w.label === "4 × 25G · FEC none → 4 × 25G · FEC RS-FEC", w.label);
  w = C.portModeTarget(dev, "4x50G", "");
  check("a PAM4 mode picked: its only FEC comes with it", w.changed && w.fec === "2" && w.fecs.length === 1 && w.label === "4 × 25G · FEC none → 4 × 50G · FEC RS-FEC", w.label);
  w = C.portModeTarget(dev, "4x10G", "2");
  check("a FEC the picked mode cannot run falls back to its default", w.fec === "0" && w.label === "4 × 25G → 4 × 10G", w.label);
  w = C.portModeTarget({ ...dev, fec: "2" }, "1x100G", "");
  check("a mode picked while RS-FEC runs: the new mode's default, FEC said since it changes", w.fec === "0" && w.label === "4 × 25G · FEC RS-FEC → 1 × 100G · FEC none", w.label);
  check("no target off an unsupported board", C.portModeTarget({ supported: false }, "4x25G", "") === null);
  check("the card offers the FEC the picked mode can run and posts it with the mode",
    /id="sec-portmode-fec"/.test(jsx4) && /pmWant\.fecs\.map/.test(jsx4) && /body: JSON\.stringify\(\{ mode: want\.mode, fec: want\.fec \}\)/.test(jsx4)
    && /set\.portModeFecConfirmBody/.test(jsx4));
}

group("every port picker names its ports");
/* P0..P11 are told apart by what the operator called them and by nothing else,
   so a list that offers a port to pick has to carry its description. Eight of
   them did not -- deduplication, SD-WAN correlation, heartbeat send/receive,
   the five logging source ports, the logging scope, the filter port condition,
   and the simulator's ingress and inline pair -- while the chain, inputs,
   outputs, actions and capture pages all did. */
{
  const descs = { P4: "uplink", P5: "" };
  check("a named port reads with its name", C.ifacePortLabel("P4", descs) === "P4 — uplink");
  check("an unnamed one is just the port", C.ifacePortLabel("P5", descs) === "P5"
    && C.ifacePortLabel("P9", descs) === "P9");
  check("no descriptions at all is still fine",
    C.ifacePortLabel("P1") === "P1" && C.ifacePortLabel("P1", {}) === "P1");
  check("whitespace is not a description", C.ifacePortLabel("P2", { P2: "   " }) === "P2");

  const cfg = { interfaces: [
    { type: "ETH", ports: [{ name: "P0", description: "wan" }, { name: "P1", description: "" }] },
    { type: "LOOP", ports: [{ name: "P9", description: "loopback" }] },
  ] };
  check("descriptions come off the config body",
    JSON.stringify(C.portDescriptions(cfg)) === JSON.stringify({ P0: "wan", P9: "loopback" }));
  check("LOOP ports are described too", C.portDescriptions(cfg).P9 === "loopback");
  check("a LOOP port nobody described is called LOOP, no other port is", JSON.stringify(C.portDescriptions({ interfaces: [
    { type: "LOOP", ports: [{ name: "P4", description: "" }, { name: "P5" }] }, { type: "ETH", ports: [{ name: "P0", description: "  " }] }] })) === JSON.stringify({ P4: "LOOP", P5: "LOOP" }));
  check("an empty or absent config gives an empty map",
    Object.keys(C.portDescriptions(null)).length === 0
    && Object.keys(C.portDescriptions({})).length === 0);

  /* The regression itself: a picker built from a port list has to pass the
     descriptions on. Checked against the source because it is a wiring
     mistake, not a logic one -- it type-checks and renders perfectly. */
  const jsx2 = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  const bare = [];
  for (const m of jsx2.matchAll(/<PortSelect\b[^>]*>/g)) {
    if (!/\bdescs=/.test(m[0])) bare.push("PortSelect");
  }
  for (const m of jsx2.matchAll(/<InterfacePicker\b[^>]*>/g)) {
    if (!/\bdescs=/.test(m[0])) bare.push("InterfacePicker");
  }
  if (bare.length) console.log("    pickers with no descriptions:", bare.join(", "));
  check("every PortSelect and InterfacePicker is given descriptions", bare.length === 0);
  // the two CheckAccordions over ports, and the three <option> lists over them
  check("the port CheckAccordions carry a sub",
    (jsx2.match(/items=\{ports\.map\(\(n\) => \(\{ id: n, b: n, sub: portDescs/g) ?? []).length === 2);
  check("the port option lists go through ifacePortLabel",
    (jsx2.match(/<option key=\{p[n]?\} value=\{p[n]?\}>\{ifacePortLabel\(/g) ?? []).length === 4);
}

group("internal accounts");
// the device's own account, taken straight from its /list_user answer
check("sha256Hex matches the device's hash for packetx",
  (await C.sha256Hex("packetx")) === "5ba7ad93c78984d6afe97b5e053865165019fd10e1faaec2e5831731ded3a30c");
check("sha256Hex is lowercase hex of the right length",
  /^[0-9a-f]{64}$/.test(await C.sha256Hex("anything")));
check("sha256Hex of the empty string is the known digest",
  (await C.sha256Hex("")) === "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");

// GET /list_user answers with pairs: {"user_list":[["packetx","admin"], ...]}
{
  const real = '{"user_list":[["packetx","admin"],["guest","view"],["heartbeat","admin"]]}';
  const u = C.parseUserList(real);
  check("parses the device's real payload", u.length === 3 && u[0].name === "packetx" && u[0].role === "admin");
  check("accepts an already-parsed object", C.parseUserList(JSON.parse(real)).length === 3);
  check("drops malformed rows rather than rendering undefined",
    C.parseUserList('{"user_list":[["ok","admin"],[],["",""],null,["fine"]]}')
      .every((x) => typeof x.name === "string" && x.name && typeof x.role === "string"));
  check("survives junk", C.parseUserList("not json").length === 0 && C.parseUserList({}).length === 0);
}

// Changing your own password ends the session on the device, so the reply can be
// a success or an Unauthorized for the same outcome. Both mean it worked.
for (const lang of ["en", "zh-TW"])
  check(`${lang} says the password change signs you out`, !!I18N[lang]["set.acctChangedSignOut"]);

check("packetx is the account the device refuses to delete", C.UNDELETABLE_USER === "packetx");

{
  const have = [{ name: "packetx", role: "admin" }];
  check("a new account needs a name", !!C.newUserProblem("", "p", "p", have));
  check("a new account needs a password", !!C.newUserProblem("bob", "", "", have));
  check("passwords must match", !!C.newUserProblem("bob", "a", "b", have));
  check("duplicate names are refused, case-insensitively", !!C.newUserProblem("PacketX", "a", "a", have));
  check("odd characters are refused", !!C.newUserProblem("bob smith", "a", "a", have));
  check("a good account passes", C.newUserProblem("bob.smith-1_x", "a", "a", have) === null);
}
{
  const me = "guest";
  check("changing a password needs the current one", !!C.changePasswordProblem("", "new", "new", me));
  check("and a new one", !!C.changePasswordProblem("old", "", "", me));
  check("which must be confirmed", !!C.changePasswordProblem("old", "a", "b", me));
  check("and must actually differ", !!C.changePasswordProblem("same", "same", "same", me));
  check("a good change passes", C.changePasswordProblem("old", "new", "new", me) === null);
  // The X-PacketX-Username cookie is HttpOnly, so document.cookie never sees it.
  // Reading it there and defaulting to packetx aimed every password change at
  // that account instead of the user's own. Without a name, refuse outright.
  for (const bad of [undefined, null, "", "   "])
    check(`no account name (${JSON.stringify(bad)}) blocks the change`,
      !!C.changePasswordProblem("old", "new", "new", bad));
}
// with RADIUS or TACACS+ on, these accounts are only a fallback - the UI says so
check("no note when only internal auth is used", C.internalAccountsNoteKey({}) === null);
// One wording whichever is on: naming the server, and a separate "both" variant,
// read as though internal and remote accounts worked side by side.
for (const on of [{ radiusLogin: true }, { tacacsLogin: true }, { radiusLogin: true, tacacsLogin: true }])
  check(`remote auth ${JSON.stringify(on)} gets the single note`,
    C.internalAccountsNoteKey(on) === "set.acctFallbackOnly");
for (const lang of ["en", "zh-TW"]) {
  for (const k of ["set.acctFallbackOnly", "set.acctSignIn"]) check(`${lang} has ${k}`, !!I18N[lang][k]);
  for (const k of ["set.acctFallbackRadius", "set.acctFallbackTacacs", "set.acctFallbackBoth"])
    check(`${lang} no longer carries ${k}`, !I18N[lang][k]);
}
// The device answers an unauthenticated account request with 404, not 401. That
// was once read as "this firmware has no account management", which turned a
// lapsed session into a message saying the feature did not exist.
check("404 means sign in again, not unsupported", C.accountsErrorKey(404) === "set.acctSignIn");
check("401 likewise", C.accountsErrorKey(401) === "set.acctSignIn");
check("other statuses report themselves", C.accountsErrorKey(500) === null && C.accountsErrorKey(503) === null);
for (const lang of ["en", "zh-TW"])
  check(`${lang} no longer claims the feature is unsupported`, !I18N[lang]["set.acctUnsupported"]);

group("system status");
{
  const s = { uname: "Linux GRISM-HL1 5.15.72-mb5500-release-v1.1.2 #1 SMP PREEMPT Wed Aug 5 03:09:28 UTC 2026 aarch64",
    uptime_s: 77251, cpu_usage: [10.76, 8.0, 15.38, 15.38, 6.38, 10.2, 10.42, 12.0, 8.33],
    mem_usage: [16420288, 3300032],
    disk_usage: [["/dev/root", "/", 59340724, 1885284, 54408632, "4%%"]],
    process: [["grism-core", 896, 4, "S", "3.0g", "20.0"], ["grism-other", 830, 0, "S", "3.0g", "0.0"]],
    Rpsu: [{ Index: 1, Present: true, Powered: true }, { Index: 2, Present: false, Powered: false }],
    Fan: [{ Index: 1, Rear: false, Fault: false, Speed: 5000 }],
    Temperature: { "Overheat": "N/A", "CPU: SoC Remote": "61.88 C" } };
  const info = C.summarizeStatus(s);
  check("host parsed from uname", info.u.host === "GRISM-HL1");
  check("arch parsed from uname", info.u.arch === "aarch64");
  check("the cores without the average before them", info.cpu.length === 8 && info.cpu[0] === 8.0);
  check("cpu average as the device gives it", info.cpuOverall === 10.76);
  check("memory used = total - free", info.memUsed === 16420288 - 3300032);
  check("memory free kept", info.memFree === 3300032);
  check("memory percentage from used", info.memPct === 80);
  check("memory humanised", C.fmtKB(info.memTotal) === "15.7 GB");
  check("process core exposed", info.procs[0].core === 4);
  check("disk %% cleaned to %", info.disks[0].pctText === "4%");
  check("processes sorted by cpu", info.procs[0].cpu === 20);
  check("PSUs parsed", info.psus.length === 2 && info.psus[0].Powered === true);
  check("fan parsed", info.fans[0].Speed === 5000 && info.fans[0].Fault === false);
  check("named temperatures", info.temps.length === 2);
  check("uptime from seconds", info.uptime === "21h 27m 31s");
  check("null status yields null", C.summarizeStatus(null) === null);
  check("uptime under a minute", C.fmtUptime(45) === "45s");
  check("uptime across days", C.fmtUptime(90061) === "1d 1h 1m 1s");
  check("uptime across years", C.fmtUptime(31626061).startsWith("1y"));
  check("uptime zero", C.fmtUptime(0) === "0s");
}

/* ---------- system / packet / service settings ---------- */
group("settings builders");
{
  const t = C.buildArgsConfigSet({ timeServer: "216.239.35.0", timeServer2: "" });
  check("args wrapper", t.includes('<configSet reboot="no">') && t.includes("<args>"));
  check("time servers written", t.includes("<timeServer>216.239.35.0</timeServer>"));
  check("empty value still written", t.includes("<timeServer2></timeServer2>"));
  check("booleans become True/False", C.buildArgsConfigSet({ deduplication: true }).includes("<deduplication>True</deduplication>"));
  check("false booleans too", C.buildArgsConfigSet({ deduplication: false }).includes("<deduplication>False</deduplication>"));
  check("values escaped", C.buildArgsConfigSet({ resolveNameServer: "a&b" }).includes("a&amp;b"));
  const fr = C.buildArgsConfigSet({ ipFragmentCorrelation: true, tcpSegmentDataReassemble: false, quicInitialReassemble: true, sctpDataChunkReconstruct: true });
  check("all four reassembly flags", fr.includes("<ipFragmentCorrelation>True") && fr.includes("<tcpSegmentDataReassemble>False")
    && fr.includes("<quicInitialReassemble>True") && fr.includes("<sctpDataChunkReconstruct>True"));

  // quicInitialReassemble is plumbed exactly like tcpSegmentDataReassemble: read
  // out of get_config's <args> by PKT_ARGS, drawn as a row on the reassembly card,
  // and carried by the card's Apply button. A key missing from any one of the
  // three gives a checkbox that shows but never submits (or never loads), so
  // scan the source for all of them.
  {
    const jsx = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
    const pktArgs = jsx.match(/const PKT_ARGS = \[[^\]]*\]/);
    check("PKT_ARGS carries quicInitialReassemble", !!pktArgs && pktArgs[0].includes('"quicInitialReassemble"'));
    check("reassembly card draws the QUIC row after the TCP one",
      jsx.includes('["tcpSegmentDataReassemble", "set.tcpSeg"], ["quicInitialReassemble", "set.quicInit"]'));
    const applyLists = jsx.match(/\[("ipFragmentCorrelation", "tcpSegmentDataReassemble"[^\]]*)\]/g) ?? [];
    check("the card's Apply button dirties and confirms on the QUIC key",
      applyLists.length === 2 && applyLists.every((l) => l.includes('"quicInitialReassemble"')));
    check("the QUIC row's label and note exist in both languages", ["en", "zh-TW"].every((l) =>
      !!I18N[l]["set.quicInit"] && !!I18N[l]["set.quicInitNote"]));
  }

  // The matched-log options (2.325.0; 2.324.0 had them as a packet-processing
  // card) live in the Logging page's syslog card, once under the matched
  // collectors and only while one exists -- adding a matched collector brings
  // them out -- and ride on the card's Apply as an <args> configSet of their own.
  {
    const jsx = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
    check("no matched-log card on the packet-processing page", !jsx.includes('keys: ["matchedLogDedup", "matchedLogInterval", "matchedLogBlocked"]')
      && !(jsx.match(/const PKT_ARGS = \[[^\]]*\]/)?.[0] ?? "").includes("matchedLog"));
    check("the block waits for a matched collector", jsx.includes('shown(lg.syslog.targets).some(({ x }) => x.type === "matched")'));
    check("one block, not one per collector", (jsx.match(/set\.lgMatchedOpts/g) ?? []).length === 1);
    check("the logging Apply sends the matched-log args too", (jsx.match(/loggingConfigSets\(lg, lgBase\)/g) ?? []).length === 2);
    const p = C.parseLogging({ log: {}, args: {} }).matched;
    check("absent keys read as the engine's defaults (dedup on, blocked off, no interval)", p.dedup === true && p.blocked === false && p.interval === "");
    const q = C.parseLogging({ log: {}, args: { matchedLogDedup: false, matchedLogInterval: 120, matchedLogBlocked: true } }).matched;
    check("the keys are read", q.dedup === false && q.interval === "120" && q.blocked === true);
    const a = C.buildMatchedLogArgsConfigSet({ dedup: false, interval: "", blocked: true });
    check("an empty interval is not sent", a.includes("<matchedLogDedup>False</matchedLogDedup>") && a.includes("<matchedLogBlocked>True</matchedLogBlocked>")
      && !a.includes("matchedLogInterval"));
    check("a given interval is", C.buildMatchedLogArgsConfigSet({ dedup: true, interval: "120", blocked: false }).includes("<matchedLogInterval>120</matchedLogInterval>"));
    const base = C.parseLogging({ log: {}, args: {} });
    check("the args configSet goes only when the options changed",
      C.loggingConfigSets(base, base).length === 1 && C.loggingConfigSets({ ...base, matched: { ...base.matched, blocked: true } }, base).length === 2);
    check("a bad interval is a problem, a good or empty one is not",
      C.loggingProblems({ ...base, matched: { ...base.matched, interval: "0" } }).some((x) => /interval/.test(x.msg))
      && C.loggingProblems({ ...base, matched: { ...base.matched, interval: "120" } }).length === 0 && C.loggingProblems(base).length === 0);
    check("labels in both languages", ["en", "zh-TW"].every((l) =>
      ["set.lgMatchedOpts", "set.mlogDedupOn", "set.mlogInterval", "set.mlogIntervalBad", "set.mlogBlockedOn", "set.mlogBlockedNote"].every((k) => !!I18N[l][k])));
  }

  // SNMPv3 users (2.326.0): the device never hands a password out, so an empty
  // field keeps the user's current one -- unless the row is new or renamed --
  // and the body carries a password only where one was typed. The rules match
  // pywww's snmpv3.py.
  {
    const p = C.parseSnmpV3({ users: [
      { name: "packetxsnmp-r", access: "ro", level: "auth", auth: "SHA", priv: "DES", auth_set: true, priv_set: true },
      { name: "packetxsnmp-w", access: "rw", level: "auth", auth: "SHA", priv: "DES", auth_set: true, priv_set: true }],
      kept: false, max: 8, min_password: 8 });
    check("v3: rows parsed with empty password fields", p.users.length === 2 && p.users.every((u) => u.authPass === "" && u.privPass === "" && u.authSet));
    check("v3: the shipped users unsaved are flagged", C.snmpV3OnDefaults(p) && !C.snmpV3OnDefaults({ ...p, kept: true }));
    check("v3: the device's list as it is has no problem, and read-only users alone no change", C.snmpV3Problems(p.users).length === 0
      && !C.snmpV3Changed([p.users[0]], [p.users[0]]));
    const n = { ...C.mkSnmpV3User(), name: "nms" };
    check("v3: a new row starts read-only and encrypted", n.access === "ro" && n.level === "priv" && n.priv === "AES");
    check("v3: a new row needs both passwords", C.snmpV3Problems([n]).map((x) => x.key).join() === "snmp.v3NeedAuthPass,snmp.v3NeedPrivPass");
    check("v3: a renamed row is a new user", C.snmpV3Problems([{ ...p.users[0], name: "other" }]).length === 2);
    check("v3: short, blank, quote, backslash and # passwords refused", ["short1", "has space1", 'quo"te123', "back\\slash", "hash#1234"].every((pw) =>
      C.snmpV3Problems([{ ...n, authPass: pw, privPass: "Abcdefgh9" }]).some((x) => x.key === "snmp.v3BadPass")));
    check("v3: a good pair passes", C.snmpV3Problems([{ ...n, authPass: "Ab!$%&()*+", privPass: "Abcdefgh9" }]).length === 0);
    check("v3: priv level without a protocol is refused", C.snmpV3Problems([{ ...p.users[0], level: "priv", priv: "" }]).some((x) => x.key === "snmp.v3PrivNeeded"));
    check("v3: names checked and not twice", C.snmpV3Problems([{ ...n, name: "a b", authPass: "Abcdefgh1", privPass: "Abcdefgh2" }]).some((x) => x.key === "snmp.v3BadName")
      && C.snmpV3Problems([p.users[0], { ...p.users[1], name: "packetxsnmp-r" }]).some((x) => x.key === "snmp.v3Twice"));
    check("v3: more than max refused", C.snmpV3Problems(Array.from({ length: 9 }, (_, i) => ({ ...p.users[0], name: "u" + i, orig: "u" + i })), 8).some((x) => x.key === "snmp.v3TooMany"));
    const body = C.buildSnmpV3Body([p.users[0], { ...n, authPass: "Abcdefgh1", privPass: "Abcdefgh2" }, { ...p.users[1], priv: "" }]);
    check("v3: the body carries a password only where typed", !("auth_pass" in body.users[0]) && body.users[1].auth_pass === "Abcdefgh1"
      && body.users[1].priv_pass === "Abcdefgh2" && body.users[2].priv === "" && !("priv_pass" in body.users[2]));
    check("v3: every user is saved read-only (write access is off)", C.buildSnmpV3Body([p.users[1]]).users[0].access === "ro");
    check("v3: a read-write user left on the box counts as a change to save", C.snmpV3Changed([p.users[1]], [p.users[1]])
      && !C.snmpV3Changed([p.users[0]], [p.users[0]]));
    check("v3: the page offers no read-write choice", !readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8").includes('<option value="rw">'));
    check("v3: the list call is config level, the set call too", C.minPrivForRequest("/grism/get_snmp_v3_users") === C.PRIV.CONFIG
      && C.minPrivForRequest("/grism/set_snmp_v3_users", "POST") === C.PRIV.CONFIG);
    const jsx = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
    check("v3: the table sits in the SNMP card and confirms before saving", jsx.includes('id="sec-snmpv3"') && jsx.includes('setConfirm({ kind: "snmpV3" })')
      && jsx.includes('if (k === "snmpV3") { saveV3(); return; }'));
    check("v3: every label in both languages", ["en", "zh-TW"].every((l) => ["snmp.v3Title", "snmp.v3Note", "snmp.v3Defaults", "snmp.v3RwWarn",
      "snmp.v3None", "snmp.v3Name", "snmp.v3Access", "snmp.v3Level", "snmp.v3Auth", "snmp.v3AuthPass", "snmp.v3Priv", "snmp.v3PrivPass",
      "snmp.v3Ro", "snmp.v3Rw", "snmp.v3LevelAuth", "snmp.v3LevelPriv", "snmp.v3Keep", "snmp.v3Required", "snmp.v3PrivNone", "snmp.v3Remove",
      "snmp.v3Add", "snmp.v3Saved", "snmp.v3Rules", "snmp.v3TooMany", "snmp.v3BadName", "snmp.v3Twice", "snmp.v3PrivNeeded", "snmp.v3BadPass",
      "snmp.v3NeedAuthPass", "snmp.v3NeedPrivPass", "set.snmpV3Title", "set.snmpV3Body", "snmp.v3RwToRo"].every((k) => !!I18N[l][k])));
  }

  const tun = C.buildInTunnelsConfigSet({ GTP: false, GRE: true, VXLAN: false });
  check("in-tunnels nested under filters", tun.includes("<filters>") && tun.includes("<in-tunnels>"));
  check("tunnel flags written", tun.includes("<GTP>False</GTP>") && tun.includes("<GRE>True</GRE>"));

  const cfg = { services: [{ name: "sshd", description: "SSHD Service", enable: true },
    { name: "lldpd", description: "LLDPD Service", enable: false }] };
  const svc = C.parseServices(cfg);
  check("services parsed", svc.length === 2 && svc[0].name === "sshd");
  // internal daemons are not offered as toggles
  const withHidden = C.parseServices({ services: [{ name: "grism" }, { name: "bsem_wd_feed" },
    { name: "telnetd" }, { name: "sshd" }, { name: "ftpd" },
    { name: "packetx_trap_dispatcher" }, { name: "statistics_backup" }] });
  check("internal services hidden", withHidden.map((x) => x.name).join() === "grism,sshd,packetx_trap_dispatcher");
  check("service enable read", svc[0].enable === true && svc[1].enable === false);
  check("description read", svc[0].description === "SSHD Service");
  const toggled = svc.map((x) => x.name === "lldpd" ? { ...x, enable: true } : x);
  check("toggled service detected", C.changedServices(svc, toggled).map((x) => x.name).join() === "lldpd");
  check("no toggles means nothing to send", C.changedServices(svc, svc).length === 0);
  {
    // grism_syslogd's card: the new key name, the old one, and a device without the service
    const nu = C.parseSyslogd({ services: [{ name: "grism_syslogd", enable: false, port: 5144, fortinet_5t_block_filter_id: 10000, fortinet_5t_block_live_seconds: 10 }] });
    const old = C.parseSyslogd({ services: [{ name: "grism_syslogd", enable: true, port: 5145, trend_micro_5t_block_filter_id: 7001, trend_micro_5t_block_live_seconds: 7 }] });
    check("syslogd: the entry is read with either key name", nu.enable === false && nu.port === "5144" && nu.filterId === "10000" && nu.live === "10"
      && nu.filterKey === "fortinet_5t_block_filter_id" && nu.liveKey === "fortinet_5t_block_live_seconds"
      && old.enable === true && old.filterId === "7001" && old.live === "7" && old.liveKey === "trend_micro_5t_block_live_seconds"
      && old.filterKey === "trend_micro_5t_block_filter_id" && C.parseSyslogd({ services: [{ name: "sshd" }] }) === null);
    const xml = C.buildSyslogdConfigSet({ ...old, enable: false, port: "5146", filterId: "7002", live: "15" });
    check("syslogd: the configSet carries enable, port, the id and the hold time under the keys the device has",
      xml.includes('<find name="grism_syslogd"><enable>False</enable><port>5146</port><trend_micro_5t_block_filter_id>7002</trend_micro_5t_block_filter_id><trend_micro_5t_block_live_seconds>15</trend_micro_5t_block_live_seconds></find>'));
    check("syslogd: an unknown key name falls back to the new one",
      C.buildSyslogdConfigSet({ enable: true, port: 5144, filterId: 1, live: 10, filterKey: "x", liveKey: "y" }).includes("<fortinet_5t_block_filter_id>1</fortinet_5t_block_filter_id><fortinet_5t_block_live_seconds>10</fortinet_5t_block_live_seconds>"));
    check("syslogd: problems", C.syslogdProblems({ port: "5144", filterId: "10000", live: "10" }).length === 0
      && C.syslogdProblems({ port: "0", filterId: "10000", live: "10" }).join() === "port" && C.syslogdProblems({ port: "70000", filterId: "x", live: "10" }).join() === "port,filterId"
      && C.syslogdProblems({ port: "5144", filterId: "0", live: "10" }).join() === "filterId"
      && C.syslogdProblems({ port: "5144", filterId: "1", live: "0" }).join() === "live" && C.syslogdProblems({ port: "5144", filterId: "1", live: "90000" }).join() === "live");
    check("syslogd: a change is enable, port, id or hold time", !C.syslogdChanged(nu, { ...nu }) && C.syslogdChanged(nu, { ...nu, enable: true })
      && C.syslogdChanged(nu, { ...nu, port: "5145" }) && C.syslogdChanged(nu, { ...nu, filterId: "7001" }) && C.syslogdChanged(nu, { ...nu, live: "20" })
      && !C.syslogdChanged(null, nu));
    // the Blocked page's search and paging
    const rows = Array.from({ length: 45 }, (_, i) => ({ filterId: i < 40 ? 7002 : 7003, sip: `10.0.${Math.floor(i / 10)}.${i}`, sport: 1000 + i,
      dip: i % 2 ? "17.248.223.14" : "8.8.8.8", dport: i % 2 ? 443 : 53, proto: i % 2 ? 6 : 17, left: i % 10 }));
    check("blocked: the search matches address, ip:port, port, protocol and filter",
      C.filterTuple5Rows(rows, "").length === 45 && C.filterTuple5Rows(rows, "17.248").length === 22 && C.filterTuple5Rows(rows, "8.8.8.8:53").length === 23
      && C.filterTuple5Rows(rows, "udp").length === 23 && C.filterTuple5Rows(rows, "F7003").length === 5 && C.filterTuple5Rows(rows, " 7003 ").length === 5
      && C.filterTuple5Rows(rows, "1044").length === 1 && C.filterTuple5Rows(rows, "nothing").length === 0);
    const p1 = C.pageSlice(rows, 1, 20), p3 = C.pageSlice(rows, 3, 20), p9 = C.pageSlice(rows, 9, 20), p0 = C.pageSlice([], 2, 20);
    check("blocked: twenty a page, the page clamped to what there is",
      p1.pages === 3 && p1.rows.length === 20 && p1.total === 45 && p3.rows.length === 5 && p3.page === 3 && p9.page === 3 && p0.pages === 1 && p0.page === 1 && p0.rows.length === 0);
    // the engine's live 5-tuple tables, as get.tuple5live writes them (spaces after some commas included)
    const live = C.parseTuple5Live(JSON.parse('{"ts":1795756150183,"tuple5live":[{"filter_id":7001, "tuple5":[["10.10.78.224",63763,"17.248.223.14",443, 6, 13],["1.1.1.1",1,"2.2.2.2",2, 17, 4],["3.3.3.3",3,"4.4.4.4",4, 6, 0]]},{"filter_id":7002, "tuple5":[]}]}'));
    check("tuple5live: tables and rows, the soonest to go first, an entry at 0 s left out", live.tables.length === 2 && live.tables[1].rows.length === 0
      && live.rows.length === 2 && live.rows[0].sip === "1.1.1.1" && live.rows[0].left === 4 && live.rows[1].proto === 6 && live.rows[1].filterId === 7001
      && live.rows[1].dport === 443 && live.ts === 1795756150183 && live.tables[0].rows.length === 2);
    check("tuple5live: no table at all, and a bad payload", C.parseTuple5Live({ ts: 1, tuple5live: [] }).tables.length === 0
      && C.parseTuple5Live(null).rows.length === 0 && C.parseTuple5Live({ tuple5live: [{ filter_id: "x" }, { filter_id: 5, tuple5: [["a"]] }] }).rows.length === 0);
    // the table's size, fill and replacements (engines 2.11.52 / 2.9.62), and the advice they call for
    const sized = C.parseTuple5Live({ tuple5live: [{ filter_id: 7002, size: 1024, used: 1024, replaced: 2345, replaced_ago: 12, tuple5: [] },
      { filter_id: 7003, size: 1024, used: 950, replaced: 0, replaced_ago: -1, tuple5: [] }, { filter_id: 7004, size: 1024, used: 10, replaced: 3, replaced_ago: 9000, tuple5: [] }] }).tables;
    check("tuple5live: size, used and replacements are read; an older engine gives 0 / null",
      sized[0].size === 1024 && sized[0].used === 1024 && sized[0].replaced === 2345 && sized[0].replacedAgo === 12 && sized[1].replacedAgo === null
      && live.tables[0].size === 0 && live.tables[0].replacedAgo === null);
    check("tuple5live: full and replacing -> advice; nine tenths full -> nearly full; an old replacement alone -> nothing",
      C.tuple5TableIssue(sized[0]) === "replacing" && C.tuple5TableIssue(sized[1]) === "nearly-full" && C.tuple5TableIssue(sized[2]) === null
      && C.tuple5TableIssue(live.tables[0]) === null && C.tuple5TableIssue(null) === null);
  }
  const sx = C.buildServicesConfigSet([{ name: "lldpd", enable: true }]);
  check("service targeted by name", sx.includes('<find name="lldpd">'));
  check("service enable written", sx.includes("<enable>True</enable>"));

  const zones = C.parseTimezones({ timezone: [{ None: 0 }, { "Africa/Abidjan": 0 }, { "Asia/Taipei": 0 }] });
  check("timezones flattened", zones.length === 3 && zones[2] === "Asia/Taipei");
  check("missing timezone payload tolerated", C.parseTimezones(undefined).length === 0);
  // the entry flagged with 1 is the zone in use
  const tzp = { timezone: [{ None: 0 }, { "Africa/Abidjan": 0 }, { "Asia/Taipei": 1 }] };
  check("active timezone detected", C.currentTimezone(tzp) === "Asia/Taipei");
  check("list still holds every zone", C.parseTimezones(tzp).length === 3);
  check("nothing flagged yields empty", C.currentTimezone({ timezone: [{ None: 0 }] }) === "");
  check("missing payload yields empty", C.currentTimezone(undefined) === "");
}

group("xml highlighting");
{
  const src = '<find name="P8"><enable>True</enable></find>';
  const toks = C.tokenizeXml(src);
  check("tokens reconstruct the input exactly", toks.map((t) => t.text).join("") === src);
  check("tag names identified", toks.some((t) => t.type === "tag" && t.text === "find"));
  check("attribute names identified", toks.some((t) => t.type === "attr" && t.text === "name"));
  check("attribute values identified", toks.some((t) => t.type === "value" && t.text === '"P8"'));
  check("element text identified", toks.some((t) => t.type === "text" && t.text === "True"));
  const c2 = C.tokenizeXml("<!-- note --><a/>");
  check("comments identified", c2.some((t) => t.type === "comment" && t.text === "<!-- note -->"));
  check("self-closing tags handled", c2.map((t) => t.text).join("") === "<!-- note --><a/>");
  check("empty input yields nothing", C.tokenizeXml("").length === 0);
  const big = C.tokenizeXml('<configSet reboot="no">\n  <args><a>1</a></args>\n</configSet>');
  check("whitespace preserved", big.map((t) => t.text).join("").includes("\n  "));
}

/* ---------- traffic generator defaults ---------- */
group("traffic generator defaults");
{
  const macs = { port_mac: [[0, "40:60:5a:02:df:66", "P0"], [1, "40:60:5a:02:df:67", "P1"],
    [2, "40:60:5a:02:df:68", "P2"]],
    management_port_mac: [[0, "40:60:5a:02:df:62", "M0"]] };
  const parsed = C.parsePortMacs(macs);
  check("port macs parsed", parsed.length === 3 && parsed[0].port === "P0");
  check("management macs are not included", !parsed.some((r) => r.port.startsWith("M")));
  const d = C.trafficGenDefaults(macs);
  check("packet size default", d.packet_size === "512");
  check("payload default", d.payload_text === "packetx");
  check("first two macs used", d.src_mac === "40:60:5a:02:df:66" && d.dest_mac === "40:60:5a:02:df:67");
  check("ip defaults", d.src_ip === "10.0.1.99" && d.dest_ip === "10.0.1.100");
  check("port defaults", d.src_port === "5000" && d.dest_port === "5001");
  check("macs omitted when unavailable", C.trafficGenDefaults(undefined).src_mac === undefined);
  check("defaults still usable without macs", C.trafficGenDefaults({}).packet_size === "512");
  check("every default names a real field",
    Object.keys(d).every((k) => C.INPUT_FIELD_INDEX[k] || k === "protocol"));
}

/* ---------- output and filter labels ---------- */
group("xml validation");
{
  check("well-formed xml passes", C.xmlError('<configSet reboot="no"><args><a>1</a></args></configSet>') === "");
  check("self-closing tags pass", C.xmlError("<a><b/></a>") === "");
  check("empty input is reported", /empty/.test(C.xmlError("")));
  check("whitespace-only input is reported", /empty/.test(C.xmlError("   \n  ")));
  check("text that isn't xml is reported", /start with/.test(C.xmlError("plain text")));
  check("mismatched tags are reported", C.xmlError("<a><b></a>") !== "");
  check("unclosed tags are reported", C.xmlError("<a><b/>") !== "");
  check("a valid document formats cleanly",
    C.formatXml("<a><b/></a>") === "<a>\n  <b/>\n</a>" && C.xmlError("<a><b/></a>") === "");
}

group("grism document validation");
{
  const good = '<run><output id="1"><port>P1</port></output><chain><in>P0</in><out>O1</out></chain></run>';
  check("a valid run has no problems", C.grismXmlProblems(good).length === 0);
  check("a non-run document is reported", C.grismXmlProblems("<notrun/>").some((p) => /run/.test(p.msg)));
  check("unparseable input is reported", C.grismXmlProblems("<a><b></a>").length > 0);
  check("problems carry a scope", C.grismXmlProblems("<notrun/>")[0].scope !== undefined);
  check("an empty run is accepted", C.grismXmlProblems("<run></run>").length === 0);
  check("malformed xml is reported before any document checks",
    C.grismXmlProblems("<run><chain>").length > 0);
}

group("labels");
{
  check("custom output shows name and port", C.outputLabel({ id: 1, name: "to IDS", port: "P4" }) === "to IDS · P4");
  check("unnamed output falls back to its port", C.outputLabel({ id: 1, port: "P4" }) === "P4");
  check("alt is used when there is no name", C.outputLabel({ id: 1, alt: "mirror", port: "P2" }) === "mirror · P2");
  check("a nameless portless output yields nothing", C.outputLabel({ id: 1 }) === "");
  check("storage outputs read the same way", C.outputLabel({ id: 777, name: "capture", port: "H1" }) === "capture · H1");
  check("named filter shows its name", C.filterLabel({ id: 12, name: "web" }) === "F12 — web");
  check("unnamed filter shows just the id", C.filterLabel({ id: 3 }) === "F3");
  check("filter alt is used as a name", C.filterLabel({ id: 4, alt: "dns" }) === "F4 — dns");
}

/* ---------- packet capture ---------- */
group("packet capture");
{
  const xml = C.buildInstantCapture({ ports: ["P1"], filter: "F1", stl: 5, storage: "H1", dir: "snapshot" });
  check("matches the instant-capture shape",
    xml === '<run><output id="777" stl="5"><port>H1</port><dir>snapshot</dir></output>' +
            '<chain><in>P1</in><fid>F1</fid><out>O777</out></chain></run>');
  check("several ingress ports are joined",
    C.buildInstantCapture({ ports: ["P1", "P2"], stl: 5, storage: "H1", dir: "snapshot" }).includes("<in>P1,P2</in>"));
  check("no filter means no fid element",
    !C.buildInstantCapture({ ports: ["P1"], filter: "", stl: 5, storage: "H1", dir: "snapshot" }).includes("<fid>"));
  check("seconds to live written as an attribute",
    C.buildInstantCapture({ ports: ["P1"], stl: 30, storage: "H1", dir: "d" }).includes('stl="30"'));
  check("storage and directory written",
    C.buildInstantCapture({ ports: ["P1"], stl: 5, storage: "H2", dir: "caps" }).includes("<port>H2</port>"));

  check("a complete request is clean",
    C.captureProblems({ ports: ["P1"], stl: 5, storage: "H1", dir: "snapshot" }).length === 0);
  check("no interfaces reported", C.captureProblems({ ports: [], stl: 5, storage: "H1", dir: "d" }).length > 0);
  check("no storage reported", C.captureProblems({ ports: ["P1"], stl: 5, storage: "", dir: "d" }).length > 0);
  check("zero seconds reported", C.captureProblems({ ports: ["P1"], stl: 0, storage: "H1", dir: "d" }).length > 0);

  const st = C.parseStorages({ storages: [{ name: "H1", enable: true, usage: 100, available: 900 },
    { name: "H2", enable: false }] });
  check("only enabled volumes offered", st.length === 1 && st[0].name === "H1");
  check("usage figures read", st[0].usage === 100 && st[0].available === 900);

  const files = C.parseStorageFiles({ file_list: [
    [1, "raw_20260914162733_20260914162740_761484.pcap", 2001, "2026-09-14 16:27:38"]] },
    { storage: "H1", dir: "snapshot" });
  check("file row parsed", files[0].name.endsWith(".pcap") && files[0].bytes === 2001);
  check("modified time kept", files[0].modified === "2026-09-14 16:27:38");
  check("download link built",
    files[0].href === "/grism/task/download_storage_file?name=H1&dir=snapshot&filename=raw_20260914162733_20260914162740_761484.pcap");
  check("newest file first", C.parseStorageFiles({ file_list: [
    [1, "a.pcap", 1, "2026-09-14 10:00:00"], [2, "b.pcap", 1, "2026-09-14 11:00:00"]] })[0].name === "b.pcap");
  check("empty listing tolerated", C.parseStorageFiles({}).length === 0);
  // a .tmp file is mid-write and must not be offered for download
  check("tmp files flagged as partial", C.isPartialCapture("raw_2026.pcap.tmp") === true);
  check("uppercase extension flagged", C.isPartialCapture("raw.PCAP.TMP") === true);
  check("finished captures are not flagged", C.isPartialCapture("raw_2026.pcap") === false);
  check("tmp inside the name is not flagged", C.isPartialCapture("tmp_capture.pcap") === false);
  check("blank names tolerated", C.isPartialCapture("") === false && C.isPartialCapture(undefined) === false);
  // listing a volume without a directory answers a bare array of directories
  const dirRows = [[0, "in", 40, "2026-09-13 16:31:34"], [0, "out", 40, "2026-09-13 16:31:34"],
    [0, "snapshot", 80, "2026-09-14 18:40:41"]];
  check("bare arrays are accepted", C.parseStorageFiles(dirRows).length === 3);
  // the first field is a kind flag: 0 for a directory, 1 for a file
  const mixed = C.parseStorageFiles({ file_list: [
    [1, "b.pcap", 10, "2026-09-14 10:00:00"], [0, "sub", 40, "2026-09-13 16:31:34"],
    [1, "a.pcap", 10, "2026-09-14 11:00:00"]] }, { storage: "H1", dir: "in" });
  check("directories are flagged", mixed.find((r) => r.name === "sub").isDir === true);
  check("files are not flagged", mixed.find((r) => r.name === "a.pcap").isDir === false);
  check("directories sort before files", mixed[0].name === "sub");
  check("files stay newest first", mixed[1].name === "a.pcap");
  check("directories have no download link", mixed[0].href === "");
  check("only directories are offered as dirs", C.parseStorageDirs({ file_list: [
    [1, "x.pcap", 1, "t"], [0, "sub", 1, "t"]] }).join() === "sub");
  // walking in and out of directories
  check("entering appends to the path", C.joinDir("in", "sub") === "in/sub");
  check("entering from the root", C.joinDir("", "in") === "in");
  check("going up drops the last segment", C.parentDir("in/sub") === "in");
  check("going up from the top reaches the root", C.parentDir("in") === "");
  check("crumbs walk the path", C.dirCrumbs("in/sub").map((c) => c.path).join() === "in,in/sub");
  check("the root has no crumbs", C.dirCrumbs("").length === 0);
  check("directory names extracted and sorted", C.parseStorageDirs(dirRows).join() === "in,out,snapshot");
  check("missing directory listing tolerated", C.parseStorageDirs(undefined).length === 0);
  check("storage paths joined", C.storagePath("H1", "in", "a.pcap") === "H1/in/a.pcap");
  check("storage paths tolerate stray slashes", C.storagePath("/H1/", "/in/", "a.pcap") === "H1/in/a.pcap");
  check("slashes are not doubled in the link",
    C.captureFileHref("/H1/", "/snapshot/", "x.pcap") === "/grism/task/download_storage_file?name=H1&dir=snapshot&filename=x.pcap");
}

group("capture: folder list and remembered settings");
{
  const F = C.captureFolderChoices;
  check("folders in name order, lost+found left out",
    JSON.stringify(F(["snapshot", "lost+found", "chrome", "in", "cap10", "cap9"], "chrome"))
      === JSON.stringify(["cap9", "cap10", "chrome", "in", "snapshot"]));
  check("a deeper folder walked into stays in the list", F(["sda1", "in"], "sda1/day1").includes("sda1/day1"));
  check("the chosen folder listed even before the volume is read", JSON.stringify(F([], "snapshot")) === '["snapshot"]');
  check("no folder chosen adds nothing", JSON.stringify(F(["in"], "")) === '["in"]');
  check("not a list: nothing", F(null, "").length === 0);
  check("one key per device", C.capturePrefKey("") === "capture" && C.capturePrefKey("/n/1") === "capture@/n/1"
    && C.capturePrefKey("/n/1") !== C.capturePrefKey("/n/2"));
  const R = C.restoredCapture;
  const d = R(undefined);
  check("nothing kept: the old defaults", d.ports.length === 0 && d.filter === "" && d.stl === 5 && d.storage === ""
    && Object.keys(d.dirs).length === 0);
  const r = R({ ports: ["P0", "P0", 3, ""], filter: "F801", stl: "30", storage: "H2", dirs: { H2: "chrome", H1: 7, "": "x" } });
  check("kept settings come back", JSON.stringify(r.ports) === '["P0"]' && r.filter === "F801" && r.stl === 30
    && r.storage === "H2" && JSON.stringify(r.dirs) === '{"H2":"chrome"}');
  check("seconds out of range: the default", R({ stl: 0 }).stl === 5 && R({ stl: 99999 }).stl === 5 && R({ stl: "x" }).stl === 5);
  check("garbage: the defaults", R("x").stl === 5 && R([1]).ports.length === 0 && R({ dirs: [1] }).dirs && R({ filter: 3 }).filter === "");
  check("a volume opens on its last folder", C.captureDirFor(r, "H2") === "chrome");
  check("a volume never used opens on the default", C.captureDirFor(r, "H1") === "snapshot" && C.captureDirFor({}, "H1") === "snapshot");
  check("a volume last used at its top stays there", C.captureDirFor({ dirs: { H1: "" } }, "H1") === "");
}

/* ---------- firmware update ---------- */
group("firmware update");
{
  const p = C.parseDownloadProgress("37404672,81382331");
  check("byte counts parsed", p.done === 37404672 && p.total === 81382331);
  check("ratio computed", Math.abs(p.ratio - 37404672 / 81382331) < 1e-9);
  check("partial download is not complete", p.complete === false);
  check("matching counts mean complete", C.parseDownloadProgress("81382331,81382331").complete === true);
  check("a zero total is never complete", C.parseDownloadProgress("0,0").complete === false);
  check("ratio is safe when the total is zero", C.parseDownloadProgress("0,0").ratio === 0);
  check("ratio never exceeds one", C.parseDownloadProgress("200,100").ratio === 1);
  check("junk input is tolerated", C.parseDownloadProgress("").total === 0);

  /* Where releases come from is a setting now: two fields in <args>, with a
     fallback for a device whose config has never carried them. */
  check("the server comes out of the config",
    JSON.stringify(C.parseUpdateServer({ args: { updateServer: "192.168.1.5", updateServerPort: 1069 } })) ===
    '{"server":"192.168.1.5","port":"1069"}');
  check("a config without one falls back to the default",
    C.parseUpdateServer({}).server === "update.packetx.biz" &&
    C.parseUpdateServer({ args: { updateServer: "  " } }).port === "1069");
  check("a host or an IP is accepted",
    C.updateServerProblem({ server: "update.packetx.biz", port: "1069" }) === "" &&
    C.updateServerProblem({ server: "192.168.1.5", port: "1069" }) === "");
  check("an address that is neither is refused",
    C.updateServerProblem({ server: "", port: "1069" }) !== "" &&
    C.updateServerProblem({ server: "a b", port: "1069" }) !== "" &&
    C.updateServerProblem({ server: "http://x/", port: "1069" }) !== "");
  check("the port has to be a port",
    C.updateServerProblem({ server: "x.y", port: "" }) !== "" &&
    C.updateServerProblem({ server: "x.y", port: "0" }) !== "" &&
    C.updateServerProblem({ server: "x.y", port: "70000" }) !== "" &&
    C.updateServerProblem({ server: "x.y", port: "80" }) === "");

  check("a version string is an available update",
    C.parseUpdateCheck("6.5.260715").version === "6.5.260715");
  check("surrounding whitespace tolerated", C.parseUpdateCheck("  6.5.1  ").version === "6.5.1");
  check("a four-part version is an update too",
    C.parseUpdateCheck("6.5.260923.2").version === "6.5.260923.2");
  /* A check that was made and found nothing, and one that could not be made,
     are different answers: reading the second as the first is how a device
     that could not reach the release server reported itself as up to date. */
  check("the server was asked and had nothing newer",
    C.parseUpdateCheck("already the latest version").upToDate === true &&
    C.parseUpdateCheck("already the latest version").error === undefined);
  check("a failed check carries its reason",
    C.parseUpdateCheck("cannot reach the update server: timed out", false).error ===
      "cannot reach the update server: timed out" &&
    C.parseUpdateCheck("cannot reach the update server: timed out", false).upToDate === undefined);
  check("a release with no image for this model is a failure, not silence",
    C.parseUpdateCheck("release 6.5.260923 has no image for G8S", false).error ===
      "release 6.5.260923 has no image for G8S");
  check("an empty failure still reports something", typeof C.parseUpdateCheck("", false).error === "string");
}

/* ---------- flow service catalogue ---------- */
group("flow service catalogue");
{
  const src = "TCP/443,UDP/443,HTTPS;TCP/80,UDP/80,HTTP;UDP/53,TCP/53,DNS;TCP/22,SSH";
  const svc = C.parseFlowServices(src);
  check("every service parsed", svc.length === 4);
  check("name taken from the last field", svc[0].name === "HTTPS");
  check("protocol/port pairs parsed", svc[0].ports.map((p) => p.proto + "/" + p.port).join() === "TCP/443,UDP/443");
  check("single-port services work", svc[3].name === "SSH" && svc[3].ports.length === 1);
  check("round trip is exact", C.buildFlowServices(svc) === src);
  check("blank input yields nothing", C.parseFlowServices("").length === 0);
  check("incomplete services are dropped on write",
    C.buildFlowServices([{ name: "", ports: [{ proto: "TCP", port: 1 }] }, { name: "X", ports: [] }]) === "");
  check("unnamed service reported", C.flowServiceProblems([{ name: " ", ports: [{ proto: "TCP", port: 80 }] }]).length > 0);
  check("service without ports reported", C.flowServiceProblems([{ name: "X", ports: [] }]).length > 0);
  check("invalid port reported", C.flowServiceProblems([{ name: "X", ports: [{ proto: "TCP", port: 70000 }] }]).length > 0);
  check("a valid catalogue is clean", C.flowServiceProblems(svc).length === 0);
  // a freshly added service must be usable, not rejected on sight
  check("new service starts on a valid port", C.mkFlowService().ports[0].port === 80);
  check("new service only needs a name", C.flowServiceProblems([{ ...C.mkFlowService(), name: "X" }]).length === 0);
}

/* ---------- login authentication ---------- */
group("login authentication");
{
  const cfg = { views: { radiusLogin: false, radiusHost: " ", radiusPort: 1812, radiusSecret: " ",
    tacacsLogin: false, tacacsHost: " ", tacacsPort: 49, tacacsSecret: " " } };
  const v = C.parseViews(cfg);
  check("blank hosts trimmed", v.radiusHost === "" && v.tacacsHost === "");
  check("ports read", v.radiusPort === 1812 && v.tacacsPort === 49);
  check("switches read", v.radiusLogin === false && v.tacacsLogin === false);
  check("missing views default sensibly", C.parseViews({}).radiusPort === 1812 && C.parseViews({}).tacacsPort === 49);

  const xml = C.buildViewsConfigSet(v);
  check("views block emitted", xml.includes("<views>") && xml.includes("</views>"));
  check("all eight fields written",
    ["radiusLogin", "radiusHost", "radiusPort", "radiusSecret",
     "tacacsLogin", "tacacsHost", "tacacsPort", "tacacsSecret"].every((k) => xml.includes("<" + k + ">")));
  check("booleans written as True/False", xml.includes("<radiusLogin>False</radiusLogin>"));
  check("secrets escaped", C.buildViewsConfigSet({ ...v, radiusSecret: "a&b" }).includes("a&amp;b"));

  check("disabled servers are not validated", C.viewsProblems(v).length === 0);
  check("enabled server needs an address",
    C.viewsProblems({ ...v, radiusLogin: true }).some((p) => /address/.test(p.msg)));
  check("hostnames are accepted",
    C.viewsProblems({ ...v, radiusLogin: true, radiusHost: "radius.example.com" }).length === 0);
  check("IP addresses are accepted",
    C.viewsProblems({ ...v, tacacsLogin: true, tacacsHost: "10.0.0.1" }).length === 0);
  check("invalid port reported",
    C.viewsProblems({ ...v, radiusLogin: true, radiusHost: "10.0.0.1", radiusPort: 70000 }).length > 0);
  // the device authenticates against one external server at a time
  check("enabling both is reported", C.viewsProblems({ ...v, radiusLogin: true, radiusHost: "1.1.1.1",
    tacacsLogin: true, tacacsHost: "2.2.2.2" }).some((p) => /not both/.test(p.msg)));
  check("either one alone is fine", C.viewsProblems({ ...v, tacacsLogin: true, tacacsHost: "2.2.2.2" }).length === 0);
}

/* ---------- flow engine ---------- */
group("flow settings");
{
  const cfg = { args: { flow: true, flowv6: true, flowCacheBaseSize: 150000, flowv6TableSize: 500000 } };
  const f = C.parseFlowArgs(cfg);
  check("flow switches read", f.flow === true && f.flowv6 === true);
  check("table sizes read", f.flowCacheBaseSize === 150000 && f.flowv6TableSize === 500000);
  check("missing args default off", C.parseFlowArgs({}).flow === false);
  check("missing sizes default to zero", C.parseFlowArgs({}).flowCacheBaseSize === 0);

  const xml = C.buildArgsConfigSet(Object.fromEntries(C.FLOW_ARGS.map((k) => [k, f[k]])));
  check("flow args written as booleans", xml.includes("<flow>True</flow>") && xml.includes("<flowv6>True</flowv6>"));
  check("table sizes written", xml.includes("<flowCacheBaseSize>150000</flowCacheBaseSize>"));
  check("v6 table size written", xml.includes("<flowv6TableSize>500000</flowv6TableSize>"));
  check("only flow args are sent", !xml.includes("deduplication") && !xml.includes("timeServer"));

  check("a valid flow config is clean", C.flowProblems(f).length === 0);
  check("tracking with a zero table is reported", C.flowProblems({ flow: true, flowCacheBaseSize: 0 }).length > 0);
  check("v6 table checked independently",
    C.flowProblems({ flowv6: true, flowv6TableSize: 0 }).some((p) => /IPv6/.test(p.msg)));
  check("sizes are ignored when tracking is off", C.flowProblems({ flow: false, flowCacheBaseSize: 0 }).length === 0);
  // the timeouts still belong to <netflow> on the wire even though the UI groups
  // them with the flow settings
  check("timeouts stay inside the netflow block",
    C.FLOW_TIMEOUTS.every((k) => C.buildLoggingConfigSet(C.parseLogging({})).includes("<" + k + ">")));
}

/* ---------- logging (NetFlow / syslog / DPI) ---------- */
group("logging");
{
  const cfg = { log: { enable: true, type: "netflow",
    netflow: { port: "M0", engine_type: 0, engine_id: 0, active_timeout: 7200, inactive_timeout: 60,
      tcp_fin_rst_timeout: 5, target: [{ enable: false, version: 9, dip: " ", dport: 9995, interfaces: "all", filter: " " }] },
    syslog: { enable: false, port: "M0", target: [
      { type: "system", enable: false, dip: " ", dport: 514, interfaces: "all", filter: " ", subtype: { common: true } },
      { type: "matched", enable: true, dip: "10.0.0.1", dport: 514, interfaces: "all", filter: "", subtype: { sip: true, dip: true } }] } },
    dpidnslog: { enable: true, syslog: { port: "M0", active_timeout: 30, inactive_timeout: 10,
      response_only: false, noerror_only: false,
      target: [{ enable: true, dip: "192.168.1.12", dport: 514, interfaces: "P1,P14", filter: "F1001" }] } },
    dpihttplog: { enable: false, syslog: { port: "M0", target: [{ enable: false, dip: " ", dport: 514, interfaces: "all", filter: " " }] } },
    dpissllog: { enable: false, syslog: { port: "M0", ja3: false, ja4: true,
      target: [{ enable: false, dip: " ", dport: 514, interfaces: "all", filter: " " }] } } };
  const L = C.parseLogging(cfg);
  check("flow export globals read", L.enable === true && L.type === "netflow");
  check("blank values trimmed", L.netflow.targets[0].dip === "" && L.netflow.targets[0].filter === "");
  check("netflow timeouts read", L.netflow.active_timeout === 7200 && L.netflow.tcp_fin_rst_timeout === 5);
  check("netflow version read", L.netflow.targets[0].version === 9);
  check("syslog target types read", L.syslog.targets.map((t) => t.type).join() === "system,matched");
  check("system subtypes read", L.syslog.targets[0].subtype.common === true);
  check("matched subtypes read", L.syslog.targets[1].subtype.sip === true);
  check("subtype keys match the target type",
    Object.keys(L.syslog.targets[0].subtype).join() === C.SYSLOG_SYSTEM_SUBTYPES.join());
  check("dns settings read", L.dns.enable === true && L.dns.active_timeout === 30);
  check("dns target read", L.dns.targets[0].dip === "192.168.1.12" && L.dns.targets[0].interfaces === "P1,P14");
  check("tls fingerprints read", L.ssl.ja3 === false && L.ssl.ja4 === true);
  check("a file from before the option: it is neither shown nor sent", L.ssl.kex === null && !C.buildLoggingConfigSet(L).includes("kex"));
  { const k = C.parseLogging({ ...cfg, dpissllog: { ...cfg.dpissllog, syslog: { ...cfg.dpissllog.syslog, kex: true } } });
    check("the key exchange option is read and written", k.ssl.kex === true && C.buildLoggingConfigSet(k).includes("<ja4>True</ja4>\n      <kex>True</kex>")
      && C.buildLoggingConfigSet({ ...k, ssl: { ...k.ssl, kex: false } }).includes("<kex>False</kex>")); }
  { const off = C.parseLogging({ ...cfg, args: { ...cfg.args, tcpSegmentDataReassemble: false } }), log = { ...off, ssl: { ...off.ssl, enable: true } };
    const names = (l, b = off) => C.tlsLogAdvice(l, b).map(([k]) => k).join();
    check("the TLS log suggests the reassembly the device has off", names(log) === "tcp,quic" && names({ ...log, ssl: { ...log.ssl, enable: false } }) === "" && C.tlsLogAdvice(null, null).length === 0);
    const on = C.parseLogging({ args: { tcpSegmentDataReassemble: true, quicInitialReassemble: true }, dpissllog: { enable: true } });
    check("nothing to suggest where both are on", names(on, on) === "");
    const ticked = { ...log, reasm: { ...log.reasm, tcp: true } }, sets = C.loggingConfigSets(ticked, off);
    check("ticked: the line stays, and Apply sends that one switch in an <args> of its own", names(ticked) === "tcp,quic" && sets.length === 2
      && sets[1].includes("<tcpSegmentDataReassemble>True") && !sets[1].includes("quicInitial") && !sets[1].includes("matchedLog") && !sets[0].includes("Reassemble"));
    check("not ticked: no <args>, so no full reload", C.loggingConfigSets(log, off).length === 1 && C.loggingConfigSets(log, undefined).length === 1);
    const both = C.loggingConfigSets({ ...ticked, matched: { ...ticked.matched, blocked: !ticked.matched.blocked } }, off);
    check("with a matched-log option changed too: one <args>, one reload", both.length === 2 && both[1].includes("matchedLogBlocked") && both[1].includes("<tcpSegmentDataReassemble>True")); }
  check("the engines that have it", ["2.9.82", "2.9.100", "2.11.65"].every(C.logsKeyExchange) && !["2.9.81", "2.11.64", "2.10.99", "", null, undefined].some(C.logsKeyExchange));
  check("missing logging tolerated", C.parseLogging({}).netflow.targets.length === 0);

  const xml = C.buildLoggingConfigSet(L);
  check("every block emitted", ["<log>", "<netflow>", "<dpidnslog>", "<dpihttplog>", "<dpissllog>"].every((tg) => xml.includes(tg)));
  check("helper log is not emitted", !xml.includes("dpihelplog"));
  check("udp and inline-file are not emitted", !xml.includes("<udp>") && !xml.includes("inline-file"));
  check("netflow target written", xml.includes("<dport>9995</dport>") && xml.includes("<version>9</version>"));
  check("syslog target type written", xml.includes("<type>system</type>") && xml.includes("<type>matched</type>"));
  check("system subtypes written", xml.includes("<alert_power_failure>False</alert_power_failure>"));
  check("the device-alert subtype is written too", xml.includes("<alert_device>"));
  check("a new system target asks for device alerts", C.mkSyslogTarget("system").subtype.alert_device === true);
  check("matched subtypes written", xml.includes("<find_content>False</find_content>"));
  check("dns extras written", xml.includes("<response_only>False</response_only>") && xml.includes("<noerror_only>False</noerror_only>"));
  check("tls fingerprints written", xml.includes("<ja3>False</ja3>") && xml.includes("<ja4>True</ja4>"));
  check("dns values preserved", xml.includes("<dip>192.168.1.12</dip>") && xml.includes("<filter>F1001</filter>"));

  check("a valid configuration is clean", C.loggingProblems(L).length === 0);
  check("enabled target without an address is reported", C.loggingProblems({
    netflow: { targets: [{ enable: true, dip: "", dport: 9995 }] } }).length > 0);
  check("bad collector address is reported", C.loggingProblems({
    netflow: { targets: [{ enable: true, dip: "999.1.1.1", dport: 9995 }] } }).length > 0);
  check("disabled targets are not validated", C.loggingProblems({
    netflow: { targets: [{ enable: false, dip: "", dport: 0 }] } }).length === 0);
  check("new targets carry sensible defaults",
    C.mkNetflowTarget().dport === 9995 && C.mkLogTarget().dport === 514);
  check("new syslog target gets its subtype keys",
    Object.keys(C.mkSyslogTarget("matched").subtype).join() === C.SYSLOG_MATCHED_SUBTYPES.join());
  // a new target should carry something useful straight away
  check("new matched target has every field on",
    C.SYSLOG_MATCHED_SUBTYPES.every((k) => C.mkSyslogTarget("matched").subtype[k] === true));
  check("new system target reports the usual events", (() => {
    const st = C.mkSyslogTarget("system").subtype;
    return st.common && st.alert_heartbeat_miss && st.alert_dropped_packets;
  })());
  check("new system target reports every event",
    C.SYSLOG_SYSTEM_SUBTYPES.every((k) => C.mkSyslogTarget("system").subtype[k] === true));
}

group("log source and scope");
{
  const cfg = { interfaces: [
      { type: "XFI", ports: [{ name: "P8" }, { name: "P9" }] },
      { type: "LOOP", ports: [{ name: "P12" }, { name: "P13" }] },
      { type: "VPORT", ports: [{ name: "V0" }] }],
    ifcfgs: [{ role: "management", name: "M0", enable: true },
      { role: "management1", name: "M1", enable: false },
      { role: "management2", name: "M2", enable: true },
      { role: "ft", name: "P1", enable: false }] };
  check("LOOP ports are not data ports", C.dataPortNames(cfg).join() === "V0,P8,P9");
  check("LOOP ports can be included for scoping",
    C.dataPortNames(cfg, { includeLoop: true }).join() === "V0,P8,P9,P12,P13");
  check("source ports never include LOOP", !C.logSourcePorts(cfg).includes("P12"));
  check("only enabled management interfaces offered", C.managementPortNames(cfg).join() === "M0,M2");
  check("source ports are management then data", C.logSourcePorts(cfg).join() === "M0,M2,V0,P8,P9");
  check("ft roles are not management", !C.managementPortNames(cfg).includes("P1"));

  const all = C.dataPortNames(cfg);
  check("'all' expands to every data port", C.interfacesToList("all", all).join() === "V0,P8,P9");
  // blank means nothing chosen; only the literal "all" expands to every port
  check("blank expands to nothing", C.interfacesToList("", all).length === 0);
  check("clear then reselect round trips",
    C.listToInterfaces(C.interfacesToList("", all), all) === "");
  check("a list is parsed", C.interfacesToList("P8,P9", all).join() === "P8,P9");
  check("selecting every port collapses to all", C.listToInterfaces(all, all) === "all");
  check("selecting none is not the same as all", C.listToInterfaces([], all) === "");
  check("an enabled target with no interfaces is reported", C.loggingProblems({
    netflow: { targets: [{ enable: true, dip: "1.1.1.1", dport: 514, interfaces: "" }] } })
    .some((p) => /interface/.test(p.msg)));
  check("a subset is written as a list", C.listToInterfaces(["P9", "P8"], all) === "P8,P9");
  check("unknown ports are dropped", C.listToInterfaces(["P8", "P99"], all) === "P8");
  check("round trip is stable", C.listToInterfaces(C.interfacesToList("P8", all), all) === "P8");
}

/* ---------- heartbeat ---------- */
group("heartbeat");
{
  const cfg = { heartbeat: { enable: true, frequency: 500, maxAllowTimeouts: 3, target: [
    { enable: true, sendPort: "P13", receivePort: "P13", packetData: "000d48", description: "test", id: 3 },
    { enable: false, sendPort: "P3", receivePort: "P3", packetData: "000d48", description: "", id: 2 }] } };
  const hb = C.parseHeartbeat(cfg);
  check("heartbeat globals read", hb.enable === true && hb.frequency === 500 && hb.maxAllowTimeouts === 3);
  check("targets parsed", hb.targets.length === 2);
  check("target fields read", hb.targets[0].sendPort === "P13" && hb.targets[0].id === 3);
  check("target enable read", hb.targets[0].enable === true && hb.targets[1].enable === false);
  check("missing heartbeat tolerated", C.parseHeartbeat({}).targets.length === 0);

  const xml = C.buildHeartbeatConfigSet(hb);
  check("heartbeat block written", xml.includes("<heartbeat>") && xml.includes("</heartbeat>"));
  check("globals written", xml.includes("<enable>true</enable>") && xml.includes("<frequency>500</frequency>"));
  check("every target written", (xml.match(/<target>/g) || []).length === 2);
  check("target id written", xml.includes("<id>3</id>"));
  check("removing a target drops it", (C.buildHeartbeatConfigSet({ ...hb, targets: hb.targets.slice(0, 1) })
    .match(/<target>/g) || []).length === 1);
  check("adding a target includes it", (C.buildHeartbeatConfigSet({ ...hb, targets: [...hb.targets, C.mkHeartbeatTarget(9)] })
    .match(/<target>/g) || []).length === 3);
  check("new target gets the next id", C.mkHeartbeatTarget(9).id === 9);
  check("descriptions escaped", C.buildHeartbeatConfigSet({ ...hb,
    targets: [{ ...hb.targets[0], description: "a&b" }] }).includes("a&amp;b"));

  // the first field is the position in the whole list, not the target id
  const st = C.parseHeartbeatStatus({ heartbeat_status: [[0, true], [2, false]] });
  check("status rows keep their order", st.length === 2 && st[0].index === 0 && st[0].up === true);
  check("missing status payload tolerated", C.parseHeartbeatStatus(undefined).length === 0);
  const lined = C.heartbeatStatusRows([{ id: 3, enable: true, description: "a", sendPort: "P1", receivePort: "P1" },
    { id: 2, enable: false, description: "b" },
    { id: 7, enable: true, description: "c", sendPort: "P2", receivePort: "P2" }], st);
  check("position 0 is the first target", lined[0].id === 3);
  check("a switched-off target keeps its place in the count", lined[1].id === 7);
  // a T4G12 with ids 1 and 5 off and id 6 there twice: id 2 had no state, id 6 was "down" while it answered
  const t4 = [[1, 0], [2, 1], [3, 1], [6, 1], [5, 0], [6, 0]].map(([id, on]) => ({ id, enable: !!on, sendPort: "P" + 2 * id, receivePort: "P" + (2 * id + 1) }));
  const got = C.heartbeatStatusRows(t4, C.parseHeartbeatStatus({ heartbeat_status: [[1, false], [2, false], [3, true]] }));
  check("with the first target off every state is its own target's", got.map((r) => `${r.id}${r.up ? "+" : "-"}`).join() === "2-,3-,6+", got);
  check("labels come from the target", lined[0].description === "a" && lined[0].sendPort === "P1");
  check("status beyond the target list is tolerated",
    C.heartbeatStatusRows([], [{ index: 5, up: true }])[0].id === null);

  /* the same rows seen from the ports, for the interface list */
  const marks = C.heartbeatPortMarks([
    { id: 1, up: true, sendPort: "P2", receivePort: "P2" },
    { id: 3, up: false, sendPort: "P8", receivePort: "P9" },
  ]);
  check("a loop target marks its one port in both directions",
    marks.P2.send[0] === 1 && marks.P2.recv[0] === 1);
  check("a loop target is only counted once", marks.P2.up === 1 && marks.P2.down === 0);
  check("a two-port target marks both ends",
    marks.P8.send[0] === 3 && marks.P8.recv.length === 0 && marks.P9.recv[0] === 3);
  check("a missed target marks both its ports", marks.P8.down === 1 && marks.P9.down === 1);
  check("ports with no probe get no mark", marks.P0 === undefined);
  check("no targets, no marks", Object.keys(C.heartbeatPortMarks([])).length === 0);
  check("unnumbered targets fall back to their position",
    C.heartbeatPortMarks([{ up: true, sendPort: "P1", receivePort: "P1" }]).P1.send[0] === 1);

  // The list is a fixed set of slots: adding reuses the first disabled slot rather
  // than growing the list, and removing just switches that slot off.
  const slots = (l) => l.map((t) => t.id + (t.enable ? "+" : "-")).join(" ");
  const start = [{ id: 1, enable: true }, { id: 2, enable: false }, { id: 3, enable: false }];
  const added = C.insertHeartbeatTarget(start, { id: 9, enable: true });
  check("add reuses the first disabled slot", slots(added) === "1+ 9+ 3-");
  check("add does not grow the list", added.length === start.length);
  const removed = added.map((t) => t.id === 9 ? { ...t, enable: false } : t);
  check("remove switches the slot off and keeps its id", slots(removed) === "1+ 9- 3-");
  check("with every slot in use the list extends",
    slots(C.insertHeartbeatTarget([{ id: 1, enable: true }], { id: 9, enable: true })) === "1+ 9+");
  check("first target on an empty list", slots(C.insertHeartbeatTarget([], { id: 9, enable: true })) === "9+");
  check("the original list is not mutated", slots(start) === "1+ 2- 3-");

  // a new target starts from the device's stock probe frame
  check("new target carries the default packet", C.mkHeartbeatTarget(2).packetData === C.DEFAULT_HEARTBEAT_PACKET);
  check("default packet is valid hex", /^[0-9a-f]+$/.test(C.DEFAULT_HEARTBEAT_PACKET));
  check("default packet has whole bytes", C.DEFAULT_HEARTBEAT_PACKET.length % 2 === 0);
  check("a fresh target validates", C.heartbeatProblems({ targets: [{ ...C.mkHeartbeatTarget(1), sendPort: "P1", receivePort: "P1" }] }).length === 0);

  check("missing ports reported", C.heartbeatProblems({ targets: [{ id: 1, sendPort: "", receivePort: "P1" }] }).length > 0);
  check("non-hex packet data reported", C.heartbeatProblems({ targets: [{ id: 1, sendPort: "P1", receivePort: "P1", packetData: "zz" }] }).length > 0);
  // the device's own configs repeat ids, so duplicates must not be flagged
  check("duplicate ids allowed", C.heartbeatProblems({ targets: [
    { id: 3, sendPort: "P1", receivePort: "P1", packetData: "" },
    { id: 3, sendPort: "P2", receivePort: "P2", packetData: "" }] }).length === 0);
  check("odd-length packet data reported", C.heartbeatProblems({ targets: [
    { id: 1, sendPort: "P1", receivePort: "P1", packetData: "abc" }] }).some((p) => /even/.test(p.msg)));
  check("a valid target is clean", C.heartbeatProblems({ targets: [{ id: 1, sendPort: "P1", receivePort: "P2", packetData: "00ff" }] }).length === 0);
}

group("service options");
{
  const cfg = { services: [
    { name: "xmlrpc", enable: true, localhost_only: true },
    { name: "backup", enable: false, host: "h", port: 21, user: "u", pass: "p", dir: "/d", crontab: "0 0 * * *" }] };
  const ex = C.parseServiceExtras(cfg);
  check("xmlrpc option read", ex.xmlrpc.localhost_only === true);
  check("backup fields read", ex.backup.host === "h" && ex.backup.crontab === "0 0 * * *");
  check("defaults when absent", C.parseServiceExtras({}).backup.port === 21);
  const xml = C.buildServiceExtrasConfigSet(ex);
  check("xmlrpc option written", xml.includes("<localhost_only>True</localhost_only>"));
  check("backup targeted by name", xml.includes('<find name="backup">'));
  check("backup fields written", xml.includes("<host>h</host>") && xml.includes("<crontab>0 0 * * *</crontab>"));
}

/* ---------- interface (port) settings ---------- */
group("interface settings");
{
  const cfg = { interfaces: [
    { name: "qlm2", type: "XFI", ports: [
      { name: "P8", description: "", enable: true }, { name: "P9", description: "uplink", enable: false }] },
    { type: "LOOP", ports: [{ name: "P12", description: "LOOP", enable: true }] },
    { type: "VPORT", ports: [{ name: "V0", description: "", port: "P6,P7", vlanid: 100 }] }] };
  const ports = C.parseInterfacePorts(cfg);
  check("all ports flattened", ports.length === 4);
  check("virtual ports sort first", ports[0].name === "V0");
  check("physical ports sort numerically", ports.map((p) => p.name).join(",") === "V0,P8,P9,P12");
  check("parent interface kept", ports.find((p) => p.name === "P8").ifaceName === "qlm2");
  check("interface type kept", ports.find((p) => p.name === "P12").type === "LOOP");
  check("description read", ports.find((p) => p.name === "P9").description === "uplink");
  check("enable read", ports.find((p) => p.name === "P9").enable === false);
  check("enable defaults to true", ports.find((p) => p.name === "V0").enable === true);
  const v0 = ports.find((p) => p.name === "V0");
  check("virtual flagged", v0.virtual === true);
  check("vport members and vlan read", v0.memberPorts === "P6,P7" && v0.vlanid === 100);
  check("physical ports have no vlan fields", ports.find((p) => p.name === "P8").memberPorts === undefined);

  const merged = C.mergePortStats(ports, [{ name: "P8", ifidx: 9, linkStatus: 1, speed: 10000 },
    { name: "P9", ifidx: 10, linkStatus: 0, speed: 10000 }]);
  check("live index merged", merged.find((p) => p.name === "P8").ifidx === 9);
  check("link up detected", merged.find((p) => p.name === "P8").linkUp === true);
  check("link down detected", merged.find((p) => p.name === "P9").linkUp === false);
  check("speed merged", merged.find((p) => p.name === "P8").speed === 10000);
  check("ports missing from stats stay null", merged.find((p) => p.name === "V0").linkUp === null);

  const edited = ports.map((p) => p.name === "P8" ? { ...p, description: "wan" } : p);
  check("description change detected", C.changedPorts(ports, edited).map((p) => p.name).join() === "P8");
  const toggled = ports.map((p) => p.name === "P12" ? { ...p, enable: false } : p);
  check("enable change detected", C.changedPorts(ports, toggled).map((p) => p.name).join() === "P12");
  check("no edits means nothing to submit", C.changedPorts(ports, ports).length === 0);

  const xml = C.buildPortConfigSet([{ name: "P8", description: "wan", enable: true },
    { name: "P9", description: "", enable: false }]);
  check("configSet wrapper", xml.startsWith('<configSet reboot="no">'));
  check("port targeted by name", xml.includes('<find name="P8">'));
  check("description written", xml.includes("<description>wan</description>"));
  check("enable written as True/False", xml.includes("<enable>True</enable>") && xml.includes("<enable>False</enable>"));
  check("only description and enable submitted", !xml.includes("<speed>") && !xml.includes("<hash>"));
  check("values are escaped", C.buildPortConfigSet([{ name: "P0", description: "a<b&c", enable: true }]).includes("a&lt;b&amp;c"));
}

/* ---------- device settings ---------- */
group("device settings");
{
  const iface = { role: "management", fields: { enable: "True", ip: "192.168.1.151", name: "M0",
    eth: "eth1", netmask: "255.255.255.0", gateway: "192.168.1.1", garp_interval: "7", bypassfilter: "yes" } };
  const cfg = C.buildMgmtConfigSet(iface);
  check("configSet wrapper", cfg.includes('<configSet reboot="no">'));
  check("role attribute", cfg.includes('role="management"'));
  check("ip written", cfg.includes("<ip>192.168.1.151</ip>"));
  check("only the ifcfgs section", !cfg.includes("<args>") && !cfg.includes("<interfaces>"));
  check("every field the page sets is present", C.IFCFG_WRITE_FIELDS.every((k) => cfg.includes("<" + k + ">")));
  /* The two the page never shows are left out entirely: writing them back --
     even with the value just read -- replaces whatever the device holds, and
     the device is where they are set from. */
  check("garp_interval not written", !cfg.includes("garp_interval"));
  check("bypassfilter not written", !cfg.includes("bypassfilter"));
  check("hidden fields are still read", C.IFCFG_FIELDS.includes("garp_interval") && C.IFCFG_FIELDS.includes("bypassfilter"));
  // whitespace-only is exactly how .13 holds bypassfilter, and trim() makes it ""
  const parsed = C.parseMgmtIfaces('<run><ifcfgs><find role="management"><ip>10.0.0.1</ip>'
    + '<garp_interval>0</garp_interval><bypassfilter>   </bypassfilter></find></ifcfgs></run>');
  check("a whitespace hidden value cannot be emptied by a save",
    parsed[0].fields.bypassfilter === "" && !C.buildMgmtConfigSet(parsed[0]).includes("bypassfilter"));
}

/* ---------- traffic formatting ---------- */
group("traffic formatting");
check("fmtNum small", C.fmtNum(0) === "0");
check("fmtNum thousands", C.fmtNum(1234) === "1.23K");
check("fmtNum millions", C.fmtNum(2576000) === "2.58M");
check("fmtNum billions", C.fmtNum(3.2e9) === "3.20G");
check("fmtBytes zero", C.fmtBytes(0) === "0 B");
check("fmtBytes KB", C.fmtBytes(1536) === "1.50 KB");
check("fmtBytes GB", C.fmtBytes(2 * 1024 * 1024 * 1024) === "2.00 GB");
check("fmtSpeed integer Gbps", C.fmtSpeed(100000) === "100 Gbps");
check("fmtSpeed Mbps", C.fmtSpeed(500) === "500 Mbps");
check("fmtSpeed has no decimals", !C.fmtSpeed(100000).includes("."));

/* ---------- document snapshot (undo/redo correctness) ---------- */
group("undo snapshot");
{
  // REGRESSION: a template with no `outputs` key. The snapshot must normalise
  // missing arrays, or restoring it leaves a newly added output in place.
  const tmplDoc = { filters: [{ id: 1 }], chains: [{ cid: 1 }] };
  const parts = JSON.parse(C.docSnapshot(tmplDoc));
  check("snapshot has all five keys", ["filters", "inputs", "outputs", "actions", "chains"].every((k) => k in parts));
  check("missing arrays normalised to []", parts.outputs.length === 0 && parts.inputs.length === 0 && parts.actions.length === 0);
  const added = { ...tmplDoc, outputs: [{ id: 1, port: "P1" }] };
  const restored = { ...added, ...parts };
  check("undo removes an added output", restored.outputs.length === 0);
  check("undo removes added inputs/actions", (() => {
    const a = { ...tmplDoc, inputs: [{ id: 1 }], actions: [{ id: 1 }] };
    const r = { ...a, ...JSON.parse(C.docSnapshot(tmplDoc)) };
    return r.inputs.length === 0 && r.actions.length === 0;
  })());
  check("undo preserves untouched filters", restored.filters.length === 1);
  check("identical docs snapshot identically", C.docSnapshot(tmplDoc) === C.docSnapshot({ ...tmplDoc }));
  check("changed docs snapshot differently", C.docSnapshot(tmplDoc) !== C.docSnapshot(added));
}

/* ---------- switch mapping ---------- */
group("switch mapping");
{
  const cfg = {
    grism_A_servers: [
      { name: "ga1", enable: false, ip: "192.168.1.140", user: "GRISM-T", interval: 5,
        mapping: [{ virtual_port: "P1", vport: "V1" }, { virtual_port: "P2", vport: "V2" }] },
      { name: "ga2", enable: false, ip: "192.168.1.145", user: "GRISM-T", interval: 5, mapping: [] },
    ],
    adsn_agent_servers: [
      { name: "agent1", enable: true, ip: "127.0.0.1", port: "12345", interval: 3,
        mapping: [{ name: "V0", port: 0 }, { name: "V1", port: 1 }] },
    ],
  };
  const a = C.parseAServers(cfg), d = C.parseAdsnAgents(cfg);
  check("both slots are read", a.map((s) => s.name).join() === "ga1,ga2");
  check("an A server keeps its credentials and poll interval",
    a[0].ip === "192.168.1.140" && a[0].user === "GRISM-T" && a[0].interval === "5" && a[0].enable === false);
  check("its mapping pairs switch port with VPort",
    a[0].mapping.map((m) => m.switchPort + "->" + m.vport).join() === "P1->V1,P2->V2");
  check("an ADSN agent pairs VPort with a port number",
    d[0].mapping.map((m) => m.vport + "->" + m.port).join() === "V0->0,V1->1" && d[0].port === "12345");
  check("a config with neither yields nothing",
    C.parseAServers({}).length === 0 && C.parseAdsnAgents(null).length === 0);
  check("only the Q16 and Q8 have an agent",
    C.hasAdsnAgent("Q16") && C.hasAdsnAgent("Q8") && !C.hasAdsnAgent("H2") && !C.hasAdsnAgent("HL1"));

  /* aph is which API the device calls, and that is what kind of switch is on
     the other end: /grism/task/ports/status is the P4 box, /interface/features
     is the SDN controller. */
  check("the flag names the protocol",
    C.aServerKind({ aph: true }) === "aph" && C.aServerKind({ aph: false }) === "a" &&
    C.aServerKind({}) === "a" && C.aServerKind(null) === "a");
  check("a config that carries the flag can be offered the choice",
    C.parseAServers({ grism_A_servers: [{ name: "ga1", aph: true }] })[0].hasAph === true);
  check("a config that never had it is not",
    C.parseAServers({ grism_A_servers: [{ name: "ga1" }] })[0].hasAph === false &&
    C.parseAServers({ grism_A_servers: [{ name: "ga1" }] })[0].aph === false);
  {
    const base = C.parseAServers({ grism_A_servers: [
      { name: "ga1", enable: true, ip: "1.2.3.4", user: "u", aph: true, interval: 5, mapping: [] },
      { name: "ga2", enable: false, ip: "", user: "", interval: 5, mapping: [] }] });
    const xml = C.buildAServersConfigSet([{ ...base[0], aph: false }, base[1]], base, {});
    check("changing the kind is a change worth sending", xml.includes("<aph>False</aph>"));
    check("a firmware that does not know the flag is not sent one",
      !C.buildAServersConfigSet([{ ...base[1], ip: "9.9.9.9" }], base, {}).includes("aph"));
  }

  /* The device takes mapping rows one at a time, as add or delete against what
     it already holds -- so a changed row is both. */
  const diff = C.mappingDiff(a[0].mapping, [{ switchPort: "P1", vport: "V1" }, { switchPort: "P9", vport: "V2" }],
    ["switchPort", "vport"]);
  check("an untouched row is neither added nor removed",
    diff.add.length === 1 && diff.remove.length === 1 &&
    diff.add[0].switchPort === "P9" && diff.remove[0].switchPort === "P2");

  const unchanged = C.buildAServersConfigSet(a, a, {});
  check("nothing to say produces no configSet", unchanged === "");
  const moved = [{ ...a[0], enable: true, mapping: [{ switchPort: "P1", vport: "V1" }] }, a[1]];
  const xml = C.buildAServersConfigSet(moved, a, {});
  check("only the server that changed is named",
    xml.includes('<find name="ga1">') && !xml.includes('name="ga2"'));
  check("the row that went is a delete",
    xml.includes('<mapping type="delete"><virtual_port>P2</virtual_port><vport>V2</vport></mapping>') &&
    !xml.includes('type="add"'));
  check("the switch is written as the firmware spells booleans", xml.includes("<enable>True</enable>"));
  /* The config holds a hash, so the field starts empty and an untouched
     password must not be sent -- least of all as an empty one. */
  check("no password, no passhash", !xml.includes("passhash"));
  check("a new password is sent as its hash",
    C.buildAServersConfigSet(moved, a, { ga1: "abc123" }).includes("<passhash>abc123</passhash>"));

  const adsnXml = C.buildAdsnAgentsConfigSet(
    [{ ...d[0], mapping: [...d[0].mapping, { vport: "V2", port: "2" }] }], d);
  check("an added agent row names the VPort and the port number",
    adsnXml.includes('<mapping type="add"><name>V2</name><port>2</port></mapping>'));
  check("the agent's own port is not confused with a mapping row",
    adsnXml.includes("<port>12345</port>"));

  const probs = (servers, opts) => C.switchServerProblems(servers, opts).map((x) => x.kind);
  check("an enabled server needs an address",
    probs([{ name: "ga1", enable: true, ip: "", mapping: [] }]).includes("noIp"));
  check("a disabled server may be half-filled",
    probs([{ name: "ga1", enable: false, ip: "", mapping: [] }]).length === 0);
  check("a half-filled pair is refused",
    probs([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "P1", vport: "" }] }]).includes("incomplete"));
  check("one VPort cannot come from two ports",
    probs([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "P1", vport: "V1" }, { switchPort: "P2", vport: "V1" }] }])
      .includes("duplicate"));
  /* The shipped config carries sample rows for VPorts no device has; pointing
     at one is a pair that can never match anything. */
  check("a VPort this device does not have is flagged",
    probs([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "P1", vport: "V1000_SAMPLE" }] }],
      { vports: ["V1"] }).includes("unknownVport"));
  /* ...but only as a warning: every device ships with a sample row pointing at
     a VPort it does not have, and refusing the card over it would mean nothing
     on this page could ever be applied. */
  check("an unknown VPort does not block the rest",
    C.switchServerProblems([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "P1", vport: "V1000_SAMPLE" }] }],
      { vports: ["V1"] }).every((x) => x.warn === true));
  check("a real mistake is not a warning",
    C.switchServerProblems([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "", vport: "V1" }] }],
      { vports: ["V1"] }).some((x) => !x.warn));
  check("with no VPort list nothing is flagged as unknown",
    !probs([{ name: "ga1", ip: "1.2.3.4", mapping: [{ switchPort: "P1", vport: "V9" }] }]).includes("unknownVport"));
  check("an agent port has to be a port",
    probs([{ name: "agent1", enable: true, ip: "1.2.3.4", port: "no", mapping: [] }], { kind: "adsn" })
      .includes("badPort"));
  check("an agent's switch port has to be a number",
    probs([{ name: "agent1", ip: "1.2.3.4", port: "1", mapping: [{ vport: "V0", port: "eth0" }] }], { kind: "adsn" })
      .includes("badSwitchPort"));
}

/* ---------- i18n ---------- */
group("i18n");
check("english lookup", makeT("en")("tab.filters") === "Filters");
check("chinese lookup", makeT("zh-TW")("tab.filters") === "篩選器");
check("missing key returns the key", makeT("en")("nope.nope") === "nope.nope");
// A key can exist in both dictionaries yet still hold the English text — that
// slips past a key-only comparison, so compare the values as well.
check("no Chinese entry is left in English", (() => {
  // "down" joins these as a link state shown verbatim; "up" already was, and
  // only escaped this check for being shorter than the four-letter threshold.
  const shared = new Set(["IPv4", "IPv6", "NetFlow", "syslog", "SNMP", "JA3", "JA4", "PID",
    "RSS", "MTU", "pps", "MIB", "GRISM Studio", "Heartbeat", "IPv4 flow", "IPv6 flow", "down", "bypass",
    "MGMT", "MGMT (USB)", "MGMT (M0)", "MEC (S1AP/NGAP · GTP)",
    // the switch server names and the two protocol names, written the same
    // way on both sides
    "ADSN agent", "VPort", "GRISM-APH", "GRISM-A",
    // the hugepage reservation is named after the thing that takes it
    "DPDK hugepages",
    // 3GPP column names, written the same way in both languages
    "MME/AMF UE ID", "RAN UE ID", "PLMN ID", "CELL ID", "SPID",
    "UL GTP TEID", "UL GTP IPv4", "DL GTP TEID", "DL GTP IPv4", "UE IPv4",
    // a language named in itself (the alert e-mail's language)
    "English"]);
  const same = Object.keys(I18N.en).filter((k) =>
    I18N["zh-TW"][k] === I18N.en[k] && !shared.has(I18N.en[k]) && /[A-Za-z]{4,}/.test(I18N.en[k]));
  if (same.length) console.log("    untranslated:", same.join(", "));
  return same.length === 0;
})());
/* The engine counts ports 1-1023 -- FLOW_CACHE_ACTIVE_PORT_MAX is 1024 and the
   test is a strict "<" -- and attributes a session to dport, else sport, else
   not at all. Both languages have to quote that same boundary. */
check("the port-range note quotes 1024 in both languages", ["en", "zh-TW"].every((l) =>
  I18N[l]["sess.portRange"].includes("1024") && I18N[l]["sess.portRangeTip"].includes("1024")));
check("the tip says what happens when neither end qualifies", (() => {
  const en = I18N.en["sess.portRangeTip"];
  return /destination/.test(en) && /source/.test(en) && /(neither|not appear)/.test(en);
})());

check("both dictionaries cover the same keys", (() => {
  const en = Object.keys(I18N.en), zh = Object.keys(I18N["zh-TW"]);
  const missing = en.filter((k) => !zh.includes(k));
  if (missing.length) console.log("    untranslated:", missing.join(", "));
  return missing.length === 0;
})());

/* ---------- chain layout ---------- */
group("chain layout");
{
  const laid = C.layoutChain({ ports: "P0", tree: { id: "b", t: "branch", fids: "F1", fidOp: "or",
    match: { id: "m", t: "out", ports: "P1" }, notmatch: { id: "n", t: "out", ports: "P2" } } });
  check("ingress plus three nodes placed", laid.placed.length === 4);
  // ingress -> test, test -> each side; the ingress edge used to be pushed twice
  check("edges connect them", laid.edges.length === 3);
  check("no edge is drawn twice", new Set(laid.edges.map((e) => e.from + ">" + e.to)).size === laid.edges.length);
  check("canvas has positive size", laid.totalW > 0 && laid.totalH > 0);
  check("match edge labelled", laid.edges.some((e) => e.kind === "match"));
  check("notmatch edge labelled", laid.edges.some((e) => e.kind === "notmatch"));
}


/* ---------- traffic statistics shaping ---------- */
group("traffic statistics");
{
  const sessions = { total: 2400000, concurrent: 44, protocols: [2, 17, 6, 47],
    protocols_concurrent: [17, 22, 4, 1], protocols_concurrent_bytes: [1088, 767433, 78494, 852],
    tcp_ports: [443], tcp_ports_concurrent: [4], tcp_ports_concurrent_bytes: [78494],
    udp_ports: [53, 67, 68, 123, 443], udp_ports_concurrent: [12, 1, 1, 1, 2],
    udp_ports_concurrent_bytes: [3564, 72578, 65286, 230, 43414],
    netflow_count: 29760, netflow_eps: 2 };
  const v4 = C.summarizeSessions(sessions);
  check("session totals read", v4.total === 2400000 && v4.concurrent === 44);
  check("netflow read", v4.netflowCount === 29760 && v4.netflowEps === 2);
  check("usage is concurrent over total", Math.abs(v4.usage - 44 / 2400000) < 1e-12);
  check("zero total gives zero usage", C.summarizeSessions({ total: 0, concurrent: 0 }).usage === 0);
  check("tiny ratios stay readable", C.fmtPct(44 / 2400000) === "0.0018%");
  check("percentages scale up", C.fmtPct(0.5) === "50%" && C.fmtPct(0.05) === "5.0%");
  check("zero percent", C.fmtPct(0) === "0%");
  check("protocols sorted busiest first", v4.protocols[0].key === 17 && v4.protocols[0].concurrent === 22);
  check("protocol bytes aligned", v4.protocols[0].bytes === 767433);
  check("udp ports sorted", v4.udp[0].key === 53 && v4.udp[0].concurrent === 12);
  check("tcp ports read", v4.tcp.length === 1 && v4.tcp[0].key === 443);

  const v6src = { total: 500000, concurrent: 18, next_hdr: [58, 0, 17],
    next_hdr_concurrent: [12, 2, 4], next_hdr_concurrent_bytes: [1655100, 268, 3450345],
    tcp_ports: [], tcp_ports_concurrent: [], tcp_ports_concurrent_bytes: [],
    udp_ports: [547], udp_ports_concurrent: [1], udp_ports_concurrent_bytes: [133],
    netflow_count: 7277, netflow_eps: 0 };
  const v6 = C.summarizeSessions(v6src, { v6: true });
  check("v6 uses next_hdr", v6.protocols[0].key === 58 && v6.protocols[0].concurrent === 12);
  check("v6 empty tcp handled", v6.tcp.length === 0);
  check("null sessions yield null", C.summarizeSessions(null) === null);

  check("protocol names", C.protocolName(6) === "TCP (6)" && C.protocolName(58) === "ICMPv6 (58)");
  check("unknown protocol falls back", C.protocolName(250) === "250");
  check("port service names", C.portLabel(443) === "443 (HTTPS)" && C.portLabel(9999) === "9999");

  const fc = C.summarizeFilterCounters([
    { id: 1, count: 1, try_count: 880197, matched_count: 117940, matched_per_second: 0 },
    { id: 5, count: 2, try_count: 762257, matched_count: 261023, matched_per_second: 0 },
    { id: 4, count: 1, try_count: 0, matched_count: 0, matched_per_second: 0 }]);
  check("filters sorted by matches", fc[0].id === 5);
  check("hit rate computed", Math.abs(fc[1].rate - 117940 / 880197) < 1e-9);
  check("zero evaluations give zero rate", fc[2].rate === 0);

  const svc = C.summarizeFlowServices({ private: [], public: [{ name: "HTTPS (TCP/443,UDP/443)",
    host: [["151.101.193.140", 1, 23106], ["31.13.87.52", 4, 53564]] }] });
  check("service totals summed", svc[0].sessions === 5 && svc[0].bytes === 76670);
  check("hosts sorted by bytes", svc[0].hosts[0].ip === "31.13.87.52");
  check("scope recorded", svc[0].scope === "public");
  check("no services tolerated", C.summarizeFlowServices(undefined).length === 0);

  const ctry = C.summarizeCountries([{ iso_code: "TW", packets: 191323, bytes: 189896597 },
    { iso_code: "US", packets: 108920, bytes: 70444632 }, { iso_code: "AU", packets: 177, bytes: 57763 }]);
  check("countries sorted by bytes", ctry.rows[0].iso === "TW");
  check("totals summed", ctry.totalPackets === 300420);
  check("share computed", Math.abs(ctry.rows[0].share - 189896597 / ctry.totalBytes) < 1e-9);
  // the fields engines 2.11.44 / 2.9.47 add beside the three old ones, and an older box's answer
  const ctry2 = C.summarizeCountries([{ iso_code: "US", packets: 10, bytes: 1000, flows: 3,
    in_packets: 6, in_bytes: 800, out_packets: 4, out_bytes: 200, in_flows: 1, out_flows: 2 }]);
  check("direction fields read", ctry2.rows[0].inBytes === 800 && ctry2.rows[0].outFlows === 2 && ctry2.totalFlows === 3);
  check("an old answer reads as no flow counts", ctry.rows[0].flows === 0 && ctry.totalFlows === 0);
  const ex = C.summarizeCountryExtras({ country_counter: [], mode: "remote",
    local: { packets: 1, bytes: 2, flows: 3 }, unknown: { packets: 0, bytes: 0, flows: 0 } });
  check("remote mode and its buckets", ex.mode === "remote" && ex.local.flows === 3 && ex.unknown.packets === 0 && ex.undirected === null);
  check("an old answer is the both mode", C.summarizeCountryExtras({ country_counter: [] }).mode === "both"
    && C.summarizeCountryExtras(undefined).local === null);
  const nets = C.parseCountryLocalNetworks("10.0.0.0/8, 203.0.113.0/24;198.51.100.7 300.1.1.1 10.0.0.0/33 abc");
  check("local networks parsed", nets.ok.join(" ") === "10.0.0.0/8 203.0.113.0/24 198.51.100.7"
    && nets.bad.join(" ") === "300.1.1.1 10.0.0.0/33 abc");
  const nets6 = C.parseCountryLocalNetworks("2001:db8::/32 ::1 fe80::1/129 2001:db8::1::2 1:2:3:4:5:6:7:8/64 1:2:3 ::ffff:1.2.3.4 2001:db8::/ 12345::1 10.0.0.0/8");
  check("IPv6 local networks parsed", nets6.v6.join(" ") === "2001:db8::/32 ::1 1:2:3:4:5:6:7:8/64 ::ffff:1.2.3.4"
    && nets6.bad.join(" ") === "fe80::1/129 2001:db8::1::2 1:2:3 2001:db8::/ 12345::1" && nets6.ok.length === 5, nets6.bad.join(" "));
  check("an engine says whether it counts IPv6", C.countryIpv6Known({ ipv6: true }) && !C.countryIpv6Known({ ports: [] }));
  check("no local network is no problem", C.parseCountryLocalNetworks("").bad.length === 0
    && C.flowProblems({ flow: true, flowCacheBaseSize: 1, countryLocalNetworks: "" }).length === 0);
  check("a bad local network is a flow problem",
    C.flowProblems({ flow: true, flowCacheBaseSize: 1, countryLocalNetworks: "1.2.3" }).some((p) => /countryLocalNetworks/.test(p.msg)));
  check("local networks ride with the flow args", C.FLOW_ARGS.includes("countryLocalNetworks")
    && C.parseFlowArgs({ args: { countryLocalNetworks: "10.0.0.0/8" } }).countryLocalNetworks === "10.0.0.0/8"
    && C.parseFlowArgs({ args: {} }).countryLocalNetworks === "");

  // the ports the country statistics count (engines 2.11.58 / 2.9.72)
  check("the counted ports ride with the flow args", C.FLOW_ARGS.includes("countryPorts")
    && C.parseFlowArgs({ args: { countryPorts: "P0, P2" } }).countryPorts === "P0,P2" && C.parseFlowArgs({ args: {} }).countryPorts === "");
  check("an engine that knows the setting names its ports", C.countryPortsKnown({ ports: [] }) && !C.countryPortsKnown({ mode: "both" }) && !C.countryPortsKnown(null));
  check("the counted ports read in order", C.summarizeCountryExtras({ ports: ["P10", "P2"] }).ports.join() === "P2,P10"
    && C.summarizeCountryExtras({}).ports.length === 0);
  check("emptied, the element is still sent", /<countryPorts><\/countryPorts>/.test(C.buildArgsConfigSet({ countryPorts: "" })));

  // a port's side: read, compared, and sent only where it changed
  const pbase = [{ name: "P0", description: "", enable: true, side: "" }, { name: "P1", description: "", enable: true, side: "wan" }];
  const pedit = [{ name: "P0", description: "", enable: true, side: "lan" }, { name: "P1", description: "x", enable: true, side: "wan" }];
  check("a side change is a change", C.changedPorts(pbase, pedit).length === 2
    && C.sideChangedPorts(pbase, pedit).map((p) => p.name).join() === "P0");
  const pxml = C.buildPortConfigSet(C.changedPorts(pbase, pedit), pbase);
  check("side sent only where it changed",
    /name="P0"><description><\/description><enable>True<\/enable><side>lan<\/side><\/find>/.test(pxml)
    && /name="P1"><description>x<\/description><enable>True<\/enable><\/find>/.test(pxml));
  check("side read from the config", C.parseInterfacePorts({ interfaces: [{ type: "XFI",
    ports: [{ name: "P0", side: "WAN" }, { name: "P1" }] }] }).map((p) => p.side).join() === "wan,");
  check("clearing the country table is an operator's call", C.minPrivForRequest("/grism/task/clear_country_counter") === C.PRIV.OPERATOR);

  check("country codes resolve to names", C.countryName("TW", "en") === "Taiwan" && C.countryName("JP", "en") === "Japan");
  check("country names localise", C.countryName("US", "zh-TW") === "美國");
  check("unknown codes fall back to the code", C.countryName("XX", "en") === "XX");
  check("non-country values pass through", C.countryName("", "en") === "" && C.countryName("ABC", "en") === "ABC");
  check("regional codes handled", C.countryName("EU", "en") === "European Union");

  const pt = C.summarizePacketTypes({ ipfragment: 252, gtp: 0, gre: 109599, vxlan: 0 });
  check("packet types sorted", pt[0].key === "gre" && pt[0].count === 109599);
  check("zero types kept", pt.some((p) => p.key === "gtp" && p.count === 0));
}

/* ---------- change tracking ---------- */
group("change tracking");
{
  // Re-parsing the same XML hands out fresh cid/node ids; those are editor
  // handles, not configuration, and must not read as edits.
  const xml = '<run><filter id="1" name="a"><find><ip>1.1.1.1</ip></find></filter>' +
    '<output id="1"><port>P1</port></output><chain><in>P0</in><fid>F1</fid><out>O1</out></chain></run>';
  const p1 = C.parseRun(xml); const a = C.normalizeDoc(p1.doc ?? p1);
  const p2 = C.parseRun(C.serializeRun(a)); const b = C.normalizeDoc(p2.doc ?? p2);
  check("a no-op round trip reports no changes", C.diffDoc(a, b).total === 0);
  check("filters are not marked touched", C.diffDoc(a, b).filters.touched.size === 0);
  check("chains are not marked touched", C.diffDoc(a, b).chains.touched.size === 0);
  // a comment above an element is part of what the item writes, so editing it is a change
  const bc = { ...b, filters: b.filters.map((f, i) => i === 0 ? { ...f, _comment: " a note " } : f) };
  check("an edited comment counts as a change", C.diffDoc(a, bc).total === 1 && C.diffDoc(a, bc).filters.touched.has(bc.filters[0].id));
  // every section, including the advanced ones, must survive a round trip clean
  const full = '<run><filter id="1" name="a"><find><ip>1.1.1.1</ip></find></filter>' +
    '<input type="replayPcap"><port>P3</port><filepath>H1/a.pcap</filepath></input>' +
    '<output id="1" name="o"><port>P1</port></output>' +
    '<action type="input-packet-process"><port>P2</port></action>' +
    '<chain><in>P0</in><fid>F1</fid><out>O1</out></chain></run>';
  const f1 = C.parseRun(full); const fa = C.normalizeDoc(f1.doc ?? f1);
  const f2 = C.parseRun(C.serializeRun(fa)); const fb = C.normalizeDoc(f2.doc ?? f2);
  const fd = C.diffDoc(fa, fb);
  check("inputs survive a round trip clean", fd.inputs.count === 0);
  check("outputs survive a round trip clean", fd.outputs.count === 0);
  check("actions survive a round trip clean", fd.actions.count === 0);
  check("a real output edit is still detected", (() => {
    const e = structuredClone(fb); e.outputs[0].port = "P9";
    return C.diffDoc(fa, e).outputs.count === 1;
  })());
  const renamed = structuredClone(b); renamed.filters[0].name = "changed";
  check("a real filter edit is still detected", C.diffDoc(a, renamed).filters.count === 1);
  const rechained = structuredClone(b); rechained.chains[0].ports = "P9";
  check("a real chain edit is still detected", C.diffDoc(a, rechained).chains.count > 0);
}

{
  const base = { filters: [{ id: 1, name: "a" }, { id: 2, name: "b" }],
                 chains: [{ cid: "c1", ports: "P0" }], inputs: [], outputs: [], actions: [] };
  const cur = { filters: [{ id: 1, name: "a" }, { id: 2, name: "EDITED" }, { id: 3, name: "new" }],
                chains: [{ cid: "c1", ports: "P0" }], inputs: [], outputs: [], actions: [] };
  const d = C.diffDoc(base, cur);
  check("added item detected", d.filters.added.length === 1 && d.filters.added[0] === 3);
  check("edited item detected", d.filters.changed.length === 1 && d.filters.changed[0] === 2);
  check("untouched item ignored", !d.filters.touched.has(1));
  check("touched holds added + edited", d.filters.touched.has(2) && d.filters.touched.has(3));
  check("unchanged section is clean", d.chains.count === 0);
  check("total counts every section", d.total === 2);
  const removed = C.diffDoc(base, { ...base, filters: [{ id: 1, name: "a" }] });
  check("removed item detected", removed.filters.removed.length === 1 && removed.filters.removed[0] === 2);
  check("identical docs report no change", C.diffDoc(base, base).total === 0);
  // chains carry no stable id, so they are matched on content: an edited chain
  // reads as one removed and one added, and its row is still badged
  const chEdit = C.diffDoc(base, { ...base, chains: [{ cid: "c1", ports: "P9" }] });
  check("an edited chain is detected", chEdit.chains.count > 0);
  check("the edited chain's row is badged", chEdit.chains.touched.has("c1"));
  check("a chain with a new cid but identical content is unchanged",
    C.diffDoc(base, { ...base, chains: base.chains.map((c) => ({ ...c, cid: "fresh" })) }).chains.count === 0);
  check("sectionChanged helper", C.sectionChanged(d, "filters") && !C.sectionChanged(d, "chains"));
  check("missing sections tolerated", C.diffDoc({}, {}).total === 0);
}

/* ---------- signed-in user ---------- */
group("current user endpoint");
check("bare username body", C.extractUsername("packetx") === "packetx");
check("json body", C.extractUsername('{"username":"packetx","priv":15}') === "packetx");

/* --- account privilege: priv 1 is the read-only account pywww refuses writes for --- */
/* --- what gets selected after a delete --- */
{
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  check("removal picks the next", C.selectAfterRemoval(items, 2) === 3);
  check("removal from the front", C.selectAfterRemoval(items, 1) === 2);
  // the last one has no next: the one before it takes the selection
  check("removal of the last falls back", C.selectAfterRemoval(items, 4) === 3);
  check("single item leaves nothing", C.selectAfterRemoval([{ id: 7 }], 7) === null);
  check("empty list", C.selectAfterRemoval([], 1) === null);
  check("missing key leaves the first", C.selectAfterRemoval(items, 99) === 1);
  check("not an array", C.selectAfterRemoval(undefined, 1) === null);
  // chains are keyed by cid
  const chains = [{ cid: "a" }, { cid: "b" }, { cid: "c" }];
  check("removal by cid", C.selectAfterRemoval(chains, "b", "cid") === "c");
  check("removal of last cid", C.selectAfterRemoval(chains, "c", "cid") === "b");
  // ids need not be contiguous or sorted -- position is what matters
  const gappy = [{ id: 10 }, { id: 3 }, { id: 77 }];
  check("removal by position not id order", C.selectAfterRemoval(gappy, 3) === 77);
}

check("priv from json", C.extractPriv('{"username":"guest","priv":1}') === 1);
check("priv from header string", C.extractPriv({ priv: "1" }) === 1);
check("priv 15 is full", C.extractPriv('{"username":"packetx","priv":15}') === 15);
check("priv absent", C.extractPriv('{"username":"packetx"}') === null);
check("priv from html", C.extractPriv("<html>404</html>") === null);
check("priv from empty header", C.extractPriv({ priv: null }) === null);
check("readonly 1", C.isReadOnlyPriv(1) === true);
check("readonly 15", C.isReadOnlyPriv(15) === false);
// no answer means full access, the way it behaved before the field was read
check("readonly unknown", C.isReadOnlyPriv(null) === false);

/* --- which requests a read-only account must not make --- */
check("submitxml is a write", C.isWriteRequest("/grism/task/submitxml", "POST") === true);
check("submit_instant is a write", C.isWriteRequest("/grism/task/submit_instant", "POST") === true);
check("set_switch_interface is a write", C.isWriteRequest("/grism/task/set_switch_interface", "POST") === true);
{
  const row = (name, speed, fec, extra = {}) => ({ name, speed, fec, enable: true, fecSupport: ["None", "FC", "RS", "RS-544"], fecBySpeed: null, state: "", ...extra });
  check("switch FEC: 100G takes None or RS only", C.switchFecChoices(row("0/13", "100000", "FC")).join() === "None,RS"
    && C.switchFecChoices(row("0/4", "10000", "None")).join() === "None,FC"
    && C.switchFecChoices(row("0/8", "25000", "RS")).join() === "None,FC,RS");
  check("switch FEC: what the device names wins", C.switchFecChoices(row("0/13", "100000", "None", { fecBySpeed: { "100000": ["None"] } })).join() === "None");
  check("switch FEC: a speed change keeps a FEC it can run, else none",
    C.switchSpeedPatch(row("0/13", "25000", "RS"), "100000").fec === "RS"
    && C.switchSpeedPatch(row("0/13", "25000", "FC"), "100000").fec === "None");
  const lent = new Set(["0/12"]);
  check("switch FEC: the impossible pairs, lent and disabled ports aside",
    C.switchFecProblems([row("0/13", "100000", "FC"), row("0/12", "25000", "RS-544"), row("0/4", "10000", "FC"),
      row("0/5", "10000", "RS", { enable: false })], lent).map((r) => r.name).join() === "0/13");
  check("switch: a port in reset was not built", C.switchPortNotBuilt(row("0/13", "100000", "FC", { state: "Reset" }))
    && !C.switchPortNotBuilt(row("0/13", "100000", "None", { state: "Link-Up" }))
    && !C.switchPortNotBuilt(row("0/12", "25000", "None", { state: "Reset", enable: false })));
  const parsed = C.parseSwitchInterfaces({ interfaces: [{ name: "0/13", speed: "100000", fec: "None", fec_oper: "None", state: "Link-Up",
    fec_support: ["None", "RS"], fec_support_by_speed: { "25000": ["None", "FC", "RS"], "100000": ["None", "RS"] } }] })[0];
  check("switch: the new fields are read", parsed.fecOper === "None" && parsed.state === "Link-Up" && parsed.fecBySpeed["25000"].length === 3);
  {
    const info = { supported: true, active: true, cages: [{ port: "0/1", speed: "100000", fec: "RS" }], trunks: [{ port: "0/1", speed: "40000", fec: "None", vlan: 101, ports: ["P1", "P2", "P3", "P20"], use: ["P1", "P20"], server: "ga1" }],
      servers: [{ name: "ga1", enable: true, known: true, ip: "10.0.0.1", user: "packetx", password: true }, { name: "ga2", enable: false, ip: "192.168.1.145", user: "GRISM-T", password: false }] };
    const d = C.gaDraft(info), two = [...d, C.gaNewLink(d, info)], P = (patch) => C.gaProblems([{ ...d[0], ...patch }], info).join();
    check("GRISM-A mode: ports in the order written, ranges and parts", C.gaExpand("P1-3, p20 P9_2").ports.join() === "P1,P2,P3,P20,P9_2" && C.gaExpand("P1,eth0").bad === "eth0" && C.gaExpand("P5-2").bad === "P5-2" && C.gaExpand("").ports.length === 0);
    check("GRISM-A mode: names as ranges", C.gaRanges(["V101", "V102", "V103", "V120"]) === "V101-V103, V120" && C.gaRanges([]) === "" && C.gaRanges(["V9", "V10", "V8"]) === "V8-V10");
    check("GRISM-A mode: the form is what the device has, a port not used stays in its place", d[0].ports === "P1-3, P20" && d[0].off.join() === "P2,P3" && d[0].vlan === "101" && C.gaVlan(d[0], 3) === 104 && d[0].ip === "10.0.0.1" && d[0].pass === "", d);
    check("GRISM-A mode: what the GRISM-A has to say", C.gaSnippet(d[0]) === "<extend_grism><in>P1-3,P20</in><out>P?</out><vlan_id_start>101</vlan_id_start></extend_grism>" && C.gaSnippet({ ports: "P1-48", vlan: "201" }).includes("<in>P1-48</in>"), C.gaSnippet(d[0]));
    check("GRISM-A mode: a second link has a cage and VLANs of its own, and no address of a slot nobody switched on", two[1].port === "0/5" && two[1].vlan === "201" && two[1].ip === "" && C.gaProblems(two, info).length === 0, C.gaProblems(two, info));
    check("GRISM-A mode: a first form", (() => { const f = C.gaDraft({ ...info, active: false })[0]; return f.port === "0/1" && f.speed === "100000" && f.fec === "RS" && f.ports === "P1-48" && f.vlan === "101" && f.off.length === 0 && f.ip === "10.0.0.1" && f.ask; })());
    check("GRISM-A mode: a slot switched off keeps its address when somebody gave it, an image's own is not shown", (() => { const of = (p) => C.gaDraft({ ...info, servers: [{ ...info.servers[0], enable: false, interval: 7, ...p }] })[0];
      const a = of({ known: true }), b = of({ known: false }); return !a.ask && a.ip === "10.0.0.1" && a.every === "7" && !b.ask && b.ip === "" && b.user === "" && C.gaProblems([a], info).length === 0; })());
    check("GRISM-A mode: how often is a number of seconds, on a device that has it", P({ every: "0" }) === "every:0/1" && P({ every: "9999" }) === "every:0/1" && P({ every: "30" }) === "" && P({ every: "" }) === "" && P({ every: "0", ask: false }) === "");
    {
      const servers = [{ name: "ga1", enable: true }, { name: "ga2", enable: false }], m = C.gaMapping(info, servers);
      check("switch mapping: the mode's links are said, not edited, and a slot nobody uses is not offered", m.edit.length === 0 && m.links.length === 1 && m.links[0].vports === "V101, V104" && m.links[0].ports === "P1, P20" && m.links[0].count === 2 && m.links[0].ip === "10.0.0.1" && m.links[0].port === "0/1", m);
      check("switch mapping: a slot in use beside the links can still be switched off", C.gaMapping(info, [servers[0], { name: "ga2", enable: true }]).edit.join() === "ga2");
      check("switch mapping: a link that is not asked has no address", C.gaMapping({ ...info, servers: [{ ...info.servers[0], enable: false }] }, servers).links[0].ip === "");
      check("switch mapping: every other model and mode edits it as before", [null, false, { supported: true, active: false, trunks: info.trunks }, { ...info, trunks: [] }].every((i) => C.gaMapping(i || null, servers) === null));
    }
    check("GRISM-A mode: the address may wait, half of it may not", P({ ip: "", user: "", ask: false }) === "" && P({ ip: "", user: "" }) === "server:0/1" && P({ ip: "", user: "x" }) === "server:0/1" && P({ ip: "10.0.0.9" }) === "pass:0/1" && P({ ip: "10.0.0.9", pass: "p" }) === "" && P({ user: "a&b", pass: "p" }) === "server:0/1");
    check("GRISM-A mode: what the form refuses", P({ off: ["P1", "P2", "P3", "P20"] }) === "pick:0/1" && P({ ports: "P1-60" }) === "count:54" && P({ ports: "x" }) === "ports:x" && P({ vlan: "" }) === "vlan:0/1" && P({ vlan: "4093" }) === "vlan:0/1" && P({ vlan: "1000" }) === "own:1000-1015"
      && C.gaProblems([two[0], { ...two[1], vlan: "104" }], info).join() === "overlap:104");
    check("texts: every key the Studio's pages name is there, in both languages", (() => { const z = makeT("zh-TW"), e = makeT("en");
      const miss = ["GrismStudio.jsx", "AclModule.jsx", "ModulesTab.jsx", "SystemLog.jsx", "SettingsSearch.jsx", "SwitchGrisma.jsx"].flatMap((f) => [...readFileSync(new URL("./" + f, import.meta.url), "utf8").matchAll(/\b(?:t|tr)\("([a-z][\w-]*(?:\.[\w-]+)+)"\)/g)].map((m) => m[1])).filter((k) => z(k) === k || e(k) === k);
      return miss.length === 0; })());
    const zh = makeT("zh-TW"), en = makeT("en"), keys = [...readFileSync(new URL("./SwitchGrisma.jsx", import.meta.url), "utf8").matchAll(/"(set\.ga\.[\w.]+\w)"/g)].map((m) => m[1]).concat(["ports", "count", "pick", "vlan", "overlap", "own", "server", "pass", "every"].map((k) => "set.ga.p." + k), "set.switchMode.grism-a", "set.swGa", "set.swGaNoIp", "set.swGaGo", "set.swGaNote", "set.swGaAgent", "set.swGaCount");
    check("GRISM-A mode: every text in both languages", keys.length > 30 && keys.every((k) => zh(k) !== k && en(k) !== k && zh(k) !== en(k)), keys.filter((k) => zh(k) === k || en(k) === k));
    check("GRISM-A mode: the device's refusals in Chinese", ["run.xml uses V0, V1; run2.xml uses V3: these V ports go away with this change, and the packet engine loads nothing of a configuration that names a port it does not have. Take them out of it first",
      "0/1: the password of the GRISM-A's account is needed", "0/1: the GRISM-A is asked every 1 to 3600 seconds", "the settings were not taken over within 20 s: see the log, then apply again", "VLAN 140 is on both links (0/1 and 0/5): each GRISM-A needs a range of its own", "a change of the switch is still under way"].every((m) => /[\u4e00-\u9fff]/.test(C.deviceMsg(m, "zh-TW")) && !/ (is|the|these) /.test(C.deviceMsg(m, "zh-TW"))));
    check("GRISM-A mode: the file and the mode", C.switchModeFile("grism-a") === "grism-a.config" && C.switchModeOfFile("grism-a.config") === "grism-a" && C.switchModeIssue("grism-a.config", "grism-a") === null && C.switchModeIssue("grism-a.config", "normal")?.kind === "args");
    check("GRISM-A mode: the call is a setting", C.minPrivForRequest("/grism/task/set_switch_interface_grisma", "POST") === C.PRIV.CONFIG);
  }
  check("switch: the mode is the file the switch reads", C.switchModeOfFile("normal.config") === "normal"
    && C.switchModeOfFile("custom.config") === "custom" && C.switchModeOfFile("grism-3x50g-lag_8x25g.config") === "custom"
    && C.switchModeOfFile("") === "" && C.switchModeOfFile(undefined) === "");
  check("switch: the page says when <args> or the file disagree with the switch",
    C.switchModeIssue("normal.config", "normal") === null && C.switchModeIssue("", "custom") === null
    && C.switchModeIssue("custom.config", "normal")?.kind === "args" && C.switchModeIssue("custom.config", "normal").mode === "custom"
    && C.switchModeIssue("custom.config", "") === null && C.switchModeIssue("normal.config", "custom")?.configured === "custom"
    && C.switchModeIssue("grism-3x50g-lag_8x25g.config", "custom")?.kind === "file");
  check("switch: the service answer names the file it reads",
    C.cpssService({ active: "active", config: "custom.config", configured: "normal" }).config === "custom.config"
    && C.cpssService({ active: "active" }).config === "" && C.cpssService(null).configured === "");
}
check("del_storage_file is a write", C.isWriteRequest("/grism/task/del_storage_file?name=a", "POST") === true);
check("save_xml is a write", C.isWriteRequest("/grism/task/save_xml", "POST") === true);
check("reboot is a write", C.isWriteRequest("/grism/task/reboot") === true);
check("halt is a write", C.isWriteRequest("/grism/task/halt") === true);
check("restore is a write", C.isWriteRequest("/grism/task/restore", "POST") === true);
check("upload_pcap is a write", C.isWriteRequest("/grism/task/upload_pcap_file", "POST") === true);
check("firmware download is a write", C.isWriteRequest("/grism/task/update_download?version=1", "GET") === true);
// changing your own password writes to the account, not to the configuration
check("change_password allowed", C.isWriteRequest("/change_password", "POST") === false);
check("get_config is not", C.isWriteRequest("/grism/task/get_config") === false);
check("get_statistics posted is not", C.isWriteRequest("/grism/task/get_statistics_json", "POST") === false);
check("get_filter_counter is not", C.isWriteRequest("/grism/task/get_filter_counter", "GET") === false);
check("update_check is not", C.isWriteRequest("/grism/task/update_check") === false);
check("backup is not", C.isWriteRequest("/grism/task/backup") === false);
// sign-in and sign-out must survive, or a read-only session could not end
check("login allowed", C.isWriteRequest("/direct_login", "POST") === false);
check("logout allowed", C.isWriteRequest("/logout", "POST") === false);
// an unknown POST to the task API is a write until something says otherwise
check("unknown task POST", C.isWriteRequest("/grism/task/frobnicate", "POST") === true);
check("absolute url", C.isWriteRequest("https://d/grism/task/submitxml", "POST") === true);
check("object payload", C.extractUsername({ username: "packetx" }) === "packetx");
check("capitalised key", C.extractUsername({ User: "admin" }) === "admin");
check("nested under args", C.extractUsername({ args: { username: "a1" } }) === "a1");
check("html error page ignored", C.extractUsername("<html>404</html>") === "");
check("empty and null ignored", C.extractUsername("") === "" && C.extractUsername(null) === "");
check("whitespace trimmed", C.extractUsername("  packetx  ") === "packetx");

group("session cookie");
check("username read from the cookie", C.signedInUser("a=1; X-PacketX-Username=packetx; b=2") === "packetx");
check("percent-encoding decoded", C.signedInUser("X-PacketX-Username=admin%40site") === "admin@site");
check("absent cookie yields empty", C.signedInUser("a=1; b=2") === "");
check("prefix names don't match", C.readCookie("X-PacketX-User", "X-PacketX-Username=zzz") === "");
check("surrounding spaces tolerated", C.signedInUser(" X-PacketX-Username = packetx ".replace(" = ", "=")) === "packetx");

/* ---------- port ordering ---------- */
group("port ordering");
check("virtual ports first, then physical, then the rest",
  C.sortPortNames(["P10", "P2", "V1", "P0", "V0", "H1", "P1", "V10", "V2"]).join(" ")
  === "V0 V1 V2 V10 P0 P1 P2 P10 H1");
check("numeric, not lexical", C.sortPortNames(["P10", "P9"]).join(" ") === "P9 P10");
check("already sorted stays put", C.sortPortNames(["V0", "P0"]).join(" ") === "V0 P0");
check("does not mutate its input", (() => { const a = ["P1", "V0"]; C.sortPortNames(a); return a[0] === "P1"; })());

/* ---------- module wiring (guards against the split-file class of bug) ---------- */
group("module wiring");
{
  // Every name grism-core exports and GrismStudio.jsx references must actually be
  // imported there. A missing import is a ReferenceError at render — a blank page.
  const fs = await import("node:fs");
  const jsx = fs.readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  const exported = Object.keys(C);
  const importBlock = jsx.match(/import \{\n([\s\S]*?)\n\} from "\.\/grism-core\.js";/);
  check("JSX imports from grism-core", !!importBlock);
  const imported = new Set((importBlock ? importBlock[1] : "").split(",").map((x) => x.trim()).filter(Boolean));
  // names defined locally inside the JSX shadow the core ones
  const local = new Set();
  for (const m of jsx.matchAll(/^(?:export default )?(?:function|class) ([A-Za-z_$][\w$]*)/gm)) local.add(m[1]);
  for (const m of jsx.matchAll(/^(?:const|let) (.+)$/gm))
    for (const d of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*=/g)) local.add(d[1]);
  const missing = exported.filter((n) =>
    !imported.has(n) && !local.has(n) &&
    new RegExp("(?<![\\w.$])" + n.replace(/[$]/g, "\\$&") + "(?![\\w$])").test(jsx));
  if (missing.length) console.log("    not imported:", missing.join(", "));
  check("every core name used in the JSX is imported", missing.length === 0);
}

/* ---------- grismXmlProblems actually checks ---------- */
group("grismXmlProblems");
{
  // It read .filters off parseRun's {doc, warnings} wrapper and handed each
  // filter object to filterProblems, which wants the tree at .root. Both were
  // undefined, so every well-formed document passed and the editor's "XML is
  // valid" meant nothing.
  const bad = (xml) => C.grismXmlProblems(xml);
  check("catches a malformed address",
    bad('<run><filter id="2"><or><find name="ip.src" content="999.1.1.1"/></or></filter></run>').length === 1);
  check("catches a malformed ja4",
    bad('<run><filter id="3"><or><find name="tls.handshake.ja4" content="nope"/></or></filter></run>').length === 1);
  check("names which filter the problem is in",
    bad('<run><filter id="7"><or><find name="ip.src" content="999.1.1.1"/></or></filter></run>')[0].scope === "F7");
  check("passes a valid ja4",
    bad('<run><filter id="4"><or><find name="tls.handshake.ja4" content="t13d1516h2_8daaf6152771_b186095e22b6"/></or></filter></run>').length === 0);
  check("passes an empty blacklist shell",
    bad('<run><filter id="778" blockifempty="yes"><or></or></filter></run>').length === 0);
  check("still reports unbalanced tags", bad("<run><unclosed>").length === 1);

  // parseRun already spots these; grismXmlProblems was dropping its warnings,
  // so a typo read as a clean document and the editor said "XML is valid"
  // vocabulary complaints are reported but must not block: this build's FIELDS
  // list can lag a firmware that knows a newer field
  check("an unknown field does not block submitting",
    C.grismStructureError('<run><filter id="1"><or><find name="nosuch.field" content="x"/></or></filter></run>') === "");
  check("a misspelled element does not block either",
    C.grismStructureError('<run><filtr id="1"><or></or></filtr></run>') === "");
  check("reads without a filter or field to name",
    C.problemLine({ scope: "vocab", msg: 'unknown find field "x"' }) === 'unknown find field "x"');
  check("names the filter and field when it has them",
    C.problemLine({ scope: "F7", label: "Source IP", msg: "IPv4 or CIDR" }) === "F7 Source IP — IPv4 or CIDR");
  check("reports an unknown field name",
    bad('<run><filter id="1"><or><find name="nosuch.field" content="x"/></or></filter></run>')
      .some((p) => /unknown find field/.test(p.msg)));
  check("reports a misspelled element",
    bad('<run><filtr id="1"><or></or></filtr></run>').some((p) => /unexpected top-level/.test(p.msg)));
  check("reports a stray tag inside a filter",
    bad('<run><filter id="1"><or><bogus/></or></filter></run>')
      .some((p) => /unexpected element/.test(p.msg)));
  check("reports junk at the top level",
    bad("<run><nonsense/></run>").some((p) => /unexpected top-level/.test(p.msg)));
  // and none of that may fire on a real configuration
  check("a real blacklist shell stays clean",
    bad('<run><filter id="778" blockifempty="yes"><or></or></filter></run>').length === 0);
  check("an empty run is clean", bad("<run></run>").length === 0);
}

/* ---------- what may be submitted ---------- */
group("grism structure check");
{
  // A well-formed but non-GRISM document used to pass the editor's only gate
  // and could be sent to the device.
  check("refuses a document with no <run>",
    C.grismStructureError("<foo><bar/></foo>") === "no <run> element found");
  check("refuses unbalanced tags", !!C.grismStructureError("<run><unclosed>"));
  check("refuses an empty file", !!C.grismStructureError(""));
  check("refuses plain text", !!C.grismStructureError("hello world"));
  // a fragment with a questionable value is reported but still submittable
  check("allows a fragment with a bad field value",
    C.grismStructureError('<run><filter id="2"><or><find name="ip.src" content="999.1.1.1"/></or></filter></run>') === "" &&
    C.grismXmlProblems('<run><filter id="2"><or><find name="ip.src" content="999.1.1.1"/></or></filter></run>').length === 1);
  check("allows a valid fragment",
    C.grismStructureError('<run><filter id="1"><or></or></filter></run>') === "");
}

/* ---------- the right document in the right box ---------- */
group("root element check");
{
  check("accepts a configSet", C.rootElementError('<configSet reboot="no"><ifcfgs/></configSet>', "configSet") === "");
  // the device-settings box posts to submit_config, which wants a configSet
  check("refuses a run.xml pasted into the settings box",
    C.rootElementError('<run><filter id="1"><or></or></filter></run>', "configSet")
      === "expected a <configSet> document, found <run>");
  check("refuses an unrelated document", !!C.rootElementError("<foo/>", "configSet"));
  check("reports syntax first", C.rootElementError("<configSet><unclosed>", "configSet") === "tags aren't balanced");
  check("refuses an empty box", !!C.rootElementError("", "configSet"));
}

/* ---------- validation against the device's run.xsd ---------- */
group("run.xsd validation");
{
  const { readFileSync, existsSync } = await import("node:fs");
  const XSD = "/data/Grism/doc/run.xsd";
  const schema = existsSync(XSD) ? C.parseXsd(readFileSync(XSD, "utf8")) : null;
  check("reads the shipped schema", !!schema);
  if (schema) {
    check("knows what may sit inside run",
      ["filter", "input", "action", "output", "chain"].every((n) => schema.elements.run.inline.children.has(n)));
    check("carries the field vocabulary", schema.simpleTypes.fieldType?.enums?.size >= 116);
    check("the vocabulary includes the JA4 fields",
      ["tls.handshake.ja4", "tls.handshake.ja4s_c"].every((f) => schema.simpleTypes.fieldType.enums.has(f)));

    const v = (xml) => C.validateAgainstXsd(xml, schema);
    check("accepts a plain filter", v('<run><filter id="1"><or></or></filter></run>').length === 0);
    check("accepts a JA4 filter",
      v('<run><filter id="1"><or><find name="tls.handshake.ja4" content="t13d1516h2_8daaf6152771_b186095e22b6"/></or></filter></run>').length === 0);
    // <f> is declared substitutionGroup="find" and stands wherever find does
    check("accepts the shorthand form", v('<run><filter id="1"><or><f n="ip.src" c="1.1.1.1"/></or></filter></run>').length === 0);

    check("rejects a misspelled element", v('<run><filtr id="1"><or></or></filtr></run>').length === 1);
    check("rejects junk at the top level", v("<run><nonsense/></run>").length === 1);
    check("rejects a stray tag inside a filter",
      v('<run><filter id="1"><or><bogus/></or></filter></run>').length === 1);
    check("rejects an undeclared attribute",
      v('<run><filter id="1" bogusattr="x"><or></or></filter></run>').length === 1);
    check("rejects a field name the firmware does not have",
      v('<run><filter id="1"><or><find name="nosuch.field" content="x"/></or></filter></run>').length === 1);
    check("rejects a relation the schema does not allow",
      v('<run><filter id="1"><or><find name="ip.src" relation="~~" content="1.1.1.1"/></or></filter></run>').length === 1);
    check("says where the problem sits",
      /filter > or > find/.test(C.xsdProblemLine(
        v('<run><filter id="1"><or><find name="nosuch.field" content="x"/></or></filter></run>')[0])));
    check("rejects a document that is not a run", v("<foo/>").length === 1);
    // finds straight inside <filter> (pywww's blank-module placeholder before 1.50.64): the
    // engine ORs them, run.xsd wants a group -- read as one <or>, written back valid
    check("a bare find inside <filter> is what run.xsd refuses", v('<run><filter id="8001"><find name="ip.src" relation="==" content="0.0.0.0/32"/></filter></run>').length === 1);
    const bare = C.parseRun('<run>\n  <!-- grism-module mec#1 {"slot":0} -->\n  <filter id="8001" name="mec module: not configured yet" sessionBase="no">\n' +
      '      <find name="ip.src" relation="==" content="0.0.0.0/32" />\n  </filter>\n</run>').doc;
    const bareXml = C.serializeRun(bare);
    check("…read as one <or> group", bare.filters[0].root.t === "or" && bare.filters[0].root.children.length === 1 && bare.filters[0].root.children[0].val === "0.0.0.0/32");
    check("…written back inside <or>, which run.xsd takes", /<filter id="8001"[^>]*>\s*<or>\s*<find name="ip.src"/.test(bareXml) && v(bareXml).length === 0, bareXml);
    check("…the module marker above it kept", /<!-- grism-module mec#1 \{"slot":0\} -->\s*<filter id="8001"/.test(bareXml));
    const two = C.parseRun('<run><filter id="5"><!-- a --><find name="ip.src" content="1.1.1.1"/><!-- b --><f n="ip.dst" c="2.2.2.2"/><!-- c --></filter></run>').doc.filters[0];
    check("…several bare finds all kept, ORed, with their comments", two.root.t === "or" && two.root.children.map((c) => c.field + "=" + c.val).join(",") === "ip.src=1.1.1.1,ip.dst=2.2.2.2"
      && JSON.stringify(two._head) === '[" a "]' && JSON.stringify(two.root.children[1]._comments) === '[" b "]' && JSON.stringify(two._foot) === '[" c "]', JSON.stringify(two));
    const grouped = C.parseRun('<run><filter id="6"><and><find name="ip.src" content="1.1.1.1"/><find name="tcp.port" content="80"/></and></filter></run>').doc.filters[0];
    check("…a filter with its own group is read as before", grouped.root.t === "and" && grouped.root.children.length === 2);
    // <find id="N">: optional, the number the matched-packet syslog names (find_id=); the
    // Studio dropped it on read and write until 2.451.0
    const withIds = C.parseRun('<run><filter id="10003"><or>\n<find id="4083440" name="http.request.url" relation="==" content="a.com/x"/>\n' +
      '<find name="http.request.url" relation="==" content="b.com/y"/>\n<f id="7" n="http.request.url" c="c.com/z"/>\n</or></filter></run>').doc;
    const idKids = withIds.filters[0].root.children;
    check("find id: read off <find> and <f>, absent where the file has none",
      idKids[0].findId === "4083440" && idKids[1].findId === undefined && idKids[2].findId === "7", JSON.stringify(idKids));
    const idXml = C.serializeRun(withIds);
    check("find id: written first, as hand-written lists have it, and only where there is one",
      /<find id="4083440" name="http.request.url" relation="==" content="a\.com\/x" \/>/.test(idXml)
      && /<find name="http.request.url" relation="==" content="b\.com\/y" \/>/.test(idXml)
      && /<find id="7" name="http.request.url"/.test(idXml), idXml);
    check("find id: what is written passes run.xsd", v(idXml).length === 0, JSON.stringify(v(idXml)));
    check("find id: the round trip is stable", C.serializeRun(C.parseRun(idXml).doc) === idXml);
    check("find id: optional, a number 0..2147483647",
      C.findIdProblem("") === null && C.findIdProblem(undefined) === null && C.findIdProblem("0") === null
      && C.findIdProblem(" 12 ") === null && C.findIdProblem("2147483647") === null
      && C.findIdProblem("2147483648") !== null && C.findIdProblem("12a") !== null && C.findIdProblem("1 2") !== null && C.findIdProblem("-1") !== null);
    const badId = structuredClone(withIds.filters[0]); badId.root.children[1].findId = "x9";
    check("find id: a bad one is a problem of the filter", C.filterProblems(badId.root, []).some((p) => /find id/.test(p.msg))
      && C.filterProblems(withIds.filters[0].root, []).length === 0);
    const idEdited = structuredClone(withIds); idEdited.filters[0].root.children[0].findId = "4083441";
    check("find id: a changed id is a change to submit", C.diffDoc(withIds, idEdited).filters.changed.includes(10003));
    const idDropped = structuredClone(withIds); idDropped.filters[0].root.children[0].findId = "";
    check("find id: an emptied one is written without the attribute", !/4083440/.test(C.serializeRun(idDropped)) && /<find name="http.request.url" relation="==" content="a\.com\/x"/.test(C.serializeRun(idDropped)));
    {
      const en = makeT("en"), zh = makeT("zh-TW");
      check("find id: the field's words in both languages", ["flt.findIdPh", "flt.findIdTip"].every((k) => en(k) !== k && zh(k) !== k && en(k) !== zh(k)));
    }
    // no schema to check against must not mean everything is wrong
    check("passes everything when there is no schema", C.validateAgainstXsd("<run><anything/></run>", null).length === 0);
    check("a schema it cannot read comes back null", C.parseXsd("<notaschema/>") === null && C.parseXsd("") === null);
  }
}

/* ---------- a new chain ---------- */
group("new chain");
{
  // it used to start as a branch on F1 with one side unspecified, which had to
  // be taken apart whenever the chain was not about filtering
  const c = C.mkChain("P3", "P7");
  check("is ingress to output, with no branch", c.tree.t === "out" && c.ports === "P3");
  check("sends to the port it was given", c.tree.ports === "P7");
  check("has no filter on it", c.tree.fids === undefined);
  check("takes the first two ports", C.firstTwoPorts(["P0", "P1", "P2"]).join() === "P0,P1");
  check("copes with one port", C.firstTwoPorts(["P5"]).join() === "P5,P5");
  check("copes with none", C.firstTwoPorts([]).join() === "P0,P1" && C.firstTwoPorts(null).join() === "P0,P1");
  check("ignores blanks", C.firstTwoPorts(["", "V1", "V2"]).join() === "V1,V2");
  check("a chain still validates", C.chainProblems(C.mkChain("P0", "P1").tree, []).length === 0);
  // grismXmlProblems handed chainProblems the chain instead of its tree, and
  // doc instead of the list to fill, so chain faults were never reported
  check("a branch with no filter chosen is reported",
    C.grismXmlProblems('<run><chain><in>P0</in><fid></fid><match><out>P1</out></match></chain></run>')
      .some((p) => /filter/.test(p.msg)));
}

/* ---------- filter condition pickers ---------- */
group("filter condition pickers");
{
  // a new condition starts on the field the previous one used
  check("inherits the previous field",
    C.lastFindField({ children: [{ t: "find", field: "ip.src" }, { t: "find", field: "country.iso_code" }] })
      === "country.iso_code");
  check("skips groups when looking back",
    C.lastFindField({ children: [{ t: "find", field: "tcp.port" }, { t: "or", children: [] }] }) === "tcp.port");
  check("falls back for the first condition",
    C.lastFindField({ children: [] }) === "ip.addr" && C.lastFindField(null) === "ip.addr");
  check("mkFind honours the field", C.mkFind("country.iso_code").field === "country.iso_code");
  check("mkFind refuses a field that does not exist", C.mkFind("nope.field").field === "ip.addr");
  check("mkFind picks a relation the field allows",
    C.relationsFor(C.FIELD_INDEX[C.mkFind("country.iso_code").field].kind).includes(C.mkFind("country.iso_code").rel));

  const cs = C.countryOptions("en");
  check("lists the world", cs.length > 200);
  check("carries code and name", cs.find((c) => c.code === "TW")?.name === "Taiwan");
  // sorted by code: the name order changes with the interface language
  check("ordered by code", cs.map((c) => c.code).join() === cs.map((c) => c.code).sort().join());
  check("includes the non-ISO regions the device emits",
    ["EU", "ZZ"].every((c) => cs.some((o) => o.code === c)));
  check("follows the interface language", C.countryOptions("zh-TW").find((c) => c.code === "TW")?.name !== "Taiwan");

  const cfg = { ifcfgs: [{ role: "management", name: "M0" }, { role: "data", name: "X" }, { role: "Management", name: "M1" }] };
  check("finds the management interfaces", C.mgmtPortNames(cfg).join() === "M0,M1");
  check("ignores anything else", !C.mgmtPortNames(cfg).includes("X"));
  check("survives a config without ifcfgs", C.mgmtPortNames({}).length === 0 && C.mgmtPortNames(null).length === 0);

  // the firmware resolves all three through the same port-name lookup, but a
  // management interface only makes sense for link-down
  check("ingress port lists the data ports only",
    C.portOptionsForField("grism.srcport", ["P0", "P1"], ["M0"]).join() === "P0,P1");
  check("link down also lists the management interfaces",
    C.portOptionsForField("grism.port.linkdown", ["P0", "P1"], ["M0"]).join() === "P0,P1,M0");
  check("flow ingress port is data only",
    C.portOptionsForField("flowtable.inport", ["P0"], ["M0"]).join() === "P0");
  check("knows which fields get a port picker",
    C.PORT_PICKER_FIELDS.has("grism.srcport") && C.PORT_PICKER_FIELDS.has("grism.port.linkdown") &&
    !C.PORT_PICKER_FIELDS.has("ip.src"));
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} prompts for a country`, !!I18N[lang]["flt.pickCountry"]);
  check(`${lang} prompts for a port`, !!I18N[lang]["flt.pickPort"]);
}

/* ---------- LAN bypass ---------- */
group("LAN bypass");
{
  // the model reads "G8S" in the config and "GRISM-G8S" on screen, so the match
  // has to be a substring
  check("recognises a G8S", C.bypassSupport("G8S")?.model === "G8S" &&
    C.bypassSupport("GRISM-G8S")?.model === "G8S");
  check("recognises a T12S", C.bypassSupport("T12S")?.model === "T12S" &&
    C.bypassSupport("GRISM-T12S")?.model === "T12S");
  check("says nothing for a model without the relays",
    C.bypassSupport("HL1") === null && C.bypassSupport("KOB3400") === null &&
    C.bypassSupport("") === null && C.bypassSupport(null) === null);
  // T12S must not match the G8S rule by accident
  check("the two do not overlap", C.bypassSupport("T12S").model === "T12S");

  check("G8S pairs are P0/P1 and P4/P5",
    C.bypassSupport("G8S").pairs.map((p) => p.ports.join("/")).join() === "P0/P1,P4/P5");
  check("T12S pairs are P8/P9 and P10/P11",
    C.bypassSupport("T12S").pairs.map((p) => p.ports.join("/")).join() === "P8/P9,P10/P11");

  check("endpoints are named after the model",
    C.bypassStatusUrl("g8s", 1) === "/grism/task/get_g8s_hwbypass1_status" &&
    C.bypassModeUrl("t12s", 2) === "/grism/task/set_t12s_hwbypass2_mode");

  check("reads the device's answer", C.parseBypassStatus("1") === true &&
    C.parseBypassStatus("0") === false && C.parseBypassStatus(" 1 ") === true);
  // a relay whose state could not be read must not be drawn as normal
  check("an unreadable relay is unknown, not normal",
    C.parseBypassStatus("") === null && C.parseBypassStatus("oops") === null &&
    C.parseBypassStatus(null) === null);

  /* G8 (SCB3240): one pair on the two right-hand ports, endpoints with no
     model in their name, and an i2c register that speaks 7 and 9. */
  const g8 = C.bypassSupport("G8");
  check("recognises a G8", g8?.model === "G8" && C.bypassSupport("GRISM-G8")?.model === "G8");
  check("G8 has one pair, P6/P7",
    g8.pairs.map((p) => p.ports.join("/")).join() === "P6/P7");
  // "G8S" contains "G8": the longer name has to win or a G8S gets one pair on
  // ports it does not have
  check("a G8S is not read as a G8", C.bypassSupport("G8S").model === "G8S" &&
    C.bypassSupport("GRISM-G8S").model === "G8S");
  check("G8 uses the unprefixed endpoints",
    C.bypassStatusUrl(g8.key, 1) === "/grism/task/get_hwbypass_status" &&
    C.bypassModeUrl(g8.key, 1) === "/grism/task/set_hwbypass_mode");
  check("G8 sends 7 for bypass and 9 for normal",
    C.bypassValue(g8, true) === "7" && C.bypassValue(g8, false) === "9");
  check("everything else still sends 1 and 0",
    C.bypassValue(C.bypassSupport("T12S"), true) === "1" &&
    C.bypassValue(C.bypassSupport("G8S"), false) === "0" &&
    C.bypassValue(undefined, true) === "1");
  check("G8 reads 7 and 9 back",
    C.parseBypassStatus("7", g8) === true && C.parseBypassStatus("9", g8) === false &&
    C.parseBypassStatus("1", g8) === null && C.parseBypassStatus("", g8) === null);
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} labels a bypass pair`, !!I18N[lang]["set.bypassPair"]);
  // the switch sits among staged fields, so the dialog has to say it is not one
  check(`${lang} says the switch is immediate`, !!I18N[lang]["set.bypassConfirmNow"]);
  check(`${lang} says what each direction does`,
    !!I18N[lang]["set.bypassConfirmOn"] && !!I18N[lang]["set.bypassConfirmOff"]);
}

/* ---------- saved configurations ---------- */
group("saved configurations");
{
  const NAME = "map.0_4.0_1752200689747.0_dGVzdDEy.0_1313.xml";
  const p = C.parseSaveXmlName(NAME);
  check("reads the slot, time, description and size",
    p.slot === 4 && p.saved === 1752200689747 && p.description === "test12" && p.size === 1313);
  check("round-trips a name",
    C.buildSaveXmlName({ description: p.description, slot: p.slot, timestamp: p.saved, size: p.size }) === NAME);
  check("survives a name in none of the known shapes",
    C.parseSaveXmlName("whatever.xml").slot === null && C.parseSaveXmlName("").description === "");
  check("decodes an empty description slot",
    C.parseSaveXmlName("map.0_1.0_100.0_.0_5.xml").description === "");

  // btoa cannot encode this, which is why descriptions moved beside the files
  const cjk = String.fromCharCode(0x6e2c, 0x8a66);
  const named = C.buildSaveXmlName({ description: cjk, slot: 2, timestamp: 5, size: 7 });
  check("leaves the name's description empty when it cannot be encoded",
    named === "map.0_2.0_5.0_.0_7.xml" && C.parseSaveXmlName(named).description === "");
  check("still encodes one the old console can read",
    C.parseSaveXmlName(C.buildSaveXmlName({ description: "abc", slot: 1, timestamp: 2, size: 3 })).description === "abc");

  const payload = { files: [
    { name: "map.0_1.0_100.0_.0_5.xml", description: "one", size: 5, mtime: 10, slot: 1, saved: 100 },
    { name: "map.0_2.0_300.0_.0_7.xml", description: "two", size: 7, mtime: 30, slot: 2, saved: 300 }] };
  check("newest first", C.savedConfigsFrom(payload).map((f) => f.slot).join() === "2,1");
  check("carries description, size and time",
    C.savedConfigsFrom(payload)[0].description === "two" && C.savedConfigsFrom(payload)[0].mtime === 30);
  // an older device answers names only, and everything has to come from them
  const legacy = C.savedConfigsFrom({ save_xml_list: ["map.0_3.0_200.0_Mw==.0_9.xml"] });
  check("falls back to the name on an older device",
    legacy.length === 1 && legacy[0].description === "3" && legacy[0].size === 9 && legacy[0].mtime === null);
  check("a junk payload lists nothing",
    C.savedConfigsFrom(null).length === 0 && C.savedConfigsFrom({}).length === 0);

  check("reuses the lowest free slot", C.nextSaveSlot([{ slot: 1 }, { slot: 3 }]) === 2);
  check("starts at one", C.nextSaveSlot([]) === 1 && C.nextSaveSlot(null) === 1);
  check("ignores rows with no slot", C.nextSaveSlot([{ slot: null }, { slot: 1 }]) === 2);

  check("formats a time", /\d/.test(C.formatSavedTime(1752200745, "en")));
  check("says nothing for a missing time",
    C.formatSavedTime(0) === "" && C.formatSavedTime(null) === "" && C.formatSavedTime("x") === "");
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} names the saved configurations`, !!I18N[lang]["sv.title"]);
  check(`${lang} warns that loading replaces the screen`, !!I18N[lang]["sv.loadBody"]);
}

/* ---------- extra running-config files (run1.xml…run15.xml) ---------- */
group("extra running-config files");
{
  check("offers exactly run1…run15", C.extraRunFileNames().length === 15 &&
    C.extraRunFileNames()[0] === "run1.xml" && C.extraRunFileNames()[14] === "run15.xml");
  check("accepts the whole range", C.extraRunFileNames().every((n) => C.isExtraRunFile(n)));
  check("rejects run16.xml", !C.isExtraRunFile("run16.xml"));
  check("rejects run0.xml", !C.isExtraRunFile("run0.xml"));
  // run.xml is edited on the export pane itself, so it must not appear in this list
  check("rejects run.xml", !C.isExtraRunFile("run.xml"));
  // the user asked for js files to be left out entirely
  check("rejects common.js", !C.isExtraRunFile("common.js") && !C.isExtraRunFile("mec.js"));
  check("rejects a traversing name", !C.isExtraRunFile("../run1.xml"));

  check("free names skip the taken ones",
    C.freeExtraRunFileNames(["run1.xml", "run3.xml"]).slice(0, 3).join() === "run2.xml,run4.xml,run5.xml");
  check("free names run out when all fifteen exist",
    C.freeExtraRunFileNames(C.extraRunFileNames()).length === 0);

  // the device sends both shapes; sizes come from the newer one
  const payload = { file_list: ["run.xml", "run1.xml", "run2.xml", "common.js"],
    files: [{ name: "run.xml", size: 3307 }, { name: "run1.xml", size: 2230654 },
            { name: "run2.xml", size: 94 }, { name: "common.js", size: 4890 }] };
  const listed = C.extraRunFilesFrom(payload);
  check("keeps only the extra xml files", listed.length === 2 && listed[0].name === "run1.xml");
  // the device lists alphabetically, which puts run10 between run1 and run2
  check("orders by number, not alphabetically",
    C.extraRunFilesFrom({ files: [{ name: "run10.xml", size: 1 }, { name: "run2.xml", size: 1 },
                                  { name: "run1.xml", size: 1 }, { name: "run15.xml", size: 1 }] })
      .map((f) => f.name).join() === "run1.xml,run2.xml,run10.xml,run15.xml");
  check("orders an older device's listing too",
    C.extraRunFilesFrom({ file_list: ["run10.xml", "run2.xml"] })
      .map((f) => f.name).join() === "run2.xml,run10.xml");
  check("carries the sizes through", listed[0].size === 2230654 && listed[1].size === 94);
  const legacy = C.extraRunFilesFrom({ file_list: ["run1.xml", "run.xml"] });
  check("an older device without sizes still lists", legacy.length === 1 && legacy[0].size === null);
  check("a junk payload lists nothing", C.extraRunFilesFrom(null).length === 0 &&
    C.extraRunFilesFrom({}).length === 0);

  check("a small file is editable", C.isExtraRunFileEditable(94));
  check("the limit itself is editable", C.isExtraRunFileEditable(C.EXTRA_RUN_FILE_EDIT_LIMIT));
  check("one byte over is not", !C.isExtraRunFileEditable(C.EXTRA_RUN_FILE_EDIT_LIMIT + 1));
  // Number(null) is 0, which would read as "small enough" -- unknown must not guess
  check("an unknown size is not editable", !C.isExtraRunFileEditable(null) &&
    !C.isExtraRunFileEditable(undefined));

  check("names the new file problems", C.newExtraRunFileProblem("", []) === "set.xfNamePick" &&
    C.newExtraRunFileProblem("run16.xml", []) === "set.xfNameRange" &&
    C.newExtraRunFileProblem("run2.xml", ["run2.xml"]) === "set.xfNameTaken");
  check("a free name in range is accepted", C.newExtraRunFileProblem("run2.xml", ["run1.xml"]) === "");

  // uploading a file from this computer
  check("an upload named like one of the fifteen keeps its name, taken or not",
    C.uploadRunFileTarget("run3.xml", []) === "run3.xml" && C.uploadRunFileTarget("C:\\lists\\run3.xml", ["run3.xml"]) === "run3.xml");
  check("any other name goes in as the first free one",
    C.uploadRunFileTarget("nkuht-blacklist.xml", ["run1.xml", "run2.xml"]) === "run3.xml" &&
    C.uploadRunFileTarget("run16.xml", []) === "run1.xml" && C.uploadRunFileTarget("run.xml", []) === "run1.xml");
  check("with every name taken there is no default", C.uploadRunFileTarget("list.xml", C.extraRunFileNames()) === "");
  check("a device that streams takes any size up to the request limit",
    C.runFileUploadWay(174047263, true).way === "stream" && C.runFileUploadWay(C.EXTRA_RUN_FILE_UPLOAD_MAX, true).way === "stream" &&
    C.runFileUploadWay(C.EXTRA_RUN_FILE_UPLOAD_MAX + 1, true).problem === "xf.upTooBig");
  check("an older device takes a small file as a form and refuses a big one",
    C.runFileUploadWay(4096, false).way === "form" && C.runFileUploadWay(C.EXTRA_RUN_FILE_FORM_MAX, false).way === "form" &&
    C.runFileUploadWay(C.EXTRA_RUN_FILE_FORM_MAX + 1, false).problem === "xf.upNeedsStream");
  check("an empty file is refused", C.runFileUploadWay(0, true).problem === "xf.upEmpty");
  check("a run document passes the look at its start",
    C.runXmlHeadProblem('\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!-- list -->\n<run>\n<filter id="1">') === "" &&
    C.runXmlHeadProblem("<run/>") === "" && C.runXmlHeadProblem('<!DOCTYPE run>\n  <run attr="x">') === "");
  check("anything else is not a configuration file",
    C.runXmlHeadProblem("<configSet><args>") === "xf.upNotRun" && C.runXmlHeadProblem("PK\u0003\u0004") === "xf.upNotRun" &&
    C.runXmlHeadProblem("<running>") === "xf.upNotRun" && C.runXmlHeadProblem("<!-- never closed") === "xf.upNotRun" &&
    C.runXmlHeadProblem("") === "xf.upNotRun");

  check("the href escapes the name",
    C.extraRunFileHref("run1.xml") === "/grism/task/get_running_file?filename=run1.xml");

  // the editor's file picker (2.368.0)
  {
    const ch = C.runFileChoices({ files: [{ name: "run.xml", size: 489 }, { name: "run1.xml", size: 174047263 },
      { name: "run10.xml", size: 2048 }, { name: "run2.xml", size: C.EXTRA_RUN_FILE_EDIT_LIMIT }, { name: "common.js", size: 4890 }] });
    check("the picker lists run.xml first, then the lists by number",
      ch.map((c) => c.name).join(" ") === "run.xml run1.xml run2.xml run10.xml" && ch[0].size === 489);
    check("a list over the limit is refused, one at the limit opens",
      ch[1].why === "big" && ch[2].why === "" && ch[3].why === "" && ch[0].why === "");
    const old = C.runFileChoices({ file_list: ["run.xml", "run1.xml"] });
    check("a size the device does not report refuses the list, never run.xml",
      old.length === 2 && old[0].why === "" && old[0].size === null && old[1].why === "unknown");
    check("an empty answer still offers run.xml", C.runFileChoices(null).map((c) => c.name).join() === "run.xml");
    check("why a file cannot open now", C.runFileOpenProblem("run.xml", []) === "" && C.runFileOpenProblem("run1.xml", ch) === "big" &&
      C.runFileOpenProblem("run2.xml", ch) === "" && C.runFileOpenProblem("run5.xml", ch) === "gone" &&
      C.runFileOpenProblem("run1.xml", old) === "unknown");
    check("the main file is run.xml", C.isMainRunFile("run.xml") && C.isMainRunFile(undefined) && !C.isMainRunFile("run1.xml"));
  }
  {
    const files = [
      { name: "pre-1", type: "pre", description: "", saved: 3 },
      { name: "pre-2", type: "pre", description: "run1.xml", saved: 2 },
      { name: "pre-3", type: "pre", description: "run1.xml", saved: 1 },
      { name: "usr-1", type: "usr", description: "run1.xml", saved: 4 },
    ];
    check("a snapshot names its file, run.xml when it names none",
      C.snapshotFile(files[0]) === "run.xml" && C.snapshotFile(files[1]) === "run1.xml" && C.snapshotFile({ description: "my notes" }) === "run.xml" &&
      C.snapshotFile({ description: "run12.xml: before module acl#1 in run12.xml replaced the configuration" }) === "run12.xml" &&
      C.snapshotFile({ description: "before module mec#1 replaced the configuration" }) === "run.xml" && C.snapshotFile({ description: "run16.xml" }) === "run.xml");
    check("each file's history is its own and holds snapshots only",
      C.snapshotsOf(files, "run.xml").map((f) => f.name).join() === "pre-1" &&
      C.snapshotsOf(files, "run1.xml").map((f) => f.name).join() === "pre-2,pre-3");
    check("a list's snapshot name carries the file and reads back",
      C.parseSaveXmlName(C.buildSaveXmlName({ type: "pre", slot: 2, timestamp: 5, size: 9, description: "run3.xml" })).description === "run3.xml");
    check("pruning one file's snapshots leaves the other's",
      C.autoSavesToPrune(C.snapshotsOf(files, "run1.xml"), 1).join() === "pre-3");
  }
  check("a new id goes past the document's and skips the other files'",
    C.nextFreeId([1, 2, 3], [4, 5, 10001]) === 6 && C.nextFreeId([], []) === 1 && C.nextFreeId([], [1, 2]) === 3);
  check("a new id stays under a module slot when asked",
    C.nextFreeId([1, 8001], [], 8000) === 2 && C.nextFreeId([1, 8001], [2]) === 8002);
  check("a filter the device runs from another file clashes",
    C.crossFileFilterClashes([{ id: 1 }, { id: 2 }, { id: 10001 }], [{ id: 1 }, { id: 10001 }, { id: 7 }],
      '<run><filter id="1"></filter></run>').join() === "10001");
  check("nothing clashes without the file's running copy, or signed out",
    C.crossFileFilterClashes([{ id: 1 }], [{ id: 1 }], null).length === 0 && C.crossFileFilterClashes([{ id: 1 }], [], "").length === 0);

  check("sizes read in sensible units", C.formatFileSize(94) === "94 B" &&
    C.formatFileSize(4890).endsWith("KB") && C.formatFileSize(7320705).endsWith("MB"));
  check("a bad size formats to nothing", C.formatFileSize("x") === "" && C.formatFileSize(-1) === "");
  {
    const a = C.parseAllowList("192.168.1.10\n10.1.2.3/8, 192.168.1.10/32;172.16.0.0/12");
    check("allow list entries are normalised", a.bad === null && a.entries.join(" ") === "192.168.1.10 10.0.0.0/8 172.16.0.0/12");
    check("a bad allow list entry is named", C.parseAllowList("1.2.3.4 10.1.2.300").bad === "10.1.2.300" && C.parseAllowList("1.2.3.4/33").bad === "1.2.3.4/33");
    check("an allow list covers an address inside a network", C.allowListCovers(["10.0.0.0/8"], "10.9.8.7") && !C.allowListCovers(["10.0.0.0/8"], "11.0.0.1") && C.allowListCovers(["0.0.0.0/0"], "1.2.3.4"));
  }
  {
    const q = new URLSearchParams(C.s1apQuery({ page: 2, size: 50, sort: { key: "dl-bytes", order: "desc" } }));
    check("an order rides on the MEC query", q.get("sort") === "dl-bytes" && q.get("order") === "desc" && q.get("offset") === "50");
    check("no order, no sort parameter", !new URLSearchParams(C.s1apQuery({})).has("sort"));
    check("a new column starts the useful way", C.s1apNextSort(null, "idle").order === "asc" && C.s1apNextSort(null, "ue-ipv4").order === "asc"
      && C.s1apNextSort(null, "dl-bytes").order === "desc" && C.s1apNextSort({ key: "ul-bytes", order: "desc" }, "idle").order === "asc");
    check("the same column flips", C.s1apNextSort({ key: "idle", order: "asc" }, "idle").order === "desc");
    check("the applied order is read back", C.parseS1apItems({ s1ap_items: [], s1ap_items_sort: ["ul-bytes", "desc"] }).sort.key === "ul-bytes"
      && C.parseS1apItems({ s1ap_items: [] }).sort === null);
  }
  {
    const cfg = {
      args: { timeServer: "pool.ntp.org", timeServer2: "", resolveNameServer: "8.8.8.8", resolveNameServer2: "1.1.1.1",
        deduplication: true, deduplicationPorts: "", tcpSegmentDataReassemble: true, quicInitialReassemble: false,
        s1cCorrelation: true, vxlanCorrelation: true, tryRunXmltoGdp: false },
      filters: { "in-tunnels": { GTP: true, GRE: false, VXLAN: true } },
      heartbeat: { enable: true, target: [{ enable: true }, { enable: false }] },
      log: { enable: false, type: "netflow", netflow: { target: [{ enable: true, dip: "10.0.0.9", dport: 9995 }] },
        syslog: { enable: true, target: [{ enable: true, dip: "10.0.0.5", dport: 514, type: "system" },
          { enable: false, dip: "10.0.0.6", dport: 514, type: "matched" }, { enable: true, dip: "10.0.0.7", dport: 1514, type: "matched" }] } },
      dpissllog: { enable: true, syslog: { target: [] } },
      services: [{ name: "sshd", enable: true }, { name: "snmpd", enable: false }, { name: "telnetd", enable: true }, { name: "nginx", enable: true }],
      ifcfgs: [{ role: "management", enable: true, name: "M0", ip: "192.168.1.150", netmask: "255.255.255.0", gateway: "192.168.1.1" },
        { role: "management1", enable: false, name: "M1", ip: "10.1.1.1" }, { role: "data", enable: true, name: "D0", ip: "10.2.2.2" }],
    };
    const S = C.summarizeSettings(cfg, "Asia/Taipei");
    check("settings: time servers skip the empty second one", S.timeServers.join() === "pool.ntp.org");
    check("settings: timezone and name servers", S.zone === "Asia/Taipei" && S.nameServers.join() === "8.8.8.8,1.1.1.1");
    const pk = Object.fromEntries(S.packet.map((x) => [x.key, x]));
    check("settings: only the packet switches that are on", Object.keys(pk).join() ===
      "set.dedup,set.tcpSeg,set.inTunnels,set.mec,set.sdwan,set.heartbeat");
    check("settings: dedup on every port, tunnels, sd-wan, heartbeat targets",
      pk["set.dedup"].all === true && pk["set.inTunnels"].detail === "GTP, VXLAN" && pk["set.sdwan"].detail === "VXLAN"
      && pk["set.heartbeat"].count === 1);
    check("settings: netflow off is not listed, syslog lists its live targets", S.logging.length === 1
      && S.logging[0].key === "set.lgSyslogTitle" && S.logging[0].targets.length === 2
      && S.logging[0].targets[0].dest === "10.0.0.5:514" && S.logging[0].targets[0].type === "system"
      && S.logging[0].targets[1].dest === "10.0.0.7:1514" && S.logging[0].targets[1].type === "matched");
    check("settings: an enabled output with no collector is left out", !S.logging.some((x) => x.key === "set.lgTls"));
    check("settings: enabled services, hidden ones left out", S.services.join() === "sshd,nginx");
    check("settings: no login server, no auth", S.auth === null);
    check("settings: a TACACS+ login", JSON.stringify(C.summarizeSettings({ views: { tacacsLogin: true, tacacsHost: "192.168.1.12", tacacsPort: 49 } }).auth)
      === JSON.stringify({ type: "TACACS+", host: "192.168.1.12", port: 49 }));
    check("settings: a RADIUS login, default port", C.summarizeSettings({ views: { radiusLogin: true, radiusHost: "10.0.0.2" } }).auth.port === 1812);
    check("settings: switched on with no server is not a login server", C.summarizeSettings({ views: { tacacsLogin: true, tacacsHost: "" } }).auth === null);
    check("settings: only the management interfaces that are up", S.management.length === 1 && S.management[0].name === "M0"
      && S.management[0].ip === "192.168.1.150" && S.management[0].netmask === "255.255.255.0" && S.management[0].gateway === "192.168.1.1");
    const E = C.summarizeSettings({}, "");
    check("settings: an empty config", E.management.length === 0 && E.timeServers.length === 0 && E.packet.length === 0 && E.logging.length === 0 && E.services.length === 0);
  }
  {
    const rules = C.parseAlertRules({ rules: [{ id: "cpu", enable: true, threshold: 95, sustain: 60, clear: 5 },
      { id: "fan", enable: true, sustain: 10 }, { id: "in_drops", enable: false, threshold: 1, clear: 0.5, min_pps: 100, sustain: 30 }, { id: "bogus" }] });
    check("alert rules: known ones, in order", rules.map((r) => r.id).join() === "cpu,fan,in_drops");
    check("alert rules: the MEC table rule is one the page knows, with a threshold in percent",
      C.ALERT_RULE_ORDER.includes("mec_table") && C.ALERT_RULE_META.mec_table.unit === "%"
      && C.parseAlertRules({ rules: [{ id: "mec_table", enable: true, threshold: 90, clear: 5, sustain: 0 }] })[0].threshold === 90);
    check("alert value: a full index reads as its percentage and its count",
      C.alertValueText({ rule: "mec_table", subject: "UE index", value: 90.2, detail: "1082400/1200000" }) === "90.2% · 1082400 / 1200000");
    check("alert rules: valid ones pass", C.alertRulesProblems(rules).length === 0);
    check("alert rules: an empty threshold is a problem", C.alertRulesProblems([{ ...rules[0], threshold: "" }]).some((p) => p.field === "threshold"));
    check("alert rules: a clear margin as big as the threshold is a problem", C.alertRulesProblems([{ ...rules[0], clear: 95 }]).some((p) => p.field === "clear"));
    check("alert rules: sustain is whole seconds", C.alertRulesProblems([{ ...rules[1], sustain: 1.5 }]).some((p) => p.field === "sustain"));
    check("alert rules: the payload is numbers", JSON.stringify(C.alertRulesPayload([{ ...rules[0], threshold: "90" }]).rules[0])
      === JSON.stringify({ id: "cpu", enable: true, threshold: 90, clear: 5, sustain: 60 }));
    const A = C.parseAlerts({ active: [{ key: "disk:/", rule: "disk", subject: "/", value: 96.2, fired: 100, acked: false },
      { key: "in_drops:P6", rule: "in_drops", subject: "P6", value: 100, detail: 8000, fired: 90, acked: true }], events: [], running: true });
    check("alerts: unacknowledged count", C.alertUnacked(A) === 1);
    check("alerts: value text", C.alertValueText(A.active[0]) === "96.2%" && C.alertValueText(A.active[1]) === "100% · 8000/s"
      && C.alertValueText({ rule: "temperature", value: 88 }) === "88 °C" && C.alertValueText({ rule: "fan", value: 1 }) === "");
    check("alerts: a sampler that is not running says so", C.parseAlerts({ running: false }).running === false);
  }
  {
    const T = C.parseTrapTargets({ trap_targets: [{ enable: true, host: "192.168.1.56", port: 162, community: "public" }, { host: "10.0.0.1" }] });
    check("trap targets: parsed, defaults filled", T.length === 2 && T[1].port === 162 && T[1].community === "public" && T[1].enable === false);
    check("trap targets: valid ones pass", C.trapTargetsProblems(T).length === 0);
    check("trap targets: a bad address, port and community are caught",
      ["host", "port", "community"].every((f) => C.trapTargetsProblems([{ host: "a b", port: 0, community: "" }]).some((p) => p.field === f)));
    check("trap targets: at most eight", C.trapTargetsProblems(Array.from({ length: 9 }, () => C.mkTrapTarget()).map((t) => ({ ...t, host: "1.2.3.4" }))).some((p) => p.field === "count"));
    check("trap targets: the payload trims and numbers", JSON.stringify(C.trapTargetsPayload([{ enable: 1, host: " 1.2.3.4 ", port: "1162", community: "x" }]))
      === JSON.stringify([{ enable: true, host: "1.2.3.4", port: 1162, community: "x" }]));
  }
  {
    check("levels: the four points, and anything else at or below", C.privLevel(15) === 15 && C.privLevel("10") === 10 && C.privLevel(7) === 5
      && C.privLevel(1) === 1 && C.privLevel(0) === 1 && C.privLevel(14) === 10);
    check("levels: unknown is an administrator, as every account was", C.privLevel(null) === 15 && C.privLevel("") === 15 && C.privLevel("x") === 15);
    check("levels: role names", C.privRole(5) === "operator" && C.privRole(null) === "admin" && C.roleToPriv("view") === 1 && C.roleToPriv("nope") === 15);
    check("levels: the automation calls", C.minPrivForRequest("/grism/task/create_api_token", "POST") === C.PRIV.ADMIN
      && C.minPrivForRequest("/grism/task/get_api_tokens") === C.PRIV.ADMIN
      && C.minPrivForRequest("/grism/task/set_webhooks", "POST") === C.PRIV.CONFIG
      && C.minPrivForRequest("/grism/task/get_webhooks") === C.PRIV.CONFIG
      && C.minPrivForRequest("/grism/task/validate", "POST") === C.PRIV.OPERATOR
      && C.minPrivForRequest("/grism/task/confirm_submit", "POST") === C.PRIV.OPERATOR
      && C.minPrivForRequest("/grism/task/get_capabilities") === 0
      && C.minPrivForRequest("/grism/task/get_events") === 0
      && C.minPrivForRequest("/grism/task/get_pending_submit") === 0);
    check("levels: a request's level", C.minPrivForRequest("/grism/task/submit_config", "POST") === C.PRIV.CONFIG
      && C.minPrivForRequest("/grism/task/submitxml", "POST") === C.PRIV.OPERATOR
      && C.minPrivForRequest("/grism/task/clear_counters") === C.PRIV.OPERATOR
      && C.minPrivForRequest("/grism/set_time_zone", "POST") === C.PRIV.CONFIG
      && C.minPrivForRequest("/create_user", "POST") === C.PRIV.ADMIN && C.minPrivForRequest("/set_user_priv", "POST") === C.PRIV.ADMIN
      && C.minPrivForRequest("/grism/task/halt") === C.PRIV.ADMIN && C.minPrivForRequest("/grism/task/restore_from_file", "POST") === C.PRIV.ADMIN
      && C.minPrivForRequest("/grism/task/get_config") === 0 && C.minPrivForRequest("/change_password", "POST") === 0
      && C.minPrivForRequest("/direct_login", "POST") === 0);
    check("levels: the timezone and community are writes", C.isWriteRequest("/grism/set_time_zone", "POST") && !C.isWriteRequest("/grism/get_time_zone"));
    const U = C.parseUserList({ user_list: [["packetx", "admin", 15], ["guest", "view", 1], ["op", "operator", 5], ["old", "admin"]] });
    check("accounts: the level column, or the role before it existed", U.map((u) => u.priv).join() === "15,1,5,15");
    check("accounts: only one's own level is fixed", !C.userLevelFixed("packetx", "me") && !C.userLevelFixed("guest", "me") && C.userLevelFixed("me", "me") && !C.userLevelFixed("op", "me"));
    // U holds two administrators (packetx and old, whose role says so), so neither is the last
    const one = U.filter((u) => u.name !== "old");
    check("accounts: the last administrator", C.isLastAdmin(one[0], one) && !C.isLastAdmin(one[1], one)
      && !C.isLastAdmin(U[0], U) && !C.isLastAdmin({ name: "y", priv: 5 }, [{ name: "y", priv: 5 }]));
  }
  {
    const { makeT } = await import("./i18n.js");
    const zhT = makeT("zh-TW"), enT = makeT("en");
    const cases = [
      ["0 2 * * 1", "每週一 02:00", "Every Monday, at 02:00"],
      ["30 * * * *", "每天 每小時的第 30 分", "Every day, every hour at minute 30"],
      ["* 3 * * *", "每天 03:00 到 03:59 的每一分鐘", "Every day, every minute from 03:00 to 03:59"],
      ["0 0 1 * *", "每月 1 日 00:00", "On day 1 of every month, at 00:00"],
      ["15 4 25 11 *", "每年 12 月 25 日 04:15", "Every year on December 25, at 04:15"],
      ["0 6 1 * 1", "每月 1 日,且當天是星期一 06:00", "On day 1 of every month, only when that day is a Monday, at 06:00"],
      ["0 2 * 0 *", "每年 1 月的每一天 02:00", "Every day in January, at 02:00"],
    ];
    for (const [c, zh, en] of cases) {
      check("cron in words: " + c, C.describeCron(c, zhT) === zh && C.describeCron(c, enT) === en,
        C.describeCron(c, zhT) + " | " + C.describeCron(c, enT));
    }
    check("cron in words: not a cron the firmware takes", C.describeCron("*/5 * * * *", zhT) === null && C.describeCron("", zhT) === null);
    const dur = [[604800, "7 天(1 週)", "7 days (1 week)"], [86400, "1 天", "1 day"], [90061, "1 天 1 小時 1 分 1 秒", "1 day 1 hour 1 minute 1 second"],
      [2592000, "30 天(1 個月)", "30 days (1 month)"], [864000, "10 天(約 1.4 週)", "10 days (about 1.4 weeks)"],
      [7776000, "90 天(3 個月)", "90 days (3 months)"], [3888000, "45 天(約 1.5 個月)", "45 days (about 1.5 months)"], [0, "0 秒", "0 seconds"]];
    for (const [n, zh, en] of dur) check("duration " + n, C.fmtDuration(n, zhT) === zh && C.fmtDuration(n, enT) === en, C.fmtDuration(n, zhT) + " | " + C.fmtDuration(n, enT));
  }
  {
    const a = C.liveFilterStates(null, [{ id: 1, try_count: 10, matched_count: 2, matched_per_second: 3 }, { id: 2, try_count: 10, matched_count: 0, matched_per_second: 0 }]);
    check("live filters, first reading: per-second decides", a.filters.F1.state === "match" && !a.filters.F1.idle && a.filters.F2.state === "notmatch" && a.filters.F2.idle);
    const b = C.liveFilterStates(a.next, [{ id: 1, try_count: 20, matched_count: 2, matched_per_second: 0 }, { id: 2, try_count: 10, matched_count: 0 }, { id: 3, try_count: 5, matched_count: 5 }]);
    check("live filters, second reading: the counts moving decide",
      b.filters.F1.state === "notmatch" && !b.filters.F1.idle && b.filters.F1.dTried === 10 && b.filters.F2.idle && b.filters.F3.state === "notmatch" && b.filters.F3.idle);
    const c = C.liveFilterStates(b.next, [{ id: 1, try_count: 25, matched_count: 4 }, { id: 3, try_count: 1, matched_count: 1 }]);
    check("live filters: part of the tried matching is partial, with its share; a cleared counter is not movement",
      c.filters.F1.state === "partial" && c.filters.F1.dMatched === 2 && c.filters.F1.share === 0.4 && c.filters.F3.idle);
    const d = C.liveFilterStates(c.next, [{ id: 1, try_count: 35, matched_count: 14 }]);
    check("live filters: every one tried matching is a match", d.filters.F1.state === "match" && d.filters.F1.share === 1);
  }
  {
    const rows1 = [{ name: "P0", inPackets: 100, outPackets: 0, inDrops: 0, inErrors: 0, linkStatus: 1 }, { name: "P1", inPackets: 0, outPackets: 50, linkStatus: 1 }];
    const a = C.portReadings(null, rows1);
    check("port readings: first sighting moves nothing", a.ports.P0.in === 0 && a.ports.P0.first && a.ports.P0.link);
    const b = C.portReadings(a.next, [{ name: "P0", inPackets: 130, outPackets: 0, inDrops: 4, linkStatus: 0 }, { name: "P1", inPackets: 0, outPackets: 20, linkStatus: 1 }]);
    check("port readings: deltas, drops, link; a cleared counter is not movement",
      b.ports.P0.in === 30 && b.ports.P0.inDrops === 4 && b.ports.P0.link === false && b.ports.P1.out === 0 && !b.ports.P0.first);
  }
  {
    const doc = C.normalizeDoc({
      filters: [{ id: 1, name: "https", sessionBase: "no", root: { id: "r", t: "or", children: [{ id: "f", t: "find", field: "tcp.port", rel: "==", val: "443" }] } }],
      outputs: [{ id: 1, name: "tag", port: "P3", mods: [] }],
      inputs: [{ id: 1, name: "replay", type: "replayPcap", port: "P5", filepaths: ["H1/a.pcap"], fields: {} }],
      chains: [{ cid: "c1", ports: "P0", tree: { id: "b", t: "branch", fids: "F1", fidOp: "or", match: { id: "m", t: "out", ports: "O1", mode: "duplicate", lb: "5thash" }, notmatch: { id: "n", t: "out", ports: "P2", mode: "duplicate", lb: "5thash" } } }],
    });
    const reads = (over) => ({ P0: { in: 100, out: 0, inDrops: 0, inErrors: 0, link: true }, P2: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: true },
      P3: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: true }, P4: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: true }, P5: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: true }, ...over });
    const ports = ["P0", "P2", "P3", "P4", "P5"];
    const kinds = (r) => r.findings.map((f) => f.kind + ":" + (f.fid ?? f.port ?? "")).join(" ");
    let r = C.liveFindings({ doc, readings: reads({ P3: { in: 0, out: 100, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "match", dTried: 100, dMatched: 100 } }, portOptions: ports });
    check("device check: a path whose egress moves agrees", r.findings.length === 1 && r.findings[0].kind === "inputSilent" && r.agree.length === 1 && r.agree[0].to[0] === "P3", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "match", dTried: 100, dMatched: 100 } }, portOptions: ports });
    check("device check: the predicted egress is silent", kinds(r) === "egressSilent:P3", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P2: { in: 0, out: 100, inDrops: 0, inErrors: 0, link: true }, P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "notmatch", dTried: 100, dMatched: 0 } }, portOptions: ports });
    check("device check: not-match goes to P2, which moves; the filter is reported as never matching", kinds(r) === "filterNoMatch:F1" && r.agree[0].to[0] === "P2", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P2: { in: 0, out: 100, inDrops: 0, inErrors: 0, link: true }, P4: { in: 7, out: 7, inDrops: 3, inErrors: 0, link: true }, P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: {}, portOptions: ports });
    check("device check: a filter the device lacks, traffic no chain takes, egress nothing explains, drops",
      kinds(r) === "filterMissing:F1 ingressNoChain:P4 drops:P4 egressUnexpected:P4", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "match", dTried: 0, dMatched: 0 } }, portOptions: ports, disabledPorts: ["P3"] });
    check("device check: a disabled egress, and a first filter never tried", kinds(r) === "egressDisabled:P3 filterNotTried:F1", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P0: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: false }, P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "notmatch", dTried: 0, dMatched: 0 } }, portOptions: ports });
    check("device check: quiet device, ingress link down", kinds(r) === "linkDown:P0" && r.checked === 0 && r.findings[0].sev === "warn", kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P3: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: false }, P5: { in: 0, out: 9, inDrops: 0, inErrors: 0, link: true } }), filters: { F1: { state: "match", dTried: 100, dMatched: 100 } }, portOptions: ports });
    check("device check: the measured path sends to a port whose link is down -- an error, not 'silent'",
      kinds(r) === "linkDown:P3" && r.findings[0].sev === "error" && r.findings[0].roles.map((x) => x.k).join() === "egress" && r.agree.length === 0, kinds(r));
    r = C.liveFindings({ doc, readings: reads({ P2: { in: 0, out: 100, inDrops: 0, inErrors: 0, link: true }, P3: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: false }, P5: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: false }, P4: { in: 0, out: 0, inDrops: 0, inErrors: 0, link: false } }), filters: { F1: { state: "notmatch", dTried: 100, dMatched: 0 } }, portOptions: ports, hbPorts: ["P4"] });
    check("device check: links down where nothing is lost are warnings, an unused port is not reported, a down input is not 'silent'",
      kinds(r) === "linkDown:P3 linkDown:P5 linkDown:P4 filterNoMatch:F1" && r.findings.slice(0, 3).every((f) => f.sev === "warn"), kinds(r));
  }
  {
    const doc = C.normalizeDoc({ chains: [{ cid: "c", ports: "P0", tree: { id: "o", t: "out", ports: "P6", mode: "duplicate", lb: "5thash" } },
      { cid: "d", ports: "P7", tree: { id: "o2", t: "out", ports: "P1", mode: "duplicate", lb: "5thash" } }] });
    const z = { in: 0, out: 0, inDrops: 0, inErrors: 0, link: true };
    const ips = [{ name: "IPS", portA: "P6", portB: "P7" }];
    const run = (over) => C.liveFindings({ doc, filters: {}, inlines: ips, portOptions: ["P0", "P1", "P6", "P7"],
      readings: { P0: { ...z, in: 1000 }, P1: { ...z }, P6: { ...z }, P7: { ...z }, ...over } });
    const kinds = (r) => r.findings.map((f) => f.kind + ":" + (f.port ?? "") + (f.back ? ">" + f.back : "")).join(" ");
    let r = run({ P6: { ...z, out: 1000 }, P7: { ...z, in: 998 }, P1: { ...z, out: 998 } });
    check("inline: what went out came back, and on through the return chain", kinds(r) === "" && r.inlineOk.length === 1 && r.inlineOk[0].got === 998, kinds(r));
    r = run({ P6: { ...z, out: 1000 } });
    check("inline: nothing came back", kinds(r) === "inlineNoReturn:P6>P7", kinds(r));
    r = run({ P6: { ...z, out: 1000 }, P7: { ...z, in: 700 }, P1: { ...z, out: 700 } });
    check("inline: part of it missing", kinds(r) === "inlineLoss:P6>P7" && r.findings[0].pct === 30, kinds(r));
    r = run({ P6: { ...z, out: 1000 }, P7: { ...z, in: 1500 }, P1: { ...z, out: 1500 } });
    check("inline: more back than went", kinds(r) === "inlineExtra:P6>P7", kinds(r));
    r = run({ P6: { ...z, out: 1000 }, P7: { ...z, in: 1000, out: 0, link: true }, P1: { ...z, out: 1000 }, P0: { ...z, in: 1000 } });
    check("inline: no false alarm in the quiet direction", !r.findings.some((f) => f.back === "P6"), kinds(r));
    r = run({ P6: { ...z, out: 0, in: 50 }, P0: { ...z } });
    check("inline: traffic back that nothing sent", kinds(r).includes("inlineUnsolicited:P7>P6"), kinds(r));
    r = run({ P6: { ...z, out: 1000 }, P7: { ...z, in: 1000, link: false }, P1: { ...z, out: 1000 } });
    check("inline: a side with its link down", kinds(r).includes("linkDown:P7") && r.findings.find((f) => f.kind === "linkDown").roles.some((x) => x.k === "inline" && x.dev === "IPS"), kinds(r));
    check("inline: taken as really wired, a side down is an error even with nothing lost",
      r.findings.find((f) => f.kind === "linkDown").sev === "error");
    check("inline: nothing back is an error", run({ P6: { ...z, out: 1000 } }).findings[0].sev === "error");
    const noReturnChain = C.liveFindings({ doc: C.normalizeDoc({ chains: [{ cid: "c", ports: "P0", tree: { id: "o", t: "out", ports: "P6", mode: "duplicate", lb: "5thash" } }] }),
      filters: {}, inlines: ips, portOptions: ["P0", "P6", "P7"],
      readings: { P0: { ...z, in: 1000 }, P6: { ...z, out: 1000 }, P7: { ...z, in: 1000 } } });
    check("inline: what comes back on a port with no chain is named as the device's return",
      kinds(noReturnChain) === "inlineBackNoChain:P7" && noReturnChain.findings[0].dev === "IPS", kinds(noReturnChain));
  }
  {
    // shares through a chain
    const sh = { F1: 0.3, F2: 0.5 };
    const shareOf = (id) => sh[id] ?? 0;
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    check("branch share: one filter, negated, OR, AND",
      near(C.branchShare("F1", "or", shareOf), 0.3) && near(C.branchShare("!F1", "or", shareOf), 0.7)
      && near(C.branchShare("F1,F2", "or", shareOf), 1 - 0.7 * 0.5) && near(C.branchShare("F1,F2", "and", shareOf), 0.15));
    const chain = { tree: { id: "b1", t: "branch", fids: "F1", fidOp: "or",
      match: { id: "o1", t: "out", ports: "P3", mode: "duplicate", lb: "5thash" },
      notmatch: { id: "b2", t: "branch", fids: "F2", fidOp: "or", match: { id: "o2", t: "out", ports: "0", mode: "duplicate", lb: "5thash" }, notmatch: { id: "u", t: "unset" } } } };
    const leaves = C.chainLeaves(chain, shareOf);
    check("chain leaves: every way with its share, steps and outcome",
      leaves.length === 3 && near(leaves[0].share, 0.3) && leaves[0].outcome.text === "P3"
      && near(leaves[1].share, 0.35) && leaves[1].outcome.kind === "drop" && leaves[1].steps.length === 2
      && near(leaves[2].share, 0.35) && leaves[2].outcome.kind === "default",
      JSON.stringify(leaves.map((l) => [l.share, l.outcome.kind])));
    check("chain leaves: all-or-nothing shares give the one way simulateChain gives",
      C.chainLeaves(chain, (id) => (id === "F1" ? 1 : 0)).length === 1 && C.chainLeaves(chain, () => 0).length === 1);
  }
  {
    const doc = C.normalizeDoc({ filters: [{ id: 1, name: "https", sessionBase: "no", root: { id: "r", t: "or", children: [{ id: "f", t: "find", field: "tcp.port", rel: "==", val: "443" }] } }],
      chains: [{ cid: "c", ports: "P0", tree: { id: "b", t: "branch", fids: "F1", fidOp: "or",
        match: { id: "m", t: "out", ports: "P3", mode: "duplicate", lb: "5thash" }, notmatch: { id: "n", t: "out", ports: "P2", mode: "duplicate", lb: "5thash" } } }] });
    const z = { in: 0, out: 0, inDrops: 0, inErrors: 0, outDrops: 0, link: true };
    const ports = ["P0", "P2", "P3", "P4"];
    const kinds = (r) => r.findings.map((f) => f.kind + ":" + (f.fid ?? f.port ?? "")).join(" ");
    let r = C.liveFindings({ doc, portOptions: ports, filters: { F1: { state: "partial", share: 0.3, dTried: 1000, dMatched: 300 } },
      readings: { P0: { ...z, in: 1000 }, P2: { ...z, out: 700 }, P3: { ...z, out: 300 }, P4: { ...z } } });
    check("partial: both sides expected, both agree, nothing reported as unexplained",
      kinds(r) === "" && r.agree.length === 2 && r.agree.some((a) => a.to[0] === "P3" && Math.abs(a.share - 0.3) < 1e-9), kinds(r));
    r = C.liveFindings({ doc, portOptions: ports, filters: { F1: { state: "partial", share: 0.3, dTried: 1000, dMatched: 300 } },
      readings: { P0: { ...z, in: 1000 }, P2: { ...z, out: 700 }, P3: { ...z }, P4: { ...z } } });
    check("partial: the matching side silent is reported, with its share",
      kinds(r) === "egressSilent:P3" && Math.abs(r.findings[0].share - 0.3) < 1e-9, kinds(r));
    r = C.liveFindings({ doc, portOptions: ports, filters: { F1: { state: "partial", share: 0.003, dTried: 1000, dMatched: 3 } },
      readings: { P0: { ...z, in: 1000 }, P2: { ...z, out: 997 }, P3: { ...z }, P4: { ...z } } });
    check("partial: a side too small to be seen in one interval is not called silent", kinds(r) === "", kinds(r));
    r = C.liveFindings({ doc, portOptions: ports, filters: { F1: { state: "notmatch", share: 0, dTried: 1000, dMatched: 0 } },
      readings: { P0: { ...z, in: 1000 }, P2: { ...z, out: 990, outDrops: 10 }, P3: { ...z, outDrops: 4 }, P4: { ...z, outDrops: 9 } } });
    check("out drops: a warning where traffic is going now, a note on another destination, nothing on an unused port",
      kinds(r) === "outDrops:P2 outDrops:P3 filterNoMatch:F1" && r.findings[0].sev === "warn" && r.findings[1].sev === "info", kinds(r));
    r = C.liveFindings({ doc: C.normalizeDoc({}), portOptions: ["P5", "P6", "P7"], loopPorts: ["P5", "P6", "P7"], filters: {},
      readings: { P5: { ...z, out: 100, in: 100 }, P6: { ...z, out: 100 }, P7: { ...z, out: 100, in: 80 } } });
    check("LOOP: what goes out comes back; none back is an error, a share missing a warning",
      kinds(r).includes("loopNoReturn:P6") && kinds(r).includes("loopLoss:P7") && !/loop\w*:P5/.test(kinds(r))
      && r.findings.find((f) => f.kind === "loopLoss").pct === 20, kinds(r));
    const pr = C.portReadings(C.portReadings(null, [{ name: "P2", outDrops: 5 }]).next, [{ name: "P2", outDrops: 12 }]);
    check("port readings: out drops", pr.ports.P2.outDrops === 7);
  }
  {
    const z = { in: 0, out: 0, inDrops: 0, inErrors: 0, outDrops: 0, link: true };
    const doc = C.normalizeDoc({});
    const reads = { P2: { ...z, out: 5 }, P3: { ...z, in: 5 }, P4: { ...z, in: 40 } };
    const r = C.liveFindings({ doc, readings: reads, filters: {}, portOptions: ["P2", "P3", "P4"], hbSendPorts: ["P2"], hbReceivePorts: ["P3"], hbPorts: ["P2", "P3"] });
    const k = r.findings.map((f) => f.kind + ":" + f.port).join(" ");
    check("heartbeat: probes out of the send port and back on the receive port are expected; other traffic is not",
      k === "ingressNoChain:P4", k);
  }
  {
    const doc = C.normalizeDoc({ chains: [{ cid: "c", ports: "P0", tree: { id: "b", t: "branch", fids: "F1", fidOp: "or", match: { id: "m", t: "out", ports: "P1", mode: "duplicate", lb: "5thash" }, notmatch: { id: "n", t: "out", ports: "0", mode: "duplicate", lb: "5thash" } } }] });
    const z = { in: 0, out: 0, inDrops: 0, inErrors: 0, outDrops: 0, link: true };
    const run = (tries) => C.liveFindings({ doc, portOptions: ["P0", "P1"], filters: { F1: { state: "notmatch", share: 0, dTried: tries, dMatched: 0 } },
      readings: { P0: { ...z, in: tries }, P1: { ...z } } }).findings.map((f) => f.kind).join(" ");
    check("a filter tried a handful of times without a match says nothing; tried often, it is noted",
      run(13) === "" && run(50) === "filterNoMatch", run(13) + " / " + run(50));
  }
  check("local login hosts are an administrator's", C.minPrivForRequest("/grism/task/get_local_login_hosts", "GET") === C.PRIV.ADMIN
    && C.minPrivForRequest("/grism/task/set_local_login_hosts", "POST") === C.PRIV.ADMIN);
  check("trap dispatcher: on, off, not listed", C.trapDispatcherEnabled({ services: [{ name: "packetx_trap_dispatcher", enable: true }] }) === true
    && C.trapDispatcherEnabled({ services: [{ name: "packetx_trap_dispatcher", enable: false }] }) === false
    && C.trapDispatcherEnabled({ services: [{ name: "sshd", enable: true }] }) === null);
  check("a stored path's volume and directory", JSON.stringify(C.storageLocationOf("H1/sda1/raw_1.pcap")) === '{"storage":"H1","dir":"sda1"}'
    && JSON.stringify(C.storageLocationOf("H1/x.pcap")) === '{"storage":"H1","dir":""}' && C.storageLocationOf("") === null);
  check("gigabytes read as GB", C.formatFileSize(1.5 * 1024 ** 3) === "1.50 GB");
  {
    const MB = 1024 * 1024;
    const fit = C.uploadSpaceCheck([{ name: "a.pcap", size: 300 * MB }, { name: "b.pcap", size: 300 * MB }], 700 * 1024);
    check("two 300 MB files fit in 700 MB", fit.fits && fit.need === 600 * MB && fit.free === 700 * MB);
    const no = C.uploadSpaceCheck([{ name: "a.pcap", size: 300 * MB }, { name: "b.pcap", size: 300 * MB }], 500 * 1024);
    check("two 300 MB files do not fit in 500 MB", !no.fits);
    const repl = C.uploadSpaceCheck([{ name: "a.pcap", size: 300 * MB }], 100 * 1024,
      [{ name: "a.pcap", bytes: 250 * MB, isDir: false }]);
    check("a file replacing one of the same name gets its bytes back", repl.fits && repl.free === 350 * MB);
    check("unknown free space leaves the decision to the device", C.uploadSpaceCheck([{ name: "a", size: 1 }], null).fits);
    check("a file over 1 GB is named", C.uploadSpaceCheck([{ name: "big.pcap", size: 2 * 1024 ** 3 }], null).tooBig[0] === "big.pcap");
    check("an upload's part file is not listed",
      C.parseStorageFiles({ file_list: [[1, ".upload-ab12.part", 5, "x"], [1, "a.pcap", 5, "x"]] }).map((f) => f.name).join() === "a.pcap");
    check("a volume's used KB is read from used, not the df percentage",
      C.parseStorages({ storages: [{ name: "H1", enable: true, used: 576, available: 1023424, usage: "1%" }] })[0].usage === 576);
  }
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} names the run1-run15 limit`, /run1\.xml/.test(I18N[lang]["set.xfNameRange"] || ""));
  check(`${lang} has the other-files heading`, !!I18N[lang]["xf.title"]);
  check(`${lang} explains why a big file cannot be edited`, !!I18N[lang]["xf.tooBig"]);
}

/* ---------- T12S port speed ---------- */
group("port speed");
{
  check("the models with a switch, and only those",
    C.hasSpeedSwitch("T12S") && C.hasSpeedSwitch("GRISM-T12S") &&
    C.hasSpeedSwitch("T20") && C.hasSpeedSwitch("F2T12") && C.hasSpeedSwitch("T12") &&
    !C.hasSpeedSwitch("F4T4") && !C.hasSpeedSwitch("G8S") && !C.hasSpeedSwitch("HL1") &&
    !C.hasSpeedSwitch(""));

  const groupsOf = (m) => C.speedSwitch(m).groups.map((g) => `${g.name}:${g.ports.join(",")}`).join(" ");
  check("the T12S groups match the QLM wiring",
    groupsOf("T12S") === "qlm5_6:P0,P1,P2,P3 qlm3:P4,P5,P6,P7 qlm2:P8,P9,P10,P11");
  /* The IM8724 builds: four PIM halves on a T20, the second PIM only on the
     other two, and the ports each half carries differ between them. */
  check("T20 switches four halves",
    groupsOf("T20") === "pim0_sfp_left:P0,P1,P2,P3 pim0_sfp_right:P4,P5,P6,P7 " +
    "pim1_sfp_left:P8,P9,P10,P11 pim1_sfp_right:P12,P13,P14,P15");
  check("F2T12 switches two, starting at P2",
    groupsOf("F2T12") === "pim1_sfp_left:P2,P3,P4,P5 pim1_sfp_right:P6,P7,P8,P9");
  check("T12 switches two, starting at P0",
    groupsOf("T12") === "pim1_sfp_left:P0,P1,P2,P3 pim1_sfp_right:P4,P5,P6,P7");
  // "F2T12" and "T12S" both contain "T12"
  check("the longer model name wins",
    C.speedSwitch("F2T12").model === "F2T12" && C.speedSwitch("T12S").model === "T12S" &&
    C.speedSwitch("T12").model === "T12");
  check("the IM builds share one endpoint, the T12S has its own",
    ["T20", "F2T12", "T12"].every((m) => C.speedSwitch(m).url === "/grism/task/set_im_speed") &&
    C.speedSwitch("T12S").url === "/grism/task/set_t12s_speed");

  // the device reports speeds as numbers, not strings
  const cfg = { interfaces: [
    { name: "qlm2", type: "XFI", ports: [{ name: "P8", speed: 10000 }, { name: "P9", speed: 10000 }] },
    { name: "qlm3", type: "SGMII", ports: [{ name: "P4", speed: 1000 }] },
    { name: "qlm5_6", type: "SGMII", ports: [{ name: "P0", speed: 1000 }] },
    { name: null, type: "LOOP", ports: [{ name: "P12", speed: 10000 }] },
  ] };
  const sp = C.groupSpeeds(cfg, C.speedSwitch("T12S"));
  check("each group reads its current speed",
    sp.qlm2 === "10000" && sp.qlm3 === "1000" && sp.qlm5_6 === "1000");
  check("interfaces outside the groups are ignored", Object.keys(sp).length === 3);

  // A G8S reports no interface names at all; a group we cannot read must stay
  // out of the list rather than show up as a guess.
  check("an unreadable config yields no groups",
    Object.keys(C.groupSpeeds(null, C.speedSwitch("T12S"))).length === 0 &&
    Object.keys(C.groupSpeeds({ interfaces: [{ name: null, ports: [{ speed: 1000 }] }] }, C.speedSwitch("T12S"))).length === 0);
  check("an unexpected speed is not offered as current",
    Object.keys(C.groupSpeeds({ interfaces: [{ name: "qlm2", ports: [{ speed: 2500 }] }] }, C.speedSwitch("T12S"))).length === 0);

  /* .160 reports its two halves as XFI/10000 under the group names, the same
     shape the T12S uses. */
  const imCfg = { interfaces: [
    { name: "pim1_sfp_right", type: "XFI", ports: [{ name: "P6", speed: 10000 }, { name: "P7", speed: 10000 }] },
    { name: "pim1_sfp_left", type: "XFI", ports: [{ name: "P2", speed: 10000 }] },
    { name: null, type: "XLAUI", ports: [{ name: "P0", speed: 40000 }] },
  ] };
  const imSp = C.groupSpeeds(imCfg, C.speedSwitch("F2T12"));
  check("an F2T12 reads both halves",
    imSp.pim1_sfp_left === "10000" && imSp.pim1_sfp_right === "10000" &&
    Object.keys(imSp).length === 2);
  check("an F4T4 has nothing to read", C.speedSwitch("F4T4") === null);

  check("speeds are labelled in the units the front panel uses",
    C.formatPortSpeed("1000") === "1G" && C.formatPortSpeed("10000") === "10G" &&
    C.formatPortSpeed("") === "");
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} warns that the speed switch reboots`,
    /restart|重(新)?開機/.test(I18N[lang]["set.speedConfirmBody"] || ""));
  check(`${lang} labels every speed-switch phase`,
    ["updating", "rebooting", "done"].every((p) => !!I18N[lang]["set.spPhase." + p]));
  check(`${lang} labels the staged speed apply`,
    !!I18N[lang]["set.speedApply"] && !!I18N[lang]["set.speedChanged"]);
  // the card stages all three groups and submits once, so the note must not
  // promise a reboot per switch
  check(`${lang} says the groups are applied together`,
    /apply once|once|一次/.test(I18N[lang]["set.speedNote"] || ""));
}

/* ---------- SD-WAN tunnel correlation ---------- */
group("SD-WAN tunnels");
{
  check("a port list is comma separated and trimmed",
    JSON.stringify(C.parsePortList(" P0 , P4 ,, ")) === '["P0","P4"]' &&
    C.parsePortList(null).length === 0 && C.parsePortList("   ").length === 0);

  check("formatting drops duplicates", C.formatPortList(["P0", "P4", "P0"]) === "P0,P4");

  check("toggling adds and removes",
    C.togglePortInList("P0", "P4") === "P0,P4" && C.togglePortInList("P0,P4", "P0") === "P4");

  const ports = ["P0", "P1", "P2", "P3"];
  const kinds = (v) => C.sdwanProblems(v, ports).map((x) => x.tunnel + ":" + x.kind).join(" ");

  check("correlation with ports is fine",
    kinds({ grel2Correlation: true, grel2CorrelationPort: "P0,P2" }) === "");

  // the firmware resolves these by name and silently drops what it cannot find,
  // so an empty list is a setting that looks on and does nothing
  check("correlation on with no port is a problem",
    kinds({ grel2Correlation: true, grel2CorrelationPort: "" }) === "l2gre:noPorts");
  check("correlation off with no port is not",
    kinds({ grel2Correlation: false, grel2CorrelationPort: "" }) === "");
  check("a port this device does not have is a problem",
    kinds({ vxlanCorrelation: true, vxlanCorrelationPort: "P0,P99" }) === "vxlan:unknownPort");
  check("each tunnel is reported on its own",
    kinds({ grel2Correlation: true, grel2CorrelationPort: "",
            vxlanCorrelation: true, vxlanCorrelationPort: "" }) === "l2gre:noPorts vxlan:noPorts");

  check("the key lifetime has to be whole seconds",
    kinds({ encapsulationEncryptKeyTimeout: "12x" }) === "encrypt:timeout" &&
    kinds({ encapsulationEncryptKeyTimeout: "600" }) === "" &&
    kinds({ encapsulationEncryptKeyTimeout: "" }) === "" &&
    kinds({ encapsulationEncryptKeyTimeout: 0 }) === "");

  // what the card submits, in the two places the device keeps it
  check("the args configSet carries all six keys", (() => {
    const xml = C.buildArgsConfigSet(Object.fromEntries(C.SDWAN_ARG_KEYS.map((k) => [k, ""])));
    return C.SDWAN_ARG_KEYS.every((k) => xml.includes("<" + k + ">"));
  })());
  check("booleans are written the way the device writes them",
    C.buildArgsConfigSet({ grel2Correlation: true, vxlanCorrelation: false })
      .includes("<grel2Correlation>True</grel2Correlation>"));
  check("decapsulation goes under filters/in-tunnels", (() => {
    const xml = C.buildInTunnelsConfigSet({ GRE: true, VXLAN: false });
    return xml.includes("<in-tunnels>") && xml.includes("<GRE>True</GRE>") && xml.includes("<VXLAN>False</VXLAN>");
  })());
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} says a zero key lifetime never expires`,
    !!I18N[lang]["set.sdwanKeyForever"] && /0/.test(I18N[lang]["set.sdwanKeyForever"]));
  check(`${lang} labels the open template in the header`,
    !!I18N[lang]["btn.fromTemplate"] && !!I18N[lang]["btn.fromTemplateTip"]);
  check(`${lang} names the SD-WAN card`, !!I18N[lang]["set.sdwan"] && !!I18N[lang]["set.sdwanNote"]);
  check(`${lang} explains both blocking problems`,
    !!I18N[lang]["set.sdwanNoPorts"] && !!I18N[lang]["set.sdwanKeyTimeoutBad"]);
}

/* ---------- system log files ---------- */
group("system log files");
{
  // the rotated files are read, listed and zipped by anyone who may read log.txt
  for (const u of ["/grism/task/get_log_files", "/grism/task/get_log_file?name=log.txt.1", "/grism/task/download_logs"])
    check(`${u} needs no more than view`, C.minPrivForRequest(u, "GET") === 0);
  check("clearing them still needs config", C.minPrivForRequest("/grism/task/clear_log", "POST") === C.PRIV.CONFIG);
  for (const lang of ["en", "zh-TW"])
    check(`log file strings exist in ${lang}`, ["log.otherFiles", "log.otherNote", "log.current", "log.shown",
      "log.downloadAll", "log.downloadAllTip"].every((k) => !!I18N[lang][k]));
}

/* ---------- MEC template ---------- */
group("MEC template");
{
  const doc = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "mec-breakout").make());
  const fid = (id) => doc.filters.find((f) => f.id === id);
  const edge = doc.chains.find((c) => c.ports === "P5").tree;
  // the edge's packets go back into GTP only when they are for a UE: the rest
  // has no tunnel, and handed to gtp2 it was refused and counted as out drops
  check("the edge chain answers ARP for a UE first",
    edge.t === "branch" && edge.fids === "F2" && edge.match.t === "out" && edge.match.ports === "O3");
  check("and puts only what is for a UE address back into GTP",
    edge.notmatch.t === "branch" && edge.notmatch.fids === "F4" &&
    edge.notmatch.match.t === "out" && edge.notmatch.match.ports === "O2");
  check("leaving the rest unrouted, which discards it", C.isUnset(edge.notmatch.notmatch));
  const find1 = (f) => f.root.children[0];
  check("F4 is the UE network as a destination, F1 the same network as a source",
    find1(fid(4)).field === "ip.dst" && find1(fid(1)).field === "ip.src" && find1(fid(4)).val === find1(fid(1)).val);
  check("the uplink chain is unchanged: F1 and F3, to the edge, else the core",
    doc.chains.find((c) => c.ports === "P6").tree.fids === "F1,F3");
}

/* ---------- SD-WAN templates ---------- */
group("SD-WAN templates");
{
  for (const id of ["sdwan-l2gre", "sdwan-vxlan"]) {
    const tpl = C.TEMPLATES.find((t) => t.id === id);
    check(`${id} is in the gallery with both languages`,
      !!tpl && !!tpl.title && !!tpl.title_zh && !!tpl.blurb && !!tpl.blurb_zh);
    const doc = C.normalizeDoc(tpl.make());
    check(`${id} builds one filter, two outputs and two chains`,
      doc.filters.length === 1 && doc.outputs.length === 2 && doc.chains.length === 2);
    // the firmware takes f1 or F1; this editor only resolves F1, so the template
    // must not ship the lowercase form
    check(`${id} references its filter as F1`, doc.chains[0].tree.fids === "F1");
    // every top-level element is named, so the chain flow and the health panel
    // can say what they refer to instead of showing bare ids
    check(`${id} names its filter, both outputs and the action`,
      !!doc.filters[0].name && doc.outputs.every((o) => !!o.name) && doc.actions.every((a) => !!a.name));
    check(`${id} names survive a round trip through the serialiser`, (() => {
      const xml = (C.serializeRun ?? C.buildRunXml)(doc);
      const back = C.normalizeDoc(C.parseRun(xml).doc);
      return back.filters[0].name === doc.filters[0].name &&
        back.outputs.map((o) => o.name).join("|") === doc.outputs.map((o) => o.name).join("|") &&
        back.actions[0].name === doc.actions[0].name;
    })());
    check(`${id} answers ARP and ICMP for the tunnel address`,
      JSON.stringify(doc).includes("arp_reply_default_mac") && JSON.stringify(doc).includes("icmp_reply"));
  }

  const l2 = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "sdwan-l2gre").make());
  const vx = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "sdwan-vxlan").make());
  const mods = (d) => d.outputs.flatMap((o) => (o.mods ?? []).map((m) => m.k + "=" + m.val)).join(" ");
  check("L2GRE strips gre out and tags l2gre back", mods(l2) === "stripping=gre tagging=l2gre");
  check("VXLAN strips vxlan out and tags vxlan back", mods(vx) === "stripping=vxlan tagging=vxlan");
  check("each matches on its own tunnel",
    l2.filters[0].root.children[0].field === "gre" && vx.filters[0].root.children[0].field === "vxlan");

  // a find name not in the catalogue is dropped by the device, leaving a filter
  // that matches on less than it looks like it does
  const known = new Set(C.FIELDS.flatMap((g) => g.items).map((f) => f.v));
  check("both find names are in the field catalogue", known.has("gre") && known.has("vxlan"));

  const { readFileSync: rf, existsSync: ex } = await import("node:fs");
  const XSD = "/data/Grism/doc/run.xsd";
  const schema = ex(XSD) ? C.parseXsd(rf(XSD, "utf8")) : null;
  for (const [name, xml] of Object.entries(C.SDWAN_TEMPLATE_XML)) {
    if (schema) check(`${name} template XML validates against run.xsd`,
      C.validateAgainstXsd(xml, schema).length === 0);
    check(`${name} template XML has no grism-level problems`,
      C.grismXmlProblems(xml).length === 0);
  }
}

/* ---------- pcap replay template / optional ids ---------- */
group("replay template");
{
  const { readFileSync: rf, existsSync: ex } = await import("node:fs");
  const XSD = "/data/Grism/doc/run.xsd";
  const schema = ex(XSD) ? C.parseXsd(rf(XSD, "utf8")) : null;
  if (schema) check("the replay XML validates", C.validateAgainstXsd(C.PCAP_REPLAY_XML, schema).length === 0);
  check("the replay XML has no grism-level problems", C.grismXmlProblems(C.PCAP_REPLAY_XML).length === 0);

  const d = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "pcap-replay").make());
  check("it is one replay input and nothing else",
    d.inputs.length === 1 && d.filters.length === 0 && d.chains.length === 0);
  const i = d.inputs[0];
  check("named, on P0, playing the sample once a millisecond apart",
    i.name === "replay sample" && i.type === "replayPcap" && i.port === "P0" &&
    i.filepaths[0] === "H1/in/sample.pcap" && i.fields.time === "1" && i.fields.msinterval === "1");
  check("no alt", !i.alt);
  for (const lang of Object.keys(I18N)) void lang;
  const tpl = C.TEMPLATES.find((t) => t.id === "pcap-replay");
  // the file is not part of the template, and a replay of a file that is not
  // there does nothing at all -- so the card has to say so
  check("both blurbs say the pcap has to be uploaded",
    /upload/i.test(tpl.blurb) && /上傳/.test(tpl.blurb_zh));

  /* <action id> and <input id> are both optional in run.xsd, and nothing refers
     to either by id -- this editor has no <aid>, and the firmware has no way to
     name an input. Imported ids are kept as selection keys and dropped on the
     way out. Filters and outputs are different: their ids are use="required"
     and chains reference them as F1 / O2. */
  const acted = C.normalizeDoc(C.parseRun(
    `<run><action id="7" type="input-packet-process" name="keep"><port>P3</port></action></run>`).doc);
  const out = (C.serializeRun ?? C.buildRunXml)(acted);
  check("an imported action id is dropped on the way out",
    !/<action[^>]*\bid=/.test(out) && /name="keep"/.test(out) && /type="input-packet-process"/.test(out));
  if (schema) check("an action without an id still validates",
    C.validateAgainstXsd(out, schema).length === 0);

  const inped = C.normalizeDoc(C.parseRun(
    `<run><input id="5" type="replayPcap" name="keep" alt="a"><port>P0</port><filepath>x.pcap</filepath></input></run>`).doc);
  const iout = (C.serializeRun ?? C.buildRunXml)(inped);
  check("an imported input id is dropped too, keeping name and alt",
    !/<input[^>]*\bid=/.test(iout) && /name="keep"/.test(iout) && /alt="a"/.test(iout));
  if (schema) check("an input without an id still validates",
    C.validateAgainstXsd(iout, schema).length === 0);

  // the ids that are required must survive
  const keep = C.normalizeDoc(C.parseRun(
    `<run><filter id="3"><or><find name="gre" relation="==" content=""/></or></filter>
     <output id="4"><port>P1</port></output>
     <chain><in>P0</in><fid>F3</fid><out>O4</out></chain></run>`).doc);
  const kout = (C.serializeRun ?? C.buildRunXml)(keep);
  check("filter and output ids are still written",
    /<filter id="3"/.test(kout) && /<output id="4"/.test(kout) &&
    /<fid>F3<\/fid>/.test(kout) && /<out>O4<\/out>/.test(kout));
}

/* ---------- every template, end to end ---------- */
group("template gallery");
{
  const { readFileSync: rf, existsSync: ex } = await import("node:fs");
  const XSD = "/data/Grism/doc/run.xsd";
  const schema = ex(XSD) ? C.parseXsd(rf(XSD, "utf8")) : null;
  let broke = [], invalid = [], weak = [];
  for (const t of C.TEMPLATES) {
    const d = C.normalizeDoc(t.make());
    let xml = null;
    // a template that is only an action, or only an input, still has to
    // serialise -- normalizeDoc fills the collections make() left out
    try { xml = (C.serializeRun ?? C.buildRunXml)(d); } catch { broke.push(t.id); continue; }
    if (schema && C.validateAgainstXsd(xml, schema).length) invalid.push(t.id);
    for (const f of d.filters) if (!f.name || /^(match|target)$/i.test(f.name)) weak.push(t.id + ":F" + f.id);
    for (const o of d.outputs) if (!o.name) weak.push(t.id + ":O" + o.id);
    for (const i of d.inputs) if (!i.name) weak.push(t.id + ":I" + i.id);
  }
  check("every template serialises", broke.length === 0, broke.join(" "));
  check("every template validates against run.xsd", invalid.length === 0, invalid.join(" "));
  // "match" says nothing about what it matches
  check("no filter, output or input is left unnamed or vaguely named", weak.length === 0, weak.join(" "));

  const strip = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "ingress-strip").make());
  check("the VLAN template is the action and a plain forward, with no filter",
    strip.filters.length === 0 && strip.actions.length === 1 && strip.chains.length === 1 &&
    strip.chains[0].tree.t === "out");
}

/* ---------- overview: where a chain's output lands ---------- */
group("chain output labels");
{
  const d = C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "sdwan-l2gre").make());
  const info = C.describeDoc(d, (k) => k);
  // a chain sends to "O2", which on its own says nothing about the port
  check("each output resolves to its port and name",
    info.outputInfo.O2?.port === "P0" && info.outputInfo.O2?.name === "strip L2GRE to P0" &&
    info.outputInfo.O3?.port === "P1" && info.outputInfo.O3?.name === "tag L2GRE to P1");

  const plain = C.describeDoc(C.normalizeDoc(C.TEMPLATES.find((t) => t.id === "minimal").make()), (k) => k);
  check("a document with no outputs resolves nothing", Object.keys(plain.outputInfo).length === 0);

  const unnamed = C.describeDoc(C.normalizeDoc(C.parseRun(
    `<run><output id="9"><port>P4</port></output><chain><in>P0</in><out>O9</out></chain></run>`).doc), (k) => k);
  check("an unnamed output still resolves its port",
    unnamed.outputInfo.O9?.port === "P4" && unnamed.outputInfo.O9?.name === "");

  // the same resolver backs the simulator's outcome node
  const idx = C.outputIndex(d);
  check("destLabel reads port and name", C.destLabel("O2", idx) === "P0 · strip L2GRE to P0");
  check("destLabel trims the token", C.destLabel(" O3 ", idx) === "P1 · tag L2GRE to P1");
  check("a plain port has nothing to resolve",
    C.destLabel("P1", idx) === "" && C.destLabel("", idx) === "" && C.destLabel("O9", idx) === "");
  const noName = C.outputIndex(C.normalizeDoc(C.parseRun(
    `<run><output id="9"><port>P4</port></output></run>`).doc));
  check("an unnamed output resolves to the port alone", C.destLabel("O9", noName) === "P4");
}

/* ---------- L2GRE correlation table ---------- */
group("L2GRE correlation");
{
  const sample = JSON.parse(`{"ts":1789728588322,"gre_l2_correlation_table":[[8957,"26:50:31:a5:04:21","00:18:23:ee:03:2d","02:01:00:00:00:00","192.168.1.162","192.168.1.6",0],[22310,"be:fb:5e:e7:29:e0","00:18:23:ee:02:b5","02:01:00:00:00:00","192.168.1.163","192.168.1.6",12]],"gre_l2_correlation_table_count":2,"gre_l2_correlation_table_non_displayed_count":3}`);
  const p = C.parseL2greCorrelation(sample);
  check("reads the device's own count and the truncation count", p.count === 2 && p.hidden === 3);
  // the row is a fixed array; the first element is an internal slot number
  check("maps the row positions to their fields", (() => {
    const r = p.rows[0];
    return r.innerMac === "26:50:31:a5:04:21" && r.outerSrcMac === "00:18:23:ee:03:2d" &&
      r.outerDstMac === "02:01:00:00:00:00" && r.outerSrcIp === "192.168.1.162" &&
      r.outerDstIp === "192.168.1.6" && r.ageSec === 0;
  })());
  check("keeps the age of each entry", p.rows[1].ageSec === 12);

  // a device that is not decapsulating L2GRE has no table, and the page hides
  check("an empty table reads as zero",
    C.parseL2greCorrelation({ gre_l2_correlation_table: [], gre_l2_correlation_table_count: 0 }).count === 0);
  check("anything unexpected reads as zero rather than throwing",
    C.parseL2greCorrelation(null).rows.length === 0 &&
    C.parseL2greCorrelation({}).rows.length === 0 &&
    C.parseL2greCorrelation({ gre_l2_correlation_table: "nope" }).rows.length === 0 &&
    C.parseL2greCorrelation({ gre_l2_correlation_table: [[1, "aa"], null, 7] }).rows.length === 0);
  check("a count the device did not send falls back to the rows it did",
    C.parseL2greCorrelation({ gre_l2_correlation_table: sample.gre_l2_correlation_table }).count === 2);
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} names the L2GRE page and its three columns`,
    !!I18N[lang]["tab.trafficL2gre"] && !!I18N[lang]["l2g.outerDst"] &&
    !!I18N[lang]["l2g.outerSrc"] && !!I18N[lang]["l2g.inner"]);
}

/* ---------- suggested names ---------- */
group("name suggestions");
{
  const of = (id) => C.normalizeDoc(C.TEMPLATES.find((t) => t.id === id).make());
  const l2 = of("sdwan-l2gre");
  check("a filter is named for its first condition",
    C.suggestName("filter", l2.filters[0]) === "gre" &&
    C.suggestName("filter", of("loadbalance").filters[0]) === "tcp.port 443");
  // a filter with more than one condition says how many more
  check("extra conditions are counted, not listed",
    /\+5$/.test(C.suggestName("filter", of("geo-recursive").filters[0])));

  check("an output is named for what it does to the traffic",
    C.suggestName("output", l2.outputs[0]) === "strip gre to P0" &&
    C.suggestName("output", l2.outputs[1]) === "tag l2gre to P1");
  // vxlan_sip / vxlan_dip / vxlan_vni are one encapsulation, not three settings
  check("an encapsulation family collapses to its name",
    C.suggestName("output", of("vxlan-encap").outputs[0]) === "vxlan to P7");
  check("an output with no modifiers is named for its port",
    C.suggestName("output", { port: "P3", mods: [] }) === "to P3");

  check("an action is named for its first modifier and port",
    C.suggestName("action", of("ingress-strip").actions[0]) === "strip vlan on P0");
  check("a link-pair action names both ports",
    C.suggestName("action", { type: "linkpairs", portA: "P1", portB: "P2" }) === "link P1-P2");

  check("a replay input is named for its file",
    C.suggestName("input", of("pcap-replay").inputs[0]) === "replay sample.pcap");

  check("nothing to go on yields nothing, never a bad name",
    ["filter", "output", "action", "input"].every((k) => C.suggestName(k, {}) === "") &&
    C.suggestName("filter", null) === "" && C.suggestName("nope", {}) === "");

  // the suggestion is a label, not a paragraph
  const long = C.suggestName("filter", { root: { t: "find", field: "http.request.uri.path.and.then.some.more", rel: "==", val: "/a/very/long/path/that/keeps/going" } });
  check("a long suggestion is truncated", long.length <= 40 && long.endsWith("…"));
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} labels the take-suggestion button`,
    !!I18N[lang]["common.use"] && !!I18N[lang]["common.useSuggested"]);
}

/* ---------- chain layout ---------- */
group("chain layout");
{
  let uid = 0;
  const out = (p) => ({ id: "o" + (++uid), t: "out", ports: p, mode: "duplicate", lb: "5thash" });
  const spine = (n) => n === 0 ? out("P9")
    : { id: "b" + (++uid), t: "branch", fids: "F" + n, fidOp: "or", match: out("P" + n), notmatch: spine(n - 1) };
  const fork = (n) => n === 0 ? out("P9")
    : { id: "f" + (++uid), t: "branch", fids: "F" + n, fidOp: "or", match: fork(n - 1), notmatch: fork(n - 1) };

  /* A chain where one side ends and the other carries on is a spine, and used
     to cost a column per test -- ten tests ran to 2000px. */
  const w = (tree) => Math.round(C.layoutChain({ ports: "P0", tree }).totalW);
  check("a spine stops widening once both sides are in use",
    w(spine(4)) === w(spine(8)) && w(spine(8)) === w(spine(12)));
  check("a spine stays three columns wide", w(spine(12)) < 600);
  /* The asides alternate, so the spine runs down the middle rather than
     hugging one edge with everything trailing off the other way. */
  check("the spine sits in the middle", (() => {
    const L = C.layoutChain({ ports: "P0", tree: spine(8) });
    const xs = [...new Set(L.placed.filter((n) => n.t === "branch").map((n) => n._x))];
    if (xs.length !== 1) return false;
    const left = xs[0], right = L.totalW - (xs[0] + C.NODE_W);
    return Math.abs(left - right) < C.NODE_W;     // roughly even either side
  })());
  check("asides land on both sides of the spine", (() => {
    const L = C.layoutChain({ ports: "P0", tree: spine(6) });
    const sx = L.placed.find((n) => n.t === "branch")._x;
    const outs = L.placed.filter((n) => n.t === "out" || n.t === "unset");
    return outs.some((n) => n._x < sx) && outs.some((n) => n._x > sx);
  })());
  /* Inserting a test into the spine pushed everything under it one level down,
     and by depth alone that flipped each of their asides to the other side:
     the drawing rearranged itself around the one test that was added. With
     the caller's memo of sides, what was there stays where it was. */
  {
    const tree = spine(6), memo = new Map();
    const side = (L) => { const sx = L.placed.find((n) => n.t === "branch")._x;
      return Object.fromEntries(L.placed.filter((n) => n.t === "out").map((n) => [n.id, Math.sign(n._x - sx)])); };
    const fresh = C.layoutChain({ ports: "P0", tree });
    const first = C.layoutChain({ ports: "P0", tree }, memo);
    check("a memo of sides changes nothing on the first layout",
      JSON.stringify(first.placed.map((n) => [n.id, n._x, n._y])) === JSON.stringify(fresh.placed.map((n) => [n.id, n._x, n._y])));
    // a new test above the third one down, the old subtree kept on its notmatch side
    const insertAbove = (n, depth) => depth === 0
      ? { id: "new", t: "branch", fids: "", fidOp: "or", match: { id: "nu", t: C.UNSET }, notmatch: n }
      : { ...n, notmatch: insertAbove(n.notmatch, depth - 1) };
    const grown = insertAbove(tree, 2);
    const before = side(first), after = side(C.layoutChain({ ports: "P0", tree: grown }, memo));
    check("an inserted test leaves every other aside on its side",
      Object.keys(before).every((id) => before[id] === after[id]));
    const flipped = side(C.layoutChain({ ports: "P0", tree: grown }));
    check("without the memo the asides below it do change sides",
      Object.keys(before).some((id) => before[id] !== flipped[id]));
    const L = C.layoutChain({ ports: "P0", tree: grown }, memo);
    check("the spine keeps one column after the insert",
      new Set(L.placed.filter((n) => n.t === "branch").map((n) => n._x)).size === 1);
    check("spineX is the ingress's own left edge",
      L.spineX === L.placed.find((n) => n.t === "in")._x && first.spineX === first.placed.find((n) => n.t === "in")._x);
  }
  /* An edit moves what it changed and nothing else. Before the memo of
     slots, a test inserted above an aside made both sides of the test above it
     carry on, the spine became a fork, and everything under it moved a column
     sideways; a fork with one side grown became a spine and its other side
     jumped. Now whatever sits in a slot is drawn where that slot was. */
  {
    const overlaps = (L) => L.placed.some((a, i) => L.placed.some((b, j) => j > i
      && a._x < b._x + C.NODE_W && b._x < a._x + C.NODE_W && a._y < b._y + C.NODE_H && b._y < a._y + C.NODE_H));
    // ingress-relative, so a drawing that widened to one side compares as unmoved
    const where = (L) => { const ix = L.placed.find((n) => n.t === "in")._x;
      return Object.fromEntries(L.placed.map((n) => [n.id, [n._x - ix, n._y]])); };
    const same = (a, b, ids) => ids.every((id) => a[id] && b[id] && a[id][0] === b[id][0] && a[id][1] === b[id][1]);
    const memo = () => [new Map(), { slots: new Map(), seen: null }];
    const lay = (tree, m) => C.layoutChain({ ports: "P0", tree }, m[0], m[1]);
    // what the editor does: a new test above node `id`, which it keeps on `keep`
    const insertAbove = (n, id, w, keep = "match") => !n ? n : n.id === id
      ? { id: w, t: "branch", fids: "", fidOp: "or", [keep]: n, [keep === "match" ? "notmatch" : "match"]: { id: w + "u", t: C.UNSET } }
      : n.t === "branch" ? { ...n, match: insertAbove(n.match, id, w, keep), notmatch: insertAbove(n.notmatch, id, w, keep) } : n;
    const replace = (n, id, by) => !n ? n : n.id === id ? by
      : n.t === "branch" ? { ...n, match: replace(n.match, id, by), notmatch: replace(n.notmatch, id, by) } : n;
    // the aside of the test `depth` levels down a spine(), and that test
    const asideAt = (tree, depth) => { let n = tree; for (let i = 0; i < depth; i++) n = n.notmatch; return n.match.id; };

    for (const depth of [0, 1, 2]) {
      const tree = spine(5), m = memo();
      const before = where(lay(tree, m));
      const moved = asideAt(tree, depth);
      const grown = insertAbove(tree, moved, "w" + depth);
      const G = lay(grown, m), after = where(G);
      check(`an insert above the aside at level ${depth} moves nothing else`,
        same(before, after, Object.keys(before).filter((id) => id !== moved)));
      check("  ...the new test takes that node's place", same({ x: before[moved] }, { x: after["w" + depth] }, ["x"]));
      check("  ...and that node goes straight under it",
        after[moved][0] === after["w" + depth][0] && after[moved][1] > after["w" + depth][1]);
      check("  ...overlapping nothing", !overlaps(G));
      check("  ...with every edge joining placed nodes",
        G.edges.every((e) => G.placed.some((n) => n.id === e.from) && G.placed.some((n) => n.id === e.to)));
      check("  ...and laid out again it does not drift", JSON.stringify(where(lay(grown, m))) === JSON.stringify(after));
      // which is not what a layout without the memo does
      const fresh = where(C.layoutChain({ ports: "P0", tree: grown }));
      check("  ...where without it the spine below is pushed aside",
        Object.keys(before).filter((id) => id !== moved).some((id) => fresh[id] && fresh[id][0] !== before[id][0]));
    }

    // a fork whose one side grows a test stays a fork: the other side stays put
    {
      const tree = { id: "fk", t: "branch", fids: "F1", fidOp: "or", match: out("P1"), notmatch: out("P2") };
      const m = memo(), before = where(lay(tree, m));
      const grown = insertAbove(tree, tree.match.id, "fw");
      const after = where(lay(grown, m));
      check("a fork's other side does not move when one side grows a test",
        same(before, after, ["__in__", "fk", tree.notmatch.id]) && same({ x: before[tree.match.id] }, { x: after.fw }, ["x"]));
      const fresh = where(C.layoutChain({ ports: "P0", tree: grown }));
      check("  ...which without the memo it does", !same(before, fresh, [tree.notmatch.id]));
    }

    // a chain built one test at a time stays a straight spine, nothing moving
    {
      const m = memo();
      let tree = out("P1");
      const oid = tree.id;
      let prev = where(lay(tree, m)), moves = 0;
      for (let i = 0; i < 6; i++) {
        tree = insertAbove(tree, oid, "h" + i, i % 2 ? "notmatch" : "match");
        const now = where(lay(tree, m));
        if (!same(prev, now, Object.keys(prev).filter((id) => id !== oid))) moves++;
        prev = now;
      }
      const L = lay(tree, m);
      check("building a chain test by test moves nothing already drawn", moves === 0);
      check("  ...and it comes out one column", new Set(L.placed.filter((n) => n.t === "branch").map((n) => n._x)).size === 1);
      check("  ...with its undecided sides on both sides of it", (() => {
        const sx = L.placed.find((n) => n.t === "branch")._x, us = L.placed.filter((n) => n.t === C.UNSET);
        return us.some((n) => n._x < sx) && us.some((n) => n._x > sx);
      })());
      check("  ...overlapping nothing", !overlaps(L));
    }

    // an aside that grows twice still clears the spine, which does not move
    {
      const tree = spine(6), m = memo();
      const before = where(lay(tree, m));
      const a1 = asideAt(tree, 1);
      let grown = insertAbove(tree, a1, "g1");
      lay(grown, m);
      grown = insertAbove(grown, a1, "g2");
      const G = lay(grown, m), after = where(G);
      check("an aside grown twice overlaps nothing", !overlaps(G));
      check("  ...and the rest has not moved", same(before, after, Object.keys(before).filter((id) => id !== a1)));
    }

    // a grown aside that would run into the spine below gives way, not the spine
    {
      const tree = spine(5), m = memo();
      const before = where(lay(tree, m));
      const a0 = asideAt(tree, 0);
      // an aside subtree two levels deep, wider than one node on every row
      let grown = insertAbove(tree, a0, "c1");
      grown = replace(grown, "c1u", { id: "c1f", t: "branch", fids: "F9", fidOp: "or", match: out("P7"), notmatch: out("P8") });
      const G = lay(grown, m), after = where(G);
      check("a grown aside clears the spine", !overlaps(G));
      check("  ...by moving itself, not the spine", same(before, after, Object.keys(before).filter((id) => id !== a0)));
    }

    // taking an edit back puts the drawing back exactly as it was
    {
      const tree = spine(4), m = memo();
      const before = JSON.stringify(where(lay(tree, m)));
      lay(insertAbove(tree, asideAt(tree, 1), "u1"), m);
      lay(insertAbove(tree, tree.notmatch.id, "u2"), m);
      check("taking the edits back restores the drawing", JSON.stringify(where(lay(tree, m))) === before);
    }

    // removing a test leaves what replaces it in its place
    {
      const tree = spine(4), m = memo();
      const before = where(lay(tree, m));
      const t1 = tree.notmatch;                               // a test on the spine, all of its subtree under it
      const after = where(lay(replace(tree, t1.id, { id: "r1", t: "out", ports: "P1" }), m));
      check("a test removed: the output in its slot sits where it was", same({ x: before[t1.id] }, { x: after.r1 }, ["x"]));
      check("  ...and everything above it stays", same(before, after, ["__in__", tree.id, tree.match.id]));
    }

    /* Removing a test keeps the side chosen, joined to what was above it --
       the inverse of inserting one, on either side, anywhere in the chain. */
    for (const keepSide of ["match", "notmatch"]) {
      const tree = spine(4);
      for (const target of [tree.id, tree.notmatch.id, tree.match.id, tree.notmatch.notmatch.notmatch.id]) {
        const grown = insertAbove(tree, target, "rt", keepSide);
        check(`insert then remove keeping ${keepSide} gives back the same chain (${target})`,
          JSON.stringify(C.removeTestKeeping(grown, "rt", keepSide)) === JSON.stringify(tree));
      }
    }
    {
      const tree = spine(4), t1 = tree.notmatch;
      const r = C.removeTestKeeping(tree, t1.id, "notmatch");
      check("removing a test keeping notmatch: that side takes its place", r.notmatch === t1.notmatch);
      check("  ...and the other side is gone with it", !JSON.stringify(r).includes(`"${t1.match.id}"`));
      const r2 = C.removeTestKeeping(tree, t1.id, "match");
      check("keeping match instead puts that side in its place", r2.notmatch === t1.match
        && !JSON.stringify(r2).includes(`"${t1.notmatch.id}"`));
      check("the chain's first test can go too", C.removeTestKeeping(tree, tree.id, "notmatch") === tree.notmatch);
      const oneSided = { id: "os1", t: "branch", fids: "F1", fidOp: "or", match: out("P1"), notmatch: null };
      check("a side that is not there comes back undecided",
        C.isUnset(C.removeTestKeeping(oneSided, "os1", "notmatch")));
      check("an output is not a test to remove", C.removeTestKeeping(tree, tree.match.id, "match") === tree);
      check("the original tree is not modified", tree.notmatch === t1 && t1.match && t1.notmatch);
      // and in the drawing: what was above stays, what comes up keeps its column
      const m = memo(), before = where(lay(tree, m));
      const after = where(lay(r, m));
      check("removing a spine test leaves everything above it where it was",
        same(before, after, ["__in__", tree.id, tree.match.id]));
      check("  ...and brings what it kept up one row, in its column",
        Object.keys(after).filter((id) => before[id] && ![ "__in__", tree.id, tree.match.id].includes(id))
          .every((id) => after[id][0] === before[id][0] && after[id][1] === before[id][1] - (C.NODE_H + C.V_GAP)));
    }

    /* A chain down to its ingress still has a first slot to route: an
       undecided one, which the editor replaces by its id -- there is no test
       above it to set a side on. */
    {
      const n1 = C.normalizeDoc({ chains: [{ cid: "c1", ports: "P1", tree: null }] });
      const n2 = C.normalizeDoc({ chain: { ports: "P2" } });
      check("a chain with no tree gets an undecided first slot",
        C.isUnset(n1.chains[0].tree) && C.isUnset(n2.chains[0].tree) && n1.chains[0].cid === "c1");
      const kept = { cid: "c2", ports: "P1", tree: out("P3") };
      check("a whole chain is passed through as it is", C.normalizeDoc({ chains: [kept] }).chains[0] === kept);
      check("an undecided first slot serialises as the empty chain it was",
        C.serializeRun(n1) === C.serializeRun({ ...n1, chains: [{ ...n1.chains[0], tree: null }] }));
      const root = C.mkUnset(), routed = C.mkOut("");
      check("routing the first slot replaces it", C.cUpdate(root, root.id, () => routed) === routed);
      const L = C.layoutChain({ ports: "P1", tree: root });
      check("and the drawing has it to click", L.placed.some((n) => n.id === root.id));
    }

    // and the first drawing of a chain is the same with or without the memo
    for (const t of [spine(6), fork(3)]) {
      check("a memo changes nothing on a first layout",
        JSON.stringify(where(lay(t, memo()))) === JSON.stringify(where(C.layoutChain({ ports: "P0", tree: t }))));
    }
  }
  check("depth still costs height", (() => {
    const a = C.layoutChain({ ports: "P0", tree: spine(2) }).totalH;
    const b = C.layoutChain({ ports: "P0", tree: spine(8) }).totalH;
    return b > a;
  })());

  // a genuine fork has two paths to draw and still spreads
  check("a real fork still spreads out", w(fork(3)) > w(fork(2)) && w(fork(2)) > w(fork(1)));

  // whatever the shape, nothing may be placed outside the reported width, and
  // no two nodes may occupy the same space -- a filter drawn over an output
  for (const [name, tree] of [["spine", spine(7)], ["fork", fork(3)],
      ["spine then fork", { id: "sf", t: "branch", fids: "F1", fidOp: "or", match: out("P1"),
        notmatch: { id: "sf2", t: "branch", fids: "F2", fidOp: "or", match: out("P2"), notmatch: fork(2) } }],
      ["fork then spine", { id: "fs", t: "branch", fids: "F1", fidOp: "or", match: spine(3), notmatch: spine(4) }],
      ["one sided", { id: "os", t: "branch", fids: "F1", fidOp: "or", match: out("P1"), notmatch: null }],
      ["mixed", { id: "m", t: "branch", fids: "F1", fidOp: "or", match: spine(4), notmatch: fork(2) }]]) {
    const L = C.layoutChain({ ports: "P0", tree });
    check(`${name}: every node sits inside the reported width`,
      L.placed.every((n) => n._x >= 0 && n._x + C.NODE_W <= L.totalW + 1), name);
    check(`${name}: every node sits inside the reported height`,
      L.placed.every((n) => n._y >= 0 && n._y < L.totalH));
    // an edge that names a node the layout never placed would draw to nowhere
    const ids = new Set(L.placed.map((n) => n.id));
    check(`${name}: every edge joins two placed nodes`,
      L.edges.every((e) => ids.has(e.from) && ids.has(e.to)));
    check(`${name}: no node is placed twice`, ids.size === L.placed.length);
    /* The aside of a spine sits beside the node that carries on, and that node
       drifts right when it is itself a fork -- which is how a filter came to be
       drawn on top of an output. */
    const clash = [];
    for (let i = 0; i < L.placed.length; i++) for (let j = i + 1; j < L.placed.length; j++) {
      const a = L.placed[i], b = L.placed[j];
      if (a._x < b._x + C.NODE_W && b._x < a._x + C.NODE_W &&
          a._y < b._y + C.NODE_H && b._y < a._y + C.NODE_H)
        clash.push(`${a.t}:${a.id}@${a._x},${a._y} over ${b.t}:${b.id}@${b._x},${b._y}`);
    }
    check(`${name}: no two nodes overlap`, clash.length === 0, clash[0] ?? "");
  }
}

/* ---------- truncated summaries ---------- */
group("truncated summaries");
{
  /* A list cut at three used to read as the whole list: the chain rail stopped
     at three outputs, and the picker's badge counted the three it had room for
     rather than everything chosen. Both have to say how many there really are. */
  const src = (await import("node:fs")).readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  // the rail lists three and puts the rest behind a "+N" that expands
  check("the chain rail can expand its remainder",
    /all\.slice\(0, 3\)/.test(src) && /dest-more/.test(src) && /setDestOpen\(c\.cid\)/.test(src));
  check("the picker badge counts every chosen row",
    /chosenAll\.length > 2 && <span className="acc-count">\{chosenAll\.length\}/.test(src));
  // the header fills its width and CSS clips it, rather than stopping at three
  check("the header is not truncated in JS", !/chosenAll\.slice\(/.test(src));
}

/* ---------- virtual ports ---------- */
group("virtual ports");
{
  const cfg = { interfaces: [{ type: "VPORT", ports: [
    { name: "V3", port: "P6,P7", vlanid: 103 },
    { name: "V4", port: "P6,P7", vlanid: 104 },
    { name: "V5", port: "P0", vlanid: 0 }] }] };
  const vs = C.parseVports(cfg);
  check("reads name, members and vlan off the device config",
    vs.length === 3 && vs[0].name === "V3" && vs[0].ports === "P6,P7" && vs[0].vlanid === "103");
  // the device writes 0 for "no VLAN", which is not a VLAN id
  check("vlan 0 reads as no vlan", vs[2].vlanid === "");
  check("a device with no virtual ports reads as none",
    C.parseVports({}).length === 0 && C.parseVports(null).length === 0);

  const xml = C.buildVportConfigSet({
    adds: [{ name: "V3", ports: "P6,P7", vlanid: "103" }, { name: "V4", ports: " P6 , P7 ", vlanid: "104" }],
    deletes: ["V0", "V1"] });
  check("the configSet does not reboot on its own", xml.includes('<configSet reboot="no">'));
  check("adds and deletes go in one <find type=\"VPORT\">",
    (xml.match(/<find type="VPORT">/g) ?? []).length === 1 &&
    (xml.match(/type="add"/g) ?? []).length === 2 && (xml.match(/type="delete"/g) ?? []).length === 2);
  check("a row carries name, ports and vlan",
    xml.includes("<ports type=\"add\"><name>V3</name><port>P6,P7</port><vlanid>103</vlanid></ports>"));
  check("member ports are trimmed", xml.includes("<port>P6,P7</port>") && !xml.includes(" , "));
  check("a delete names the port it removes", xml.includes('<ports type="delete" name="V0" />'));
  check("every row carries its vlan tag",
    (C.buildVportConfigSet({ adds: [{ name: "V9", ports: "P0", vlanid: "9" }] }).match(/<vlanid>9<\/vlanid>/g) ?? []).length === 1);

  const dev = ["P0", "P1", "P6", "P7"];
  const kinds = (o) => C.vportProblems({ ...o, devicePorts: dev }).map((x) => x.kind).join(" ");
  check("a good row has no problems", kinds({ adds: [{ name: "V9", ports: "P6,P7", vlanid: "103" }] }) === "");
  /* The VLAN id is what the group is addressed by, so a row without one is
     not a virtual port yet -- it is required rather than optional. */
  check("the vlan is required", kinds({ adds: [{ name: "V9", ports: "P6" }] }) === "noVlan" &&
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: "" }] }) === "noVlan" &&
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: " " }] }) === "noVlan");
  check("and missing is reported as missing, not as malformed",
    kinds({ adds: [{ name: "V9", ports: "P6" }] }) !== "badVlan");
  check("a name has to look like V3",
    kinds({ adds: [{ name: "x9", ports: "P6", vlanid: "9" }] }) === "badName" &&
    kinds({ adds: [{ name: "", ports: "P6", vlanid: "9" }] }) === "noName");
  /* A name already in use would collide -- unless the port holding it is being
     removed in the same submit, which is one configSet and so one moment. */
  check("a name in use is a problem",
    kinds({ adds: [{ name: "V3", ports: "P6", vlanid: "9" }], existing: [{ name: "V3" }] }) === "duplicate");
  check("unless that port is being removed at the same time",
    kinds({ adds: [{ name: "V3", ports: "P6", vlanid: "9" }], existing: [{ name: "V3" }], deletes: ["V3"] }) === "");
  check("two new rows cannot share a name",
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: "9" }, { name: "V9", ports: "P7", vlanid: "10" }] }) === "duplicate");
  check("members are required and must exist on the device",
    kinds({ adds: [{ name: "V9", ports: "", vlanid: "9" }] }) === "noPorts" &&
    kinds({ adds: [{ name: "V9", ports: "P6,P99", vlanid: "9" }] }) === "unknownPort");
  check("a vlan id is 1..4094",
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: "0" }] }) === "badVlan" &&
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: "4095" }] }) === "badVlan" &&
    kinds({ adds: [{ name: "V9", ports: "P6", vlanid: "4094" }] }) === "");
  /* The row the + button offers next: stepping from a row without a vlan
     leaves the field empty, which the page then refuses to apply. */
  check("a stepped row carries the next vlan",
    C.nextVport({ name: "V3", ports: "P6,P7", vlanid: "103" }).vlanid === "104");
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} warns that virtual ports restart the device`,
    /restart|重(新)?開機/.test(I18N[lang]["set.vportConfirmBody"] || ""));
  // the restart screen has to say what it is waiting for, not borrow the
  // speed switch's wording
  check(`${lang} has its own restart phases for virtual ports`,
    ["updating", "rebooting", "done"].every((x) => !!I18N[lang]["set.vpPhase." + x]) &&
    I18N[lang]["set.vpPhase.done"] !== I18N[lang]["set.spPhase.done"]);
}

/* ---------- the next virtual port ---------- */
group("next virtual port");
{
  // adding a group of them is the common case, and they run consecutively
  check("follows on from the row above",
    JSON.stringify(C.nextVport({ name: "V4", ports: "P6,P7", vlanid: "104" }))
      === JSON.stringify({ name: "V5", ports: "P6,P7", vlanid: "105" }));
  check("keeps the members as they are",
    C.nextVport({ name: "V1", ports: "P0,P1,P2" }).ports === "P0,P1,P2");
  check("no vlan to step means no vlan", C.nextVport({ name: "V9", ports: "P0" }).vlanid === "");
  // 4094 is the last usable id, so there is nothing to step to
  check("a vlan at the top does not roll over",
    C.nextVport({ name: "V9", ports: "P0", vlanid: "4094" }).vlanid === "");
  check("a name that is not V<n> leaves the name to the user",
    C.nextVport({ name: "mgmt", ports: "P0", vlanid: "5" }).name === "");
  check("nothing to follow yields an empty row",
    JSON.stringify(C.nextVport(null)) === JSON.stringify({ name: "", ports: "", vlanid: "" }));
}

/* ---------- T12S front panel ---------- */
group("front panel");
{
  const L = C.panelLayout("T12S");
  check("twelve cages, one per physical port", L.cages.length === 12 &&
    new Set(L.cages.map((c) => c.name)).size === 12);
  check("every port from P0 to P11 is drawn",
    Array.from({ length: 12 }, (_, i) => "P" + i).every((n) => L.cages.some((c) => c.name === n)));

  /* The silkscreen reads odd above even: P1 over P0, P3 over P2. Getting this
     backwards would label a lit port as its neighbour. */
  const y = (n) => L.cages.find((c) => c.name === n).y;
  const x = (n) => L.cages.find((c) => c.name === n).x;
  check("the odd port of each pair is the upper cage",
    [[1, 0], [3, 2], [5, 4], [7, 6]].every(([odd, even]) => y("P" + odd) < y("P" + even)));
  check("each pair shares a column",
    [[1, 0], [3, 2], [5, 4], [7, 6]].every(([odd, even]) => x("P" + odd) === x("P" + even)));
  check("the pairs run left to right",
    x("P0") < x("P2") && x("P2") < x("P4") && x("P4") < x("P6"));
  check("P8 to P11 sit right of the blocks and in order",
    x("P8") > x("P7") && x("P8") < x("P9") && x("P9") < x("P10") && x("P10") < x("P11"));
  check("P8 to P11 share a row", new Set(["P8", "P9", "P10", "P11"].map(y)).size === 1);

  // the management port is left of P0 and must not sit on top of anything
  check("the management port is left of P0", L.mgmt.x + L.mgmt.w <= x("P0"));
  const boxes = [...L.cages, { name: "MGMT", ...L.mgmt }];
  const clash = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
      clash.push(a.name + "/" + b.name);
  }
  check("nothing overlaps anything", clash.length === 0, clash.join(" "));
  check("everything is inside the reported canvas",
    boxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= L.width && b.y + b.h <= L.height));

  check("the management port is level with the lower row, beside P0",
    Math.abs(L.mgmt.y - y("P0")) < 12 && Math.abs(L.mgmt.y - y("P1")) > 20);
  // the blocks are the speed groups this page switches together
  check("a pair sits closer than two blocks do",
    (x("P2") - x("P0")) < (x("P4") - x("P2")));

  // what each cage shows
  const st = C.panelStates([
    { name: "P1", linkStatus: 1, inMbps: 3.2, outMbps: 0, speed: 1000 },
    { name: "P0", linkStatus: 0, inMbps: 0, outMbps: 0 },
    { name: "P2", linkStatus: "1", inMbps: "0.5", outMbps: null },
  ]);
  check("a live port reads its link and its rates",
    st.P1.link === true && st.P1.rx === 3.2 && st.P1.tx === 0);
  check("a dark port reads as down", st.P0.link === false);
  // the device sends numbers, but a string or a null must not light an arrow
  check("strings and nulls are handled",
    st.P2.link === true && st.P2.rx === 0.5 && st.P2.tx === 0);
  /* A port missing from the statistics is drawn dark rather than skipped --
     the panel is the shape of the box, not of the reply. */
  check("a port the device did not report is drawn, dark",
    st.P9 && st.P9.present === false && st.P9.link === false);
  check("nothing at all is still twelve ports",
    Object.keys(C.panelStates(null)).length === 12 &&
    Object.keys(C.panelStates([])).length === 12);

  /* The device formats Mbps to two decimals, so a link carrying a couple of
     packets a second reports 0.00 -- which used to read as idle. */
  const slow = C.panelPortState({ linkStatus: 1, inMbps: "0.00", inPps: 2, outMbps: 0, outPps: 0 });
  check("a slow link still shows activity", slow.rx === 2 && slow.tx === 0);
  check("counters on a down link move nothing", (() => {
    const d = C.panelPortState({ linkStatus: 0, inMbps: 5, outMbps: 5, inPps: 900 });
    return d.link === false && d.rx === 0 && d.tx === 0;
  })());

  /* a V port the engine sends to while the switch's port is down */
  const vrows = [{ name: "V2", linkStatus: 0, outPps: 62 }, { name: "V4", linkStatus: 1, outPps: 62 },
    { name: "V0", linkStatus: 0, outPps: 0 }, { name: "P3", linkStatus: 0, outPps: 5 }, { name: "V10", linkStatus: "0", outPps: "7" }];
  const uns = C.unsentVports([], vrows, true);
  check("a V port sent to with its link down is named, and only that",
    JSON.stringify(uns) === JSON.stringify([{ name: "V2", pps: 62 }, { name: "V10", pps: 7 }]));
  check("a box without a switch has none", C.unsentVports([], vrows, false).length === 0);
  check("the LOOP ports, by their interface's type and not by what a description says", [...C.loopPortSet({ interfaces: [{ type: "LOOP", ports: [{ name: "P4", description: "mirror" }, { name: "P5" }] },
    { type: "SGMII", ports: [{ name: "P0", description: "LOOP" }] }, { type: "VPORT" }] })].join() === "P4,P5" && C.loopPortSet(null).size === 0);
  check("the engines that know a LOOP port by its description: ARM64 up to 2.9.80", ["2.9.80", "2.9.7"].every(C.loopByDescription) && !["2.9.81", "2.9.100", "2.11.64", "", undefined, "2.10.2"].some(C.loopByDescription));
  check("the ports given a side, and only those", JSON.stringify(Object.entries(C.portSides({ interfaces: [{ ports: [{ name: "P0", side: "wan" }, { name: "P1", side: " LAN " }, { name: "P2", side: "" }, { name: "P3" }, { name: "P4", side: "dmz" }] },
    { ports: [{ name: "V1", side: "lan" }] }] })).sort()) === '[["P0","wan"],["P1","lan"],["V1","lan"]]' && Object.keys(C.portSides({})).length === 0 && Object.keys(C.portSides(null)).length === 0);
  check("it stays while the link is down, through a poll with no packet",
    C.unsentVports(uns, [{ name: "V2", linkStatus: 0, outPps: 0 }], true)[0]?.pps === 62);
  check("it goes with the link back", C.unsentVports(uns, [{ name: "V2", linkStatus: 1, outPps: 62 }], true).length === 0);
  check("a link nobody reported is not a link that is down", C.unsentVports([], [{ name: "V2", outPps: 9 }], true).length === 0
    && C.unsentVports(null, null, true).length === 0);

  check("the panel is drawn for the models that have one",
    C.hasFrontPanel("T12S") && C.hasFrontPanel("GRISM-T12S") && C.hasFrontPanel("G8S") &&
    !C.hasFrontPanel("HL1") && !C.hasFrontPanel(""));
  check("each model gets its own chassis",
    C.panelModel("T12S") === "T12S" && C.panelModel("G8S") === "G8S" && C.panelModel("HL1") === null);

  /* The G8S: eight copper jacks in four pairs, management on the right rather
     than the left, and the two bypass lamps the box carries. */
  const G = C.panelLayout("G8S");
  const gy = (n) => G.cages.find((c) => c.name === n).y;
  const gx = (n) => G.cages.find((c) => c.name === n).x;
  check("eight ports, P0 to P7", G.cages.length === 8 &&
    Array.from({ length: 8 }, (_, i) => "P" + i).every((n) => G.cages.some((c) => c.name === n)));
  check("odd above even, and each pair in one column",
    [[1, 0], [3, 2], [5, 4], [7, 6]].every(([o, e]) => gy("P" + o) < gy("P" + e) && gx("P" + o) === gx("P" + e)));
  check("the pairs run left to right", gx("P0") < gx("P2") && gx("P2") < gx("P4") && gx("P4") < gx("P6"));
  check("its management port is on the right, unlike the T12S",
    G.mgmt.x > gx("P7") && L.mgmt.x < L.cages.find((c) => c.name === "P0").x);
  check("copper jacks, not cages", G.kind === "rj45" && G.cages.every((c) => c.kind === "rj45") &&
    L.kind === "sfp" && L.cages.every((c) => c.kind === "sfp"));
  check("a lamp per bypass pair", (G.lamps ?? []).length === 2 &&
    G.lamps.map((x) => x.pair).join(",") === "1,2");
  check("both chassis carry a lamp per bypass pair",
    (L.lamps ?? []).length === 2 && L.lamps.map((x) => x.pair).join(",") === "1,2");
  check("the lamps sit left of the management port on both",
    L.lamps.every((l) => l.x < L.mgmt.x) && G.lamps.every((l) => l.x < G.mgmt.x));
  /* The panel sits above the table now, so it has to stay under about 2cm --
     75.6px at 96dpi, and the drawing renders at its own height. */
  check("both chassis fit in two centimetres", L.height <= 75 && G.height <= 75);
  /* The labels sit above the top row and below the bottom one, so the canvas
     has to leave room for them or they are cut off by its own edge. */
  /* The IM8724, in its four builds: two PIM slots, then the XOR module's four
     cages on the right, and the management jack on the strip in the middle
     where the USB socket is. */
  for (const [m, names] of [
    ["T20", "P0 P1 P2 P3 P4 P5 P6 P7 P8 P9 P10 P11 P12 P13 P14 P15 P16 P17 P18 P19"],
    ["F2T12", "P0 P1 P2 P3 P4 P5 P6 P7 P8 P9 P10 P11 P12 P13"],
    ["T12", "P0 P1 P2 P3 P4 P5 P6 P7 P8 P9 P10 P11"],
    ["F4T4", "P0 P1 P2 P3 P4 P5 P6 P7"],
  ]) {
    const P = C.panelLayout(m);
    const at = (n) => P.cages.find((c) => c.name === n);
    check(`${m} draws every port once`,
      P.cages.map((c) => c.name).sort((a, b) => +a.slice(1) - +b.slice(1)).join(" ") === names);
    check(`${m} numbers top row even, bottom row odd`,
      P.cages.filter((c) => c.y === Math.min(...P.cages.map((x) => x.y)))
        .every((c) => +c.name.slice(1) % 2 === 0));
    check(`${m} puts the management jack between the slots and the XOR cages`,
      P.mgmt.x > at("P0").x && P.mgmt.x < at(names.split(" ").at(-1)).x);
    check(`${m} fits in two centimetres`, P.height <= 75);
  }
  /* The 40G builds put two wide cages where the others have eight */
  check("F2T12 and F4T4 draw their 40G cages wider than an SFP+",
    C.panelLayout("F4T4").cages.find((c) => c.name === "P0").w >
    C.panelLayout("T20").cages.find((c) => c.name === "P0").w);
  check("a T12S is not drawn as a T12",
    C.panelModel("T12S") === "T12S" && C.panelModel("T12") === "T12" &&
    C.panelModel("F2T12") === "F2T12");
  // the speed groups are the halves of a 2x4 block, so they have to be its ports
  for (const m of ["T20", "F2T12", "T12"]) {
    const drawn = new Set(C.panelLayout(m).cages.map((c) => c.name));
    check(`${m} switches speed on ports it draws`,
      C.speedSwitch(m).groups.every((g) => g.ports.every((p) => drawn.has(p))));
  }

  /* The G8 (SCB3240): the same eight jacks, but in one row in two blocks of
     four, numbered left to right, with one bypass pair on the right-hand two. */
  const G8 = C.panelLayout("G8");
  const g8x = (n) => G8.cages.find((c) => c.name === n).x;
  check("G8 draws eight jacks, P0 to P7", G8.cages.length === 8 &&
    Array.from({ length: 8 }, (_, i) => "P" + i).every((n) => G8.cages.some((c) => c.name === n)));
  check("G8 is one row, numbered left to right",
    new Set(G8.cages.map((c) => c.y)).size === 1 &&
    Array.from({ length: 7 }, (_, i) => i).every((i) => g8x("P" + i) < g8x("P" + (i + 1))));
  check("G8 leaves a gap between the two blocks of four",
    g8x("P4") - g8x("P3") > g8x("P2") - g8x("P1"));
  check("G8 management sits right of the ports", G8.mgmt.x > g8x("P7"));
  check("G8 jacks are copper", G8.kind === "rj45" && G8.cages.every((c) => c.kind === "rj45"));
  check("G8 carries one bypass lamp, for its one pair",
    (G8.lamps ?? []).length === 1 && G8.lamps[0].pair === 1);
  // "G8S" contains "G8": the G8S has to keep its own, taller drawing
  check("a G8S is not drawn as a G8", C.panelModel("G8S") === "G8S" &&
    C.panelModel("GRISM-G8S") === "G8S" && C.panelModel("G8") === "G8");
  for (const [name, P] of [["T12S", L], ["G8S", G], ["G8", G8]]) {
    const top = Math.min(...P.cages.map((c) => c.y));
    const bottom = Math.max(...P.cages.map((c) => c.y + c.h));
    check(`${name} leaves room for the labels above and below`,
      top >= 12 && P.height - bottom >= 12);
    check(`${name} fits in two centimetres`, P.height <= 75);
  }
  /* One set of lamp colours for both themes. They only read that way against
     something dark, so the sockets are dark in either theme -- if a later
     change lightens them, the lamps stop meaning anything. */
  {
    const { readFileSync: rf } = await import("node:fs");
    const css = rf(new URL("./GrismStudio.css", import.meta.url), "utf8");
    const varsOf = (block) => Object.fromEntries([...block.matchAll(/--fp-([a-z-]+)\s*:\s*(#[0-9a-f]{6})/gi)]
      .map((m) => [m[1], m[2]]));
    const dark = varsOf(css.slice(css.indexOf("--fp-chassis"), css.indexOf(".gs-root.light")));
    const light = varsOf(css.slice(css.indexOf(".gs-root.light")));
    check("both themes define all three lamps",
      ["up", "rx", "tx"].every((k) => !!dark[k] && !!light[k]));
    const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255)
      .map((s) => s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const weak = [];
    for (const [name, v] of [["dark", dark], ["light", light]])
      for (const k of ["up", "rx", "tx"]) {
        /* The lamps sit on the cage; the chassis is what surrounds it. Both
           have to hold, or a lit lamp is only a hue away from a dark one. */
        if (cr(v[k], v.cage) < 3) weak.push(`${name} ${k} vs cage ${cr(v[k], v.cage).toFixed(2)}`);
        if (cr(v[k], v.off) < 2.5) weak.push(`${name} ${k} vs unlit ${cr(v[k], v.off).toFixed(2)}`);
      }
    check("a lit lamp reads against its socket and against being unlit in both themes",
      weak.length === 0, weak.join(", "));
  }

  // on the box the management port sits beside the data ports, not across the chassis
  check("the G8S management port is next to P6, not at the far end", (() => {
    const p6 = G.cages.find((c) => c.name === "P6");
    return G.mgmt.x > p6.x && G.mgmt.x - (p6.x + p6.w) < 40;
  })());
  check("the lamps match the bypass pairs the device reports",
    L.lamps.map((l) => l.pair).join() === C.BYPASS_MODELS.T12S.pairs.map((p) => p.n).join() &&
    G.lamps.map((l) => l.pair).join() === C.BYPASS_MODELS.G8S.pairs.map((p) => p.n).join());
  const gclash = [];
  const gboxes = [...G.cages, { name: "MGMT", ...G.mgmt }];
  for (let i = 0; i < gboxes.length; i++) for (let j = i + 1; j < gboxes.length; j++) {
    const a = gboxes[i], b = gboxes[j];
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) gclash.push(a.name + "/" + b.name);
  }
  check("nothing overlaps on the G8S either", gclash.length === 0, gclash.join(" "));
  check("everything is inside the G8S canvas",
    gboxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= G.width && b.y + b.h <= G.height));
  /* The Q16: sixteen SFP cages in two blocks, odd above even, exactly as the
     numbers are printed on the box. The cages are the device's V0-V15 -- the
     physical front ports are aggregated behind P0-P7, so drawing them by P
     name would light the wrong slot. */
  {
    const Q = C.q16PanelLayout();
    check("the Q16 has sixteen cages", Q.cages.length === 16);
    check("named for the ports the device reports",
      Q.cages.map((c) => c.name).sort((a, b) => +a.slice(1) - +b.slice(1)).join() ===
      Array.from({ length: 16 }, (_, i) => "V" + i).join());
    const topY = Math.min(...Q.cages.map((c) => c.y));
    check("odd numbers on top, even below", Q.cages.every((c) =>
      (+c.name.slice(1) % 2 === 1) === (c.y === topY)));
    // two blocks of eight: the gap between them is wider than between cages
    const xs = [...new Set(Q.cages.map((c) => c.x))].sort((a, b) => a - b);
    const gaps = xs.slice(1).map((x, i) => x - xs[i]);
    check("two blocks of eight", gaps.filter((g) => g > Math.min(...gaps)).length === 1);
    const qboxes = [...Q.cages, { name: "MGMT", ...Q.mgmt }];
    const qclash = [];
    for (let i = 0; i < qboxes.length; i++) for (let j = i + 1; j < qboxes.length; j++) {
      const a = qboxes[i], b = qboxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) qclash.push(a.name + "/" + b.name);
    }
    check("nothing overlaps on the Q16", qclash.length === 0, qclash.join(" "));
    check("everything is inside its canvas",
      qboxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= Q.width && b.y + b.h <= Q.height));
    check("the management jack is to the right of every cage",
      Q.mgmt.x > Math.max(...Q.cages.map((c) => c.x + c.w)));
    // this chassis has no bypass relays, and the panel must not invent lamps
    check("no bypass lamps are drawn", (Q.lamps ?? []).length === 0);
    check("the model is recognised", C.panelModel("Q16") === "Q16" && C.hasFrontPanel("Q16"));
  }
  /* The T4G12 (ET2500) numbers its jacks down each column -- P0 above P1 --
     which is the opposite of every other chassis here. Getting this backwards
     would light the wrong jack on a box whose ports are its whole purpose. */
  {
    const T = C.t4g12PanelLayout();
    const topY = Math.min(...T.cages.map((c) => c.y));
    check("the T4G12 has sixteen ports", T.cages.length === 16);
    check("even numbers on top, odd below -- unlike the others",
      T.cages.every((c) => (+c.name.slice(1) % 2 === 0) === (c.y === topY)));
    check("P0 sits above P1", (() => {
      const p0 = T.cages.find((c) => c.name === "P0"), p1 = T.cages.find((c) => c.name === "P1");
      return p0.x === p1.x && p0.y < p1.y;
    })());
    // twelve copper, four fibre, as the box carries them
    check("twelve copper jacks and four SFP",
      T.cages.filter((c) => c.kind === "rj45").length === 12 &&
      T.cages.filter((c) => c.kind === "sfp").map((c) => c.name).join() === "P12,P13,P14,P15");
    check("the SFP cages are to the right of the copper",
      Math.min(...T.cages.filter((c) => c.kind === "sfp").map((c) => c.x)) >
      Math.max(...T.cages.filter((c) => c.kind === "rj45").map((c) => c.x)));
    /* Its management interface is a USB adapter, not a jack on the chassis --
       the panel says so rather than drawing a port that is not there. */
    check("the management interface is marked as USB", T.mgmt.kind === "usb");
    check("and sits outside the ports", T.mgmt.x > Math.max(...T.cages.map((c) => c.x + c.w)));
    const tboxes = [...T.cages, { name: "USB", ...T.mgmt }];
    const tclash = [];
    for (let i = 0; i < tboxes.length; i++) for (let j = i + 1; j < tboxes.length; j++) {
      const a = tboxes[i], b = tboxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) tclash.push(a.name + "/" + b.name);
    }
    check("nothing overlaps on the T4G12", tclash.length === 0, tclash.join(" "));
    check("everything is inside its canvas",
      tboxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= T.width && b.y + b.h <= T.height));
    check("the model is recognised", C.panelModel("T4G12") === "T4G12" && C.hasFrontPanel("T4G12"));
  }
  check("states are keyed to the model asked for",
    Object.keys(C.panelStates([], "G8S")).length === 8 &&
    Object.keys(C.panelStates([], "T12S")).length === 12 &&
    Object.keys(C.panelStates([], "Q16")).length === 16 &&
    Object.keys(C.panelStates([], "T4G12")).length === 16);
}

/* ---------- simulate page: port buttons sized by how many there are -------- */
group("simulate panel density");
{
  check("a small device gets the roomy size, a dense one the small size",
    C.panelDensity(8) === "lg" && C.panelDensity(14) === "md" &&
    C.panelDensity(24) === "sm" && C.panelDensity(48) === "xs");
  // the two devices this ships to must not land in the same bucket, or the
  // buttons do not visibly answer to how many ports there are
  check("the G8S panel is roomier than the T12S one",
    C.panelDensity(12) === "lg" && C.panelDensity(16) === "md");
  check("nothing silly for an empty or missing count",
    C.panelDensity(0) === "lg" && C.panelDensity(undefined) === "lg");
  {
    const { readFileSync: rf } = await import("node:fs");
    const css = rf(new URL("./GrismStudio.css", import.meta.url), "utf8");
    const widthOf = (sel) => {
      const i = css.indexOf(sel);
      if (i < 0) return null;
      const m = /--dp-w\s*:\s*(\d+)px/.exec(css.slice(i, css.indexOf("}", i)));
      return m ? +m[1] : null;
    };
    const w = { base: widthOf(".dev-panel{"), lg: widthOf("[data-dense=lg]"), md: widthOf("[data-dense=md]"),
      sm: widthOf("[data-dense=sm]"), xs: widthOf("[data-dense=xs]") };
    check("every density the code can return is styled",
      ["lg", "md", "sm", "xs"].every((k) => w[k] > 0), JSON.stringify(w));
    // more ports must never mean a bigger button, or the row wraps
    check("the sizes go down as the port count goes up",
      w.lg > w.md && w.md > w.sm && w.sm > w.xs, JSON.stringify(w));
    // a button still has to be clickable at the densest setting
    check("even the densest button stays a usable target", w.xs >= 36);
    /* And a ceiling at the other end: with few ports there is width to make
       them enormous, which reads as a mistake rather than as generosity. */
    check("no port button grows past the ceiling", w.lg <= 76, `lg is ${w.lg}px`);
    check("the port button reads its width from the density variable",
      /\.dev-port\{[^}]*min-width:var\(--dp-w\)/.test(css.replace(/\s*\n\s*/g, "")));
  }
  /* The stream: packets keep arriving until stopped, and each one is routed by
     the filter switches as they stand when it enters. Both of those live in a
     rAF loop, so guard the two properties that make them true. */
  {
    const { readFileSync: rf } = await import("node:fs");
    const jsx = rf(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
    const spawn = /SPAWN_MS\s*=\s*(\d+)/.exec(jsx);
    const minDur = /MIN_DUR\s*=\s*(\d+)/.exec(jsx);
    check("arrivals are spaced by their own interval", !!spawn && +spawn[1] > 0);
    // a gap longer than the shortest trip would leave the device empty between packets
    check("the stream never runs dry", spawn && minDur && +spawn[1] < +minDur[1],
      spawn && minDur ? `${spawn[1]} vs ${minDur[1]}` : "missing");
    // each launch reads the route from the ref, not from the render it started in
    check("a packet's route is resolved as it launches",
      /const plan = planRef\.current/.test(jsx));
    /* Enough ports and the port block wraps to a second row. The LOOP group
       must not wrap with it -- it is a column beside the block, not another
       item in it. */
    const css2 = rf(new URL("./GrismStudio.css", import.meta.url), "utf8");
    check("the port block and the LOOP group never wrap against each other",
      /\.dev-port-area\{[^}]*flex-wrap:nowrap/.test(css2));
    check("the port block still wraps internally",
      /\.dev-port-cols\{[^}]*flex-wrap:wrap/.test(css2));
    check("the LOOP group keeps its own width", /\.dev-loop-group\{[^}]*flex:0 0 auto/.test(css2));
    // changing a switch mid-stream must divert the next packet, not stop the stream
    const eff = jsx.slice(jsx.indexOf("planRef.current = animPlan"), jsx.indexOf("}, [animPlan]);"));
    check("a filter change does not stop the stream",
      /if \(!animPlan\)/.test(eff) && !/^\s*setPlayState\("idle"\);/m.test(eff.split("if (!animPlan)")[0]));
  }
}

/* ---------- audit fixes: no English left in the JSX ----------------------- */
group("everything on screen is translatable");
{
  const { readFileSync: rf } = await import("node:fs");
  const jsx = rf(new URL("./GrismStudio.jsx", import.meta.url), "utf8").split("\n");
  /* The default language is Chinese, so a literal in the JSX is a pane that
     renders in English against a translated surround -- which is how the chain
     editor, both of its modals and the whole simulate results panel ended up
     untranslated. Text between tags, and the four attributes a user can read.
     Known exceptions: a MIB filename and a path example. */
  /* Config vocabulary is shown as itself -- these are the values that go into
     the XML, and translating them would be wrong. Everything else is prose. */
  const ALLOW = [/PACKETX-MIB\.txt/, /H1\/in\/played/, /^run\.xml$/, /^studio$/,
    /^(replayPcap|traffic-gen|tagging|stripping|tcpreset|delete|backup|move)$/, /^pk\./,
    // a dotted lowercase identifier is a filter field name, not prose
    /^[a-z][a-z0-9]*(\.[a-z0-9]+)+$/,
    // and a camelCase word with no spaces is a config key shown as itself
    /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/];
  // text after a tag counts too: the simulate legend hid four English words
  // behind a self-closing span and went unnoticed for exactly that reason
  const text = />\s*([A-Za-z][A-Za-z][A-Za-z ,'\-’.?:]{4,})\s*</g;
  const attr = /(emptyNote|title|placeholder|aria-label)="([A-Z][^"]{6,})"/g;
  const found = [];
  jsx.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith("//") || t.startsWith("*") || line.includes("console.")) return;
    for (const m of line.matchAll(text)) if (!ALLOW.some((r) => r.test(m[1]))) found.push(`${i + 1}: ${m[1]}`);
    for (const m of line.matchAll(attr)) if (!ALLOW.some((r) => r.test(m[2]))) found.push(`${i + 1}: ${m[1]}="${m[2]}"`);
  });
  check("no hard-coded English is rendered", found.length === 0, found.slice(0, 6).join(" | "));
}

/* ---------- the MEC mapping table, a page at a time ------------------------ */
group("S1AP item paging");
{
  const payload = {
    ts: 1789881232508,
    s1ap_items: [{ mmeid: 7, enbid: 1234, "erab5-req-ipv4": "10.0.0.1", "erab5-req-teid": "0000a1b2",
      "erab5-res-ipv4": "10.0.0.2", "erab5-res-teid": "0000c3d4", spid: 1, plmnid: "46692",
      cellid: "88", "ue-ipv4": "100.64.0.9", idle: 42 }],
    s1ap_items_count: [51234, 1000000],
    s1ap_items_matched: 51234,
    s1ap_items_page: [100, 1],
    s1ap_items_truncated: 0,
    s1ap_items_teid_count: [12, 1000000],
    s1ap_items_sip_count: [3, 1000000],
  };
  const p = C.parseS1apItems(payload);
  check("a row keeps every field an operator needs", (() => {
    const r = p.rows[0];
    return r.mmeid === 7 && r.enbid === 1234 && r.reqIp === "10.0.0.1" && r.reqTeid === "0000a1b2"
      && r.resIp === "10.0.0.2" && r.resTeid === "0000c3d4" && r.plmnid === "46692"
      && r.cellid === "88" && r.ueIp === "100.64.0.9" && r.idle === 42;
  })());
  check("the counts come through", p.matched === 51234 && p.offset === 100 && p.used === 51234 && p.capacity === 1000000);
  check("truncation is a flag, not a guess", p.truncated === false &&
    C.parseS1apItems({ ...payload, s1ap_items_truncated: 1 }).truncated === true);
  /* A device whose firmware predates paging answers without the new fields;
     then what came back is all there was. */
  check("an older firmware still reads", (() => {
    {
      const withT = C.parseS1apItems({ ts: 1, s1ap_items: [{ "ue-ipv4": "10.0.0.1", "ul-packets": 3, "ul-bytes": 300, "dl-packets": 5, "dl-bytes": 7000 }] });
      check("the UE's data-plane counters are read", withT.rows[0].traffic && withT.rows[0].traffic.dlBytes === 7000 && withT.rows[0].traffic.ulPackets === 3);
      check("a firmware without the counters reads as not counted", C.parseS1apItems({ ts: 1, s1ap_items: [{ "ue-ipv4": "10.0.0.1" }] }).rows[0].traffic === null);
    }
    const old = C.parseS1apItems({ ts: 1, s1ap_items: [payload.s1ap_items[0]], s1ap_items_count: [1, 1000000] });
    return old.matched === 1 && old.offset === 0 && old.returned === 1 && old.truncated === false;
  })());
  check("nothing throws on an empty or broken payload",
    C.parseS1apItems({}).rows.length === 0 && C.parseS1apItems(null).matched === 0);

  // page arithmetic
  check("pages are counted from the matched rows",
    C.s1apPageCount(51234, 50) === 1025 && C.s1apPageCount(100, 50) === 2 && C.s1apPageCount(101, 50) === 3);
  check("an empty table is still page 1 of 1", C.s1apPageCount(0, 50) === 1);
  check("the window is what the device gets asked for",
    JSON.stringify(C.s1apWindow(1, 50)) === '{"offset":0,"limit":50}' &&
    JSON.stringify(C.s1apWindow(7, 50)) === '{"offset":300,"limit":50}');
  /* The table changes under the reader -- entries are cleared, the sweep runs.
     Page 40 of a table that now has 12 pages is page 12, not a blank screen. */
  check("a page past the end comes back to the last one", C.s1apClampPage(40, 600, 50) === 12);
  check("and never below the first", C.s1apClampPage(0, 600, 50) === 1 && C.s1apClampPage(-3, 600, 50) === 1);

  // the pager control
  check("the pager shows the ends and the neighbourhood",
    JSON.stringify(C.s1apPageList(1, 1)) === "[1]" &&
    JSON.stringify(C.s1apPageList(50, 1025)) === '[1,"gap",48,49,50,51,52,"gap",1025]');
  /* A gap standing in for a single number is worse than the number: it costs
     the same room and takes a click to reach what it hid. */
  check("a one-number gap is filled in instead",
    JSON.stringify(C.s1apPageList(1, 5)) === "[1,2,3,4,5]" &&
    JSON.stringify(C.s1apPageList(2, 6)) === "[1,2,3,4,5,6]");
  check("but a real gap stays a gap", C.s1apPageList(1, 40).includes("gap"));
  // a typed page: anything that is not one must not move the reader
  check("typing a page number jumps to it", C.s1apParsePage("7", 600, 50) === 7);
  check("typing past the end lands on the last page", C.s1apParsePage("999", 600, 50) === 12);
  check("typing nonsense does nothing",
    C.s1apParsePage("", 600, 50) === null && C.s1apParsePage("abc", 600, 50) === null &&
    C.s1apParsePage("-2", 600, 50) === null && C.s1apParsePage("3.5", 600, 50) === null);
  check("the sizes offered include the default", C.S1AP_PAGE_SIZES.includes(C.S1AP_PAGE_DEFAULT));

  /* The query the device is asked. "all" matters: without it the firmware
     drops every row that has no UE address yet (statistics.c). */
  /* Empty is the default: rows that have a UE address. "all" is the firmware's
     word for including the rows that do not have one yet, and it only goes on
     the wire when it is asked for. */
  check("by default it asks for the rows that have a UE address",
    C.s1apQuery({ page: 3, size: 50 }) === "ue-ipv4=&offset=100&limit=50");
  check("including the addressless rows is an explicit all",
    C.s1apQuery({ page: 1, size: 50, all: true }).startsWith("ue-ipv4=all&"));
  check("a typed filter wins over both",
    C.s1apQuery({ page: 1, size: 25, ue: "100.64.0.9", all: true }).startsWith("ue-ipv4=100.64.0.9&"));
  check("a subnet goes through as written",
    decodeURIComponent(C.s1apQuery({ ue: "172.16.0.0/16" })).includes("ue-ipv4=172.16.0.0/16"));
  // the firmware's pair: great-than=1 keeps rows idle longer than max-idle
  check("idle at most sends great-than=0",
    C.s1apQuery({ idleSecs: "600", idleOp: "le" }).includes("max-idle=600&great-than=0"));
  check("idle longer than sends great-than=1",
    C.s1apQuery({ idleSecs: "600", idleOp: "gt" }).includes("max-idle=600&great-than=1"));
  check("an empty or zero idle is no filter at all",
    !C.s1apQuery({ idleSecs: "" }).includes("max-idle") && !C.s1apQuery({ idleSecs: "0" }).includes("max-idle"));

  /* An address the firmware cannot parse drops every row, which reads as an
     empty table rather than as a typo -- so it is caught here. */
  check("a plain address and a subnet are accepted",
    C.s1apUeFilterProblem("100.64.0.9") === null && C.s1apUeFilterProblem("100.64.0.0/16") === null &&
    C.s1apUeFilterProblem("100.64.0.0/255.255.0.0") === null);
  check("blank and all are accepted",
    C.s1apUeFilterProblem("") === null && C.s1apUeFilterProblem("all") === null);
  check("nonsense is caught",
    !!C.s1apUeFilterProblem("banana") && !!C.s1apUeFilterProblem("100.64.0") &&
    !!C.s1apUeFilterProblem("300.1.1.1") && !!C.s1apUeFilterProblem("10.0.0.0/33"));
  check("idle seconds must be a whole number",
    C.s1apIdleProblem("600") === null && C.s1apIdleProblem("") === null && !!C.s1apIdleProblem("5m"));

  // a row range is a count, not a tile figure: 51,234 rather than 51.23K
  check("counts are grouped, not compacted",
    C.fmtCount(51234) === "51,234" && C.fmtCount(0) === "0" && C.fmtCount(1000000) === "1,000,000");
  check("idle time reads at a glance",
    C.fmtIdle(0) === "0s" && C.fmtIdle(45) === "45s" && C.fmtIdle(200) === "3m 20s" &&
    C.fmtIdle(7500) === "2h 05m" && C.fmtIdle(200000) === "2d 07h");
}

/* ---------- version strings as daemons print them --------------------------- */
group("service version strings");
{
  /* The boilerplate goes, the program stays: the row is named for the service
     (pyhttpd), not for the program answering (nginx), so a bare number would
     leave the reader guessing which of the two it belongs to. */
  check("a labelled version keeps the program and the number",
    C.shortVersion("nginx version: nginx/1.22.1") === "nginx 1.22.1" &&
    C.shortVersion("NET-SNMP version:  5.5.2.1") === "NET-SNMP 5.5.2.1");
  // OpenSSH names two products on one line; taking it apart would lose one
  check("a line naming two products is left alone",
    C.shortVersion("OpenSSH_10.2p1, OpenSSL 1.1.1t  7 Feb 2023") === "OpenSSH_10.2p1, OpenSSL 1.1.1t  7 Feb 2023");
  check("a bare number is already short", C.shortVersion("1.0.0") === "1.0.0");
  check("busybox keeps its banner", C.shortVersion("BusyBox v1.20.2 (2014-09-11) multi-call binary.")
    === "BusyBox v1.20.2 (2014-09-11) multi-call binary.");
  check("nothing in, nothing out", C.shortVersion("") === "" && C.shortVersion(null) === "");
}

/* ---------- port hardware addresses ---------------------------------------- */
group("port MAC lookup");
{
  const payload = { ts: 1, port_mac: [[0, "40:60:5a:02:df:66", "P0"], [1, "40:60:5a:02:df:67", "P1"]],
    management_port_mac: [[0, "40:60:5a:02:df:65", "M0"]] };
  const m = C.portMacMap(payload);
  // the settings page shows one table, so both lists fold into one map
  check("data and management ports are in the same map",
    m.P0 === "40:60:5a:02:df:66" && m.P1 === "40:60:5a:02:df:67" && m.M0 === "40:60:5a:02:df:65");
  check("a device that reports neither gives an empty map",
    Object.keys(C.portMacMap({})).length === 0 && Object.keys(C.portMacMap(null)).length === 0);
  // a short or blank row is dropped rather than becoming an empty cell
  check("malformed rows are ignored", (() => {
    const bad = C.portMacMap({ port_mac: [[0, "aa:bb"], [1, "", "P1"], [2, "cc:dd:ee:ff:00:11", "P2"], "nope"] });
    return Object.keys(bad).join() === "P2";
  })());
}

/* ---------- switch interface (cpss) ---------------------------------------- */
group("switch interface");
{
  const payload = { interfaces: [
    { name: "0/0", enable: true, link: false, speed: "1000", speed_support: ["1000", "10000", "25000"],
      fec: "None", fec_support: ["None", "FC", "RS", "RS-544"], gbic_part_number: "", gbic_serial: "",
      gbic_rx_power: "-inf dBm", gbic_tx_power: "-inf dBm" },
    { name: "0/1", enable: false, link: true, speed: "100000", speed_support: ["1000", "10000", "25000", "40000", "100000"],
      fec: "RS", fec_support: ["None", "RS"], gbic_part_number: "PN1", gbic_serial: "SN1",
      gbic_rx_power: "-2.1 dBm", gbic_tx_power: "-1.8 dBm" },
  ] };
  const rows = C.parseSwitchInterfaces(payload);
  check("both ports come through", rows.length === 2);
  check("what the operator can change is kept apart from what they cannot", (() => {
    const r = rows[1];
    return r.enable === false && r.link === true && r.speed === "100000" &&
      r.speedSupport.includes("100000") && r.fec === "RS" && r.gbicPn === "PN1" && r.rx === "-2.1 dBm";
  })());
  check("a broken payload gives no rows",
    C.parseSwitchInterfaces({}).length === 0 && C.parseSwitchInterfaces(null).length === 0);
  /* The back end shuts the three siblings down when a master bonds its lanes
     (views.py's hundred_g_mapping, which acts on 40G exactly as on 100G), so
     the page has to say so beforehand. */
  const victims = C.bondVictims(rows);
  check("a 100G port names the ports it takes with it",
    JSON.stringify(victims) === JSON.stringify({ "0/1": { speed: "100000", ports: ["0/0", "0/2", "0/3"] } }));
  check("40G takes them too -- four lanes either way",
    JSON.stringify(C.bondVictims(rows.map((r) => r.name === "0/1" ? { ...r, speed: "40000" } : r)))
      === JSON.stringify({ "0/1": { speed: "40000", ports: ["0/0", "0/2", "0/3"] } }));
  check("and says nothing when none is bonded",
    Object.keys(C.bondVictims(rows.map((r) => ({ ...r, speed: "25000" })))).length === 0);
  check("25G does not bond", C.BOND_SPEEDS.join() === "40000,100000");
  check("only the four masters can do it",
    Object.keys(C.LANE_GROUPS).join() === "0/1,0/5,0/9,0/13");
  // the switch says 0/N, the front of the box says VN
  check("switch names map to panel names",
    C.switchPanelName("0/13") === "V13" && C.switchPanelName("H1") === "H1");
  /* The traffic page reads the bonding off the counters it already has rather
     than asking the switch: the engine reports the master at its bonded speed
     and the three whose lanes it took at 0. */
  const stats = [
    { name: "V0", speed: 0 }, { name: "V1", speed: 100000 }, { name: "V2", speed: 0 },
    { name: "V3", speed: 0 }, { name: "V4", speed: 1000 }, { name: "V5", speed: 25000 },
    { name: "V13", speed: 40000 }, { name: "V12", speed: 0 },
    { name: "V14", speed: 0 }, { name: "V15", speed: 0 },
  ];
  const bonds = C.statsBonds(stats, "Q16");
  check("a bond is one port covering four, in panel names",
    bonds.length === 2 && bonds[0].master === "V1" && bonds[0].speed === "100000" &&
    bonds[0].members.join() === "V0,V1,V2,V3");
  check("40G bonds the same way", bonds[1].master === "V13" && bonds[1].speed === "40000" &&
    bonds[1].members.join() === "V12,V13,V14,V15");
  check("an ordinary speed on a master is no bond",
    C.statsBonds(stats.map((r) => r.name === "V1" ? { ...r, speed: 25000 } : r), "Q16").length === 1);
  check("a chassis whose cages do not bond never claims one",
    C.statsBonds(stats, "T12S").length === 0 && C.statsBonds(stats, "").length === 0);
  check("no statistics, no claim", C.statsBonds([], "Q16").length === 0);
  check("the traffic table can tell a member from the master",
    C.bondTag(bonds, "V2").master === "V1" && C.bondTag(bonds, "V4") === null);
  {
    const L = C.panelLayout("Q16");
    const M = C.bondPanelLayout(L, [bonds[0]]);
    check("the panel draws the bond as one cage, not four",
      M.cages.length === L.cages.length - 3);
    const wide = M.cages.find((c) => c.name === "V1");
    const four = ["V0", "V1", "V2", "V3"].map((n) => L.cages.find((c) => c.name === n));
    check("and it covers exactly the four it swallowed",
      wide.bond === "100000" &&
      wide.x === Math.min(...four.map((c) => c.x)) &&
      wide.y === Math.min(...four.map((c) => c.y)) &&
      wide.x + wide.w === Math.max(...four.map((c) => c.x + c.w)) &&
      wide.y + wide.h === Math.max(...four.map((c) => c.y + c.h)));
    check("no bonds leaves the drawing alone", C.bondPanelLayout(L, []) === L);
  }
  // an empty cage reads "-inf dBm", which is not a measurement
  check("no light reads as a dash, a real level reads as itself",
    C.dbmText("-inf dBm") === "" && C.dbmText("-2.1 dBm") === "-2.1 dBm" && C.dbmText(null) === "");
  // the switch service, as systemctl describes it
  check("a running service is running and not broken", (() => {
    const s = C.cpssService({ active: "active", sub: "running", enabled: "enabled", pid: "9302" });
    return s.running && !s.broken && s.known && s.pid === "9302";
  })());
  check("a dead one says so", (() => {
    const s = C.cpssService({ active: "failed", sub: "failed", pid: "0" });
    return !s.running && s.broken && s.known && s.pid === "";
  })());
  check("activating is not yet running",
    C.cpssService({ active: "active", sub: "auto-restart" }).broken === true);
  check("a probe that failed is unknown, not down", (() => {
    const s = C.cpssService(null);
    return !s.known && !s.running && !s.broken;
  })());
  // the device reads its own output back, so send the same shape
  const body = C.switchInterfacePayload(rows);
  check("apply sends name, enable, speed and fec",
    JSON.stringify(body.interfaces[0]) === JSON.stringify({ name: "0/0", enable: true, speed: "1000", fec: "None" }));
  check("and nothing the device would not accept",
    Object.keys(body.interfaces[0]).join() === "name,enable,speed,fec");
  check("only the edited rows count as changed", (() => {
    const cur = rows.map((r) => r.name === "0/0" ? { ...r, speed: "10000" } : r);
    const ch = C.switchIfaceChanged(rows, cur);
    return ch.length === 1 && ch[0].name === "0/0";
  })());
  check("a link coming up on its own is not a change",
    C.switchIfaceChanged(rows, rows.map((r) => ({ ...r, link: !r.link }))).length === 0);
  // the mode is a symlink to one of two files
  check("each mode names its file",
    C.switchModeFile("normal") === "normal.config" && C.switchModeFile("custom") === "custom.config");
  check("an unknown mode falls back to the normal file", C.switchModeFile("") === "normal.config");
  check("the restart is announced with the time it takes", C.SWITCH_RESTART_SECONDS === 20);
}

/* ---------- MEC and deduplication ports ----------------------------------- */
group("SNMP examples");
{
  /* Checked against .189 and .151 with a GETNEXT walk: the tree is
     .1.3.6.1.4.1.49584 > 2 model > 1 grism, the flow table is a column then a
     row index, and that index starts at 0. */
  check("the enterprise root is packetx's", C.MIB_ROOT === ".1.3.6.1.4.1.49584");
  check("the flow table entry is where the counters hang",
    C.MIB_FLOW_ENTRY === ".1.3.6.1.4.1.49584.2.1.2.1.1");
  const by = Object.fromEntries(C.SNMP_EXAMPLES.map((e) => [e.key, e]));
  check("the columns are the ones the sub-agent registers",
    by["snmp.exName"].oid.endsWith(".3") && by["snmp.exLink"].oid.endsWith(".4") &&
    by["snmp.exInBytes"].oid.endsWith(".11") && by["snmp.exInMbps"].oid.endsWith(".12") &&
    by["snmp.exOutBytes"].oid.endsWith(".30") && by["snmp.exOutMbps"].oid.endsWith(".31"));
  check("the scalars end in .0, as scalars do",
    by["snmp.exPorts"].oid.endsWith(".2.1.1.0") &&
    by["snmp.exSessions"].oid.endsWith(".2.1.3.2.0") &&
    by["snmp.exSessionsV6"].oid.endsWith(".2.1.4.2.0"));
  /* A column needs a row; a scalar does not, and appending an index to one
     would simply return nothing. */
  check("only the per-interface rows ask for an index",
    C.SNMP_EXAMPLES.filter((e) => e.row).length === 5 && !by["snmp.exPorts"].row &&
    !by["snmp.exSessions"].row);
  {
    const ids = (mib) => C.snmpExampleGroups(mib).map((g) => g.id).join();
    const all = C.snmpExampleGroups("grismSystem OBJECT IDENTIFIER ::= { grism 6 }");
    check("the device's own state is offered where its MIB defines it, the standard objects always",
      all.map((g) => g.id).join() === "if,sys,std" && ids("") === "if,std"
      && ids("grismSystemAlert OBJECT IDENTIFIER ::= { packetxMIB 4 }") === "if,std");
    check("every example is in one group, once", all.reduce((n, g) => n + g.rows.length, 0) === C.SNMP_EXAMPLES.length
      && new Set(C.SNMP_EXAMPLES.map((e) => e.oid)).size === C.SNMP_EXAMPLES.length);
    check("a scalar is got, a column is walked", all.slice(1).every((g) => g.rows.every((e) => !!e.walk === !e.oid.endsWith(".0"))));
  }
  check("the name column is walked, the rest are got",
    by["snmp.exName"].walk === true && !by["snmp.exInBytes"].walk);
  {
    const mib = "PACKETX-MIB DEFINITIONS ::= BEGIN\n", cur = mib + "grismAlertRaised NOTIFICATION-TYPE\n";
    const box = (a) => async (p) => { const b = a[p]; if (b === undefined) throw new Error("no answer"); return { ok: b !== null, text: async () => b ?? "" }; };
    const N = "/grism/task/get_mib", O = "/data/PACKETX-MIB.txt";
    const got = await Promise.all([{ [N]: cur, [O]: mib }, { [N]: null, [O]: mib }, { [N]: null, [O]: null }, { [N]: "<html>", [O]: "<html>" }, {}]
      .map((a) => C.fetchMib(box(a))));
    check("the MIB: the firmware's own, the old console's named as old, or none", got.map((g) => g.state).join() === ",old,none,none,none"
      && got[0].text === cur && got[1].text === mib && got[3].text === "");
  }
  check("the command carries the device and the community", (() => {
    const cmd = C.snmpCommand(by["snmp.exInBytes"], "192.168.1.189", "packetxsnmp");
    return cmd === "snmpget -v2c -c packetxsnmp 192.168.1.189 " +
      ".1.3.6.1.4.1.49584.2.1.2.1.1.11.<index>";
  })());
  check("walking one says walk",
    C.snmpCommand(by["snmp.exName"], "d", "c").startsWith("snmpwalk -v2c -c c d "));
  check("with nothing known it still reads as a command",
    C.snmpCommand(by["snmp.exPorts"], "", "") === "snmpget -v2c -c public <device> .1.3.6.1.4.1.49584.2.1.1.0");
}

group("firmware version, with a build number");
{
  /* get_version answers "<version>-<revision>", and the version is
     <line>.<YYMMDD>.<build>. The build number was added because more than one
     image can be cut in a day; images from before it have three parts. */
  const v = C.parseFirmwareVersion("7.6.260922.3-cc28e8d4ba467b39c1fd2b72c13cd77f97a59ff6");
  check("the version and the commit come apart",
    v.version === "7.6.260922.3" && v.revision.startsWith("cc28e8d4"));
  check("and the version comes apart into its own parts",
    v.line === "7.6" && v.date === "260922" && v.build === "3");
  check("an image from before the build number simply has none", (() => {
    const o = C.parseFirmwareVersion("6.5.260921-b7433a3d");
    return o.version === "6.5.260921" && o.build === "" && o.date === "260921";
  })());
  check("a version with no commit after it still reads",
    C.parseFirmwareVersion("7.6.260922.1").version === "7.6.260922.1" &&
    C.parseFirmwareVersion("7.6.260922.1").revision === "");
  check("nothing in, nothing claimed",
    C.parseFirmwareVersion("").version === "" && C.parseFirmwareVersion(null).build === "");
  /* The line is still the first two parts, so telling the product lines apart
     is unaffected by the extra one. */
  check("the build number does not confuse the product line",
    C.firmwareRestartsOnly("7.6.260922.3") === true &&
    C.firmwareRestartsOnly("6.5.260921.2") === false);
}

group("how a firmware update ends, per product line");
{
  /* The version file is rewritten while the services are still coming back,
     so the page holds for a fixed spell instead of letting go the moment the
     number changes. */
  check("the hold is ten seconds", C.FIRMWARE_RESTART_HOLD_SECONDS === 10);
  check("what is left of it counts down whole seconds",
    C.firmwareHoldLeft(10_000, 0) === 10 && C.firmwareHoldLeft(10_000, 4_200) === 6 &&
    C.firmwareHoldLeft(10_000, 9_100) === 1);
  check("and never goes negative or claims time on a device that reboots",
    C.firmwareHoldLeft(10_000, 10_000) === 0 && C.firmwareHoldLeft(10_000, 99_999) === 0 &&
    C.firmwareHoldLeft(0, 5_000) === 0 && C.firmwareHoldLeft(undefined, 5_000) === 0);
  /* MIPS (6.5.x) restarts the device; arm64 (7.6.x) restarts only the services
     the image replaced, so the page must describe -- and detect -- a different
     thing. The version line is what every device reports that says which. */
  check("6.5 reboots", C.firmwareRestartsOnly("6.5.260921") === false);
  check("7.6 does not", C.firmwareRestartsOnly("7.6.260922") === true);
  check("a version with the revision appended still reads",
    C.firmwareRestartsOnly("7.6.260922-cc28e8d4") === true);
  check("anything unreadable falls back to the older behaviour",
    C.firmwareRestartsOnly("") === false && C.firmwareRestartsOnly(null) === false &&
    C.firmwareRestartsOnly("unknown") === false);
}

group("service state, beside what the configuration asks for");
{
  const status = C.parseServiceStatus({ service_status: {
    grism: { state: "running", pids: [1467] },
    sshd: { state: "running", pids: [1470] },
    snmpd: { state: "stopped", pids: [] },
    lldpd: { state: "unknown" },
  } });
  check("the device's answer is read as given",
    status.grism.state === "running" && status.snmpd.state === "stopped" && status.grism.pids[0] === 1467);
  check("a service that is on and up is simply running", (() => {
    const r = C.serviceRowState({ name: "sshd", enable: true }, status);
    return r.state === "running" && r.pids.join() === "1470" && r.mismatch === false;
  })());
  /* The two things worth pointing at: enabled and dead, or switched off and
     still there until the next boot. */
  check("enabled but not running is a mismatch",
    C.serviceRowState({ name: "snmpd", enable: true }, status).mismatch === true);
  check("disabled but still running is a mismatch too",
    C.serviceRowState({ name: "grism", enable: false }, status).mismatch === true);
  check("disabled and stopped is not",
    C.serviceRowState({ name: "snmpd", enable: false }, status).mismatch === false);
  /* Some services have no process of their own -- xmlrpc runs inside grism,
     backup is a cron job -- and "stopped" would be a claim, not a reading. */
  check("unknown stays unknown and never reads as a mismatch", (() => {
    const a = C.serviceRowState({ name: "lldpd", enable: true }, status);
    const b = C.serviceRowState({ name: "xmlrpc", enable: true }, status);
    return a.state === "unknown" && !a.mismatch && b.state === "unknown" && !b.mismatch;
  })());
  check("nothing read yet is unknown, not stopped",
    C.serviceRowState({ name: "sshd", enable: true }, {}).state === "unknown");
  check("a broken payload yields no claims",
    Object.keys(C.parseServiceStatus(null)).length === 0 &&
    Object.keys(C.parseServiceStatus({})).length === 0);
  // the packet application is the device; there is no state with it off
  check("grism has no toggle", C.ALWAYS_ON_SERVICES.has("grism") && !C.ALWAYS_ON_SERVICES.has("sshd"));
  /* xmlrpc is the interface grism itself listens on, not a service beside it,
     so a row for it would be a second row for grism. */
  /* Fixed in the firmware, not configurable: src/main.c:1240 and
     dpdk/init.c:466 both set xargs->port = 9125. */
  check("the xmlrpc port is the one the firmware binds", C.XMLRPC_PORT === 9125);
  check("xmlrpc is not listed as a service of its own", (() => {
    const rows = C.parseServices({ services: [
      { name: "grism", enable: true }, { name: "xmlrpc", enable: true }, { name: "sshd", enable: true }] });
    return rows.map((r) => r.name).join() === "grism,sshd";
  })());
  check("each update target names its file and what identifies it", (() => {
    const by = Object.fromEntries(C.COMPONENT_TARGETS.map((t) => [t.id, t]));
    return C.COMPONENT_TARGETS.map((t) => t.id).join() === "grism-studio,pywww,sshd,mmdb" &&
      by["grism-studio"].file === "grism-studio.tgz" && by["grism-studio"].marker === "index.html" &&
      by["pywww"].file === "pywww.tgz" && by["pywww"].marker === "pywww/manage.py" &&
      by["sshd"].marker === "usr/sbin/sshd";
  })());
  /* The country database is one file, not an archive, so the picker has to
     offer .mmdb -- a file chooser filtered to .tgz cannot see it at all. */
  check("the file chooser offers what each target actually takes", (() => {
    const by = Object.fromEntries(C.COMPONENT_TARGETS.map((t) => [t.id, t]));
    return by["mmdb"].accept === ".mmdb" && by["sshd"].accept === ".tgz" &&
      by["mmdb"].marker === undefined;
  })());
  /* Which database is installed, read off its name -- the mtime on the file is
     when it was copied here, not when it was cut. */
  check("the month comes off the database name",
    C.countryDbDate("dbip-country-2025-10.mmdb") === "2025-10");
  check("a day in the name is kept",
    C.countryDbDate("dbip-country-lite-2025-10-01.mmdb") === "2025-10-01");
  check("a name with no date is left to speak for itself",
    C.countryDbDate("dbip-country.mmdb") === "" && C.countryDbDate() === "");
  /* A new country database is opened by a reload, and the answer says whether
     one was asked for; an older pywww answered nothing and restarted grism. */
  check("the database upload says what the engine did with it",
    C.uploadDoneKey("mmdb", { file: "x.mmdb", reload: "asked" }) === "set.upDoneMmdbReload" &&
    C.uploadDoneKey("mmdb", { reload: "unused" }) === "set.upDoneMmdbUnused" &&
    C.uploadDoneKey("mmdb", { reload: "stopped" }) === "set.upDoneMmdbStopped" &&
    C.uploadDoneKey("mmdb", { reload: "failed" }) === "set.upDoneMmdbFailed" &&
    C.uploadDoneKey("mmdb", null) === "set.upDoneMmdbRestart" &&
    C.uploadDoneKey("grism-studio", null) === "set.upDoneStudio" &&
    C.uploadDoneKey("pywww", null) === "set.upDone");
  check("every database upload message is in both languages", (() => {
    const keys = ["set.upDoneMmdbReload", "set.upDoneMmdbUnused", "set.upDoneMmdbStopped",
      "set.upDoneMmdbFailed", "set.upDoneMmdbRestart"];
    return keys.every((k) => !!I18N.en[k] && !!I18N["zh-TW"][k] && I18N.en[k] !== I18N["zh-TW"][k]);
  })());
  /* The ports come from the sockets the process holds, so a service that
     listens on nothing simply has none -- not a guess from its name. */
  const withPorts = C.parseServiceStatus({ service_status: {
    sshd: { state: "running", pids: [1], ports: ["TCP 22"] },
    snmpd: { state: "running", pids: [2], ports: ["UDP 161", "TCP 199"] },
    lldpd: { state: "running", pids: [3] },
  } });
  check("the ports come through in order", withPorts.snmpd.ports.join() === "UDP 161,TCP 199");
  check("a row carries them", C.serviceRowState({ name: "sshd", enable: true }, withPorts).ports[0] === "TCP 22");
  check("a service that listens on nothing has none",
    C.serviceRowState({ name: "lldpd", enable: true }, withPorts).ports.length === 0);
}

group("NOT holds a group, so it can be added to");
{
  const n = C.mkNot();
  check("a new NOT wraps a group, not a bare condition",
    n.t === "not" && n.children.length === 1 && n.children[0].t === "or");
  check("and that group starts with one condition",
    n.children[0].children.length === 1 && n.children[0].children[0].t === "find");
  /* run.xsd's notType takes exactly one sub-expression, and or/and are among
     them -- so the nesting is what the firmware already accepts. */
  const doc = { filters: [{ id: 1, name: "x", sessionBase: "no", root: { t: "or", children: [n] } }],
    outputs: [], inputs: [], actions: [], chains: [] };
  const xml = C.serializeRun(doc);
  check("it serialises as <not><or><find/></or></not>",
    /<not>\s*<or>\s*<find[^>]*\/>\s*<\/or>\s*<\/not>/.test(xml), xml.split("\n").slice(1, 9).join(" "));
  check("and comes back the same way", (() => {
    const back = C.parseRun(xml).doc.filters[0].root;
    const not = back.children[0];
    return not.t === "not" && not.children[0].t === "or" && not.children[0].children[0].t === "find";
  })());
}

group("heartbeat conditions name the hop they watch");
{
  /* The firmware turns both heartbeat fields into an index into the configured
     targets (fc.c:3523). A number on screen says nothing about what is being
     watched, so the configuration is what turns it back into a hop. */
  const targets = [
    { id: 4, enable: true, sendPort: "P0", receivePort: "P1", description: "east link" },
    { id: 7, enable: false, sendPort: "P2", receivePort: "P3", description: "" },
  ];
  const en = makeT("en");
  const idFind = (val) => ({ t: "or", children: [{ t: "find", field: "heartbeat.target.miss.id", rel: "==", val }] });
  check("an id resolves to its ports and description",
    /P0 → P1/.test(C.describeCriterion(idFind("4"), en, targets)) &&
    /east link/.test(C.describeCriterion(idFind("4"), en, targets)),
    C.describeCriterion(idFind("4"), en, targets));
  check("a disabled target says so",
    /disabled/.test(C.describeCriterion(idFind("7"), en, targets)), C.describeCriterion(idFind("7"), en, targets));
  /* seek_idx returns 0 for an id it cannot find, so the filter quietly watches
     the first target rather than nothing at all -- worth saying. */
  check("an id that is not configured is called out",
    /no such target/.test(C.describeCriterion(idFind("99"), en, targets)), C.describeCriterion(idFind("99"), en, targets));
  check("nth counts from zero over the configured targets", (() => {
    const nth = (val) => ({ t: "or", children: [{ t: "find", field: "heartbeat.target.miss.nth", rel: "==", val }] });
    return /P0 → P1/.test(C.describeCriterion(nth("0"), en, targets)) &&
      /P2 → P3/.test(C.describeCriterion(nth("1"), en, targets)) &&
      /no such target/.test(C.describeCriterion(nth("2"), en, targets));
  })());
  check("with no configuration loaded it stays a plain number",
    C.describeCriterion(idFind("4"), en) === "Heartbeat miss (target id) == 4" &&
    C.describeCriterion(idFind("4"), en, []) === "Heartbeat miss (target id) == 4");
  check("other fields are untouched by any of this",
    C.describeCriterion({ t: "or", children: [{ t: "find", field: "tcp.port", rel: "==", val: "4" }] }, en, targets)
      === "TCP port (src or dst) == 443".replace("443", "4"));
  check("the hop reaches the chain hover", (() => {
    const filters = [{ id: 1, name: "hb", root: idFind("4") }];
    return /P0 → P1/.test(C.branchConditions("F1", filters, en, targets)[0].cond);
  })());
  check("and the overview's filter list", (() => {
    const doc = { filters: [{ id: 1, name: "hb", root: idFind("4") }], chains: [], outputs: [] };
    return /P0 → P1/.test(C.describeDoc(doc, en, targets).filters[0].cond);
  })());
  check("a list that does not carry the enable flag claims nothing about it",
    !/disabled/.test(C.describeCriterion(idFind("4"), en,
      [{ id: 4, sendPort: "P0", receivePort: "P1" }])));
  check("a target with no ports set does not invent an arrow",
    !/→/.test(C.describeCriterion(idFind("8"), en,
      [{ id: 8, enable: true, sendPort: "", receivePort: "", description: "half set" }])));
}

group("what a chain node is doing");
{
  const filters = [
    { id: 1, name: "web", root: { t: "or", children: [
      { t: "find", field: "tcp.port", rel: "==", val: "443" }] } },
    { id: 3, name: "", root: { t: "and", children: [] } },
  ];
  const rows = C.branchConditions("F1,!F3,F9", filters, makeT("en"));
  check("every reference is resolved, in order", rows.map((r) => r.id).join() === "F1,F3,F9");
  check("a filter reads as its name and its conditions",
    rows[0].name === "web" && /443/.test(rows[0].cond), rows[0].cond);
  check("a negated reference says so", rows[1].neg === true && rows[0].neg === false);
  /* An empty <or> matches everything -- legal, and worth saying rather than
     showing an empty line. */
  check("an empty filter says it matches everything",
    rows[1].empty && /matches everything/.test(rows[1].cond), rows[1].cond);
  check("a reference to nothing is reported, not skipped",
    rows[2].missing && /no filter/.test(rows[2].cond), rows[2].cond);
  check("nothing to resolve yields nothing", C.branchConditions("", filters).length === 0 &&
    C.branchConditions(null, filters).length === 0);

  /* An output is worth hovering only when it is one: a plain port is already
     printed on the node. */
  const outputs = [
    { id: 1, name: "mirror", port: "P5", mods: [
      { k: "Q", val: "100", op: "add" },
      { k: "stripping", val: "vxlan" },
      { k: "modify_srcip", val: "10.1.1.1", attrs: { nat: "yes", sessionDir: "no" } }],
      oattrs: { stl: "60" } },
    { id: 2, name: "plain", port: "P6", mods: [], oattrs: {} },
  ];
  const outs = C.outDestinations("O1,P3", outputs, makeT("en"));
  check("only defined outputs are described", outs.length === 1 && outs[0].id === "O1");
  check("the port it sends to comes along", outs[0].port === "P5" && outs[0].name === "mirror");
  check("every action is named, with its operation and value",
    outs[0].actions.some((a) => /VLAN tag \(Q\) add 100/.test(a)) &&
    outs[0].actions.some((a) => /Strip header\/tag vxlan/.test(a)), outs[0].actions.join(" | "));
  check("an attribute that is set is kept, one that is not is dropped",
    outs[0].actions.some((a) => /Modify source IP 10\.1\.1\.1 nat/.test(a)) &&
    !outs[0].actions.some((a) => /sessionDir/.test(a)), outs[0].actions.join(" | "));
  check("the output's own attributes are listed too",
    outs[0].actions.some((a) => a === "stl 60"));
  check("an output that does nothing says so",
    /forwards unchanged/.test(C.outDestinations("O2", outputs, makeT("en"))[0].actions[0]));
  check("a node that names only ports has nothing to add",
    C.outDestinations("P1,P2", outputs).length === 0);
}

group("traffic that is moving");
{
  /* The rates are rounded to two decimals, so a port carrying a few packets a
     second reads 0.00 Mbps -- the packet counters are what says otherwise. */
  const first = C.portMovement(new Map(), [
    { name: "P0", inPackets: 10, outPackets: 0 },
    { name: "P1", inPackets: 0, outPackets: 0 }]);
  check("the first sample claims nothing: there is nothing to compare with",
    Object.keys(first.moved).length === 0 && first.next.size === 2);
  const second = C.portMovement(first.next, [
    { name: "P0", inPackets: 11, outPackets: 0 },
    { name: "P1", inPackets: 0, outPackets: 0 }]);
  check("a counter that grew is traffic, on that port and that direction",
    JSON.stringify(second.moved) === JSON.stringify({ P0: { in: true, out: false } }));
  const bothWays = C.portMovement(second.next, [
    { name: "P0", inPackets: 12, outPackets: 5 },
    { name: "P1", inPackets: 3, outPackets: 0 }]);
  check("both directions are reported apart",
    bothWays.moved.P0.in && bothWays.moved.P0.out && bothWays.moved.P1.in && !bothWays.moved.P1.out);
  const still = C.portMovement(bothWays.next, [
    { name: "P0", inPackets: 12, outPackets: 5 },
    { name: "P1", inPackets: 3, outPackets: 0 }]);
  check("a port that carried nothing says nothing", Object.keys(still.moved).length === 0);
  /* Counters going backwards is the device having been cleared, not traffic;
     flashing the whole table at that moment would be a lie. */
  const cleared = C.portMovement(still.next, [
    { name: "P0", inPackets: 0, outPackets: 0 },
    { name: "P1", inPackets: 0, outPackets: 0 }]);
  check("clearing the counters is not traffic", Object.keys(cleared.moved).length === 0);
  check("and the next sample starts from the cleared values",
    C.portMovement(cleared.next, [{ name: "P0", inPackets: 1, outPackets: 0 }]).moved.P0.in === true);
  check("a port that appears mid-run is not treated as having moved",
    Object.keys(C.portMovement(new Map([["P0", { in: 0, out: 0 }]]),
      [{ name: "P9", inPackets: 400, outPackets: 400 }]).moved).length === 0);
  check("rows without a name are ignored, and rubbish counts as zero",
    Object.keys(C.portMovement(new Map(), [{ inPackets: 5 }, { name: "", inPackets: 5 }]).moved).length === 0 &&
    C.portMovement(new Map([["P0", { in: 0, out: 0 }]]), [{ name: "P0", inPackets: "x" }]).moved.P0 === undefined);
}

group("F3T1G4 front panel");
{
  /* ERS5511: three SFP28 and one SFP+ in a row, four copper jacks in two
     stacked columns with the odd number on top, and a management block that
     is eight sockets on a switch hub uplinked to M0. P8-P11 are LOOP ports
     inside the box and have no cage on the front. */
  const L = C.panelLayout("F3T1G4");
  check("the model is recognised", C.hasFrontPanel("F3T1G4") && C.panelModel("f3t1g4") === "F3T1G4");
  check("eight cages, and no LOOP ports among them",
    L.cages.length === 8 && !L.cages.some((c) => ["P8", "P9", "P10", "P11"].includes(c.name)),
    L.cages.map((c) => c.name).join(","));
  check("the first four are fibre, the last four copper",
    ["P0", "P1", "P2", "P3"].every((n) => L.cages.find((c) => c.name === n).kind === "sfp") &&
    ["P4", "P5", "P6", "P7"].every((n) => L.cages.find((c) => c.name === n).kind === "rj45"));
  const at = (n) => L.cages.find((c) => c.name === n);
  check("the fibre row is one row, left to right",
    [at("P0"), at("P1"), at("P2"), at("P3")].every((c, i, a) => c.y === a[0].y) &&
    at("P0").x < at("P1").x && at("P1").x < at("P2").x && at("P2").x < at("P3").x);
  check("the copper is stacked odd above even",
    at("P5").y < at("P4").y && at("P7").y < at("P6").y &&
    at("P5").x === at("P4").x && at("P7").x === at("P6").x && at("P4").x < at("P6").x);
  check("the fibre sits left of the copper", at("P3").x < at("P4").x);
  check("the management block is eight sockets in two rows of four",
    L.mgmt.jacks.length === 8 &&
    new Set(L.mgmt.jacks.map((j) => j.y)).size === 2 &&
    new Set(L.mgmt.jacks.map((j) => j.x)).size === 4);
  check("and it is right of everything else",
    L.mgmt.x > Math.max(...L.cages.map((c) => c.x + c.w)) && L.width > L.mgmt.x + L.mgmt.w);
  check("every cage fits inside the chassis",
    L.cages.every((c) => c.x > 0 && c.x + c.w <= L.width && c.y > 0 && c.y + c.h <= L.height));
  // the statistics keyed by cage name, as the panel reads them
  const st = C.panelStates([{ name: "P5", linkStatus: 1, inPackets: 5 }], "F3T1G4");
  check("a link on a stacked port lands on that port",
    st.P5.link === true && st.P4.link === false);
}

group("MEC settings");
{
  /* The firmware's cron is compared field by field with a single atoi
     (main.c:1478), so anything richer than * or one number is silently wrong,
     and the month field is tm_mon -- 0 is January. */
  check("the default the devices ship with is valid", C.cronProblem("0 2 * * 1") === null);
  check("all stars is valid", C.cronProblem("* * * * *") === null);
  check("a missing field is caught", C.cronProblem("0 2 * *")?.kind === "fields");
  check("a step expression is caught, because atoi reads it as 0",
    C.cronProblem("*/5 * * * *")?.kind === "syntax");
  check("a range is caught", C.cronProblem("0 1-5 * * *")?.kind === "syntax");
  check("an hour past 23 is caught", C.cronProblem("0 24 * * *")?.kind === "range");
  // tm_mon: December is 11, and 12 is not a month at all
  check("month counts from zero", C.cronProblem("0 2 * 11 *") === null && C.cronProblem("0 2 * 12 *")?.kind === "range");
  check("weekday counts from zero", C.cronProblem("0 2 * * 6") === null && C.cronProblem("0 2 * * 7")?.kind === "range");
  // an absent cron is a decision, not a mistake: the sweep just never runs
  check("an empty cron is not an error", C.mecProblems({ s1apItemsClearIdleCron: "" }).length === 0);
  check("a bad cron stops the submit", C.mecProblems({ s1apItemsClearIdleCron: "0 2 *" }).length === 1);
  /* The message has to reach the control it belongs to: the problem carries
     the offending cron field in `field`, so the card looks it up by `scope`
     instead -- spreading one over the other made the message disappear. */
  check("a cron problem says which control it belongs to",
    C.mecProblems({ s1apItemsClearIdleCron: "0 99 * * *" })[0].scope === "cron");
  check("and still says which cron field was wrong",
    C.mecProblems({ s1apItemsClearIdleCron: "0 99 * * *" })[0].field === "hour");
  check("the idle-seconds problem is scoped to its own box",
    C.mecProblems({ s1apItemsClearIdleMax: "nope" })[0].scope === "max");
  check("the idle seconds must be a number",
    C.mecProblems({ s1apItemsClearIdleMax: "604800" }).length === 0 &&
    C.mecProblems({ s1apItemsClearIdleMax: "a week" }).length === 1);
  check("the cell-identity bits must be 1..32",
    C.mecProblems({ nrCellIdentityBits: "26" }).length === 0 && C.mecProblems({ nrCellIdentityBits: "32" }).length === 0 &&
    C.mecProblems({ nrCellIdentityBits: "" }).length === 0 &&
    C.mecProblems({ nrCellIdentityBits: "0" })[0]?.scope === "nrbits" && C.mecProblems({ nrCellIdentityBits: "36" })[0]?.scope === "nrbits" &&
    C.mecProblems({ nrCellIdentityBits: "x" })[0]?.scope === "nrbits");
  check("every key the card writes is named", C.MEC_ARG_KEYS.join() ===
    "s1cCorrelation,flowExtensionGtpTunnelhdr,s1apItemsClearIdleCron,s1apItemsClearIdleMax,nrCellIdentityBits");
}

group("deduplication ports");
{
  const known = ["P0", "P1", "P2"];
  // names are resolved by the device (main.c:906); one it does not have is dropped without a word
  check("a port the device does not have is reported",
    C.dedupProblems({ deduplicationPorts: "P1,P9" }, known).map((x) => x.port).join() === "P9");
  check("an empty list is fine -- it means every port",
    C.dedupProblems({ deduplicationPorts: "" }, known).length === 0);
  check("nothing is claimed before the port list is known",
    C.dedupProblems({ deduplicationPorts: "P9" }, []).length === 0);
  check("the list round-trips through the same helpers as the tunnel lists",
    C.formatPortList(C.parsePortList(" P0 , P1 ,, P0 ")) === "P0,P1");
}

/* ---------- audit fixes: the simulate page reads in both themes ----------- */
group("simulate page colours");
{
  const { readFileSync: rf } = await import("node:fs");
  const css = rf(new URL("./GrismStudio.css", import.meta.url), "utf8");
  const varsIn = (block) => Object.fromEntries([...block.matchAll(/--(sim-out|sim-loop|sim-from|bg)\s*:\s*(#[0-9a-f]{3,6})/gi)]
    .map((m) => [m[1], m[2]]));
  const darkRoot = css.slice(css.indexOf(".gs-root{"), css.indexOf(".gs-root.light{"));
  const darkSim = varsIn(css.slice(css.indexOf(":root, .gs-root{"), css.indexOf(".gs-root.light{ --sim-out")));
  const lightSim = varsIn(css.slice(css.indexOf(".gs-root.light{ --sim-out")));
  const lightRoot = varsIn(css.slice(css.indexOf(".gs-root.light{"), css.indexOf(".gs-root.light{ --sim-out")));
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255)
    .map((s2) => s2 <= 0.03928 ? s2 / 12.92 : ((s2 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  check("both themes name every simulate colour",
    ["sim-out", "sim-loop", "sim-from"].every((k) => !!darkSim[k] && !!lightSim[k]),
    JSON.stringify({ darkSim, lightSim }));
  /* These carry meaning -- which port the packet came from, which is a LOOP,
     where the trace ends -- so they have to be readable, not merely present.
     Written inline they were dark-only and landed near 1.2:1 in light. */
  const weak = [];
  for (const [theme, sim, bg] of [["dark", darkSim, darkRoot.match(/--bg:(#[0-9a-f]{6})/i)[1]],
    ["light", lightSim, lightRoot.bg]])
    for (const k of ["sim-out", "sim-loop", "sim-from"])
      if (cr(sim[k], bg) < 4.5) weak.push(`${theme} ${k} ${cr(sim[k], bg).toFixed(2)}`);
  check("every simulate colour clears 4.5:1 against its own background", weak.length === 0, weak.join(", "));
  // the inline literals are what made it dark-only; they must not creep back
  check("the simulate rules use the variables, not literals",
    !/\.sim-node\.out \.sim-node-v\{color:#/.test(css) && !/\.dev-port\.loop\{border-color:#/.test(css));
  // an animation that never ends has to answer the reduced-motion switch
  const rm = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {"));
  check("the looping simulate animations respect reduced motion",
    ["dev-port.next", "dev-port.from", "dev-cable.active"].every((sel) => rm.includes(sel)));
}

/* ---------- audit fixes: the document model ------------------------------- */
group("ids survive a round trip");
{
  const p = (x) => C.parseRun(x).doc;
  const d = p(`<run><input id="1" type="replayPcap" name="A"/><input id="2" type="replayPcap" name="B"/>`
    + `<action id="1" name="a1"/><action id="2" name="a2"/></run>`);
  const back = p(C.serializeRun(d));
  /* <input> and <action> carry no id on the wire by design, so the parser has
     to hand out its own -- without them both rows share id 0 and an edit or a
     delete hits whichever the lookup finds first. */
  check("inputs come back with distinct ids", new Set(back.inputs.map((i) => i.id)).size === 2);
  check("actions come back with distinct ids", new Set(back.actions.map((a) => a.id)).size === 2);
  check("and in the order they were written",
    back.inputs.map((i) => i.name).join() === "A,B" && back.actions.map((a) => a.name).join() === "a1,a2");
  // an id the XML did give is identity the user may be looking at: keep it
  check("ids the config states are kept", p('<run><filter id="7"/><filter id="9"/></run>')
    .filters.map((f) => f.id).join() === "7,9");
  check("a duplicate id is only honoured once",
    new Set(p('<run><filter id="3"/><filter id="3"/><filter/></run>').filters.map((f) => f.id)).size === 3);
}

group("VLAN tag operations");
{
  const p = (x) => C.parseRun(x).doc;
  const qOf = (doc) => C.serializeRun(doc).replace(/\s*\n\s*/g, " ").match(/<Q[^<]*<\/Q>/)[0];
  /* An absent type attribute leaves the firmware's vlan.type at 0, and
     common.h defines 0 as REPLACE -- so "add" without the attribute shipped
     the opposite of what the card showed. */
  check("add writes its type out",
    qOf(p('<run><output id="1"><port>P1</port><Q type="add">100</Q></output></run>')) === '<Q type="add">100</Q>');
  check("replace writes its type out",
    qOf(p('<run><output id="1"><port>P1</port><Q type="replace">100</Q></output></run>')) === '<Q type="replace">100</Q>');
  check("a tag with no type reads back as replace, the way the firmware reads it",
    p('<run><output id="1"><port>P1</port><Q>100</Q></output></run>').outputs[0].mods[0].op === "replace");
  // the firmware matches "replace" and "add" and nothing else
  check("only the two the firmware implements are offered", C.VLAN_OPS.join() === "add,replace");
  /* Two different defaults, deliberately: a new modifier starts on "add",
     which is what the user reaches for, and now serialises that explicitly --
     while a tag that arrives with no attribute at all still reads back as
     replace, because that is what the firmware does with it. */
  check("a new VLAN modifier starts on add", C.mkOutputMod("Q").op === "add" && C.mkOutputMod("QinQ").op === "add");
  check("and writes that out", (() => {
    const doc = p('<run><output id="1"><port>P1</port></output></run>');
    doc.outputs[0].mods = [C.mkOutputMod("Q")];
    doc.outputs[0].mods[0].val = "100";
    return /<Q type="add">100<\/Q>/.test(C.serializeRun(doc));
  })());
  check("a config carrying the old remove is flagged rather than silently doing nothing", (() => {
    const doc = p('<run><output id="1"><port>P1</port><Q type="remove"></Q></output></run>');
    const probs = []; C.outputProblems(doc.outputs[0], probs);
    return probs.some((x) => /remove/.test(x.msg));
  })());
}

group("replay inputs and empty chains");
{
  const p = (x) => C.parseRun(x).doc;
  /* The form offers played-files handling for a scanned directory only, but a
     config written elsewhere may carry it on a file list -- the firmware acts
     on it either way (input_flush), so parsing and serialising must not throw
     the setting away. Switching the mode in the form is what clears it. */
  const files = p('<run><input type="replayPcap" name="A"><port>P0</port><filepath>/a.pcap</filepath>'
    + '<playedFilesHandle>delete</playedFilesHandle></input></run>');
  check("an imported file-list input keeps its played-files setting",
    /playedFilesHandle>delete</.test(C.serializeRun(files)));
  const moved = p('<run><input type="replayPcap" name="A"><port>P0</port><filepath>/a.pcap</filepath>'
    + '<playedFilesHandle>move</playedFilesHandle><playedFilesMoveTo>/done</playedFilesMoveTo></input></run>');
  check("and so does where they move to", /playedFilesMoveTo>\/done</.test(C.serializeRun(moved)));
  /* body() returns null for an unset tree; interpolating it wrote the literal
     text "null" into the config, which is well-formed so nothing objected. */
  const bare = C.serializeRun(p('<run><chain><in>P0</in></chain></run>'));
  check("a body-less chain does not serialise the word null", !/null/.test(bare), bare);
  check("and it is reported rather than silently submitted",
    C.chainProblems(null, []).length === 1);
}

/* ---------- settings page: the header travels with the scroll -------------- */
group("settings sticky header");
{
  const { readFileSync: rf } = await import("node:fs");
  const css = rf(new URL("./GrismStudio.css", import.meta.url), "utf8");
  const jsx = rf(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  const block = css.slice(css.indexOf(".set-page .set-sticky"), css.indexOf(".cj-chip"));
  check("the header block sticks to the top of the settings scroll area",
    /position: sticky/.test(block) && /background: var\(--bg\)/.test(block));
  /* The header must not move when it goes from resting to stuck: the block
     owns the page's top padding and the page itself has none, so its resting
     position and its stuck position are the same place. */
  check("the block rests where it sticks",
    /top: 0;/.test(block) && /padding-top: 24px/.test(block) &&
    /\.set-page \{ padding-top: 0; \}/.test(css));
  // a page of that look without the block would start against the bar (the user, 2026-12-24: MEC 裡面卡片太靠上面)
  check("a module's page keeps the padding", /\.set-page\.mod-tab \{ padding-top: 24px; \}/.test(css));
  // two sticky elements one inside the other leave the chips floating
  check("the index does not stick separately inside the block",
    /\.set-page \.set-sticky \.card-jump \{ position: static/.test(css));
  // the header, the section switcher and the re-read button ride together
  const sticky = jsx.slice(jsx.indexOf('<div className="set-sticky">'), jsx.indexOf("<CardJump rootRef={pageRef}"));
  check("the block holds the page header and the re-read button",
    /className="sys-head"/.test(sticky) && /sys-refresh/.test(sticky) && /set-seg/.test(sticky));
  // a jumped-to card has to clear the whole block, not just the chips
  check("the published offset measures the whole block",
    /closest\("\.set-sticky"\)/.test(jsx));
  check("the card index still clears it", /scroll-margin-top: calc\(var\(--cj-h/.test(css));
}

for (const lang of Object.keys(I18N)) {
  check(`${lang} names the panel and its legend`,
    !!I18N[lang]["panel.title"] && !!I18N[lang]["panel.mgmt"] &&
    ["keyUp", "keyDown", "keyRx", "keyTx"].every((k) => !!I18N[lang]["panel." + k]));
  // dark lamps mean two different things and the page has to say which
  check(`${lang} distinguishes "nothing read" from "all down"`,
    !!I18N[lang]["panel.noData"] && !!I18N[lang]["panel.stale"] && !!I18N[lang]["panel.unknown"]);
  check(`${lang} says what a bypass lamp means`,
    !!I18N[lang]["panel.keyBypass"] && !!I18N[lang]["panel.bypassOn"] && !!I18N[lang]["panel.bypassOff"]);
}

/* ---------- hook order ---------- */
group("hook order");
{
  /* A hook after an early return changes the hook count between renders: the
     component mounts with fewer while logged out and more once logged in, and
     React throws #310 -- which surfaces as "tab render failed" on a page the
     user was already looking at. Unit tests cannot see it, so it is checked
     statically here. */
  const { readFileSync: rf } = await import("node:fs");
  const src = rf(new URL("./GrismStudio.jsx", import.meta.url), "utf8").split("\n");
  let comp = null, earlyReturn = null;
  const offenders = [];
  src.forEach((line, i) => {
    const m = line.match(/^function ([A-Z]\w*)\(/);
    if (m) { comp = m[1]; earlyReturn = null; return; }
    if (!comp) return;
    if (/^\}/.test(line)) { comp = null; return; }
    if (earlyReturn === null && /^\s{2}if \(.*\) return /.test(line)) earlyReturn = i + 1;
    if (earlyReturn !== null && /(React\.)?use(State|Effect|Memo|Callback|Ref|LayoutEffect)\(/.test(line)
        && !line.trim().startsWith("//"))
      offenders.push(`${comp}:${i + 1} (early return at ${earlyReturn})`);
  });
  check("no component calls a hook after an early return", offenders.length === 0, offenders.join(" "));
}

/* ---------- live capture: pcap parsing ---------- */
group("pcap live view");
{
  const hexpkt = (s) => new Uint8Array(s.replace(/\s+/g, "").match(/../g).map((x) => parseInt(x, 16)));
  // a pcap file built byte by byte, in either byte order -- the same two the
  // firmware produces (master/MIPS writes LE files, dpdk/arm64 writes BE)
  const pcapBytes = (le, packets, { nanos = false } = {}) => {
    const total = 24 + packets.reduce((s, p) => s + 16 + p.data.length, 0);
    const b = new Uint8Array(total);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, nanos ? 0xa1b23c4d : 0xa1b2c3d4, le);
    dv.setUint16(4, 2, le); dv.setUint16(6, 4, le);
    dv.setUint32(16, 65535, le); dv.setUint32(20, 1, le);
    let o = 24;
    for (const p of packets) {
      dv.setUint32(o, p.sec ?? 1758600000, le);
      dv.setUint32(o + 4, p.frac ?? 123456, le);
      dv.setUint32(o + 8, p.data.length, le);
      dv.setUint32(o + 12, p.orig ?? p.data.length, le);
      b.set(p.data, o + 16);
      o += 16 + p.data.length;
    }
    return b;
  };

  const ethHdr = "aabbccddeeff 112233445566";
  const tcpSyn = hexpkt(`${ethHdr} 0800
    4500 0028 0001 4000 4006 0000 c0a80101 c0a80102
    c000 01bb 00000064 00000000 50 02 1c84 0000 0000`);
  const dnsQuery = hexpkt(`${ethHdr} 0800
    4500 0039 0002 0000 4011 0000 c0a80105 08080808
    d000 0035 0025 0000
    1234 0100 0001 0000 0000 0000 07 6578616d706c65 03 636f6d 00 0001 0001`);
  const arpReq = hexpkt(`${ethHdr} 0806
    0001 0800 0604 0001 112233445566 c0a80105 000000000000 c0a80101`);

  // LE file (what a master/MIPS device writes)
  const rd = C.createPcapReader();
  const pk = rd.feed(pcapBytes(true, [{ data: tcpSyn }, { data: dnsQuery }, { data: arpReq }]));
  check("LE file detected", rd.headerSeen && rd.le === true && !rd.error);
  check("three records parsed", pk.length === 3);
  check("timestamp in ms", pk.length === 3 && Math.abs(pk[0].tsMs - 1758600000123.456) < 0.01);

  // BE file (what a dpdk/arm64 device writes)
  const rdBe = C.createPcapReader();
  const pkBe = rdBe.feed(pcapBytes(false, [{ data: tcpSyn }]));
  check("BE file detected", rdBe.le === false && pkBe.length === 1 && pkBe[0].caplen === tcpSyn.length);

  // a tail delivers arbitrary slices: byte-by-byte must yield the same packets
  {
    const r2 = C.createPcapReader();
    const file = pcapBytes(true, [{ data: tcpSyn }, { data: arpReq }]);
    let got = [];
    for (let i = 0; i < file.length; i += 7) got = got.concat(r2.feed(file.subarray(i, Math.min(i + 7, file.length))));
    check("7-byte slices reassemble", got.length === 2 && got[1].data.length === arpReq.length);
  }
  // a record cut mid-way stays buffered until the rest of it arrives
  {
    const r3 = C.createPcapReader();
    const file = pcapBytes(true, [{ data: tcpSyn }, { data: arpReq }]);
    const a = r3.feed(file.subarray(0, file.length - 3));
    const b = r3.feed(file.subarray(file.length - 3));
    check("partial tail held back", a.length === 1 && b.length === 1);
  }
  // an insane length is corruption, not something to walk past
  {
    const r4 = C.createPcapReader();
    const file = pcapBytes(true, [{ data: tcpSyn }]);
    new DataView(file.buffer).setUint32(24 + 8, 0x7fffffff, true);
    check("corrupt caplen stops the reader", r4.feed(file).length === 0 && r4.error === "corrupt record");
  }
  // nanosecond magic scales the fraction differently
  {
    const r5 = C.createPcapReader();
    const p5 = r5.feed(pcapBytes(true, [{ data: tcpSyn, frac: 500000000 }], { nanos: true }));
    check("nanosecond magic", r5.nanos && p5.length === 1 && Math.abs(p5[0].tsMs % 1000 - 500) < 0.01);
  }

  // ---- decoding ----
  const dTcp = C.decodePacket(tcpSyn);
  check("TCP decode: addresses", dTcp.src === "192.168.1.1" && dTcp.dst === "192.168.1.2");
  check("TCP decode: SYN in info", dTcp.proto === "TCP" && dTcp.info.includes("SYN") && dTcp.info.includes("49152 → 443"));
  check("TCP decode: layers", dTcp.layers.map((l) => l.name).join(",") === "Ethernet,IPv4,TCP");

  const dDns = C.decodePacket(dnsQuery);
  check("DNS query decode", dDns.proto === "DNS" && dDns.info.includes("example.com") && dDns.info.startsWith("query A"));

  // DNS response with a compression pointer back into the question
  const dnsResp = hexpkt(`${ethHdr} 0800
    4500 0049 0003 0000 4011 0000 08080808 c0a80105
    0035 d000 0035 0000
    1234 8180 0001 0001 0000 0000 07 6578616d706c65 03 636f6d 00 0001 0001
    c00c 0001 0001 0000003c 0004 5db8d822`);
  const dResp = C.decodePacket(dnsResp);
  check("DNS response: pointer decompressed", dResp.info.includes("93.184.216.34"));
  check("DNS response: answer names the query", (dResp.layers.find((l) => l.name === "DNS")?.fields ?? []).some(([k, v]) => k === "Answer" && String(v).includes("example.com")));

  // a pointer that points at itself must cost a bounded number of jumps
  const dnsLoop = hexpkt(`${ethHdr} 0800
    4500 0027 0004 0000 4011 0000 08080808 c0a80105
    0035 d000 0013 0000
    1234 8180 0001 0000 0000 0000 c00c`);
  const t0 = Date.now();
  C.decodePacket(dnsLoop);
  check("DNS pointer loop bounded", Date.now() - t0 < 200);

  const dArp = C.decodePacket(arpReq);
  check("ARP decode", dArp.proto === "ARP" && dArp.info === "Who has 192.168.1.1? Tell 192.168.1.5");

  const icmpEcho = hexpkt(`${ethHdr} 0800
    4500 001c 0005 0000 4001 0000 c0a80105 c0a80101
    08 00 0000 0001 0002`);
  const dIcmp = C.decodePacket(icmpEcho);
  check("ICMP decode", dIcmp.proto === "ICMP" && dIcmp.info === "Echo request id=1 seq=2");

  const v6Tcp = hexpkt(`${ethHdr} 86dd
    60000000 0014 06 40
    20010db8000000000000000000000001
    20010db8000000000000000000000002
    c000 01bb 00000064 00000000 50 10 1c84 0000 0000`);
  const dV6 = C.decodePacket(v6Tcp);
  check("IPv6 decode: :: compression", dV6.src === "2001:db8::1" && dV6.dst === "2001:db8::2");
  check("IPv6 decode: TCP inside", dV6.proto === "TCP" && dV6.info.includes("ACK"));

  const vlanUdp = hexpkt(`${ethHdr} 8100 0064 0800
    4500 001c 0006 0000 4011 0000 c0a80105 c0a80101
    d000 0050 0008 0000`);
  const dVlan = C.decodePacket(vlanUdp);
  check("VLAN decode", dVlan.layers.some((l) => l.name === "802.1Q VLAN" && l.fields[0][1] === 100) && dVlan.proto === "UDP");

  // truncated capture: decode stops at the bytes it has, no throw
  // 20 bytes is Ethernet plus six bytes of IP header: the source IP field is
  // not in the capture yet, so the addresses stay at the MAC layer
  const dTrunc = C.decodePacket(tcpSyn.subarray(0, 20));
  check("truncated packet decodes partially", dTrunc.layers.length >= 1 && dTrunc.src === "11:22:33:44:55:66");
  // 38 bytes reaches through the IP header: addresses resolve, no L4 yet
  const dTrunc2 = C.decodePacket(tcpSyn.subarray(0, 38));
  check("truncation after IP header keeps addresses", dTrunc2.src === "192.168.1.1" && dTrunc2.layers.some((l) => l.name === "IPv4"));
  check("tiny packet is DATA", C.decodePacket(new Uint8Array(4)).proto === "DATA");

  // 802.3 frames off a real switch port on .188: the length field is <= 1500,
  // so what follows is LLC, not a payload of some ethertype "0x0026"
  const stp = hexpkt("0180c2000000 d4c19e91c3ec 0026 424203 00000000008000d4c19e91c3e00000");
  const dStp = C.decodePacket(stp);
  check("802.3 length recognised", dStp.layers[0].name === "IEEE 802.3" && dStp.layers[0].fields[2][0] === "Length");
  check("LLC DSAP 0x42 is STP", dStp.proto === "STP" && dStp.info === "Spanning Tree BPDU");
  const snap = hexpkt("0012cf000001 14448fc0542f 0010 aaaa03 0012cf 0002 00000030000000010000");
  const dSnap = C.decodePacket(snap);
  check("LLC SNAP decoded", dSnap.proto === "SNAP" && dSnap.info === "OUI 00:12:cf, PID 0x0002");
  check("SNAP layers", dSnap.layers.map((l) => l.name).join(",") === "IEEE 802.3,LLC,SNAP");

  // GRISM heartbeats ride the IPX ethertype; a real HL1 capture is full of them
  const hbFrame = hexpkt(`${ethHdr} 8137 ffff 0012 0000`);
  check("heartbeat ethertype named", C.decodePacket(hbFrame).proto === "IPX");

  // the packet-list filter: substrings with not/and/or over the top
  {
    const row = "tcp 192.168.1.1 8.8.8.8 49152 \u2192 443 [syn] len=0".toLowerCase();
    const arp = "arp 192.168.1.1 192.168.1.82 who has 192.168.1.82?".toLowerCase();
    const hit = (q, hay = row) => { const r = C.parseFilterExpr(q); return r.ok && r.test(hay); };
    check("an empty filter keeps everything", C.parseFilterExpr("  ").empty === true && C.parseFilterExpr("").test("anything"));
    check("a bare word is a substring", hit("tcp") && !hit("udp"));
    check("matching is case-insensitive", hit("TCP") && hit("SYN"));
    check("and", hit("tcp and 443") && !hit("tcp and 8080"));
    check("or", hit("udp or tcp") && !hit("udp or icmp"));
    check("not", !hit("not tcp") && hit("not udp"));
    check("! is not", !hit("!tcp") && hit("!udp"));
    check("juxtaposition means and", hit("tcp 443") && !hit("tcp 8080"));
    check("parentheses group", !hit("(udp or arp) and 443") && hit("(udp or tcp) and 443"));
    check("not binds tighter than and", hit("tcp and not 8080") && !hit("tcp and not 443"));
    check("and binds tighter than or", hit("udp and 9999 or 443") && !hit("udp and 443 or 9999"));
    check("a quoted phrase keeps its spaces", hit('"[syn] len"') && !hit('"len [syn]"'));
    check("an operator word can be quoted", hit('"and"', "x and y") && !hit('"and"', row));
    check("works across rows", hit("arp and not tcp", arp) && !hit("arp and not tcp"));
    // an expression that cannot be parsed must say which way it is broken
    check("unbalanced ( reported", C.parseFilterExpr("(tcp").error === "unbalanced");
    check("unbalanced ) reported", C.parseFilterExpr("tcp)").error === "unbalanced");
    check("a stray ) reported", C.parseFilterExpr(")").error === "unbalanced");
    check("a dangling operator reported", C.parseFilterExpr("tcp and").error === "operand"
      && C.parseFilterExpr("or tcp").error === "operand" && C.parseFilterExpr("not").error === "operand");
    // an empty phrase would match every row, which is never what was meant
    check("an empty phrase is rejected", C.parseFilterExpr('""').error === "operand");
    check("a broken filter is not a matcher", C.parseFilterExpr("(tcp").ok === false);
  }

  /* The ingress and plain-port nodes on the chain canvas, and the VLAN
     handling the chain does itself -- an attribute nothing else draws. */
  {
    const tr = (k) => k;
    check("stripping reads as itself", C.vlanOpText({ vlantype: "stripping" }, tr) === "ch.vlanStrip");
    check("tagging carries the id", C.vlanOpText({ vlantype: "tagging", vlanid: "3001" },
      (k) => (k === "ch.vlanTag" ? "adds {id}" : k)) === "adds 3001");
    check("no attribute, nothing to say", C.vlanOpText(null, tr) === "" && C.vlanOpText({}, tr) === "");
    const descs = { P4: "uplink", P5: "" };
    check("ports carry what they were called",
      JSON.stringify(C.plainPorts("P4,P5", descs)) === JSON.stringify([
        { name: "P4", desc: "uplink" }, { name: "P5", desc: "" }]));
    // O-tokens are outDestinations' business; 0 is the discard
    check("outputs are left out", C.plainPorts("O2,P5", descs).map((p) => p.name).join() === "P5");
    check("zero reads as drop", C.plainPorts("0").map((p) => p.name).join() === "drop");
    check("nothing in, nothing out", C.plainPorts("").length === 0 && C.plainPorts(null).length === 0);
  }

  /* Port lists that do not fit their node. Measured on .150: the main line is
     8.43px a character in a 150px box, so 21 characters of ingress overflowed
     it by 27px. */
  {
    check("a consecutive run becomes a range",
      C.compactPorts("P2,P3,P4,P5,P6,P7,P12") === "P2-P7,P12");
    check("a run of two is left alone", C.compactPorts("P10,P11") === "P10,P11");
    check("runs do not jump a gap", C.compactPorts("P0,P1,P2,P4,P5,P6") === "P0-P2,P4-P6");
    check("a different prefix breaks the run", C.compactPorts("P1,P2,Q3,Q4,Q5") === "P1,P2,Q3-Q5");
    check("output references are left alone",
      C.compactPorts("O1(P0),O2(P1)") === "O1(P0),O2(P1)");
    check("nothing in, nothing out", C.compactPorts("") === "" && C.compactPorts(null) === "");

    const N = 16;   // what fits a 150px node
    check("the .150 ingress now fits", C.fitNodeText("P2,P3,P4,P5,P6,P7,P12", N) === "P2-P7,P12");
    check("a list that already fits is untouched",
      C.fitNodeText("P0,P1,P8,P10,P11", N) === "P0,P1,P8,P10,P11");
    check("what cannot be ranged drops whole entries",
      C.fitNodeText("P1,P3,P5,P7,P9,P11,P13", N) === "P1,P3,P5,P7 +3");
    check("every result fits the cap", ["P2,P3,P4,P5,P6,P7,P12", "P1,P3,P5,P7,P9,P11,P13",
      "O1(P0),O2(P1),O3(P2)", "P0"].every((s) => C.fitNodeText(s, N).length <= N));
    // a port cut out of a longer name reads as a port that exists
    check("no entry is ever cut mid-name",
      !/P1$/.test(C.fitNodeText("P12,P13,P14,P15,P16,P17,P18", N)));
    check("a single unsplittable value still gets cut",
      C.fitNodeText("AVeryLongSingleTokenIndeed", 10) === "AVeryLong…");
  }

  /* The overview's destination column. The regression that prompted this: a
     plain forward chain out to five ports -- one test row, five destinations --
     drew all five boxes 15px apart in a 30px box. */
  {
    const rowH = 76, boxH = 30;
    check("a lone destination keeps the row pitch",
      C.destPitch(1, 1, boxH, rowH) === rowH);
    check("more destinations than rows never overlap",
      C.destPitch(1, 5, boxH, rowH) >= boxH);
    check("the five-port forward chain, specifically",
      C.destPitch(1, 5, boxH, rowH) === boxH + 12 && (1 / 5) * rowH < boxH);
    check("taller boxes are spread further",
      C.destPitch(1, 5, 42, rowH) > C.destPitch(1, 5, 30, rowH));
    check("plenty of rows still spreads them over the rows",
      C.destPitch(8, 2, boxH, rowH) === 4 * rowH);
    check("a zero count does not collapse the pitch",
      C.destPitch(0, 0, boxH, rowH) === rowH && C.destPitch(1, 0, boxH, rowH) === rowH);
  }

  /* Memory that is spoken for before anything runs. A device that reserves 8GB
     of hugepages and 4GB of flow tables out of 16GB reads as 87% used while it
     is idle; the figures below are .13's, read off it. */
  {
    const status = { memTotal: 16407552, memUsed: 14202240 };          // KB
    const stats = { memory: { flow: 4412849000, flowv6: 339150000, dedup: 0, in_os_total: 1 } };
    const f = C.fixedMemory(status, stats, { hugepagesSetupSize: "8G" });
    check("hugepages are read from the configuration", f.hugepages === 8 * 1024 * 1024);
    check("the tables are read from the firmware", Math.round(f.flow) === Math.round(4412849000 / 1024)
      && Math.round(f.flowv6) === Math.round(339150000 / 1024));
    check("both come off the total", f.fixed === f.hugepages + f.tables
      && f.restTotal === status.memTotal - f.fixed);
    check("and off what is used", f.restUsed === status.memUsed - f.fixed);
    check("the headline becomes the rest", f.restPct === C.pct(f.restUsed, f.restTotal)
      && f.restPct < 40 && C.pct(status.memUsed, status.memTotal) > 80);
    /* On MIPS the tables come from bootmem, reserved before Linux boots, so
       they are not in MemTotal and must not be taken off it. */
    const mips = C.fixedMemory({ memTotal: 534060, memUsed: 364020 },
      { memory: { flow: 200000000, flowv6: 0, in_os_total: 0 } }, {});
    check("bootmem tables are still measured", Math.round(mips.tables) === Math.round(200000000 / 1024));
    check("bootmem tables are not subtracted", mips.tablesInOs === false && mips.fixed === 0
      && mips.restTotal === 534060);
    /* And with nothing to subtract there is nothing to show: the card is the
       plain one it has always been, not a list of figures it cannot act on. */
    check("a MIPS device keeps the plain card", mips.known === false);
    // without either source the card has nothing to add
    check("nothing known leaves the plain total", C.fixedMemory(status, null, null).known === false);
    check("hugepages alone are enough to be known", C.fixedMemory(status, null, { hugepagesSetupSize: "6G" }).known === true);
    check("tables in the OS total are enough on their own",
      C.fixedMemory(status, stats, null).known === true);
    // the reservation cannot exceed the total, whatever the configuration says
    check("the fixed part is clamped to the total",
      C.fixedMemory({ memTotal: 1000, memUsed: 900 }, null, { hugepagesSetupSize: "8G" }).restTotal === 0);
    check("size suffixes", C.parseSize("8G") === 8589934592 && C.parseSize("512M") === 536870912
      && C.parseSize("1024") === 1024 && C.parseSize("") === 0 && C.parseSize("what") === 0);
  }

  /* Offering the LOOP detour, not just describing it: the chains the capture is
     on send to a LOOP port, and a new chain from there reaches the output. */
  {
    const xml = `<run>
      <output id="2"><port>P2</port><modify_tcp_syn_mss>1200</modify_tcp_syn_mss></output>
      <output id="3"><port>P3</port><modify_srcmac>00:11:22:33:44:55</modify_srcmac></output>
      <output id="4"><port>P4</port><dir>/data/x</dir></output>
      <chain><in>P4</in><out>O2</out></chain>
      <chain><in>P5</in><out>O3</out></chain>
      <chain><in>P6</in><out>O2</out></chain>
      <chain><in>P7</in><out>O4</out></chain>
    </run>`;
    const doc = C.parseRun(xml).doc;
    const loops = ["L0", "L1", "L2"];
    /* Enough free LOOP ports for one each: every output gets its own, and the
       result is plain chains -- no tag, no filter, no extra output. */
    const fix = C.buildLoopFix(doc, ["P4"], loops);
    check("a plan is made", fix.ok && fix.pairs.length === 1 && fix.pairs[0].output === "O2");
    check("a free LOOP port is chosen", fix.pairs[0].loop === "L0");
    check("enough LOOP ports: one each, no VLAN", fix.method === "loop" && fix.pairs[0].vlan === null
      && fix.loops.join() === "L0");
    const out = C.serializeRun(fix.doc);
    const p0 = fix.pairs[0];
    check("the capture's chain sends to the LOOP port itself",
      p0.detour === "L0" && /<in>P4<\/in>[\s\S]*?<out>L0<\/out>/.test(out));
    check("a plain chain from the LOOP port reaches the output",
      /<chain>\s*<in>L0<\/in>\s*<out>O2<\/out>\s*<\/chain>/.test(out));
    check("no filter, output or tag is added", fix.doc.filters.length === doc.filters.length
      && fix.doc.outputs.length === doc.outputs.length && !/vlantype|<Q /.test(out));
    check("no action is created", (fix.doc.actions ?? []).length === (doc.actions ?? []).length);
    {
      const each = C.buildLoopFix(doc, ["P4", "P5"], loops);
      check("two outputs, two LOOP ports of their own", each.ok && each.method === "loop"
        && new Set(each.pairs.map((p) => p.loop)).size === 2);
      const x = C.serializeRun(each.doc);
      check("a chain back from each", each.doc.chains.length === doc.chains.length + 2
        && each.pairs.every((p) => new RegExp(`<in>${p.loop}</in>\\s*<out>${p.output}</out>`).test(x)));
      // exactly as many free as outputs is still enough
      check("as many LOOP ports as outputs is enough", C.buildLoopFix(doc, ["P4", "P5"], ["L0", "L1"]).method === "loop");
      check("a LOOP port listed twice counts once", C.buildLoopFix(doc, ["P4", "P5"], ["L0", "L0"]).method === "vlan");
      const multi = C.parseRun(`<run>
        <output id="9"><port>P2</port><modify_tcp_syn_mss>1200</modify_tcp_syn_mss></output>
        <output id="10"><port>P3</port><modify_srcmac>00:11:22:33:44:55</modify_srcmac></output>
        <chain><in>P4</in><out>O9,O10</out></chain>
        <chain><in>P5</in><out>O9,P7</out></chain>
      </run>`).doc;
      const r = C.serializeRun(C.buildLoopFix(multi, ["P4", "P5"], ["L0", "L1"]).doc);
      check("one <out> to two rewriting outputs goes to two LOOP ports", /<out>L0,L1<\/out>/.test(r));
      check("a plain port beside one stays", /<out>L0,P7<\/out>/.test(r));
    }
    /* Too few: one LOOP port carries them all, a VLAN tag apiece. */
    const two = C.buildLoopFix(doc, ["P4", "P5"], ["L0"]);
    {
      const x = C.serializeRun(two.doc);
      const v0 = two.pairs[0];
      check("too few LOOP ports: VLAN", two.method === "vlan" && two.need === 2 && two.free === 1);
      check("the capture's chain sends to the detour output",
        new RegExp(`<in>P4</in>[\\s\\S]*?<out>${v0.detour}</out>`).test(x));
      check("the detour adds the tag on the way to the LOOP port",
        new RegExp(`<output id="${v0.detour.slice(1)}"[\\s\\S]*?<port>L0</port>[\\s\\S]*?<Q type="add">${v0.vlan}</Q>`).test(x));
      check("the chain back strips the tag on the way in",
        /<in vlantype="stripping">L0<\/in>/.test(x));
      check("it matches that tag and reaches the output",
        new RegExp(`<in vlantype="stripping">L0</in>[\\s\\S]*?<fid>${v0.filter}</fid>[\\s\\S]*?<out>O2</out>`).test(x));
      // the chain strips, so nothing needs an action
      check("no action is created with VLAN either", (two.doc.actions ?? []).length === (doc.actions ?? []).length);
      // the tagging detour outputs are not themselves a rewrite to warn about
      check("the VLAN detour does not re-trigger the warning", C.captureRewriteRisk(two.doc, ["P4", "P5"]).length === 0);
    }
    /* One <out> carries one tag, so the tag cannot live on the <out> element:
       these two shapes are why it is on an output of its own. */
    {
      const multi = C.parseRun(`<run>
        <output id="9"><port>P2</port><modify_tcp_syn_mss>1200</modify_tcp_syn_mss></output>
        <output id="10"><port>P3</port><modify_srcmac>00:11:22:33:44:55</modify_srcmac></output>
        <chain><in>P4</in><out>O9,O10</out></chain>
        <chain><in>P5</in><out>O9,P7</out></chain>
      </run>`).doc;
      const r = C.buildLoopFix(multi, ["P4", "P5"], ["L0"]);
      const x = C.serializeRun(r.doc);
      const d9 = r.pairs.find((p) => p.output === "O9").detour;
      const d10 = r.pairs.find((p) => p.output === "O10").detour;
      check("two rewriting outputs get a detour each", r.method === "vlan" && d9 !== d10
        && new RegExp(`<out>${d9},${d10}</out>`).test(x));
      check("a plain port beside one keeps its own copy untagged",
        new RegExp(`<out>${d9},P7</out>`).test(x));
      check("still one chain back", r.doc.chains.length === multi.chains.length + 1);
    }
    check("chains the capture is not on are untouched", /<in>P6<\/in>[\s\S]*?<out>O2<\/out>/.test(out));
    check("the plan says which ingress reaches it", p0.via.join() === "P4");
    /* Short of LOOP ports, one carries every output and one chain brings them
       all back. */
    check("one LOOP port is enough for several outputs", two.ok && two.pairs.length === 2
      && two.pairs.every((p) => p.loop === "L0"));
    check("each output gets a tag of its own", two.pairs[0].vlan !== two.pairs[1].vlan);
    check("one chain brings them all back",
      two.doc.chains.length === doc.chains.length + 1
      && (C.serializeRun(two.doc).match(/vlantype="stripping"/g) || []).length === 1);
    check("that chain tests every tag", two.pairs.every((p) =>
      new RegExp(`<fid>${p.filter}</fid>`).test(C.serializeRun(two.doc))));
    check("a tag already in the configuration is not reused", (() => {
      const withVlan = C.parseRun(xml.replace("<modify_srcmac>00:11:22:33:44:55</modify_srcmac>",
        '<modify_srcmac>00:11:22:33:44:55</modify_srcmac><Q op="add">3001</Q>')).doc;
      const r = C.buildLoopFix(withVlan, ["P4", "P5"], ["L0"]);
      return r.ok && r.method === "vlan" && r.pairs.every((p) => p.vlan !== 3001);
    })());
    // a LOOP port already in use either way cannot carry a detour
    check("a LOOP port used as an ingress is not free", C.buildLoopFix(doc, ["P4"], ["P5"]).ok === false);
    check("a LOOP port already sent to is not free", C.buildLoopFix(doc, ["P4"], ["P2"]).ok === false);
    check("a mirror-only output needs no detour", C.buildLoopFix(doc, ["P7"], loops).ok === false
      && C.buildLoopFix(doc, ["P7"], loops).need === 0);
    // the rewritten document has to parse back, since that is how it is loaded
    check("the result round-trips", (() => {
      const back = C.parseRun(C.serializeRun(fix.doc)).doc;
      return back.chains.length === doc.chains.length + 1;
    })());
    check("the original document is not modified", C.serializeRun(doc).includes("<in>P4</in>")
      && /<in>P4<\/in>[\s\S]*?<out>O2<\/out>/.test(C.serializeRun(doc)));
  }

  /* The Export tab shows what this document changed, line by line. */
  {
    const a = "a\nb\nc\nd\ne";
    check("identical texts have no changes", C.diffStat(C.diffLines(a, a)).added === 0
      && C.diffStat(C.diffLines(a, a)).removed === 0);
    check("every line is kept when nothing changed", C.diffLines(a, a).every((r) => r.kind === "same"));
    const rows = C.diffLines(a, "a\nb\nX\nd\ne");
    check("a replaced line is one del and one add", C.diffStat(rows).added === 1 && C.diffStat(rows).removed === 1);
    check("line numbers point into both sides", (() => {
      const del = rows.find((r) => r.kind === "del"), add = rows.find((r) => r.kind === "add");
      return del.a === 3 && del.b === null && add.b === 3 && add.a === null;
    })());
    check("an inserted line is an add alone", C.diffStat(C.diffLines(a, "a\nb\nc\nNEW\nd\ne")).added === 1
      && C.diffStat(C.diffLines(a, "a\nb\nc\nNEW\nd\ne")).removed === 0);
    check("a deleted line is a del alone", C.diffStat(C.diffLines(a, "a\nb\nd\ne")).removed === 1
      && C.diffStat(C.diffLines(a, "a\nb\nd\ne")).added === 0);
    check("text against nothing is all additions", C.diffStat(C.diffLines("", a)).added === 5);
    check("CRLF does not read as a change", C.diffStat(C.diffLines("a\r\nb", "a\nb")).added === 0);
    // the whole run.xml is hundreds of lines; untouched stretches collapse
    const long = Array.from({ length: 60 }, (_, i) => "line" + i).join("\n");
    const edited = long.split("\n").map((l, i) => (i === 30 ? "CHANGED" : l)).join("\n");
    const collapsed = C.collapseDiff(C.diffLines(long, edited), 3);
    check("untouched stretches collapse", collapsed.length < 20 && collapsed.some((r) => r.kind === "gap"));
    check("the gap says how many it hides", collapsed.filter((r) => r.kind === "gap")
      .every((r) => Number.isFinite(r.count) && r.count > 0));
    check("changes survive collapsing", C.diffStat(collapsed).added === 1 && C.diffStat(collapsed).removed === 1);
    check("context is kept around a change", (() => {
      const i = collapsed.findIndex((r) => r.kind === "del");
      return collapsed[i - 1]?.kind === "same" && collapsed.slice(i).some((r) => r.kind === "same");
    })());
    // a run.xml shaped diff: one attribute edited deep in the file
    const xmlA = '<run>\n  <filter id="1">\n    <or>\n      <find name="ip.addr" content="1.1.1.1"/>\n    </or>\n  </filter>\n</run>';
    const xmlB = xmlA.replace("1.1.1.1", "8.8.8.8");
    const xr = C.diffLines(xmlA, xmlB);
    check("an edited attribute shows both lines", C.diffStat(xr).added === 1 && C.diffStat(xr).removed === 1
      && xr.find((r) => r.kind === "add").text.includes("8.8.8.8"));
  }

  /* What the device was running before each submit is kept beside the user's
     own saved configurations, and neither list may show the other's files. */
  {
    const mk = (type, slot, ts, size = 10) => C.buildSaveXmlName({ type, slot, timestamp: ts, size });
    const payload = { files: [
      { name: mk(C.SAVE_XML_TYPE, 1, 1000), description: "mine" },
      { name: mk(C.AUTO_SAVE_TYPE, 1, 2000) },
      { name: mk(C.AUTO_SAVE_TYPE, 2, 3000) },
      { name: mk(C.AUTO_SAVE_TYPE, 3, 4000) },
    ] };
    const all = C.savedConfigsFrom(payload);
    check("the type is carried through", all.every((f) => f.type) && new Set(all.map((f) => f.type)).size === 2);
    check("a save the user made is not a snapshot", C.userSaves(all).length === 1
      && C.userSaves(all)[0].description === "mine");
    check("the snapshots are their own list", C.autoSaves(all).length === 3);
    check("newest first", C.autoSaves(all)[0].saved === 4000);
    check("pruning keeps the newest", C.autoSavesToPrune(all, 2).length === 1
      && C.autoSavesToPrune(all, 2)[0].includes("2000"));
    check("nothing to prune under the limit", C.autoSavesToPrune(all, 10).length === 0);
    check("pruning never touches the user's saves",
      C.autoSavesToPrune(all, 0).length === 3 && !C.autoSavesToPrune(all, 0).some((n) => n.startsWith(C.SAVE_XML_TYPE)));
    check("slots are allocated within the snapshots", C.nextSaveSlot(C.autoSaves(all)) === 4);
    // the older firmware answers names only; the split still has to work
    const namesOnly = C.savedConfigsFrom({ save_xml_list: payload.files.map((f) => f.name) });
    check("names-only listings split too", C.autoSaves(namesOnly).length === 3 && C.userSaves(namesOnly).length === 1);
    check("the default type is still the user's", C.buildSaveXmlName({ slot: 1 }).startsWith(C.SAVE_XML_TYPE));
    check("the two types differ", C.AUTO_SAVE_TYPE !== C.SAVE_XML_TYPE);
    check("ten versions are kept", C.AUTO_SAVE_KEEP === 10);
    // the hint quotes the limit rather than spelling a number of its own
    check("the note takes the count from the constant",
      !/\b(five|ten|\d+)\b/.test(makeT("en")("ex.histNote").replace("{n}", "")) &&
      makeT("en")("ex.histNote").includes("{n}"));
  }

  /* A capture is another output on the same packet, so an output that rewrites
     it can reach the file first. .157 routes P4 to O2, which rewrites the TCP
     SYN MSS -- capturing on P4 is worth a word of warning. */
  {
    const out = (id, port, mods) => ({ id, port, mods });
    const chain = (ports, outTok) => ({ ports, tree: { t: "out", ports: outTok } });
    const doc = {
      outputs: [
        out(2, "P2", [{ k: "modify_tcp_syn_mss", val: "1200" }]),
        out(5, "P5", [{ k: "dir", val: "/data/x" }]),          // mirror only: copies, does not rewrite
        out(9, "P9", []),                                       // a plain port by another name
      ],
      chains: [chain("P4", "O2"), chain("P6", "O5"), chain("P7", "O9"), chain("P8", "P1")],
    };
    check("an output that rewrites is reported", C.captureRewriteRisk(doc, ["P4"]).length === 1
      && C.captureRewriteRisk(doc, ["P4"])[0].id === "O2");
    check("it says which port reaches it and where it goes", (() => {
      const r = C.captureRewriteRisk(doc, ["P4"])[0];
      return r.port === "P2" && r.via.join() === "P4";
    })());
    check("a mirror output does not rewrite", C.captureRewriteRisk(doc, ["P6"]).length === 0);
    /* A VLAN tag changes the packet, but it is what the detour this page
       offers adds -- and the page must not then warn about its own work. */
    {
      const tagOnly = C.parseRun(`<run>
        <output id="20"><port>P2</port><Q op="add">100</Q></output>
        <output id="21"><port>P2</port><Q op="add">100</Q><modify_srcmac>00:11:22:33:44:55</modify_srcmac></output>
        <chain><in>P4</in><out>O20</out></chain>
        <chain><in>P5</in><out>O21</out></chain>
      </run>`).doc;
      check("an output that only tags is not a risk", C.captureRewriteRisk(tagOnly, ["P4"]).length === 0);
      check("tagging plus a rewrite still is", C.captureRewriteRisk(tagOnly, ["P5"]).length === 1);
      // the detour's own outputs must not make the warning come back
      const fixed = C.buildLoopFix(tagOnly, ["P5"], ["L0"]);
      check("the detour does not re-trigger the warning",
        C.captureRewriteRisk(fixed.doc, ["P5"]).length === 0);
    }
    check("an output with no modifiers is not a risk", C.captureRewriteRisk(doc, ["P7"]).length === 0);
    check("a plain port destination is not a risk", C.captureRewriteRisk(doc, ["P8"]).length === 0);
    check("ports with nothing on them are quiet", C.captureRewriteRisk(doc, ["P3"]).length === 0
      && C.captureRewriteRisk(doc, []).length === 0 && C.captureRewriteRisk(null, ["P4"]).length === 0);
    // several ingress ports reaching the same output are reported once
    const shared = { outputs: doc.outputs, chains: [chain("P4,P6", "O2"), chain("P7", "O2")] };
    const r2 = C.captureRewriteRisk(shared, ["P4", "P6", "P7"]);
    check("one entry per output, listing every ingress", r2.length === 1 && r2[0].via.join() === "P4,P6,P7");
    // deep in a branch tree, not just a bare terminal
    const deep = { outputs: doc.outputs, chains: [{ ports: "P4", tree: { t: "branch", fids: "F1",
      match: { t: "out", ports: "P1" }, notmatch: { t: "branch", fids: "F2",
        match: { t: "out", ports: "O2" }, notmatch: { t: "out", ports: "P2" } } } }] };
    check("an output further down a branch is found", C.captureRewriteRisk(deep, ["P4"]).length === 1);
  }

  // A mapping card is filled in in sequence, so the row it adds continues it
  {
    check("a trailing number steps on", C.nextMappingValue("P1") === "P2"
      && C.nextMappingValue("V15") === "V16" && C.nextMappingValue("7") === "8");
    check("zero padding is kept", C.nextMappingValue("V09") === "V10" && C.nextMappingValue("P007") === "P008");
    check("a prefix with its own digits survives", C.nextMappingValue("0/15") === "0/16");
    check("nothing to step from gives nothing", C.nextMappingValue("") === ""
      && C.nextMappingValue("Px") === "" && C.nextMappingValue(undefined) === "");
    const rows = [{ vport: "V1", switchPort: "P1" }, { vport: "V2", switchPort: "P2" }];
    check("the added row continues both columns",
      JSON.stringify(C.nextMappingRow(rows, ["vport", "switchPort"])) === JSON.stringify({ vport: "V3", switchPort: "P3" }));
    check("the first row is blank", JSON.stringify(C.nextMappingRow([], ["vport", "port"]))
      === JSON.stringify({ vport: "", port: "" }));
    // a column that was left empty stays empty rather than becoming "1"
    check("an empty column is not invented",
      JSON.stringify(C.nextMappingRow([{ vport: "V4", port: "" }], ["vport", "port"]))
      === JSON.stringify({ vport: "V5", port: "" }));
  }

  // Filters the device builds for itself (live blacklists over syslog/xmlrpc)
  // are in no configuration document. .157's chains reference F10001, F20001,
  // F100001 and F100002, and the hover called every one of them missing.
  {
    const tr = (k) => (k === "ch.tipOnDevice" ? "on the device — {n} entries" : k);
    const dev = C.deviceFilterList({ filter_counter: [
      { id: 10001, count: 36221, try_count: 65 }, { id: 100001, count: 10688, try_count: 65 }] });
    check("device filter list read from the counters", dev.length === 2 && dev[0].id === 10001 && dev[0].refs === 36221);
    const known = C.branchConditions("F10001", [], tr, [], dev)[0];
    check("a filter the device reports is not missing", known.missing === false && known.device === true);
    check("its size comes through", known.deviceRefs === 36221 && known.cond.includes("36221"));
    // signed out there are no counters, so the id range answers instead
    const guess = C.branchConditions("F10001", [], tr, [])[0];
    check("the id range stands in without the counters", guess.missing === false && guess.device === true
      && guess.cond === "ch.tipOnDeviceMaybe");
    // below the device threshold and in no document: genuinely missing
    const gone = C.branchConditions("F999", [], tr, [], dev)[0];
    check("a low id in no document is still missing", gone.missing === true && gone.device === false
      && gone.cond === "ch.tipMissing");
    // a locally defined filter is unaffected by any of this
    const local = C.branchConditions("F7", [{ id: 7, name: "x", blockifempty: "no",
      root: { t: "or", children: [{ t: "find", field: "ip.addr", rel: "==", val: "1.1.1.1" }] } }], tr, [], dev)[0];
    check("a defined filter still shows its conditions", local.missing === false && local.device === false
      && /1\.1\.1\.1/.test(local.cond));
    check("negation survives", C.branchConditions("!F10001", [], tr, [], dev)[0].neg === true);
  }

  // An empty filter's meaning depends on blockifempty, and the hover said one
  // of the two regardless. .157 runs <filter id="3" blockifempty="yes"><or/>.
  {
    const tr = (k) => k;
    const empty = { id: 3, blockifempty: "no", root: { t: "or", children: [] } };
    const blocking = { id: 3, blockifempty: "yes", root: { t: "or", children: [] } };
    const has = { id: 4, blockifempty: "yes",
      root: { t: "or", children: [{ t: "find", field: "ip.addr", rel: "==", val: "1.1.1.1" }] } };
    /* The overview lists conditions without going through a chain, and said
       "(match any)" for an empty filter -- true of the group, and the opposite
       of the truth about a filter with blockifempty="yes". */
    check("the listed condition follows blockifempty", C.filterCondText(empty, tr) === "ch.tipEmpty"
      && C.filterCondText(blocking, tr) === "ch.tipEmptyBlock");
    check("a filter with conditions still describes them", /1\.1\.1\.1/.test(C.filterCondText(has, tr)));
    const od = C.describeDoc({ filters: [blocking], chains: [] }, tr);
    check("describeDoc uses it", od.filters[0].cond === "ch.tipEmptyBlock");
    check("an empty filter matches everything", C.branchConditions("F3", [empty], tr)[0].cond === "ch.tipEmpty");
    check("blockifempty flips that", C.branchConditions("F3", [blocking], tr)[0].cond === "ch.tipEmptyBlock");
    check("blockIfEmpty is reported", C.branchConditions("F3", [blocking], tr)[0].blockIfEmpty === true
      && C.branchConditions("F3", [empty], tr)[0].blockIfEmpty === false);
    // blockifempty says nothing about a filter that does have conditions
    check("a filter with conditions is unaffected", !/ch\.tipEmpty/.test(C.branchConditions("F4", [has], tr)[0].cond));
  }

  // How several filters combine is worth saying; how one filter combines is
  // not. The device writes <fid type="and"> on single-filter branches as well,
  // which the overview rendered as "F5 (all)".
  {
    const label = (test, op) => (C.toks(test) > 1 ? (op === "and" ? "flow.all" : "flow.any") : "");
    check("one filter carries no combining label", label("F5", "and") === "" && label("F5", "or") === "");
    check("several filters say which way", label("F1,F2", "and") === "flow.all" && label("F1,F2", "or") === "flow.any");
    check("a negated single filter is still one", label("!F3", "and") === "");
    /* A branch and the criterion group inside it describe the same idea, so
       they say it with the same words. */
    for (const lang of Object.keys(I18N)) {
      const L = I18N[lang];
      check(`branch and group wording agree (${lang})`,
        L["crit.matchAll"].includes(L["flow.all"]) && L["crit.matchAny"].includes(L["flow.any"]));
    }
  }

  // field-aware filter terms: the syntax anyone coming from Wireshark tries
  {
    const dTcp2 = C.decodePacket(tcpSyn);          // 192.168.1.1 -> .2, 49152 -> 443, SYN, ttl 64
    const ctx = { text: `${dTcp2.src} ${dTcp2.dst} ${dTcp2.proto} ${dTcp2.info}`.toLowerCase(), f: dTcp2.f };
    const hit = (q, c = ctx) => { const r = C.parseFilterExpr(q); return r.ok && r.test(c); };
    check("f bag carries the ports", dTcp2.f.tcpSrc === 49152 && dTcp2.f.tcpDst === 443 && dTcp2.f.proto === "TCP");
    check("tcp.port matches either end", hit("tcp.port == 443") && hit("tcp.port == 49152") && !hit("tcp.port == 80"));
    check("srcport is one end only", hit("tcp.srcport == 49152") && !hit("tcp.srcport == 443"));
    check("numeric comparisons", hit("tcp.dstport < 1024") && hit("tcp.srcport >= 1024") && !hit("tcp.dstport > 1024"));
    check("bare = reads as ==", hit("tcp.port = 443"));
    check("CIDR prefix", hit("ip.addr == 192.168.1.0/24") && !hit("ip.addr == 10.0.0.0/8") && hit("ip.src == 192.168.0.0/16"));
    check("!= means neither end", !hit("ip.addr != 192.168.1.1") && !hit("tcp.port != 443") && hit("tcp.port != 80"));
    check("ip.addr != excludes a host on either side", !hit("ip.addr != 192.168.1.2"));
    check("proto compares as text, case-insensitively", hit("proto == tcp") && hit("proto == TCP") && !hit("proto == udp"));
    check("flags via contains", hit("tcp.flags contains syn") && !hit("tcp.flags contains ack"));
    check("ttl and length", hit("ip.ttl == 64") && hit("len > 50") && !hit("len > 100"));
    check("fields mix with substrings and operators", hit("tcp.port == 443 and not 10.0.0.") && hit("(tcp.port == 80 or tcp.port == 443) and proto == tcp"));
    check("a field term on a packet without that layer misses", !hit("udp.port == 53") && !hit("vlan == 100"));
    const dV = C.decodePacket(vlanUdp);
    check("vlan id filters", (() => { const c = { text: "x", f: dV.f }; return hit("vlan == 100", c) && !hit("vlan == 200", c) && hit("udp.dstport == 80", c); })());
    check("an unknown field is an error, not a silent miss", C.parseFilterExpr("bogus.field == 1").error === "field");
    check("a dangling comparison is an operand error", C.parseFilterExpr("tcp.port ==").error === "operand");
    check("a dotted substring still works", hit("192.168.1.1"));
    check("text-only callers still work", C.parseFilterExpr("tcp").test("some tcp row"));
  }

  // the rename a finished capture goes through, observed on the HL1
  {
    const tmp = "raw_20260923105028_406556.pcap.tmp";
    const done = "raw_20260923105028_20260923105037_406556.pcap";
    check("finished name resolved from the listing", C.finishedCaptureName(tmp, [tmp, done, "other.pcap"]) === done);
    // an empty capture is unlinked, not renamed: no match is the right answer
    check("no match when the file is gone", C.finishedCaptureName(tmp, ["unrelated.pcap"]) === "");
    // a capture in the same second is told apart by its microseconds
    check("a sibling capture is not mistaken for it",
      C.finishedCaptureName(tmp, ["raw_20260923105028_20260923105037_999999.pcap"]) === "");
    // a plain .tmp strip, should the firmware ever do only that
    check("plain rename also resolves", C.finishedCaptureName(tmp, ["raw_20260923105028_406556.pcap"]) === "raw_20260923105028_406556.pcap");
    check("only a .tmp has a finished name", C.finishedCaptureName("done.pcap", ["done.pcap"]) === "");
  }

  // the microsecond fraction is what distinguishes packets a millisecond apart
  check("fmtPacketTime keeps microseconds", /^\d\d:\d\d:\d\d\.123456$/.test(C.fmtPacketTime(1758600000123.456)));
  check("fmtPacketTime pads", /\.000001$/.test(C.fmtPacketTime(1758600000000.001)));
  // a fraction that rounds up to 1000000 would print a seventh digit. (Only
  // reachable at small timestamps: at epoch-millisecond magnitude a double
  // still resolves microseconds, so a real capture never gets here.)
  check("fmtPacketTime never overflows the fraction", /\.999999$/.test(C.fmtPacketTime(999.9999)));

  const dump = C.hexDump(hexpkt("41424344 45464748 494a"));
  check("hexDump line format", dump.length === 1 && dump[0].includes("41 42 43 44") && dump[0].endsWith("ABCDEFGHIJ"));
  check("hexDump caps output", C.hexDump(new Uint8Array(5000), 4096).at(-1).includes("more bytes"));

  // ---- tunnels: the row is the packet inside, the filter answers for both ----
  {
    const hex = (n, w) => n.toString(16).padStart(w, "0");
    const cat = (...parts) => { const b = new Uint8Array(parts.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of parts) { b.set(x, o); o += x.length; } return b; };
    const names = (d) => d.layers.map((l) => l.name).join(",");
    const hit = (q, d) => { const r = C.parseFilterExpr(q); return r.ok && r.test({ text: C.packetRowText(d), f: d.f }); };
    // an inner frame like the ones an SD-WAN tunnel carries: tagged, TCP SYN 10.1.1.1 -> 10.2.2.2:443
    const innerTcp = hexpkt(`020000000001 020000000002 8100 0064 0800
      4500 0028 0001 4000 4006 0000 0a010101 0a020202
      c000 01bb 00000064 00000000 50 02 1c84 0000 0000`);
    // 192.168.1.162 -> 192.168.1.6 on VLAN 921, the tunnel on .189; `slack` is
    // how far the IP header's length overstates what follows it
    const gre = (greHdr, payload, { slack = 0 } = {}) => {
      const g = hexpkt(greHdr);
      return cat(hexpkt(`${ethHdr} 8100 0399 0800 4500 ${hex(20 + g.length + payload.length + slack, 4)} 0001 0000 402f 0000 c0a801a2 c0a80106`), g, payload);
    };

    const l2 = gre("0000 6558", innerTcp);
    const dL2 = C.decodePacket(l2);
    check("L2GRE: the row is the conversation inside", dL2.src === "10.1.1.1" && dL2.dst === "10.2.2.2" && dL2.proto === "TCP" && dL2.info.includes("49152 → 443") && dL2.info.includes("SYN"));
    check("L2GRE: the row says which tunnel", dL2.via === "GRE");
    check("L2GRE: layers run outermost first", names(dL2) === "Ethernet,802.1Q VLAN,IPv4,GRE,Ethernet,802.1Q VLAN,IPv4,TCP");
    check("L2GRE: the GRE layer names what it carries", dL2.layers[3].fields[0][1] === "Ethernet (0x6558)");
    check("L2GRE: the tunnel's fields are kept", dL2.f.outer?.ipSrc === "192.168.1.162" && dL2.f.outer.proto === "GRE" && dL2.f.ipSrc === "10.1.1.1");
    check("filter: a host inside the tunnel", hit("ip.addr == 10.1.1.1", dL2) && hit("ip.src == 10.1.1.1", dL2) && hit("ip.dst == 10.2.2.2", dL2));
    check("filter: a tunnel endpoint", hit("ip.addr == 192.168.1.162", dL2) && hit("ip.dst == 192.168.1.6", dL2) && !hit("ip.src == 192.168.1.6", dL2));
    check("filter: a prefix finds either pair", hit("ip.addr == 10.0.0.0/8", dL2) && hit("ip.addr == 192.168.1.0/24", dL2) && !hit("ip.addr == 172.16.0.0/12", dL2));
    check("filter: != means none of the four", !hit("ip.addr != 192.168.1.6", dL2) && !hit("ip.addr != 10.1.1.1", dL2) && hit("ip.addr != 8.8.8.8", dL2));
    check("filter: the port inside", hit("tcp.port == 443", dL2) && hit("tcp.flags contains syn", dL2) && !hit("udp.port == 443", dL2));
    check("filter: proto is what it carries and what carried it", hit("proto == tcp", dL2) && hit("proto == gre", dL2) && !hit("proto != gre", dL2) && !hit("proto == udp", dL2));
    check("filter: ip.proto likewise", hit("ip.proto == 6", dL2) && hit("ip.proto == 47", dL2));
    check("filter: either VLAN tag", hit("vlan.id == 921", dL2) && hit("vlan.id == 100", dL2) && !hit("vlan.id == 5", dL2));
    check("filter: one frame, one length", dL2.f.len === l2.length && hit(`len == ${l2.length}`, dL2) && !hit(`len == ${innerTcp.length}`, dL2));
    check("filter: the bare word gre still finds it", hit("gre", dL2) && hit("gre and 443", dL2));

    /* What .189 records with Encapsulation Encrypt on: the engine decrypted
       the frame and trimmed the padding, and left the outer IP header saying
       the padded length. The inner frame ends where the capture does. */
    const dStale = C.decodePacket(gre("0000 6558", innerTcp, { slack: 14 }));
    check("L2GRE: an outer length past the end of the frame", dStale.proto === "TCP" && dStale.src === "10.1.1.1" && names(dStale) === names(dL2));

    const dKey = C.decodePacket(gre("3000 6558 0000002a 00000007", innerTcp));
    check("GRE key and sequence are stepped over, and shown", dKey.proto === "TCP" && JSON.stringify(dKey.layers[3].fields.slice(1)) === '[["Key",42],["Sequence",7]]');
    check("GRE checksum is stepped over", C.decodePacket(gre("8000 6558 12340000", innerTcp)).proto === "TCP");

    const innerUdp = hexpkt("4500 001c 0006 0000 4011 0000 0a010101 0a020202 d000 0050 0008 0000");
    const dIp = C.decodePacket(gre("0000 0800", innerUdp));
    check("plain GRE: an IP header follows directly", dIp.proto === "UDP" && dIp.src === "10.1.1.1" && dIp.via === "GRE" && names(dIp) === "Ethernet,802.1Q VLAN,IPv4,GRE,IPv4,UDP");
    check("plain GRE: filter", hit("udp.port == 80", dIp) && hit("ip.addr == 192.168.1.6", dIp) && hit("proto == gre", dIp));
    const dIp6 = C.decodePacket(gre("0000 86dd", v6Tcp.subarray(14)));
    check("plain GRE: IPv6 inside", dIp6.proto === "TCP" && dIp6.src === "2001:db8::1" && hit("ip.addr == 2001:db8::2", dIp6) && hit("ip.addr == 192.168.1.0/24", dIp6));

    const dEr2 = C.decodePacket(gre("1000 88be 00000001 1064 0005 00000000", arpReq));
    check("ERSPAN II: the mirrored frame", dEr2.proto === "ARP" && dEr2.via === "ERSPAN" && dEr2.info.startsWith("Who has 192.168.1.1"));
    check("ERSPAN II: session and VLAN", JSON.stringify(dEr2.layers.find((l) => l.name === "ERSPAN")?.fields) === '[["Session",5],["VLAN",100]]');
    check("ERSPAN II: filter", hit("proto == erspan", dEr2) && hit("arp", dEr2) && hit("ip.proto == 47", dEr2));
    const dEr1 = C.decodePacket(gre("0000 88be", arpReq));
    check("ERSPAN I: no header of its own", dEr1.proto === "ARP" && dEr1.via === "ERSPAN" && !dEr1.layers.some((l) => l.name === "ERSPAN"));

    // PPTP's GRE is version 1, and what follows it is PPP: named, not entered
    const dPptp = C.decodePacket(gre("3001 880b 00100001 00000001", hexpkt("ff03 0021 4500")));
    check("PPTP GRE is left alone", dPptp.proto === "GRE" && dPptp.via === undefined && dPptp.info.startsWith("PPP, ") && dPptp.src === "192.168.1.162");
    const dOdd = C.decodePacket(gre("0000 1234", hexpkt("0102030405060708")));
    check("an unknown GRE payload is named by number", dOdd.proto === "GRE" && dOdd.info === "0x1234, 8 bytes");

    const vxlan = (hdr, payload, { sport = 0xd000, dport = 4789 } = {}) => cat(hexpkt(`${ethHdr} 0800
      4500 ${hex(20 + 8 + 8 + payload.length, 4)} 0001 0000 4011 0000 c0a801a2 c0a80106
      ${hex(sport, 4)} ${hex(dport, 4)} ${hex(8 + 8 + payload.length, 4)} 0000 ${hdr}`), payload);
    const dVx = C.decodePacket(vxlan("08000000 00007b00", innerTcp));
    check("VXLAN: the row is the conversation inside", dVx.proto === "TCP" && dVx.src === "10.1.1.1" && dVx.via === "VXLAN");
    check("VXLAN: layers and VNI", names(dVx) === "Ethernet,IPv4,UDP,VXLAN,Ethernet,802.1Q VLAN,IPv4,TCP" && dVx.layers[3].fields[0][1] === 123);
    check("VXLAN: filter", hit("udp.port == 4789", dVx) && hit("tcp.port == 443", dVx) && hit("proto == vxlan", dVx) && hit("vxlan", dVx) && hit("ip.addr == 192.168.1.162", dVx));
    // reserved bits are ignored, as a receiver must: a sender is free to have put something there
    check("VXLAN: reserved bits ignored", C.decodePacket(vxlan("08000000 00007b01", innerTcp)).proto === "TCP" && C.decodePacket(vxlan("0c000000 00007b00", innerTcp)).via === "VXLAN");
    const dNotVx = C.decodePacket(vxlan("00000000 00007b00", innerTcp));
    check("port 4789 without the VNI flag is just UDP", dNotVx.proto === "UDP" && dNotVx.via === undefined && dNotVx.src === "192.168.1.162");
    check("another port is just UDP", C.decodePacket(vxlan("08000000 00007b00", innerTcp, { dport: 4790 })).proto === "UDP");
    check("4789 as the source port is just UDP", C.decodePacket(vxlan("08000000 00007b00", innerTcp, { sport: 4789, dport: 0xd000 })).proto === "UDP");

    // a tunnel in a tunnel is followed; a third is where it stops
    const wrap = (payload) => gre("0000 6558", payload);
    const d2 = C.decodePacket(wrap(wrap(innerTcp)));
    check("two tunnels deep", d2.proto === "TCP" && d2.via === "GRE/GRE" && d2.f.outer?.outer?.ipSrc === "192.168.1.162" && !d2.f.outer.outer.outer);
    check("two tunnels deep: one frame length", d2.f.len === wrap(wrap(innerTcp)).length);
    const d3 = C.decodePacket(wrap(wrap(wrap(innerTcp))));
    check("a third tunnel is named, not entered", d3.proto === "GRE" && d3.via === "GRE/GRE" && d3.info.startsWith("Ethernet, "));
    let deep = innerTcp; for (let i = 0; i < 40; i++) deep = wrap(deep);
    const t1 = Date.now(); C.decodePacket(deep);
    check("nesting without end costs a bounded decode", Date.now() - t1 < 200);
    const dMix = C.decodePacket(wrap(vxlan("08000000 00007b00", innerTcp).subarray(0)));
    check("VXLAN inside GRE", dMix.proto === "TCP" && dMix.via === "GRE/VXLAN" && hit("udp.port == 4789", dMix) && hit("ip.proto == 47", dMix));

    // cut short at every length: never a throw, and never a row less sure than the bytes allow
    let threw = 0;
    for (const pkt of [l2, vxlan("08000000 00007b00", innerTcp), gre("1000 88be 00000001 1064 0005 00000000", arpReq), gre("0000 0800", innerUdp)])
      for (let n = 0; n <= pkt.length; n++) { try { C.decodePacket(pkt.subarray(0, n)); } catch { threw++; } }
    check("a truncated tunnel packet never throws", threw === 0);
    const outerLen = 14 + 4 + 20 + 4;
    const dCut = C.decodePacket(l2.subarray(0, outerLen + 10));       // ten bytes of the inner Ethernet header
    check("too little of the carried frame: the row stays the tunnel's", dCut.proto === "GRE" && dCut.via === undefined && dCut.src === "192.168.1.162");

    // nothing changes for a packet that is not in a tunnel
    check("no tunnel: no via, no outer", dTcp.via === undefined && dTcp.f.outer === undefined && dDns.f.outer === undefined);
    check("row text is the columns, lowercased", C.packetRowText(dTcp) === `${dTcp.src} ${dTcp.dst} ${dTcp.proto} ${dTcp.info}`.toLowerCase()
      && C.packetRowText(dL2) === `10.1.1.1 10.2.2.2 tcp gre ${dL2.info}`.toLowerCase());
  }
}

/* ---------- served by GRISM Manager ---------- */
group("API base under GRISM Manager");
{
  const P = C.prefixApiPath, B = "/n/3";
  check("no base: every path as it is", P("/grism/task/get_config", "") === "/grism/task/get_config" && P("/x", undefined) === "/x");
  check("a device call goes under the node's prefix", P("/grism/task/get_config", B) === "/n/3/grism/task/get_config");
  check("the query string stays with it", P("/grism/task/get_core_file?name=a b", B) === "/n/3/grism/task/get_core_file?name=a b");
  check("sign-in and sign-out too", P("/direct_login", B) === "/n/3/direct_login" && P("/logout", B) === "/n/3/logout");
  check("a device file too", P("/data/PACKETX-MIB.txt", B) === "/n/3/data/PACKETX-MIB.txt");
  check("the Studio's own files are the manager's", P("/grism-studio/assets/x.js", B) === "/grism-studio/assets/x.js"
    && P("/grism-studio", B) === "/grism-studio");
  check("a path already under the base is not doubled", P("/n/3/grism/task/x", B) === "/n/3/grism/task/x" && P("/n/3", B) === "/n/3");
  check("another node's prefix is not this one", P("/n/31/grism/task/x", B) === "/n/3/n/31/grism/task/x");
  check("full and protocol-relative URLs are left alone", P("https://a/b", B) === "https://a/b" && P("//a/b", B) === "//a/b");
  check("a relative path is left alone", P("grism/task/x", B) === "grism/task/x");
  check("not a string: left alone", P(null, B) === null);
  // An <a href> is not a request the page makes, so the fetch wrapper never sees
  // it: every link to the device must go through apiUrl() itself, or under the
  // manager it lands on the manager's own path and 404s (the HL1's pcap
  // downloads, 2026-12-07). Only the manager's way back is not the device's.
  const src = ["./GrismStudio.jsx", "./ModulesTab.jsx", "./AclModule.jsx"]
    .map((f) => { try { return readFileSync(new URL(f, import.meta.url), "utf8"); } catch { return ""; } }).join("\n");
  const bare = [...src.matchAll(/\bhref=\{([^}]*)\}/g)].map((m) => m[1].trim())
    .filter((e) => !e.startsWith("apiUrl(") && e !== 'MANAGER.home || "/"' && !e.startsWith("`https://"));
  check("every link to the device goes through apiUrl", bare.length === 0, bare.join(" | "));
  check("a capture download under the manager", P(C.captureFileHref("H2", "chrome", "a.pcap"), B)
    === "/n/3/grism/task/download_storage_file?name=H2&dir=chrome&filename=a.pcap");
}

/* ---------- GRISM Manager's pages ---------- */
group("manager: node list");
{
  const n = (name, status, extra = {}) => ({ name, address: extra.address || "10.0.0.1", model: extra.model || "Q16",
    firmware: extra.firmware || "7.6.261111.1", line: extra.line || "dpdk", tags: extra.tags || [],
    state: status ? { status, alerts: extra.alerts || [], in_mbps: extra.in || 0, out_mbps: 0, system: extra.system || {} } : null });
  const list = [n("b-node", "online"), n("a-node", "offline"), n("c-node", "online", { alerts: [{ id: 1 }] }),
                n("d-node", null, { firmware: "6.6.261111.1", line: "master", model: "G8S", tags: ["site-a"] })];
  check("status tones", MG.statusTone("online") === "ok" && MG.statusTone("offline") === "bad"
    && MG.statusTone("cert") === "bad" && MG.statusTone("unknown") === "dim" && MG.statusTone(undefined) === "dim");
  check("a node with no state yet is unknown", MG.nodeStatus(list[3]) === "unknown");
  check("a name turns red for a node that is down, not for its alerts",
    !MG.isDown({ state: { status: "online", alerts: [{ rule: "psu" }] } }) && MG.isDown({ state: { status: "offline" } })
    && MG.isDown({ state: { status: "auth" } }) && !MG.isDown({ state: {} }) && !MG.isDown(null));
  check("problems: not online, or an alert", MG.isProblem(list[1]) && MG.isProblem(list[2]) && MG.isProblem(list[3]) && !MG.isProblem(list[0]));
  // the Studio opens through the manager for an online node only; an alert is not a reason, an unchecked node is
  check("open Studio: online nodes only", MG.canOpenStudio(list[0]) && !MG.canOpenStudio(list[1]) && MG.canOpenStudio(list[2]) && !MG.canOpenStudio(list[3]));
  // manager 0.21.0: the backup list by node, the ticks' "keep the newest", and when a node's backup can go back
  {
    const nodes = [{ id: 1, name: "Q16", model: "Q16", state: { status: "online" } }, { id: 2, name: "HL1", model: "HL1", state: { status: "offline" } }];
    const rows = [
      { id: 10, node_id: 1, node_name: "Q16", ts: 100, size: 10, model: "Q16" }, { id: 11, node_id: 1, node_name: "Q16", ts: 300, size: 20, model: "Q16" },
      { id: 12, node_id: 0, node_name: "manager", ts: 200, size: 1000 }, { id: 13, node_id: 2, node_name: "HL1", ts: 50, size: 5, model: "HL1" },
      { id: 14, node_id: 9, node_name: "OldBox", ts: 400, size: 7 }, { id: 15, node_id: 1, node_name: "Q16", ts: 200, size: 30, model: "Q16" }];
    const g = MG.backupGroups(rows, nodes);
    check("backupGroups: manager first, managed nodes by name, removed nodes last", g.map((x) => x.key).join(",") === "host,n2,n1,gone:9:OldBox", g.map((x) => x.key).join(","));
    const q = g.find((x) => x.key === "n1");
    check("backupGroups: a group's backups newest first, its size summed", q.items.map((b) => b.id).join(",") === "11,15,10" && q.bytes === 60 && q.latest.id === 11 && !q.gone && q.name === "Q16");
    check("backupGroups: a node no longer managed keeps its backups, named as they were", g[3].gone && g[3].name === "OldBox" && MG.backupGroups([], nodes).length === 0);
    check("olderBackupIds: all but each group's newest", MG.olderBackupIds(g).sort().join(",") === "10,15");
    check("restoreProblem: online and the same model", MG.restoreProblem(rows[1], nodes[0]) === "");
    check("restoreProblem: offline, another model, a node gone", MG.restoreProblem(rows[3], nodes[1]) === "bk.rsOffline"
      && MG.restoreProblem({ ...rows[1], model: "T12S" }, nodes[0]) === "bk.rsModel" && MG.restoreProblem(rows[4], undefined) === "bk.rsGone"
      && MG.restoreProblem(rows[2], null) === "");
    const keys = ["bk.rsOffline", "bk.rsModel", "bk.rsGone", "bk.rnTitle", "bk.rnBody", "bk.rnType", "bk.bulkTitle", "bk.picked", "bk.pickOlder", "job.restore", "stage.restore", "job.kind", "job.showAll", "job.showProblem", "job.noMatch", "job.keepDays", "job.keepHint", "job.keepAsk", "job.keepAskTitle", "job.keepRemoved"];
    check("backup list strings in both languages", keys.every((k) => MI18N.en[k] && MI18N["zh-TW"]?.[k] || MI18N.zh?.[k]), keys.filter((k) => !MI18N.en[k]).join(","));
  }
  // manager 0.20.0: the node's own signed Studio, else the manager's copy and why
  {
    const own = MG.studioOf({ studio: { source: "node", version: "2.382.0", reason: "" } });
    const uns = MG.studioOf({ studio: { source: "manager", version: "2.381.4", node_version: "2.381.2", reason: "unsigned" } });
    const odd = MG.studioOf({ studio: { source: "manager", version: "2.381.4", reason: "too_big" } });
    check("studioOf: the node's own build", own && own.own && own.version === "2.382.0" && own.why === "");
    check("studioOf: the manager's copy, with the reason and the node's version", uns && !uns.own && uns.version === "2.381.4" && uns.v === "2.381.2" && uns.why === "node.studioWhy.unsigned");
    check("studioOf: an unknown reason reads as an error, an old manager as nothing", odd.why === "node.studioWhy.error" && MG.studioOf({}) === null && MG.studioOf(null) === null);
    const L = MI18N;
    const langs = Object.keys(L).filter((k) => L[k] && typeof L[k] === "object" && L[k]["node.device"]);
    check("studioOf: every reason is named in every language", langs.length >= 2 && langs.every((l) => ["setting", "unchecked", "unreachable", "unsigned", "signature", "older", "error"].every((r) => L[l]["node.studioWhy." + r])), langs.join(","));
  }
  check("line names from the firmware", MG.lineName(list[0]) === "ARM64" && MG.lineName(list[3]) === "MIPS64"
    && MG.lineName({ line: "dpdk" }) === "ARM64" && MG.lineName({}) === "");
  {
    const ga = { id: 9, line: "grism-a", firmware: "5.4.250909", address: "192.168.1.140", state: { status: "online" } };
    check("a GRISM-A switch: its model and line as AH6T48 x86_64, the model itself kept",
      MG.modelName({ ...ga, model: "GRISM-AH6T48" }) === "AH6T48" && MG.modelName({ model: "GRISM-T" }) === "GRISM-T"
      && MG.modelName({ model: "Q16" }) === "Q16");
    const here = { ...ga, studio: { source: "node", version: "2.423.0", reason: "" } };
    check("a GRISM-A switch with its signed Studio: opened in this page through the manager, while online",
      MG.gaStudioHere(here) && MG.canOpenStudio(here) && !MG.canOpenStudio({ ...here, state: { status: "offline" } })
      && MG.studioOf(here)?.own && !MG.gaStudioHere({ ...ga, studio: { source: "manager", reason: "unsigned" } }));
    check("a GRISM-A switch's CPU: ARM for the AS4610s (AT4G24, AT4G48), x86_64 for the others",
      ["GRISM-AT4G24", "GRISM-AT4G48", "AT4G48"].every((m) => MG.lineName({ ...ga, model: m }) === "ARMv7")
      && ["GRISM-AH6T48", "GRISM-AF6T48", "GRISM-AH8T48", "GRISM-AH32", ""].every((m) => MG.lineName({ ...ga, model: m }) === "x86_64"));
    check("a GRISM-A switch: its line, no Studio, its own console", MG.lineName(ga) === "x86_64" && MG.isGrismA(ga)
      && !MG.canOpenStudio(ga) && MG.deviceConsoleUrl(ga) === "https://192.168.1.140/"
      && MG.studioOf({ ...ga, studio: { source: "manager", version: "2.388.3", reason: "unchecked" } }) === null
      && MG.deviceConsoleUrl({ address: "fd00::5" }) === "https://[fd00::5]/");
    check("deviceConsoleUrl: the agent's web UI at the node's port once the manager says it serves one",
      MG.deviceConsoleUrl({ ...ga, port: 8443, web_ui: true }) === "https://192.168.1.140:8443/"
      && MG.deviceConsoleUrl({ ...ga, port: 8443, web_ui: false }) === "https://192.168.1.140/"
      && MG.deviceConsoleUrl({ address: "fd00::5", port: 8443, web_ui: true }) === "https://[fd00::5]:8443/");
  }
  check("search: every word somewhere", MG.filterNodes(list, "g8s site-a").length === 1
    && MG.filterNodes(list, "arm64").length === 3 && MG.filterNodes(list, "").length === 4 && MG.filterNodes(list, "nothing").length === 0);
  check("show problems only", MG.filterNodes(list, "", "problems").map((x) => x.name).join() === "a-node,c-node,d-node");
  check("show online only (what the Online card counts)", MG.filterNodes(list, "", "online").map((x) => x.name).join() === "b-node,c-node");
  check("sort by status: online last, the rest by name", MG.sortNodes(list, "status").map((x) => x.name).join() === "a-node,d-node,b-node,c-node");
  check("sort by name, both ways", MG.sortNodes(list, "name").map((x) => x.name).join() === "a-node,b-node,c-node,d-node"
    && MG.sortNodes(list, "name", -1)[0].name === "d-node");
  check("sort by address numerically", MG.sortNodes([n("x", "online", { address: "10.0.0.10" }), n("y", "online", { address: "10.0.0.9" })], "address")[0].name === "y");
  check("an unknown sort key sorts by name", MG.sortNodes(list, "nope")[0].name === "a-node");
}
group("manager: formatting and forms");
{
  check("rates", MG.fmtMbps(0) === "0" && MG.fmtMbps(0.5) === "500 kb/s" && MG.fmtMbps(12.345) === "12.3 Mb/s"
    && MG.fmtMbps(2500) === "2.50 Gb/s" && MG.fmtMbps(-1) === "0");
  check("feed: what a sync is at", JSON.stringify(MG.feedStep("count 12/2558")) === '{"what":"count","n":"12/2558"}' && MG.feedStep("domains").what === "domains" && MG.feedStep("") === null && MG.feedStep("threats 812/2177").n === "812/2177");
  check("feed: what the threat lists cost", MG.feedThreatPoints({}) === 2500 && MG.feedThreatPoints({ threat_rows: 2174826, threat_lists: [] }) === 2502
    && MG.feedThreatPoints({ threat_rows: 9, threat_lists: [{ points: 1907 }, { points: 564 }] }) === 2471 && MG.feedError("the threat lists need 1 GB of free disk space on this host").key === "feed.e.disk");
  {
    const now = Math.floor(new Date(2027, 0, 11).getTime() / 1000), say = (st) => { const r = MG.licenseState(st); return r && [r.key, r.x.n, r.x.d, r.tone].join(); };
    check("licence: a free plugin says nothing", MG.licenseState({ state: "free" }) === null && MG.licenseState(undefined) === null && MG.licenseStrip({ state: "free", days: null }) === null);
    check("licence: each state on its row", JSON.stringify([
      { state: "licensed", days: null, until: null }, { state: "licensed", days: 200, until: now }, { state: "licensed", days: 30, until: now }, { state: "grace", days: 12, until: now },
      { state: "trial", days: 30, until: null }, { state: "trial", days: 20, until: now }, { state: "trial", days: 7, until: now }, { state: "expired", days: 0, until: now, was: "trial" }, { state: "expired", days: 0, until: now, was: "license" },
    ].map(say)) === JSON.stringify(["lic.s.good,,,ok", "lic.s.until,200,2027-01-10,ok", "lic.s.left,30,2027-01-10,warn", "lic.s.grace,12,2027-01-10,bad", "lic.s.canTry,30,,", "lic.s.trial,20,2027-01-10,", "lic.s.trial,7,2027-01-10,warn",
      "lic.s.trialOver,0,2027-01-10,bad", "lic.s.over,0,2027-01-10,bad"]));
    const strip = (st) => MG.licenseStrip(st)?.key;
    check("licence: over the plugin's page only when it has to be known now", strip({ state: "trial", days: 8, until: now }) === undefined && strip({ state: "trial", days: 7, until: now }) === "lic.strip.trial"
      && strip({ state: "trial", days: 30, until: null }) === undefined && strip({ state: "licensed", days: 5, until: now }) === "lic.strip.soon" && strip({ state: "licensed", days: null, until: null }) === undefined
      && strip({ state: "expired", days: 0, until: now, was: "trial" }) === "lic.strip.trialOver" && MG.licenseStrip({ state: "grace", days: 3, until: now + 30 * 86400, ended: now }).x.d === "2027-01-10");
    const zh = makeMT("zh-TW"), en = makeMT("en"), errs = [["licence PX-1 is for another host (A-B); this one is C-D", "lic.e.host"], ["licence PX-1 ended on 2027-01-10", "lic.e.ended"], ["licence PX-1 is here already", "lic.e.dup"], ["no licence in this text", "lic.e.none"],
      ["no licence in this text: it begins with GML1 and is to be pasted whole", "lic.e.cut"], ["the licence's signature does not verify: a character of it is missing or changed", "lic.e.sig"], ["the licence is of a kind this manager does not know: update the manager", "lic.e.newer"]];
    check("licence: the manager's refusals in the page's words", errs.every(([m, k]) => MG.licenseError(m)?.key === k && zh(k) !== k && en(k) !== k) && MG.licenseError("the database is locked") === null
      && MG.licenseError(errs[0][0]).x.id === "PX-1" && MG.licenseError(errs[0][0]).x.h === "C-D");
    const py = existsSync("/data/grism-manager/grism_manager/license.py") ? readFileSync("/data/grism-manager/grism_manager/license.py", "utf8") : "";
    if (py) check("licence: those are the manager's own refusals", ["is for another host (", "; this one is ", " ended on ", " is here already", "is to be pasted whole", "signature does not verify", "does not know: update the manager", "no licence in this text", "too long"].every((x) => py.includes(x)));
    check("licence: a notice about it", (() => { const n = (state, days) => MG.noticeWords({ source: "work", kind: "work.license", subject: "netflow", data: { plugin: "netflow", state, days } }, zh).title; return n("trial", 3) === "NetFlow:試用還剩 3 天" && n("licensed", 9) === "NetFlow:授權還剩 9 天" && n("expired", 0) === "NetFlow:沒有授權,已停止收集新資料"; })(),
      MG.noticeWords({ source: "work", kind: "work.license", subject: "netflow", data: { plugin: "netflow", state: "trial", days: 3 } }, zh));
  }
  {
    const f = (x, busy) => MG.featureState({ name: "n", installed: 1, enabled: true, running: false, removing: false, error: "", host: null, ...x }, busy), h = (action, state) => ({ host: { action, state } });
    const got = [f({ running: true, ...h("install", "ok") }), f({ enabled: false }), f({ installed: null, enabled: false }), f({ installed: null, enabled: false }, "n"), f(h("install", "pending")), f(h("install", "running")), f(h("install", "failed")),
      f({ enabled: false, error: "x", ...h("remove", "failed") }), f({ removing: true, enabled: false }), f({ enabled: false, ...h("remove", "running") }), f({ error: "boom" })];
    check("features: where each stands", got.join() === "on,off,never,installing,installing,installing,failed,failed,removing,removing,stopped", got);
    const ask = (data, origin = "https://m") => MG.settingsAsked({ origin, data }, "https://m", [{ s: "settings", t: "feed.title", f: ["feed.host", ["feed.except", "x"]] }]);
    check("a feature's page opens a card of the settings, and nothing else", ask({ gm: "settings", s: "settings", t: "feed.title" })?.t === "feed.title" && ask({ gm: "settings", s: "settings", t: "feed.title", key: "feed.except" }).key === "feed.except" && !("key" in ask({ gm: "settings", s: "settings", t: "feed.title", key: "x" })) && !ask({ gm: "settings", s: "settings", t: "x" }) && !ask({ gm: "settings", s: "settings", t: "feed.title" }, "https://x") && !ask("hi") && !ask(null));
    check("the entries of one line", MG.splitEntries(" Squarespace, 1.2.3.0/24、example.com ;Amazon AWS,,Squarespace\n").join("|") === "Squarespace|1.2.3.0/24|example.com|Amazon AWS" && MG.splitEntries("  ").length === 0);
    const e = (x) => MG.feedError(x);
    check("an entry that is refused, in the page's words", e("no application is called 'Squarespce'").key === "feed.e.app" && e("no application is called 'Square'; there is: Squarespace, Squareup").near === "Squarespace, Squareup"
      && e("0.0.0.0/0: that network is too wide").x === "0.0.0.0/0" && e("the application list is not here yet: an address, a network or a domain only").key === "feed.e.appsLater");
  }
  check("plugins: a CPU without AVX2 is said in the page's words", MG.pluginError("the host install step failed: ClickHouse needs a CPU with AVX2, and this host shows none").key === "pl.e.avx2" && MG.pluginError("x") === null
    && MG.pluginError("the host install step failed: this host does not reach packages.clickhouse.com, where ClickHouse comes from").key === "pl.e.noNet");
  check("feed: the manager's words", MG.feedError("the Feed refused this key").key === "feed.e.key" && MG.feedError("the Feed refused the API key").key === "feed.e.key"
    && MG.feedError("the Feed's points are used up until 2026-12-17 08:00").until === "2026-12-17 08:00" && MG.feedError("https://x is not answering: timeout").key === "feed.e.down"
    && MG.feedError("boom") === null);
  {
    const v = { host: "feed.packetx.biz", default_host: "feed.packetx.biz", verify: true, key_set: true }, e = (f, w = v) => JSON.stringify(MG.feedEdit(w, f));
    check("feed: nothing changed, nothing to save", e({ key: "", host: null, verify: null }) === '{"needsKey":false,"body":null}' && e({ key: "", host: "  ", verify: true }) === '{"needsKey":false,"body":null}');
    check("feed: another host waits for its key", e({ key: "", host: "10.0.0.5", verify: false }) === '{"needsKey":true,"body":null}'
      && e({ key: " k ", host: "10.0.0.5", verify: false }) === '{"needsKey":false,"body":{"host":"10.0.0.5","verify":false,"key":"k","enabled":true}}'
      && e({ key: "", host: "10.0.0.5", verify: null }, { ...v, key_set: false }) === '{"needsKey":false,"body":{"host":"10.0.0.5"}}');
    check("feed: what is wrong with a host", MG.feedError("x.tw is no PacketX Feed: HTTP 404").key === "feed.e.notFeed" && MG.feedError("the certificate of 10.0.0.5 is not trusted: x").key === "feed.e.cert"
      && MG.feedError("another host needs its API key typed again").key === "feed.keyAgain" && MG.feedError("that is not a host name or an address").key === "feed.e.host");
  }
  {
    const v = { certs: false, nets: ["192.168.1.0/24"], skip: [], dns: [] }, e = (f) => MG.probeEdit(v, { certs: false, nets: "192.168.1.0/24", skip: "", ...f });
    check("active queries: nothing changed, nothing to save", e({}).body === null && e({ nets: " 192.168.1.0/24\n\n" }).body === null);
    check("active queries: on takes a network", e({ certs: true, nets: " \n" }).needsNets && e({ certs: true, nets: "" }).body === null && !e({ nets: "" }).needsNets);
    check("active queries: MAC addresses alone", e({ macs: true }).body.macs === true && !e({ macs: true }).body.certs && e({ macs: true, nets: "" }).needsNets && MG.probeEdit({ ...v, macs: true }, { certs: false, macs: true, nets: "192.168.1.0/24", skip: "" }).body === null);
    check("active queries: one to a line, commas and spaces too, each once", JSON.stringify(e({ certs: true, nets: "10.0.0.0/8, 10.1.0.5\n10.0.0.0/8", skip: "10.2.0.0/16;10.3.0.1" }).body)
      === '{"certs":true,"tls":false,"ssh":false,"macs":false,"names":false,"snmp":false,"nets":["10.0.0.0/8","10.1.0.5"],"skip":["10.2.0.0/16","10.3.0.1"],"dns":[]}');
    check("active queries: SSH servers alone", e({ ssh: true }).body.ssh === true && !e({ ssh: true }).body.tls && e({ ssh: true, nets: "" }).needsNets);
    check("active queries: a DNS server alone is a change", e({ dns: "192.168.1.10" }).body.dns[0] === "192.168.1.10" && MG.probeEdit({ ...v, names: true, dns: ["192.168.1.10"] }, { names: true, nets: "192.168.1.0/24", skip: "", dns: "192.168.1.10\n" }).body === null);
    check("active queries: SNMP takes a community, a saved one stays unless others are typed", e({ snmp: true }).needsCommunity && e({ snmp: true }).body === null && JSON.stringify(e({ snmp: true, communities: " a b \n\nc,d\na b" }).body.communities) === '["a b","c,d"]'
      && !("communities" in MG.probeEdit({ ...v, communities_set: 1 }, { snmp: true, nets: "192.168.1.0/24", skip: "" }).body) && MG.probeEdit({ ...v, snmp: true, communities_set: 1 }, { snmp: true, nets: "192.168.1.0/24", skip: "", communities: "x" }).body.communities[0] === "x"
      && MG.probeEdit({ ...v, snmp: true, communities_set: 1 }, { snmp: true, nets: "192.168.1.0/24", skip: "", communities: " \n" }).body === null);
    check("active queries: the words on a community", MG.probeError("an SNMP community first").key === "probe.e.community" && MG.probeError("at most 5 SNMP communities").key === "probe.e.communityMany" && MG.probeError("an SNMP community has at most 64 characters").key === "probe.e.communityLong");
    check("active queries: a platform's refusals", [["the platform refused this account", "vmp.e.login"], ["192.168.1.20:443 shows another certificate than the one it was added with", "vmp.e.cert", "192.168.1.20:443"], ["cannot reach 192.168.1.20:443: [Errno 113] No route to host", "vmp.e.down", "192.168.1.20:443"],
      ["10.0.0.5:8006 is not answering in time", "vmp.e.down", "10.0.0.5:8006"], ["this address is no VMware ESXi or vCenter", "vmp.e.notVmware"], ["Proxmox VE takes an API token: its id looks like user@pve!name", "vmp.e.token"], ["dns1: not the address of a DNS server", "probe.e.dns", "dns1"], ["at most 3 DNS servers", "probe.e.dnsMany"]]
      .every(([x, key, y]) => { const g = MG.probeError(x); return g && g.key === key && g.x === y; }));
    check("active queries: the manager's words", MG.probeError("nas: not an address or a network").x === "nas" && MG.probeError("0.0.0.0/0: too large a network").key === "probe.e.large"
      && MG.probeError("name at least one network to ask").key === "probe.e.nets" && MG.probeError("at most 100 networks").key === "probe.e.many" && MG.probeError("boom") === null);
  }
  {
    const x = MG.mcpSetup("https://192.168.1.151/mcp", "gmcp_x"), j = JSON.parse(x.json).mcpServers["grism-manager"];
    check("mcp: what a tool is told", x.claude === 'claude mcp add --scope user --transport http grism-manager https://192.168.1.151/mcp --header "Authorization: Bearer gmcp_x"'
      && j.url === "https://192.168.1.151/mcp" && j.headers.Authorization === "Bearer gmcp_x");
    const c = (names, more) => ({ names, self_signed: true, ours: true, ...more });
    const r = (cert, host) => Object.entries(MG.mcpCertificate(cert, host)).filter(([, on]) => on).map(([k]) => k).join();
    check("mcp: what stands in a tool's way", r(c(["192.168.1.151"]), "192.168.1.151") === "trust" && r(c(["192.168.1.150", "grism-manager"]), "192.168.1.151") === "trust,name,renew"
      && r(c(["192.168.1.150"], { ours: false }), "192.168.1.151") === "trust,name" && r(c(["*.example.tw"], { self_signed: false }), "GM.example.tw") === "" && r(c(["*.example.tw"]), "a.b.example.tw") === "trust,name,renew"
      && r(c(["fe80::1"]), "[fe80::1]") === "trust" && r(null, "x") === "");
    check("mcp: the manager's words", [["a name first, 40 characters at most", "mcp.e.name"], ["there is a token of that name already", "mcp.e.twice"], ["at most 20 tokens", "mcp.e.many"], ["at most 20 addresses or networks", "mcp.e.hosts"],
      ["nas: not an address or a network", "probe.e.form"], ["the certificate is not one this manager made: it is left alone", "mcp.e.cert"]].every(([w, k]) => MG.mcpError(w)?.key === k) && MG.mcpError("boom") === null);
    const zh = makeMT("zh-TW"), en = makeMT("en"), py = "/data/grism-manager/grism_manager/mcptools.py";
    const names = existsSync(py) ? [...readFileSync(py, "utf8").matchAll(/^ {4}Tool\("([a-z_]+)"/gm)].map((m) => m[1]) : [];
    check("mcp: every question has its name in both languages", names.every((n) => zh("mcp.t." + n) !== "mcp.t." + n && en("mcp.t." + n) !== "mcp.t." + n), names.length);
    check("mcp: how long a token lasts", MG.MCP_DAYS.every((d) => zh("mcp.d" + d) !== "mcp.d" + d && en("mcp.d" + d) !== "mcp.d" + d));
  }
  {
    const zh = makeMT("zh-TW"), en = makeMT("en"), py = "/data/grism-manager/grism_manager/proposals.py";
    const c = { filters: { added: ["101"], removed: ["7"], changed: [] }, outputs: { added: [], removed: [], changed: ["2"] }, inputs: { added: 0, removed: 0 }, actions: { added: 1, removed: 0 },
      chains: { added: ["P0", "P0", "P3"], removed: ["P0", "P2"] }, lost_ports: ["P2"], new_ports: ["P3"] };
    const d = MG.proposalDoes(c, zh);
    check("proposals: what a change does, a lost ingress first", d.map((x) => x.text).join(" | ") === "這個檔案裡不再有 P2 的鏈結:從這裡進來的封包會被丟棄 | 新增篩選器:F101 | 移除篩選器:F7 | 修改輸出:O2 | 修改鏈結(入口):P0 | 新增鏈結(入口):P0、P3 | 移除鏈結(入口):P2 | 埠動作:新增 1、移除 0"
      && d.filter((x) => x.bad).length === 3, d.map((x) => x.text).join(" | "));
    check("proposals: only comments changed", MG.proposalDoes({ filters: {}, outputs: {}, chains: {}, inputs: {}, actions: {} }, zh)[0].text === "只有註解、空白或順序不同" && MG.proposalDoes(null, zh).length === 0);
    check("proposals: which packets", MG.captureWhat({ ip: "10.0.0.1", peer: "10.0.0.2", l4port: 443 }, zh) === "10.0.0.1 與 10.0.0.2 之間 · TCP 或 UDP 埠 443" && MG.captureWhat({}, zh) === "全部" && MG.captureWhat({ filter: "F9" }, en).includes("F9"));
    check("proposals: time left", MG.fmtLeft(0) === "0:00" && MG.fmtLeft(59.2) === "1:00" && MG.fmtLeft(7199) === "1:59:59" && MG.fmtLeft(-4) === "0:00");
    const src = existsSync(py) ? readFileSync(py, "utf8") : "", W = (x) => MG.proposalWhy(x, zh, "zh-TW");
    // what the manager can say to the person who decides: every one of them has its Chinese
    const said = ["nobody decided in time", "nobody kept it in time", "kept on the node itself", "kept on the node itself by packetx", "taken back by admin", "taken back on the node itself", "rolled back on request by packetx", "the node runs the file from before again",
      "it did not reach the node (timed out)", "run.xml on Q8 is neither the old one nor the proposed one: somebody changed it meanwhile", "run.xml on Q8 was changed after this was proposed: the AI tool has to look at it again",
      "the packet engine did not load it: filter `F7` not exist", "stopped by GRISM Manager at 1,234 MB, before H1 is full", "stopped by admin", "the node refused it: HTTP 400", "the node took it without holding it: an older web API. Look at its configuration",
      "H1 on Q8 is not there any more", "H1 on Q8 has room for only 12 MB now: make room first", "the node has not answered since (timed out): look at it", "this proposal is refused already", "this proposal is done: there is nothing to keep or take back",
      "this capture is not running", "proposal 4 is still going on on Q8: finish that first", "on Q8 another change (run.xml) still waits to be kept or taken back: finish that first", "Q8 is being worked on (firmware): try again afterwards", "Q8 is offline",
      "there is no such node any more", "no such proposal", "timed out; it takes the change back by itself when the time is up", "timed out; whether the capture started is not known", "already so before the change: chain 1: x"];
    check("proposals: the manager's words in Chinese", said.every((x) => /[\u4e00-\u9fff]/.test(W(x)) && MG.proposalWhy(x, en, "en") === x), said.filter((x) => !/[\u4e00-\u9fff]/.test(W(x))).join(" | "));
    check("proposals: ... and they are the manager's words", !src || ["nobody decided in time", "nobody kept it in time", "kept on the node itself", "from before again", "is neither the old one nor the proposed one", "was changed after this was proposed: the AI tool has to look at it again",
      "the packet engine did not load it: ", "before {s['storage']} is full", "the node took it without holding it", "is not there any more", "has room for only", "has not answered since", "there is nothing to keep or take back", "this capture is not running",
      "is still going on on", "still waits to be kept or taken back: finish that first", "is being worked on", "no such node any more", "when the time is up", "whether the capture started is not known", "already so before the change: "].every((x) => src.includes(x)));
    check("proposals: what the node refuses, in Chinese too", W("the node refused it: chain 1 (P0): refers to a filter that is not defined: F9").includes("F9") && !W("the node refused it: chain 1 (P0): refers to a filter that is not defined: F9").includes("refers"));
    check("proposals: every state has its word", ["waiting", "applying", "holding", "running", "done", "reverted", "refused", "withdrawn", "expired", "stale", "stopped", "failed"].every((x) => zh("pp.s." + x) !== "pp.s." + x && en("pp.s." + x) !== "pp.s." + x) && MG.PROPOSAL_HOLDS.every((x) => zh("pp.h" + x) !== "pp.h" + x));
    check("proposals: the bell leads there", MG.noticeGo({ source: "work", kind: "work.ai", node_id: 2 }, () => false, 5).tab === "proposals" && MG.noticeGo({ source: "work", kind: "work.ai" }, () => false, 1).tab === "events"
      && MG.noticeWords({ kind: "work.ai", source: "work", node: "Q8", data: { who: "claude", what: "config", state: "holding" } }, zh).title === "Q8:變更試行中,等待保留");
  }
  check("ago", MG.fmtAgo(100, 130) === "30 s" && MG.fmtAgo(100, 100 + 3600 * 2) === "2 h" && MG.fmtAgo(0, 5) === ""
    && MG.fmtAgo(200, 100) === "0 s");
  check("time stamp", /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(MG.fmtTime(1794464400)) && MG.fmtTime(0) === "");
  const ok = { name: "hl1", address: "192.168.2.100", port: 443, username: "packetx", password: "x" };
  check("a complete add-node form", MG.nodeFormProblems(ok).length === 0);
  check("add-node form: what is missing", MG.nodeFormProblems({ ...ok, name: " ", address: "", port: 0 }).join() === "address,port");
  check("add-node form: the name may be left blank", MG.nodeFormProblems({ ...ok, name: "" }).length === 0);
  check("add-node form: but not too long", MG.nodeFormProblems({ ...ok, name: "x".repeat(65) }).join() === "nameLong");
  check("add-node form: a bad address and manager address", MG.nodeFormProblems({ ...ok, address: "a b", manager_address: "x/y" }).join() === "addressBad,managerAddress");
  check("an IPv6 node address is fine", MG.nodeFormProblems({ ...ok, address: "fe80::1" }).length === 0);
  const pol = { min_length: 8, min_classes: 2 };
  check("password rules as the server's", MG.passwordProblems("short", "u", pol).join() === "length,classes"
    && MG.passwordProblems("longenough1", "u", pol).length === 0 && MG.passwordProblems("Admin123", "admin123", pol).join() === "name");
  check("API errors as text", MG.errorText({ detail: "no" }, 400) === "no" && MG.errorText({ detail: { code: "login", message: "refused" } }) === "refused"
    && MG.errorText(null, 502) === "HTTP 502" && MG.errorCode({ detail: { code: "login" } }) === "login" && MG.errorCode({ detail: "x" }) === "");
  check("roles", MG.roleOf(15) === "admin" && MG.roleOf(5) === "operator" && MG.roleOf(99) === "view");
  const c = MG.summaryCounts({ nodes: 5, status: { online: 2, offline: 2, unknown: 1 }, alerts: 3 });
  check("summary counts", c.total === 5 && c.online === 2 && c.problem === 2 && c.unknown === 1 && c.alerts === 3);
}
group("manager: firmware and backups");
{
  check("release numbers compare part by part", MG.versionCompare("7.6.261111.10", "7.6.261111.9") === 1
    && MG.versionCompare("6.6.261111.1", "7.6.261028.1") === -1 && MG.versionCompare("7.6.1.1", "7.6.1.1") === 0);
  const imgs = [{ id: 1, model: "Q16", version: "7.6.261028.1", uploaded: 1 }, { id: 2, model: "Q16", version: "7.6.261111.1", uploaded: 2 },
                { id: 3, model: "HL1", version: "7.6.261112.1", revision: "6d7ad4c8563c", uploaded: 3 }];
  check("images for a model, newest first", MG.imagesFor(imgs, "Q16").map((i) => i.id).join() === "2,1" && MG.imagesFor(imgs, "G8S").length === 0);
  const nodes = [{ id: 10, name: "q", model: "Q16", firmware: "7.6.261110.3", revision: "7ff0661a697e" },
                 { id: 11, name: "h", model: "HL1", firmware: "7.6.261112.1", revision: "6d7ad4c8563c4c15" },
                 { id: 12, name: "g", model: "G8S", firmware: "6.6.261111.1" }];
  const plan = MG.firmwarePlan(nodes, [10, 11, 12], imgs);
  check("a plan: the newest image a model has", plan[0].image.id === 2 && !plan[0].same);
  check("a plan: a node already on it", plan[1].same === true);
  check("a plan: a model without an image", plan[2].image === null);
  check("a plan: a chosen image wins", MG.firmwarePlan(nodes, [10], imgs, { Q16: 1 })[0].image.id === 1);
  check("a plan: unselected nodes are out", MG.firmwarePlan(nodes, [11], imgs).length === 1);
  {
    // a GRISM-A switch takes the package of its CPU, not of its model (manager 0.23.0)
    const sw = [{ id: 20, name: "sw1", model: "GRISM-AH6T48", image_model: "GRISM-A x86_64", firmware: "6.1.261215.12", update: { version: "6.1.261216.7", image: 41 } },
      { id: 21, name: "sw2", model: "GRISM-AS5812", image_model: "GRISM-A x86_64", firmware: "6.1.261216.7", revision: "24ad413f", update: null },
      { id: 22, name: "sw3", model: "GRISM-AT4G48", image_model: "GRISM-A ARMv7", firmware: "6.1.261215.12" }];
    const pk = [{ id: 40, model: "GRISM-A x86_64", version: "6.1.261216.2" }, { id: 41, model: "GRISM-A x86_64", version: "6.1.261216.7", revision: "24ad413f" }];
    const pl = MG.firmwarePlan(sw, [20, 21, 22], pk);
    check("GRISM-A: the package of the switch's CPU, one for two models, none for the other CPU",
      pl.map((p) => p.image?.id ?? null).join() === "41,41,", JSON.stringify(pl.map((p) => p.image?.id)));
    check("GRISM-A: one package goes to the job", MG.planImages(pl).join() === "41" && pl[1].same);
    check("GRISM-A: chosen by the package's name", MG.firmwarePlan(sw, [20], pk, { "GRISM-A x86_64": 40 })[0].image.id === 40);
    check("GRISM-A: the library counts both switches", MG.imageGroups(pk, sw)[0].nodes.length === 2 && MG.nodesRunning(pk[1], sw).map((n) => n.id).join() === "21");
    check("a newer release is marked on the nodes that have one", MG.nodesWithUpdate(sw).map((n) => n.id).join() === "20" && MG.nodesWithUpdate(undefined).length === 0);
  }
  check("one image a model goes to the job", MG.planImages(plan).sort().join() === "2,3");
  {
    // the library by model (manager 0.21.4): the newest by release, not by upload; ties by upload, then id
    const lib = [...imgs, { id: 4, model: "Q16", version: "7.6.261111.1", uploaded: 2, size: 5 }, { id: 5, model: "Q16", version: "7.6.261030.1", uploaded: 9, size: 7 },
                 { id: 6, model: "G8S", version: "6.6.261210.1", arch: "mips64", uploaded: 1, size: 3 }];
    const g = MG.imageGroups(lib, nodes);
    check("imageGroups: one group a model, by name", g.map((x) => x.model).join() === "G8S,HL1,Q16", g.map((x) => x.model).join());
    const q = g[2];
    check("imageGroups: newest release first, a tie by upload then id; the rest is what keep-newest deletes",
      q.items.map((i) => i.id).join() === "4,2,5,1" && q.newest.id === 4 && q.older.join() === "2,5,1" && q.bytes === 12, q.items.map((i) => i.id).join());
    check("imageGroups: a model with one image deletes nothing; nodes of the model counted",
      g[0].older.length === 0 && g[0].nodes.length === 1 && g[1].nodes[0].id === 11 && g[0].arch === "mips64" && MG.imageGroups([], nodes).length === 0);
    check("nodesRunning: model, release and revision", MG.nodesRunning(imgs[2], nodes).map((n) => n.id).join() === "11"
      && MG.nodesRunning({ ...imgs[2], revision: "7ff0661a697e" }, nodes).length === 0 && MG.nodesRunning(imgs[0], nodes).length === 0);
    const fwKeys = ["fw.libCount", "fw.count", "fw.nodesOf", "fw.idle", "fw.idleSum", "fw.pickIdle", "fw.newestTag", "fw.newestHint", "fw.runBy",
      "fw.pickGroup", "fw.pickOne", "fw.picked", "fw.deletePicked", "fw.bulkTitle", "fw.bulkOf", "fw.bulkAll", "fw.keepNewest",
      "fw.keepTitle", "fw.keepBody", "fw.keepRow", "fw.keepRunning", "fw.keepGo", "fw.deleted", "fw.inUse"];
    check("image library strings in both languages", fwKeys.every((k) => MI18N.en[k] && MI18N["zh-TW"][k]), fwKeys.filter((k) => !MI18N.en[k] || !MI18N["zh-TW"][k]).join(","));
  }
  check("revisions, shortened or not", MG.sameRevision("6d7ad4c8563c", "6d7ad4c8563c4c15") && !MG.sameRevision("6d7ad4c", "7ff0661")
    && MG.sameRevision("", "abc") && !MG.sameRevision("abc", "abd"));
  check("job tones", MG.jobTone("done") === "ok" && MG.jobTone("failed") === "bad" && MG.jobTone("running") === "run"
    && MG.jobTone("cancelled") === "dim" && MG.jobTone("skipped") === "ok");
  check("upload percent", MG.uploadPercent({ stage: "upload", sent: 50, total: 200 }) === 25
    && MG.uploadPercent({ stage: "apply", sent: 1, total: 2 }) === null && MG.uploadPercent(null) === null);
  check("durations", MG.fmtDurationS(42) === "42 s" && MG.fmtDurationS(125) === "2 min 05 s");
  check("the schedule in the browser's time: Taiwan", MG.utcMinuteToLocal(18 * 60, 480) === "02:00"
    && MG.localToUtcMinute("02:00", 480) === 18 * 60);
  check("the schedule round trip, west of UTC too", MG.localToUtcMinute(MG.utcMinuteToLocal(75, -300), -300) === 75
    && MG.utcMinuteToLocal(0, 0) === "00:00");
  check("a time that is not one", MG.localToUtcMinute("25:00", 0) === null && MG.localToUtcMinute("ab", 0) === null);
}

group("manager: the host's settings");
{
  const f = MG.hostSettingsToForm({ ntp: ["a.example", "10.0.0.1"], syslog: [{ host: "10.0.0.9", port: 514, proto: "tcp" }],
    access: [{ src: "192.168.1.0/24", sport: "", dport: "22,443" }] });
  check("to the form", f.ntp === "a.example, 10.0.0.1" && f.syslog[0].port === "514" && f.access[0].dport === "22,443");
  const back = MG.hostFormToSettings({ ...f, syslog: [...f.syslog, { host: " ", port: "1", proto: "udp" }], access: [...f.access, { src: "", sport: "", dport: "" }] });
  check("from the form: blank rows dropped, numbers numbers", back.ntp.length === 2 && back.syslog.length === 1 && back.syslog[0].port === 514
    && back.access.length === 1);
  check("an empty list lets everyone", MG.accessAdmits([], "1.2.3.4", 443));
  check("a network lets its own", MG.accessAdmits([{ src: "192.168.1.0/24", dport: "" }], "192.168.1.56", 443)
    && !MG.accessAdmits([{ src: "192.168.1.0/24", dport: "" }], "192.168.2.1", 443));
  check("ports limit it", !MG.accessAdmits([{ src: "192.168.1.0/24", dport: "22" }], "192.168.1.56", 443)
    && MG.accessAdmits([{ src: "192.168.1.0/24", dport: "22,443" }], "192.168.1.56", 443));
  check("a single address, and /0", MG.accessAdmits([{ src: "10.0.0.5" }], "10.0.0.5", 443) && !MG.accessAdmits([{ src: "10.0.0.5" }], "10.0.0.6", 443)
    && MG.accessAdmits([{ src: "0.0.0.0/0" }], "8.8.8.8", 443));
  check("not an address", !MG.accessAdmits([{ src: "x" }], "1.2.3.4", 443) && !MG.accessAdmits([{ src: "10.0.0.0/8" }], "nope", 443));
}

group("manager: the sign-in server");
{
  const f = MG.authToForm({ mode: "tacacs", servers: [{ host: "10.0.0.1", port: 49 }], timeout: 5, default_priv: 5,
    fallback: true, require_ma: true, local_hosts: ["10.9.0.0/16"], has_secret: true });
  check("to the form: no secret on it", f.secret === "" && f.servers[0].port === "49" && f.local_hosts === "10.9.0.0/16");
  check("local mode still offers one blank server row", MG.authToForm({ mode: "local" }).servers.length === 1);
  const b = MG.formToAuth({ ...f, servers: [...f.servers, { host: " ", port: "" }], local_hosts: "10.9.0.0/16, 10.8.0.1" });
  check("from the form: blank servers dropped, the kept secret not sent", b.servers.length === 1 && !("secret" in b)
    && b.local_hosts.length === 2 && b.default_priv === 5);
  check("a typed secret is sent", MG.formToAuth({ ...f, secret: "x" }).secret === "x");
  check("a port left blank takes the protocol's", MG.formToAuth({ ...f, mode: "radius", servers: [{ host: "r", port: "" }] }).servers[0].port === 1812);
  check("source names", MG.sourceName("tacacs") === "TACACS+" && MG.sourceName("radius") === "RADIUS");
}

group("manager: the host's management interfaces");
{
  const ifs = [{ iface: "enp5s0", state: "UP", addresses: ["192.168.1.151/24"], gateway: "192.168.1.1", card: false },
               { iface: "enp6s0", state: "DOWN", addresses: [], gateway: "", card: false },
               { iface: "enp1s0", state: "UP", addresses: ["192.168.2.101/24"], gateway: "", card: true }];
  const rows = MG.mgmtToForm(ifs, {});
  check("the cards' links are left out", rows.length === 2 && rows.every((r) => r.iface !== "enp1s0"));
  check("system by default, the address in force offered", rows[0].mode === "system" && rows[0].address === "192.168.1.151/24"
    && rows[0].gateway === "192.168.1.1");
  check("nothing set, nothing changed", !MG.mgmtChanged(rows, {}) && JSON.stringify(MG.formToMgmt(rows)) === "{}");
  const edited = rows.map((r) => (r.iface === "enp5s0" ? { ...r, mode: "static", address: "192.168.1.159/24", dns: "8.8.8.8, 1.1.1.1" }
    : { ...r, mode: "dhcp" }));
  const m = MG.formToMgmt(edited);
  check("to the settings", m.enp5s0.address === "192.168.1.159/24" && m.enp5s0.dns.length === 2 && m.enp6s0.mode === "dhcp");
  check("a change is seen", MG.mgmtChanged(edited, {}));
  const back = MG.mgmtToForm(ifs, m);
  check("what is set comes back as it was", back[0].mode === "static" && back[0].address === "192.168.1.159/24"
    && back[0].dns === "8.8.8.8, 1.1.1.1" && back[1].mode === "dhcp" && !MG.mgmtChanged(back, m));
}

group("manager: certificate fingerprints");
check("as a browser shows them", MG.fmtFingerprint("ab01" + "0".repeat(60)).startsWith("AB:01:00:") && MG.fmtFingerprint("ab01" + "0".repeat(60)).length === 95
  && MG.fmtFingerprint("") === "–" && MG.fmtFingerprint(null) === "–");

group("manager: the host's BMC");
{
  const lan = { source: "dhcp", ip: "0.0.0.0", mask: "0.0.0.0", gateway: "0.0.0.0", mac: "fc:aa:14:af:3c:68" };
  const f = MG.bmcToForm(lan, null);
  check("no BMC, no form", MG.bmcToForm(null, null) === null);
  check("DHCP with no lease: nothing offered", f.mode === "dhcp" && f.address === "" && f.gateway === "");
  const st = MG.bmcToForm({ ...lan, source: "static", ip: "192.168.1.161", mask: "255.255.255.0", gateway: "192.168.1.1" }, null);
  check("a fixed address comes back with its prefix", st.mode === "static" && st.address === "192.168.1.161/24" && st.gateway === "192.168.1.1");
  check("what the manager set wins", MG.bmcToForm(lan, { mode: "static", address: "10.0.0.9/16", gateway: "" }).address === "10.0.0.9/16");
  check("to the settings", JSON.stringify(MG.bmcFromForm({ mode: "static", address: " 192.168.1.161/24 ", gateway: "192.168.1.1" }))
    === '{"mode":"static","address":"192.168.1.161/24","gateway":"192.168.1.1"}' && MG.bmcFromForm({ ...f }).mode === "dhcp");
  check("unchanged until edited", !MG.bmcChanged(f, null) && MG.bmcChanged({ ...f, mode: "static", address: "192.168.1.161/24" }, null)
    && !MG.bmcChanged(MG.bmcToForm(lan, { mode: "dhcp" }), { mode: "dhcp" }));
}

group("manager: this host");
{
  check("bits per second", MG.fmtBps(null) === "–" && MG.fmtBps(512) === "512 bps" && MG.fmtBps(1500) === "1.5 kbps"
    && MG.fmtBps(2.5e9) === "2.5 Gbps" && MG.fmtBps(350e6) === "350 Mbps");
  check("a card's link, downgraded", MG.pcieText({ speed: "8.0 GT/s PCIe", width: "4", max_speed: "32.0 GT/s PCIe", max_width: "4" })
    === "8.0 GT/s x4 (32.0 GT/s x4)");
  check("placeholder serials", MG.placeholderSerial("01234567890123456789AB") && MG.placeholderSerial("To be filled by O.E.M.")
    && !MG.placeholderSerial("HG3P6200002"));
  check("a card's link at full speed", MG.pcieText({ speed: "16.0 GT/s PCIe", width: "8", max_speed: "16.0 GT/s PCIe", max_width: "8" })
    === "16.0 GT/s x8");
}

group("manager: traffic charts");
{
  check("nice ticks", JSON.stringify(MG.niceTicks(380e6)) === JSON.stringify([0, 1e8, 2e8, 3e8, 4e8])
    && JSON.stringify(MG.niceTicks(9)) === JSON.stringify([0, 2.5, 5, 7.5, 10]) && JSON.stringify(MG.niceTicks(0)) === "[0,1]");
  const tt = MG.timeTicks(1800000000, 1800003600, 660);
  check("time ticks: round, inside, about one per 110 px", tt.length >= 4 && tt.length <= 7 && tt.every((t) => t >= 1800000000 && t <= 1800003600)
    && tt.every((t, i) => i === 0 || t - tt[i - 1] === tt[1] - tt[0]));
  const x = (t) => t, y = (v) => v;
  check("a line breaks at a gap", MG.linePath([[0, 1], [60, 2], [300, 3]], x, y, 90) === "M0.0,1.0L60.0,2.0M300.0,3.0");
  const ps = MG.portSeries([[0, 10, 20, 90, 30], [600, 5, 1, 400, 2], [1200, 7, 8]], { in: "In", out: "Out" });
  check("a port's chart has each slot's mean and its highest reading", JSON.stringify(ps[0].points) === "[[0,10],[600,5],[1200,7]]"
    && JSON.stringify(ps[0].peak) === "[[0,90],[600,400],[1200,7]]" && JSON.stringify(ps[1].peak) === "[[0,30],[600,2],[1200,8]]");
  check("the highest is the one the table names", JSON.stringify(MG.topPeak(ps)) === '{"i":0,"t":600,"v":400}'
    && MG.topPeak([{ points: [[0, 5]] }]) === null && MG.topPeak([{ peak: [[0, 0]] }]) === null);
  // the Traffic page's words
  const T = (lang) => (k) => MI18N[lang][k] || "?" + k;
  const say = (y, w = {}, lang = "zh-TW") => MG.watchText(y, w, T(lang), 86400);
  check("drops with their share", say({ kind: "drops", n: 8638, share: 2.52 }) === `丟了 ${MG.fmtCount(8638)} 個封包(佔這個埠的 2.5%)`, say({ kind: "drops", n: 8638, share: 2.52 }));
  check("a share keeps its size", /0\.12%/.test(say({ kind: "drops", n: 1, share: 0.12 })) && /54%/.test(say({ kind: "drops", n: 1, share: 53.93 })));
  check("a full port names the way", say({ kind: "full", pct: 90, dir: "in", bps: 9e9, t: 1797391800 }).startsWith("收的尖峰用到埠速率的 90%"));
  check("a silent port by its ways", /沒有收到流量/.test(say({ kind: "silent", dirs: ["in"], since: 1797391800, was: 2e6 }))
    && /沒有送出流量.*埠目前沒有連線/.test(say({ kind: "silent", dirs: ["out"], since: 1797391800, was: 2e6 }, { link: 0 }))
    && /沒有收送流量/.test(say({ kind: "silent", dirs: ["in", "out"], since: 1797391800, was: 2e6 }, { link: 1 })));
  for (const lang of ["zh-TW", "en"])
    check(`every reason has words (${lang})`, ["drops", "full", "errors", "silent", "nolink", "unused"].every((kind) => {
      const x = say({ kind, n: 5, share: 1, pct: 90, dir: "out", bps: 1e9, t: 1797391800, dirs: ["in"], since: 1797391800, was: 1e6 }, {}, lang);
      return !/[{}?]|undefined|NaN/.test(x) && MI18N[lang]["tr.why." + kind]; }));
  const chg = (a, b) => MG.changeText(a, b, T("zh-TW"));
  check("a change in words", [chg(135e6, 100e6).text, chg(20e6, 100e6).text, chg(102e6, 100e6).text, chg(240e6, 100e6).text, chg(5e6, 0).text].join(" ") === "+35% −80% 持平 2.4 倍 新增流量",
    [chg(135e6, 100e6).text, chg(20e6, 100e6).text, chg(102e6, 100e6).text, chg(240e6, 100e6).text, chg(5e6, 0).text].join(" "));
  check("nothing to go by is a dash", chg(null, 5).text === "–" && chg(5e6, null).text === "–" && chg(200, 3000).text === "–" && chg(0, 5e6).text === "−100%");
  check("only a big one stands out", chg(240e6, 100e6).big && chg(20e6, 100e6).big && !chg(135e6, 100e6).big && !chg(102e6, 100e6).big);
  check("nearest index", MG.nearestIndex([0, 60, 120], 80) === 1 && MG.nearestIndex([0, 60, 120], 100) === 2
    && MG.nearestIndex([], 5) === -1);
  check("counts", MG.fmtCount(1234) === "1234" && MG.fmtCount(25600) === "25.6K" && MG.fmtCount(3.2e6) === "3.2M");
  check("a 24-hour view a few seconds over a day still reads in hours", /^\d\d:\d\d$/.test(MG.fmtTick(1800000000, 86400 + 540)));
  check("tick labels", /^\d\d:\d\d$/.test(MG.fmtTick(1800000000, 3600)) && /^\d+\/\d+$/.test(MG.fmtTick(1800000000, 604800)));
}

group("manager: the bell");
{
  const T = (lang) => (k) => MI18N[lang][k] || k, zh = T("zh-TW"), kinds = { c2: { zh: "C2 中繼站", en: "Command and control" } };
  const w = (n, lang = "zh-TW") => { const x = MG.noticeWords(n, T(lang), kinds, lang === "en" ? "en" : "zh"); return x.title + " | " + x.detail; };
  const cases = [
    [{ kind: "node.offline", node: "Q16", data: { error: "no answer in time" } }, "Q16 離線 | no answer in time"],
    [{ kind: "node.alert", node: "Q16", text: "x", data: { rule: "in_drops", subject: "P1", value: 3.2, detail: "3200/100000" } }, "Q16: 輸入丟包 P1 | 3.2% · 3200/100000"],
    [{ kind: "node.alert", node: "A", text: "x", data: { rule: "temperature", subject: "CPU", value: 91 } }, "A: 溫度 CPU | 91 °C"],
    [{ kind: "node.alert", node: "A", text: "A: link P4", data: { rule: "odd" } }, "A: link P4 | "],
    [{ kind: "node.alert", node: "A", data: { rule: "certificate", not_before: 1, not_after: 86400 * 400 } }, "A: 憑證 | 已於 1971-02-05 到期,平台仍信任這一張"],
    [{ kind: "host", text: "/ is 97% full" }, "/ is 97% full | "],
    [{ kind: "netflow.scan.ports", subject: "10.0.0.5", data: { dports: 1400, hosts: 2 } }, "10.0.0.5: 埠掃描 | 2 台主機、1,400 個埠"],
    [{ kind: "netflow.server.outbound", subject: "10.0.0.5", data: { flows: 12, dsts: 3, top_dsts: ["1.1.1.1", "8.8.8.8"] } }, "10.0.0.5: 伺服器主動對外 | 12 條連線到 3 個公網位址:1.1.1.1, 8.8.8.8"],
    [{ kind: "netflow.server.newstack", subject: "10.0.0.5", data: { app: "curl", names: [] } }, "10.0.0.5: 伺服器出現新 TLS 堆疊 | curl"],
    [{ kind: "netflow.inbound.repeat", subject: "10.0.0.5", data: { port: 22, hosts: 121, flows: 7264, grew_n: 0 } }, "10.0.0.5: 外部反覆短連線 | 埠 22:24 小時內 121 個位址、7,264 次"],
    [{ kind: "netflow.inbound.repeat", subject: "10.0.0.5", data: { port: 22, hosts: 121, flows: 7264, grew_n: 2 } }, "10.0.0.5: 外部反覆短連線 | 埠 22:121 個位址中有 2 個傳過大量資料,請先查這台主機的登入紀錄"],
    [{ kind: "netflow.new.kind", subject: "10.0.0.5", text: "something new" }, "something new | "],
    [{ kind: "threat.out", subject: "10.0.0.5", data: { what: "bad.example", kind: "c2", level: "high", mal: ["emotet"], count: 3, met: true } }, "10.0.0.5 連往威脅名單上的 bad.example | C2 中繼站 · 等級高 · emotet · 另有 2 項"],
    [{ kind: "threat.out", subject: "10.0.0.5", data: { what: "b.example", kind: "odd", level: "low", mal: [], count: 1 } }, "10.0.0.5 查詢威脅名單上的 b.example | odd · 等級低"],
    [{ kind: "syslog.matched", subject: "10.0.0.5", data: { filter: 10001, name: "黑名單", top: ["1.1.1.1"], entries: 4, blocked: true } }, "10.0.0.5 命中篩選器 F10001 黑名單 | 1.1.1.1 … · 已阻擋"],
    [{ kind: "syslog.matched.many", data: { filter: 10002, hosts: 31, top: ["10.0.0.5"] } }, "篩選器 F10002 今天已有 31 台本地主機命中 | 10.0.0.5"],
    [{ kind: "syslog.line", data: { host: "fw1", app: "kernel", line: "link down" } }, "fw1 · kernel | link down"],
    [{ kind: "syslog.grism", data: { host: "HL1", what: "drops", port: "P3", packets: 40, why: "linkdown" } }, "HL1: P3 輸出丟了 40 個封包(沒有連線) | "],
    [{ kind: "syslog.grism", data: { host: "HL1", what: "flows", v6: true, pct: 95 } }, "HL1: IPv6 流量表已使用 95% | "],
  ];
  cases.push([{ kind: "work.firmware.fail", node: "Q8", data: { why: "no answer" } }, "Q8 韌體更新失敗 | no answer"], [{ kind: "work.firmware", node: "Q8", data: { from: "7.6.1", to: "7.6.2" } }, "Q8 韌體版本變更 | 7.6.1 → 7.6.2"],
    [{ kind: "work.config", node: "Q8", data: { who: "packetx", what: "submit run.xml" } }, "Q8 設定變更(packetx) | submit run.xml"], [{ kind: "work.plugin.fail", data: { plugin: "netflow", why: "apt" } }, "netflow 安裝或刪除失敗 | apt"],
    [{ kind: "work.login.manager", subject: "10.0.0.9", data: { ip: "10.0.0.9", who: "" } }, "平台拒絕了 10.0.0.9 的登入 | "], [{ kind: "work.login.node", node: "Q8", data: { ip: "10.0.0.9", who: "root" } }, "Q8 拒絕了 10.0.0.9 的登入 | 帳號 root"]);
  for (const [n, want] of cases) check(`says: ${want}`, w(n) === want, w(n));
  check("and in English without a hole", cases.every(([n]) => !/[{}]|undefined|NaN|nt\./.test(w(n, "en"))), cases.map(([n]) => w(n, "en")).find((x) => /[{}]|undefined|NaN|nt\./.test(x)));
  const all = () => true, none = () => false, go = (n, r = all) => { const g = MG.noticeGo(n, r); return g.tab + (g.node ? ":" + g.node : "") + (g.hash ? "#" + g.hash + "?" + new URLSearchParams(Object.entries(g.q).filter(([, v]) => v)) : ""); };
  check("bell: short connections from outside lead to 外對內 with the service picked", MG.noticeGo({ source: "behaviour", kind: "netflow.inbound.repeat", subject: "10.0.0.5", data: { service: "svc:10.0.0.5|6|22" } }, all).hash === "inbound"
    && MG.noticeGo({ source: "behaviour", kind: "netflow.inbound.repeat", subject: "10.0.0.5", data: { service: "svc:10.0.0.5|6|22" } }, all).q.svc === "svc:10.0.0.5|6|22");
  check("a node's leads to the node, this host's to its page", go({ source: "node", node_id: 4 }) === "nodes:4" && go({ source: "host" }) === "host");
  check("what the manager did leads to its page, to the event log for an account that has none", [["work.firmware.fail", 15], ["work.backup.fail", 15], ["work.plugin.fail", 15], ["work.login.manager", 15], ["work.firmware.fail", 10], ["work.config", 1]]
    .map(([kind, priv]) => MG.noticeGo({ source: "work", kind, node_id: 3 }, all, priv).tab).join() === "firmware,backups,plugins,audit,events,nodes");
  {
    const ids = MG.NOTICE_GROUPS.flatMap((g) => g.items), py = "/data/grism-manager/grism_manager/notices.py";
    check("what can be ticked: each thing once", new Set(ids).size === ids.length && ids.length > 50);
    if (existsSync(py)) {
      const text = readFileSync(py, "utf8"), list = text.slice(text.indexOf("ITEMS = tuple("), text.indexOf("DEFAULT_ON = "));
      const rules = list.match(/for r in \(([^)]*)\)/)[1].match(/"\w+"/g).map((x) => "alert." + x.slice(1, -1));
      const rest = [...list.replace(/\*\(f"alert[^)]*\)[^)]*\)/, "").matchAll(/"([\w.]+)"/g)].map((m) => m[1]).filter((x) => x.includes(".") || x === "matched");
      const theirs = [...new Set([...rest, ...rules])].sort();
      check("what can be ticked: the page has the manager's own list", JSON.stringify(theirs) === JSON.stringify([...ids].sort()), theirs.filter((x) => !ids.includes(x)).concat(ids.filter((x) => !theirs.includes(x))));
    }
    const g = MG.NOTICE_GROUPS[2], on = (n) => Object.fromEntries(g.items.map((i, k) => [i, k < n]));
    check("a card's own tick", [0, 1, g.items.length].map((n) => MG.noticeGroupState(g, on(n))).join() === "none,some,all");
  }
  check("a behaviour and a threat lead to the host in NetFlow", go({ source: "behaviour", subject: "10.0.0.5" }) === "px:netflow#behaviour?range=24h&host=10.0.0.5" && go({ source: "threat", subject: "10.0.0.5" }) === "px:netflow#threats?range=24h&host=10.0.0.5");
  check("a threat the syslog found leads there", go({ source: "threat", data: { met: false } }, (x) => x === "syslog") === "px:syslog#dns?range=24h");
  check("a filter's hits lead to its records", go({ source: "matched", kind: "syslog.matched", node_id: 2, subject: "10.0.0.5", data: { filter: 7 } }) === "px:syslog#matched?range=24h&filter=2%3A7&source=10.0.0.5"
    && go({ source: "matched", kind: "syslog.matched.many", node_id: 2, subject: "F7", data: { filter: 7 } }) === "px:syslog#matched?range=24h&filter=2%3A7");
  check("a line leads to the lines", go({ source: "syslog", data: { what: "bypass" } }) === "px:syslog#lines?range=24h&q=bypass_active%3D");
  check("with the plugin gone, the event log", ["behaviour", "threat", "matched", "syslog"].every((source) => go({ source, data: {} }, none) === "events"));
  check("a plugin's page opens at the place", MG.pluginSrc("netflow", "zh-TW", "dark", { hash: "behaviour", q: { host: "10.0.0.5", x: "" } }) === "/px/netflow/ui/index.html?lang=zh&theme=dark&host=10.0.0.5#behaviour"
    && MG.pluginSrc("syslog", "en", "light") === "/px/syslog/ui/index.html?lang=en&theme=light"
    && MG.pluginSrc("filterlist", "zh-TW", "light", null, "settings") === "/px/filterlist/ui/index.html?lang=zh&theme=light&in=settings");
  check("the bell's colour and number", JSON.stringify([{ unread: 2, worst: "critical", active_n: 5 }, { unread: 120, worst: "warning" }, { unread: 0, active_n: 3 }, {}, null].map(MG.bellState))
    === JSON.stringify([{ tone: " hot", count: "2" }, { tone: " warm", count: "99+" }, { tone: "", count: "3" }, { tone: "", count: "" }, { tone: "", count: "" }]));
  check("how long ago", [5, 125, 7300, 180000].map((x) => MG.agoText(1e6 - x, zh, 1e6)).join(" ") === "剛剛 2 分鐘前 2 小時前 2 天前");
}

group("a Q16's links to a GRISM-A on the traffic page (2.481.0)");
{
  const P = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => "P" + (a + i)), far = (up, off = []) => Object.fromEntries(P(1, 54).map((p) => [p, [!off.includes(p), up.includes(p), up.includes(p) ? (Number(p.slice(1)) > 48 ? 40000 : 10000) : 0]]));
  const info = (over = {}) => ({ active: true, trunks: [{ port: "0/1", speed: "40000", vlan: 101, ports: P(1, 48), use: P(1, 47), server: "ga1" }], servers: [{ name: "ga1", enable: true, ip: "192.0.2.1" }],
    state: { ports: { "0/1": { link: true, speed: "40G" } }, servers: { ga1: { say: "ok", ports: far(["P1", "P18", "P49"], ["P5"]) } } }, ...over });
  const rows = P(1, 47).map((p, i) => ({ name: "V" + (101 + i), linkStatus: ["P1", "P18"].includes(p) ? 1 : 0, inPps: i === 0 ? 9 : 0, outPps: i === 17 ? 3 : 0 })), of = (l, v) => l.ports.find((p) => p.v === v);
  const [l] = C.gaPanel(info(), rows), n = (x, st) => x.ports.filter((p) => p.state === st).length;
  check("the cage group, its speed, the other end", l.master === "V1" && l.cages.join() === "V0,V1,V2,V3" && l.speedText === "40G" && l.uplink === "P49" && l.link === true && l.ip === "192.0.2.1");
  check("each V port: up, down, off over there, not used", l.ports.length === 48 && n(l, "up") === 2 && n(l, "down") === 44 && of(l, "V105").state === "off" && of(l, "V148").state === "unused" && l.up === 2 && l.used === 47 && l.vports === "V101-V147");
  check("traffic on a port and on the link", of(l, "V101").rx && !of(l, "V101").tx && of(l, "V118").tx && l.rx && l.tx);
  const all = rows.map((r) => ({ ...r, linkStatus: 1 })), with_ = (sv, sw = { link: true }) => C.gaPanel(info({ state: { ports: { "0/1": sw }, servers: { ga1: sv } } }), all)[0];
  check("a GRISM-A that says nothing: the engine's \"up\" is not believed, its traffic is", ["silent", "refused", "off"].every((say) => { const x = with_({ say }); return n(x, "unknown") === 47 && x.up === null && x.uplink === "" && x.say === say && x.rx; }));
  check("the link down: known, and nothing moves on it", (() => { const x = with_({ say: "ok", ports: far(["P1"]) }, { link: false }); return x.link === false && !x.rx && !x.tx && n(x, "up") === 47; })());
  check("a switch that says nothing: not known", C.gaPanel(info({ state: { ports: null, servers: {} } }), rows)[0].link === null);
  check("a pywww before 1.48.83: the table's word, the link not known; not asked is not asked", (() => { const x = C.gaPanel(info({ state: undefined }), rows)[0], y = C.gaPanel(info({ state: undefined, servers: [{ name: "ga1", enable: false }] }), rows)[0]; return x.link === null && x.say === null && n(x, "up") === 2 && y.say === "off" && n(y, "unknown") === 47; })());
  check("the other end only when there is one it can be", C.gaPanel(info({ state: { servers: { ga1: { say: "ok", ports: far(["P49", "P50"]) } } } }), rows)[0].uplink === "");
  check("a port the GRISM-A lacks, a V port the engine lacks", (() => { const f = far(["P1"]); delete f.P2; const x = C.gaPanel(info({ state: { servers: { ga1: { say: "ok", ports: f } } } }), rows.filter((r) => r.name !== "V103"))[0]; return of(x, "V102").state === "unknown" && of(x, "V103").state === "unknown"; })());
  check("no mode, no drawing", C.gaPanel(null, rows).length === 0 && C.gaPanel({ active: false, trunks: info().trunks }, rows).length === 0 && C.gaPanel({ active: true }, rows).length === 0);
  const two = C.gaPanel(info({ trunks: [{ port: "0/13", speed: "100000", vlan: 201, ports: P(1, 5), server: "ga2" }, ...info().trunks] }), rows), draw = (ls) => { const L = C.bondPanelLayout(C.panelLayout("Q16"), ls.map((x) => ({ master: x.master, speed: x.speed, members: x.cages, ga: x }))); return [L, C.gaPanelLayout(L, ls)]; };
  const [L1, G1] = draw([l]), [, G2] = draw(two), inBox = (G) => G.blocks.every((b) => b.y >= 73 && b.x + b.w <= G.width && b.y + b.h <= G.height && b.ports.every((c) => c.x > b.up.x + b.up.w && c.x + c.w < b.x + b.w && c.y > b.y && c.y + c.h < b.y + b.h));
  check("the links in the order of the cages", two.map((x) => x.port).join() === "0/1,0/13" && two[1].speedText === "100G");
  check("under the panel, everything inside its box", G1.blocks.length === 1 && G2.blocks.length === 2 && inBox(G1) && inBox(G2) && G2.blocks[1].y > G2.blocks[0].y + 73 && L1.cages.find((c) => c.ga)?.members.length === 4);
  const seg = (d) => { const o = []; let x = 0, y = 0; for (const [, k, a, b] of d.matchAll(/([MHV]) ([\d.]+)(?: ([\d.]+))?/g)) { const nx = k === "V" ? x : +a, ny = k === "M" ? +b : k === "V" ? +a : y; if (k !== "M") o.push([Math.min(x, nx), Math.min(y, ny), Math.max(x, nx), Math.max(y, ny)]); [x, y] = [nx, ny]; } return o; };
  const v = (...n) => n.map((x) => ({ name: "V" + x })), names = (r) => r.map((x) => x.name.slice(1)).join();
  check("a link's V ports stand where its cages stood", names(C.gaOrder(v(4, 5, 15, 101, 102, 148), [l])) === "101,102,148,4,5,15" && names(C.gaOrder(v(4, 11, 101, 102, 201, 205), two)) === "101,102,4,11,201,205");
  check("no link, the rows as they came", names(C.gaOrder(v(9, 4, 101), [])) === "9,4,101" && names(C.gaOrder(v(9, 4), undefined)) === "9,4");
  const pairs = [["0/1", "0/5"], ["0/1", "0/9"], ["0/1", "0/13"], ["0/5", "0/9"], ["0/5", "0/13"], ["0/9", "0/13"]].map((ps) => draw(C.gaPanel(info({ trunks: ps.map((port) => ({ ...info().trunks[0], port })) }), rows))[1].blocks.map((b) => seg(b.cable)));
  check("no cable crosses another, whichever two cages", pairs.every(([a, b]) => !a.some((s) => b.some((t) => s[0] <= t[2] && t[0] <= s[2] && s[1] <= t[3] && t[1] <= s[3]))));
}
group("manager: the 節點 page, up to four Studios open at once (2.480.0)");
{
  const ids = (s, n) => MG.mwShown(s, n), many = (list, n) => list.reduce((s, id) => MG.mwOpen(s, id, n), MG.mwEmpty()), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const two = many([5, 7], 2);
  check("opened in turn, side by side, the last one is worked in", eq(ids(two, 2), [5, 7]) && two.cur === 7 && eq(ids(two, 1), [7]));
  check("a node is open only once: opening it again shows it", eq(MG.mwOpen(two, 5, 2), { ...two, cur: 5 }));
  const four = many([1, 2, 3, 4], 4);
  check("four at most, each a colour of its own", four.open.length === 4 && MG.mwOpen(four, 9, 4) === four && new Set(four.open.map((o) => o.hue)).size === 4);
  const third = many([1, 2, 3], 2);
  check("with two shown a third takes the place worked in, the other stays put", eq(ids(third, 2), [1, 3]) && third.cur === 3 && third.slots.includes(2));
  const back = MG.mwShow(third, 2, 2);
  check("and picking the one behind takes the same place", eq(ids(back, 2), [1, 2]) && back.cur === 2);
  check("picking one on screen moves nothing", eq(MG.mwShow(third, 1, 2).slots, third.slots));
  const less = MG.mwClose(third, 1, 2);
  check("one behind comes into the place that was closed, the other does not move", eq(ids(less, 2), [2, 3]) && less.cur === 3);
  check("closing the one worked in goes to one on screen", MG.mwClose(two, 7, 2).cur === 5 && MG.mwClose(MG.mwClose(two, 7, 2), 5, 2).cur === null);
  check("a colour that was given back is used again", MG.mwOpen(MG.mwClose(four, 2, 4), 9, 4).open.find((o) => o.id === 9).hue === four.open.find((o) => o.id === 2).hue);
  check("four to two: the one worked in stays on screen", ids(MG.mwFit(four, 2), 2).includes(4) && ids(MG.mwFit({ ...four, cur: 1 }, 2), 2).includes(1));
  check("four picked on the page: in the order of the tabs", eq(MG.mwOrder(MG.mwOpen(third, 4, 2), 4).slots, [1, 2, 3, 4]) && ids(MG.mwOrder({ ...four, cur: 4 }, 2), 2).includes(4));
  let s = MG.mwEmpty(), bad = 0, x = 7;
  const rnd = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; };
  for (let i = 0; i < 20000; i++) {
    const n = [1, 2, 4][rnd(3)], id = 1 + rnd(7), was = s, on = ids(s, n);
    s = [MG.mwOpen, MG.mwClose, MG.mwShow, (v, _, k) => MG.mwOrder(v, k)][rnd(4)](MG.mwFit(s, n), id, n); s = MG.mwFit(s, n);
    const open = s.open.map((o) => o.id), inSlots = s.slots.filter((v) => v != null);
    if (open.length > 4 || new Set(open).size !== open.length || new Set(s.open.map((o) => o.hue)).size !== open.length || !eq([...open].sort(), [...inSlots].sort())
      || (open.length ? !open.includes(s.cur) || !ids(s, n).includes(s.cur) : s.cur !== null) || (n > 1 && ids(s, n).includes(null) && open.length > ids(s, n).filter((v) => v != null).length)) { bad++; if (bad < 3) console.log("  ", JSON.stringify({ was, on, n, id, s })); }
  }
  check("20000 steps at random: one place each, no free place while one waits, the current one on screen", bad === 0);
  check("a reload of the page finds the same ones in the same places", eq(MG.mwRead(JSON.stringify(four)).slots, four.slots) && MG.mwRead(JSON.stringify({ ...four, cur: 2 })).cur === 2);
  check("and believes nothing else", [null, "", "{", "[]", '{"slots":["1",-2,null,{}],"cur":"x"}', '{"slots":7}'].every((v) => MG.mwRead(v).open.length === 0) && MG.mwRead('{"slots":[1,1,2,3,4,5]}').open.length === 3);
  check("a laptop shows one, a wide window two, a wide and high one four", MG.mwRoom(1366, 640) === 1 && MG.mwRoom(1536, 600) === 2 && MG.mwRoom(1920, 900) === 4);
  const pane = (over, w = {}) => ({ document: { getElementById: () => ({ childElementCount: 1 }), querySelector: () => over }, ...w });
  check("what closing a pane would lose", MG.paneLeft(pane({}, { GRISM_UNSAVED: () => false })) === "busy" && MG.paneLeft(pane(null, { GRISM_UNSAVED: () => true })) === "unsaved" && MG.paneLeft(pane(null, { GRISM_UNSAVED: () => false })) === ""
    && MG.paneLeft(pane(null)) === "unknown" && MG.paneLeft({ document: { getElementById: () => null } }) === "" && MG.paneLeft({ get document() { throw new Error("another origin"); } }) === "unknown" && MG.paneLeft(null) === "");
}
group("a Studio beside others (2.480.0)");
{
  const { everySeen, lookOf } = await import("./beside.js"), had = globalThis.document, on = new Set();
  globalThis.document = { hidden: false, addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f) };
  let n = 0; const stop = everySeen(() => { n++; }, 5), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(60); const seen = n; document.hidden = true; on.forEach((f) => f()); const at = n; await wait(60); const hid = n; document.hidden = false; on.forEach((f) => f()); const again = n; stop(); await wait(30);
  check("read again and again while seen, not while hidden, at once when seen again", seen > 2 && hid === at && again === at + 1 && n === again && on.size === 0);
  if (had === undefined) delete globalThis.document; else globalThis.document = had;
  const e = (key, v) => ({ key, newValue: v });
  check("language and theme of another page, and only what is one", JSON.stringify(lookOf(e("p", '{"lang":"en","theme":"dark"}'), "p")) === '{"lang":"en","theme":"dark"}' && lookOf(e("q", '{"lang":"en"}'), "p") === null && lookOf(e("p", "{"), "p") === null
    && lookOf(e("p", null), "p") === null && lookOf(e("p", '{"lang":"xx"}'), "p").lang === null);
  const read = (f) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8"), gs = read("GrismStudio.jsx"), ga = read("grisma/GrismA.jsx");
  // what runs on in a pane nobody sees: only what follows an action under way (a download, a reboot, a switch restart, a capture) and a second hand
  const timers = ["GrismStudio.jsx", "ModulesTab.jsx", "SystemLog.jsx", "SwitchGrisma.jsx", "UiState.jsx"].filter((f) => existsSync(new URL(`./${f}`, import.meta.url))).flatMap((f) => read(f).match(/setInterval\(.{0,14}/g) || []);
  check("every reading that is only shown goes through everySeen", JSON.stringify(timers) === JSON.stringify(["setInterval gets wrong", "setInterval(poll, 1000);", "setInterval(ping, 2000);", "setInterval(tick, 1000);", "setInterval(() => setSwWai", "setInterval(() => { listFi"].filter((x) => x.includes("("))) || (console.log("  ", timers), false));
  const gaTimers = (read("grisma/GrismA.jsx").match(/\n {2}useInterval\([^,\n]*/g) || []).map((x) => x.trim().slice(12));
  check("GRISM-A's too: what runs on is a countdown, a change waiting to be kept, a restart, an update", gaTimers.join("|") === "() => setNow(Date.now() / 1000)|net.load|load|step|async () => {" || (console.log("  ", JSON.stringify(gaTimers)), false));
  check("both Studios say what is unsaved and take the look of the others", [gs, ga].every((x) => /\n {2}useUnsaved\(/.test(x) && /\n {2}useSharedLook\(PREFS_KEY, setLang, setTheme\)/.test(x)));
}
group("manager: every word in both languages");
{
  const src = ["Manager", "Notices", "Workspace"].map((f) => readFileSync(new URL(`./manager/${f}.jsx`, import.meta.url), "utf8")).join("\n");
  const keys = new Set([...src.matchAll(/\bt\("([a-zA-Z0-9_.]+)"\)/g)].map((m) => m[1]));
  // keys made up at run time: a prefix and the values it is completed with
  const dyn = { "tab.": ["nodes", "events", "accounts", "audit", "settings"], "role.": ["view", "operator", "config", "admin"],
    "st.": MG.NODE_STATUSES, "sev.": ["info", "warning", "critical"], "pw.prob.": ["length", "classes", "name"],
    "add.prob.": ["name", "nameLong", "address", "addressBad", "port", "username", "password", "managerAddress"],
    "add.err.": ["unreachable", "cert", "login", "not_admin", "old_firmware", "http", "bad_answer", "auth"],
    "acc.levelHint.": ["view", "operator", "config", "admin"], "st.maint.": ["firmware"], "job.": ["firmware", "backup"],
    "jst.": ["running", "done", "failed", "cancelled", "interrupted", "pending", "skipped"],
    "stage.": ["check", "upload", "apply", "restart", "backup", "download"],
    "nt.src.": ["node", "host", "behaviour", "threat", "matched", "syslog", "work", "bypass"], "nt.sev.": ["critical", "warning", "info"],
    "nt.set.threat.": ["high", "medium", "low"], "nt.set.syslog.": ["error", "warning"], "": MG.NOTICE_GROUPS.flatMap((g) => [`nt.grp.${g.id}`, `nt.grp.${g.id}.note`, ...(g.needs ? [`nt.need.${g.id}`] : []), ...g.items.map(MG.noticeItemKey)]),
    "bp.s.": ["off", "wait", "up", "miss", "down", "local"], "bp.d.": ["off", "wait", "up", "miss", "down", "local"], "bp.r.": ["going", "done", "same", "failed", "left"], "bp.n.": ["iface", "address", "target", "numbers", "timeout", "rows"],
    "bp.y.": [...readFileSync(new URL("./manager/mgr-core.js", import.meta.url), "utf8").matchAll(/"bp\.y\.(\w+)"/g)].map((m) => m[1]), "bp.": ["interval", "timeout", "misses", "answers"],
    "nt.w.": ["bp.down", "bp.fail", "bp.gone", "bp.local", "bp.lacks", "firmware.fail", "backup.fail", "restore.fail", "plugin.fail", "online", "firmware", "config", "engine", "login.node", "login.manager", "who"], "nt.node.": ["offline", "cert", "auth", "error"], "nt.ti.": ["high", "medium", "low"],
    "nt.r.": ["cpu", "memory", "disk", "temperature", "fan", "grism_zombie", "service_down", "in_drops", "list_load", "rx_queue", "mec_table", "psu", "link_down", "out_drops", "port_errors", "optics", "flow_table", "icmp", "certificate"],
    "nt.b.": ["scan.ports", "scan.hosts", "scan.target", "flood.flows", "flood.target", "flood.syn", "flood.pkts", "server.outbound", "server.newstack", "client.direct", "inbound.repeat"].flatMap((k) => [k, k + ".d"]).concat("inbound.repeat.grew"),
    "mw.": ["one", "two", "four", "close", "reload", "ask.close", "ask.reload", "left.unsaved", "left.busy", "left.unknown", "has.unsaved", "has.busy", "has.unknown"], "nt.g.": ["flows", "flows6", "drops", "bypass", "msg", "why.linkdown", "why.outofmem", "why.pkofail"] };
  for (const [p, vals] of Object.entries(dyn)) vals.forEach((v) => keys.add(p + v));
  const missEn = [...keys].filter((k) => !(k in MI18N.en)), missZh = [...keys].filter((k) => !(k in MI18N["zh-TW"]));
  if (missEn.length || missZh.length) console.log("  missing en:", missEn.join(" "), "| zh-TW:", missZh.join(" "));
  check("every key the pages use is in English and in Chinese", keys.size > 100 && !missEn.length && !missZh.length);
  const extra = Object.keys(MI18N.en).filter((k) => !(k in MI18N["zh-TW"])).concat(Object.keys(MI18N["zh-TW"]).filter((k) => !(k in MI18N.en)));
  check("the two dictionaries hold the same keys", extra.length === 0);
  // every link to a node's Studio stands behind canOpenStudio (a disabled button otherwise)
  const at = src.indexOf("function StudioLinks("), one = src.slice(at, src.indexOf("\n}", at)), addr = (x) => (x.match(/\/grism-studio\//g) || []).length;
  check("every Open Studio link is behind canOpenStudio, in one place", at > 0 && addr(one) === 1 && one.indexOf("if (!M.canOpenStudio(n)) return") < one.indexOf("/grism-studio/")
    && addr(src.replace(/\/\*[\s\S]*?\*\//g, "")) === 2 && /\{up \? <iframe [^\n]*\/grism-studio\//.test(src) && src.includes("if (can && wake) setUp(true)"));
}

/* ---------- lint (catches what the suite cannot) ---------- */
group("lint");
{
  // A reference to a name that doesn't exist throws at render and blanks the whole
  // page — invisible to unit tests, so the linter checks for it here.
  const { execFileSync } = await import("node:child_process");
  let out = "", failed = false;
  try {
    execFileSync("npx", ["eslint", "GrismStudio.jsx", "grism-core.js", "i18n.js", "test.js", "api-base.js", "api-path.js", "main.jsx",
      "manager/Manager.jsx", "manager/Bypass.jsx", "manager/mgr-core.js", "manager/manager-i18n.js", "manager/main.jsx",
      "grisma/GrismA.jsx", "grisma/grisma-core.js", "grisma/grisma-i18n.js", "grisma/main.jsx"],
      { cwd: new URL(".", import.meta.url).pathname, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) { failed = true; out = String(e.stdout || "") + String(e.stderr || ""); }
  if (failed) console.log(out.split("\n").filter((l) => l.trim()).slice(0, 12).join("\n"));
  check("no undefined references or duplicate keys", !failed);
}

/* ---------- overview: the chains as an ordered rules table ---------- */
group("rules table (docRules)");
{
  const en = makeT("en");
  // the shape of .189's tunnel chain: a bypass state filter at the root, a notmatch ladder, an unset side
  const d = C.normalizeDoc(C.parseRun(`<run>
    <filter id="1" name="is GRE"><or><find name="gre" relation="==" content=""/></or></filter>
    <filter id="2" name="vlan 921"><or><find name="vlan.id" relation="==" content="921"/></or></filter>
    <filter id="3" name="in l2gre table"><or><find name="dstmac.in.l2gre.mapping.table" relation="==" content=""/></or></filter>
    <filter id="5" name="vlan 721/731"><or><find name="vlan.id" relation="==" content="721"/><find name="vlan.id" relation="==" content="731"/></or></filter>
    <filter id="10" name="link down"><or><find name="grism.port.linkdown" relation="==" content="P1"/></or></filter>
    <filter id="100" name="unused"><or><find name="ip.addr" relation="==" content="8.8.8.8"/></or></filter>
    <filter id="10001" name="block ip" blockifempty="yes"><or></or></filter>
    <output id="11"><port>P1</port><stripping>gre</stripping><tagging>l2gre</tagging><Q type="replace">921</Q></output>
    <output id="12"><port>P1</port><stripping>gre</stripping></output>
    <output id="13"><port>P1</port><tagging>l2gre</tagging></output>
    <chain><in>P1</in><fid alt="link up">!F10</fid><next><fid>F10001</fid><out>0</out><next type="notmatch"><fid>F1</fid>
      <next><fid>F2</fid><next><fid alt="peer">F3</fid><out>O11</out><next type="notmatch"><out>O12</out></next></next></next>
      <next type="notmatch"><fid>F5</fid><out>O13</out></next></next></next></chain>
    <chain><in>P2</in><fid>!F10</fid><out>P2</out></chain>
    <chain><in>P2</in><out>P3,P4</out></chain>
  </run>`).doc);
  const r = C.docRules(d, { t: en });
  check("one table per chain, chains on the same port apart (2.455.0)", r.groups.map((g) => g.ingress).join() === "P1,P2,P2" && r.groups.map((g) => g.key).join() === "P1#1,P2#1,P2#2" && r.shared);
  check("each table counts its own rows from 1", r.groups.every((g) => g.rows.every((x, i) => x.n === i + 1)));
  check("nothing is said of shared ports where there is none", !C.docRules({ ...d, chains: d.chains.slice(0, 2) }, { t: en }).shared);
  const p1 = r.groups[0].rows;
  check("every root-to-leaf path is a row, match side first", p1.length === 7 && r.rows === 10);
  const conds = (row) => row.conds.map((s) => s.fids).join(" ");
  check("row 1: the positive conditions only, the drop", conds(p1[0]) === "!F10 F10001" && p1[0].acts.length === 1 && p1[0].acts[0].kind === "drop");
  check("row 1 is tagged state (F10) and list (an empty blocking filter)", p1[0].tags.includes("state") && p1[0].tags.includes("list") && !p1[0].tags.includes("unreachable"));
  check("row 2: the deepest match, its output resolved with the port and the modifiers",
    conds(p1[1]) === "!F10 F1 F2 F3" && p1[1].acts[0].kind === "out" && p1[1].acts[0].port === "P1" && p1[1].acts[0].mods.length === 3 && p1[1].note === "peer");
  check("the notmatch side drops the failed condition and keeps the rest", conds(p1[2]) === "!F10 F1 F2" && p1[2].acts[0].id === "O12" && p1[2].implied.map((s) => s.fids).join(" ") === "F10001 F3");
  check("an unset side is a row with no action", conds(p1[3]) === "!F10 F1" && p1[3].acts.length === 0);
  check("the ladder's other arm", conds(p1[4]) === "!F10 F5" && p1[4].acts[0].id === "O13");
  check("the root's notmatch is the last row, with no condition left", p1[6].conds.length === 0 && p1[6].acts.length === 0 && p1[6].tags.length === 0);
  check("a state filter alone makes nothing unreachable here", p1.every((x) => !x.unreachable));
  const p2 = r.groups[1].rows, p3 = r.groups[2].rows;
  check("a plain forward is one row; a two-port out is a duplicate", p2.length === 2 && p3.length === 1 && p3[0].acts[0].kind === "ports" && p3[0].acts[0].mode === "duplicate" && p3[0].acts[0].ports.join() === "P3,P4" && p3[0].chain === 3);
  check("filters no chain names are listed", r.unusedFilters.length === 1 && r.unusedFilters[0].id === "F100");
  check("each table and row knows its chain's cid", r.groups.every((g, i) => g.cid === d.chains[i].cid && g.rows.every((x) => x.cid === g.cid)));
  // the step's note typed in the chain editor is the <fid>'s alt: it round-trips and the table shows it
  {
    const d2 = JSON.parse(JSON.stringify(d));
    d2.chains[1].tree.fidAlt = "link up on P1";
    const xml2 = C.serializeRun(d2);
    check("a step's note is written as the fid's alt", /<fid alt="link up on P1">!F10<\/fid>/.test(xml2));
    const back = C.docRules(C.normalizeDoc(C.parseRun(xml2).doc), { t: en }).groups[1].rows[0];
    check("and read back as the row's note", back.note === "link up on P1" && back.noteSrc?.kind === "alt");
    check("the i18n keys of the step note field exist in both languages", ["ch.stepNote", "ch.stepNotePh", "ch.stepNoteTip"].every((k) => I18N.en[k] && I18N["zh-TW"][k]));
  }

  // the user's UG<->CS / PA sandwich (2026-12-02): a 10-deep notmatch ladder over four heartbeats,
  // lists kept in other files, a VLAN put on at ingress, load balance by dip
  const ug = C.normalizeDoc(C.parseRun(`<run>
    <filter id="3" alt="lacp_or_arp"><or><find name="eth.type" content="34825" relation="=="/><find name="ip.proto" content="112" relation="=="/><find name="arp" content="" relation="=="/></or></filter>
    <filter id="301" alt="pa1_10gdown"><or><find name="heartbeat.target.miss.id" content="1" relation="=="/></or></filter>
    <filter id="302" alt="pa1_1gdown"><or><find name="heartbeat.target.miss.id" content="2" relation="=="/></or></filter>
    <filter id="303" alt="pa2_10gdown"><or><find name="heartbeat.target.miss.id" content="3" relation="=="/></or></filter>
    <filter id="304" alt="pa2_1gdown"><or><find name="heartbeat.target.miss.id" content="4" relation="=="/></or></filter>
    <action id="1" type="input-packet-process"><port>V101</port><Q>2721</Q></action>
    <output id="102"><port>V102</port><stripping>vlan</stripping></output>
    <chain><in>V101</in><fid>F20001</fid><out>O102</out>
      <next type="notmatch"><fid>F10001,F10002</fid><out>0</out>
      <next type="notmatch"><fid>F3</fid><out>O102</out>
      <next type="notmatch"><fid type="and">F301,F302,F303,F304</fid><next><fid>F1000</fid><out>O102</out></next>
      <next type="notmatch"><fid type="and">!F301,!F303</fid><out type="loadBalance" lbtype="dip">V113,V213</out>
      <next type="notmatch"><fid>!F301</fid><out>V113</out>
      <next type="notmatch"><fid>!F303</fid><out>V213</out>
      <next type="notmatch"><fid type="and">!F302,!F304</fid><out type="loadBalance" lbtype="dip">V115,V215</out>
      <next type="notmatch"><fid>!F302</fid><out>V115</out>
      <next type="notmatch"><fid>!F304</fid><out>V215</out>
      <next type="notmatch"><out>O102</out></next></next></next></next></next></next></next></next></next></next></chain>
  </run>`).doc);
  const u = C.docRules(ug, { t: en, deviceFilters: [{ id: 1000, refs: 1 }] });
  const v = u.groups[0].rows;
  check("the ladder is twelve rows", u.groups.length === 1 && v.length === 12);
  check("the ingress action is the table's pre-processing", u.groups[0].pre.length === 1 && u.groups[0].pre[0].k === "Q" && u.groups[0].pre[0].val === "2721");
  check("row 1: a list the device holds, to the far side with the VLAN stripped", conds(v[0]) === "F20001" && v[0].tags.includes("list") && v[0].acts[0].kind === "out" && v[0].acts[0].port === "V102" && /vlan/i.test(v[0].acts[0].mods.join()));
  check("row 4: all four down and the bypass list (known to the device, so not missing)", conds(v[3]) === "F301,F302,F303,F304 F1000" && v[3].tags.includes("state") && v[3].tags.includes("list") && !v[3].tags.includes("missing"));
  check("row 5: all four down, nothing else -> not forwarded", conds(v[4]) === "F301,F302,F303,F304" && v[4].acts.length === 0);
  check("row 6: both 10G up -> load balance by dip", conds(v[5]) === "!F301,!F303" && v[5].acts[0].kind === "ports" && v[5].acts[0].mode === "loadBalance" && v[5].acts[0].lb === "dip" && v[5].acts[0].ports.join() === "V113,V213");
  check("the last row, the fall-through pass, is unreachable: it needs every heartbeat both missed and not",
    v[11].conds.length === 0 && v[11].unreachable && v[11].tags.includes("unreachable") && v.slice(0, 11).every((x) => !x.unreachable));
  check("the heartbeat rows are tagged state, the list and protocol rows above them are not",
    v.slice(3, 11).every((x) => x.tags.includes("state")) && v.slice(0, 3).every((x) => !x.tags.includes("state")));
  check("the i18n keys the table uses exist in both languages", ["ov.rules", "ov.rulesNote", "ov.rest", "ov.actNone", "ov.tag.unreachable", "ov.preVlan", "ov.rulesShared", "ov.unusedFilters", "ov.expandAll", "ov.collapseAll"]
    .every((k) => I18N.en[k] && I18N["zh-TW"][k]));

  // the notes: a fid's alt, else the comment beside it (the hand-written files' only labels),
  // the chain's own leading comment as the table's name; "不是的話" says nothing
  const cm = C.normalizeDoc(C.parseRun(`<run>
    <filter id="3" alt="lacp_or_arp"><or><find name="arp" content="" relation="=="/></or></filter>
    <output id="102"><port>V102</port><stripping>vlan</stripping></output>
    <!--   packets from V101 (Left UG_1)   -->
    <chain><in>V101</in><fid>F20001</fid><!--  如果白名單就直接送到Left CS_1  --><out>O102</out>
      <next type="notmatch"><!--  不是的話  --><fid>F10001,F10002</fid><!--  如果IP/DNS黑名單的話就直接丟掉  --><out>0</out>
      <next type="notmatch"><!--  不是的話  --><fid alt="slow protocols">F3</fid><!--  如果是LACP,ARP或VRRP  --><out>O102</out>
      <next type="notmatch"><!--  不是的話  --><fid type="and">F301,F302</fid><!--  如果PA都掛掉  --><next><fid>F1000</fid><out>O102</out></next>
      <next type="notmatch"><!--  不是的話  --><out>O102</out></next></next></next></next></chain>
  </run>`).doc);
  const cr = C.docRules(cm, { t: en }).groups[0];
  check("the chain's leading comment names the table", cr.desc === "packets from V101 (Left UG_1)");
  check("the comment after a fid is its row's note", cr.rows[0].note === "如果白名單就直接送到Left CS_1" && cr.rows[1].note === "如果IP/DNS黑名單的話就直接丟掉");
  check("a fid's alt wins over its comment", cr.rows[2].note === "slow protocols");
  check("a step without a note inherits the one above it", cr.rows[3].conds.length === 2 && cr.rows[3].note === "如果PA都掛掉");
  check("'不是的話' is no note: the fall-through row has none", cr.rows[cr.rows.length - 1].conds.length === 0 && cr.rows[cr.rows.length - 1].note === "");
  check("each note says where it came from: a comment, an alt, an inherited one",
    cr.rows[0].noteSrc?.kind === "comment" && cr.rows[0].noteSrc.fids === "F20001" && !cr.rows[0].noteSrc.inherited &&
    cr.rows[2].noteSrc?.kind === "alt" && cr.rows[2].noteSrc.fids === "F3" &&
    cr.rows[3].noteSrc?.kind === "comment" && cr.rows[3].noteSrc.fids === "F301,F302" && cr.rows[3].noteSrc.inherited === true &&
    ["ov.noteSrcTip", "ov.noteFromAlt", "ov.noteFromComment", "ov.noteFromOut", "ov.noteInherited", "ov.noteNone"].every((k) => I18N.en[k] && I18N["zh-TW"][k]));
  check("the parse leaves a chain without comments as it was", !("fidNote" in d.chains[0].tree) && !("note" in d.chains[2].tree));
}

/* ---------- Xtunnel interfaces: ifcfgs role ft.. (2.356.0) ---------- */
group("Xtunnel interfaces");
{
  const xml = `<configSet><ifcfgs>
    <find role="management"><enable>True</enable><ip>192.168.1.160</ip><name>M0</name><eth>eth0</eth><netmask>255.255.255.0</netmask><gateway>192.168.1.1</gateway></find>
    <find role="ft"><gateway></gateway><enable>True</enable><ip>192.168.1.161</ip><name>P8</name><netmask>255.255.255.0</netmask></find>
    <find role="ft1"><gateway></gateway><ip></ip><enable>False</enable><name>P2</name><netmask>255.255.255.0</netmask></find>
  </ifcfgs></configSet>`;
  const rows = C.parseXtunnelIfaces(xml);
  check("the ft roles are read, the management ones are not", rows.length === 2 && rows[0].role === "ft" && rows[0].fields.ip === "192.168.1.161" && rows[0].fields.name === "P8" && rows[1].role === "ft1" && rows[1].fields.enable === "False", JSON.stringify(rows));
  check("no ft role, no rows", C.parseXtunnelIfaces("<configSet><ifcfgs><find role=\"management\"><ip>1.1.1.1</ip></find></ifcfgs></configSet>").length === 0);
  check("a disabled row with no address is fine; an enabled one needs a port and an address", C.xtunnelProblems(rows[1]).length === 0
    && C.xtunnelProblems({ role: "ft1", fields: { ...rows[1].fields, enable: "True" } }).includes("set.xtNoIp")
    && C.xtunnelProblems({ role: "ft", fields: { ...rows[0].fields, name: "" } }).includes("set.xtNoPort"));
  check("bad addresses are named", C.xtunnelProblems({ role: "ft", fields: { ...rows[0].fields, ip: "192.168.1.300", netmask: "x", gateway: "1.2.3" } }).join() === "set.xtBadIp,set.xtBadMask,set.xtBadGw");
  const cs = C.buildXtunnelConfigSet([{ role: "ft", fields: { ...rows[0].fields, ip: "192.168.1.231" } }, rows[1]]);
  check("one <find> per row as the 6.5 console sent them; no empty address; an empty gateway is sent", cs.includes('<find role="ft"><enable>true</enable><name>P8</name><ip>192.168.1.231</ip><netmask>255.255.255.0</netmask><gateway></gateway></find>')
    && cs.includes('<find role="ft1"><enable>false</enable><name>P2</name><netmask>255.255.255.0</netmask><gateway></gateway></find>') && /^<configSet reboot="no">/.test(cs), cs);
  check("the i18n keys exist in both languages", ["set.xtTitle", "set.xtNote", "set.xtRow", "set.xtPort", "set.xtNoPort", "set.xtNoIp", "set.xtBadIp", "set.xtBadMask", "set.xtBadGw", "set.xtunnelTitle", "set.xtunnelBody"].every((k) => I18N.en[k] && I18N["zh-TW"][k]));
}

/* ---------- comments inside filters and chains survive the editor (2.354.0) ---------- */
group("comments inside filters and chains");
{
  const src = `<run>
  <filter id="20001" name="ip.addr allow list" sessionBase="no" blockifempty="yes">
    <!-- the allow list -->
    <or>
      <!--  Internal IP  -->
      <find name="ip.addr" relation="==" content="10.0.0.1" />
      <find name="ip.addr" relation="==" content="10.0.0.2" />
      <!--  20231125 bitdefender relay server bypass  -->
      <find name="ip.addr" relation="==" content="10.0.0.3" />
      <!-- the end of the list -->
    </or>
    <!-- below the tree -->
  </filter>
  <filter id="10001" name="ip.addr block list" sessionBase="no" blockifempty="yes">
    <or>
      <!--  nothing yet  -->
    </or>
  </filter>
  <chain>
    <!--  juniper switch forward all except 443/tcp  -->
    <in>V141</in>
    <!--  the first test  -->
    <fid>F20001</fid>
    <!--  如果白名單就直接送到Left CS_1  -->
    <out>O102</out>
    <!--  before the notmatch side  -->
    <next type="notmatch">
      <!--  不是的話  -->
      <out>0</out>
      <!--  after the drop  -->
    </next>
    <!--  the chain's end  -->
  </chain>
</run>`;
  const { doc: d } = C.parseRun(src);
  const f = d.filters[0];
  check("a comment rides on the condition below it", f.root.children[0]._comments?.[0] === "  Internal IP  " && !f.root.children[1]._comments
    && f.root.children[2]._comments?.[0] === "  20231125 bitdefender relay server bypass  ", JSON.stringify(f.root.children.map((c) => c._comments)));
  check("a group keeps the comments after its last condition, and an empty group its own", f.root._tail?.[0] === " the end of the list " && d.filters[1].root._tail?.[0] === "  nothing yet  ");
  check("comments inside <filter> around its tree are kept", f._head?.[0] === " the allow list " && f._foot?.[0] === " below the tree ");
  const ch = d.chains[0], t = ch.tree;
  check("a chain keeps the comment above its <in> and every comment of its steps by position",
    ch._cHead?.[0] === "  juniper switch forward all except 443/tcp  " && t._cBefore?.[0] === "  the first test  " && t._cMatch?.[0] === "  如果白名單就直接送到Left CS_1  "
    && t._cNot?.[0] === "  before the notmatch side  " && t._cEnd?.[0] === "  the chain's end  "
    && t.notmatch._cBefore?.[0] === "  不是的話  " && t.notmatch._cEnd?.[0] === "  after the drop  ", JSON.stringify({ h: ch._cHead, t }));
  check("the table's notes read as before", t.fidNote === "如果白名單就直接送到Left CS_1" && t.notmatch.note === "不是的話");
  const out = C.serializeRun(d);
  const cm = (x) => (x.match(/<!--[\s\S]*?-->/g) || []);
  check("every comment is written back", cm(out).length === cm(src).length, `${cm(out).length} of ${cm(src).length}`);
  check("written where it stood", /<!--  Internal IP  -->\n\s*<find name="ip.addr" relation="==" content="10.0.0.1" \/>/.test(out)
    && /<!--  20231125 bitdefender relay server bypass  -->\n\s*<find [^>]*content="10.0.0.3"/.test(out)
    && /content="10.0.0.3" \/>\n\s*<!-- the end of the list -->\n\s*<\/or>/.test(out)
    && /<filter id="20001"[^>]*>\n\s*<!-- the allow list -->\n\s*<or>/.test(out) && /<\/or>\n\s*<!-- below the tree -->\n\s*<\/filter>/.test(out)
    && /<chain>\n\s*<!--  juniper switch[^\n]*-->\n\s*<in>V141<\/in>\n\s*<!--  the first test  -->\n\s*<fid>F20001<\/fid>\n\s*<!--  如果白名單[^\n]*-->\n\s*<out>O102<\/out>/.test(out)
    && /<!--  before the notmatch side  -->\n\s*<next type="notmatch">\n\s*<!--  不是的話  -->\n\s*<out>0<\/out>\n\s*<!--  after the drop  -->\n\s*<\/next>\n\s*<!--  the chain's end  -->\n\s*<\/chain>/.test(out), out);
  check("the round trip is stable", C.serializeRun(C.parseRun(out).doc) === out);
  // edits: a changed value keeps its label, a removed condition takes its own along
  const id3 = f.root.children[2].id;
  const r1 = C.tUpdate(f.root, id3, (n) => ({ ...n, val: "10.0.0.33" }));
  check("an edited condition keeps its comment", r1.children[2]._comments?.[0] === "  20231125 bitdefender relay server bypass  " && r1.children[2].val === "10.0.0.33");
  const r2 = C.tRemove(f.root, f.root.children[0].id);
  const x2 = C.serializeFilter({ ...f, root: r2 });
  check("a removed condition takes its comment with it, the others stay", !x2.includes("Internal IP") && x2.includes("bitdefender") && x2.includes("the end of the list"), x2);
  // a side taken out takes the comment above it; the step and the other side keep theirs
  const t2 = C.setSide(t, t.id, "notmatch", C.mkUnset());
  const x3 = C.serializeChain({ ...ch, tree: t2 });
  check("a side taken out takes the comment above it along", !x3.includes("before the notmatch side") && !x3.includes("不是的話") && x3.includes("如果白名單") && x3.includes("the chain's end"), x3);
  // a document without comments is written exactly as before
  const plain = `<run><filter id="1" name="a" sessionBase="no"><or><find name="ip.src" relation="==" content="1.1.1.1"/></or></filter><chain><in>P0</in><fid>F1</fid><out>P1</out><next type="notmatch"><out>0</out></next></chain></run>`;
  const px = C.serializeRun(C.parseRun(plain).doc);
  check("no comment, no change in the output", px === `<run>
  <filter id="1" name="a" sessionBase="no">
    <or>
      <find name="ip.src" relation="==" content="1.1.1.1" />
    </or>
  </filter>
  <chain>
    <in>P0</in>
    <fid>F1</fid>
    <out>P1</out>
    <next type="notmatch">
      <out>0</out>
    </next>
  </chain>
</run>`, px);
}

/* ---------- the ACL module's tables (AclModule.jsx helpers; pywww modules.py AclModule renders them) ---------- */
group("ACL module tables");
{
  const f = C.aclFormFromParams({ name: " ACL ", tables: [
    { in: "P0,P1", name: "uplink", rules: [{ conds: [{ fids: "f2", op: "OR", alt: "vlan921" }, { fids: "F1", op: "and" }], out: "O1" }, { conds: [{ fids: "F1,!F2", op: "and" }], out: "0", note: "" }] },
    { in: "P2", rules: [{ conds: [], out: "P3", note: "the rest" }] },
    { in: "P4" },
  ] });
  check("the form keeps the tables and closes each with a default row", f.name === "ACL" && f.tables.length === 3
    && f.tables[0].rules.length === 3 && f.tables[0].rules[2].conds.length === 0 && f.tables[0].rules[2].out === ""
    && f.tables[1].rules.length === 1 && f.tables[1].rules[0].out === "P3" && f.tables[2].rules.length === 1);
  check("the groups are normalised (op lower-case, strings trimmed)", f.tables[0].rules[0].conds[0].op === "or" && f.tables[0].rules[0].conds[1].op === "and" && f.tables[0].rules[0].conds[0].fids === "f2");
  check("a row's note is its last step's alt, a default row's its own", C.aclRowNote(f.tables[0].rules[0]) === "" && C.aclRowNote({ conds: [{ fids: "F1", op: "or", alt: "x" }], out: "", note: "y" }) === "x"
    && C.aclRowNote(f.tables[1].rules[0]) === "the rest");
  const r1 = C.aclSetRowNote(f.tables[0].rules[0], "listed");
  check("setting the note writes the last step's alt", r1.conds[1].alt === "listed" && r1.conds[0].alt === "vlan921" && r1.note === "");
  const r2 = C.aclSetRowNote(f.tables[1].rules[0], "all else");
  check("and a default row's own note", r2.note === "all else" && r2.conds.length === 0);
  check("tokens: negation and case", JSON.stringify(C.aclTokens(" !f2, F1 ,")) === JSON.stringify([{ tok: "F2", neg: true }, { tok: "F1", neg: false }]) && C.aclJoin(C.aclTokens("!f2,F1")) === "!F2,F1");
  const tr = makeT("en");
  check("a complete form has nothing missing", C.aclMissing(f, tr).length === 0, JSON.stringify(C.aclMissing(f, tr)));
  const bad = C.aclFormFromParams({ tables: [{ in: "", rules: [{ conds: [{ fids: "", op: "or" }], out: "P1" }, { conds: [{ fids: "G7", op: "or" }], out: "" }] }] });
  const miss = C.aclMissing(bad, tr);
  check("an empty ingress and a non-filter token are named, an empty group is not (it is no condition)", miss.length === 2 && /no ingress/.test(miss[0]) && /not a filter reference/.test(miss[1]), JSON.stringify(miss));
  const empties = C.aclFormFromParams({ tables: [{ in: "P1", rules: [...Array(14)].map(() => ({ conds: [{ fids: "", op: "or" }], out: "" })).concat([{ conds: [], out: "P2" }]) }] });
  check("fourteen rows with an empty group miss nothing", C.aclMissing(empties, tr).length === 0, JSON.stringify(C.aclMissing(empties, tr)));
  const many = C.aclFormFromParams({ tables: [{ in: "P1", rules: [...Array(14)].map(() => ({ conds: [{ fids: "G1", op: "or" }], out: "" })).concat([{ conds: [], out: "P2" }]) }] });
  const missMany = C.aclMissing(many, tr);
  check("fourteen bad rows are one line with a range", missMany.length === 1 && /rows 1–14: /.test(missMany[0]), JSON.stringify(missMany));
  // what is sent: an empty group is left out, the note it carried kept (2.370.0)
  const sent = C.aclParams({ name: "", tables: [{ in: "P1", rules: [
    { conds: [{ fids: "", op: "or", alt: "everything" }], out: "P2", attrs: {}, note: "" },
    { conds: [{ fids: "F1", op: "or", alt: "keep" }, { fids: "", op: "or", alt: "" }], out: "P3", attrs: {}, note: "" },
    { conds: [{ fids: "F1", op: "or", alt: "" }, { fids: " ", op: "and", alt: "last" }], out: "P4", attrs: {}, note: "" },
    { conds: [{ fids: "F2", op: "or", alt: "" }], out: "P5", attrs: {}, note: "" }, C.aclDefaultRow()] }] }).tables[0].rules;
  check("aclParams: an all-empty row has no condition and keeps its note", sent[0].conds.length === 0 && sent[0].note === "everything" && C.aclRowNote(sent[0]) === "everything", JSON.stringify(sent[0]));
  check("aclParams: an empty group beside a filter goes, the filter's alt kept", sent[1].conds.length === 1 && sent[1].conds[0].alt === "keep", JSON.stringify(sent[1]));
  check("aclParams: an empty last group's alt moves to the group before it", sent[2].conds.length === 1 && sent[2].conds[0].alt === "last", JSON.stringify(sent[2]));
  check("aclParams: rows without an empty group are the same objects", sent[3].conds[0].fids === "F2" && sent.length === 5);
  const twoNoIn = C.aclMissing(C.aclFormFromParams({ tables: [{ in: "", rules: [{ conds: [], out: "P1" }] }, { in: "", rules: [{ conds: [], out: "P1" }] }] }), tr);
  check("tables with no ingress are said once, with their count", twoNoIn.length === 1 && /^2 tables have no ingress/.test(twoNoIn[0]), JSON.stringify(twoNoIn));
  check("a table goes by its ingress in the missing list", /^ingress P1 rows 1–14: /.test(missMany[0]), missMany[0]);
  check("device messages name tables by ingress", C.aclNameTables("表 1 第 3 列: x; 表 2(V9):第 4 列永遠不會到達", [{ in: "P1" }, { in: "V9" }], "zh-TW") === "入口 P1 第 3 列: x; 入口 V9:第 4 列永遠不會到達"
    && C.aclNameTables("table 2 row 1: y", [{ in: "P1" }, { in: "" }], "en") === "the table with no ingress row 1: y" && C.aclNameTables("table 1 ingress: z", [{ in: "V1" }], "en") === "ingress V1: z");
  check("row ranges: runs of three or more", C.aclRanges([1, 2, 3, 5, 7, 8]) === "1–3, 5, 7, 8" && C.aclRanges([4]) === "4" && C.aclRanges([]) === "");
  check("the new-row and new-table shapes", C.aclEmptyRow().conds.length === 1 && C.aclEmptyRow().conds[0].fids === "" && C.aclEmptyTable("P5").in === "P5" && C.aclEmptyTable().rules.length === 1 && C.aclEmptyTable().rules[0].conds.length === 0);
  check("the ACL strings exist in both languages", ["tab.acl", "mod.acl.enableAskBody", "mod.acl.enableAskBodyNone", "mod.acl.releaseAskBody", "mod.acl.applyAskBody", "mod.derived",
    "acl.ingress", "acl.tableAdd", "acl.rowAdd", "acl.any", "acl.all", "acl.and", "acl.neg", "acl.addFilter", "acl.addGroup", "acl.actNone", "acl.actDrop", "acl.actTo",
    "acl.modeDup", "acl.modeLb", "acl.rest", "acl.restTip", "acl.dead", "acl.checking", "acl.problems", "acl.warnings", "acl.empty", "mod.acl.help", "mod.acl.lead", "acl.or", "acl.noCond", "acl.txTo", "acl.txDup", "acl.txLb", "acl.rowEditTip", "acl.rowDone", "acl.unnamed", "acl.dragTableTip", "acl.missingIn", "acl.badFilter", "acl.tableIn", "acl.tableNoIn", "acl.missingInN", "acl.rowN", "acl.rowsN", "acl.dragTip"]
    .every((k) => I18N.en[k] && I18N["zh-TW"][k] && (I18N.en[k] !== I18N["zh-TW"][k] || ["tab.acl", "acl.addFilter"].includes(k))));
  // the Overview does not take a module's marker comment for a table's name
  const { doc: d } = C.parseRun(`<run>
  <filter id="1" name="a"><or><find name="ip.src" relation="==" content="1.1.1.1"/></or></filter>
  <!-- grism-module acl#1 {"slot":0,"version":1,"params":{"name":"","tables":[]}} -->
  <chain>
    <in>P0</in>
    <fid>F1</fid>
    <out>P1</out>
  </chain>
  <!-- the downlink -->
  <chain>
    <in>P1</in>
    <out>P0</out>
  </chain>
</run>`);
  const rules = C.docRules(d, { t: tr, hbTargets: [], deviceFilters: [] });
  check("a module marker is not the table's description; a plain comment is", rules.groups[0].desc === "" && rules.groups[1].desc === "the downlink", JSON.stringify(rules.groups.map((g) => g.desc)));
  // comments: the last one above an element is its own, earlier ones ride along as
  // separate lines, trailing ones (a module instance with no element) stay at the end
  const { doc: dc } = C.parseRun(`<run>
  <!-- hosts -->
  <!-- grism-module mec#1 {"slot":0,"version":3,"params":{"name":""}} -->
  <filter id="1" name="a"><or><find name="ip.src" relation="==" content="1.1.1.1"/></or></filter>
  <!-- grism-module mec#2 {"slot":1,"version":3,"params":{"name":""}} -->
</run>`);
  check("several comments above an element keep their lines; a trailing comment is kept", dc.filters[0]._comment.includes("grism-module mec#1") && dc.filters[0]._comments?.length === 1
    && dc.filters[0]._comments[0].trim() === "hosts" && dc._trailing?.length === 1 && dc._trailing[0].includes("mec#2"), JSON.stringify({ c: dc.filters[0]._comment, cs: dc.filters[0]._comments, t: dc._trailing }));
  const out = C.serializeRun(dc);
  check("written back as separate lines, the trailing one last", /<!-- hosts -->\n  <!-- grism-module mec#1 [^\n]*-->\n  <filter/.test(out) && /<\/filter>\n  <!-- grism-module mec#2 [^\n]*-->\n<\/run>/.test(out), out);
  check("the comment round trip is stable", C.serializeRun(C.parseRun(out).doc) === out);
  // the device's refusals and warnings in Chinese (2.343.0)
  check("a validation problem with its place is translated in both halves", C.deviceMsg("chain 2 > match > notmatch: refers to a filter that is not defined: F9", "zh-TW") === "鏈結 2 > 命中 > 未命中:引用了不存在的篩選器:F9", C.deviceMsg("chain 2 > match > notmatch: refers to a filter that is not defined: F9", "zh-TW"));
  check("a module's id another file defines is translated", C.deviceMsg("filter 8001 is also defined in run.xml", "zh-TW") === "篩選器 8001 也定義在 run.xml" &&
    C.deviceMsg("output 8002 is also defined in run3.xml", "zh-TW") === "輸出 8002 也定義在 run3.xml", C.deviceMsg("filter 8001 is also defined in run.xml", "zh-TW"));
  check("a list too big for a module is translated", C.deviceMsg("run1.xml is 174047263 bytes, over the 4194304 a module works on", "zh-TW") === "run1.xml 有 174047263 位元組,超過模組可處理的 4194304");
  check("an ACL warning is translated", C.deviceMsg("table 1 (P4): row 3 is never reached (the rows above it already decide every packet it could match) and is not written", "zh-TW") === "表 1(P4):第 3 列永遠不會到達(上面的列已決定了它能命中的所有封包),不會寫入");
  check("a refusal with a row is translated", C.deviceMsg("table 1 row 2: not a filter reference: G1", "zh-TW") === "表 1 第 2 列:不是篩選器編號:G1", C.deviceMsg("table 1 row 2: not a filter reference: G1", "zh-TW"));
  check("several messages joined by '; ' are translated one by one", C.deviceMsg("filter 7105: no condition: this filter matches every packet (blockifempty=\"yes\" would match none); output 3: no such port on this device: P9", "zh-TW") === "篩選器 7105:沒有任何條件:這個篩選器會命中所有封包(blockifempty=\"yes\" 則一個都不命中);輸出 3:裝置上沒有這個埠:P9");
  check("an unknown message and English pass through", C.deviceMsg("something new", "zh-TW") === "something new" && C.deviceMsg("duplicate filter id", "en") === "duplicate filter id");
  // a submit refused by the engine's load order (pywww runrefs.py, 1.50.63 / 1.48.71)
  {
    const refusal = "chain 1 (V9): names F7802, which this file defines further down: the engine reads a file top down, so the filter has to come before the chain"
      + "; chain 2 (P1,P2): names F1 of run.xml, which the engine reads after run2.xml"
      + "; chain 3 (P4): names F3001 of run3.xml, which the engine reads after run2.xml and parses whole (tcp.dstport type not support)"
      + "; chain 4 (P5): refers to a filter that is not defined: F9; 2 more";
    const zh = C.deviceMsg(refusal, "zh-TW");
    check("a load-order refusal is translated piece by piece", zh ===
      "鏈結 1 (V9):引用的 F7802 定義在這個檔案的下方:引擎由上往下讀,篩選器必須寫在鏈結之前"
      + ";鏈結 2 (P1,P2):引用了 run.xml 的 F1,但引擎在 run2.xml 之後才讀 run.xml"
      + ";鏈結 3 (P4):引用了 run3.xml 的 F3001,但引擎在 run2.xml 之後才讀 run3.xml,而且它不是以 GDP 清單載入(tcp.dstport type not support)"
      + ";鏈結 4 (P5):引用了不存在的篩選器:F9;另有 2 項", zh);
    check("the same refusal stays English on the English page", C.deviceMsg(refusal, "en") === refusal);
    const note = "chain 1 (P12): names F10003 of run3.xml, which the engine reads after run2.xml: it finds the filter if run3.xml goes in as a GDP list, which was not checked (202 MB)";
    check("the unchecked-list warning is translated", C.deviceMsg(note, "zh-TW") ===
      "鏈結 1 (P12):引用了 run3.xml 的 F10003,引擎在 run2.xml 之後才讀 run3.xml:run3.xml 以 GDP 清單載入時才找得到,檔案太大(202 MB)沒有檢查", C.deviceMsg(note, "zh-TW"));
  }
  check("the new ACL editor strings exist in both languages", ["acl.editFilterTip", "acl.newFilter", "acl.newFilterTitle", "acl.editFilterTitle", "acl.filterModalNote", "acl.filterDone", "acl.filterCancelNew", "acl.filterGone", "mod.docDirty", "mod.applyAskDoc", "acl.negOffTip", "acl.docGroup", "acl.devGroup", "acl.devOpt", "acl.devOptNo", "acl.groupDel", "acl.addDest", "acl.newOutput", "acl.portGroup", "acl.outGroup", "acl.editOutputTip", "acl.newOutputTitle", "acl.outputModalNote", "acl.outputCancelNew", "acl.outputGone"]
    .every((k) => I18N.en[k] && I18N["zh-TW"][k] && I18N.en[k] !== I18N["zh-TW"][k]));
}

/* ---------- the storage card (2.377.0) ---------- */
{
  const rows = C.parseStorageRows({ storages: [
    { name: "H1", enable: true, used: 100, available: 900, usage: "10%", type: "tmpfs", dev: "tmpfs", options: "size=1000m", editable: false, dir: "/data/ftproot/storage/H1", mounted: true, source: "tmpfs" },
    { name: "H2", enable: true, used: 0, available: 0, type: "nfs4", dev: "192.168.2.101:/srv/grism-capture", options: "vers=4.2,addr=192.168.2.101", editable: true, dir: "/data/ftproot/storage/H2", mounted: false, source: "unmounted-H2" },
    { name: "H1/sda1", enable: true, type: "auto", dev: "/dev/sda1", used: 5, available: 5, editable: false },
    { name: "H3", enable: false, used: 0, available: 0, type: "", dev: "", options: "", editable: true }] });
  check("storage rows: H1 not editable, H2 editable, a disk in H1 a sub row", !rows[0].editable && rows[1].editable && rows[2].sub && !rows[2].editable && rows[0].total === 1000);
  check("storage rows: mounted as the device says, an older pywww's df figures as evidence", rows[0].mounted === true && rows[1].mounted === false
    && C.parseStorageRows({ storages: [{ name: "H2", enable: true, used: 5, available: 9 }] })[0].mounted === true
    && C.parseStorageRows({ storages: [{ name: "H2", enable: true }] })[0].mounted === null);
  check("mount options: a key read, replaced in place, added, removed",
    C.mountOptGet("vers=4.2,proto=tcp,addr=1.2.3.4,hard", "addr") === "1.2.3.4" && C.mountOptGet("hard", "hard") === "" && C.mountOptGet("hard", "soft") === null
    && C.mountOptSet("vers=4.2,addr=1.1.1.1,hard", "addr", "2.2.2.2") === "vers=4.2,addr=2.2.2.2,hard"
    && C.mountOptSet("vers=4.2", "clientaddr", "9.9.9.9") === "vers=4.2,clientaddr=9.9.9.9"
    && C.mountOptSet("vers=4.2,addr=1.1.1.1,hard", "addr", "") === "vers=4.2,hard");
  check("an NFS device apart", JSON.stringify(C.nfsDevParts("192.168.2.101:/srv/grism-capture")) === '{"server":"192.168.2.101","path":"/srv/grism-capture"}'
    && C.nfsDevParts("/dev/sda1").server === "" && C.nfsDevParts("host:relative").path === "");
  check("NFS version by line: 4.0 on MIPS (no 4.1 in its kernel), 4.2 on arm64", C.defaultNfsVers("6.6.261204.2") === "4.0" && C.defaultNfsVers("7.6.261204.3") === "4.2"
    && C.nfsVersChoices("6.6.1").join() === "4.0" && C.nfsVersChoices("7.6.1").join() === "4.2,4.1,4.0");
  check("NFS 4.1 and later refused on MIPS only",
    C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.1,addr=1.2.3.4" }, "6.6.1").join() === "stg.mips40"
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.0,minorversion=1,addr=1.2.3.4" }, "6.6.1").join() === "stg.mips40"
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.0,addr=1.2.3.4" }, "6.6.1").length === 0
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.2,addr=1.2.3.4" }, "7.6.1").length === 0
    && C.deviceMsg("options: this model's kernel has NFS 4.0 only -- use vers=4.0", "zh-TW").startsWith("選項:這個機種"));
  check("a new NFS storage's options carry addr= and clientaddr=",
    C.nfsDefaultOptions({ vers: "4.1", server: "192.168.1.56", client: "192.168.1.160" }) === "vers=4.1,proto=tcp,addr=192.168.1.56,clientaddr=192.168.1.160,hard,timeo=600,noatime");
  const ifs = [{ ip: "10.0.0.5", netmask: "255.255.255.0", enable: "True" }, { ip: "192.168.2.100", netmask: "255.255.255.0", enable: "True" }, { ip: "172.16.0.1", netmask: "255.255.0.0", enable: "False" }];
  check("this box's address toward a server: the one on its network, else the first", C.pickClientAddr("192.168.2.101", ifs) === "192.168.2.100"
    && C.pickClientAddr("8.8.8.8", ifs) === "10.0.0.5" && C.pickClientAddr("172.16.5.5", ifs) === "10.0.0.5" && C.pickClientAddr("", []) === "");
  check("storage problems: an enabled one needs type and device; NFS needs server:/path and addr=",
    C.storageProblems({ enable: true, type: "", dev: "" }).join() === "stg.noType,stg.noDev"
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4/x", options: "" }).includes("stg.badNfsDev")
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.2" }).join() === "stg.noAddr"
    && C.storageProblems({ enable: true, type: "ext4", dev: "/dev/sda1; reboot", options: "" }).includes("stg.badDev")
    && C.storageProblems({ enable: true, type: "ext4", dev: "/dev/sda1", options: "a b" }).includes("stg.badOpts")
    && C.storageProblems({ enable: false, type: "", dev: "", options: "" }).length === 0
    && C.storageProblems({ enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "vers=4.2,addr=1.2.3.4" }).length === 0);
  check("what an apply takes: a reload, an engine restart on arm64, a reboot on MIPS",
    C.storageApplyKind({ enable: true }, { enable: true }, "6.6.1") === "reload" && C.storageApplyKind({ enable: false }, { enable: true }, "7.6.1") === "restart"
    && C.storageApplyKind({ enable: false }, { enable: true }, "6.6.1") === "reboot" && C.storageApplyKind({ enable: true }, { enable: false }, "7.6.1") === "restart");
  check("the configSet: emptied options as defaults, empty parts left out, escaped",
    C.buildStorageConfigSet({ name: "H2", enable: true, type: "nfs4", dev: "1.2.3.4:/x", options: "" }, { options: "vers=4.2" })
      === '<configSet reboot="no"><storages><find name="H2"><enable>True</enable><type>nfs4</type><options>defaults</options><dev>1.2.3.4:/x</dev></find></storages></configSet>'
    && C.buildStorageConfigSet({ name: "H2", enable: false, type: "", dev: "", options: "" }, { options: "" })
      === '<configSet reboot="no"><storages><find name="H2"><enable>False</enable></find></storages></configSet>'
    && C.buildStorageConfigSet({ name: "H<2", enable: true, type: "ext4", dev: "/dev/sda1", options: "" }, {}).includes('name="H&lt;2"'));
  check("the storage messages are translated", C.deviceMsg("dev: an NFS storage is server:/path", "zh-TW") === "裝置:NFS 要寫成 伺服器:/路徑"
    && C.deviceMsg("no answer within 15 s -- the server does not answer, or a firewall drops the request", "zh-TW").startsWith("15 秒內沒有回應")
    && C.deviceMsg("in use, left as it was: umount: target is busy.", "zh-TW") === "使用中,維持原狀:umount: target is busy.");
  check("storage rows: what writes to a storage (none when the pywww does not say)",
    C.parseStorageRows({ storages: [{ name: "H2", enable: true, used_by: ["run.xml output 7"] }] })[0].usedBy.join() === "run.xml output 7"
    && C.parseStorageRows({ storages: [{ name: "H2", enable: true }] })[0].usedBy.length === 0);
  check("the storage refusals are translated",
    C.deviceMsg("H2 is written to by run.xml output 7, run2.xml output 9: take that out of the configuration first (the engine refuses a configuration whose output names a storage that is off)", "zh-TW")
      === "run.xml output 7, run2.xml output 9 還寫在 H2 上:先把它們從設定拿掉(引擎會拒絕輸出指向已停用儲存空間的整份設定)"
    && C.deviceMsg("switching H2 on or off takes a reboot on this model (its engine counts storages when it starts, once per boot): record it with submit_config and reboot", "zh-TW").startsWith("這個機種啟用或停用 H2 要重開機")
    && C.deviceMsg("the watcher did not apply the settings within 15 s: restart the engine once it has", "zh-TW").startsWith("設定 15 秒內還沒生效"));
  const stgKeys = Object.keys(I18N.en).filter((k) => k.startsWith("stg."));
  check("the storage card's strings exist in both languages", stgKeys.length > 60 && stgKeys.every((k) => I18N["zh-TW"][k])
    && Object.keys(I18N["zh-TW"]).filter((k) => k.startsWith("stg.")).every((k) => I18N.en[k]), stgKeys.filter((k) => !I18N["zh-TW"][k]).join());
}

/* ---------- the system log page: events and audit (SystemLog.jsx) ---------- */
{
  group("system log: events and audit");
  const text = [
    "2026-12-09 05:38:48 [INFO] grism start",
    "2026-12-09 05:38:48 [INFO] nginx start",
    "2026-12-09 05:38:53 [INFO] packet work service (core 1)",
    "2026-12-09 05:38:53 [INFO] packet work service (core 2)",
    "2026-12-09 05:38:53 [INFO] packet work service (core 3)",
    "2026-12-09 05:38:54 [INFO] linux_on_cpu0: 487 interrupts and 47 processes on CPU 0",
    "  a continuation line",
    "2026-12-09 05:39:08 [INFO] pywww 192.168.1.56 packetx login (admin)",
    "2026-12-09 05:40:00 [WARN] receive queue over 12288 frames waiting (P0 queue 5 x11, last 14319)",
    "2026-12-09 05:41:00 [WARN] receive queue over 12288 frames waiting (P0 queue 3 x2, last 13000)",
    "2026-12-09 05:42:00 [ERROR] pywww 192.168.1.76 bob sign-in refused: tacacs authenticate invalid",
    "2026-12-09 05:42:05 [WARN] pywww alert raised rx_queue P0 value=3 threshold=1",
    "2026-12-09 05:43:00 [INFO] pywww fe80::1 token:gm-1-config submit run.xml",
    "2026-12-09 05:44:00 [INFO] pywww httpd start",
  ].join("\r\n") + "\r\n";
  const rows = C.parseLogText(text);
  check("log.txt parses into rows, a continuation line carried on the one before", rows.length === 13
    && rows[5].text.endsWith("\n  a continuation line") && rows[7].level === "warn" && rows[9].level === "error");
  check("sources from the text", ["system", "system", "engine", "engine", "engine", "system", "web", "engine", "engine", "web", "alert", "web", "web"]
    .every((s, i) => rows[i].src === s), rows.map((r) => r.src).join());
  check("the watcher's own lines and the boot scripts' are the system's, the engine's services the engine's",
    C.logSource("grism_watcher reload /usr/local/grism/etc/GRISM.config.json success") === "system"
    && C.logSource("nginx: made the account www-data its workers run as: group 33 user 33") === "system"
    && C.logSource("logkeep: this box started at 2026-12-10 12:17:57; its log.txt from then on follows, kept on this box's disk every 30 s") === "system"
    && C.logSource("live list load service (core 0)") === "engine"
    && C.logSource("set storage H1 (core 3)") === "engine"
    && C.logSource("work lcores 1-23: queue q of every port to lcore 1 + q % 23; rx/tx queues P0 23/23") === "engine");
  const g = C.groupLogRows(rows);
  check("lines in a row saying the same thing are one event with a count, newest first",
    g.length === 10 && g[0].text === "pywww httpd start" && g.find((x) => x.text.startsWith("packet work"))?.count === 3
    && g.find((x) => x.text.startsWith("receive queue"))?.count === 2
    && g.find((x) => x.text.startsWith("receive queue"))?.lastText.includes("queue 3")
    && new Set(g.map((x) => x.id)).size === g.length, g.map((x) => x.count).join());
  check("filters: warnings and errors, errors, a source, a search, a time",
    C.filterLogGroups(g, { sev: "warn" }).length === 3 && C.filterLogGroups(g, { sev: "error" }).length === 1
    && C.filterLogGroups(g, { src: "system" }).length === 3 && C.filterLogGroups(g, { q: "CORE 2" }).length === 0
    && C.filterLogGroups(g, { q: "core 3" }).length === 1
    && C.filterLogGroups(g, { since: new Date(2026, 11, 9, 5, 42).getTime() }).length === 4);
  const au = C.auditFromLog(rows);
  check("a box without the trail: the request lines of log.txt, newest first", au.length === 3
    && au[0].who === "token:gm-1-config" && au[0].ip === "fe80::1" && au[0].action === "packet" && au[0].ok
    && au[1].who === "bob" && au[1].action === "signin" && !au[1].ok && au[2].action === "signin" && au[2].ok);
  check("audit filters as the box's", C.filterAudit(au, { failed: true }).length === 1 && C.filterAudit(au, { action: "signin" }).length === 2
    && C.filterAudit(au, { q: "192.168.1.56" }).length === 1);
  check("the get_audit query", C.auditQuery({ action: "signin", q: " bob ", since: 1796000000000, failed: true }, { limit: 200, before: 0 })
    === "action=signin&q=bob&from=1796000000&failed=1&limit=200&before=0");
  // the same table as pywww's audit.py ACTIONS: every case of its host test classifies alike here
  const py = readFileSync("/data/Grism-dpdk/scripts/pywww/pywww/audit.py", "utf8");
  const pyKeys = [...py.matchAll(/^\s+\("(\w+)", r"/gm)].map((m) => m[1]);
  check("the kinds are pywww's, in its order", JSON.stringify(pyKeys) === JSON.stringify(C.AUDIT_ACTION_KEYS.slice(0, -1)), pyKeys.join());
  const pyRes = [...py.matchAll(/^\s+\("(\w+)", r"(.*)"\),$/gm)].map((m) => m[2]);
  check("each kind's pattern is pywww's", pyRes.length === C.AUDIT_ACTIONS.length
    && C.AUDIT_ACTIONS.every(([, re], i) => re.source === pyRes[i]), pyRes.find((r, i) => C.AUDIT_ACTIONS[i]?.[1].source !== r));
  const cases = [["login (admin)", "signin"], ["sign-in refused: x invalid", "signin"], ["create user a (view)", "account"],
    ["API token created: x", "account"], ["set user a level config", "account"], ["submit run.xml", "packet"],
    ["reload config (module mec#1)", "packet"], ["reload config", "config"], ["update grism-bin.tgz", "firmware"],
    ["delete core x", "system"], ["delete a H1 in b", "file"], ["test alert e-mail to a", "alert"], ["alert e-mail on", "config"], ["what", "other"]];
  check("kinds of common lines", cases.every(([d, k]) => C.auditAction(d) === k), cases.filter(([d, k]) => C.auditAction(d) !== k).join(";"));
  const logKeys = Object.keys(I18N.en).filter((k) => /^log\.(view|ev|src|range|lv|au|act|raw)\./.test(k));
  check("the log page's strings exist in both languages", logKeys.length > 50 && logKeys.every((k) => I18N["zh-TW"][k])
    && Object.keys(I18N["zh-TW"]).filter((k) => /^log\.(view|ev|src|range|lv|au|act|raw)\./.test(k)).every((k) => I18N.en[k]));
  check("get_audit needs a configuration account", C.minPrivForRequest("/grism/task/get_audit?limit=5") === C.PRIV.CONFIG);

  // the log read by byte ranges: a tail, what was added, what came before -- the same events as the whole file
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const say = ["packet work service (core #)", "receive queue over 12288 frames waiting (P0 queue # x#)", "pywww 192.168.1.# packetx login (admin)",
    "grism_watcher reload /usr/local/grism/etc/GRISM.config.json success", "set storage H1 (core #)", "pywww 192.168.1.56 gmadmin 設定 登入伺服器 #",
    "port 00:0c:bd:0b:dd:# link up"];
  const entries = [];
  for (let i = 0, t = 0; i < 3000; i++) {
    t += rnd(3);
    const d = new Date(2026, 11, 10, 0, 0, t);
    const ts = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} `
      + `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
    const k = rnd(10) < 6 && entries.length ? entries[entries.length - 1].k : rnd(say.length);
    let e = `${ts} [${["INFO", "INFO", "WARN", "ERROR"][k % 4]}] ${say[k].replace(/#/g, () => String(rnd(40)))}\n`;
    if (rnd(25) === 0) e += "  Traceback line one\n    second 第二行\n";
    entries.push({ k, e });
  }
  const whole = entries.map((x) => x.e).join("");
  const enc = new TextEncoder(), B = enc.encode(whole);
  const ref = C.groupLogRows(C.parseLogText(whole));
  const same = (a, b) => a.length === b.length && a.every((g, i) => g.key === b[i].key && g.count === b[i].count && g.ts === b[i].ts
    && g.lastTs === b[i].lastTs && g.text === b[i].text && g.lastText === b[i].lastText);
  // single-line entries end where a partial write may end; a multi-line one is written whole
  const cuts = []; let at = 0;
  for (const x of entries) { if (!x.e.includes("\n  ")) cuts.push(at + rnd(enc.encode(x.e).length)); at += enc.encode(x.e).length; cuts.push(at); }
  let okGrow = true, okText = true, okIds = true, resets = 0;
  for (let run = 0; run < 12; run++) {
    // the tail as the page reads it: the last W bytes of the file as it stood
    let size = cuts[rnd(400)];
    const W = 200 + rnd(6000), s0 = Math.max(0, size - W);
    let win = C.logWindowFromTail("rows", B.subarray(s0, size), s0, size);
    let tw = C.logWindowFromTail("text", B.subarray(s0, size), s0, size);
    for (let ci = cuts.indexOf(size) + 1; ci < cuts.length; ci += 1 + rnd(40)) {
      size = cuts[ci];
      const from = C.logAppendFrom(win), g = C.logWindowGrow(win, B.subarray(from, size), from, size);
      if (!g) { resets++; okGrow = false; break; }
      win = g;
      const tf = C.logAppendFrom(tw); tw = C.logWindowGrow(tw, B.subarray(tf, size), tf, size);
    }
    if (size !== B.length) { size = B.length; const from = C.logAppendFrom(win); win = C.logWindowGrow(win, B.subarray(from), from, size);
      const tf = C.logAppendFrom(tw); tw = C.logWindowGrow(tw, B.subarray(tf), tf, size); }
    while (win.start > 0) { const a = Math.max(0, win.start - 100 - rnd(5000)); win = C.logWindowEarlier(win, B.subarray(a, win.start), a); }
    while (tw.start > 0) { const a = Math.max(0, tw.start - 100 - rnd(5000)); tw = C.logWindowEarlier(tw, B.subarray(a, tw.start), a); }
    const got = win.asc.slice().reverse();
    if (!same(got, ref)) { okGrow = false; console.log("  run", run, "groups", got.length, ref.length); }
    if (tw.text !== whole || tw.nRows !== whole.split("\n").length - 1) okText = false;
    if (new Set(got.map((g) => g.id)).size !== got.length) okIds = false;
  }
  check("a tail, then what was added, then what came before: the whole file's events", okGrow && resets === 0);
  check("... and its text, line for line", okText);
  check("... with ids that stay unique", okIds);
  const w0 = C.logWindowFromTail("rows", B.subarray(B.length - 2000), B.length - 2000, B.length);
  check("a tail read from the middle starts at a line", w0.start > B.length - 2000 && B[w0.start - 1] === 10 && w0.end === B.length && w0.aligned);
  check("nothing added: the same window", C.logWindowGrow(w0, B.subarray(B.length - 1), B.length - 1, B.length) === w0);
  check("a file shorter than the window is read afresh", C.logWindowGrow(w0, new Uint8Array(0), C.logAppendFrom(w0), 100) === null);
  const other = enc.encode("x".repeat(B.length + 10));
  check("a file emptied and grown past the window is read afresh", C.logWindowGrow(w0, other.subarray(B.length - 1), B.length - 1, other.length) === null);
  check("a read from elsewhere is refused", C.logWindowGrow(w0, B.subarray(B.length - 5), B.length - 5, B.length) === null
    && C.logWindowEarlier(w0, B.subarray(0, w0.start - 1), 0) === null);
  const half = enc.encode("2026-12-10 01:00:00 [INFO] one\n2026-12-10 01:00:01 [INFO] tw");
  let hw = C.logWindowFromTail("rows", half, 0, half.length);
  check("a line still being written waits", hw.nRows === 1 && hw.end === 31);
  const full = enc.encode("2026-12-10 01:00:00 [INFO] one\n2026-12-10 01:00:01 [INFO] two\n");
  hw = C.logWindowGrow(hw, full.subarray(30), 30, full.length);
  check("... and comes whole with the next read", hw.nRows === 2 && hw.asc[1].text === "two" && hw.end === full.length);
  const lead = enc.encode("2026-12-10 01:00:00 [ERROR] boom\n  at a\n  at b\n2026-12-10 01:00:02 [INFO] next\n");
  let lw = C.logWindowFromTail("rows", lead.subarray(10), 10, lead.length);
  check("a window from the middle keeps the lines carrying on a row before it", lw.lead === "  at a\n  at b" && lw.nRows === 1);
  lw = C.logWindowEarlier(lw, lead.subarray(0, lw.start), 0);
  check("... and gives them to that row once it is read", lw.nRows === 2 && lw.lead === "" && lw.asc[0].text === "boom\n  at a\n  at b");
  const cont = enc.encode("2026-12-10 01:00:00 [ERROR] boom\n");
  let cw = C.logWindowFromTail("rows", cont, 0, cont.length);
  const cont2 = enc.encode("2026-12-10 01:00:00 [ERROR] boom\n  at a\n");
  cw = C.logWindowGrow(cw, cont2.subarray(cont.length - 1), cont.length - 1, cont2.length);
  check("a carried-on line written after its row joins it", cw.nRows === 1 && cw.asc[0].text === "boom\n  at a");
}


/* ---------- GRISM-A: the configuration text ---------- */
group("rows of a rules table no packet reaches (2.454.0)");
{
  const en = makeT("en"), zh = makeT("zh-TW");
  const g = (fids, op = "or") => ({ fids, op, alt: "" }), row = (conds, out) => ({ conds, out, attrs: {}, note: "" });
  // the user's two tables of 2026-12-23: the same but for row 7
  const table = (seven) => [row([g("!F10"), g("F10001")], "0"), row([g("!F10"), g("F1"), g("F2"), g("F3")], "O11"), row([g("!F10"), g("F1"), g("F2")], "O12"), row([g("!F10"), g("F1")], ""),
    row([g("!F10"), g("F5")], "O13"), row([g("!F10"), g("F6")], "O14"), row(seven, "O15"), row([g("!F10")], ""), row([], "")];
  const p1 = C.aclRowWarnings(table([g("!F10"), g("F7")])), p7 = C.aclRowWarnings(table([g("!F10,F7")]));
  const say = (w, t = zh) => w.list.map((x) => C.aclWarningText(x, w.rows, t));
  check("the table as meant says nothing", p1.list.length === 0 && p1.dead.length === 0);
  check("the one with the or: the row it leaves nothing for, not the or itself", p7.list.map((x) => x.kind).join() === "dead" && p7.dead.join() === "7" && p7.list[0].by.join() === "6");
  check("in Chinese", say(p7)[0] === "第 8 列永遠輪不到:上面的第 7 列已經涵蓋它能命中的所有封包。");
  check("in English", say(p7, en)[0] === "row 8: never reached. row 7 above already takes every packet that could match here.");
  check("all of them, and two groups, say nothing", C.aclRowWarnings(table([g("!F10,F7", "and")])).list.length === 0);
  check("an or of plain filters is what it says", C.aclRowWarnings([row([g("F10001,F10002")], "0"), row([], "P1")]).list.length === 0);
  // F1 & F2, F1 & !F2, F1: the end of a branch whose every case is taken
  check("the end of a branch loses nothing", C.aclRowWarnings([row([g("F1"), g("F2")], "P1"), row([g("F1"), g("!F2")], "P2"), row([g("F1")], ""), row([], "")]).list.length === 0);
  const both = C.aclRowWarnings([row([g("F1")], "P1"), row([g("F9")], "P4"), row([g("!F1")], "P2"), row([g("F3")], "P3"), row([], "P5")]);
  check("rows taken by several together: the fewest that do it, said once", both.list.length === 1 && both.list[0].rows.join() === "3,4" && both.list[0].by.join() === "0,2"
    && say(both)[0] === "第 4 列、其餘封包永遠輪不到:上面的第 1、3 列合起來已經涵蓋它能命中的所有封包。");
  check("a default row that forwards nothing is not said", C.aclRowWarnings([row([], "P1"), row([], "")]).list.length === 0);
  check("a row past one with no condition", C.aclRowWarnings([row([], "P1"), row([g("F1")], "P2"), row([], "")]).list.map((x) => x.kind + x.rows + x.by).join() === "dead10");
  check("conditions that contradict", C.aclRowWarnings([row([g("F1"), g("!F1")], "P1"), row([], "")]).list.map((x) => x.kind).join() === "never");
  // against every outcome of the filters, on random tables
  let wrong = 0, dead = 0;
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let k = 0; k < 400; k++) {
    const F = ["F1", "F2", "F3", "F4", "F5"];
    const rs = [...Array(2 + rnd(6))].map(() => row([...Array(1 + rnd(3))].map(() => { const n = 1 + rnd(2), at = rnd(5); return g([...Array(n)].map((_, i) => (rnd(3) ? "" : "!") + F[(at + i) % 5]).join(","), rnd(2) ? "or" : "and"); }), "P" + rnd(9)));
    rs.push(row([], "P9"));
    const hits = new Set();
    for (let m = 0; m < 32; m++) {
      const ok = (r) => r.conds.every((c) => { const v = C.aclTokens(c.fids).map((x) => !!(m >> (Number(x.tok.slice(1)) - 1) & 1) !== x.neg); return c.op === "and" ? v.every(Boolean) : v.some(Boolean); });
      const i = rs.findIndex(ok); if (i >= 0) hits.add(i);
    }
    const w = C.aclRowWarnings(rs), want = rs.map((_, i) => i).filter((i) => !hits.has(i));
    dead += want.length;
    if (w.dead.slice().sort((a, b) => a - b).join() !== want.join()) wrong++;
  }
  check(`400 random tables: the rows nothing reaches (${dead}) are the ones said, no other`, wrong === 0 && dead > 100);
  // a table too tangled to decide is left alone, and quickly
  const big = [...Array(60)].map((_, i) => row([...Array(6)].map((__, j) => g([0, 1, 2].map((x) => ((i * 7 + j * 5 + x * 3) % 2 ? "!" : "") + "F" + ((i * 13 + j * 17 + x * 29) % 80 + 1)).join(","))), "P1"));
  const t0 = performance.now(); C.aclRowWarnings([...big, row([], "P2")]); const ms = performance.now() - t0;
  check(`a tangled table is answered in good time (${Math.round(ms)} ms)`, ms < 1500);
  const doc = C.normalizeDoc(C.parseRun(`<run><filter id="1"><or><find name="gre" relation="==" content=""/></or></filter><chain><in>P7</in><fid>!F1,F2</fid><out>P1</out><next type="notmatch"><fid>F2</fid><out>P2</out></next></chain></run>`).doc);
  const dw = C.aclDocWarnings(doc, zh);
  check("the file's warnings: the chain, its ingress, the text", dw.length === 1 && dw[0].scope === "chain:" + doc.chains[0].cid && dw[0].label === "P7" && dw[0].msg.startsWith("第 2 列永遠輪不到"));
  check("the words exist in both languages", ["acl.restShort", "acl.wDead", "acl.wDeadBy", "acl.wNever"].every((k) => I18N.en[k] && I18N["zh-TW"][k] && I18N.en[k] !== I18N["zh-TW"][k]));
  const acl = readFileSync(new URL("./AclModule.jsx", import.meta.url), "utf8"), page = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8"), css = readFileSync(new URL("./GrismStudio.css", import.meta.url), "utf8");
  check("both rules tables draw the or in its own colour, in both themes", /or-word">\{tr\("acl\.or"\)\}/.test(acl) && /or-word ov">\{tr\("crit\.or"\)\}/.test(page) && (css.match(/--or:#/g) || []).length === 2);
}

group("what the page's own checks say, in Chinese (2.453.1)");
{
  const han = /[\u4e00-\u9fff]/;
  const core = readFileSync(new URL("./grism-core.js", import.meta.url), "utf8"), page = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  // every message written in the source, a ${...} in it standing for some value
  const said = new Set();
  const add = (x) => said.add(x.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, "7"));
  const each = (src, re) => { for (const m of src.matchAll(re)) add(m[2]); };
  each(core, /\bmsg: (["`])((?:(?!\1).)+)\1/g);
  each(core, /\bwarnings\.push\((["`])((?:(?!\1).)+)\1/g);
  each(core.slice(core.indexOf("export function xmlError"), core.indexOf("export function grismXmlProblems")), /(?:return|:) (["`])((?:(?!\1).){6,})\1/g);
  each(core, /throw new Error\((["`])((?:XML|no <run>|tags)(?:(?!\1).)+)\1/g);
  each(page, /\b(?:probs|w)\.push\(\{(?:(?!msg:).)*msg: (["`])((?:(?!\1).)+)\1/g);
  for (const k of Object.keys(C.VAL)) { const m = C.VAL[k]("?_?"); if (m) add(m); }
  add(C.findIdProblem("x")); add(C.VAL.str("")); add(C.VAL.regex(""));
  const left = [...said].filter((x) => !han.test(C.pageMsg(x, "zh-TW")));
  check(`every one of the ${said.size} messages has a Chinese text`, said.size > 70 && left.length === 0, left.join(" | "));
  if (left.length || said.size <= 70) console.log("   ", said.size, left);
  check("English stays as it is written", [...said].every((x) => C.pageMsg(x, "en") === x));
  check("a value in a message is kept", C.pageMsg("invalid port 70000", "zh-TW") === "埠號不正確:70000" && C.pageMsg('unknown find field "ip.adr"', "zh-TW") === "不認得的條件欄位「ip.adr」"
    && C.pageMsg('<find id="x"> is not a value the schema allows', "zh-TW") === "<find> 的 id 不能是「x」" && C.pageMsg("port must look like P1", "zh-TW") === "埠要像 P1 這樣");
  check("what the device says still goes through its own table", C.pageMsg("duplicate filter id", "zh-TW") === C.deviceMsg("duplicate filter id", "zh-TW") && C.pageMsg("something new", "zh-TW") === "something new");
  check("the capture page's four checks", C.captureProblems({ ports: [], stl: 0, storage: "", dir: "" }).every((p) => han.test(C.pageMsg(p.msg, "zh-TW"))));
  check("the word function says its language", makeT("zh-TW").lang === "zh-TW" && makeT("en").lang === "en");
  // no list or field may draw a message without passing it through
  check("the page draws no message raw", !/— \{p\.msg\}|>\{p\.msg\}<|className="(?:row-err|id-err|login-err)">\{(?:err|idErr|login\.err)\}/.test(page));
  check("the browser's parser error is cut to where and what", C.pageMsg("This page contains the following errors:error on line 44 at column 11: Unexpected end of streamBelow is a rendering of the page up to the first error.", "zh-TW") === "第 44 行第 11 欄:Unexpected end of stream");
}

group("GRISM-A configuration text");
{
  const T = `match-mode v4
# the lab's filters
filter F1
  ip.src == 10.0.0.0/8
  tcp
filter F2 all
  # web
  tcp.dstport == 443
  ip.dst == "10.1.1.1" _idle_timeout=30
output O1
  port P5
  Q 101 priority=3
rules P1
  # first
  10 match F1, F2 all to P2, O1 load-balance
  20 match !F2 to drop
  30 to P4
rules P3, P4
  20 to P9
  10 match F1 to P8
macro mec active=mirror
  cell_port P25
low-level
  group id=1 type=all
`;
  const c = GA.readConfig(T);
  check("filters, outputs, rules, macros, match mode read", c.filters.length === 2 && c.outputs.length === 1 && c.rules.length === 2
    && c.macros.length === 1 && c.macros[0].macro === "mec" && c.matchMode === "v4" && c.lowLevel);
  check("the low-level block is one the tables do not show", c.other.length === 1 && c.other[0].word === "low-level");
  const f2 = c.filters[1].filter;
  check("a filter: all, its comment, a quoted value, an attribute", f2.id === "2" && f2.all && f2.finds[0].comment === "web"
    && f2.finds[2].val === "10.1.1.1" && f2.finds[2].attrs[0][0] === "_idle_timeout");
  check("a field without a relation", c.filters[0].filter.finds[1].name === "tcp" && c.filters[0].filter.finds[1].rel === "");
  const r1 = c.rules[0].rules;
  check("a rule: filters, all, outputs, load-balance, its comment", r1.ingress.join() === "P1" && r1.rules[0].match.join() === "F1,F2"
    && r1.rules[0].ftype === "all" && r1.rules[0].outs.join() === "P2,O1" && r1.rules[0].otype === "load-balance" && r1.rules[0].comments[0] === "first");
  check("a negated filter and a drop", r1.rules[1].match[0] === "!F2" && r1.rules[1].outs[0] === "drop");
  check("a rule for every packet", r1.rules[2].match === null);
  check("a numbered block reads in its numbers' order", c.rules[1].rules.rules[0].outs[0] === "P8" && c.rules[1].rules.ingress.join() === "P3,P4");
  check("formatRules numbers 10, 20, ... in order", GA.formatRules(c.rules[1].rules).join("\n") === "rules P3, P4\n  10 match F1 to P8\n  20 to P9");
  check("formatRules writes a rule as it was read",
    GA.formatRules(r1).join("\n") === "rules P1\n  # first\n  10 match F1, F2 all to P2, O1 load-balance\n  20 match !F2 to drop\n  30 to P4");
  check("formatFilter writes a filter as it was read",
    GA.formatFilter(f2).join("\n") === 'filter F2 all\n  # web\n  tcp.dstport == 443\n  ip.dst == 10.1.1.1 _idle_timeout=30');
  check("formatOutput writes an output as it was read", GA.formatOutput(c.outputs[0].output).join("\n") === "output O1\n  port P5\n  Q 101 priority=3");
  // a rewrite of one block leaves every other line as it was
  const T2 = GA.replaceBlock(T, c.filters[0], GA.formatFilter({ ...c.filters[0].filter, finds: [{ name: "udp", rel: "", val: "", attrs: [] }] }));
  const d = GA.diffLines(T, T2);
  check("replaceBlock changes that block's lines only", GA.diffCounts(d).removed === 2 && GA.diffCounts(d).added === 1
    && d.filter((x) => x.t !== " ").every((x) => ["  ip.src == 10.0.0.0/8", "  tcp", "  udp"].includes(x.s)));
  const T3 = GA.replaceBlock(T, c.outputs[0], null);
  check("replaceBlock(null) takes the block out", !T3.includes("output O1") && T3.includes("filter F2 all") && T3.includes("rules P1"));
  const T4 = GA.insertBlock(T, "filter", GA.formatFilter({ id: "3", all: false, attrs: [], finds: [{ name: "udp", rel: "", val: "", attrs: [] }] }));
  check("insertBlock puts a filter after the last filter", T4.indexOf("filter F3") > T4.indexOf("filter F2") && T4.indexOf("filter F3") < T4.indexOf("output O1"));
  const T5 = GA.insertBlock("rules P1\n  10 to P2\n", "filter", ["filter F1", "  tcp"]);
  check("... and before the rules when there is no filter yet", T5 === "filter F1\n  tcp\nrules P1\n  10 to P2\n");
  const T6 = GA.insertBlock("# about P1\nrules P1\n  10 to P2\n", "output", ["output O1", "  port P3"]);
  check("... above the comment that belongs to the rules", T6.startsWith("output O1\n  port P3\n# about P1\n"));
  check("insertBlock into an empty text", GA.insertBlock("", "rules", ["rules P1", "  10 to P2"]) === "rules P1\n  10 to P2\n");
  check("nextId: one above the highest", GA.nextId(c.filters.map((b) => b.filter)) === "3" && GA.nextId([]) === "1");
  check("usesOf: the rules naming a filter", GA.usesOf(c, "filter", "1").length === 2 && GA.usesOf(c, "filter", "2").length === 2
    && GA.usesOf(c, "output", "1").length === 1);
  check("describeOut: an output with its port and changes", GA.describeOut(c, "O1").port === "P5" && GA.describeOut(c, "O1").mods === "Q 101"
    && GA.describeOut(c, "O9").kind === "missing" && GA.describeOut(c, "drop").kind === "drop" && GA.describeOut(c, "0").kind === "drop");
  check("describeFilter: conditions, negation, missing", GA.describeFilter(c, "!F2").neg && GA.describeFilter(c, "F1").conds[0] === "ip.src == 10.0.0.0/8"
    && GA.describeFilter(c, "F7").missing);
  // what the tables cannot show stays out of them, whole
  const odd = GA.readConfig("filter F1\n  find name=tcp\n    x\nrules P1\n  10 bogus line\noutput O1\n  port P1\n");
  check("a filter or rules block the tables cannot show goes to `other`", odd.filters.length === 0 && odd.rules.length === 0 && odd.other.length === 2
    && odd.outputs.length === 1);
}
group("GRISM-A rule lines");
{
  const R = (s) => GA.parseRule(s);
  const r = R('10 match F1, F2 any to P2 duplicate fid-type=x');
  check("parseRule: number, filters, any, out, duplicate, an attribute", r.num === 10 && r.match.join() === "F1,F2" && r.ftype === "any"
    && r.outs.join() === "P2" && r.otype === "duplicate" && r.fidAttr === "x");
  check("parseRule: commas or spaces", R("match F1 F2 to P2,P3").match.length === 2 && R("match F1 F2 to P2,P3").outs.join() === "P2,P3");
  let threw = 0;
  for (const bad of ["match F1", "to", "match to P2", "10 match F1 to P2 bogus=1", "foo to P2"]) { try { R(bad); } catch { threw++; } }
  check("parseRule refuses what the agent refuses", threw === 5);
  for (const s of ["match F1 to P2", "match F1, F2 all to O1, P5 load-balance", "to drop", "match !F3 to P4, P5 fast-failover",
                   'match F1 to P2 out-type="odd one"', "to P5, P6 load-balance lbtype=5thash"])
    check("ruleText(parseRule(x)) === x: " + s, GA.ruleText(R(s)) === s);
  check("ruleText: lbtype goes with the load balance", GA.ruleText({ ...R("to P5, P6 load-balance lbtype=5thash"), otype: "" }) === "to P5, P6");
  {
    const plain = GA.readConfig("rules P9\n  10 to P10\nregular\n  chain\n    in P25\n    next\n      out P26,P27\n  chain\n    in P4\n    next\n      fid F1\n      out P5\n    next\n      out P6 foo=1\n");
    check("countRules: what only the text shows is counted too", JSON.stringify(GA.countRules(plain)) === JSON.stringify({ blocks: 3, rules: 4, plain: 2 }));
  }
  check("ruleText leaves duplicate, the default, out", GA.ruleText(R("to P2, P3 duplicate")) === "to P2, P3");
  check("tokenize: quotes, escapes, attributes", JSON.stringify(GA.tokenize('a "b c" d="e f" g=h "i=j" "k\\"l\\nm"').map((t) => [t.v, t.attr ? t.name : ""]))
    === JSON.stringify([["a", ""], ["b c", ""], ["e f", "d"], ["h", "g"], ["i=j", ""], ['k"l\nm', ""]]));
  check("quote: plain words stay, the rest is quoted and escaped", GA.quote("P1") === "P1" && GA.quote("a b") === '"a b"'
    && GA.quote('x"y') === '"x\\"y"' && GA.quote("") === '""' && GA.quote("a=b") === '"a=b"' && GA.quote("#x") === '"#x"');
  let open = false;
  try { GA.tokenize('"abc'); } catch { open = true; }
  check("tokenize: an open quote throws", open);
  check("ipCovers: an address, a network, not another", GA.ipCovers("192.168.1.56", "192.168.1.56") && GA.ipCovers("10.0.0.0/8", "10.9.8.7")
    && !GA.ipCovers("10.0.0.0/24", "10.0.1.1") && GA.ipCovers("0.0.0.0/0", "1.2.3.4") && !GA.ipCovers("nonsense", "1.2.3.4")
    && !GA.ipCovers("10.0.0.0/33", "10.0.0.1"));
  {
    const txt = "filter F1\n  ip.src == 10.0.0.1\nmacro mec\n  cell_port P1\n  core_port P2\n  s1ap_ports P5 active=mirror\n  cell_filter_id F1\nmacro normal_switch\n";
    const c = GA.readConfig(txt);
    const m = c.macros[0].macroDef;
    check("readConfig: a macro's fields and attributes", c.macros.length === 2 && m.name === "mec" && m.fields.length === 4
      && m.fields[2].key === "s1ap_ports" && m.fields[2].val === "P5" && m.fields[2].attrs[0][0] === "active" && c.macros[1].macroDef.fields.length === 0);
    check("formatMacro: written back as read, an empty optional field left out",
      GA.formatMacro(m).join("\n") === "macro mec\n  cell_port P1\n  core_port P2\n  s1ap_ports P5 active=mirror\n  cell_filter_id F1"
      && GA.formatMacro({ name: "fec", fields: [{ key: "ports", val: "P1-4, P9", attrs: [] }, { key: "x", val: "", attrs: [] }] }).join("|") === "macro fec|  ports P1-4, P9");
    check("macroMissing: the required fields left empty", GA.macroMissing({ fields: [{ key: "cell_port", required: true }, { key: "ngap_ports", required: false },
      { key: "core_port", required: true }] }, m).length === 0
      && GA.macroMissing({ fields: [{ key: "in", required: true }] }, { fields: [] }).join() === "in");
    const allF = GA.FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.n));
    check("FIELD_GROUPS: 149 fields in 14 categories, each once", allF.length === 149 && new Set(allF).size === 149 && GA.FIELD_GROUPS.length === 14);
    check("FIELD_GROUPS: every field has both descriptions and its relations",
      GA.FIELD_GROUPS.every((g) => g.en && g.zh && g.fields.every((f) => f.en && f.zh && f.rel.length && (f.k === "empty" || f.ex !== undefined))));
    const fp = (n, rel, val) => (GA.findProblem({ name: n, rel, val, attrs: [] }) || [""])[0];
    check("findProblem: a field alone, a relation the field does not take, content where none goes, none where it must",
      fp("tcp", "", "") === "filters.noRel" && fp("tcp", "!=", "") === "filters.badRel" && fp("tcp", "==", "x") === "filters.needEmpty"
      && fp("ip.src", "==", "") === "filters.needVal" && fp("vlan.id", "==", "5000") === "filters.outOfRange"
      && fp("ip.proto", "==", "tcpx") === "filters.badKeyword" && fp("ip.proto", "==", "6") === "" && fp("eth.bcast", "!=", "") === ""
      && fp("nosuch", "==", "1") === "filters.unknownField" && fp("ip.src", ">=", "10.0.0.0/8") === "");
    const fc = GA.fieldChange({ name: "ip.src", rel: "!=", val: "10.0.0.1" }, "ip.dst");
    const fc2 = GA.fieldChange({ name: "ip.src", rel: "!=", val: "10.0.0.1" }, "tcp");
    const fc3 = GA.fieldChange({ name: "ip.src", rel: ">", val: "10.0.0.1" }, "tcp.dstport");
    check("fieldChange: content kept within a kind, emptied for a present-type field, the field's example otherwise",
      fc.rel === "!=" && fc.val === "10.0.0.1" && fc2.rel === "==" && fc2.val === "" && fc3.rel === ">" && fc3.val === "443");
    check("outputProblems: no port, Q with QinQ",
      GA.outputProblems({ items: [{ tag: "Q", val: "5", attrs: [] }, { tag: "QinQ", val: "6", attrs: [] }] }).map((x) => x[0]).join() === "outputs.noPort,outputs.qAndQinQ"
      && GA.outputProblems({ items: [{ tag: "port", val: "P1", attrs: [] }, { tag: "QinQ", val: "6", attrs: [] }] }).length === 0);
    const two = { items: [{ tag: "port", val: "P10", attrs: [] }, { tag: "pop", val: "vlan", attrs: [] }, { tag: "port", val: "P11, P10", attrs: [] }] };
    check("outputProblems / mergeOutputPorts: two port items said, made one in the first's place",
      GA.outputProblems(two).map((x) => x[0]).join() === "outputs.portTwice"
      && JSON.stringify(GA.mergeOutputPorts(two).items.map((x) => x.tag + ":" + x.val)) === JSON.stringify(["port:P10, P11", "pop:vlan"])
      && GA.outputProblems(GA.mergeOutputPorts(two)).length === 0);
    const pop = { tag: "pop", val: "vlan", attrs: [] };
    const toQ = GA.outputKindChange(pop, "Q"), back = GA.outputKindChange({ tag: "QinQ", val: "300", attrs: [["priority", "3"]] }, "stripping");
    check("outputKindChange: pop -> Q empties the box (no vlan left in it), Q -> QinQ keeps the number, -> stripping takes vlan and drops the priority",
      toQ.val === "" && GA.outputKindChange({ tag: "Q", val: "200", attrs: [["priority", "2"]] }, "QinQ").val === "200"
      && back.val === "vlan" && back.attrs.length === 0
      && GA.outputProblems({ items: [{ tag: "port", val: "P1", attrs: [] }, toQ] }).map((x) => x[0]).join() === "outputs.vlanNeeded");
    const rec = [{ id: 9, text: "c" }, { id: 8, text: "b" }];
    const merged = GA.mergeEvents(rec, [{ id: 8, text: "b" }, { id: 5, text: "a" }]);
    check("mergeEvents: the last ones then those read back, each once, newest first",
      merged.map((e) => e.id).join() === "9,8,5" && GA.mergeEvents(null, []) === null);
    check("eventDetail: the data as rows but the whole text and the log's own marks",
      JSON.stringify(GA.eventDetail({ id: 3, data: { source: "log", level: "error", who: "t", full: "x\ny", rev: 5, o: { a: 1 }, e: "" } }))
        === JSON.stringify([["id", "3"], ["level", "error"], ["who", "t"], ["rev", "5"], ["o", '{"a":1}']]));
    check("expandPorts: ranges, _all and drop as the compiler reads them",
      GA.expandPorts("P1-3, P7 drop P49_all").join() === "P1,P2,P3,P7,P49_1,P49_2,P49_3,P49_4" && GA.expandPorts("P5, P5").join() === "P5");
    const eg = "filter F1\n  ip.src == 10.0.0.1\nrules P1, P5\n  match F1 to P20\n  to P21\nrules P2\n  to P4\nrules P11\n  to P22\nrules P9\n  to P8\n";
    const egc = GA.readConfig(eg);
    const cf = GA.extendGrismConflicts(egc, { fields: [{ key: "in", val: "P1-2" }, { key: "out", val: "P11" }] });
    check("extendGrismConflicts: the groups on its in ports, the out ports with rules",
      cf.taken.map((x) => x.block.rules.ingress.join("+") + ":" + x.ports.join("+")).join() === "P1+P5:P1,P2:P2" && cf.outs.join() === "P11");
    const rm = GA.removePortsFromRules(eg, ["P1", "P2"]);
    check("removePortsFromRules: P1 out of P1+P5 with its rules kept, P2's group gone, the rest as it was",
      rm.includes("rules P5\n  match F1 to P20\n  to P21") && !/rules P2\b/.test(rm) && rm.includes("rules P11\n  to P22") && rm.includes("rules P9"), rm);
    const tkc = GA.readConfig("filter F1\n  ip.src == 10.0.0.1\nrules P1, P5\n  match F1 to P20\n  to P21\nrules P2\n  to P4\nmacro extend_grism\n  in P1-2\n  out P11\n  vlan_id_start 101\n");
    const tk1 = GA.extendGrismTakeover(tkc, tkc.rules[0]), tk2 = GA.extendGrismTakeover(tkc, tkc.rules[1]);
    check("extendGrismTakeover: a group partly taken (its rest named, its filtered first rule noted), a group wholly taken",
      tk1.ports.join() === "P1" && tk1.rest.join() === "P5" && !tk1.all && tk1.firstWins && tk2.all && !tk2.firstWins
      && GA.extendGrismTakeover(GA.readConfig("rules P9\n  to P8\n"), GA.readConfig("rules P9\n  to P8\n").rules[0]) === null);
    check("extendGrismPorts: the ports an extend_grism takes over",
      Object.keys(GA.extendGrismPorts(GA.readConfig("macro extend_grism\n  in P1-2\n  out P11\n  vlan_id_start 101\n"))).join() === "P1,P2");
    check("readConfig: a macro with lines under a field is left to the text", GA.readConfig("macro fec\n  ports P1\n    deeper x\n").macros[0].macroDef === null);
  }
  const P = (s) => GA.ruleProblems(R(s)).join();
  check("ruleProblems: load-balancing over an output is what x2s refuses", P("match F1 to O1, P5 load-balance") === "lbPortsOnly");
  check("ruleProblems: ... over nine ports too", P("to P1 P2 P3 P4 P5 P6 P7 P8 P9 load-balance") === "lbMax8"
    && P("to P1 P2 P3 P4 P5 P6 P7 P8 load-balance") === "");
  check("ruleProblems: an output may be copied to or failed over to", P("to O1, P5") === "" && P("to O1, P5 fast-failover") === "" && P("to drop") === "");
}
group("GRISM-A diff, ports, formats");
{
  const d = GA.diffLines("a\nb\nc\nd\n", "a\nc\nd\ne\n");
  check("diffLines: a removal and an addition", JSON.stringify(d.map((x) => x.t + x.s)) === JSON.stringify([" a", "-b", " c", " d", "+e"]));
  check("diffLines: line numbers on both sides", d[2].a === 3 && d[2].b === 2 && d[4].b === 4 && d[1].a === 2);
  check("diffLines: empty to something", GA.diffCounts(GA.diffLines("", "x\ny\n")).added === 2 && GA.diffLines("", "").length === 0);
  const big = Array.from({ length: 50 }, (_, i) => "l" + i).join("\n");
  const fd = GA.foldDiff(GA.diffLines(big, big.replace("l25", "X")));
  check("foldDiff folds the long unchanged runs", fd.filter((x) => x.t === "fold").length === 2 && fd.length === 10 && fd[0].t === "fold" && fd[0].n === 22);
  check("sameText ignores the trailing blanks", GA.sameText("a\n", "a") && !GA.sameText("a", "b"));
  check("errorLine: from the field or the message", GA.errorLine("x", 7) === 7 && GA.errorLine("line 12: oops") === 12 && GA.errorLine("x2s: no") === 0);
  check("comparePorts: natural order, lanes after their cage", ["P10", "P2", "P49_2", "P49", "P1", "P49_1"].sort(GA.comparePorts).join() === "P1,P2,P10,P49,P49_1,P49_2");
  const ports = [];
  for (let i = 1; i <= 48; i++) ports.push({ name: "P" + i, physical: "te-1/1/" + i });
  for (let i = 49; i <= 54; i++) ports.push({ name: "P" + i, physical: "xe-1/1/" + (i - 48) });
  ports.push({ name: "P49_1", physical: "xe-1/1/1.1" }, { name: "P55", physical: "me-1/1/1" });
  const g = GA.panelGroups(ports);
  check("panelGroups: SFP+, QSFP and the rest", g.map((x) => x.kind).join() === "sfp,qsfp,other");
  check("... odd cages on top, even below", g[0].top[0].name === "P1" && g[0].bottom[0].name === "P2" && g[0].top.length === 24
    && g[1].top.map((p) => p.name).join() === "P49,P51,P53");
  check("... a broken-out lane after the cages", g[1].lanes.map((p) => p.name).join() === "P49_1");
  check("fmtRate", GA.fmtRate(0) === "0" && GA.fmtRate(0.5) === "500 kbps" && GA.fmtRate(12.34) === "12.3 Mbps" && GA.fmtRate(2500) === "2.50 Gbps");
  check("fmtSpeed", GA.fmtSpeed(10000) === "10G" && GA.fmtSpeed(100) === "100M" && GA.fmtSpeed(0) === "");
  const w = { flows: "flows", groups: "groups", kept: "kept", changed: "changed", added: "added", removed: "removed", nothing: "none" };
  check("planText", GA.planText({ flows: { kept: 3, changed: 1, added: 0, removed: 0 }, groups: { kept: 0, added: 1, removed: 0 } }, w)
    === "flows 3 kept, 1 changed; groups 1 added" && GA.planText({ flows: {}, groups: {} }, w) === "none" && GA.planText(null, w) === "");
  check("revState", GA.revState({ rev: 5 }, 5, { rev: 5 }) === "pending" && GA.revState({ rev: 4, rolled_back: { ts: 1 } }, 5, null) === "rolledBack"
    && GA.revState({ rev: 5 }, 5, null) === "current" && GA.revState({ rev: 3, confirmed: { ts: 1 } }, 5, null) === "confirmed");
  check("memPct", GA.memPct([1000, 250]) === 75 && GA.memPct(null) === null);
  check("cpuParts: the whole box first, then the cores (the AS4610's two were drawn as three)",
    JSON.stringify(GA.cpuParts([11.6, 15, 8.2])) === '{"total":12,"cores":[15,8.2]}'
    && JSON.stringify(GA.cpuParts([7])) === '{"total":7,"cores":[]}' && JSON.stringify(GA.cpuParts(null)) === '{"total":null,"cores":[]}');
  check("roleOf", GA.roleOf(15) === "admin" && GA.roleOf(10) === "config" && GA.roleOf(5) === "operator" && GA.roleOf(1) === "view");
}
group("GRISM-A alert settings");
{
  const rules = GA.parseAlertRules({ rules: [{ id: "cpu", enable: true, threshold: 90, clear: 10, sustain: 60 },
    { id: "link_down", enable: false, sustain: 10 }, { id: "nope", enable: true }] });
  check("parseAlertRules keeps the known rules and their fields", rules.length === 2 && rules[1].enable === false && !("threshold" in rules[1]));
  check("alertRulesProblems: a clear margin at the threshold", GA.alertRulesProblems([{ id: "cpu", enable: true, threshold: 5, clear: 5, sustain: 0 }])
    .some((p) => p.field === "clear"));
  check("alertRulesProblems: a fractional sustain", GA.alertRulesProblems([{ id: "fan", enable: true, sustain: 1.5 }]).length === 1);
  check("alertRulesProblems: good rules", GA.alertRulesProblems(rules).length === 0);
  check("alertRulesPayload: numbers", JSON.stringify(GA.alertRulesPayload([{ id: "cpu", enable: true, threshold: "80", clear: "5", sustain: "30" }]))
    === JSON.stringify([{ id: "cpu", enable: true, threshold: 80, clear: 5, sustain: 30 }]));
  check("trapTargetsProblems", GA.trapTargetsProblems([{ host: "10.0.0.1", port: 162, community: "public" }, { host: "a b", port: 0, community: "" }])
    .map((p) => p.field).join() === "host,port,community");
  const m = GA.parseAlertEmail({ enable: false, server: "", to: [] }, "zh-TW");
  check("parseAlertEmail: a fresh set mails in the page's language", m.lang === "zh" && m.to === "" && m.password === "");
  check("alertEmailProblems: an enabled set must be whole", GA.alertEmailProblems({ ...m, enable: true }).join() === "server,from,to");
  check("alertEmailProblems: recipients one a line", GA.alertEmailProblems({ ...m, enable: true, server: "smtp.x.com", from: "a@x.com", to: "b@x.com\nc@x.com" }).length === 0
    && GA.alertEmailPayload({ ...m, to: "b@x.com\n c@x.com, " }).to.join() === "b@x.com,c@x.com");
  check("alertEmailSecurity: the usual port follows", GA.alertEmailSecurity({ port: 587 }, "ssl").port === 465 && GA.alertEmailSecurity({ port: 2525 }, "ssl").port === 2525);
  check("webhookProblems", GA.webhookProblems([{ name: "noc", url: "https://h/p" }, { name: "noc", url: "ftp://x" }]).map((p) => p.field).join() === "name,url");
  const tz = makeAT("zh-TW"), te = makeAT("en");
  check("versionRows: Studio after the agent", JSON.stringify(GA.versionRows({ "GRISM-A": "6.1.1", revision: "ab", agent: "0.21.4", picos: "4.3" }, "2.422.5"))
    === JSON.stringify([["GRISM-A", "6.1.1"], ["revision", "ab"], ["agent", "0.21.4"], ["Studio", "2.422.5"], ["picos", "4.3"]]));
  check("versionRows: at the end without an agent row", GA.versionRows({ x: "1" }, "2")[1][0] === "Studio" && GA.versionRows(null, "2").length === 1);
  check("alertText: a port without link, in Chinese", GA.alertText({ rule: "link_down", subject: "P1", value: true, detail: "in,out" }, tz) === "P1 沒有連線(封包處理的入口與出口)");
  check("alertText: drops, in English", GA.alertText({ rule: "in_drops", subject: "P2", value: 1.234, detail: 500 }, te) === "P2 drops 1.23% of what arrives (500 packets/s)");
  check("alertText: the ICMP check, with and without a configuration put in place",
    GA.alertText({ rule: "icmp", subject: "192.0.2.1", detail: "Fail" }, tz) === "ICMP 偵測目標 192.0.2.1 沒有回應(已套用 Fail)"
    && GA.alertText({ rule: "icmp", subject: "192.0.2.1", detail: "" }, te) === "The ICMP check's target 192.0.2.1 does not answer");
  check("alertText: an unknown rule keeps the agent's text", GA.alertText({ rule: "x", text: "as written" }, tz) === "as written");
}
group("GRISM-A automatic actions");
{
  const cat = { events: [{ n: 17, key: "link_down", group: "link", source: true }, { n: 34, key: "in_discarded_100", group: "traffic", source: true },
    { n: 40, key: "in_discarded_100000000", group: "traffic", source: true }],
  actions: [{ n: 1, key: "send_syslog", events: [17, 34, 40] }, { n: 8, key: "keep_enable_link", events: [1] }, { n: 7, key: "sync_link", events: [16, 17, 18, 31] }] };
  const tz = makeAT("zh-TW"), te = makeAT("en");
  // the System page's syslog targets as automatic actions (agent 0.18.0): event 100, 告警與事件紀錄 since agent 0.22.0
  const lt = GA.auLogTrigger();
  check("auLogTrigger: on 告警與事件紀錄, one syslog action to fill in", lt.Activate && lt.EventTypes.length === 1
    && lt.EventTypes[0] === GA.AU_LOG_EVENT && GA.AU_LOG_EVENT === 100 && lt.Actions.length === 1 && lt.Actions[0].ActionType === 1);
  check("its group comes first, with its words; the ICMP check's next", GA.AU_GROUPS[0] === "log" && tz("au.g.log") === "紀錄"
    && GA.AU_GROUPS[1] === "icmp" && tz("au.g.icmp") === "ICMP 偵測"
    && GA.auEventLabel(tz, 100, { events: [{ n: 100, key: "event_log", group: "log", source: true }] }) === "告警與事件紀錄(事件清單的每一筆)"
    && GA.auEventLabel(tz, 101, { events: [{ n: 101, key: "alert_log", group: "log", source: true }] }) === "告警紀錄(發生與解除)"
    && GA.auEventLabel(te, 102, { events: [{ n: 102, key: "icmp_down", group: "icmp", source: true }] }) === "The ICMP target stops answering");
  // agent 0.20.0 (the user: 送出syslog 就直接支援 選擇事件的系統紀錄以及告警紀錄 ... 其他不支援的就disable)
  const cat3 = { events: [100, 101, 102, 103, 17].map((n) => ({ n, group: n === 17 ? "link" : n > 101 ? "icmp" : "log", source: true })),
    actions: [{ n: 1, events: [100, 101] }, { n: 2, events: [17, 102, 103] }, { n: 7, events: [16, 17, 18, 31] }] };
  const ev = (acts) => { const s = GA.auAllowedEvents(cat3, acts.map((k) => ({ ActionType: k }))); return s ? [...s].sort((x, y) => x - y).join() : "all"; };
  check("auAllowedEvents: what the actions run for, every event while there is none", ev([1]) === "100,101" && ev([1, 2]) === "17,100,101,102,103"
    && ev([]) === "all", [ev([1]), ev([1, 2]), ev([])].join(" | "));
  check("auAllowedKinds / auFirstKind: a new action starts as one that runs", [...GA.auAllowedKinds(cat3, [102])].join() === "2"
    && GA.auAllowedKinds(cat3, []) === null && GA.auFirstKind(cat3, [17]) === 2 && GA.auFirstKind(cat3, [100]) === 1 && GA.auFirstKind(cat3, []) === 1);
  {
    const tgs = [{ name: "IPS", target: "192.168.2.1", port: "P1" }, { name: "", target: "10.9.0.1", port: "P5" }];
    check("icmpTriggerText: a trigger for one target says which; any target is said only when there are several",
      GA.icmpTriggerText(tz, { events: [102], targets: ["10.9.0.1"], actions: [{ kind: 2, on: true, file: "Fw.zip" }] }, tgs)
        === "ICMP 目標失去回應(10.9.0.1) → 套用 Fw"
      && GA.icmpTriggerText(tz, { events: [102], targets: ["192.168.2.1"], actions: [] }, tgs).startsWith("ICMP 目標失去回應(IPS (192.168.2.1)) → ")
      && GA.icmpTriggerText(tz, { events: [102], actions: [] }, tgs).startsWith("ICMP 目標失去回應(任一目標) → ")
      && GA.icmpTriggerText(tz, { events: [102], actions: [] }, tgs.slice(0, 1)).startsWith("ICMP 目標失去回應 → ")
      && GA.icmpTargetsText(tz, ["10.0.0.9"], tgs) === "10.0.0.9(目前不是偵測目標)",
      GA.icmpTriggerText(tz, { events: [102], targets: ["10.9.0.1"], actions: [] }, tgs));
    const f = GA.icmpForm({ enable: true, sip: "192.168.2.140", netmask: "255.255.255.0", port: "P1",
      targets: [{ name: "", target: "192.168.2.1", port: "", sip: "", netmask: "" },
                { name: "FW", target: "10.9.0.1", port: "P5", sip: "10.9.0.254", netmask: "255.255.255.0" }] });
    check("icmpForm: the first target's port from the rules when it names none, a target's own address as a.b.c.d/nn",
      f.targets[0].port === "P1" && f.targets[1].sip === "10.9.0.254/24" && GA.icmpSipText("10.0.0.1", "") === "10.0.0.1",
      JSON.stringify(f));
    const p = (x) => GA.icmpFormProblems(x).map((q) => q.i + ":" + q.field).join(",");
    check("icmpFormProblems: an address twice, a missing port with several targets, a bad own address, on with no target",
      p(f) === ""
        && p({ ...f, targets: [f.targets[0], { ...f.targets[1], target: "192.168.2.1" }] }) === "1:target"
        && p({ ...f, targets: [f.targets[0], { ...f.targets[1], port: "" }] }) === "1:port"
        && p({ ...f, targets: [{ ...f.targets[0], port: "" }] }) === ""
        && p({ ...f, targets: [f.targets[0], { ...f.targets[1], sip: "10.9.0.300/24" }] }) === "1:sip"
        && p({ ...f, targets: [f.targets[0], { ...f.targets[1], sip: "10.9.0.3/40" }] }) === "1:sip"
        && p({ ...f, targets: [] }) === "-1:targets" && p({ ...f, enable: false, targets: [] }) === "",
      p({ ...f, targets: [f.targets[0], { ...f.targets[1], port: "" }] }));
  }
  {
    const o = { port: "P5", priority: 65514, match: "", sources: [{ kind: "rules", name: "P5" }, { kind: "macro", name: "extend_grism" }],
      kept: { actions: "push_vlan:0x8100,set_field:105->vlan_vid,output:P53", by: { kind: "macro", name: "extend_grism" } },
      lost: [{ actions: "output:P6", by: { kind: "rules", name: "P5" } }] };
    check("overlapText: which of the two flows the switch keeps, in words",
      GA.overlapText(tz, o) === "P5:有兩條相同條件、相同優先權的流表(此埠有:規則 P5、巨集 extend_grism)。交換器只會保留巨集 extend_grism(+VLAN 105 → P53),規則 P5(→ P6)不會生效。"
        && GA.overlapText(tz, { ...o, sources: [], kept: { actions: "LOCAL", by: null }, lost: [{ actions: "", by: null }] })
          === "P5:有兩條相同條件、相同優先權的流表。交換器只會保留「→ local」,「丟棄」不會生效。"
        && GA.flowActionsText(te, "pop_vlan,output:P1,group:3") === "−VLAN → P1 → group 3",
      GA.overlapText(tz, o));
  }
  {
    const cfgA = GA.readConfig("filter F1\n  ip.src == 10.0.0.0/8\nrules P5\n  10 match F1 to P6\n  20 to P7\n  30 match F1 to P8\n");
    const r1 = GA.rulesReach(cfgA, cfgA.rules[0]);
    const cfgB = GA.readConfig("macro extend_grism\n  in P1-48\n  out P53\n  vlan_id_start 101\nrules P5\n  10 to P6\n");
    const r2 = GA.rulesReach(cfgB, cfgB.rules[0]);
    const cfgC = GA.readConfig("macro extend_grism\n  in P1-48\n  out P53\n  vlan_id_start 101\nfilter F1\n  ip.src == 10.0.0.0/8\nrules P5\n  10 match F1 to P6\n  20 match F1 to P7\nrules P5, P50\n  10 match F1 to P8\n");
    const r3 = GA.rulesReach(cfgC, cfgC.rules[0]), r4 = GA.rulesReach(cfgC, cfgC.rules[1]);
    const cfgD = GA.readConfig("filter F1\n  ip.src == 10.0.0.0/8\nrules P5\n  10 match F1 to P6\n");
    check("rulesReach: under a rule with no condition nothing is reached; the macro's ports; the fixed row",
      JSON.stringify(r1) === JSON.stringify({ dead: [2], why: { 2: "any" }, rest: "dead" })
        && JSON.stringify(r2) === JSON.stringify({ dead: [0], why: { 0: "macro" }, rest: "macro" })
        && JSON.stringify(r3) === JSON.stringify({ dead: [1], why: { 1: "macro" }, rest: "macro" })
        && JSON.stringify(r4) === JSON.stringify({ dead: [], why: {}, rest: "none" })
        && JSON.stringify(GA.rulesReach(cfgD, cfgD.rules[0])) === JSON.stringify({ dead: [], why: {}, rest: "none" }),
      JSON.stringify([r1, r2, r3, r4]));
  }
  {
    const one = (x) => JSON.stringify(GA.oneRuleWhy(GA.readConfig(x)));
    check("oneRuleWhy: match-mode v4/v6, or any filter on an IPv6 address, allows one rule an ingress",
      one("match-mode v4\n") === '{"mode":"v4"}' && one("match-mode none\n") === "null" && one("filter F1\n  ip.src == 10.0.0.1\nfilter F7\n  ipv6.src == fe80::1\n") === '{"filter":"F7"}'
      && one("filter F1\n  ipv6\n  eth.dst == e4:9d:73:9d:02:4c\n") === "null", one("filter F7\n  ipv6.src == fe80::1\n"));
    const c = GA.readConfig("output O3\n  port P5\nrules P5, P6\n  10 to P7\n");
    check("backToIngress: the destinations that are the ingress, an output's port too",
      GA.backToIngress(c, ["P5", "P6"], ["P6", "O3", "P7"]).join() === "P6,P5" && GA.backToIngress(c, ["P1-8"], ["P3"]).join() === "P3"
      && !GA.backToIngress(c, ["P5"], ["drop"]).length && !GA.backToIngress(c, ["P5"], ["P7", "O9"]).length);
  }
  check("icmpTriggerText: the check's events and what follows",
    GA.icmpTriggerText(tz, { events: [102], actions: [{ kind: 2, on: true, file: "Fail.zip" }] }) === "ICMP 目標失去回應 → 套用 Fail"
    && GA.icmpTriggerText(te, { events: [103], actions: [] }).startsWith("The ICMP target answers again → "),
    GA.icmpTriggerText(tz, { events: [102], actions: [{ kind: 2, on: true, file: "Fail.zip" }] }));
  check("a syslog server not filled in is a problem", GA.auProblems([lt], { ports: [], saved: [] })
    .some((p) => p.field === "SendSyslogDestinationIpAddress"));
  // 系統 › 狀態's services (Studio 2.418.0, the user: 狀態沒有目前服務的狀態)
  check("fmtSpan: days and hours, hours and minutes, minutes", GA.fmtSpan(tz, 3 * 86400 + 2 * 3600 + 59) === "3 天 2 小時"
    && GA.fmtSpan(te, 3700) === "1h 1m" && GA.fmtSpan(tz, 59) === "0 分" && GA.fmtSpan(tz, -5) === "0 分");
  check("svcState / svcNote: up, down, off and what the detail says",
    GA.svcState({ running: true }) === "up" && GA.svcState({ running: false, expected: true }) === "down"
    && GA.svcState({ running: false, expected: false }) === "off"
    && GA.svcNote(tz, { key: "sshd", running: true, detail: { from: "grism-a" } }) === "GRISM-A 提供的 OpenSSH"
    && GA.svcNote(tz, { key: "ntpd", running: true, detail: { synced: true, peer: "192.0.2.9" } }) === "已與 192.0.2.9 同步"
    && GA.svcNote(tz, { key: "ntpd", running: false, detail: {} }) === ""
    && GA.svcNote(te, { key: "snmpd", running: true, detail: { open: false } }) === "answers this box only"
    && GA.svcNote(tz, { key: "www", running: false, expected: false }) === "已由 GRISM-A agent 取代");
  // the chip's rule tables (agent 0.28.0)
  {
    const l = GA.flowTables({ flow_tables: [{ name: "ICAP", used: 97, max: 3070 }, { name: "VCAP", used: 470, max: 510 }, { name: "X", used: 0, max: 0 }] });
    const z = makeAT("zh-TW"), e = makeAT("en");
    check("GRISM-A: the flow tables, the fullest first", l.map((x) => `${x.name} ${x.pct} ${x.tone}`).join(",") === "VCAP 92.2 bad,ICAP 3.2 ok"
      && GA.flowTables({}) === null && GA.flowTables(null) === null && GA.flowTables({ flow_tables: [] }).length === 0);
    check("GRISM-A: a flow table's alert in words", GA.alertText({ rule: "flow_table", subject: "ICAP", value: 91.2, detail: "2800 of 3070" }, z) === "流表 ICAP 已使用 91.2%(2800 / 3070)"
      && GA.alertText({ rule: "flow_table", subject: "ICAP", value: 91.2, detail: "2800 of 3070" }, e) === "Flow table ICAP is 91.2% full (2800 / 3070)");
  }
  // a reboot asked for (agent 0.27.0): back once it has been gone and answers as one that booted since
  {
    const w0 = { since: 0, bootAt: -900000 };
    const still = { bootAt: -900500 }, out = { out: true, bootAt: null }, anew = { bootAt: 150000 };
    let w = GA.rebootNext(w0, 3000, still);
    const going = !w.gone && !w.ok && !GA.rebootNext(w0, 3000, out).ok;     // signed out before it went proves nothing
    w = GA.rebootNext(w, 9000, null);
    const gone = w.gone && !w.ok && !GA.rebootNext(w, 12000, still).ok;      // one lost answer, and still the old one
    check("GRISM-A: a reboot is over when the switch answers as one that booted since", going && gone
      && GA.rebootNext(w, 200000, out).ok && GA.rebootNext(w, 200000, anew).ok && GA.rebootNext({ ...w, bootAt: null }, 200000, anew).ok
      && !GA.rebootNext(w, 800000, null).timeout && GA.rebootNext(w, 900001, null).timeout && !GA.rebootNext(w, 900001, out).timeout
      && GA.bootTime({ uptime_s: 10 }, 50000) === 40000 && GA.bootTime({}, 5) === null);
    // what the switch, the manager and nobody answer: no session is a 404 (.140, 2026-12-16)
    const said = (status, o = {}) => async () => ({ ok: status === 200, status, headers: { get: (h) => (h === "x-gm-proxy" ? o.gm || null : null) }, json: async () => o.body });
    const g = { since: 0, bootAt: -900000, gone: true };
    Promise.all([said(404), said(401), said(200, { body: { uptime_s: 60 } }), said(502), said(502, { gm: "down" }), said(404, { gm: "no" }),
      async () => { throw new Error("no answer"); }].map((f) => GA.rebootStep(g, 200000, f))).then((r) =>
      check("GRISM-A: which answers mean the switch is back", r.map((x) => (x.ok ? 1 : 0)).join("") === "1110000"));
  }
  // going back to the Go console (agent 0.21.0): the agent answers 6.x, the Go www anything else, twice booted
  {
    const w0 = { to: "5.3.250711", since: 0, goback: true };
    const agent = { ok: true, status: 200, text: "6.1.261214.11" }, go = { ok: false, status: 404, text: "<html>" };
    let w = GA.fwGoBackNext(w0, 2000, agent);
    const before = !w.gone && !w.back;
    w = GA.fwGoBackNext(w, 5000, null);
    const gone = w.gone && GA.fwGoBackText(w).hint === "fw.go.rebooting";
    w = GA.fwGoBackNext(w, 100000, go);
    const seen = w.goSince === 100000 && !w.ok && GA.fwGoBackText(w).hint === "fw.go.settling";
    w = GA.fwGoBackNext(w, 160000, null);                       // the second reboot: the wait starts again
    const again = w.goSince === null;
    w = GA.fwGoBackNext(w, 300000, go);
    w = GA.fwGoBackNext(w, 300000 + GA.FW_GOBACK_SETTLE - 1, go);
    const notYet = !w.ok;
    w = GA.fwGoBackNext(w, 300000 + GA.FW_GOBACK_SETTLE, go);
    const back = GA.fwGoBackNext(GA.fwGoBackNext(w0, 5000, null), 30000, agent);
    const stuck = GA.fwGoBackNext(w0, 70000, agent);
    const late = GA.fwGoBackNext({ ...w0, gone: true }, GA.FW_GOBACK_TIMEOUT + 1, null);
    check("fwGoBackNext: the agent stops, the Go www answers, a second reboot restarts the wait, done after it settles; the agent back is a failure",
      before && gone && seen && again && notYet && w.ok && GA.fwGoBackText(w).title === "fw.go.ok"
      && back.back === "6.1.261214.11" && GA.fwGoBackText(back).title === "fw.go.failed" && stuck.back === "6.1.261214.11"
      && late.timeout && GA.fwGoBackText(late).title === "fw.go.timeout", [before, gone, seen, again, notYet, w, back, stuck, late]);
  }
  // a port bound to 127.0.0.1 alone (the user, 2026-12-14: 封包轉送(Open vSwitch) 這個沒有對外開放 要註明)
  const ovsS = { key: "ovs", running: true, ports: ["10010/udp"], local: ["10010/udp"], detail: { vswitchd: true, ovsdb: true } };
  check("svcNote / svcPortLocal: a service listening on loopback alone is not open to the network; an older agent says nothing",
    GA.svcNote(tz, ovsS) === "不對外開放:只在交換器本機(127.0.0.1)監聽,外部連不到"
    && GA.svcNote(tz, { ...ovsS, ports: [], local: [] }) === "不對外開放:沒有監聽任何網路埠"
    && GA.svcNote(tz, { ...ovsS, local: undefined }) === ""
    && GA.svcNote(tz, { ...ovsS, detail: { vswitchd: true, ovsdb: false } }) === "ovsdb-server 未執行"
    && GA.svcNote(tz, { key: "agent", running: true, ports: ["443/tcp", "80/tcp"], local: [] }) === ""
    && GA.svcNote(te, { key: "agent", running: true, ports: ["443/tcp", "8080/tcp"], local: ["8080/tcp"] }) === ""
    && GA.svcPortLocal(ovsS, "10010/udp") && !GA.svcPortLocal({ ports: ["22/tcp"] }, "22/tcp"));
  // a trigger read as a line (Studio 2.417.0, the user: 自動動作 設定有點太複雜)
  const cat2 = { events: [16, 17, 18, 31].map((n, i) => ({ n, key: ["link_change", "link_down", "link_up", "admin_state"][i], group: "link", source: true }))
    .concat([{ n: 5, key: "login", group: "access", source: true }, { n: 6, key: "login_failed", group: "access", source: true },
      { n: 7, key: "logout", group: "access", source: true }]) };
  check("auEventsSummary: a whole group in a word, the rest by name, a count past the limit, nothing chosen said so",
    GA.auEventsSummary(tz, [16, 17, 18, 31, 5], cat2) === "任何埠事件、有人登入" && GA.auEventsSummary(te, [17, 5, 6], cat2) === "A port's link goes down, Someone signs in, A sign-in fails"
    && GA.auEventsSummary(tz, [16, 17, 5, 6], cat2, 3) === "埠連線狀態改變、埠斷線、有人登入、另 1 項" && GA.auEventsSummary(tz, [], cat2) === "尚未選擇事件"
    && GA.auEventsSummary(tz, [99], cat2) === "#99", [GA.auEventsSummary(tz, [16, 17, 18, 31, 5], cat2), GA.auEventsSummary(te, [17, 5, 6], cat2),
      GA.auEventsSummary(tz, [16, 17, 5, 6], cat2, 3), GA.auEventsSummary(tz, [], cat2), GA.auEventsSummary(tz, [99], cat2)].join(" | "));
  check("auActionSummary: what it does and to what, off said first",
    GA.auActionSummary(tz, { ActionType: 1, Activate: true, SendSyslogDestinationIpAddress: "10.0.0.9", SendSyslogDestinationPort: 5514 }) === "送 syslog 到 10.0.0.9:5514"
    && GA.auActionSummary(tz, { ActionType: 1, Activate: false, SendSyslogDestinationIpAddress: "" }) === "(停用)送 syslog(尚未填伺服器)"
    && GA.auActionSummary(tz, { ActionType: 7, Activate: true, LinkStateTargetPort: ["P2", "P3"], LinkStateWatchPort: ["P1"] }) === "P2、P3 跟著觸發埠開關(觸發埠 P1)"
    && GA.auActionSummary(te, { ActionType: 6, Activate: true, LinkStateTargetPort: [] }) === "disable (no port yet)"
    && GA.auActionSummary(tz, { ActionType: 3, Activate: true, SetRemoteTaskHostname: "10.1.1.1", SetRemoteTaskFilename: "a.zip" }) === "在 10.1.1.1 套用 a",
    GA.auActionSummary(tz, { ActionType: 7, Activate: true, LinkStateTargetPort: ["P2", "P3"], LinkStateWatchPort: ["P1"] }));
  check("AU_TEMPLATES: each makes triggers with one action (a blank one none); no syslog on anything but the logs; every kind in one group",
    GA.AU_TEMPLATES.every(([k]) => { const xs = GA.auFromTemplate(k); return tz("au.tpl." + k) !== "au.tpl." + k && xs.length >= 1
      && xs.every((x) => x.Actions.length === (k === "blank" ? 0 : 1) && Array.isArray(x.EventTypes)
        && x.Actions.every((a) => a.ActionType !== 1 || x.EventTypes.every((n) => n === 100 || n === 101))); })
    && GA.auFromTemplate("icmpSwitch").map((x) => x.EventTypes.join()).join("|") === "102|103" && GA.auFromTemplate("nope").length === 0
    && GA.AU_KIND_GROUPS.flatMap(([, ks]) => ks).sort((x, y) => x - y).join() === Object.keys(GA.AU_KINDS).join());
  check("every kind of action says what it does, in both languages (the user: 不是很清楚用法 請描述詳細一點)",
    Object.values(GA.AU_KINDS).every((k) => tz("au.kh." + k) !== "au.kh." + k && te("au.kh." + k) !== "au.kh." + k && tz("au.kh." + k).length > 40)
    && /觸發埠 P1、埠 P2/.test(tz("au.kh.sync")) && tz("au.kh.portNote") !== "au.kh.portNote");
  check("auEventLabel: its words, a traffic event's threshold short", GA.auEventLabel(tz, 17, cat) === "埠斷線"
    && GA.auEventLabel(te, 34, cat) === "In: drops > 100 pps" && GA.auEventLabel(te, 40, cat) === "In: drops > 100M pps" && GA.auEventLabel(te, 99, cat) === "#99");
  check("auRunsFor: an every-second action never runs for a port event", !GA.auRunsFor(cat, 8, [17]) && GA.auRunsFor(cat, 7, [17]) && GA.auRunsFor(cat, 1, [34]));
  const a = GA.auChangeKind({ ActionType: 6, Activate: false, LinkStateWatchPort: ["P1"], LinkStateTargetPort: ["P2"] }, "10");
  check("auChangeKind: the ports kept, the new kind's fields added", a.ActionType === 10 && a.LinkStateTargetPort.join() === "P2" && !("LinkStateWatchPort" in a)
    && a.LinkStateSyncUpPort === "" && a.Activate === false);
  const tr = [{ Name: "x", Activate: true, EventTypes: [17], Actions: [
    { ActionType: 1, Activate: true, SendSyslogDestinationIpAddress: "10.0.0", SendSyslogDestinationPort: "514", SendSyslogSourcePort: 0 },
    { ActionType: 2, Activate: true, LinkStateWatchPort: ["P1"], SetLocalTaskFilename: "gone.zip" },
    { ActionType: 3, Activate: true, SetRemoteTaskHostname: "10.0.0.2", SetRemoteTaskPort: 443, SetRemoteTaskUsername: "u", SetRemoteTaskPasswordHash: "", SetRemoteTaskFilename: "a.zip" },
    { ActionType: 6, Activate: true, LinkStateWatchPort: ["P9"], LinkStateTargetPort: [] },
    { ActionType: 1, Activate: false, SendSyslogDestinationIpAddress: "", SendSyslogDestinationPort: 514, SendSyslogSourcePort: 0 }] }];
  check("auProblems: what an action switched on lacks; one switched off is let be",
    GA.auProblems(tr, { ports: ["P1", "P2"], saved: ["Normal.zip"] }).map((p) => p.ai + ":" + p.field).join()
      === "0:SendSyslogDestinationIpAddress,1:SetLocalTaskFilename,2:Password,3:LinkStateTargetPort,3:LinkStateWatchPort");
  const pl = GA.auPayload([{ Activate: true, EventTypes: ["17"], Actions: [{ ActionType: "3", SetRemoteTaskPort: "8443", Password: "pw", SetRemoteTaskPasswordHash: "keep:ab" },
    { ActionType: 3, SetRemoteTaskPort: 443, Password: "", SetRemoteTaskPasswordHash: "keep:ab" }] }]);
  check("auPayload: numbers as numbers; a typed password goes, else the one kept",
    pl[0].EventTypes[0] === 17 && pl[0].Actions[0].SetRemoteTaskPort === 8443 && pl[0].Actions[0].Password === "pw" && !("SetRemoteTaskPasswordHash" in pl[0].Actions[0])
      && pl[0].Actions[1].SetRemoteTaskPasswordHash === "keep:ab" && !("Password" in pl[0].Actions[1]));
}
group("GRISM-A words");
{
  const en = Object.keys(AI18N.en), zh = Object.keys(AI18N["zh-TW"]);
  check("both languages have the same keys", en.length === zh.length && en.every((k) => k in AI18N["zh-TW"]));
  // a page or a button is named as the English page names it (2.453.1); 中文 is the language's own name
  check("no English entry holds Chinese", en.filter((k) => k !== "mail.langZh" && /[\u4e00-\u9fff]/.test(AI18N.en[k])).length === 0);
  check("nor does the device Studio's English", Object.keys(I18N.en).filter((k) => k !== "set.mailLangZh" && /[\u4e00-\u9fff]/.test(I18N.en[k])).length === 0);
  check("no Chinese entry still holds the English text", en.filter((k) => AI18N.en[k] === AI18N["zh-TW"][k]
    && /[a-z]{4}/.test(AI18N.en[k]) && !["app.title", "cfg.openflow"].includes(k)).length === 0);
  const src = readFileSync(new URL("./grisma/GrismA.jsx", import.meta.url), "utf8");
  const used = [...src.matchAll(/\bt\("([a-zA-Z]+\.[a-zA-Z0-9.-]+)"/g)].map((m) => m[1]).filter((k) => !k.endsWith("."));
  const missing = [...new Set(used)].filter((k) => !(k in AI18N.en));
  check("every key the page uses is in the dictionary" + (missing.length ? ": " + missing.join(", ") : ""), missing.length === 0);
  const zhVals = Object.values(AI18N["zh-TW"]).join("");
  check("the Chinese words are Traditional", !/[这们设备连删机过录选项检认组规则]/.test(zhVals));
}

/* ---------- the firmware images the device keeps (pywww fwkeep.py, 2.411.0) ---------- */
group("firmware kept to go back to");
{
  const st = {
    running: { version: "6.6.261210.1", revision: "66b4b385f488505f1619840e415bbf25eee1f4f9" }, model: "T12S-MEC",
    current: { version: "6.6.261210.1", revision: "66b4b385", file: "img-a.tgz", size: 59329273 },
    previous: { version: "6.6.261209.2", revision: "69b593cf", kept: 1765300000, via: "upload", who: "gmadmin", size: 59329273 },
    pending: null, note: null, running_kept: true, can_rollback: true, why: "",
  };
  const v = C.firmwareKeptView(st);
  check("the image to go back to and the running one read", v.back.version === "6.6.261209.2" && v.running === "6.6.261210.1"
    && v.canBack && v.runningKept && v.why === "" && v.pending === null && v.note === "");
  const none = C.firmwareKeptView({ ...st, previous: null, can_rollback: false, why: "no earlier firmware is kept on this box" });
  check("nothing kept: no image, cannot go back, the device's reason kept", none.back === null && !none.canBack
    && none.why === "no earlier firmware is kept on this box");
  const up = C.firmwareKeptView({ ...st, pending: { kind: "update", name: "grism-bin-T12S-MEC-6.6.261211.1.tgz" }, can_rollback: false, why: "an update is on its way (x): wait until the box runs it" });
  check("an update on its way names its file and blocks going back", up.pending.kind === "update"
    && up.pending.name === "grism-bin-T12S-MEC-6.6.261211.1.tgz" && !up.canBack);
  const rb = C.firmwareKeptView({ ...st, pending: { kind: "rollback", to: { version: "6.6.261209.2" } } });
  check("a going-back on its way names the version", rb.pending.kind === "rollback" && rb.pending.version === "6.6.261209.2");
  check("can_rollback without an image is not offered", !C.firmwareKeptView({ ...st, previous: null }).canBack);
  check("a note of an image that was not kept", C.firmwareKeptView({ ...st, note: { at: 1, text: "not kept: x" } }).note === "not kept: x");
  check("not a status: null", C.firmwareKeptView(null) === null && C.firmwareKeptView({}) === null && C.firmwareKeptView("x") === null);
  check("older: by parts", C.firmwareOlder("6.6.261209.2", "6.6.261210.1") && !C.firmwareOlder("6.6.261210.1", "6.6.261209.2")
    && C.firmwareOlder("7.6.260922", "7.6.260922.1") && !C.firmwareOlder("7.6.260922.1", "7.6.260922.1")
    && C.firmwareOlder("6.6.261210.1", "7.6.260101.1"));
  check("kept time as YYYY-MM-DD HH:MM", /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(C.fwKeptTime(1765300000)) && C.fwKeptTime(0) === "");
  const zh = (x) => C.deviceMsg(x, "zh-TW");
  check("the refusals read in Chinese", zh("no earlier firmware is kept on this box") === "這台裝置沒有保留更早的韌體"
    && zh("the box already runs 6.6.261210.1") === "裝置已經在執行 6.6.261210.1"
    && zh("the kept image is for G8S-MEC, this box is T12S-MEC") === "保留的映像是 G8S-MEC 用的,這台是 T12S-MEC"
    && zh("an update is on its way (grism-bin.tgz): wait until the box runs it").startsWith("有一個更新正在進行(grism-bin.tgz)")
    && zh("the kept image of 6.6.261209.2 is damaged (its md5 is not what was kept)").startsWith("6.6.261209.2 的保留映像已損壞"));
  check("the note of an image not kept reads in Chinese",
    zh("not kept: the image needs 57 MB and 1434 MB must stay free, 300 MB is free on /usr/local/grism/firmware")
      === "沒有保留:映像需要 57 MB,且 /usr/local/grism/firmware 至少要留 1434 MB 空間,目前只剩 300 MB");
  const jsx = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  check("the card reads get_firmware_kept and goes back by POST rollback_firmware",
    /fetch\("\/grism\/task\/get_firmware_kept"/.test(jsx) && /fetch\("\/grism\/task\/rollback_firmware", \{ method: "POST"/.test(jsx));
  check("going back is waited for like an update", /if \(k === "fwBack"\) \{[\s\S]{0,400}setWait\(fwWait\(\)\)/.test(jsx));
  const keys = ["set.fwBack", "set.fwBackNote", "set.fwBackTo", "set.fwBackNone", "set.fwBackTitle", "set.fwBackBody", "set.fwBackBodyR",
    "set.fwBackOlder", "set.fwBackNoForward", "set.fwBackRefused", "set.fwBackPending", "set.fwBackPendingRb", "set.fwBackRunningKept",
    "set.fwBackRunningNotKept", "set.fwBackVia.upload", "set.fwBackVia.online"];
  check("every string in both languages", keys.every((k) => I18N.en[k] && I18N["zh-TW"][k] && I18N.en[k] !== I18N["zh-TW"][k]));
}

group("GRISM-A Studio through GRISM Manager");
{
  const res = (status, text, headers = {}) => ({ ok: status < 300, status, text: async () => text, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
  const w0 = { goback: true, since: 0, to: "5.3.250711" };
  const viaMgr = await GA.fwGoBackStep(w0, 70000, async () => res(502, "AH6T48: unreachable", { "x-gm-proxy": "unreachable" }));
  check("go-back wait: the manager's own 502 is nothing answering", viaMgr.gone && !viaMgr.goSince);
  const goAns = await GA.fwGoBackStep(w0, 70000, async () => res(401, '{"ErrorMessage":"Unauthorized"}'));
  check("go-back wait: the Go console's 401 passed on by the manager is an answer", goAns.gone && goAns.goSince === 70000);
  const ga = readFileSync(new URL("./grisma/GrismA.jsx", import.meta.url), "utf8");
  { const bar = [...ga.match(/const TABS = (\[.*\]);/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    for (const l of ["zh-TW", "en"]) check(`GRISM-A's bar has GRISM Studio's names in its order (${l})`,
      bar.map((k) => makeAT(l)("tab." + k)).join() === ["overview", "pipeline", "traffic", "system"].map((k) => makeT(l)("ws." + k)).join(), bar.map((k) => makeAT(l)("tab." + k))); }
  check("GRISM-A: the pages of 封包處理 and 流量統計 are the bar's second row, as 系統's", (ga.match(/<SubTabs ctx=/g) || []).length === 2 && /createPortal\(/.test(ga)
    && (ga.match(/className="mgr-subnav/g) || []).length === 2);        // 告警與事件's and 設定's: a third row, under one of 系統's
  const main = readFileSync(new URL("./grisma/main.jsx", import.meta.url), "utf8");
  check("GRISM-A: api-base.js is imported before anything can fetch", /^import "\.\.\/api-base\.js";/.test(main));
  check("GRISM-A: every link to the switch goes through apiUrl()", !/href=(?:"\/|\{`\/|\{"\/)/.test(ga));
  check("GRISM-A: the way back to the manager, as GRISM Studio has it", /MANAGER && \(\s*<a className="mgr-back"/.test(ga));
  const zh = makeAT("zh-TW"), en = makeAT("en");
  check("GRISM-A: the manager link's words in both languages", ["mgr.back", "mgr.backTip", "mgr.node", "mgr.via"].every((k) => zh(k) !== k && en(k) !== k && zh(k) !== en(k)));
  const vite = readFileSync(new URL("../vite.grisma.config.js", import.meta.url), "utf8");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  check("GRISM-A build: names its version and kind, and is signed", /grism-studio-version/.test(vite) && /content: 'grisma'/.test(vite)
    && /sign-dist\.mjs dist-grisma/.test(pkg.scripts["build:grisma"]));
}

/* ---------- the settings' search (2.458.0) ---------- */
{
  const { SETTINGS, SETTING_SECTIONS, searchSettings } = await import("./settings-index.js");
  const zh = makeT("zh-TW"), en = makeT("en");
  const src = readFileSync(new URL("./GrismStudio.jsx", import.meta.url), "utf8");
  const keysOf = (c) => [c.t, ...(c.n ?? []), ...(c.f ?? []).map((f) => [f].flat()[0])];
  const flat = (k) => k[0] !== "=";
  check("settings search: every name in the index is a text in both languages", SETTINGS.flatMap(keysOf).filter(flat).filter((k) => zh(k) === k || en(k) === k).length === 0);
  // the page's own source, section by section: a card or a label that is not in the index cannot be found
  const at = [...src.matchAll(/^      \{section === "(\w+)" && \(/gm)].map((m) => [m[1], m.index]);
  const end = src.indexOf("{confirm && (", at.at(-1)[1]);
  check("settings search: the page's sections are the index's", JSON.stringify([...new Set(at.map((x) => x[0]))].sort()) === JSON.stringify(Object.keys(SETTING_SECTIONS).sort()));
  const LABEL = [/<span>\{tr\("([\w.]+)"\)\}<\/span>/g, /\/> \{tr\("([\w.]+)"\)\}/g, /oattr-subhead">\{tr\("([\w.]+)"\)/g, /sdw-ports-label">\{tr\("([\w.]+)"\)/g, /\["\w+", ?"((?:set|snmp|stg)\.\w+)"/g];
  const missing = [];
  at.forEach(([s, from], i) => {
    const body = src.slice(from, at[i + 1]?.[1] ?? (end > 0 ? end : src.length)), mine = SETTINGS.filter((c) => c.s === s), known = new Set(mine.flatMap(keysOf));
    for (const m of body.matchAll(/sys-card-title[^>]*>\{tr\("([\w.]+)"\)/g)) if (!mine.some((c) => c.t === m[1])) missing.push(`${s}: card ${m[1]}`);
    for (const re of LABEL) for (const m of body.matchAll(re)) if (!known.has(m[1])) missing.push(`${s}: ${m[1]}`);
  });
  check("settings search: every card and label of the page is in the index" + (missing.length ? " -- " + [...new Set(missing)].join(", ") : ""), missing.length === 0);
  const all = { admin: true, cpss: true }, q = (s, needs = all, t = zh, o = en) => searchSettings(s, t, o, needs);
  const top = (s, n) => q(s, n)[0]?.t, fields = (s, card) => (q(s).find((r) => r.t === card)?.fields ?? []).map((f) => f.key);
  check("settings search: names in either language, Chinese with or without its spaces", top("名稱伺服器") === "set.nameServers" && top("time servers") === "set.timeServers" && fields("IP位址", "set.mgmtIP").includes("set.ip") && fields("ｇateway", "set.mgmtIP").includes("set.gateway"));
  check("settings search: the words people use", top("重開機") === "set.power" && fields("重開機", "set.power").includes("set.reboot") && top("白名單") === "set.mgmtAccess" && top("smtp") === "set.mailTitle" && q("port").findIndex((r) => r.t === "set.jumpPorts") < 5 && top("國別") === "set.flow" && top("tacacs") === "=TACACS+");
  check("settings search: a configuration name, any part of it", top("tryRunXmltoGdp") === "set.liveUpdate" && q("cachebase")[0].fields[0].key === "set.flowV4Size" && q("cachebase")[0].fields[0].name === "flowCacheBaseSize");
  check("settings search: a short Latin word only where a word begins", !q("ip").some((r) => r.fields.some((f) => f.key === "tf.desc")) && !q("ip").some((r) => r.t === "set.timezone"));
  check("settings search: every word must be on the card", q("snmp 密碼")[0].t === "set.snmp" && q("snmp 密碼").length === 1 && q("syslog 埠").some((r) => r.t === "set.lgSyslogTitle") && q("dns 風扇").length === 0 && fields("snmp 帳號", "set.snmp").includes("snmp.v3Name"));
  check("settings search: nothing asked lists the page in its order", q("").length === SETTINGS.length && q("  ")[0].t === "set.mgmtIP" && q("").every((r, i, a) => i === 0 || r.s === a[i - 1].s || !a.slice(0, i).some((x) => x.s === r.s)));
  check("settings search: only what the device and the account have", !q("cpss", { admin: true, cpss: false }).some((r) => r.s === "switchif") && !q("韌體", { admin: false }).some((r) => r.t === "set.fwManual") && q("密碼", { admin: false })[0].t === "set.acctChangePw");
}

/* ---------- GRISM Manager: Bypass switching (2.486.0) ---------- */
group("GRISM Manager: Bypass switching");
{
  const set = { enabled: true, iface: "ens20", target: "192.168.2.150", interval: 1, timeout: 1, misses: 3, answers: 5, switches: [{ node: 7, down: "working", up: "" }] };
  const v = { settings: set, enabled: true, state: "up", missed: 0, local: "", results: {}, interfaces: [{ iface: "ens18", addresses: ["192.168.1.56/24"] }, { iface: "ens20", addresses: ["192.168.2.56/24"] }, { iface: "docker0", addresses: [] }, { iface: "veth12", addresses: [] }] };
  const f = MG.bypassForm(set), ed = (x, w = v) => MG.bypassEdit(w, { ...f, ...x });
  check("bypass: nothing changed, nothing to send", ed({}).body === null && ed({}).missing.length === 0 && ed({ interval: "1.0", target: " 192.168.2.150 " }).body === null);
  check("bypass: numbers go out as numbers", (() => { const b = ed({ interval: "0.5", timeout: "0.3", misses: "4" }).body; return b.interval === 0.5 && b.timeout === 0.3 && b.misses === 4 && b.switches[0].down === "working"; })());
  check("bypass: when it switches", ed({}).span.join() === "3,4" && ed({ interval: "0.5", timeout: "0.2", misses: "5" }).span.join() === "2.2,2.7" && ed({ misses: "" }).span === null);
  check("bypass: what is missing", ed({ iface: "", target: "" }).missing.join() === "iface,target" && ed({ timeout: "2" }).missing.join() === "timeout" && ed({ misses: "0" }).missing.join() === "numbers" && ed({ switches: [{ node: 7, down: "", up: "" }] }).missing.join() === "rows"
    && ed({ enabled: false, iface: "", target: "" }).missing.length === 0);
  check("bypass: the interface's IP is the host's: shown, and asked for where there is none", (() => { const w = { ...v, interfaces: [...v.interfaces, { iface: "ens21", addresses: [] }] };
    return ed({}).own === "192.168.2.56/24" && ed({ iface: "ens21" }, w).missing.join() === "address" && ed({ iface: "ens21" }, w).ask === null && !("address" in ed({ misses: "4" }).body)
      && ed({ misses: "4" }, { ...v, interfaces: [{ iface: "ens20", addresses: [] }] }).body !== null; })());                  // watched already, and its address went with the link
  check("bypass: a test asks with what is on the page", JSON.stringify(ed({ target: "192.168.2.9", timeout: "0.2" }).ask) === '{"iface":"ens20","target":"192.168.2.9","timeout":0.2}' && ed({ target: "" }).ask === null && ed({ enabled: false }).ask !== null);
  check("bypass: the interfaces offered", MG.bypassIfaces(v).map((i) => i.iface).join() === "ens18,ens20" && MG.bypassIfaces(v, "docker0").length === 3);
  const st = (x) => MG.bypassState({ ...v, ...x }).id;
  check("bypass: where it stands", [{}, { enabled: false }, { state: "wait" }, { missed: 2 }, { state: "down", local: "x" }, { local: "x" }].map(st).join() === "up,off,wait,miss,down,local");
  check("bypass: a configuration the switch lacks", MG.bypassLacks({ down: "a", up: "b" }, { names: ["b"] }).join() === "a" && MG.bypassLacks({ down: "a", up: "" }, { error: "offline" }).length === 0);
  const zh = makeMT("zh-TW"), say = (x) => { const m = MG.bypassSay(x); return m && Object.entries(m.x).reduce((a, [k, n]) => a.replace(`{${k}}`, n), zh(m.key)); };
  check("bypass: the manager's words in the page's language", say("GRISM address 192.168.3.1 is not on 192.168.2.0/24: there is no gateway on this interface") === "192.168.3.1 不在 192.168.2.0/24 網段內,這個介面沒有閘道"
    && say("ens21 has no IP address") === "本機的 ens21 沒有 IP(在「設定 › 一般」設定)" && say("192.168.2.56 is this host's own address there") === "192.168.2.56 是本機自己的位址" && say("192.168.2.150 answers again") === "192.168.2.150 已恢復回應"
    && say("q16 is not a GRISM-A switch of this manager") === "q16 不是平台上的 GRISM-A" && say("something new") === null);
  const sayAll = (x) => say(x) ?? x, tried = (ms, why = "") => { const r = MG.bypassTried({ target: "192.168.2.150", asked: ms.length, ms, why }, sayAll); return r.tone + "|" + Object.entries(r.x).reduce((a, [k, n]) => a.replaceAll(`{${k}}`, n), zh(r.key)); };
  check("bypass: what a test of the answer found", tried([0.4, 0.6]) === "ok|2 次都有回應,平均 0.5 毫秒,最慢 0.6 毫秒。" && tried([0.4, null, null], "no answer") === "warn|3 次中有 1 次回應。"
    && tried([null, null], "no answer to ARP") === "bad|192.168.2.150 沒有回應:ARP 沒有回應。請檢查接線、IP,以及 GRISM 端的回應設定(見下方)。" && tried([null], "ens20 is switched off on this host") === "bad|本機無法詢問:本機的 ens20 是關閉的。");
  const rec = (kind, data, node = null) => { const x = MG.bypassLogRow({ kind: "bypass." + kind, data, node, text: "as it was" }, zh, sayAll); return x.title + "|" + x.detail; };
  check("bypass: every step of a switching has its line", rec("down", { target: "192.168.2.150", missed: 5, why: "no link" }) === "192.168.2.150 沒有回應|連續 5 次未回應:沒有連線" && rec("up", { target: "192.168.2.150" }) === "192.168.2.150 恢復回應|" && rec("up", { target: "1.2.3.4", first: true }) === "1.2.3.4 有回應,開始監看|"
    && rec("switch", { config: "working", took: 0.43, rev: 12, tries: 1 }, "A1") === "A1 切換到 working|0.43 秒 · 版次 12" && rec("switch", { config: "working", took: 3.1, rev: 13, tries: 4 }, "A1") === "A1 切換到 working|3.1 秒 · 版次 13 · 第 4 次嘗試" && rec("switch", { config: "working", same: true, took: 0.1 }, "A1") === "A1 原本就是 working|0.1 秒"
    && rec("fail", { config: "working", why: "HTTP 500" }, "A1") === "A1 沒有切換到 working,持續重試|HTTP 500" && rec("left", { config: "working", why: "192.168.2.150 answers again" }, "A1") === "A1 沒有切換到 working,已停止重試|192.168.2.150 已恢復回應"
    && rec("local", { why: "ens20 is switched off on this host" }) === "本機無法詢問|本機的 ens20 是關閉的" && rec("up", {}) === "as it was|" && MG.bypassLogRow({ kind: "bypass.switch", data: { config: "working" }, node: null, text: "A9: switched to working (0.4 s)" }, zh, sayAll).title === "A9 切換到 working");
  const w = (kind, subject, data, node = "A1") => { const x = MG.noticeWords({ kind, subject, data, node, text: "?" }, zh); return x.title + "|" + x.detail; };
  check("bypass: at the bell", w("bypass.down", "192.168.2.150", { to: [{ node: "A1", name: "working" }, { node: "A2", name: "disable_all" }] }) === "192.168.2.150 沒有回應心跳|A1 → working, A2 → disable_all"
    && w("bypass.fail", "working", { why: "HTTP 500" }) === "A1 沒有切換到 working|HTTP 500" && w("bypass.unready", "working", { name: "working" }) === "A1 沒有儲存設定檔 working|"
    && w("bypass.unready", "ens20", { why: "ens20 is switched off on this host" }) === "本機無法送出 Bypass 心跳|本機的 ens20 是關閉的" && MG.noticeGo({ source: "bypass", kind: "bypass.down" }, () => true, 10).tab === "bypass"
    && MG.noticeGo({ source: "bypass", kind: "bypass.down" }, () => false, 15).tab === "events");
  // one of the features (0.46.0): its row, and what is there only while it is on
  const { cardsOf: bpCards } = await import("./manager/mgr-settings-index.js"), row = (x) => ({ name: "bypass", installed: null, enabled: false, running: false, removing: false, error: "", host: null, ...x });
  check("bypass: a feature like the others, off until switched on", MG.featureState(row({})) === "never" && MG.featureState(row({ enabled: true, running: true })) === "on" && MG.featureState(row({}), "bypass") === "installing");
  check("bypass: its cards are found while it is on", bpCards("bypass", { admin: true, config: true, bypass: true }).length === 3 && bpCards("bypass", { admin: true, config: true, bypass: false }).length === 0);
  check("bypass: its notices say when it is off", MG.NOTICE_GROUPS.find((g) => g.id === "bypass").needs.join() === "bypass" && MG.NOTICE_GROUPS.filter((g) => g.needs).every((g) => zh("nt.need." + g.id) !== "nt.need." + g.id));
  check("bypass: a refusal while it is off, in the page's words", say("bypass switching is switched off on this manager: an administrator switches it on under Settings › Features and licences") === "Bypass 切換已停用,請由管理員在「功能與授權」啟用");
  // every refusal of the manager's that a person can meet has words here
  const py = "/data/grism-manager/grism_manager/bypass.py";
  if (existsSync(py)) {
    const faults = [...readFileSync(py, "utf8").matchAll(/return f"([^"]+)"/g)].map((m) => m[1].replace(/\{iface\}/g, "ens20").replace(/\{target\}/g, "1.2.3.4").replace(/\{own\[0\]\.network\}/g, "1.2.4.0/24")).filter((x) => !x.includes("|") && !x.includes("{"));
    check("bypass: each fault of the manager's host has words", faults.length >= 3 && faults.every((x) => MG.bypassSay(x)), faults.filter((x) => !MG.bypassSay(x)));
  }
}

/* ---------- GRISM Manager's settings' search (2.462.0) ---------- */
{
  const { searchSettings } = await import("./settings-index.js"), { MGR_SETTINGS, MGR_SECTIONS } = await import("./manager/mgr-settings-index.js");
  const zh = makeMT("zh-TW"), en = makeMT("en"), keysOf = (c) => [c.t, ...(c.n ?? []), ...(c.f ?? []).map((f) => [f].flat()[0])];
  check("manager settings search: every name is a text in both languages", MGR_SETTINGS.flatMap(keysOf).concat(Object.values(MGR_SECTIONS)).every((k) => zh(k) !== k && en(k) !== k), MGR_SETTINGS.flatMap(keysOf).filter((k) => zh(k) === k || en(k) === k));
  // the pages' own source: a card that is not in the index cannot be found
  const src = ["Manager", "Bypass"].map((x) => readFileSync(new URL(`./manager/${x}.jsx`, import.meta.url), "utf8")).join("\nfunction _(){}\n"), fn = (name) => { const a = src.indexOf(`function ${name}(`); return src.slice(a, src.indexOf("\nfunction ", a + 10)); };
  const pages = { settings: ["HostSettingsCards", "SignInServerCard", "FeedCard", "ProbeCard", "SettingsView", "FactoryResetCard"], plugins: ["PluginsView", "LicenseCard"], firmware: ["HostUpdateCard", "FirmwareView"], backups: ["BackupsView"], files: ["FilesView", "NodeStorageCard"], bypass: ["BypassView"], accounts: ["AccountsView"] };
  const miss = Object.entries(pages).flatMap(([s, fs]) => fs.flatMap((f) => { const body = fn(f); return body.length < 100 ? [`${f}?`] : [...body.matchAll(/(?:sys-card-title|mgr-h3)"[^>]*>\{t\("([\w.]+)"\)/g)].map((m) => m[1]).filter((k) => !MGR_SETTINGS.some((c) => c.s === s && c.t === k)).map((k) => `${s}: ${k}`); }));
  check("manager settings search: every card of its pages is in the index", miss.length === 0, miss);
  check("manager settings search: the pages are the menu's", JSON.stringify([...src.match(/SETTINGS_PAGES = (\[.*\])\s*$/m)[1].matchAll(/\["(\w+)"/g)].map((m) => m[1])) === JSON.stringify(Object.keys(MGR_SECTIONS).filter((k) => !k.startsWith("px:"))));
  // the jump row over the cards is the same index
  const { cardsOf } = await import("./manager/mgr-settings-index.js"), row = (s, admin, config = admin) => cardsOf(s, { admin, config }).map((c) => c.t).join();
  check("manager settings: the jump row is the page's cards, none for a page of one", row("firmware", true) === "fw.host,fw.batch,fw.jobs" && row("plugins", true) === "pl.title,lic.title" && row("accounts", true) === "" && row("nodes", true) === "");
  check("manager settings: the jump row is only what the account has", row("settings", false) === "set.policy,set.about" && row("files", false) === "" && row("firmware", false) === "" && row("notices", false, true).includes("nt.mutes"));
  const own = fn("SettingsView"), at = (x) => own.indexOf(x);
  check("manager settings: the jump row is in the page's order", (() => { const o = ["<HostSettingsCards", "<SignInServerCard", "<FeedCard", "<ProbeCard", "<McpCard", 't("set.policy")', 't("set.about")', "<FactoryResetCard"].map(at); return o.every((x, i) => x > 0 && (!i || x > o[i - 1]))
    && row("settings", true) === "set.network,host.ntp,host.syslog,host.access,auth.title,feed.title,probe.title,vmp.title,mcp.title,set.policy,set.about,fr.title"; })());
  const q = (s, needs = { admin: true, config: true }) => searchSettings(s, zh, en, needs, MGR_SETTINGS, MGR_SECTIONS), top = (s, n) => q(s, n)[0]?.t;
  check("manager settings search: finds", top("校時") === "host.ntp" && top("tacacs") === "auth.title" && top("備份時間") === "bk.daily" && top("出廠") === "fr.title" && top("password") !== undefined && q("風扇")[0].s === "notices" && q("風扇")[0].fields.some((f) => f.key === "nt.r.fan"),
    ["校時", "tacacs", "備份時間", "出廠", "風扇"].map((x) => top(x)));
  check("manager settings search: only what the account has", q("", { admin: false, config: false, bypass: false, "px:filterlist": false }).map((r) => r.t).join() === "set.policy,set.about,fm.title" && !q("韌體", { admin: false, config: true }).some((r) => r.s === "firmware") && q("").length === MGR_SETTINGS.length && top("過濾清單") === "fl.title" && !q("過濾清單", { admin: true, config: true, "px:filterlist": false }).some((r) => r.t === "fl.title") && q("心跳", { admin: true, config: true, bypass: true }).some((r) => r.s === "bypass") && !q("心跳", { admin: true, config: true, bypass: false }).some((r) => r.s === "bypass"));
}

/* ---------- results ---------- */
console.log("\n" + "=".repeat(40));
console.log(`  ${_pass} passed, ${_fail} failed`);
console.log("=".repeat(40));
process.exit(_fail ? 1 : 0);
