/* Under a Q16's front panel, the GRISM-As its 40G and 100G links go to (2.481.0; the user, 2026-12-31: Q16 流量統計 如果有連接上GRISM-A
   能否在上面也畫出被綁成40G/100G 以及每個Vport的狀態?): the cable, the port it is in over there when that is clear, and every port of the
   GRISM-A that is a V port here, in two rows as on that box. grism-core.js works out what is what (gaPanel) and where (gaPanelLayout). */
const CLASS = { up: " up", down: "", off: " off", unused: " off", unknown: " dim" };

/** The state of one V port in words. */
const words = (p, tr) => [p.state === "up" ? tr("panel.keyUp") : p.state === "down" ? tr("panel.keyDown") : p.state === "off" ? tr("panel.gaOff") : p.state === "unused" ? tr("panel.gaUnused") : tr("panel.unknown"),
  p.rx && tr("panel.keyRx"), p.tx && tr("panel.keyTx")].filter(Boolean).join(", ");

export function GrismaBlocks({ layout, blind, descs, tr }) {
  return layout.blocks.map((b) => {
    const l = b.link, line = l.link === null || blind ? " dim" : l.link ? " up" : " down";
    return (
      <g key={l.port} className="fp-ga" data-link={l.port}>
        <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="10" className="fp-chassis" />
        <path d={b.cable} className={"fp-cable" + line} />
        <text x={b.x + 11} y={b.y + 29} className="fp-lbl ga-name">GRISM-A</text>
        <text x={b.x + 11} y={b.y + 41} className="fp-lbl ga-text">{l.ip || l.server}</text>
        {!blind && l.up !== null && <text x={b.x + 11} y={b.y + 53} className="fp-lbl ga-text">{tr("panel.gaUp").replace("{n}", l.up).replace("{all}", l.used)}</text>}
        <g className={"fp-port" + (line === " down" ? "" : line)}>
          <rect x={b.up.x} y={b.up.y} width={b.up.w} height={b.up.h} rx="3" className="fp-cage bond" />
          <rect x={b.up.x + 5} y={b.up.y + 5} width={b.up.w - 10} height={b.up.h - 16} rx="1.5" className="fp-slot" />
          <title>{`${l.uplink ? l.uplink + " · " : ""}${tr("panel.gaCage").replace("{speed}", l.speedText)} — ${line === " up" ? tr("panel.keyUp") : line === " down" ? tr("panel.keyDown") : tr("panel.unknown")}`}</title>
          <circle cx={b.up.x + 6} cy={b.up.y + b.up.h - 5} r="2.6" className={"fp-led" + (line === " up" ? " on" : "")} />
          <text x={b.up.x + b.up.w / 2} y={b.up.y + b.up.h + 11} className="fp-lbl">{(l.uplink ? l.uplink + " · " : "") + l.speedText}</text>
        </g>
        {b.ports.map((c) => {
          const p = c.port, cls = blind ? " dim" : CLASS[p.state], mid = c.x + c.w / 2;
          return (
            <g key={p.p} className={"fp-port" + cls} data-v={p.v} data-state={p.state}>
              <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="3" className="fp-cage" />
              <rect x={c.x + 4} y={c.y + 5} width={c.w - 8} height={c.h - 16} rx="1" className="fp-slot" />
              <title>{`${p.state === "unused" ? p.p : `${p.v} · GRISM-A ${p.p}`} — ${blind ? tr("panel.unknown") : words(p, tr)}${String(descs?.[p.v] ?? "").trim() ? " · " + descs[p.v].trim() : ""}`}</title>
              <circle cx={c.x + 5} cy={c.y + c.h - 5} r="2.4" className={"fp-led" + (!blind && p.state === "up" ? " on" : "")} />
              <path d={`M ${mid - 4} ${c.y + c.h - 7.5} l 3.5 4.5 l 3.5 -4.5 z`} className={"fp-act rx" + (!blind && p.rx ? " on" : "")} />
              <path d={`M ${mid + 4.5} ${c.y + c.h - 3} l 3.5 -4.5 l 3.5 4.5 z`} className={"fp-act tx" + (!blind && p.tx ? " on" : "")} />
              <text x={mid} y={c.top ? c.y - 5 : c.y + c.h + 11} className="fp-lbl">{p.state === "unused" ? p.p : p.v}</text>
            </g>
          );
        })}
      </g>
    );
  });
}

/** What the lamps alone would not say: a link that is down, a GRISM-A that is not asked or does not answer. */
export function GrismaNotes({ links, tr }) {
  return links.flatMap((l) => [l.link === false && "panel.gaDownNote", l.say === "off" && "panel.gaOffNote", l.say === "silent" && "panel.gaSilentNote", l.say === "refused" && "panel.gaRefusedNote"].filter(Boolean)
    .map((k) => <p key={l.port + k} className="tf-unsent-note tf-ga-note" role="status">{tr(k).replace("{speed}", l.speedText).replace("{ip}", l.ip).replace("{vs}", l.vports)}</p>));
}
