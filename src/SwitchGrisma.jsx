/* ============================================================
   The Q16's switch mode "with a GRISM-A" (2.478.0): one or two of its 40/100G cages go to a GRISM-A that runs
   extend_grism, whose ports become V ports here. The form asks for the cage, the GRISM-A's ports with their first VLAN,
   which of them are wanted and where the GRISM-A is; the device (pywww switchgrisma.py) does the rest -- the switch's
   file, the V ports, the box's own VLANs, the mappings, the restarts. Nothing is read from the GRISM-A: it may not be
   set up yet, so the form says what to put there instead.
   ============================================================ */
import React from "react";
import { GA_CAGES, deviceMsg, fmtSpeed, gaDraft, gaExpand, gaNewLink, gaProblems, gaRanges, gaSnippet, gaVlan, switchFecChoices, sha256Hex } from "./grism-core.js";

const Spin = () => <span className="apply-spinner small" />;

export default function SwitchGrisma({ info, active, locked, tr, lang, onApply, onCancel }) {
  const base = React.useMemo(() => gaDraft(info), [info]);
  const [links, setLinks] = React.useState(base);
  React.useEffect(() => setLinks(base), [base]);
  const [busy, setBusy] = React.useState(false), [err, setErr] = React.useState("");
  const [plan, setPlan] = React.useState(null);            // what the device says it would do, waiting for a yes
  const set = (i, patch) => setLinks((ls) => ls.map((l, k) => (k === i ? { ...l, ...(typeof patch === "function" ? patch(l) : patch) } : l)));
  const problems = gaProblems(links, info), dirty = !active || JSON.stringify(links) !== JSON.stringify(base);
  const say = (m) => m.replace(/^(\w[\w.]*)(?::(.*))?$/, (_, k, v) => tr("set.ga.p." + k).replace("{v}", v ?? ""));
  const body = async () => ({
    trunks: links.map((l) => ({ port: l.port, speed: l.speed, fec: l.fec, vlan: Number(l.vlan), ports: gaExpand(l.ports).ports, use: gaExpand(l.ports).ports.filter((p) => !l.off.includes(p)) })),
    servers: Object.fromEntries(await Promise.all(links.map(async (l, i) => ["ga" + (i + 1), l.ask ? { ip: l.ip.trim(), user: l.user.trim(), passhash: l.pass ? await sha256Hex(l.pass) : "", interval: l.every ?? "" } : { ip: "", user: "", passhash: "" }]))),
  });
  const ask = async (preview) => {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/grism/task/set_switch_interface_grisma", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(await body()), preview }) });
      const text = await res.text();
      if (!res.ok) throw new Error(text.trim() || "HTTP " + res.status);
      const r = JSON.parse(text);
      if (preview) setPlan(r);
      else { setPlan(null); if (!r.ok) setErr(deviceMsg(r.error, lang)); onApply(r); }
    } catch (e) { setPlan(null); setErr(deviceMsg(String(e.message || e), lang)); }
    finally { setBusy(false); }
  };
  const taken = links.map((l) => l.port);

  return (
    <section className="sys-card ga-card">
      <h3 className="sys-card-title">{tr("set.ga.title")}</h3>
      <p className="set-hint">{tr("set.ga.note")}</p>
      {links.map((l, i) => {
        const { ports } = gaExpand(l.ports), on = ports.filter((p) => !l.off.includes(p));
        const row = { speed: l.speed, fecSupport: ["None", "FC", "RS"] };
        const slot = (info.servers ?? []).find((s) => s.name === "ga" + (i + 1));
        const kept = slot?.password && l.ip.trim() === slot.ip && l.user.trim() === slot.user;
        return (
          <div className="ga-link" key={i}>
            {links.length > 1 && <div className="ga-link-head"><b>{tr("set.ga.nth").replace("{n}", String(i + 1))}</b>
              <button className="copy-btn" disabled={locked} onClick={() => setLinks(links.filter((_, k) => k !== i))}>{tr("set.ga.remove")}</button></div>}
            <div className="set-grid">
              <label className="ml"><span>{tr("set.ga.cage")}</span>
                <select value={l.port} disabled={locked} onChange={(e) => set(i, { port: e.target.value })}>
                  {Object.keys(GA_CAGES).filter((c) => c === l.port || !taken.includes(c)).map((c) =>
                    <option key={c} value={c}>{`${c}(V${c.slice(2)})`}</option>)}
                </select></label>
              <label className="ml"><span>{tr("tf.speed")}</span>
                <select value={l.speed} disabled={locked} onChange={(e) => set(i, { speed: e.target.value, fec: switchFecChoices({ ...row, speed: e.target.value }).includes(l.fec) ? l.fec : "None" })}>
                  {["40000", "100000"].map((v) => <option key={v} value={v}>{fmtSpeed(v)}</option>)}</select></label>
              <label className="ml"><span>FEC</span>
                <select value={l.fec} disabled={locked} onChange={(e) => set(i, { fec: e.target.value })}>
                  {switchFecChoices(row).map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
              <label className="ml"><span>{tr("set.ga.ports")}</span>
                <input className="mono" value={l.ports} disabled={locked} placeholder="P1-48" onChange={(e) => set(i, { ports: e.target.value })} /></label>
              <label className="ml"><span>{tr("set.ga.vlan")}</span>
                <input className="mono" value={l.vlan} disabled={locked} inputMode="numeric" placeholder="101" onChange={(e) => set(i, { vlan: e.target.value.replace(/\D/g, "") })} /></label>
            </div>
            <p className="set-hint">{tr("set.ga.takes").replace("{port}", l.port).replace("{ports}", GA_CAGES[l.port].join(", "))}</p>

            {ports.length > 0 && gaVlan(l, 0) > 0 && <>
              <div className="ga-pick-head"><span>{tr("set.ga.pick")}</span><b className="mono">{on.length} / {ports.length}</b>
                <button className="copy-btn" disabled={locked || !l.off.length} onClick={() => set(i, { off: [] })}>{tr("set.ga.all")}</button>
                <button className="copy-btn" disabled={locked || !on.length} onClick={() => set(i, { off: ports })}>{tr("set.ga.none")}</button></div>
              <div className="ga-pick">
                {ports.map((p, k) => <button key={p} type="button" className={"ga-port mono" + (l.off.includes(p) ? "" : " on")} aria-pressed={!l.off.includes(p)}
                  disabled={locked} title={tr("set.ga.portTip").replace("{p}", p).replace("{v}", String(gaVlan(l, k)))}
                  onClick={() => set(i, (was) => ({ off: was.off.includes(p) ? was.off.filter((x) => x !== p) : [...was.off, p] }))}>
                  <b>{p}</b><i>V{gaVlan(l, k)}</i></button>)}
              </div>
            </>}

            <label className="set-check ga-ask"><input type="checkbox" checked={l.ask} disabled={locked} onChange={(e) => set(i, { ask: e.target.checked })} />
              {tr("set.ga.ask")}</label>
            {!l.ask && <p className="set-hint">{tr("set.ga.askOff")}</p>}
            {l.ask && <div className="set-grid ga-server">
              <label className="ml"><span>{tr("set.ga.ip")}</span>
                <input className="mono" value={l.ip} disabled={locked} onChange={(e) => set(i, { ip: e.target.value })} /></label>
              <label className="ml"><span>{tr("set.swUser")}</span>
                <input value={l.user} disabled={locked} autoComplete="off" onChange={(e) => set(i, { user: e.target.value })} /></label>
              <label className="ml"><span>{tr("set.swPass")}</span>
                <input type="password" value={l.pass} disabled={locked} autoComplete="new-password" placeholder={kept ? tr("set.ga.passKept") : ""} onChange={(e) => set(i, { pass: e.target.value })} /></label>
              {slot?.interval != null && <label className="ml ga-every"><span>{tr("set.swInterval")}</span>
                <input className="mono" value={l.every} disabled={locked} inputMode="numeric" onChange={(e) => set(i, { every: e.target.value.replace(/\D/g, "") })} /></label>}
            </div>}
            {ports.length > 0 && l.vlan && <p className="set-hint">{tr("set.ga.there")} <code className="mono ga-xml">{gaSnippet(l)}</code></p>}
          </div>);
      })}
      {links.length < 2 && <button className="copy-btn" disabled={locked} onClick={() => setLinks([...links, gaNewLink(links, info)])}>{tr("set.ga.add")}</button>}
      {problems.map((p) => <p className="set-hint err" key={p}>{say(p)}</p>)}
      {err && <p className="set-hint err ga-err">{err}</p>}
      <div className="set-actions">
        <button className="copy-btn" disabled={locked || (active && !dirty)} onClick={() => { setErr(""); if (active) setLinks(base); else onCancel(); }}>{tr(active ? "set.revert" : "set.ga.cancel")}</button>
        <button className="sys-refresh" disabled={locked || busy || !dirty || problems.length > 0} onClick={() => ask(true)}>{busy && !plan ? tr("set.submitting") : tr("set.apply")}</button>
      </div>
      {plan && <GrismaPlan plan={plan} busy={busy} tr={tr} lang={lang} onYes={() => ask(false)} onNo={() => setPlan(null)} />}
    </section>
  );
}

/* What the device answered to `preview`: every change it would make, or who still uses a V port that would go. */
export function GrismaPlan({ plan, busy, tr, lang, onYes, onNo }) {
  const own = Object.entries(plan.move ?? {}).map(([n, v]) => `${n}→${v}`);
  const vports = !!(plan.add?.length || plan.drop?.length || own.length);
  const lines = plan.switch === "kept" ? [tr("set.ga.planServer"), tr("set.ga.planKept")] : [
    plan.add?.length ? tr("set.ga.planAdd").replace("{n}", String(plan.add.length)).replace("{v}", gaRanges(plan.add)) : "",
    plan.drop?.length ? tr("set.ga.planDrop").replace("{n}", String(plan.drop.length)).replace("{v}", gaRanges(plan.drop)) : "",
    own.length ? tr("set.ga.planMove").replace("{v}", own.join(", ")) : "",
    vports ? tr("set.ga.planMap") : "", tr("set.ga.planCpss"), plan.engine === "restart" ? tr("set.ga.planEngine") : "",
  ].filter(Boolean);
  const stuck = Object.keys(plan.used ?? {}).length > 0;
  return (
    <div className="modal-scrim confirm-load-scrim" onClick={busy ? undefined : onNo}>
      <div className="modal modal-warn ga-plan" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{tr(stuck ? "set.ga.stuckTitle" : plan.mode === "normal" ? "set.ga.leaveTitle" : "set.ga.planTitle")}</div>
        <div className="modal-body">{stuck ? deviceMsg(plan.error, lang) : <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>}</div>
        {!stuck && <button className="opt drop" disabled={busy} onClick={onYes}><span className="opt-name">{busy ? <><Spin /> {tr(plan.switch === "kept" ? "set.ga.workingKept" : "set.ga.working")}</> : tr("set.confirmApply")}</span></button>}
        <button className="opt-cancel" disabled={busy} onClick={onNo}>{tr(stuck ? "set.ga.close" : "common.cancel")}</button>
      </div>
    </div>);
}
