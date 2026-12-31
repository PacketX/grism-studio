/* 設定 › Bypass 切換 (manager 0.45.0, bypass.py; the user, 2026-12-31: manager幫我做一個Bypass切換GRISM-A的功能 預設不啟用 ... 在manager上指定一個介面
   設定ip 送heartbeat的頻率以及timeout的時間 連續沒收到的次數, 如果符合就同時切換GRISM-A 可指定多台). This host asks a GRISM's data port; when it
   stops answering, the GRISM-A switches listed go to the configuration named beside each. An administrator sets it, a configurator may look. */
import { useCallback, useEffect, useRef, useState } from "react";
import * as M from "./mgr-core.js";

export function BypassView({ t, call, me }) {
  const [v, setV] = useState(null);
  const [form, setForm] = useState(null);                        // as typed; null: as saved
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const seen = useRef("");
  const load = useCallback(() => call("/api/v1/settings/bypass", { background: true }).then((r) => { seen.current = M.bypassMoved(r); setV(r); }).catch((e) => setErr(e.message)), [call]);
  useEffect(() => { load(); }, [load]);
  const on = !!v?.enabled;
  useEffect(() => {
    if (!on) return undefined;
    const h = setInterval(() => {
      if (document.hidden) return;
      call("/api/v1/settings/bypass?brief=true", { background: true }).then((r) => {
        if (M.bypassMoved(r) !== seen.current) load();           // switched, or back: what each switch runs is read again
        else setV((o) => ({ ...o, ...r }));
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(h);
  }, [on, call, load]);
  useEffect(() => { if (!msg) return undefined; const h = setTimeout(() => setMsg(""), 3000); return () => clearTimeout(h); }, [msg]);
  if (!v) return <section className="mgr-pane"><div className="sys-card"><p className="mgr-dim">{err || t("app.loading")}</p></div></section>;
  const s = v.settings, f = form || M.bypassForm(s), e = M.bypassEdit(v, f), st = M.bypassState(v), no = me.priv < 15 || busy;
  const fill = (key, x) => Object.entries(x || {}).reduce((a, [k, n]) => a.replace(`{${k}}`, n), t(key));
  const say = (x) => { const m = M.bypassSay(x); return m ? fill(m.key, m.x) : x; };
  const set = (x) => { setForm({ ...f, ...x }); setErr(""); setMsg(""); };
  const row = (i, x) => set({ switches: f.switches.map((r, k) => (k === i ? { ...r, ...x } : r)) });
  const save = async () => {
    setBusy(true); setErr("");
    try { const r = await call("/api/v1/settings/bypass", { method: "PUT", body: e.body }); seen.current = M.bypassMoved(r); setV(r); setForm(null); setMsg(t("common.saved")); setTimeout(load, 4000); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const num = (k, step, hint) => <label className="ml bp-num" title={hint ? t(hint) : undefined}><span>{t("bp." + k)}</span>
    <input id={"bp-" + k} type="number" min={0} step={step} disabled={no} value={f[k]} onChange={(x) => set({ [k]: x.target.value })} /></label>;
  const free = v.nodes.filter((n) => !f.switches.some((r) => r.node === n.id));
  const pick = (id, i, k, r, n) => (
    <select id={id} disabled={no} value={r[k]} onChange={(x) => row(i, { [k]: x.target.value })}>
      <option value="">{t(k === "up" ? "bp.stay" : "bp.pick")}</option>
      {[...new Set([...(n?.names || []), r[k]].filter(Boolean))].map((x) => <option key={x} value={x}>{x}</option>)}
    </select>);
  const result = (nid) => {
    const r = on && v.results[nid];
    if (!r) return null;
    const x = { x: r.name, at: M.fmtTime(r.at), s: r.took, why: r.why || "" };
    return <span className={"bp-res " + r.state} title={r.why || undefined}>{fill("bp.r." + (r.state === "done" && r.same ? "same" : r.state), x)}</span>;
  };
  return (
    <section className="mgr-pane mgr-stack bp-page">
      <div className="sys-card" id="sec-bp-beat">
        <h3 className="sys-card-title">{t("bp.title")}</h3>
        <p className="set-hint">{t("bp.lead")}</p>
        <label className="mgr-check"><input id="bp-on" type="checkbox" disabled={no} checked={f.enabled} onChange={(x) => set({ enabled: x.target.checked })} /> {t("bp.on")}</label>
        <div className="set-grid bp-grid">
          <label className="ml"><span>{t("bp.iface")}</span>
            <select id="bp-iface" disabled={no} value={f.iface} onChange={(x) => set({ iface: x.target.value })}>
              <option value="">{t("bp.pick")}</option>
              {M.bypassIfaces(v, f.iface).map((i) => <option key={i.iface} value={i.iface}>{i.iface}{i.own.length ? ` (${i.own.join(", ")})` : ""}</option>)}
            </select></label>
          <label className="ml"><span>{t("bp.address")}</span>
            <input id="bp-address" disabled={no} spellCheck="false" value={f.address} placeholder={e.own ? fill("bp.asIs", { x: e.own }) : "192.168.2.56/24"} onChange={(x) => set({ address: x.target.value })} /></label>
          <label className="ml"><span>{t("bp.target")}</span>
            <input id="bp-target" disabled={no} spellCheck="false" value={f.target} placeholder="192.168.2.150" onChange={(x) => set({ target: x.target.value })} /></label>
        </div>
        <div className="set-grid bp-grid">
          {num("interval", 0.1)}{num("timeout", 0.1)}{num("misses", 1)}
          {f.switches.some((r) => r.up) && num("answers", 1, "bp.answersHint")}
        </div>
        {e.span && <p className="set-hint" id="bp-span">{fill("bp.span", { a: e.span[0], b: e.span[1] })}</p>}
        <p className="set-hint dim">{t("bp.reload")}</p>
        <p className="set-hint dim">{t("bp.grism")}</p>
        {on && (
          <div className={"bp-state " + st.tone} id="bp-state" role="status">
            <strong>{t("bp.s." + st.id)}</strong>
            <span>{fill("bp.d." + st.id, { ip: s.target, ms: v.ms ?? "", at: M.fmtTime(v.since), n: v.missed, m: s.misses, why: say(st.id === "local" ? v.local : v.why) })}</span>
            <span className="bp-strip" title={t("bp.strip")} aria-hidden="true">{v.recent.map((x, i) => <i key={i} className={x === null ? "no" : "ok"} />)}</span>
          </div>)}
        {v.host_errors.map((x) => <p key={x} className="set-hint err">{say(x)}</p>)}
      </div>
      <div className="sys-card" id="sec-bp-switches">
        <h3 className="sys-card-title">{t("bp.switches")}</h3>
        <p className="set-hint">{t("bp.switchesLead")}</p>
        {f.switches.length > 0 && (
          <div className="mgr-table-wrap"><table className="acct-table mgr-table bp-table">
            <thead><tr><th>GRISM-A</th><th>{t("bp.now")}</th><th>{t("bp.down")}</th><th>{t("bp.up")}</th><th>{t("bp.last")}</th><th /></tr></thead>
            <tbody>{f.switches.map((r, i) => {
              const n = v.nodes.find((x) => x.id === r.node), lacks = M.bypassLacks(r, n);
              return (
                <tr key={r.node}>
                  <td className="mgr-name">{n ? n.name : fill("bp.gone", { n: r.node })}{n && <div className="mgr-dim">{n.address}</div>}</td>
                  <td>{!n ? "—" : n.error ? <span className="bp-res failed" title={n.error}>{t(n.error === "offline" ? "st.offline" : "bp.unread")}</span> : n.running.join(", ") || <span className="mgr-dim">{t("bp.unsaved")}</span>}</td>
                  <td>{pick("bp-down-" + r.node, i, "down", r, n)}{lacks.includes(r.down) && <div className="bp-res failed">{t("bp.lacks")}</div>}</td>
                  <td>{pick("bp-up-" + r.node, i, "up", r, n)}{lacks.includes(r.up) && <div className="bp-res failed">{t("bp.lacks")}</div>}</td>
                  <td>{result(r.node)}</td>
                  <td>{me.priv >= 15 && <button type="button" className="del" disabled={busy} aria-label={t("bp.drop")} title={t("bp.drop")} onClick={() => set({ switches: f.switches.filter((_, k) => k !== i) })}>✕</button>}</td>
                </tr>);
            })}</tbody></table></div>)}
        {me.priv >= 15 && (free.length > 0 ? (
          <select id="bp-add" className="bp-add" disabled={busy || f.switches.length >= 16} value="" onChange={(x) => set({ switches: [...f.switches, { node: Number(x.target.value), down: "", up: "" }] })}>
            <option value="">{t("bp.add")}</option>
            {free.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.address})</option>)}
          </select>) : v.nodes.length === 0 && <p className="set-hint warn">{t("bp.noSwitch")}</p>)}
        {f.enabled && f.switches.length === 0 && <p className="set-hint warn">{t("bp.watchOnly")}</p>}
      </div>
      {me.priv >= 15 && (
        <div className="bp-foot">
          <div className="mgr-buttons left">
            <button id="bp-save" type="button" className="sys-refresh" disabled={busy || !e.body} onClick={save}>{t(busy ? "bp.saving" : "bp.save")}</button>
            {form && <button type="button" className="copy-btn" disabled={busy} onClick={() => { setForm(null); setErr(""); }}>{t("common.cancel")}</button>}
            {msg && <span className="mgr-ok" role="status">{msg}</span>}
            {form && e.missing.length > 0 && <span className="set-hint warn">{e.missing.map((k) => t("bp.n." + k)).join(" · ")}</span>}
          </div>
          {form && on && f.enabled && v.state === "down" && e.body && <p className="set-hint warn">{t("bp.isDown")}</p>}
          {err && <p className="set-hint err" title={err}>{say(err)}</p>}
        </div>)}
    </section>
  );
}
