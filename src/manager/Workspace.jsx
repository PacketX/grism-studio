/* The nodes opened on the 節點 page (manager 0.42.0; the user, 2026-12-31: 請評估manager同時開啟多個studio畫面的可行性 -> 好, then 可以把節點跟
   多節點合併成一個頁面嗎, 0.42.1): the list is the first tab, up to four nodes' own Studios the others, one, two or four of them on screen. Each is a frame of /n/<id>/grism-studio/ that stays where it is in the
   document whatever is shown, since a frame that is moved loads afresh. mgr-core.js has the rules (mw*), the manager's
   panes.py what it puts into a framed Studio: hidden means hidden, and a word when it is worked in or signed out of. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as M from "./mgr-core.js";

const HUES = ["#2f7dd1", "#c8611a", "#7d4cc4", "#b23a7a"];        // of a pane, none of them a colour that says how something is

/* The nodes there are, to pick one to open. */
function NodePick({ t, nodes, open, onPick, title }) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => M.sortNodes(M.filterNodes(nodes, q, "all"), "name", 1), [nodes, q]);
  const left = rows.filter((n) => !open.includes(n.id));
  return (
    <div className="mw-pick">
      {title && <h3 className="mgr-h3">{title}</h3>}
      {(nodes || []).length > 8 && <input className="mgr-search" autoFocus placeholder={t("nodes.search")} value={q} onChange={(e) => setQ(e.target.value)} />}
      {nodes === null ? <p className="mgr-dim">{t("app.loading")}</p> : left.length === 0 ? <p className="mgr-dim">{t(rows.length ? "mw.allOpen" : "nodes.noMatch")}</p>
        : <ul>{left.map((n) => { const ok = M.canOpenStudio(n), st = M.nodeStatus(n);
          const why = ok ? "" : st === "online" ? t("mw.noStudio") : t("node.openOff").replace("{status}", t("st." + (st || "unknown")));
          return <li key={n.id}><button type="button" disabled={!ok} title={why} onClick={() => onPick(n.id)}>
            <span className={"mgr-st " + M.statusTone(st)}><i /></span><b>{n.name}</b><span className="mgr-dim">{M.modelName(n)}</span><span className="mono mgr-dim">{n.address}</span></button></li>; })}</ul>}
    </div>);
}

/* One node: a strip that says which one it is, over its Studio; alone, its tab and its colour say it. */
function Pane({ t, n, id, hue, wake, seen, cur, alone, place, frames, onCur, onClose, onReload, onOnly }) {
  const [up, setUp] = useState(false);                             // a Studio is asked for once its node is there
  const can = !!n && M.canOpenStudio(n), st = n ? M.nodeStatus(n) : "unknown";
  useEffect(() => { if (can && wake) setUp(true); }, [can, wake]);
  return (
    <section className={"mw-pane" + (seen ? "" : " off") + (cur && !alone ? " cur" : "")} aria-label={n?.name} aria-hidden={!seen}
      style={{ "--pane": HUES[hue], ...(place ? { gridRow: place[0], gridColumn: place[1] } : {}) }}>
      {!alone && <header className="mw-strip" onMouseDown={onCur}>
        <b>{n?.name ?? "…"}</b>{n && M.modelName(n) !== n.name && <span className="mw-model">{M.modelName(n)}</span>}{n && <span className="mono mgr-dim">{n.address}</span>}
        {n && st !== "online" && <span className={"mgr-st " + M.statusTone(st)}><i />{n.maintenance ? t("st.maint." + n.maintenance) : t("st." + (st || "unknown"))}</span>}
        <span className="mgr-spacer" />
        <button type="button" onClick={onOnly} title={t("mw.only")} aria-label={t("mw.only")}>⤢</button>
        <button type="button" onClick={onReload} title={t("mw.reload")} aria-label={t("mw.reload")}>⟳</button>
        <button type="button" onClick={onClose} title={t("mw.close")} aria-label={t("mw.close")}>✕</button>
      </header>}
      {up ? <iframe ref={(el) => { if (el) frames.current.set(id, el); else frames.current.delete(id); }} title={n?.name} data-gm-pane={seen ? "on" : "off"} src={`/n/${id}/grism-studio/`} />
        : <p className="mw-wait mgr-dim">{n ? t("mw.waits").replace("{x}", n.name).replace("{status}", t("st." + (st || "unknown"))) : t("app.loading")}</p>}
    </section>);
}

/* `s`, `setS`: which are open and where (mgr-core's mw*); `want`: how many at once, as chosen; `places`: a ref that
   gets how many are, for a node opened from the list; `left`: one that gets a
   function naming the nodes whose Studio would lose something. */
export function Workspace({ t, call, here, list, onList, onPanes, onOpen, swap, setSwap, s, setS, want, setWant, places, left, onSession, Modal }) {
  const active = here && !list;                                    // `here`: the 節點 page is on screen; `list`: with its list
  const grid = useRef(null), frames = useRef(new Map());
  const [size, setSize] = useState(null), [nodes, setNodes] = useState(null), [adding, setAdding] = useState(false);
  const [ask, setAsk] = useState(null);                            // {id, what: busy | unsaved | unknown, act: close | reload}
  const [again, setAgain] = useState({});                          // id -> how often its frame was loaded afresh
  const any = s.open.length > 0, [been, setBeen] = useState(active);            // after a reload of the browser: nothing is loaded before one is looked at
  useEffect(() => { if (active) setBeen(true); }, [active]);
  const load = useCallback(() => call("/api/v1/nodes", { background: true }).then((r) => setNodes(r.nodes)).catch(() => {}), [call]);
  useEffect(() => {
    if (!active && !any && !adding) return undefined;
    load();
    const h = setInterval(() => { if (!document.hidden) load(); }, active || adding ? 5000 : 30000);
    return () => clearInterval(h);
  }, [active, any, adding, load]);
  useEffect(() => { if (!here) setAdding(false); }, [here]);
  useEffect(() => {
    if (!adding) return undefined;
    const on = (e) => { if (e.key === "Escape") setAdding(false); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [adding]);
  useEffect(() => {
    if (!active || !grid.current) return undefined;
    const ro = new ResizeObserver((es) => { const r = es[0].contentRect; if (r.width) setSize([r.width, r.height]); });
    ro.observe(grid.current);
    return () => ro.disconnect();
  }, [active]);
  const room = size ? M.mwRoom(...size) : 4, n = Math.min(want, room);
  useEffect(() => { places.current = n; setS((x) => M.mwFit(x, n)); }, [n, setS, places]);
  // a node taken off the manager goes from here too
  useEffect(() => { if (nodes) s.open.filter((o) => !nodes.some((x) => x.id === o.id)).forEach((o) => setS((x) => M.mwClose(x, o.id, n))); }, [nodes, s.open, n, setS]);

  const byId = useMemo(() => new Map((nodes || []).map((x) => [x.id, x])), [nodes]);
  const shown = M.mwShown(s, n), seen = (id) => active && shown.includes(id);
  const told = active + ":" + shown.join();
  useEffect(() => { frames.current.forEach((f) => { try { f.contentDocument.dispatchEvent(new Event("visibilitychange")); } catch { /* not there yet */ } }); }, [told]);
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.data?.gm !== "pane") return;
      if (e.data.do === "logout") { onSession(); return; }
      if (e.data.do === "focus") frames.current.forEach((f, id) => { if (f.contentWindow === e.source) { setAdding(false); setS((x) => (x.cur === id ? x : { ...x, cur: id })); } });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onSession, setS]);
  useEffect(() => {
    left.current = () => [...frames.current].filter(([, f]) => ["busy", "unsaved"].includes(M.paneLeft(f.contentWindow))).map(([id]) => byId.get(id)?.name ?? String(id));
    return () => { left.current = null; };
  }, [left, byId]);

  const act = (id, what) => {
    if (what === "close") setS((x) => M.mwClose(x, id, n));
    else setAgain((a) => ({ ...a, [id]: (a[id] || 0) + 1 }));
  };
  const lose = (id, what) => { const w = M.paneLeft(frames.current.get(id)?.contentWindow); if (w) setAsk({ id, what: w, act: what }); else act(id, what); };
  const pick = (id) => setS((x) => M.mwOpen(x, id, n));
  // a fifth from the list takes the place of one of the four
  const trade = (id) => { try { frames.current.get(id).contentWindow.GRISM_LEAVE = true; } catch { /* gone already */ } setS((x) => M.mwOpen(M.mwClose(x, id, n), swap, n)); setSwap(null); onPanes(); };
  const open = s.open.map((o) => o.id), place = (i) => (n === 1 ? [1, 1] : [Math.floor(i / 2) + 1, (i % 2) + 1]);
  const how = [[1, "mw.one"], [2, "mw.two"], [4, "mw.four"]];

  return (
    <div className={"mw" + (active ? "" : here ? " list" : " away")} aria-hidden={!here}>
      {(here || any) && <div className="subbar mw-bar">
        <nav className="tabs ws-tabs" aria-label={t("mw.nodes")}>
          <button type="button" className={"tab" + (list ? " on" : "")} aria-current={list ? "page" : undefined} onClick={onList}>{t("mw.list")}</button>
          <button type="button" className={"mw-add" + (adding ? " on" : "")} aria-expanded={adding} title={t("mw.add")} aria-label={t("mw.add")} onClick={() => setAdding((v) => !v)}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>
          {any && <span className="tab-divider" aria-hidden="true" />}
          {s.open.map((o) => { const x = byId.get(o.id), st = x ? M.nodeStatus(x) : "online";
            return <div key={o.id} className={"tab mw-tab" + (active && s.cur === o.id ? " on" : "")} style={{ "--pane": HUES[o.hue] }}>
              <button type="button" className="mw-name" aria-current={active && s.cur === o.id ? "page" : undefined} onClick={() => { setS((v) => M.mwShow(v, o.id, n)); onPanes(); }}
                title={x ? `${x.name} · ${M.modelName(x)} · ${x.address}` : ""}><i className={active && shown.includes(o.id) ? "in" : ""} />{x?.name ?? "…"}{x && st !== "online" && <em>{t("st." + (st || "unknown"))}</em>}</button>
              <button type="button" className="mw-x" aria-label={t("mw.close") + " " + (x?.name ?? "")} title={t("mw.close")} onClick={() => lose(o.id, "close")}>✕</button>
            </div>; })}
        </nav>
        {active && <div className="subbar-tools">
          {n === 1 && byId.get(s.cur) && <span className="mw-this"><span className="mono mgr-dim">{byId.get(s.cur).address}</span>
            <button type="button" onClick={() => lose(s.cur, "reload")} title={t("mw.reload")} aria-label={t("mw.reload")}>⟳</button></span>}
          <span className="acct-seg mw-how" role="group" aria-label={t("mw.how")}>
          {how.map(([k, key]) => <button key={k} type="button" className={n === k ? "on" : ""} aria-pressed={n === k} disabled={k > room} title={k > room ? t("mw.narrow") : ""} onClick={() => { if (k !== n) { setWant(k); setS((v) => M.mwOrder(v, k)); } }}>{t(key)}</button>)}</span></div>}
      </div>}
      <div ref={grid} className={"mw-grid n" + (any ? n : 1)}>
        {s.open.map((o) => { const i = n === 1 ? 0 : s.slots.indexOf(o.id), onScreen = seen(o.id);
          return <Pane key={o.id + ":" + (again[o.id] || 0)} t={t} n={byId.get(o.id)} id={o.id} hue={o.hue} wake={been} seen={onScreen} cur={s.cur === o.id} alone={n === 1} place={onScreen ? place(i) : null} frames={frames}
            onCur={() => setS((v) => (v.cur === o.id ? v : { ...v, cur: o.id }))} onClose={() => lose(o.id, "close")} onReload={() => lose(o.id, "reload")}
            onOnly={() => { setS((v) => ({ ...v, cur: o.id })); setWant(1); }} />; })}
        {active && any && shown.map((id, i) => (id == null ? <div key={"free" + i} className="mw-free" style={{ gridRow: place(i)[0], gridColumn: place(i)[1] }}><NodePick t={t} nodes={nodes} open={open} onPick={pick} title={t("mw.pick")} /></div> : null))}
      </div>
      {adding && here && <><div className="mw-shade" onMouseDown={() => setAdding(false)} /><div className="mw-menu"><NodePick t={t} nodes={nodes} open={open} onPick={(id) => { setAdding(false); onOpen(id); }} /></div></>}
      {swap && here && (
        <Modal title={t("mw.swap").replace("{x}", byId.get(swap)?.name ?? "")} onClose={() => setSwap(null)}>
          <p className="modal-body">{t("mw.swapHint")}</p>
          <div className="mw-pick mw-swap"><ul>{s.open.map((o) => { const x = byId.get(o.id), w = M.paneLeft(frames.current.get(o.id)?.contentWindow);
            return <li key={o.id}><button type="button" onClick={() => trade(o.id)}><i style={{ "--pane": HUES[o.hue] }} /><b>{x?.name ?? "…"}</b><span className="mgr-dim">{x && M.modelName(x)}</span><span className={w === "busy" || w === "unsaved" ? "mw-has" : "mgr-dim"}>{w ? t("mw.has." + w) : ""}</span></button></li>; })}</ul></div>
          <div className="mgr-buttons"><button className="copy-btn" onClick={() => setSwap(null)}>{t("common.cancel")}</button></div>
        </Modal>)}
      {ask && here && (
        <Modal title={t("mw.ask." + ask.act).replace("{x}", byId.get(ask.id)?.name ?? "")} onClose={() => setAsk(null)} warn>
          <p className="modal-body">{t("mw.left." + ask.what)}</p>
          <div className="mgr-buttons">
            <button className="copy-btn" onClick={() => setAsk(null)}>{t("common.cancel")}</button>
            <button className="del" onClick={() => { try { frames.current.get(ask.id).contentWindow.GRISM_LEAVE = true; } catch { /* gone already */ } act(ask.id, ask.act); setAsk(null); }}>{t("mw." + ask.act)}</button>
          </div>
        </Modal>)}
    </div>);
}
