# GRISM Studio Operations Manual

GRISM Studio is the web interface of the GRISM packet broker. Open it in a browser; nothing is installed.

Enter the device's management IP in the browser; the factory default is `192.168.1.150`. The device redirects to `https://192.168.1.150/grism-studio/` by itself (HTTP is redirected to HTTPS too).

This manual covers GRISM Studio 2.453. Firmware 6.6.261220.1 / 7.6.261220.1 carries an earlier Studio, whose top bar is laid out differently (see 1.2); what is marked as needing a newer engine comes with the next firmware. The screens are from a T12S-MEC and a Q8; other models differ in their port count and settings sections.

---

## 1. Getting started

### 1.1 Signing in and account levels

Account menu (top right) → **login**, then the device's username and password.

![Account menu: who is signed in, language, appearance, the Studio version](img/manual/en/account-menu.png)

**You can look around without signing in**: Studio loads a template so you can learn the interface and try editing. These actions need a session:

- Loading the device's running configuration
- Submitting a configuration
- Traffic statistics, system status, system log
- Packet capture

The session survives a page refresh. Without one, the sign-in dialog opens by itself when the page loads; close it to go on looking at the template.

**Accounts have four levels**, set under Settings → Login authentication → Local accounts:

| Level | May |
|---|---|
| **view** | read everything and edit the browser's draft; submit nothing |
| **operator** | + the packet path: submit filters and chains, replays and pcap files, packet capture, clearing counters and the MEC table, bypass relays, acknowledging alerts |
| **config** | + the device's settings: packet processing parameters, timezone, SNMP, services, alerts, switch, crash debugging, reboot |
| **admin** | + accounts, login servers, the management IP, management access list, firmware, backup and restore, halt |

A button above your level is greyed out, and pressing it anyway names the level it needs. Every account can **change its own password**; for a view-level account that is the only card the settings page shows. At least one administrator must remain: the last one cannot be deleted or demoted.

**Opened from GRISM Manager**: a node opened from the manager's node page uses the manager's session; there is no separate sign-in to the node. The node's own Studio is used when it is signed, the manager's copy otherwise; the node page says which.

### 1.2 Layout

Two rows stay at the top and do not move as you change pages:

![The two rows: the workspaces, the alerts bell and the account menu above; the workspace's tabs and the configuration's tools below](img/manual/en/bar.png)

- **Upper row**: the three workspaces (Pipeline, Traffic, System), with the alerts bell and the account menu on the right.
- **Lower row**: every tab of the present workspace, always in view; click one to go there. In the Pipeline its right end holds the tools of the open configuration: undo / redo, "valid" or the number of problems, and load running (which the Overview has too).

| Workspace | Purpose |
|---|---|
| **Overview** | What the loaded configuration does, in words; click **GRISM STUDIO** at the top left to open it |
| **Pipeline** | The main editing workspace |
| **Traffic** | Live interfaces, sessions, services, countries, the MEC mapping table |
| **System** | Device status, log, settings |

Each workspace remembers the tab it was left on: go to another workspace and back, and you are on the same page.

> 💡 Studio 2.452 and earlier have a single row: a workspace's tabs open beside it when it is clicked, and Inputs, Outputs and Actions are inside a further "Advanced" group. What they do is the same.

### 1.3 The toolbar

**Load running** — fetches the running configuration and opens it for editing. If there are unsubmitted changes, it asks first. The **▾** joined to it opens the configuration file menu: edit run.xml or one of run1.xml–run15.xml, and add, upload, download or delete them (see 3.8). When the open file is not run.xml, the button names it.

The button carries the **sync indicator**:

- **In sync** — what you are editing is exactly what the device runs
- **Unapplied changes** — something was edited but not submitted (edits in the MEC form not yet applied count too)

**Problems and warnings** — shows "valid" or "N problems / N warnings". Click for the list; every entry has "go to", which jumps to the place. Nothing can be submitted while there are problems.

**Undo / redo (↶ ↷)** — only in the Pipeline workspace. Each section (filters, inputs, outputs, actions, chains) keeps its own history; an edit in the rules table is a chains edit, and the MEC tab's form has a history of its own. `Ctrl+Z` / `Ctrl+Shift+Z` do the same while the cursor is not in a field.

**Search** — the last of the Pipeline tabs, or `Ctrl+K` (see 3.9).

**The alerts bell** — the device's current alerts. With alerts open the bell shows their number; click it for the list and to acknowledge them (see the Alerts section in 6.3).

![The alerts bell](img/manual/en/alerts-bell.png)

**Account menu** — sign in / out, language (中文 / English), appearance (light / dark), and the Studio version at the bottom.

### 1.4 Where the configuration came from

The toolbar names the source of the current configuration:

- **The device's running configuration** — loaded from the device, the usual starting point
- **The "XXX" template** — a built-in example, not yet adjusted for this device
- **Manually entered configuration** — XML pasted or edited on the Export page

> ⚠️ Submitting a **template** gets an extra warning in the confirmation: its ports and parameters may not fit this device.

---

## 2. Overview

Once a configuration is loaded, this page says in plain words what it does: how many filters and chains, which ports, and **what it does with the traffic**; the **rules** below it lay every chain out as a table, row by row, as it really decides.

![Overview: the template's description and the rules](img/manual/en/overview.png)

What the configuration does is read from the rules below. First where the traffic goes: the **lines** whose two ends reach each other and the devices in between (known from the heartbeat targets, or from the rules themselves), the base-station, core and edge sides of a MEC breakout, an SD-WAN tunnel, the ports traffic is copied to or spread over. Then the exceptions: what is dropped, passed or sent elsewhere, and what changes when a link or a heartbeat fails. Each sentence names the rows it stands on ("P4 row 2"); click them and the table opens with those rows marked. Filters no chain uses and rows nothing reaches do not count, a list that is empty right now is named as such, and what cannot be told from the rules is left out. With a template loaded, this is the template's own description.

**Rules** — one table per chain, under its ingress port, unfolded the way the engine walks a chain: **read top to bottom, the first row that matches decides**. Each row gives the conditions it needs, the action (which port or output, drop, or not forwarded) and a note; the last row, "anything else", is where what matched nothing above goes.

- Several chains on one port have a table each, numbered from 1; every chain runs by itself, so rows of different tables can fire together. Ingress processing (adding a VLAN tag, say) is written in the table's header.
- Tags beside a condition: **state** (a link, a heartbeat: the device's state, the same for every packet at a given moment), **session** (decided on a flow's first packet), **list** (kept in another configuration file or on the device).
- **Unreachable**: a row that no state of the device reaches is dimmed and tagged unreachable — the conditions it would need were all taken by the rows above it.
- The **note** column is the `alt` of the row's last filter step (the chain picture's "Note (alt)" field), else the XML comment beside it, else the step above; hover a note for where it came from.
- The tables start folded; click a header to open one, or "expand all / collapse all" at the top right. Filters no chain uses are listed at the bottom.
- Hover a filter for its conditions. When the editor has another file than run.xml open, the Overview describes that file.

---

## 3. Pipeline

The core workspace. Three concepts first:

```
filters (match conditions)  →  chains (decide where)  →  outputs (which port, what changes)
```

- A **filter** defines "what kind of packet", and can be reused
- A **chain** strings ingress ports, filters and outputs into a decision path
- An **output** says which port, and whether to rewrite, encapsulate or duplicate

### 3.1 Chains

The top left of the tab switches between two views: the **picture** (described here) and the **rules table** (at the end of this section); the page remembers the one used last.

In the picture, the canvas in the middle draws one chain as a flow. The chain list is on the left (drag to reorder); the editor column on the right.

![Chains: the list, the canvas, the editor column](img/manual/en/chain.png)

**Node types**:

| Node | Meaning |
|---|---|
| **Ingress** | which ports the traffic enters on; always at the top |
| **Filter** | a decision, with a "match" leg (solid green) and a "no match" leg (dashed red) |
| **Output** | which ports or named outputs (`O1`…) |
| **Drop** | not forwarded |
| **Unset** | this leg has no destination yet; a chain needs at least one leg with one |

**How to work it**:

- Click a node → the editor column on the right edits it; the top of the column shows the node's place in the chain (ingress → … → this node), and each step is a link to that node
- **Hover a node for a tip**: ingress and output nodes show port names and descriptions plus the advanced VLAN operations (tag / strip); a filter node shows the conditions it really matches
- An output node's editor offers "+ filter (this → match)" and "(this → no match)" to insert a decision above it, choosing which leg keeps this output
- A filter node's editor offers "− filter" to remove the decision, keeping either the match or the no-match leg and joining it to the level above; the other leg goes with the filter
- At the top of a filter node's editor is **Note (alt)**: this step's own note, written as `<fid alt="…">` and shown on the node and in the Overview's rules. It belongs to the step, not to the filter, since one filter can mean different things in different places
- An edit moves the node you changed and nothing else
- `Ctrl` + mouse wheel zooms the canvas, dragging empty space pans, "fit" shows the whole chain

**Output mode**: with several ports choose "duplicate" (every port gets a copy) or "load balance" (split by the chosen fields).

**The rules table view**

![Chains → Rules table: each chain a table, a row opened for editing](img/manual/en/chain-rules.png)

Each chain is a table, read like the Overview's rules: top to bottom, the first row that matches decides; the fixed last row, "Anything else (matched no row above)", is the table's default action.

- **Click a row to edit it**, one row at a time; ✓, `Esc` or a click outside the row closes it. A view-level account sees the text only.
- **Conditions**: pick filters from the list — the document's, or the lists in the device's other configuration files (with their entry counts); "**New filter…**" at the top opens the filter editor beside the table, and the filter exists only once "done" is pressed. Several filters in one group are "any of" or "all of" (written "or" and "and" in the row, **the "or" in purple**); hovering a filter shows "**not**", which makes it count when it does not match; "**+ and…**" adds another group that must hold as well, taken back with that group's ✕. A row with no condition at all is "any packet", and no row below it is ever reached.
- **Action**: not forwarded, drop, or "send to…" with one or more destinations (ports, the document's outputs, or "**New output…**"); with two or more, "copy to each" or "load balance" and by what. Click an output among the destinations to edit it in place.
- **Note**: optional, written as the `alt` of the row's last filter step.
- **Order**: drag the ⠿ beside a row's number to move the row, the ⠿ in a table's header to move the whole table. Hovering a row shows ＋ (insert a row below) and ✕ (delete).
- **Ingress and name**: click the ingress or the name in the header to change them; "+ Add an ingress table" adds a chain. Tables fold, with "expand all / collapse all" above them.
- A row that can never be reached is dimmed, the table's header says "**⚠ N rows unreachable**", and the line under the table names the row above that already covers it. The validity indicator and the Export page list the same warning; it does not stop a submit.
- A rules-table edit is an edit of the configuration: it can be undone, the sync indicator shows it, and it is submitted from Export. The table as typed is kept in a `<!-- grism-acl … -->` comment above the chain; once the chain is changed in the picture or the XML, the table is listed afresh from the chain, and says so.

### 3.2 Filters

Pick a filter on the left, edit its conditions on the right.

![Filters](img/manual/en/filters.png)

Conditions form a tree: `and` (all), `or` (any), `not`. Each condition is a field, a relation and a value, such as "`vlan.id` == `921`".

Each condition has an optional **id** field on its right: the condition's own number (`<find id="…">`), digits only. A matched-packet syslog target with `find_id` on (and the DNS log) names the condition that matched by it; left empty, nothing is named. The ids a list file already carries stay through editing and submitting in the Studio.

The fields cover L2 to L7 (MAC, VLAN, IP, ports, TCP flags, TLS/JA4, DNS, GTP, HTTP, the MEC cell, …). **The field list is the firmware's** — a name the firmware does not know is silently ignored, so pick from the list rather than typing an unlisted name.

Deleting a filter selects the **next** one (not the first). Inputs, outputs, actions and chains behave the same.

**Filters of other configuration files** — the filters of the device's other files (run1.xml and the like, usually big lists) are listed below the document's under "In run1.xml" and similar headings; one opens **read-only**, with the chains of the open file that use it. To change it press "**Edit in run1.xml**": the editor opens that file with the filter picked, and "**← back to run.xml**" appears beside the load button to return where you were. A file over 1 MB lists its filter ids only. A new filter's id skips the ids the other files use; an id defined in two files is flagged.

### 3.3 Inputs, outputs, actions

**Inputs** — traffic sources that are not physical ports: a pcap replay (`replayPcap`), a traffic generator.

> ⚠️ `replayPcap` **transmits out of the port** rather than injecting ingress traffic. For the packets to enter the pipeline the port has to be a LOOP port.

Replay pacing is one of three, the first that is set winning: a fixed interval (`msinterval`, ms), a fixed rate (`speed`, Mbps; `-1` is as fast as the port takes), or the capture's own timing, which the **speed ratio** (`ratio`) scales: `25` plays 25 times faster, `0.5` at half speed (firmware 2.11.32 / 2.9.35 and later; older firmware ignores the field).

**Outputs** — named outputs (`O1`, `O2`…), which can:

- rewrite the packet (MAC / IP / ports / TCP MSS)
- add or strip VLAN tags (Q / QinQ)
- encapsulate (VXLAN / NVGRE / GRE / UDP) or decapsulate (GTP, GRE, VXLAN, MPLS, …)
- answer, mirror, redirect
- cap the rate, cap the packet length
- write to storage (pcap files)

**Actions** — ingress-side processing such as ARP / ICMP replies, ingress VLAN operations, heartbeat probing, and link pairs (one side down forces the other down). On arm64 models (engine 2.9.69 and later) an action can also tick "**UDP check-alive reply (3090)**": the action's IP address answers check-alive questions sent to UDP 3090, the way an ICMP reply does.

### 3.4 Simulate

See where a packet goes before touching the device.

![Simulate: the device's ports above, the ingress port and each filter's verdict on the left](img/manual/en/simulate.png)

1. Pick an **ingress port**
2. Set each filter to "match" or "no match" (or all at once)
3. Press "▶ play": packets are sent continuously and the animation shows their path

**Inline devices**: add a virtual inline device (an IPS, say) between two ports. A packet leaving on port A comes back on port B, and if B has a chain of its own the packet continues down it — the full path of a chained deployment.

**Inputs**: an input in the configuration (replay, generator) starts at its port; click its badge to send from there. If that port is neither a LOOP port nor wired to an inline device, the panel says the packet leaves the device and enters no chain.

**Follow the device**: the toggle beside play. Studio then reads the device's port and filter counters, draws the traffic really flowing on each port and checks it against the configuration — ports no chain uses, ports the configuration uses but that are down, LOOP returns, output drops. An inline device drawn on the panel is taken as really wired.

Filters and outputs show their details on hover here too.

### 3.5 Export and submit

This page shows the complete configuration XML, and is where it is submitted.

![Export: the XML on the left; validation, saved configurations and previous versions on the right](img/manual/en/export.png)

**Changes (diff)** — whenever the configuration differs from what was loaded, the whole file's diff is shown, added and removed lines in colour. Click the change count to **jump block by block** ("+" to the next addition, "−" to the next removal).

**Submit to device** — replaces the running configuration and applies it at once. Not possible while there are problems. The screen is held until the device has loaded it.

**A submit the device refuses says why** — before it takes a file, the device checks that the engine will find every filter the chains name (pywww 1.50.63 / 1.48.71 and later). When one is missing nothing is written and nothing reloads; the running configuration stays, and the page names the chain, the filter and what is wrong: it is not defined, it is defined further down the file, or it is in a file the engine reads later (see 3.8).

**Roll back unless confirmed** — the confirmation can tick "Roll back by itself unless I confirm within" a number of seconds (10–3600): the device keeps the configuration it had, and unless "**Confirm — keep it**" is pressed in time it goes back to it — for a change that might lock you out. While it waits, a banner at the top offers "Confirm — keep it" and "Roll back now"; a submit made from another browser shows it too.

**Previous versions** — before every submit, Studio keeps the configuration the device was running, up to **10** per configuration file, the oldest removed automatically. Load any of them here, review the diff and submit it back; or delete them. They are kept apart from the saved configurations below.

**Saved configurations** — versions you saved and named. Expand to load, re-describe or delete.

**Edit / format / copy** — edit the XML text and "apply", or copy the whole configuration.

**XML comments are kept** — every comment in the configuration, those inside filters and chains beside each condition and step included, stays where it was across a submit.

This page submits the configuration file that is open; to open, add or upload another one, use the ▾ beside the load button (see 3.8).

> 💡 Unsubmitted changes **live only in the browser**. Closing the tab or refreshing loses them: submit, or save a configuration.

### 3.6 Packet capture

Record traffic to a pcap file and download it.

![Packet capture](img/manual/en/capture.png)

**Steps**:

1. Choose the **interfaces** (several allowed)
2. Choose a **filter** or none (none records everything)
3. Set the **lifetime** in seconds (5 by default; it stops by itself)
4. Choose the **storage** and **folder** (the card shows used / free space; the folder is a list of the storage's top-level folders)
5. "Start capture" → confirm

Files appear in the list below as they are written, marked "writing" while open. Download when done.

The page **remembers what was chosen last**: interfaces, filter, lifetime, storage, and the folder used last on each storage. An interface or filter the device no longer has is left out; a remembered folder that is gone opens the storage at its top and asks for one.

**Worth knowing**:

- A capture is a **parallel, temporary configuration** that runs alongside the running one and **never touches run.xml**
- Both starting and aborting make the device **re-read its running configuration**, which is why both ask for confirmation
- The lifetime only stops recording; "abort" removes the capture configuration

**The rewrite warning**: if a chosen ingress port leads, through its chain, to an **output that rewrites packets**, Studio warns — what is recorded may not be the original packet, and there is a risk to the system. Then either:

- continue anyway (accepting the risk), or
- let Studio **rewrite the configuration**: with enough free LOOP ports each rewriting output is first sent round a LOOP port, where the original packet is recorded; without enough, VLAN tags tell the copies apart. The result is loaded on the Export page for you to review and submit.

**Live packet view (Wireshark-style)**:

With it on, packets show on screen while the capture runs — list, decoded detail, hex dump. A packet inside a GRE or VXLAN tunnel is listed as the inner packet.

- Choose it **before** starting the capture
- The **retained count** is adjustable (200 / 500 / 1000 / 2000 / 5000); older packets fall off the top
- **Up / down arrows** move the selection
- Filter expressions take `not` / `and` / `or` and parentheses
- Leaving the tab and coming back while the capture runs **reopens** the live view

> 💡 The filter matches the **decoded field text**, not Wireshark's filter syntax.

### 3.7 Modules

Settings has a **Modules** section, and the modules (MEC so far) are listed there from the start; nothing is added. A module is a feature described by a few fields: the card has two buttons, **Apply** (after a confirm: the module is put on the device, the pipeline page gets its tab in front, what is forwarded does not change yet) and **Release** (after a confirm too: the module is taken off). The fields are filled in on the module's tab of the pipeline page, and applying there has the device write the filters, outputs and chains itself and put them in force -- **the first apply with the fields filled in replaces the device's whole packet-processing configuration (run.xml) with the module's**; what it replaced is kept as a pre-submit snapshot on the Export tab, to load back at any time; later applies rewrite the module's own part only. The MEC module, its fields and rule examples are chapter 4. Other modules (SD-WAN, mirror, inline) follow; a new module needs no Studio update.

An apply goes the way an Export submit does: the confirmation can tick the roll-back-unless-confirmed hold, the screen is held while the device loads, and a pending hold shows the "Confirm — keep it / Roll back now" banner on the module page. A module is applied to the configuration file the editor has open (pywww 1.50.41 / 1.48.46 and later; an older device takes run.xml only).

> 💡 Releasing a module removes its filters, outputs and chains only; the settings it switched on stay as they are -- the Settings page is where to switch them off.

> 💡 The former "ACL rules table" module is now the chains tab's **rules table** view (3.1), not a module. An older configuration's `grism-module acl#…` markers are taken out at the next submit of that file; the chains themselves do not change.

### 3.8 Other configuration files (run1.xml–run15.xml)

Besides run.xml a device can hold **run1.xml to run15.xml**, usually big lists (IP, domain or URL block or allow lists), which GRISM Manager's filter-list plugin can also deliver. The engine loads them with run.xml, so run.xml's chains can use their filters directly.

**Which filters a chain can use** follows from the reading order: the engine reads run1.xml to run15.xml in turn and run.xml last. So run.xml's chains can use any list's filters; a chain written in runN.xml can only use filters above it in the same file, filters of a lower-numbered file, or a later file's list when that one loads live (see "Live filter updates" in 6.3). A submit naming a filter that cannot be reached is refused, with the reason.

![The ▾ beside load running: the configuration file menu](img/manual/en/runfile-menu.png)

- **Switch**: the ▾ beside load running lists each file with its size; click one to edit it instead (with unsubmitted changes it asks first). A file over **1 MB** is greyed out: it cannot be opened in the editor but can be downloaded; a file that has grown past 1 MB since it was opened loads run.xml instead at the next load, saying why.
- **Download / delete**: the ↓ and ✕ at the end of each row. A delete asks first; deleting the file being edited opens run.xml. Deleting a list does not take its filters out of the engine at once: that waits for the device's next reload of its configuration.
- **Add a file**: opens an empty runN.xml (the first unused number), which exists only in the browser until submitted — the menu marks it "new, not submitted" — and is written to the device by a submit from Export.
- **Upload a file**: pick a local XML whose first element is `<run>`; a file named run1–run15.xml keeps its name, any other takes the first free one; a name already there becomes "upload and replace" with the old file's size. A big file is streamed with progress (pywww 1.50.39 / 1.48.44 and later; an older device takes up to 16 MB), and the upload is done once the device lists the new file.

The open file is what the whole Pipeline workspace works on: the Overview, Export, Capture and the modules all go by it, and a submit replaces that file alone, never run.xml. A list over 1 MB is changed by uploading the whole file again.

### 3.9 Search

Find things in the open file: "**Search**" at the end of the tab bar, or `Ctrl+K` on any Pipeline tab.

![Searching P1: the chains it enters, and the rules sending to it](img/manual/en/search.png)

- **A port or an id** (`P1`, `V12`, `F12`, `O3`) matches whole — `P1` does not find `P10`: the chains it enters, the rules-table rows sending to it directly or through an output, the rows using that filter, and the outputs, inputs and actions involved.
- **An IPv4 address**: the filters holding it, and those covering it with a network, a mask or a range (`10.0.0.1-50`, `10.*.1.1`; tagged "in range"), with the rules that test those filters.
- **Any other text**: names, notes and contents, case ignored.
- The filters of the device's other configuration files are searched too, each with its file; a click opens that file, and "← back" returns.
- `↑` `↓` to choose, `Enter` to go, `Esc` to close.

---

## 4. MEC breakout

Placed between the base stations (eNB / gNB) and the core (EPC / 5GC), GRISM can break selected UEs' traffic out to an edge server on the spot while everything else goes to the core as before. This chapter explains how it works, how the **MEC module** sets it up in minutes, and the usual rule patterns. The screens are GRISM Studio 2.303 on a T12S-MEC; the module needs firmware 6.6.261124 / 7.6.261124 or later.

### 4.1 How it works

- **Learning**: the device reads the S1AP (4G) / NGAP (5G) signalling between the base stations and the core and notes each UE's address, uplink and downlink GTP tunnels, cell and SPID in the **MEC mapping table** (Traffic → MEC). A UE's address is learned from its first uplink packet.
- **Uplink**: UE traffic arriving on the RAN-side port inside GTP is handled by the rules -- **break out** (GTP removed, sent out of the edge port towards the edge gateway), **drop**, **to the core** (forwarded unchanged), or **UE to UE** (GTP removed and wrapped again into the destination UE's downlink tunnel, back out of the RAN-side port, never touching the edge). What matches no rule goes to the core.
- **Downlink**: for a packet the edge server sends to a UE, the device answers the ARP on the UE's behalf (only while the RAN-side port has link), wraps the packet into that UE's downlink tunnel and sends it out of the RAN-side port; each edge port answers for, and accepts, the UE ranges that break out through it and no others.
- **Cell and SPID**: a 4G cell value is the top 20 bits of the ECI (the eNB id); a 5G one is the top bits of the NR Cell Identity, how many being `nrCellIdentityBits` (26 by default). The value a rule takes is the `cellid` column of the MEC mapping table, and the table offers the values the device has actually seen. The SPID (SubscriberProfileIDforRFP) is only read whole with SCTP reassembly on, which the module switches on by itself when a rule uses an SPID.
- Traffic from the core towards the base stations is forwarded unchanged.

### 4.2 Setting it up with the module

**Step 1: put the module on the device.** System → Settings → **Modules**, **Apply** on the "MEC breakout" card and confirm. Nothing the device forwards changes yet; the Pipeline merely gets a **MEC** tab in front, with the tabs from Chains to Export folded into "**Editor**" beside it (a click opens them). **Release** is on the same card.

![Settings → Modules: the MEC module card, Apply and Release](img/manual/en/mec-set-modules.png)

**Step 2: fill in the fields.** Pipeline → **MEC**. Before the first apply the form is empty and says so ("not configured yet"); nothing takes effect until Apply here.

![Pipeline → MEC: the empty form; the fixed last row of the table is where unmatched traffic goes](img/manual/en/mec-tab-blank.png)

- **RAN side port**: where S1/N2 signalling and the UEs' GTP arrive from the eNB/gNB. **Core side port**: towards the EPC/5GC; what is not broken out leaves here unchanged.
- The **rules** table applies to the UEs' uplink traffic arriving on the RAN-side port, **top to bottom, first match wins**; a row's conditions are ANDed, several values in one cell are ORed; the fixed last row, "everything else → to the core", draws where unmatched traffic goes and cannot be changed.

| Column | Meaning |
|---|---|
| UE addresses | the pool the core gives the UEs: a network (`10.45.0.0/16`), an address, or octet ranges such as `10.45.1-20.*`; one value per tag, several allowed |
| Destinations | only traffic to these networks / addresses matches; empty = any destination |
| Cells (advanced) | the UE's cell, several allowed; the values the device has seen are offered while typing |
| SPID (advanced) | the UE's SubscriberProfileIDforRFP from the core (1–256), several allowed |
| Action | break out / drop / to the core / UE to UE |
| Edge port (LBO) | the port the traffic breaks out of; a break-out row only |
| Edge gateway (IP or MAC) | the next hop on the edge side: an IP, whose MAC is learned by ARP, or the MAC itself when the gateway answers no ARP |
| Edge-side hosts (advanced) | the edge side's own addresses (usually inside the UE range): no ARP answer for them |
| Note | optional; names the generated filters |

A break-out row may leave the UE addresses empty and go by cell or SPID alone (on a live network the UE pool is often unknown); such an edge is **open**: everything the edge sends that is not ARP is wrapped back into a tunnel. The **advanced columns** switch sits above the table on the right, and opens by itself, and stays open, while a row uses one of them; the **advanced settings** fold away under the form: "answer the edge's ARP for a UE only while the RAN-side port has link" (on by default), SCTP reassembly (sctpDataChunkReconstruct), 5G cell id bits (nrCellIdentityBits).

![The advanced columns: cells, SPID and edge-side hosts; a row told by cell plus SPID, the gateway as an IP](img/manual/en/mec-form-advanced.png)

**Step 3: preview.** **Preview XML** shows, before anything is applied, what the device would write -- the module's elements, the whole run.xml, and the settings that would be switched on with it; nothing on the device changes.

![Preview XML: the filters, outputs and chains the module generates](img/manual/en/mec-preview.png)

![Preview XML: the settings it would change](img/manual/en/mec-preview-settings.png)

**Step 4: apply.** **Apply** and confirm. What to know:

- **The first apply replaces the device's whole packet-processing configuration (run.xml) with the module's**; what it replaced is kept automatically as a pre-submit snapshot on the Export tab, to load back at any time. Later applies rewrite the module's own part only, and hand-written chains can live beside it.
- The apply also switches on what MEC needs (S1AP/NGAP correlation, GTP inner inspection, the GTP tunnel header in the flow; SCTP reassembly when a rule uses an SPID; nrCellIdentityBits when given). **A settings change takes a config-level account**, reloads the engine's configuration and, on the ARM64 models, restarts the engine (about 5 s).
- The module's filters, outputs and chains are visible (Pipeline → Editor → Chains / Filters / Export), ids from 8001 up, each element preceded by a `<!-- grism-module mec#1 -->` comment; **do not edit them by hand** -- the next apply rewrites them.
- The confirmation can tick the roll-back-unless-confirmed hold (see 3.5); the screen is held until the device has loaded the result. Edits in the form not yet applied show in the sync indicator and can be undone and redone; they survive a trip to another tab.

![The confirm before an apply](img/manual/en/mec-apply-confirm.png)

**Release**: System → Settings → Modules → Release. The module's elements go and the MEC tab with them; the settings it switched on stay; a hand-written configuration it had replaced is loaded back from the Export tab's snapshot.

### 4.3 Rule examples

**(a) One UE range to one edge server** -- the usual case, one row.

| UE addresses | Destinations | Action | Edge port | Edge gateway |
|---|---|---|---|---|
| 10.45.0.0/16 | | break out | P7 | 10.45.255.254 |

To break out only what goes to certain destinations (a server on the edge, say), name them under Destinations; the range's other traffic falls to the last row and goes to the core.

**(b) UE to UE directly, the rest to the edge** -- HWACOM's MEC-G8S template.

| # | UE addresses | Destinations | Action | Edge port | Edge gateway |
|---|---|---|---|---|---|
| 1 | 192.168.10.0/24 | 192.168.10.0/24 | UE to UE | | |
| 2 | 192.168.10.0/24 | | break out | P3 | 192.168.10.254 |

The gateway 192.168.10.254 lies inside the UE range; the module excludes it from row 1 by itself (a UE's traffic to the gateway still goes to the edge), nothing to write.

**(c) Three UE ranges, each with its own edge, isolated from each other** -- HWACOM's HCP3B1EMEC template, three rows per range:

| # | UE addresses | Destinations | Action | Edge port | Edge gateway |
|---|---|---|---|---|---|
| 1 | 10.87.250.0/24 | 10.87.250.0/24 | UE to UE | | |
| 2 | 10.87.250.0/24 | 10.87.251.0/24, 10.87.252.0/24 | drop | | |
| 3 | 10.87.250.0/24 | | break out | P3 | 10.87.250.252 |
| 4–6 | 10.87.251.0/24 | the same three rows | | P2 | 10.87.251.252 |
| 7–9 | 10.87.252.0/24 | the same three rows | | P1 | 10.87.252.252 |

![Nine rows: each range's UE to UE, drop across ranges, break out to its own edge](img/manual/en/mec-form.png)

Each edge port answers ARP for, and accepts, its own range's UEs only, so a host on one edge cannot reach another range's UEs either.

**(d) By cell and SPID (a live network)** -- with the UE pool unknown, the cells (a plant, an office) and the SPID (a group of SIMs) tell the UEs apart, and the core's VoLTE addresses are kept out first:

| # | UE addresses | Destinations | Cells | SPID | Action | Edge port | Edge gateway |
|---|---|---|---|---|---|---|---|
| 1 | | 172.23.63.132-136 | | | to the core | | |
| 2 | | | 68403, 68401 | 150 | break out | P7 | 84:39:8f:f4:25:10 |

Row 1 sends the VoLTE core addresses to the core first (an octet range in Destinations); row 2 is an open edge, no UE range, cell and SPID alone; the gateway answers no ARP, so its MAC is given.

### 4.4 Checking it

- **Traffic → MEC**: whether the UEs are learned, their cell values, tunnels and traffic; "clear" removes idle entries. The suggestions in the cells / SPID columns come from this table.
- **Pipeline → Editor → Filters**: every generated filter has a match counter, so which row matches is plain to see; **Simulate** walks a packet through the chains.
- **Alerts**: the MEC table's fill over its threshold (95% by default) raises an alert (System → Settings → Alerts).
- **System log**: a syslog target of type `mec` under Logging, with `s1apItemsUpdateLog` on, sends every creation, update and release of a table entry -- for tracking a problem down.

### 4.5 Details and limits

- One MEC instance per device is enough: two sets of rules on the same RAN-side port would send unmatched traffic to the core twice.
- The edge's ARP for a UE is answered only while the RAN-side port has link (advanced setting, on by default): with the RAN side down no ARP is answered, which tells the edge server the UEs cannot be reached.
- "UE to UE" works for UEs the table knows, their address learned; a break-out gateway inside the destination range is excluded by itself. A gateway given as a MAC has no IP to exclude, so an edge-side host inside the UE range wants a row above it, "destination = that host → break out".
- The module handles IPv4 UE addresses; IPv6 UE traffic is not broken out.
- Do not mix 4G and 5G on one device (NSA is S1AP and counts as 4G); their cell values differ in width.
- The old way (the template on the Settings → Packet processing → MEC card, ports and addresses edited by hand) still works, but a hand-written configuration and the module should not both manage one RAN-side port.
- By the web API: `get_modules`, `get_module_instances`, `preview_module`, `apply_module`, `remove_module`, see [The web API: the calls and how to use them](tech-web-api.md).

---

## 5. Traffic

Needs a session. Every tab has an auto-refresh interval (10 s by default).

![Traffic: interfaces](img/manual/en/traffic-ports.png)

| Tab | Content |
|---|---|
| **Interfaces** | each port's link, rate, packets, bytes, errors, drops; disabled ports are greyed, virtual and physical ports listed together. On models with a switch (Q16, Q8) a V port the engine sends to while the switch's port has no link is tagged "not sent": the output columns count what the engine sent, and none of it left the device |
| **Sessions** | the IPv4 / IPv6 session tables: totals, live count, NetFlow records, protocol and port distribution |
| **Services** | services recognised by port. Click a row for the hosts behind it (top 100 by traffic), public and private apart |
| **Countries** | packets, bytes, flows and share per country. By default each flow counts under the country of both its ends; give the ports a side (Settings › Interfaces) or list the local networks, IPv4 or IPv6 (Settings › Packet handling › Flow tracking) and it counts the remote end alone, inbound and outbound apart, with "local to local" listed beside. The same card takes the ports to count (none selected is every port). The rules are in [Traffic by country](/en/tech-country.md) |
| **L2GRE mapping** | only with L2GRE mapping enabled |
| **MEC mapping table** | only with S1AP/NGAP correlation enabled: each UE's address, base station, cell, uplink and downlink tunnels and traffic; sortable by column, filterable by address or idle time |
| **Blocked** | only with the firewall syslog block (grism_syslogd, see 6.3) enabled: the connections a firewall reported blocked and held for now, with the seconds each has left, soonest first; 20 a page, searchable by address, `ip:port`, port, protocol or filter. When the table is nearly full or has begun replacing entries, it advises raising the filter's `tuple5_live_hashtable_size` or shortening the hold time |

![Traffic: the MEC mapping table](img/manual/en/traffic-mec.png)

**Clear counters** — resets the statistics; traffic is unaffected. The MEC table has its own "clear", which removes entries idle longer than a given number of seconds.

---

## 6. System

### 6.1 System status

![System status](img/manual/en/status.png)

Model, version, serial, machine id, host name, uptime, device time, load average; a **current settings** card with the management IP, NTP, timezone, the packet-processing features and services in use; then CPU (per core), memory, disks, temperatures, fans and power. Open alerts are listed on this page too.

The **memory card** separates what is **pinned at boot** — DPDK hugepages and the flow table — and computes the usage from what remains, so the percentage means something.

### 6.2 System log

The device's log, in three views switched beside the title (the page remembers the one used last):

**Events** — the log as a table of time, level, source and text, newest first; consecutive lines saying the same thing (digits aside) are one row marked ×N, whose tooltip gives the first one's time and text. Filter by level (all / warnings and errors / errors), source (packet engine, system, web API, alerts; worked out from the line's text), time and text; it refreshes every 10 seconds.

![System log: the Events view](img/manual/en/syslog.png)

**Audit** — for config-level accounts and above. Every sign-in, refused sign-in and change made through the web page or the API, by account and source address; filter by kind of action (sign-in, accounts, settings, packet handling, firmware …), account and time, tick "refused and failed only", or download a CSV. The audit trail is kept on the device's own disk and outlives a reboot or a firmware update (pywww 1.50.53 / 1.48.60 and later; an older device's is read out of the current system log, which the page says).

![System log: the Audit view](img/manual/en/syslog-audit.png)

**Raw log** — the plain text, with "auto-scroll" to follow the newest lines.

**With a large log** the page reads only its last part (2 MB for Events, 1 MB for the raw log) and then only what is added; a line above says how much is read, with "Load 2 MB more from before" and "Load the rest". Search and filters cover what has been read.

Past 10 MB the device rotates the log to `log.txt.1`, older ones on to `.4`. Newer firmware also copies the log to the device's own disk every 30 seconds (the log itself lives in memory); the copies are tagged "**on disk**" in the file list and keep the log of before a reboot or a power cut. When older files exist a file list appears beside the title to view any of them; "download all (zip)" packs the current and every older file into one zip. "Clear" deletes all of them, rotated ones and the copies on disk included; only an administrator can, and the device records who did.

### 6.3 Settings

The settings page has several sections (switched at the top); models differ a little in which they show:

![Settings: the packet processing section](img/manual/en/set-packet.png)

| Section | Content |
|---|---|
| **System** | management IP, NTP server, timezone, DNS, **storage** (H1 / H2, a disk or NFS), **Xtunnel interfaces** (MIPS models whose configuration has them), power (reboot / halt) |
| **Interfaces** | each port's enable, speed, description, side (WAN / LAN, which the country statistics go by; a change reloads the engine configuration), VPORT, LAN-bypass relays; the HL1 and H1 also have the **QSFP56 port mode** |
| **Switch interfaces** | only on models with a Marvell switch in front (the Q16). See the warning below |
| **Packet processing** | session tracking, deduplication, fragments and reassembly, live filter updates, tunnel inspection, heartbeat, MEC (S1AP/NGAP · GTP), SD-WAN tunnels, traffic classification |
| **Login authentication** | local accounts and levels, change my password, RADIUS / TACACS+, Allow Local Login Hosts |
| **Logging** | syslog, NetFlow, DNS log, TLS log and the other outputs; once a matched collector is added, the matched-log options shared by every matched collector appear under them: one line per connection per interval (the matches in between counted into the next line's `repeats=`), the interval, and whether the line carries `blocked=` |
| **Services** | each service's state, enable and version; manual component update, service options, the **firewall syslog block**, management access list, SNMP and the **SNMPv3 users**; the **crash debugging** card is here too |
| **Alerts** | alert rules and thresholds, SNMP trap targets, e-mail |
| **Backup and restore** | download a backup, restore from file, factory reset |
| **Modules** | putting the MEC module on and taking it off (see 3.7 and chapter 4) |
| **Firmware** | current version, upload firmware, online update, **going back to the earlier version**: the device keeps the firmware of its last two updates and switches back to the earlier one, settings and accounts kept; it reboots (6.x) or restarts its services (7.x) |
| **Raw configuration** | edit the device's XML configuration directly |

Each section is written to the device only after "apply" and a confirmation.

**Firmware**

![Settings: firmware](img/manual/en/set-firmware.png)

The "Go back to the earlier firmware" card shows the earlier firmware the device kept: its version, when it was kept, where it came from and its size. Going back installs it the way an update does, after a confirmation. Only firmware installed from this page, by the online update or by GRISM Manager is kept, so there is an earlier version to go back to only after two such updates; afterwards the same card switches forward again.

**Storage** (System section)

![Settings: storage](img/manual/en/set-storage.png)

Each storage with its state (mounted, off, not mounted, server does not answer), device, type, mount options and usage. H1 is the device's own memory and is not changed here; "edit" on H2 makes it a disk (ext4, xfs, FAT32), an **NFS share**, memory or another type.

- **NFS**: the server, the exported folder, the version and this device's address; the fields are written into the mount options for you. The server must export the folder to this device with root allowed to write (`no_root_squash`) and TCP 2049 open. The MIPS models take NFS 4.0 only. Prefer hard: while the server is gone only the captures written to this storage pause, and carry on when it is back; soft loses data.
- **Try the mount**: mounts it once in a scratch place, writes a test file and unmounts, changing nothing.
- **Apply**: a new device or options mount at once, and the engine reloads its configuration (forwarding pauses a second or two); switching a storage on or off restarts the engine on the arm64 models (a few seconds) and needs a reboot on the MIPS models. A storage that an output of the configuration still writes to cannot be switched off.
- A network storage whose server does not answer is marked "server does not answer"; the other storages show as usual. GRISM Manager can also lend its host's disk to its nodes as their H2 (node storage).

**Xtunnel interfaces** (System section, MIPS models)

Addresses set on a data port, shown when the configuration has interfaces of role `ft`, `ft1` …: the device answers ARP for the address on that port, takes the tunnel traffic sent to it (UDP 3060/3070 encapsulation, VXLAN), and a log sent out of the port uses it as source. Change the enable, data port, address, mask and gateway; applying reloads the configuration, a second or two without forwarding.

**QSFP56 port mode** (Interfaces section, HL1 / H1)

The card's port mode (1x100G, 2x50G, 4x25G, 4x10G …) and the protocol, speed and FEC of its four lanes. Mode and FEC can be changed: the write reboots the device, and the ports are numbered for the new mode (with 4x25G the cage is P0–P3 and the other ports follow). Set the far end's speed and FEC to match.

**Login authentication**

![Settings: login authentication](img/manual/en/set-auth.png)

The local accounts table lists every account with its level; add, delete or re-level them (except the last administrator). With RADIUS or TACACS+ on, sign-ins go to the server; the addresses or networks under "Allow Local Login Hosts" still sign in with local accounts and never ask the server — leave one for the management network, so a dead server does not lock you out.

**Live filter updates** (packet processing)

With this on, the big lists in run1.xml–run15.xml are updated without interrupting traffic and without reloading the whole configuration. The lists that qualify:

- IPv4 addresses or networks (not both in one filter), IPv6 addresses and networks
- DNS names, TLS server names, HTTP URLs
- **countries** (engine 2.11.60 / 2.9.75 and later): two-letter codes, such as `TW`. Connections that were open before the first country list came in were never looked up, and match only once they are set up again

The file may hold filters only (no chains, inputs, outputs or actions), and each filter one kind of field, every relation `==`, the conditions ORed. A file that does not qualify still works; its update reloads the whole configuration. For the limits see [big filter list limits](/en/perf-list-limits.md).

**The MEC (S1AP/NGAP · GTP) card** (packet processing)

Switches on the three features MEC breakout needs together (S1AP/NGAP correlation, GTP tunnel inspection, the GTP tunnel-header flow extension), and sets the table size, how many high bits of the NR Cell Identity make the 5G cell id (`nrCellIdentityBits`, 26 by default), and the periodic sweep of idle entries (a cron line and an idle limit, which the card translates into words). The card links to the "4G/5G mobile edge computing breakout" template, which builds the whole chain set in the editor; put in the real ports and addresses.

**Alerts**

![Settings: alerts](img/manual/en/set-alerts.png)

The device checks every 10 seconds whether or not anyone has the page open. Rules: packet engine CPU (the engine's cores averaged, Linux and everything else left out; the engine sleeps when idle, so this is its load), memory, disks, temperature, fan failure, packet-engine zombie processes, a service not running, input drops, MEC table fill, a filter list not applied, receive queue full (a packet core found a port's receive queue over three quarters full: the core is behind, and the NIC drops frames it does not count; arm64 models, `inQueueFull` in `get_statistics_json`); each has a threshold, a clear threshold and a hold time. Raising and clearing are written to the system log and sent as SNMPv2c traps to the "SNMP trap targets" (several allowed; "send a test trap" checks the receiver at once); syslog goes out through "Logging". The boot, shutdown and power notifications come from the `packetx_trap_dispatcher` service, enabled under Services.

The "E-mail" card mails the same alerts: the SMTP server, the encryption (STARTTLS 587, SSL/TLS 465 or none, 25), a user name and password where the server wants one, the sender and up to 8 recipients (type an address and press Enter to make it a tag), whether clearing is mailed too, whether the server's certificate is checked, and the mail's language (Chinese or English). "Send a test e-mail" sends one with the settings on the page, applied or not, and says what went wrong when it fails (the account refused, a certificate not trusted, no connection ...). Alerts that come together go in one mail and two mails are at least a minute apart; a mail that cannot be sent is tried twice more, then given up, and the next mail says so. With `packetx_trap_dispatcher` on, the boot, shutdown and power notifications are mailed too. The password stays on the device and shows as `********`; the settings go into the backup.

**Services**

![Settings: services](img/manual/en/set-services.png)

**Update a component**: uploads one component on its own (the Studio, pywww or the country database, for example) without reflashing the whole firmware; the file is checked before anything is replaced. A new **country database** (dbip-country) is opened by a reload of the configuration, no longer by a restart of the engine (pywww 1.50.65 / 1.48.73 and later): forwarding pauses for a second or two, the session tables and counters stay, connections already open keep the country they were given, and a temporary configuration (a running capture, say) is cleared. With neither the country statistics nor a country filter in use, nothing is reloaded.

**Firewall syslog block (grism_syslogd)**: takes a FortiGate's syslog and puts the connections the firewall denied (TCP / UDP / SCTP over IPv4) into a chosen filter's live 5-tuple table for a few seconds, so a chain can drop or divert them in both directions meanwhile. The card sets the enable, the UDP port, the filter id and the hold time; the filter must be in run.xml with a `tuple5_live_hashtable_size` attribute (the card flags a filter the engine does not run). With it on, Traffic gets a "Blocked" tab.

**SNMP**: the v1/v2c read community and the **SNMPv3 users** (SHA / MD5 authentication, AES / DES privacy, and the least security each user requires). Every user is read-only: **SNMP write is off**. The factory users have the same passwords on every device, so set your own where an untrusted network can reach it; these settings survive a firmware update. The same card hands out GRISM's **MIB file** for a network management system.

> ⚠️ **Switch interfaces**: every write restarts the switch service, during which **every port is down for about 20 seconds**. If the service stops on its own you see sixteen dark ports with the packet engine itself fine — the same card's restart brings it back.

### 6.4 Crash debugging

Where: Settings → Services → Crash debugging

If the packet engine (grism) dies, this card is the evidence and the recovery.

**Engine state row** — green / red for alive or not, and the process count. If only some processes are alive (8 of 16, say), it shows here.

**Build row** — model, firmware version and the first 12 characters of the revision, with a "copy report info" button. **Include this when reporting** — without the revision a core dump cannot be matched to the source.

**Write a core dump when the engine crashes** — when ticked:

- takes effect on the **running** processes at once, no restart
- stays on across reboots
- on a crash the system writes the dump, listed below for download
- keeps the newest **2**

Above the list is a `MANIFEST.txt` link recording which firmware the dumps belong to — **send it with the dumps**.

**Restart engine / reboot** — the button the platform supports:

- models that can restart the engine live show "restart engine", no reboot
- on some models the engine can start only once per boot: the button says "**reboot**" and the confirmation explains why

> ⚠️ On some models the dumps live in memory and a **reboot deletes them** — the confirmation says so; download first.

---

## 7. Common workflows

### Add a forwarding rule

1. Sign in → **load device config**
2. **Filters**: add a filter and its conditions
3. **Chains**: pick a chain (or add one), insert the filter node where it belongs, set where "match / no match" go
4. **Simulate**: pick the ingress port, try the combinations, confirm the paths
5. **Export**: review the diff
6. **Submit to device**

### Change the forwarding in the rules table

1. Sign in → **load device config** → Pipeline → **Chains** → switch to "Rules table"
2. Drag a ⠿ to reorder rows, or click a row to change its conditions and action; "New filter…" in the condition list makes a filter on the spot
3. Check that no row has become "unreachable"
4. **Export** → review the diff → **submit to device** (tick the roll-back-unless-confirmed hold if the change might lock you out, and "Confirm — keep it" once it is right)

### Upload a filter list

1. Pipeline → the **▾** beside load running → **upload a file**
2. Pick the file (an XML whose first element is `<run>`) → check the name it goes in under (run1.xml, say) → upload
3. Use its filters in run.xml's chains: the condition list of the rules table has them under the device's lists
4. The **Filters** tab's match counters show the list at work

### Find where an IP address is used

1. `Ctrl+K` on any Pipeline tab
2. Type the address, `192.168.1.19` say: the filters holding it or covering it with a network or range, and the rules using those filters
3. Click one to go there; hits in other configuration files name their file

### Record traffic for analysis

1. Sign in → **Pipeline → Packet capture**
2. Choose interfaces, optionally a filter, the lifetime and the storage
3. If the rewrite warning appears, consider letting Studio rewrite the configuration the LOOP way
4. "Start capture" → open the live view to check as it runs, if useful
5. Download the pcap from the list when done
6. "Abort" to remove the capture configuration

### Go back a version

1. **Export** → "previous versions" on the right (kept automatically, up to 10)
2. "Load" one → review the diff
3. **Submit to device**

### Set up MEC breakout

Chapter 4 has the whole story. In short:

1. System → Settings → **Modules** → the "MEC breakout" card → Apply → confirm (the module is put on the device; the pipeline page gets a MEC tab)
2. Pipeline → **MEC**: the RAN-side and core-side ports, and in the rules table the UE addresses, action, edge port and edge gateway (open the advanced columns to go by cell / SPID) → Preview XML → Apply → confirm (replaces the packet-processing configuration and switches on the settings MEC needs)
3. Traffic → **MEC**: confirm the UEs are learned and their cell values; Pipeline → Editor → Filters for each row's match count

(The old way still works: switch the feature on in the Settings MEC card and take the card's template into the editor by hand.)

### After the engine crashes

1. Sign in → **Settings → Services → Crash debugging**
2. Tick "write a core dump when the engine crashes" (best left on)
3. After the problem recurs, **download the dumps and `MANIFEST.txt`**
4. "Copy report info" and send it with the dumps
5. "Restart engine" or "reboot" to restore service

---

## 8. Troubleshooting

| Symptom | Cause and remedy |
|---|---|
| Every panel fails to load | The session has probably expired; Studio notices and asks you to sign in again |
| Errors right after a submit | The device takes a few seconds to re-read its configuration; normal |
| Buttons are grey, and pressing one names a level | The signed-in account is below that level; an administrator changes levels under Login authentication |
| Cannot submit: "fix the problems first" | Click the problems indicator and "go to" each one |
| A change did not take effect | Check the sync indicator says "in sync" — edited but unsubmitted content lives only in the browser |
| No capture file appears | Check the chosen interface carries traffic; a LOOP port needs something sent into it |
| A filter condition seems to do nothing | Check the field was picked from the list; the firmware ignores unknown fields |
| A submit is refused, saying a chain names a filter that is not found | Add the filter, move it above the chain, or into a file read earlier, as the message says (see 3.8); the running configuration has not changed |
| A country filter does not match older connections | They were open before the first country list was loaded; they match once set up again |
| Sixteen dark ports with the engine fine (Q16) | The switch service may have stopped; restart it under Switch interfaces |
| The bell always shows an alert | System status says which rule; thresholds are under Settings → Alerts, and an acknowledged alert is quiet for a while |
| The online update says there is no image for this model | The newest release folder has none for it; upload the firmware instead |
| A rules-table row is dimmed and tagged "unreachable" | The rows above it already took every packet it could match; change the order or the conditions |
| A file in the configuration file menu is greyed out | It is over 1 MB and cannot be opened in the editor; download it with ↓, and replace it by "upload a file" |
| A storage says "server does not answer" | The NFS server is gone or no longer exports the folder; captures to it pause and carry on when the server is back |
| The system log shows only its last part | A large log is read from its last 2 MB; "Load 2 MB more from before" or "Load the rest" |
| A node opened from GRISM Manager shows no one signed in | The node has TACACS+ or RADIUS on: add the manager's address to the node's "Allow Local Login Hosts" |

---

## Appendix: keyboard

| Key | Effect |
|---|---|
| `↑` `↓` | move the selection in the live packet view |
| `Ctrl` + wheel | zoom the chain canvas |
| `Enter` / space | select the highlighted chain in the list |
| `Ctrl` + `K` | Pipeline: open the search |
| `Ctrl` + `Z` / `Ctrl` + `Shift` + `Z` | Pipeline: undo / redo (not while typing in a field) |
| `↑` `↓`, `Enter` | choose and go in the search results |
| `Esc` | close pop-ups; finish editing a rules-table row |
