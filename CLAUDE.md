# GRISM Studio

A browser GUI for authoring PacketX's GRISM XML packet-broker configuration, and
for operating the device (statistics, capture, firmware, backup). Vite + React,
deployed same-origin on the device at `/grism-studio/`.

## Files

Everything below lives in `src/`.

| File | What it is |
|---|---|
| `grism-core.js` | All pure logic: parsers, serialisers, validators, formatters, diff. No React. ~2400 lines |
| `GrismStudio.jsx` | Every React component, one file. ~6100 lines |
| `GrismStudio.css` | All styling, light + dark themes via CSS variables |
| `i18n.js` | `en` / `zh-TW` dictionaries, `makeT`, `STUDIO_VERSION` |
| `test.js` | 549 assertions across 45 groups. Imports the real modules |
| `eslint.config.js` | Deliberately minimal — see "The linter earns its keep" |
| `api-base.js` | Under GRISM Manager: prefixes the device calls (see below) |
| `manager/` | GRISM Manager's pages, a build of their own (see below) |

## Commands

Run from `src/`:

```bash
node test.js     # the whole suite, including lint. Must be green before shipping
npx eslint GrismStudio.jsx grism-core.js i18n.js test.js
```

Dev deps: `linkedom eslint globals`, all declared in `package.json`, so a fresh
`npm ci` is enough to run the suite. `package.json` has `"type": "module"`.

`test.js` injects linkedom's `DOMParser` into core via `setDomParser()`, so the
same parsing code runs under Node as in the browser.

## Branches and where a build goes

`master` holds the source. `site` carries no source at all — just `docs/`, the
built app as GitHub Pages serves it at `packetx.github.io/grism-studio/`.
Publishing is replacing `docs/` with a fresh `dist/` and committing on `site`;
neither branch has a workflow that does it.

Bump `STUDIO_VERSION`, `npm run build`, then either or both of:

```bash
# onto a device, beside the firmware's copy
tar -C dist -czf grism-studio.tgz .
scp grism-studio.tgz root@<device>:/tmp/
ssh root@<device> 'tar -C /usr/local/www/var/www/grism-studio -xzf /tmp/grism-studio.tgz'

# onto the published site
git switch site && git rm -rq docs && cp -a dist docs && git add docs
```

Asset filenames are content-hashed, so unpacking over a device leaves every
previous build behind — 5.8 MB of dead bundles had accumulated before anyone
noticed. Delete whatever `index.html` no longer references, deriving the keep-list
from the file rather than hardcoding it, and bail out if that list comes back
empty.

The same `dist/` is also packaged into the firmware: `grism-studio.tgz` in the
GRISM repo root, unpacked by its `build.sh`. A hand-deployed bundle is replaced
the next time that firmware is flashed, so anything meant to last has to be
rebuilt into the firmware too.

## Verifying in a browser

The suite covers `grism-core.js`; anything about rendering, layout or a device
flow needs a real browser. Chrome plus `puppeteer-core` driving it is enough, and
catches what the suite structurally cannot — a state that is set but never
rendered, a field too narrow for its content, an overlay that does not actually
block clicks.

Neither is a declared dependency; install them where you need them
(`npm i -D puppeteer-core`, and a Chrome binary for `executablePath`).

Two things worth copying from past checks: serve `dist/` under a `/grism-studio/`
prefix and 404 everything else, which is what reveals path bugs that the device's
nginx would paper over; and intercept `/grism/**` so device flows can be driven
without a device — including failure, by aborting the requests to simulate one
going away.

## GRISM Manager's pages are the second build of this repo

`manager.html` + `src/manager/` (`Manager.jsx`, `mgr-core.js` -- tested in
`test.js` like core --, `manager-i18n.js`, `manager.css`) are the pages of GRISM
Manager (`/data/grism-manager`, its own repo: the Python side). `npm run
build:manager` (`vite.manager.config.js`, base `/`) writes `dist-manager/`; the
device build is untouched by it -- nothing under `src/manager/` is imported by
the Studio. The manager serves both builds: its pages at `/`, the Studio at
`/n/<id>/grism-studio/` for every node.

**A Studio the manager serves reaches its device through the manager.** The
manager injects `window.GRISM_API_BASE = "/n/<id>"` (and `GRISM_MANAGER`, the
node's name and the way back) into `index.html`. `src/api-base.js`, imported
first by `main.jsx`, then prefixes every absolute fetch and XHR path with it
(`prefixApiPath()` in core: the Studio's own `/grism-studio/...` files and paths
already under the base are left alone). A link the browser follows itself --
the download `<a href>`s -- is not a fetch: write it as `apiUrl("/grism/...")`,
or it reaches the manager instead of the device. On the device neither global
is set and none of it changes anything. The topbar shows `← Manager <node>`
when `GRISM_MANAGER` is set.

The manager's pages carry the manager's version (`GET /api/v1/version`), not
`STUDIO_VERSION`: a change under `src/manager/` alone leaves the device bundle as
it was, so it does not bump the Studio's number or need a device deploy.

The manager answers `/direct_login`, `/logout` and `get_current_user` itself
(the account is the manager's), and refuses the device's account and token
calls; everything else goes to the device with a credential of the signed-in
account's level, so the device's own 401s still apply.

## GRISM-A's web UI is the third build

`grisma.html` + `src/grisma/` (`GrismA.jsx`, `grisma-core.js` -- the pure logic,
tested in `test.js` --, `grisma-i18n.js`, `grisma.css`) are the page a GRISM-A
switch's agent serves on its own port (`/data/GRISM-A-series/agent`, phase 3,
agent 0.3.0). `npm run build:grisma` (`vite.grisma.config.js`, base `./`) writes
`dist-grisma/` with `grisma.html` renamed `index.html`; the agent's
`pkg/ui.sh` builds it and packs it into the agent's `ui.tgz` (with this repo's
revision as `UI-REVISION`). It imports the Studio's CSS and the manager's, so
it looks like both, and shares the Studio's prefs (language, theme); nothing
of it is imported by the other two builds. It talks to the agent's `/grisma/`
API (the configuration as CLI text, check / commit / confirm / rollback,
history, convert, the web terminal) with the header `X-Grisma-Via: web`, which
the agent records as the commit's way in. The configuration's tables are
`grisma-core.js` reading and rewriting the CLI text block by block -- the text
the agent parses is the truth, and a block the tables cannot show stays text --
checked against the agent's own parser over the GRISM-A-series samples. What
x2s refuses that the text alone allows is refused in the rule editor too
(`ruleProblems()`: a load-balanced group takes ports only, at most 8).
`/data/release-tools/grismaui.mjs URL [USER PASS] [--write]` is the headless
check (a profile with Chrome's password manager off: its save-password offer
after the sign-in form takes the focus, and no mouse event reaches the page).

## How the pieces fit

**Document model.** `doc = { filters, inputs, outputs, actions, chains }`.
`serializeRun` emits them in that order inside `<run>`. `parseRun` reads it back.
`normalizeDoc` fills in defaults and hands out `cid` values.

**Workspaces → tabs.** `WORKSPACES` at the top of the JSX drives the nav:
- overview
- pipeline: filters · inputs · outputs · actions · chain · simulate · export | capture
- traffic: interfaces · sessions · services · countries
- system: status · syslog · settings

Settings has nine sections: mgmt · ports · system · packet · auth · logging ·
heartbeat · services · raw.

**Device API.** Same-origin, `credentials: "include"` on every call. Config reads
go through the shared `getConfig()` in `SettingsTab` — several sections need the
same body and the effect can re-fire mid-flight, so it caches the in-flight
promise. Pass `getConfig(true)` after applying anything.

**The find-field catalogue is a copy.** `FIELDS` in `grism-core.js` mirrors
`g_ftype[]` in the firmware's `tools/common/fc.c` — that array is the only
authority. Adding a field to the device does not add it here; both have to be
edited, and six `g_ftype[]` entries are deliberately absent (see the note on
`FIELDS`). `FIELDS` was originally transcribed from a field table in the
firmware's `doc/filter.md`, which had drifted and listed names the device never
accepted; that table is gone now, so transcribe from `fc.c`. (A third copy under
`tools/www/GRISM-T_console-v3/` is legacy — leave it alone.)

Offering a name the device does not implement is worse than omitting it: the
device logs `filter find type unsupport`, drops that `<find>`, and runs a filter
with one fewer condition than the UI showed — matching more traffic than asked,
invisibly. `gtp.imsi` sat in the list that way for a long time. Check `g_ftype[]`
before adding anything, and note that being *in* `g_ftype[]` is not sufficient
either: six entries are there but unusable from XML, and the note on `FIELDS`
records which and why. The firmware repo's own CLAUDE.md covers that side.

## Conventions

- Logic goes in `grism-core.js` and gets a test. The JSX composes, it doesn't compute.
- Every user-facing string goes through `tr()`. No literals in JSX. (`FIELDS`
  labels are the exception: they are plain English in core, not translated.)
- Bump `STUDIO_VERSION` in `i18n.js` on every change.
- Comments explain *why*, not what. Most comments in this codebase record a
  decision or a trap; keep that bar.

## Things that bit us

**A parser must not invent content.** `parseRun` used to substitute a default
`P0→F1→P1` chain (and a starter filter) when the XML had none, with no warning.
Loading a device config that legitimately has no `<chain>`, then exporting or
submitting, silently added forwarding the device never had. Both tabs already
render their own empty state, so the parser now returns exactly what the XML
said. Tests guard the round trip.

**State that is set and ticking is not state that is shown.** The firmware
update, restore and factory-reset flows set a `wait` state and ran a countdown
effect on it for a long time, and `powered` likewise for reboot and shutdown —
but no JSX ever rendered either, so every one of those flows looked like it had
done nothing at all. `no-undef` cannot see this: the names are defined and are
read by the effect. Only opening the page does.

**A hold has to start before the slow part, not after it.** `uploadAndWait` only
reached `setWait` once the POST resolved, and only on success. A firmware image
is tens of megabytes, so the page stayed live for the whole transfer, and a
device that dropped the connection while applying landed in the catch, where the
hold never appeared. It now holds from the first byte and lets go only on a real
HTTP status, which means the device answered and refused.

**Report what you can observe, not a guess.** That same overlay used to promise a
five-minute countdown. How long an image takes to apply varies, and the clock
kept counting after the device was already back. It now polls `get_version` and
reports installing / restarting / complete — reaching complete only after having
seen the device go away, since it still answers for the first seconds of an
update and would otherwise flash success before anything had happened.

**Paths must be relative to the Vite base.** `index.html` referenced
`/data/favicon-*.ico`, which only the device's nginx serves; on Pages that
resolves against the domain root and 404s. The `site` branch even carried a
`docs/data/` copy that the published path could never reach. Reference bundled
assets as `./…` so they resolve under `/grism-studio/` wherever it is served.

**`cid` and node ids are not configuration.** They're React keys, regenerated on
every parse. `diffDoc` therefore compares each item's *serialised XML*, not its
in-memory shape — `normalizeDoc` also adds defaults (`alt`, `fattrs`, `fidAlt`)
that differ between construction paths. Comparing objects marked an untouched
document as entirely rewritten.

**Chains have no stable identity.** `diffDoc` matches them on content. An edited
chain reads as one removed plus one added; its `cid` is still in `touched` so the
row badge works.

**The i18n dictionaries are two separate blocks in one file.** A naive
`str.replace()` for a key usually hits the English block twice and never reaches
`zh-TW`. Anchor on a value that only exists in the block you mean. Two tests
guard this: key parity, and "no zh entry still holds the English text".

**Undo/redo is StrictMode-proof.** `setDoc` is a recording wrapper that computes
the next doc from `docRef.current` synchronously. Anything random (`nid()`,
`mkGroup()`) must be computed *outside* the updater, or StrictMode's double
invoke produces two different snapshots.

**`docSnapshot` normalises undefined arrays to `[]`.** Without it
`JSON.stringify` drops the key and undo can't restore an emptied section.

**Overlay editors need identical metrics.** `XmlEditor` stacks a line-number
gutter, a highlight layer and a transparent textarea. Padding, font-size,
line-height, letter-spacing must match exactly across all three or the caret
drifts from the text. Only the textarea scrolls; the others are synced and set to
`overflow: hidden`. The gutter needs a definite height or it stretches the
container and the pane looks split in two.

**`<label>` swallows clicks.** A label forwards any click inside it to its
control, which broke the scrim and buttons of the interface picker. Use `<div>`
for anything containing its own controls.

**`""` is not `"all"`.** For the interfaces field, empty means "nothing selected"
and is a validation error; only the literal `"all"` means everything.

**linkedom is lenient.** It auto-closes dangling tags where a browser's
DOMParser reports a `parsererror`. `grismXmlProblems` runs `xmlError` first so
both hosts agree.

**Field widths are content-driven.** `.find-row .val` sizes in `ch` against the
mono font so a full 36-char JA4 fits without scrolling, and outweighs the
trailing `.spacer` so it actually claims the row's free space. Eyeballing a px
value is how it ended up truncating at every viewport below 1920.

## The linter earns its keep

`no-undef` catches the one class of bug the suite cannot: a reference to a name
that doesn't exist throws at render and blanks the whole page, and a function
that's never called in a test is never checked. This has already caught two real
blank-page bugs (`listFiles`, `DEFAULT_PORTS`). `no-dupe-keys` caught 37
duplicated i18n keys. Keep the rule set small so it stays fast and signal-only.

There is also a `TabErrorBoundary` around the tab area: a render failure shows
the message and stack in place instead of blanking the app. That's how the
`listFiles` bug was diagnosed.

## The bar: two rows that stand still (2.453.0, 2026-12-23)

The user asked what opening and folding a section in the bar was like to use, and
had the proposal carried out (依你建議做). Until then a section's pages slid out
beside its button and folded again on a second click: measured on a Q8, opening
封包處理 moved 流量統計 650 px and 系統 as far, and the bar grew from 59 to 102 px
(134 at 1100 px wide), taking the page with it.

- **First row** (`.top-main`): the sections, the bell, the way back to GRISM
  Manager, the account. Nothing in it depends on the page.
- **Second row** (`.subbar`): the section's pages, always in view, and at its right
  end what belongs to the open document (`.subbar-tools`: undo, validity, the
  template and return chips, the load button last so that nothing pushes it).
- A section opens on the page it was left on (`lastTab`), and a click on the one
  you are in does nothing. A module made or released from the settings forgets the
  pipeline's, so that it opens on the module's page.
- 進階, the fold round 輸入 / 輸出 / 動作, is gone: there is room for them. With a
  module (MEC) the editor's pages still fold behind 編輯器, as the user asked for
  that (2026-11-19).
- GRISM-A's bar is 總覽 封包處理 流量統計 系統, GRISM Studio's names in its order (2.489.0; the user: 把連接埠改成流量統計 然後跟封包處理交換位置;
  `tab.ports` and `#ports` stay the ids), and all three sections have the second row since 2.490.0 (封包處理跟流量統計裡面功能的切換也改成跟系統一樣):
  `SubTabs` draws a view's pages into the frame's row by a portal, since the view knows their counts. 告警與事件 and 設定 keep a
  switcher in the page, a third level. Undo, discard, check and commit are on the six pages that edit only (2.491.0). Its sections remember too.
  `/data/release-tools/grisma-subtabs.mjs URL` checks it, `DIST=` shows a build not installed yet over a switch's own data.
- One case still wraps: MEC with the editor open, in English, at 1100 px, where the
  document's tools take a line of their own.

- **GRISM Manager's bar is the same one** (2.463.0; the user, 2026-12-24: manager最上層跟第二層的選單 可以做得跟GRISM一樣嗎): `.top-main` and `.ws-switch`
  with its eight pages, the plugins' two still in a frame of their own there (the user, 2026-12-09), and `.subbar` under it for 設定,
  whose page is remembered like a section's. Where a page has no second row the first is closed by a line (`.alone`, as GRISM-A's).
  A plugin's page draws the second row itself (`.px-bar` in its style.css): `mgrbar.mjs MANAGER-URL BOX` compares the two with a
  box's own, property by property. `.mgr-nav` and `.mgr-subnav` in manager.css are GRISM-A's now.

`/data/release-tools/navbar.mjs BOX` checks it (`DIST=dist` serves a build in place
of the box's own, putting nothing on the box), `navmgr.mjs` through a manager,
`ganav.mjs` GRISM-A.

## What the page says itself, in the page's language (2.453.1, 2026-12-23)

The checks in `grism-core.js` (`VAL`, `filterProblems`, `captureProblems`,
`loggingProblems`, the XML checks, ...) write English and the page used to draw it
as it was, on the Chinese page too. They still write English -- `test.js` and the
exports go by it -- and **whatever draws one passes it through `pageMsg(text, lang)`**
(`PAGE_MSG_ZH`, then `deviceMsg` for what the device said; a row handed `t` alone uses
`t.lang`). `test.js` collects every message out of the two source files and fails on
one with no Chinese text, on a list that draws one raw, and on Chinese in an English
entry of either word table (the GRISM-A page named its own pages in Chinese there).
Still English on the Chinese page: the field labels, the words of the browser's XML
parser, and refusals of the device that `DEV_MSG_ZH` does not know.
`/data/release-tools/zhmsgs.mjs BOX` brings the messages up in a browser and
`enzh.mjs URL [grism|grisma]` lists the text in the other language on every page
(both take `DIST=dist`).

## The rules table: the "or", and rows no packet reaches (2.454.0, 2026-12-23)

Two of the user's tables read alike and were not: row 7 of one said "not F10 **or** F7"
where the other said "and", in the same grey. "or" is `.or-word` now (`--or`, purple,
used for nothing else) in the rules view, in the open row's any/all select and in the
Overview's table. It has no warning of its own (the user: 或應該不用加警告, 也是有可能會出現).

What warns is a row nothing reaches: `aclRowWarnings(rules)` in `grism-core.js` asks,
with a small satisfiability search over the filters as independent yes/no values, whether
the rows above leave the row anything, and names the one that takes it, or the fewest
together (`dead`), or that the row's own conditions contradict (`never`). A row that
forwards nothing is named only when a single row above does something else with its
packets, since the end of a branch whose every case is taken (F1 & F2, F1 & !F2, F1) is
in most chains. It shows under the table (so no row moves), as a mark on the row, in the
folded header, and through `aclDocWarnings()` in the bar's pill and the Export list; it
blocks nothing. Over the 323 chains at hand it names only the user's UG/CS fall-throughs,
which are dead for real. `test.js` holds it against every outcome of 400 random tables;
`/data/release-tools/rulewarn.mjs BOX RUN.xml` checks the page, writing nothing.

**The Overview has a table per chain too since 2.455.0** (the user, the same day: Grism首頁規則表 不要把chain合併評估).
`docRules()` used to put the chains of one ingress in one table with the rows numbered on; each chain runs by itself, so
a group is one chain now (`key` = ingress#nth, which the open tables go by across a reload) and `shared` has the page say
that once where a port has several.

**What the Overview says a configuration does is read from those tables since 2.456.0** (the user, the same day:
針對首頁這份設定在做什麼 的推測 有可能在更精準嗎? -> 照這個方向做). `src/purpose.js`, `readPurpose(doc, {t, hbTargets,
deviceFilters, loopPorts, portDescs})` -> `[{text, refs, sub, more}]`; the words are `rd.*` in i18n.js. It replaces
`inferIntent()`, which said a sentence for every word it met ("443" anywhere was web traffic, a heartbeat filter no
chain used a failover, a box that stops when its link is down "link failover"). How it works, and what to keep:
- `policy(table, down)` decides the filters that are not about the packet -- link down and heartbeat misses by an
  assumed set of failures, an empty filter by its blockifempty and the entries the device holds -- and leaves the
  packet's own conditions down to the row everything else takes. A failure sentence is written by asking it, never
  because the filter is there: "any of them is passed over, all missed is straight through" only after every
  combination was tried (up to 8 failures).
- `layout()` finds the ports' parts: heartbeat targets first; without them a device is what a failure leaves out, or a
  pair of ports both ends reach by the same condition and get their packets back from. Lines are pairs whose rest goes
  to each other, linkpairs that do, or two ends that meet through devices.
- Every sentence carries the rows it stands on (`refs`: ports, rows, `at` = the chains' places); the page opens and marks
  them. **What the rows cannot say is left out**; add a sentence only with its rows.
- `/data/release-tools/purposecheck.mjs` holds it against the chains themselves on every run.xml at hand (70
  configurations: 125,600 made-up packets walked through the trees, 900 walks along the lines under failures, and each
  sentence's filters and ports against the rows it names): run it after any change here. `ovrules.mjs` clicks the
  references on a box (`SHOW=1` prints the sentences).

**A page keeps the scrollbar's room since 2.456.0** (the user: 系統 設定 點選上面那一排 如果出現卷軸也會跳動):
`scrollbar-gutter: stable` on the containers a page scrolls in (`.sys-wrap`, `.ov-wrap`, `.chain-rules`,
`.export-layout`, the manager's `.mgr-main`); a new one belongs in that list. `/data/release-tools/studiogutter.mjs BOX`
measures every page with real scrollbars (1200 / 1185 px before, 1185 everywhere since).

**The SNMP card's OID examples are in three groups since 2.457.0** (the user, the same day: 幫我補充說明到snmp的oid範例):
interfaces, the device itself (`grismSystem`: CPU, memory, disks, fans, power supplies) and the standard HOST-RESOURCES-MIB.
`snmpExampleGroups(mib)` offers the second only where the device's own MIB file defines `grismSystem`, since the file and the
sub-agent that answers come with one image. `/data/release-tools/snmpexamples.mjs BOX` asks the box every OID the page lists
(`EMPTY=.2.1.6.6.1.2` on a Q8, which has no power supplies to read).

## A port's WAN / LAN side shows on the interface traffic page (2.459.0, 2026-12-24)

The user: 如果有指定LAN/WAN的介面 可以顯示在介面流量上. A tag right after the port's name (`.tf-side`, WAN filled, LAN outlined),
before the marks that come and go so that it stands still; `portSides(cfg)` out of the get_config the page reads anyway; a
port with no side has none. A LOOP port has a LOOP tag the same way (2.460.0, the user: LOOP port也顯示類似WAN/LAN的LOOP標籤),
by its interface's type (`loopPortSet()`), not its description. **The shipped configurations describe no LOOP port since 2026-12-24** (the
user: 預設設定檔把描述的欄位清空), so `portDescriptions()` calls an undescribed LOOP port LOOP in every port list, and Settings ›
Interfaces has the tag too (2.461.0); a description that is there is shown as it is, LOOP too (2.461.1). There the description of a LOOP port is
locked while the box's engine is an ARM64 one up to 2.9.80 (`loopByDescription()`): those know a LOOP port by that word, and
without it the engine does not start again. `/data/release-tools/loopnames.mjs BASE` checks all of it in the browser. `/data/release-tools/tfside.mjs BASE` checks it with the sides put into the answer in the browser.

## The settings have a search (2.458.0, 2026-12-23)

The user: GRISM系統 設定 新增搜尋功能. 搜尋設定 stands beside the page's title (Ctrl+K there too); 2.458.0 had it in the
bar beside the tab, moved at the user's word (搜尋 放在 設定裡面感覺會比較適合). Not for an account below config, which has one
card.

- **`src/settings-index.js`** is what can be found: a line per card with its section, its fields' label keys, the names the
  device's configuration gives them, and other words people use, in both languages. **A card or a label added to the page
  goes in there**: `test.js` reads GrismStudio.jsx section by section and names what is missing.
- A query's words must all be on the card; both languages count whatever the page's is; a Latin word matches from its
  start, Chinese anywhere and without spaces; a configuration name by any part of it. Nothing typed lists every card.
- `needs` in SettingsTab leaves out what this device or account does not have, where that is known before the section is
  read (cpss, port speed, port mode, Xtunnel, switch mapping, grism_syslogd, administrator); a card that does not turn up
  in 12 s is said not to be there.
- `seekSetting()` (`src/SettingsSearch.jsx`) goes to the card or field by its text on the page, keeps it in place while the
  cards above it are still being read, and stops at the reader's first move. A field that exists only once a row does (a
  collector, a webhook) leaves the card lit.
- **Esc did not close the pipeline's search either**: ModalA11y takes Esc and clicks the scrim, which only knew
  mousedown. A new window of that kind needs an `onClick` for `detail === 0`.

**GRISM Manager's 設定 has the same panel** (2.462.0; the user, 2026-12-24: 設定這邊新增搜尋): `SettingsSearch` takes the words (`other`), the
index (`list`) and the pages (`sections`), `seekSetting` where titles and fields are. Its index is `src/manager/mgr-settings-index.js`,
held to the manager's pages by `test.js` the same way; a change to the shared two is checked on both (`mgrnotices.mjs` there).

`/data/release-tools/setsearch.mjs BASE` checks it (`DIST=dist` for a build not on the box; `ALL=i/n` picks every field of
every card, in n parts side by side).

## Beside other Studios: hidden, unsaved, one look (2.480.0, 2026-12-31)

GRISM Manager shows several nodes' Studios beside its node list, in one page (0.42.1; its CLAUDE.md, "The 節點 page"; `src/manager/Workspace.jsx`). `src/beside.js` is
what a Studio does for that, and for being one of several browser tabs:

- **A reading that is only shown goes through `everySeen(fn, ms)`** (GRISM-A: `useReload`): not while the page is hidden, at once
  when it is seen again. A plain `setInterval` is for what follows an action under way -- a download, a reboot, a capture, a
  countdown -- and repeats faster than every 5 s, which the manager relies on for older builds. test.js lists the ones there are.
- **`useUnsaved(x)`** says whether something typed was not submitted: the browser asks before the page is left, and the manager
  before it closes a pane (`window.GRISM_UNSAVED()`).
- **Language and theme picked in one page are the others' too** (`useSharedLook`, the storage event).
- `/logout` may never answer in a pane (the manager asks first and signs out of everything itself), so `doLogout` changes nothing before it.

## A Q16's links to a GRISM-A under the front panel (2.481.0, 2026-12-31)

`gaPanel()` (what is what) and `gaPanelLayout()` (where) in grism-core.js, `src/GrismaPanel.jsx` draws. A V port's link is the engine's word only while the
GRISM-A answers (`state.servers.<name>.say === "ok"`): otherwise the engine says "up" for all of them, so they are 不明 in the drawing and in the
table. `gaOrder()` puts a link's V ports in the table where its four cages stood (2.482.0), and 只看 GRISM-A 的介面 leaves the others out. The port at the other end is named when exactly one other port of the GRISM-A is up at the link's speed. `/data/release-tools/gapanel.mjs`.

## Known rough edges

- `GrismStudio.jsx` is one 6000-line file. Splitting it by workspace is the
  obvious next refactor; the module boundary at `grism-core.js` already holds.
- Vite warns the bundle exceeds 500 kB. Harmless, but lazy-loading the simulate
  and traffic tabs would fix it.
- The device's `X-PacketX-Username` cookie is HttpOnly, so the signed-in name
  comes from `/grism/task/get_current_user` if that endpoint exists; otherwise the
  UI falls back to a generic marker.
