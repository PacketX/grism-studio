import React, { useState, useMemo, useCallback, useEffect, useRef, useLayoutEffect } from "react";
import "./GrismStudio.css";
import { STUDIO_VERSION, makeT } from "./i18n.js";
import { apiUrl, API_BASE, MANAGER, managerFetch } from "./api-base.js";
import { PacketxLogo } from "./PacketxLogo.jsx";
import ModulesTab, { TagList } from "./ModulesTab.jsx";
import { SettingsSearch, seekSetting } from "./SettingsSearch.jsx";
import { settingText } from "./settings-index.js";
import { ChainRules } from "./AclModule.jsx";
import SystemLogTab from "./SystemLog.jsx";
import SwitchGrisma, { GrismaPlan } from "./SwitchGrisma.jsx";
import { GrismaBlocks, GrismaNotes } from "./GrismaPanel.jsx";
import {
  ACT_MODS, ACT_MOD_INDEX, FIELDS, FIELD_INDEX, INPUT_FIELD_INDEX, REPLAY_PLAYBACK_KEYS, NODE_W, NODE_H, PH_H,
  OUT_MODS, OUT_MOD_INDEX, TEMPLATES, VLAN_OPS, actionProblems, buildMgmtConfigSet, buildXtunnelConfigSet, parseXtunnelIfaces, xtunnelProblems,
  parseStorageRows, mountOptGet, mountOptSet, nfsDevParts, defaultNfsVers, nfsVersChoices, nfsDefaultOptions, pickClientAddr, storageProblems, storageApplyKind, buildStorageConfigSet, deviceMsg, pageMsg, pageProblem, aclDocWarnings,
  buildArgsConfigSet, buildInTunnelsConfigSet, buildPortConfigSet, buildServicesConfigSet,
  cUpdate, removeTestKeeping, chainProblems, changedPorts, sideChangedPorts, changedServices, deviceFilterList, deviceOnlyFilters, runXmlFilterIds, diffDoc, docSnapshot, isDeviceFilterId,
  buildHeartbeatConfigSet, buildServiceExtrasConfigSet, currentTimezone, heartbeatProblems,
  parseSyslogd, syslogdProblems, buildSyslogdConfigSet, syslogdChanged,
  FLOW_ARGS, SYSLOG_MATCHED_SUBTYPES, SYSLOG_SYSTEM_SUBTYPES, loggingConfigSets, dataPortNames,
  portDescriptions, ifacePortLabel, nextUpdatePhase, deviceRestartHold, managedSessionAlive, PROXY_GONE_HEADER, portModeLabel, laneSpeedLabel, portModeTarget, FEC_NAMES, flowTableCapacity, FLOW_CACHE_NODE_TOP,
  buildFlowServices, buildViewsConfigSet, xmlError, grismXmlProblems, flowProblems, parseDownloadProgress, parseUpdateCheck, flowServiceProblems, mkFlowService,
  parseFlowArgs, parseFlowServices, parseViews, viewsProblems,
  heartbeatStatusRows, heartbeatPortMarks, interfacesToList, listToInterfaces, logSourcePorts,
  insertHeartbeatTarget, loggingProblems, mkHeartbeatTarget, mkLogTarget, mkNetflowTarget,
  mkSyslogTarget, parseHeartbeat, parseLogging, summarizeSettings,
  ALERT_RULE_META, trapDispatcherEnabled, describeCron, fmtDuration, liveFilterStates, chainFilterRefs, simulateChain, chainLeaves, portReadings, liveFindings, alertRulesPayload, alertRulesProblems, alertUnacked, alertValueText, parseAlertRules, parseAlerts,
  MAX_TRAP_TARGETS, mkTrapTarget, parseTrapTargets, trapTargetsPayload, trapTargetsProblems,
  MAX_MAIL_RECIPIENTS, MAIL_KEEP, MAIL_SECURITY, parseAlertEmail, alertEmailProblems, alertEmailPayload, alertEmailSecurity,
  parseHeartbeatStatus, parseServiceExtras,
  parseServices, parseTimezones, tokenizeXml,
  mergePortStats, parseInterfacePorts, cloneForDup, collectRefs, describeDoc, docRules, filterProblems, findIdProblem,
  FACTORY_MGMT_IP, fmtBytes, fmtKB, fmtNum, fmtSpeed, formatXml,
  inputFieldsFor, inputProblems, isDrop, isEmptyFilter, isUnset, layoutChain,
  mkAction, mkActionMod, mkChain, firstTwoPorts, mkDrop, mkFind, lastFindField, mkGroup,
  mkInput, mkNot, mkOut, mkOutput, mkOutputMod, mkUnset,
  buildInstantCapture, captureProblems, captureRewriteRisk, captureFolderChoices, capturePrefKey, restoredCapture, captureDirFor, buildLoopFix, filterLabel, waitForDeviceApply, isPartialCapture, outputLabel, countryName, extractUsername, extractPriv, isReadOnlyPriv, isWriteRequest, fmtPct,
  createPcapReader, decodePacket, packetRowText, hexDump, fmtPacketTime, captureFileHref, finishedCaptureName, parseFilterExpr,
  branchConditions, outDestinations, destPitch, compactPorts, fitNodeText, vlanOpText, plainPortRuns, portChoices, selectAfterRemoval, dirCrumbs, joinDir, parentDir, trafficGenDefaults, parseStorageDirs, parseStorageFiles, parseStorages, storagePath, namesOnly, nid, portLabel, protocolName, signedInUser, sortPortNames,
  summarizeCountries, summarizeCountryExtras, countryIpv6Known, parseCountryLocalNetworks, countryPortsKnown, summarizeFilterCounters, summarizeFlowServices, parseTuple5Live, filterTuple5Rows, pageSlice, tuple5TableIssue, xmlCommentText, xmlCommentFromText,
  summarizePacketTypes, summarizeSessions, normalizeDoc, outputProblems, parseMgmtIfaces, parseRun, parseRunOrEmpty, parseUserList, sha256Hex,
  newUserProblem, changePasswordProblem, internalAccountsNoteKey, accountsErrorKey,
  PRIV, PRIV_ROLES, isLastAdmin, minPrivForRequest, privAtLeast, privLevel, privRole, userLevelFixed,
  extraRunFilesFrom, extraRunFileHref, freeExtraRunFileNames, extraRunFileNames, uploadRunFileTarget, runFileUploadWay, runXmlHeadProblem, formatFileSize, uploadSpaceCheck, storageLocationOf, parseAllowList, allowListCovers,
  EXTRA_RUN_FILE_EDIT_LIMIT, MAIN_RUN_FILE, isMainRunFile, runFileChoices, runFileOpenProblem, snapshotFile, snapshotsOf, nextFreeId, crossFileFilterClashes,
  runFileFilterHomes, otherFileFilters, withFilterHomes, filterUsersElsewhere, docChainsUsing, searchDoc,
  grismStructureError, rootElementError, problemLine,
  parseXsd, validateAgainstXsd, xsdProblemLine,
  countryOptions, mgmtPortNames, PORT_PICKER_FIELDS, portOptionsForField,
  savedConfigsFrom, buildSaveXmlName, nextSaveSlot, formatSavedTime,
  AUTO_SAVE_TYPE, AUTO_SAVE_KEEP, autoSaves, userSaves, autoSavesToPrune,
  diffLines, collapseDiff, diffStat,
  bypassSupport, bypassStatusUrl, bypassModeUrl, parseBypassStatus, bypassValue,
  parseUpdateServer, updateServerProblem,
  parseAServers, parseAdsnAgents, buildAServersConfigSet, buildAdsnAgentsConfigSet, aServerKind, nextMappingRow,
  switchServerProblems, hasAdsnAgent, gaMapping, gaRanges,
  pct, ph, relationsFor, serializeRun, setSide, summarizeStatus, fixedMemory,
  tRemove, tUpdate, tmplText, toks, validate,
  speedSwitch, groupSpeeds, PORT_SPEEDS, formatPortSpeed,
  SDWAN_ARG_KEYS, sdwanProblems, parsePortList, formatPortList, togglePortInList,
  MEC_ARG_KEYS, mecProblems, dedupProblems,
  parseSwitchInterfaces, switchInterfacePayload, switchIfaceChanged, switchModeFile, switchModeOfFile, switchModeIssue,
  bondVictims, statsBonds, bondPanelLayout, gaPanel, gaPanelLayout, gaOrder, cpssService, dbmText, bondTag, portMovement,
  switchFecChoices, switchSpeedPatch, switchFecProblems, switchPortNotBuilt, SWITCH_FEC_BY_SPEED,
  parseServiceStatus, serviceRowState, ALWAYS_ON_SERVICES, COMPONENT_TARGETS, countryDbDate, uploadDoneKey, firmwareRestartsOnly,
  XMLRPC_PORT, SNMP_EXAMPLES, snmpExampleGroups, fetchMib, snmpCommand, parseFirmwareVersion,
  firmwareKeptView, firmwareOlder, fwKeptTime,
  parseSnmpV3, mkSnmpV3User, snmpV3Problems, buildSnmpV3Body, snmpV3Changed, snmpV3OnDefaults,
  FIRMWARE_RESTART_HOLD_SECONDS, firmwareHoldLeft,
  SWITCH_MODES, SWITCH_RESTART_SECONDS,
  parseS1apItems, s1apPageCount, s1apClampPage, s1apWindow, s1apPageList, s1apParsePage, fmtIdle,
  s1apQuery, s1apUeFilterProblem, s1apIdleProblem, fmtCount,
  S1AP_PAGE_SIZES, S1AP_PAGE_DEFAULT, s1apNextSort,
  outputIndex, destLabel,
  parseL2greCorrelation,
  suggestName,
  parseVports, vportProblems, buildVportConfigSet,
  nextVport,
  t12sPanelLayout, panelStates,
  hasFrontPanel, panelPortState, unsentVports, portSides, loopPortSet, loopByDescription, logsKeyExchange, tlsLogAdvice, panelDensity, portMacMap, shortVersion,
  panelLayout,
} from "./grism-core.js";
import { readPurpose } from "./purpose.js";
import { everySeen, useSharedLook, useUnsaved } from "./beside.js";

/* Persisted UI preferences (language, theme, traffic refresh interval). Stored in
   localStorage under one key; every read is guarded so a blocked/absent storage
   (private mode, embedded webview) just falls back to the defaults. */
const PREFS_KEY = "grism-studio-prefs";
function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}
/* Non-fatal failures (optional device info, port descriptions) shouldn't break the
   page, but they shouldn't vanish silently either — log them so problems are
   diagnosable from the console. */
/* Fallback port list for when the device hasn't told us its real one yet. */
const DEFAULT_PORTS = ["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7"];

function warnFetch(what, err) {
  console.warn(`[GRISM Studio] ${what} unavailable:`, err?.message ?? err);
}
function writePref(key, value) {
  try {
    const p = readPrefs(); p[key] = value;
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch { /* storage unavailable — preferences just won't persist */ }
}


/* ============================================================
   Component tree
   ============================================================ */
/* Dialogs, in one place. Twelve confirmations in this file are a scrim div
   whose onClick closes it, with the panel inside -- correct with a mouse and
   nothing else: Escape did nothing, tab walked straight into the form behind
   the scrim and could activate it, and nothing announced that a dialog had
   opened. Rather than teach each of the twelve separately, watch for them.
   Escape closes the topmost by firing the close its own scrim already carries;
   focus moves inside on open and back to the opener on close; tab cycles
   within the panel; and the panel is marked up as a dialog. */
/* A few reads genuinely take a second or two: the system status gathers
   sensors, the switch walks the transceiver of every cage over I2C, and the
   flow service table is built on the device. Those three say so while they
   wait; everything else answers fast enough that a spinner would only
   flicker. Block form stands in for content that is not there yet, inline
   form sits next to a label that is. */
function Spinner({ label, inline = false }) {
  if (inline) return <span className="spin" role="status" aria-label={label} />;
  return (
    <div className="spin-block" role="status" aria-live="polite">
      <span className="spin" aria-hidden="true" />
      {label && <span className="spin-label">{label}</span>}
    </div>
  );
}

function ModalA11y() {
  React.useEffect(() => {
    let opener = null;
    const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]),'
      + ' textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    // the confirmations, plus the login dialog and the template gallery, which
    // use a scrim class of their own but are dialogs in every other respect
    const scrims = () => [...document.querySelectorAll(".modal-scrim, .tmpl-scrim")];
    const topScrim = () => scrims()[scrims().length - 1] ?? null;
    const panelOf = (scrim) => scrim?.firstElementChild ?? scrim ?? null;
    const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    const onKey = (e) => {
      const scrim = topScrim();
      if (!scrim) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); scrim.click(); return; }
      if (e.key !== "Tab") return;
      const list = focusables(panelOf(scrim));
      if (!list.length) return;
      const i = list.indexOf(document.activeElement);
      if (i === -1) { e.preventDefault(); list[0].focus(); return; }
      if (e.shiftKey ? i === 0 : i === list.length - 1) {
        e.preventDefault();
        list[e.shiftKey ? list.length - 1 : 0].focus();
      }
    };
    const sync = () => {
      const scrim = topScrim();
      const panel = panelOf(scrim);
      if (panel) {
        if (!panel.hasAttribute("role")) {
          panel.setAttribute("role", "dialog");
          panel.setAttribute("aria-modal", "true");
          if (!panel.hasAttribute("tabindex")) panel.setAttribute("tabindex", "-1");
        }
        if (!panel.contains(document.activeElement)) {
          if (!opener) opener = document.activeElement;
          (focusables(panel)[0] ?? panel).focus();
        }
      } else if (opener) {
        // put the caret back where the user left it, not at the top of the page
        if (document.contains(opener) && typeof opener.focus === "function") opener.focus();
        opener = null;
      }
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("keydown", onKey, true);
    return () => { mo.disconnect(); document.removeEventListener("keydown", onKey, true); };
  }, []);
  return null;
}

export default function GrismStudio() {
  const [doc, setDocRaw] = useState(() => normalizeDoc(TEMPLATES.find((t) => t.id === "starter").make())); // seed with the starter example

  const [tab, setTab] = useState("overview");

  // --- two-level navigation: workspaces contain tabs ---
  // Overview is a standalone page. Config holds the editing/build tabs. System
  // holds device status pages. Future feature pages become new workspaces.
  /* The module instances on the device (Settings > Modules). With a MEC
     instance applied, the pipeline gets a MEC tab in front of its ordinary
     tabs (the user, 2026-11-18: the editor's tabs stay; 2.287 hid them). */
  /* The device file the document is (Studio 2.368.0; the user: 在載入裝置設定那邊
     新增切換xml 例如 run.xml->run1.xml ... 如果xml太大也不允許切換, then 開runN.xml
     一樣要支援模組跟封包側錄 首頁也跟著調整): run.xml, or one of run1..run15.xml
     picked beside 載入裝置設定 -- what a load reads, what the Export tab submits
     to and keeps snapshots of, what the sync pill compares with, the file the
     modules are read from and applied to, and what the Overview describes. A
     ref beside it for the loaders, which are made once. */
  const [docFile, setDocFileState] = useState(MAIN_RUN_FILE);
  const docFileRef = useRef(MAIN_RUN_FILE);
  const setDocFile = useCallback((f) => { docFileRef.current = f; setDocFileState(f); }, []);
  const [modInstances, setModInstances] = useState([]);
  const loadModules = useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_module_instances?filename=" + encodeURIComponent(docFileRef.current), { credentials: "include" });
      if (!res.ok) { setModInstances([]); return; }
      const d = await res.json();
      // an older pywww answers for run.xml whatever was asked: no module tabs on another file there
      const asked = docFileRef.current;
      setModInstances(Array.isArray(d?.instances) && (isMainRunFile(asked) || d.filename === asked) ? d.instances : []);
    } catch { setModInstances([]); }
  }, []);
  // the module pages the pipeline may show, in this order (MEC breakout, the
  // ACL rule tables); one per module type the device holds an instance of
  // the ACL is the chains tab's rules view since 2.375.0, not a module tab
  const MODULE_TABS = ["mec"];
  const moduleTabs = MODULE_TABS.filter((m) => modInstances.some((i) => i.type === m));
  const moduleMode = moduleTabs.length > 0;
  const WORKSPACES = [
    { id: "overview", tabs: ["overview"] },
    { id: "pipeline", tabs: [...moduleTabs, "chain", "inputs", "outputs", "actions", "filters", "simulate", "export", "capture"] },
    { id: "traffic", tabs: ["trafficPorts", "trafficSessions", "trafficServices", "trafficCountries", "trafficL2gre", "trafficMec", "trafficBlocked"] },
    { id: "system", tabs: ["status", "syslog", "settings"] },
  ];
  const tabWorkspace = (tb) => (WORKSPACES.find((w) => w.tabs.includes(tb)) ?? WORKSPACES[0]).id;
  const workspace = tabWorkspace(tab);
  // The document controls -- load from device, and which template is open --
  // only mean anything where the document is: the overview and the pipeline.
  const docWorkspace = workspace === "overview" || workspace === "pipeline";
  // leaving the pipeline closes its popovers and folds the editor's tabs back up
  useEffect(() => {
    if (workspace !== "pipeline") { setHealthOpen(false); setEditorOpen(false); }
  }, [workspace]);
  // a workspace opens on the page it was left on, its first one until then
  const lastTab = useRef({});
  useEffect(() => { lastTab.current[workspace] = tab; }, [workspace, tab]);
  const gotoWorkspace = (wid) => {
    if (wid === workspace) return;
    const w = WORKSPACES.find((x) => x.id === wid);
    if (w) setTab(w.tabs.includes(lastTab.current[wid]) ? lastTab.current[wid] : w.tabs[0]);
  };
  // a module's tab goes with its instance: released while it is open, the
  // next module's page shows, else the editor
  const moduleTabsKey = moduleTabs.join(",");
  useEffect(() => {
    if (MODULE_TABS.includes(tab) && !moduleTabs.includes(tab)) setTab(moduleTabs[0] || "chain");
  }, [moduleTabsKey, tab]);
  // a module made or released from the settings: the pipeline opens on its page next, or on the editor's first
  useEffect(() => { if (workspace !== "pipeline") delete lastTab.current.pipeline; }, [moduleTabsKey]);

  // --- per-section undo/redo history (filters / inputs / outputs / actions / chains) ---
  // Each section keeps its own past/future stacks of JSON snapshots. We snapshot a
  // section whenever it changes (unless the change is itself an undo/redo). Undo/redo
  // act on the whole document (not per-tab). A tick state forces button re-render.
  const hist = useRef({ past: [], future: [], _pp: undefined, _pn: undefined });
  const [histLens, setHistLens] = useState({ u: 0, r: 0 });   // mirror past/future lengths in state
  const syncHistLens = () => setHistLens({ u: hist.current.past.length, r: hist.current.future.length });
  // ref to the latest doc so history recording is synchronous and effect-free.
  // (Effects fire twice under React StrictMode, which desynced the old approach.)
  const docRef = useRef(doc);
  docRef.current = doc;

  // Recording setDoc: computes the next doc, pushes the *previous* snapshot onto the
  // undo stack right here (synchronously, no effect), then commits. Every editor tab
  // calls this, so each edit is captured exactly once regardless of StrictMode.
  const setDoc = useCallback((updater) => {
    // Compute the next doc HERE (synchronously, from the latest committed doc) so we
    // can record history and update the button state immediately. Doing this inside
    // setDocRaw's updater doesn't work: React runs updaters later (and twice under
    // StrictMode), so any flag set in there isn't visible to this function yet.
    const prev = docRef.current;
    const next = typeof updater === "function" ? updater(prev) : updater;
    const prevSnap = docSnapshot(prev), nextSnap = docSnapshot(next);
    if (nextSnap !== prevSnap) {
      const h = hist.current;
      h.past.push(prevSnap);
      if (h.past.length > 200) h.past.shift();
      h.future = [];
      syncHistLens();
    }
    docRef.current = next;      // keep the ref current for back-to-back edits
    setDocRaw(next);            // commit the already-computed value (no updater fn)
  }, []);

  // clamp active selections to items that still exist after an undo/redo swap, so
  // the editor doesn't point at a row that was just removed.
  const clampActive = (parts) => {
    if (parts.filters) setActiveFilter((cur) => parts.filters.some((x) => x.id === cur) ? cur : (parts.filters[0]?.id ?? null));
    if (parts.inputs) setActiveInput((cur) => parts.inputs.some((x) => x.id === cur) ? cur : (parts.inputs[0]?.id ?? null));
    if (parts.outputs) setActiveOutput((cur) => parts.outputs.some((x) => x.id === cur) ? cur : (parts.outputs[0]?.id ?? null));
    if (parts.actions) setActiveAction((cur) => parts.actions.some((x) => x.id === cur) ? cur : (parts.actions[0]?.id ?? null));
    if (parts.chains) setActiveChain((cur) => parts.chains.some((x) => x.cid === cur) ? cur : (parts.chains[0]?.cid ?? null));
  };
  const doUndo = useCallback(() => {
    const h = hist.current; if (!h.past.length) return;
    const prevSnap = h.past.pop();
    h.future.push(docSnapshot(docRef.current));   // current becomes redoable
    const parts = JSON.parse(prevSnap);
    const next = { ...docRef.current, ...parts };
    docRef.current = next;
    setDocRaw(next);                               // raw setter → not re-recorded
    clampActive(parts);
    syncHistLens();
  }, []);
  const doRedo = useCallback(() => {
    const h = hist.current; if (!h.future.length) return;
    const nextSnap = h.future.pop();
    h.past.push(docSnapshot(docRef.current));      // current becomes undoable again
    const parts = JSON.parse(nextSnap);
    const next = { ...docRef.current, ...parts };
    docRef.current = next;
    setDocRaw(next);
    clampActive(parts);
    syncHistLens();
  }, []);
  // undo/redo buttons show on any pipeline editor tab.
  /* The Export tab edits nothing itself, but it is where the document is read
     before it is submitted -- and stepping back from there meant leaving it
     first. Same pair, same place as everywhere else. */
  const PIPELINE_EDIT_TABS = ["filters", "inputs", "outputs", "actions", "chain", "export"];
  /* The ACL tab's tables are the module form's, not the document: its form keeps
     its own history and hands it over here (2.355.0), so the same ↶ ↷ and keys
     act on the rules there. `formDirty` also counts as edits a load would lose.
     One entry per module tab (2.360.0: the MEC form too -- the user: MEC 表單也
     幫我改成會顯示尚未套用的變更), so the two never overwrite each other. */
  const [modHists, setModHists] = useState({});   // { acl|mec: { key, undo, redo, canUndo, canRedo, formDirty } }
  const onModHistory = useMemo(() => Object.fromEntries(MODULE_TABS.map((type) => [type, (h) => setModHists((cur) => {
    if (!h.gone) return { ...cur, [type]: h };
    if (cur[type]?.key !== h.key) return cur;
    const n = { ...cur }; delete n[type]; return n;
  })])), []);
  // the module forms holding edits not applied, in tab order
  const modDirtyTypes = MODULE_TABS.filter((type) => modHists[type]?.formDirty);
  const modDirtyNames = (tt) => modDirtyTypes.map((type) => tt("mod.formName." + type)).join(tt("mod.formNameSep"));
  const [modReloadSeq, setModReloadSeq] = useState(0);  // bumped by 載入裝置設定: the module tabs read the device again
  const histKey = PIPELINE_EDIT_TABS.includes(tab) ? "doc" : (MODULE_TABS.includes(tab) && modHists[tab] ? tab : null);
  const modHist = histKey && histKey !== "doc" ? modHists[histKey] : null;   // the module form the bar acts on
  // clear undo/redo history — after loading a template or running config, so the
  // load itself can't be undone back into the previous document.
  const resetHistory = useCallback(() => {
    hist.current = { past: [], future: [], _pp: undefined, _pn: undefined };
    syncHistLens();
  }, []);
  // pending "replace the whole document" action, awaiting user confirmation.
  const [pendingLoad, setPendingLoad] = useState(null); // { run: () => void, kind: "template" | "running" }
  const [healthOpen, setHealthOpen] = useState(false);   // topbar issue/warning popover
  const [acctOpen, setAcctOpen] = useState(false);       // account / preferences menu
  const healthBtnRef = useRef(null), acctBtnRef = useRef(null);
  const healthPos = useAnchoredPos(healthOpen, healthBtnRef, 460);
  const acctPos = useAnchoredPos(acctOpen, acctBtnRef, 250);
  const [editorOpen, setEditorOpen] = useState(false);   // module mode: the editor's tabs (chains .. export) revealed by clicking their label
  // jump to the tab (and item) a problem belongs to. Shared by the Export list and
  // the topbar health popover.
  /* Replace the whole document with parsed XML. The Export tab loads a saved
     version this way; the capture page hands over a rewritten one. Throws on
     malformed XML, which each caller reports in its own words. */
  const applyXmlToDoc = useCallback((xmlText, { keepHistory = false } = {}) => {
    const { doc: parsed, warnings } = parseRun(xmlText);
    const nd = normalizeDoc(parsed);
    /* Loading a document starts a new history -- the load itself must not be
       undoable back into the previous one. Editing the XML of the document
       already open is an edit like any other, and steps back like one. */
    if (keepHistory) setDoc(nd);
    else { docRef.current = nd; setDocRaw(nd); resetHistory(); }
    setDocSource("new");
    setLoad({ state: "idle", msg: "" });
    setActiveFilter(parsed.filters[0]?.id ?? 1);
    setActiveInput(parsed.inputs[0]?.id ?? 1);
    setActiveOutput(parsed.outputs[0]?.id ?? 1);
    setActiveAction(parsed.actions[0]?.id ?? 1);
    setActiveChain(parsed.chains[0]?.cid ?? null);
    return warnings;
  }, [resetHistory, setDoc]);

  const gotoScope = useCallback((scope) => {
    if (scope === "chain" || scope.startsWith("chain:")) {
      if (scope.startsWith("chain:")) setActiveChain(scope.slice(6));
      setTab("chain");
    }
    else if (scope[0] === "I") { setActiveInput(+scope.slice(1)); setTab("inputs"); }
    else if (scope[0] === "O") { setActiveOutput(+scope.slice(1)); setTab("outputs"); }
    else if (scope[0] === "A") { setActiveAction(+scope.slice(1)); setTab("actions"); }
    else { setActiveFilter(+scope.slice(1)); setTab("filters"); }
  }, []);
  const canUndo = modHist ? !!modHist.canUndo : histLens.u > 0;
  const canRedo = modHist ? !!modHist.canRedo : histLens.r > 0;
  const undoNow = useCallback(() => (modHist ? modHist.undo?.() : doUndo()), [modHist, doUndo]);
  const redoNow = useCallback(() => (modHist ? modHist.redo?.() : doRedo()), [modHist, doRedo]);
  // Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z (or Ctrl+Y) redo — on any editor tab, and
  // not while typing in a field.
  useEffect(() => {
    if (!histKey) return;
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undoNow(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redoNow(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [histKey, undoNow, redoNow]);
  // "light" | "dark" and "en" | "zh-TW" — persisted across sessions.
  const [theme, setTheme] = useState(() => readPrefs().theme ?? "light");
  const [lang, setLang] = useState(() => readPrefs().lang ?? "zh-TW");
  useEffect(() => { writePref("theme", theme); }, [theme]);
  useEffect(() => { writePref("lang", lang); }, [lang]);
  useSharedLook(PREFS_KEY, setLang, setTheme);
  const t = useMemo(() => makeT(lang), [lang]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [login, setLogin] = useState({ open: false, user: "", pass: "", busy: false, err: "", ok: false, who: null, ro: false, priv: null });
  /* The device's alerts, read here once for every place that shows them --
     the bell in the topbar and the System status page. */
  const [alerts, setAlerts] = useState(null);
  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_alerts", { credentials: "include" });
      if (res.ok) setAlerts(parseAlerts(await res.json()));
    } catch { /* the bell keeps what it last had */ }
  }, []);
  useEffect(() => {
    if (!login.who) { setAlerts(null); return; }
    loadAlerts();
    return everySeen(loadAlerts, 10000);
  }, [login.who, loadAlerts]);
  const ackAlert = useCallback(async (key) => {
    try {
      await fetch("/grism/task/ack_alert", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    } catch (e) { warnFetch("acknowledge alert", e); }
    loadAlerts();
  }, [loadAlerts]);

  /* The L2GRE correlation table only exists on a device that is decapsulating
     L2GRE, so its page appears only when the device has rows to show. Read once
     on arriving in the workspace -- it is a lookup table, not a live counter. */
  const [l2gre, setL2gre] = useState(null);
  // <args><grel2Correlation>, read from the same get_config the port list comes
  // from. Declared here so hasL2gre below can see it.
  const [l2greOn, setL2greOn] = useState(false);
  const [s1cOn, setS1cOn] = useState(false);            // <args><s1cCorrelation>
  const [syslogdOn, setSyslogdOn] = useState(false);    // the grism_syslogd service enabled: the Sessions page shows its live blocks
  const [deviceModel, setDeviceModel] = useState("");   // <args><model>, for panels that are model-specific
  useEffect(() => {
    if (workspace !== "traffic" || !login.who) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/grism/task/get_l2gre_correlation_table", { credentials: "include" });
        if (!res.ok) return;
        const parsed = parseL2greCorrelation(await res.json());
        if (alive) setL2gre(parsed);
      } catch { /* leave the page hidden, as for a device that has no table */ }
    })();
    return () => { alive = false; };
  }, [workspace, login.who]);
  /* Show the page whenever correlation is switched on -- a device that has just
     been turned on has an empty table, and hiding the page then reads as the
     feature being missing. Also show it when rows survive the switch being
     turned off, because those rows are still the answer to "what was in there". */
  const hasL2gre = l2greOn || (l2gre?.rows.length ?? 0) > 0;
  // a table that empties while it is open would otherwise leave a blank tab
  useEffect(() => { if (tab === "trafficL2gre" && !hasL2gre) setTab("trafficPorts"); }, [tab, hasL2gre]);
  // and the same for the MEC page if correlation is switched off while it is open
  useEffect(() => { if (tab === "trafficMec" && !s1cOn) setTab("trafficPorts"); }, [tab, s1cOn]);
  // and the blocked-connections page while the grism_syslogd service is switched off
  useEffect(() => { if (tab === "trafficBlocked" && !syslogdOn) setTab("trafficPorts"); }, [tab, syslogdOn]);

  // Why the session ended, when something other than the logout button ended it.
  // Set as the tab that triggered it unmounts, so it has to live out here.
  const [signedOutNotice, setSignedOutNotice] = useState("");
  const [devicePorts, setDevicePorts] = useState(null); // null = use defaults; array = from device
  const [mgmtPorts, setMgmtPorts] = useState([]);       // management interfaces, e.g. M0
  const [disabledPorts, setDisabledPorts] = useState([]); // data ports with enable=false
  const [allDataPorts, setAllDataPorts] = useState(null);  // enabled or not, for the device panel
  /* What the operator called each port, keyed by name. Only the chain editor
     uses it: there, a port is picked out of a list of a dozen identical names,
     and "to the IDS" is the part that says which one is right. */
  const [portDescs, setPortDescs] = useState({});
  const [hbTargets, setHbTargets] = useState([]); // heartbeat targets from get_config: {id, sendPort, receivePort}
  /* The filters the device built for itself. Read once rather than polled: this
     answers "does this id exist", which does not change between edits, and the
     counters card polls the same endpoint for the numbers that do. */
  const [deviceFilters, setDeviceFilters] = useState([]);
  const [deviceStorages, setDeviceStorages] = useState([]); // enabled storage names from get_config (output port options)
  const [loopPorts, setLoopPorts] = useState([]); // ports on a LOOP-type interface (out returns in on the same port)
  const [activeFilter, setActiveFilter] = useState(1);
  const [activeOutput, setActiveOutput] = useState(1);
  const [activeAction, setActiveAction] = useState(1);
  const [activeInput, setActiveInput] = useState(1);
  // Simulate-tab state lifted here so it persists across tab switches (the tab
  // component unmounts when you navigate away).
  const simState = useState({});                 // filter match/not-match switches
  const simInPort = useState("");                // chosen ingress port
  // inline devices: taken as the device's real wiring, so remembered in this browser
  const simInlines = useState(() => (Array.isArray(readPrefs().simInlines) ? readPrefs().simInlines : [])
    .filter((d) => d && d.portA && d.portB && d.portA !== d.portB)
    .map((d) => ({ id: String(d.id || nid()), name: String(d.name || "inline"), portA: String(d.portA), portB: String(d.portB) })));
  useEffect(() => { writePref("simInlines", simInlines[0]); }, [simInlines[0]]);
  const simInlineDraft = useState({ open: false, name: "IPS", portA: "", portB: "" });
  const simFlipped = useState(false);            // device panel row flip
  const [activeChain, setActiveChain] = useState(null); // cid of selected chain

  const definedIds = useMemo(() => new Set(doc.filters.map((f) => "F" + f.id)), [doc.filters]);
  const outputIds = useMemo(() => new Set((doc.outputs ?? []).map((o) => "O" + o.id)), [doc.outputs]);
  const setFilterRoot = useCallback((fid, updater) => {
    // resolve the new root ONCE (updaters may add nodes with random nid()s).
    const filters = docRef.current.filters.map((f) => f.id === fid ? { ...f, root: updater(f.root) } : f);
    setDoc((d) => ({ ...d, filters }));
  }, [setDoc]);
  // update the tree of one chain (by cid)
  const setChainTreeFor = useCallback((cid, updater) => {
    // Resolve the new tree ONCE from the latest doc (updaters may create nodes with
    // random nid()s; running inside setDoc's updater would double-invoke under
    // StrictMode and break history dedup).
    const chains = docRef.current.chains.map((c) => c.cid === cid ? { ...c, tree: updater(c.tree) } : c);
    setDoc((d) => ({ ...d, chains }));
  }, [setDoc]);

  const runXml = useMemo(() => serializeRun(doc), [doc]);

  // "dirty" tracking: baseline is the XML as last loaded from / applied to the
  // device. When the current runXml differs, there are unapplied changes.
  const [baseline, setBaseline] = useState(null); // null until first load/apply
  const [baselineDoc, setBaselineDoc] = useState(null); // the document that baseline XML came from
  // What changed since the config was loaded — drives the "modified" badges so the
  // user can see which sections and which rows they actually touched.
  const changes = useMemo(() => (baselineDoc ? diffDoc(baselineDoc, doc) : null), [baselineDoc, doc]);
  const [docSource, setDocSource] = useState("template"); // "template" | "running" | "new" — drives which top-bar button is highlighted
  const onMainFile = isMainRunFile(docFile);
  const [runFiles, setRunFiles] = useState(null);   // the picker's choices (runFileChoices), null until read
  const [runFileHomes, setRunFileHomes] = useState(() => new Map());   // filter id -> the run*.xml defining it (pywww 1.50.43 / 1.48.49)
  const [fileMenu, setFileMenu] = useState(false);
  const fetchRunFiles = useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_running_filelist", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      const c = runFileChoices(j);
      setRunFiles(c);
      setRunFileHomes(runFileFilterHomes(j));
      return c;
    } catch { return null; }
  }, []);
  const [templateName, setTemplateName] = useState(() => TEMPLATES.find((t) => t.id === "starter")?.title ?? "Starter"); // title of the template the doc came from (for the Templates button label)
  const dirty = baseline !== null && runXml !== baseline;
  /* The pill on 載入裝置設定 also counts the ACL tables' edits not yet applied
     (2.358.0; the user: ACL有修改過已同步應該改成尚未套用的變更): those live in
     the module form, not in runXml, so `dirty` alone said 已同步 over them.
     `dirty` itself stays the document's -- it is what rides with an apply. */
  const syncDirty = dirty || (baseline !== null && modDirtyTypes.length > 0);
  useUnsaved(syncDirty);

  // in-port conflict: two chains sharing the same first ingress port
  // aggregate problems across the doc
  const allProblems = useMemo(() => {
    const fp = doc.filters.flatMap((f) => filterProblems(f.root, []).map((p) => ({ ...p, scope: `F${f.id}` })));
    const op = (doc.outputs ?? []).flatMap((o) => outputProblems(o, []).map((p) => ({ ...p, scope: `O${o.id}` })));
    const ap = (doc.actions ?? []).flatMap((a) => actionProblems(a, []).map((p) => ({ ...p, scope: `A${a.id}` })));
    const ip = (doc.inputs ?? []).flatMap((inp) => inputProblems(inp, []).map((p) => ({ ...p, scope: `I${inp.id}` })));
    const cp = (doc.chains ?? []).flatMap((c, i) => {
      const probs = chainProblems(c.tree, []);
      if (!String(c.ports ?? "").trim()) probs.push({ id: "in-" + c.cid, msg: "ingress has no port set" });
      return probs.map((p) => ({ ...p, scope: `chain:${c.cid}` }));
    });
    return [...fp, ...ip, ...op, ...ap, ...cp];
  }, [doc]);

  /* Filters the device runs beyond this document (deviceOnlyFilters) -- the
     lists loaded live beside run.xml above all: the chain picker offers them and
     the filters page lists them, read-only. Signed out there is nothing to
     compare with. */
  /* The device's other configuration files, read whole beside the document
     when they are small enough to open (2.373.0): a filter of run1.xml that a
     chain of run.xml names -- or the other way round -- shows with its own
     conditions, read-only, and opens in its file to be edited. Read again with
     the file list (every load) and each time the filters, a chain or the
     overview are opened. */
  const [sideDocs, setSideDocs] = useState({});
  const sideKey = (runFiles ?? []).map((c) => `${c.name}:${c.size}:${c.why}`).join("|");
  const sideTab = tab === "filters" || tab === "chain" || tab === "overview" ? tab : "";
  useEffect(() => {
    if (!login.who || !runFiles) { setSideDocs({}); return undefined; }
    let gone = false;
    const want = runFiles.filter((c) => c.name !== docFile && !c.why && (isMainRunFile(c.name) ? c.size !== 0 : true));
    Promise.all(want.map(async (c) => {
      try {
        const res = await fetch("/grism/task/get_running_file?filename=" + encodeURIComponent(c.name), { credentials: "include" });
        if (!res.ok) return null;
        const { doc: parsed } = parseRunOrEmpty(await res.text());
        const nd = normalizeDoc(parsed);
        return [c.name, { filters: nd.filters, chains: nd.chains, size: c.size }];
      } catch { return null; }
    })).then((rows) => { if (!gone) setSideDocs(Object.fromEntries(rows.filter(Boolean))); });
    return () => { gone = true; };
  }, [login.who, docFile, sideKey, sideTab]);
  const otherFilters = useMemo(() => (login.who ? otherFileFilters(sideDocs, runFileHomes, docFile, doc.filters) : new Map()),
    [login.who, sideDocs, runFileHomes, docFile, doc.filters]);
  const deviceFiltersX = useMemo(() => withFilterHomes(deviceFilters, otherFilters), [deviceFilters, otherFilters]);
  const extraFilters = useMemo(() => (login.who ? deviceOnlyFilters(deviceFiltersX, doc.filters, runXmlFilterIds(baseline)) : []),
    [login.who, deviceFiltersX, doc.filters, baseline]);
  const deviceIds = useMemo(() => new Set(extraFilters.map((d) => "F" + d.id)), [extraFilters]);
  /* Those lists come and go while the Studio stays open, so the counters are read
     again each time the filters or a chain are opened. */
  useEffect(() => {
    if (!login.who || (tab !== "filters" && tab !== "chain")) return undefined;
    let gone = false;
    fetch("/grism/task/get_filter_counter", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!gone && j) setDeviceFilters(deviceFilterList(j)); })
      .catch(() => { /* the last reading stands */ });
    return () => { gone = true; };
  }, [login.who, tab]);

  // non-blocking warnings — surfaced to the user but they don't prevent submit/copy
  const allWarnings = useMemo(() => {
    const w = [];
    // chain references to filter (F) / output (O) ids that aren't defined in this config
    (doc.chains ?? []).forEach((c) => {
      const missingF = new Set(), missingO = new Set();
      (function walk(n) {
        if (!n) return;
        if (n.t === "branch" && n.fids) {
          n.fids.split(",").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
            const id = tok.replace(/^!/, "");
            if (!/^F\d+$/.test(id) || definedIds.has(id)) return;
            // Not defined here. Ids at or above the device threshold are created on
            // the device itself, so referencing one is expected — only lower ids are
            // genuinely missing from this configuration.
            if (isDeviceFilterId(id) || deviceIds.has(id)) return;
            missingF.add(id);
          });
        }
        if (n.t === "out" && n.ports) {
          n.ports.split(",").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
            if (/^O\d+$/.test(tok) && !outputIds.has(tok)) missingO.add(tok);
          });
        }
        ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
      })(c.tree);
      missingF.forEach((id) => w.push({ id: `missingF-${c.cid}-${id}`, scope: `chain:${c.cid}`, label: id, msg: `filter ${id} isn't defined in this config` }));
      missingO.forEach((id) => w.push({ id: `missingO-${c.cid}-${id}`, scope: `chain:${c.cid}`, label: id, msg: `output ${id} isn't defined in this config` }));
    });
    // the rows of a rules table no packet reaches (2.454.0)
    w.push(...aclDocWarnings(doc, t));
    /* A filter of this document the device already runs from another of its
       files (run.xml beside a list, or the other way round): two filters under
       one id is not something to build on (Studio 2.368.0). */
    if (login.who) crossFileFilterClashes(doc.filters, deviceFilters, baseline).forEach((id) =>
      w.push({ id: `clash-F${id}`, scope: `F${id}`, label: `F${id}`, msg: t("file.clash").replace("{id}", `F${id}`).replace("{file}", docFile) }));
    return w;
  }, [doc.chains, doc.filters, definedIds, outputIds, deviceIds, login.who, deviceFilters, baseline, docFile, t]);

  // --- load the device's running config ---
  const [load, setLoad] = useState({ state: "idle", msg: "" }); // idle | loading | ok | error
  const doLoadRunning = useCallback(async (want, fellBack = null) => {
    const file = typeof want === "string" && want ? want : docFileRef.current || MAIN_RUN_FILE;
    setLoad({ state: "loading", msg: "" });
    /* A file other than run.xml opens only while the device lists it within the
       size limit -- checked again at every load, since a list picked when it was
       small may have been replaced by a big one since. One that cannot open
       sends the load to run.xml, saying why, rather than leave the old copy of
       that file on screen to be submitted over the new one. */
    if (!isMainRunFile(file)) {
      const choices = await fetchRunFiles();
      const why = choices ? runFileOpenProblem(file, choices) : "unknown";
      if (why) return doLoadRunning(MAIN_RUN_FILE, { file, why });
    } else fetchRunFiles();
    try {
      const res = await fetch("/grism/task/get_running_file?filename=" + encodeURIComponent(file), { credentials: "include" });
      // 404 means the device has no run.xml, which is a state, not a failure.
      // Anything else really is one. (If a device were ever to lack the endpoint
      // entirely it would read as "no configuration" here — still better than
      // leaving the starter template on screen as if it came from the device.)
      if (!res.ok && res.status !== 404) throw new Error(`device responded ${res.status}`);
      const text = res.ok ? await res.text() : "";
      const { doc: parsed, warnings, empty } = parseRunOrEmpty(text);
      const normalized = normalizeDoc(parsed);
      docRef.current = normalized; setDocRaw(normalized);
      resetHistory();                          // the load itself is not undoable
      setDocSource("running");
      setDocFile(file);
      setBaseline(serializeRun(normalized)); setBaselineDoc(normalized); // in sync with the device
      setActiveFilter(parsed.filters[0]?.id ?? 1);
      setActiveOutput(parsed.outputs[0]?.id ?? 1);
      setActiveAction(parsed.actions[0]?.id ?? 1);
      setActiveChain(parsed.chains[0]?.cid ?? null);
      setLoad({ state: "ok", empty: empty && isMainRunFile(file), msg: warnings.length ? `loaded with ${warnings.length} warning${warnings.length>1?"s":""}` : "loaded running config", warnings, fellBack });
    } catch (e) {
      // a list that would not read: run.xml instead, never an empty document
      // aimed at the list (a submit from it would empty the list)
      if (!isMainRunFile(file)) return doLoadRunning(MAIN_RUN_FILE, { file, why: "failed" });
      // The device answered with something unreadable — truncated, not XML at
      // all, "XML is not well-formed". Whatever it is, it is not the starter
      // template, and leaving that on screen makes it what Export and Submit
      // would act on. Clear to an empty document instead. The banner keeps the
      // failure visible and warns that the device's own configuration was not
      // read, so submitting from here would replace whatever is still on it.
      const blank = normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [] });
      docRef.current = blank; setDocRaw(blank);
      resetHistory();
      setDocSource("new");
      setDocFile(MAIN_RUN_FILE);
      setBaseline(serializeRun(blank)); setBaselineDoc(blank);
      setActiveFilter(null); setActiveOutput(null); setActiveAction(null); setActiveChain(null);
      setLoad({ state: "error", cleared: true, msg: e.message || "load failed", fellBack });
    }
  }, [resetHistory, fetchRunFiles, setDocFile]);
  // whether the current document has unsaved edits worth confirming before we
  // replace it: either the user made undoable changes, or it differs from the
  // device baseline. When clean, loads apply directly without a confirm dialog.
  const docModified = () => hist.current.past.length > 0 || (baseline !== null && runXml !== baseline) || modDirtyTypes.length > 0;
  // request a whole-document replace: confirm first only if there are edits to lose.
  const requestLoad = useCallback((req) => {
    if (!docModified()) req.run();
    else setPendingLoad({ ...req, modules: modDirtyTypes.length > 0 });
  }, [baseline, runXml, modHists]);
  /* Loading a template replaces the working document, so it goes through the
     same guard as loading a running config. goTo lets a caller outside the
     pipeline -- the SD-WAN settings card -- land on the chains it just made. */
  const applyTemplate = useCallback((tpl, goTo) => {
    if (!tpl) return;
    requestLoad({ kind: "template", run: () => {
      const nd = normalizeDoc(tpl.make());
      docRef.current = nd; setDocRaw(nd);
      setBaseline(null); setBaselineDoc(null);
      setDocSource("template"); setTemplateName(tpl.title);
      setDocFile(MAIN_RUN_FILE);   // a template is a run.xml
      setLoad({ state: "idle", msg: "" });
      resetHistory(); setActiveFilter(1); setShowTemplates(false);
      if (goTo) setTab(goTo);
    } });
  }, [requestLoad]);

  /* With a file name, that file (the picker beside the button); else the file
     already open -- the button itself reads it again. */
  const loadRunning = useCallback((want) => {
    const file = typeof want === "string" && want ? want : docFileRef.current;
    // the module tabs (ACL, MEC) read their instances again and start their forms afresh
    requestLoad({ kind: "running", file, run: async () => { await doLoadRunning(file); loadModules(); setModReloadSeq((n) => n + 1); } });
  }, [doLoadRunning, requestLoad, loadModules]);

  /* A filter of another file is edited in that file (2.373.0): the document
     switches to it -- through the same unsaved-changes question as any load --
     with the filter picked, and remembers where it came from for the chip that
     goes back. `back` is null on the way back itself. */
  const [returnTo, setReturnTo] = useState(null);   // {to, file, tab, filterId, chainId}
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  // Ctrl/Cmd+K opens the search on the pipeline's tabs (the browser's own find stays Ctrl+F); the settings have their own
  useEffect(() => {
    if (workspace !== "pipeline") return undefined;
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [workspace]);
  const [chainView, setChainViewState] = useState(() => { try { return JSON.parse(localStorage.getItem("grism-studio-prefs") || "{}").chainView === "rules" ? "rules" : "graph"; } catch { return "graph"; } });
  const setChainView = useCallback((v) => {
    setChainViewState(v);
    try { const p = JSON.parse(localStorage.getItem("grism-studio-prefs") || "{}"); p.chainView = v; localStorage.setItem("grism-studio-prefs", JSON.stringify(p)); } catch { /* private mode */ }
  }, []);
  const openInFile = useCallback((file, filterId, back = { file: docFileRef.current, tab, filterId: activeFilter, chainId: activeChain }) => {
    requestLoad({ kind: "running", file, run: async () => {
      await doLoadRunning(file);
      loadModules(); setModReloadSeq((n) => n + 1);
      if (docFileRef.current !== file) return;          // it could not open (grown past the limit, gone): run.xml instead, with a banner
      if (back) setReturnTo({ to: file, ...back }); else setReturnTo(null);
      if (filterId != null) setActiveFilter(filterId);
      if (back) setTab("filters");
    } });
  }, [doLoadRunning, requestLoad, loadModules, tab, activeFilter, activeChain]);
  /* the ▾'s file operations (2.374.0): a new list opens as an empty document
     under its name -- it exists on the device once submitted from Export --
     an upload and a delete go through RunFileOps */
  const [fileOp, setFileOp] = useState(null);       // {kind: "delete", name} | {kind: "upload", file, name, problem}
  const upInput = useRef(null);
  const canWriteFiles = privAtLeast(login.priv, PRIV.OPERATOR);
  const newRunFile = useCallback((name) => {
    requestLoad({ kind: "new", file: name, run: () => {
      const blank = normalizeDoc({ filters: [], inputs: [], outputs: [], actions: [], chains: [] });
      docRef.current = blank; setDocRaw(blank);
      resetHistory();
      setDocSource("new");
      setDocFile(name);
      setBaseline(null); setBaselineDoc(null);
      setActiveFilter(null); setActiveOutput(null); setActiveAction(null); setActiveChain(null);
      setLoad({ state: "idle", msg: "" });
      setReturnTo(null);
      loadModules(); setModReloadSeq((n) => n + 1);
      setTab("filters");
    } });
  }, [requestLoad, resetHistory, setDocFile, loadModules]);
  const pickUpload = async (f) => {
    if (upInput.current) upInput.current.value = "";
    if (!f) return;
    let problem = "";
    try { problem = runXmlHeadProblem(await f.slice(0, 65536).text()); }
    catch { problem = "xf.upUnreadable"; }
    const taken = (runFiles ?? []).filter((c) => !isMainRunFile(c.name)).map((c) => c.name);
    setFileOp({ kind: "upload", file: f, name: uploadRunFileTarget(f.name, taken), problem });
  };
  const goBack = useCallback(() => {
    const r = returnTo;
    if (!r) return;
    requestLoad({ kind: "running", file: r.file, run: async () => {
      await doLoadRunning(r.file);
      loadModules(); setModReloadSeq((n) => n + 1);
      setReturnTo(null);
      if (docFileRef.current !== r.file) return;
      if (r.filterId != null) setActiveFilter(r.filterId);
      if (r.chainId != null) setActiveChain(r.chainId);
      if (r.tab) setTab(r.tab);
    } });
  }, [returnTo, doLoadRunning, requestLoad, loadModules]);

  /* Ask the device who is signed in, and what that account may do. Any failure
     (missing endpoint, error status, unexpected body) resolves to no name and
     no privilege, so the caller keeps its fallback and full access -- the way
     it behaved before the privilege was read at all. */
  const fetchCurrentUser = useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_current_user", { credentials: "include" });
      if (!res.ok) return { name: "", priv: null };
      const body = await res.text();
      return { name: extractUsername(body), priv: extractPriv(body) };
    } catch { return { name: "", priv: null }; }
  }, []);

  // fetch the device's interface/port list; flatten every interface's ports to
  // their names. Falls back to the default list on any failure.
  // `preloaded` lets a caller that already fetched get_config (the session probe)
  // hand the parsed body over instead of us fetching the same thing again.
  const loadDevicePorts = useCallback(async (preloaded) => {
    try {
      let cfg = preloaded;
      if (!cfg) {
        const res = await fetch("/grism/task/get_config", { credentials: "include" });
        if (!res.ok) throw new Error(`status ${res.status}`);
        cfg = await res.json();
      }
      const ifaces = cfg.interfaces ?? [];
      // Sort the device's ports predictably: virtual (V*) first, then physical (P*),
      // then anything else — each numerically ascending, so the pickers always read
      // V0, V1 … P0, P1 … regardless of the order the config happens to use.
      /* Only the ports the device has enabled. A Q16 lists sixteen V-ports and
         a disabled P3 it cannot forward on, and every picker was offering all
         of them. Settings → Interfaces keeps its own list and still shows the
         disabled ones, which is where they are turned back on. */
      const names = dataPortNames(cfg, { includeLoop: true, enabledOnly: true });
      setDevicePorts(names.length ? names : null);
      setPortDescs(portDescriptions(cfg));
      // ports belonging to a LOOP-type interface: traffic sent out returns on the
      // same port. Tracked separately so the panel can list & animate them.
      const loops = ifaces.filter((i) => (i.type || "").toUpperCase() === "LOOP")
        .flatMap((i) => i.ports ?? []).filter((p) => p?.enable !== false)
        .map((p) => p.name).filter(Boolean);
      setLoopPorts([...new Set(loops)]);
      // ports switched off in the configuration: a chain on one carries nothing
      setDisabledPorts(ifaces.flatMap((i) => i.ports ?? []).filter((p) => p?.enable === false).map((p) => p.name).filter(Boolean));
      const every = dataPortNames(cfg, { includeLoop: true, enabledOnly: false });
      setAllDataPorts(every.length ? every : null);
      // whether the device is correlating L2GRE at all -- the table page is only
      // worth showing when it is, or when it still holds rows from when it was
      setL2greOn((cfg.args ?? {}).grel2Correlation === true);
      // the MEC mapping table is only meaningful while S1AP/NGAP correlation
      // is on: with it off the device builds no items at all
      setS1cOn((cfg.args ?? {}).s1cCorrelation === true);
      setSyslogdOn((cfg.services ?? []).some((s) => s?.name === "grism_syslogd" && s.enable === true));
      setDeviceModel(String((cfg.args ?? {}).model ?? ""));
      /* enable and description come along: a condition that names a target is
         read against this list, and "which hop, is it even on" is the whole
         reason for looking it up. */
      const targets = (cfg.heartbeat?.target ?? [])
        .map((t) => ({ id: t.id, sendPort: t.sendPort, receivePort: t.receivePort,
          enable: t.enable === true, description: String(t.description ?? "").trim() }))
        .filter((t) => t.id != null);
      setHbTargets(targets);
      fetch("/grism/task/get_filter_counter", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setDeviceFilters(deviceFilterList(j)))
        .catch(() => { /* the tips fall back to the id range */ });
      const storages = (cfg.storages ?? []).filter((s) => s.enable).map((s) => s.name).filter(Boolean);
      setDeviceStorages([...new Set(storages)]);
      // grism.port.linkdown can name a management interface as well as a data
      // port, and those live in ifcfgs rather than interfaces
      setMgmtPorts([...new Set(mgmtPortNames(cfg))]);
    } catch { setDevicePorts(null); setHbTargets([]); setDeviceFilters([]); setDeviceStorages([]); setLoopPorts([]); setMgmtPorts([]); setDisabledPorts([]); setAllDataPorts(null); setPortDescs({}); } // keep defaults
  }, []);

  // set the sync baseline from the device's running config WITHOUT replacing the
  // current edits — so the "unapplied changes" indicator reflects the real device
  // state after login, but the user's work is left intact.
  const loadBaseline = useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_running_file?filename=" + encodeURIComponent(docFileRef.current), { credentials: "include" });
      if (!res.ok) return;
      const text = await res.text();
      const { doc: parsed } = parseRun(text);
      setBaseline(serializeRun(normalizeDoc(parsed)));
    } catch { /* no baseline change on failure */ }
  }, []);

  // fetch the set of filter ids that actually exist on the device. Used to
  // --- device login ---
  const doLogin = useCallback(async (username, password) => {
    setLogin((l) => ({ ...l, busy: true, err: "" }));
    try {
      // hash the password with the browser's built-in SHA-256
      const bytes = new TextEncoder().encode(password);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const res = await fetch("/direct_login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ Username: username, Password: password, PasswordHash: hash }),
        credentials: "include",
      });
      if (!res.ok) throw new Error(`login failed (${res.status})`);
      setSignedOutNotice("");
      /* direct_login answers with the privilege in a header as well as a
         cookie, so the read-only badge is up before the first page loads. */
      const priv = extractPriv({ priv: res.headers.get("X-PacketX-Userpriv") });
      setLogin((l) => ({ ...l, busy: false, ok: true, pass: "", open: false, who: username,
                         ro: isReadOnlyPriv(priv), priv }));
      if (priv == null) fetchCurrentUser().then(({ priv: p }) => setLogin((l) => ({ ...l, ro: isReadOnlyPriv(p), priv: p })));
      setTimeout(() => setLogin((l) => ({ ...l, ok: false })), 2500);
      loadDevicePorts();   // interface/port list for the pickers
      loadModules();
      // loadRunning() replaces the document and sets the baseline itself. It only
      // does that straight away when there's nothing to lose; if it has to ask
      // first, fetch the baseline separately so the sync indicator is still right.
      if (docModified()) loadBaseline();
      loadRunning();
    } catch (e) {
      setLogin((l) => ({ ...l, busy: false, err: e.message || "login failed" }));
    }
  }, [loadBaseline, loadDevicePorts, loadRunning, docModified, fetchCurrentUser]);

  // On mount, detect an existing device session (the session cookie survives a
  // page refresh even though React state resets). We probe an authed endpoint;
  // if it succeeds we're still logged in, so restore the signed-in UI and run the
  // usual post-login loads. The device also records the account name in a readable
  // cookie, so a restored session shows the real user rather than a generic marker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/grism/task/get_config", { credentials: "include" });
        if (cancelled) return;
        /* No session: open the sign-in dialog at once (Studio 2.330.0; the user:
           如果沒登入 能否幫我自動跳出登入小視窗). It can be closed to look at the
           templates. Not under GRISM Manager, whose own sign-in fronts the node. */
        if (!res.ok) { if (!MANAGER) setLogin((l) => ({ ...l, open: true, err: "" })); return; }
        const cfg = await res.json().catch(() => null);   // reuse this body for the port list
        if (cancelled) return;
        // Show the real account when we can. The username cookie is usually HttpOnly
        // (so unreadable here), so ask the device; if that endpoint doesn't exist or
        // doesn't answer, fall back to the cookie and then to a generic marker.
        setLogin((l) => ({ ...l, who: signedInUser() || "signed in" }));
        loadDevicePorts(cfg);
        loadModules();
        fetchCurrentUser().then(({ name, priv }) => {
          if (cancelled) return;
          setLogin((l) => (l.who ? { ...l, who: name || l.who, ro: isReadOnlyPriv(priv), priv } : l));
        });
        doLoadRunning();   // loads the running config AND sets the sync baseline
      } catch { /* offline or not authed — stay logged out */ }
    })();
    return () => { cancelled = true; };
  }, [loadDevicePorts, doLoadRunning, fetchCurrentUser]);

  const doLogout = useCallback(async (notice = "") => {
    try {      // in a pane of the manager's this waits for ever: the page around it asks, and signs out of all of them or of none
      await fetch("/logout", { method: "POST", credentials: "include" });
    } catch { /* clear local session regardless of network result */ }
    setModInstances([]);      // the pipeline goes back to its editor until the next sign-in says otherwise
    setSignedOutNotice(notice);
    setDevicePorts(null); setMgmtPorts([]); setPortDescs({}); // fall back to default port list
    setHbTargets([]);
    setDeviceStorages([]);
    setLoopPorts([]);
    setL2greOn(false); setL2gre(null); setDeviceModel(""); setSyslogdOn(false);
    /* A sign-out the device forced -- the session ended, the account changed --
       comes with a notice, and the dialog opens with it so signing in again is
       one step; a sign-out the user asked for leaves the dialog closed. */
    setLogin((l) => ({ ...l, who: null, ok: false, pass: "", err: "", ro: false, priv: null, open: !!notice && !MANAGER }));
    /* The open document may be the device's running config, which is no longer
       ours to show and can no longer be reloaded. Go back to the overview on the
       starter template, so what is on screen matches what we still have. */
    setTab("overview");
    const starter = TEMPLATES.find((x) => x.id === "starter");
    if (starter) {
      const nd = normalizeDoc(starter.make());
      docRef.current = nd; setDocRaw(nd);
      setBaseline(null); setBaselineDoc(null);
      setDocSource("template"); setTemplateName(starter.title);
      setDocFile(MAIN_RUN_FILE); setRunFiles(null);
      setLoad({ state: "idle", msg: "" });
      resetHistory(); setActiveFilter(1);
    }
  }, [resetHistory, setDocFile]);

  /* One place that watches every request, because there are ninety of them and
     two things have to hold for all of them.

     A 404 is the answer to "no session" as much as to "no such endpoint":
     nginx's authenticated location list is what reaches pywww and its catch-all
     returns 404, so a session that has ended -- expired, or lost to a reboot --
     turns every call into a 404 while the page still shows itself as signed in
     and every panel reads as broken. On a 404 we ask who is signed in; that
     endpoint is behind the same list, so if it cannot answer either, the
     session is gone and we say so instead of letting the page rot. It is asked
     at most once every few seconds, and a 404 from a device that simply lacks
     an endpoint (older firmware, a capture not yet written) is left alone --
     the session answers, so nothing happens.

     And a read-only account gets its writes stopped here rather than one
     refusal at a time from the device. */
  const authRef = React.useRef({ who: null, ro: false, priv: null });
  authRef.current = { who: login.who, ro: login.ro, priv: login.priv };
  const sessionProbe = React.useRef({ at: 0, busy: false });
  useEffect(() => {
    const real = window.fetch.bind(window);
    const checkSession = async () => {
      const now = Date.now();
      if (sessionProbe.current.busy || now - sessionProbe.current.at < 5000) return;
      sessionProbe.current = { at: now, busy: true };
      try {
        const res = await real("/grism/task/get_current_user", { credentials: "include" });
        const alive = res.ok && !!extractUsername(await res.text());
        /* Not while an update, restore or reset is holding the page: the device
           is meant to go away, and it comes back with its sessions emptied, so
           this would sign the reader out exactly as the flow it is watching
           finishes -- taking the overlay, and the only word that it finished,
           with it. The reload offered on "done" goes to the sign-in screen,
           which is where a reflashed device should put them. */
        if (!alive && authRef.current.who && !deviceRestartHold.active) doLogout(t("login.expired"));
      } catch { /* offline, not signed out -- leave the session alone */ }
      finally { sessionProbe.current.busy = false; }
    };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : (input?.url ?? "");
      const method = init?.method ?? (typeof input === "object" ? input?.method : "") ?? "GET";
      if (authRef.current.ro && isWriteRequest(url, method)) {
        return new Response(READ_ONLY_BODY, { status: 403, statusText: "read-only account" });
      }
      /* The other levels the same way: refused here with the level named,
         rather than one bare 401 at a time from the device. */
      const need = minPrivForRequest(url, method);
      if (need > PRIV.VIEW && authRef.current.who && authRef.current.priv != null && privLevel(authRef.current.priv) < need) {
        return new Response(t("login.levelRefused").replace("{role}", t("role." + privRole(authRef.current.priv))).replace("{need}", t("role." + privRole(need))),
          { status: 403, statusText: "insufficient level" });
      }
      const res = await real(input, init);
      if (res.status === 404 && authRef.current.who && /^\/(grism|change_password|create_user|delete_user)/.test(
            (() => { try { return new URL(url, location.href).pathname; } catch { return ""; } })())
          && !url.includes("get_current_user")) {
        checkSession();
      }
      return res;
    };
    return () => { window.fetch = real; };
  }, [doLogout, t]);


  /* What the rules view of the chains tab picks from and opens (the ACL tab's
     until 2.375.0): the document's filters and outputs, the device's lists,
     the ports, the filter and output editors in place. */
  const aclCtx = {
    filters: doc.filters.map((f) => ({ id: "F" + f.id, label: filterLabel(f), name: String(f.name || f.alt || "").trim() })),
              // the lists the device holds outside the document (run1.xml ...), pickable as conditions
              deviceFilters: extraFilters.map((d) => ({ id: "F" + d.id, refs: d.refs })),
              outputs: doc.outputs.map((o) => ({ id: "O" + o.id, name: outputLabel(o) || "", label: "O" + o.id + (outputLabel(o) ? " — " + outputLabel(o) : "") })),
              ports: devicePorts ?? DEFAULT_PORTS, portDescs, onGotoScope: gotoScope,
              // the document goes with an apply while it holds changes the device has
              // not seen (a filter made beside a rule), as the apply's `base`
              docDirty: dirty, docXml: runXml,
              // the filter editor in place: the ACL tab edits and makes filters beside
              // the rules (the user, 2026-12-03: 不要再跳到過濾器頁面)
              renderFilterEditor: (fid) => { const f = doc.filters.find((x) => x.id === fid); return f ? (
                <FilterEditorCard doc={doc} setDoc={setDoc} f={f} setFilterRoot={setFilterRoot} hbTargets={hbTargets}
                  portOptions={devicePorts ?? DEFAULT_PORTS} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={t} />) : null; },
              // the next id after the hand-written ones: the module slots start at 8000, so a
              // placeholder filter an instance left there must not push a new filter into them
              newFilter: () => { const nextId = nextFreeId(doc.filters.map((x) => x.id), extraFilters.map((d) => d.id), 8000); setDoc((d) => ({ ...d, filters: [...d.filters, { id: nextId, name: "", sessionBase: "no", matchedlog: "no", root: mkGroup("or") }] })); return nextId; },
              deleteFilter: (fid) => setDoc((d) => ({ ...d, filters: d.filters.filter((x) => x.id !== fid) })),
              // the same for outputs: a destination's editor in place, a new output made beside a rule
              // (the user, 2026-12-03: 送往port比照篩選器也多一個新輸出埠的功能)
              renderOutputEditor: (oid) => { const o = doc.outputs.find((x) => x.id === oid); return o ? (
                <OutputEditorCard doc={doc} setDoc={setDoc} o={o} portOptions={[...(devicePorts ?? DEFAULT_PORTS), ...deviceStorages]} portDescs={portDescs} t={t} />) : null; },
              newOutput: () => { const nextId = Math.max(0, ...doc.outputs.map((x) => x.id).filter((i) => i < 8000)) + 1; setDoc((d) => ({ ...d, outputs: [...(d.outputs ?? []), mkOutput(nextId)] })); return nextId; },
              deleteOutput: (oid) => setDoc((d) => ({ ...d, outputs: d.outputs.filter((x) => x.id !== oid) })) };
  return (
    <div className={"gs-root" + (theme === "light" ? " light" : "") + (login.ro ? " read-only" : "")}>
      <ModalA11y />

      <header className="topbar top-main">
        <button className="brand" onClick={() => setTab("overview")}>
          <span className="logo">◇</span>
          <span className="brand-name">GRISM</span>
          <span className="brand-sub">studio</span>
        </button>
        {/* The bar is two rows and neither of them moves (2.453.0; the user, 2026-12-23: 依你建議做): the workspaces, the bell and
            the account above, the workspace's pages below, always in view. Until then a workspace's pages slid out beside
            its button and folded away again: the other buttons moved by up to 650 px and the bar grew a second row.
            As GRISM-A's since 2.467.0 (幫我都改成GRISM-A): no frame around them, and the overview is one of them, so one is
            always lit; it has no pages, its second row is the document's tools. */}
        <nav className="ws-switch" aria-label={t("nav.workspaces")}>
          {WORKSPACES.map((w) => (
            <button key={w.id} className={"ws-btn" + (workspace === w.id ? " on" : "")} aria-current={workspace === w.id ? "true" : undefined}
              onClick={() => gotoWorkspace(w.id)}>{t("ws." + w.id)}</button>
          ))}
        </nav>
        <div className="tabs-spacer" />
        {login.who && <AlertBell alerts={alerts} t={t} canAck={privAtLeast(login.priv, PRIV.OPERATOR)} onAck={ackAlert} />}
        {/* Served by GRISM Manager: which node this is, and the way back to the list. */}
        {MANAGER && (
          <a className="mgr-back" href={MANAGER.home || "/"} title={t("mgr.backTip")}>
            <span className="mgr-back-arrow" aria-hidden="true">←</span>{t("mgr.back")}
            {MANAGER.node?.name && <span className="mgr-node" title={t("mgr.node") + " · " + t("mgr.via")}>{MANAGER.node.name}</span>}
          </a>
        )}
        {/* Account menu: session, language and theme live behind one control so the
            topbar stays focused on the work rather than on settings. */}
        <div className="acct-wrap">
          <button ref={acctBtnRef} className={"acct-btn" + (acctOpen ? " on" : "")} onClick={() => setAcctOpen((v) => !v)}
            title={login.who || t("btn.login")} aria-expanded={acctOpen} aria-haspopup="true">
            <span className="acct-avatar" aria-hidden="true">{login.who ? login.who.slice(0, 1).toUpperCase() : "◦"}</span>
            <span className="acct-name">{login.who || t("btn.login")}</span>
            <span className="acct-caret" aria-hidden="true">{acctOpen ? "▲" : "▼"}</span>
          </button>
          {acctOpen && (
            <>
              <div className="acct-scrim" onClick={() => setAcctOpen(false)} />
              <div className="acct-menu" style={acctPos ? { top: acctPos.top, left: acctPos.left, width: acctPos.width } : undefined}>
                <div className="acct-section">
                  {login.who ? (
                    <>
                      <div className="acct-user">
                        <span className="acct-user-k">{t("user.signedIn")}</span>
                        <span className="acct-user-v">{login.who}
                          {login.who && privLevel(login.priv) < PRIV.ADMIN &&
                            <span className="ro-badge" title={t("role." + privRole(login.priv) + ".tip")}>{t("role." + privRole(login.priv))}</span>}
                        </span>
                      </div>
                      <button className="acct-item" onClick={() => { setAcctOpen(false); doLogout(); }}>
                        {t("btn.logout")}
                      </button>
                    </>
                  ) : (
                    <button className="acct-item" onClick={() => { setAcctOpen(false); setLogin((l) => ({ ...l, open: true, err: "" })); }}>
                      {t("btn.login")}
                    </button>
                  )}
                </div>

                <div className="acct-section">
                  <div className="acct-row">
                    <span className="acct-row-k">{t("acct.language")}</span>
                    <div className="acct-seg">
                      <button className={lang === "zh-TW" ? "on" : ""} onClick={() => setLang("zh-TW")}>繁中</button>
                      <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
                    </div>
                  </div>
                  <div className="acct-row">
                    <span className="acct-row-k">{t("acct.theme")}</span>
                    <div className="acct-seg">
                      <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}>☀️ {t("acct.light")}</button>
                      <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}>🌙 {t("acct.dark")}</button>
                    </div>
                  </div>
                </div>

                <div className="acct-foot">GRISM Studio {STUDIO_VERSION}</div>
              </div>
            </>
          )}
        </div>
      </header>
      <div className="subbar">
        <nav className="tabs ws-tabs" aria-label={t("nav.pages")}>
          {workspace === "pipeline" && (() => {
            const counts = { inputs: doc.inputs?.length ?? 0, outputs: doc.outputs?.length ?? 0, actions: doc.actions?.length ?? 0 };
            // a tab shows a dot when its section differs from the loaded config
            const TAB_SECTION = { filters: "filters", inputs: "inputs", outputs: "outputs", actions: "actions", chain: "chains" };
            const tabBtn = (k) => (
              <button key={k} title={k === "export" ? t("tab.exportTip") : undefined} aria-current={tab === k ? "page" : undefined}
                className={"tab" + (tab === k ? " on" : "")
                  + (k === "export" && (changes?.total ?? 0) > 0 && tab !== "export" ? " cta" : "")}
                onClick={() => setTab(k)}>
                {t("tab." + k)}
                {k === "filters" && <span className="tab-badge">{doc.filters.length}</span>}
                {counts[k] > 0 && <span className="tab-badge">{counts[k]}</span>}
                {k === "chain" && (doc.chains?.length ?? 0) > 0 && <span className="tab-badge">{doc.chains.length}</span>}
                {/* what is waiting to be submitted, on the tab that
                    submits it -- the step people were missing */}
                {k === "export" && (changes?.total ?? 0) > 0 &&
                  <span className="tab-badge pending">{changes.total}</span>}
                {(changes?.[TAB_SECTION[k]]?.count ?? 0) > 0 &&
                  <span className="tab-changed" title={t("chg.tabTip")} aria-label={t("chg.tabTip")} />}
              </button>
            );
            // In module mode the editor's tabs (chains .. export) fold away
            // behind one label, since what they show is what the module
            // made (the user, 2026-11-19: 鏈結到匯出這邊可以收納起來 需要再點開);
            // being on one of them keeps them open, folding from there
            // goes to the module's page; opening lands on the chains
            // (the user, 2026-11-20: 點編輯器幫我直接跳到鏈結). A pending
            // submit still shows on the folded label.
            const editorKeys = ["chain", "filters", "inputs", "outputs", "actions", "simulate", "export"];
            const onEditorTab = editorKeys.includes(tab);
            const editorShown = !moduleMode || editorOpen || onEditorTab;
            const foldEditor = () => { setEditorOpen(false); if (onEditorTab) setTab(moduleTabs[0]); };
            const editorCount = (doc.chains?.length ?? 0) + (doc.filters?.length ?? 0) + counts.inputs + counts.outputs + counts.actions;
            return <>
              {/* the module's own page first, set apart from the editor's
                  tabs: it rewrites the configuration they show */}
              {moduleMode && moduleTabs.map(tabBtn)}
              {moduleMode && <span className="tab-divider" aria-hidden="true" />}
              {moduleMode && (editorShown ? (
                <button className="tab-group-label as-button" onClick={foldEditor}
                  title={t("nav.editorHide")} aria-label={t("nav.editorHide")} aria-expanded={true}>
                  {t("nav.editor")}
                  <span className="tab-group-caret" aria-hidden="true">▲</span>
                </button>
              ) : (
                <button className="tab-group-label as-button" onClick={() => { setEditorOpen(true); setTab("chain"); }}
                  title={t("nav.editorTip")} aria-label={t("nav.editorTip")} aria-expanded={false}>
                  {t("nav.editor")}
                  {editorCount > 0 && <span className="tab-badge">{editorCount}</span>}
                  {(changes?.total ?? 0) > 0 && <span className="tab-badge pending">{changes.total}</span>}
                  <span className="tab-group-caret" aria-hidden="true">▼</span>
                </button>
              ))}
              {editorShown && editorKeys.map(tabBtn)}
              {/* capture submits a temporary run of its own — set it apart
                  from the tabs that build the persistent configuration */}
              <span className="tab-divider" aria-hidden="true" />
              {tabBtn("capture")}
              {/* search the open file (2.376.0; the user: 封包處理內新增搜尋功能) */}
              <button className="tab tab-search" onClick={() => setSearchOpen(true)} title={t("srch.tip")}>
                <span aria-hidden="true">⌕</span> {t("srch.btn")}</button>
            </>;
          })()}
          {(workspace === "traffic" || workspace === "system") && (workspace === "system" ? ["status", "syslog", "settings"]
            : ["trafficPorts", "trafficSessions", "trafficServices", "trafficCountries",
              ...(hasL2gre ? ["trafficL2gre"] : []),
              ...(s1cOn ? ["trafficMec"] : []),
              ...(syslogdOn ? ["trafficBlocked"] : [])]).map((k) => (
            <button key={k} className={"tab" + (tab === k ? " on" : "")} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
              {t("tab." + k)}
            </button>
          ))}
        </nav>
        {/* What belongs to the open document, beside its pages: the file, whether it is valid, undo. */}
        <div className="subbar-tools">
        {histKey && (
          <div className="topbar-undo" title={t("undo.tip")}>
            <button className="undo-btn" onClick={undoNow} disabled={!canUndo} title={t("undo.undo")} aria-label={t("undo.undo")}>↶</button>
            <button className="undo-btn" onClick={redoNow} disabled={!canRedo} title={t("undo.redo")} aria-label={t("undo.redo")}>↷</button>
          </div>
        )}
        {workspace === "pipeline" && (
        <div className="health-wrap">
          <button ref={healthBtnRef} className={"health " + (allProblems.length ? "bad" : allWarnings.length ? "warn" : "ok")}
            onClick={() => setHealthOpen((v) => !v)} title={t("health.tip")} aria-expanded={healthOpen}>
            <span className="dot" />{allProblems.length ? `${allProblems.length} ${allProblems.length>1?t("health.issues"):t("health.issue")}` : allWarnings.length ? `${allWarnings.length} ${allWarnings.length>1?t("health.warnings"):t("health.warning")}` : t("health.valid")}
          </button>
          {healthOpen && (
            <>
              <div className="health-scrim" onClick={() => setHealthOpen(false)} />
              <div className="health-pop" style={healthPos ? { top: healthPos.top, left: healthPos.left, width: healthPos.width } : undefined}>
                <div className="health-pop-head">
                  <span>{allProblems.length || allWarnings.length ? t("health.detailsTitle") : t("health.noneTitle")}</span>
                  <button className="health-pop-close" onClick={() => setHealthOpen(false)} aria-label={t("health.close")}>✕</button>
                </div>
                {(changes?.total ?? 0) > 0 && (
                  <div className="chg-summary">
                    <div className="chg-summary-head">{t("chg.title")}</div>
                    <ul className="chg-list">
                      {[["filters", "F"], ["inputs", "I"], ["outputs", "O"], ["actions", "A"], ["chains", "C"]]
                        .filter(([sec]) => changes[sec].count > 0)
                        .map(([sec, prefix]) => {
                          const c = changes[sec];
                          const parts = [];
                          if (c.added.length) parts.push(`+${c.added.length} ${t("chg.added")}`);
                          if (c.changed.length) parts.push(`${c.changed.length} ${t("chg.edited")}`);
                          if (c.removed.length) parts.push(`−${c.removed.length} ${t("chg.removed")}`);
                          if (c.moved?.length) parts.push(`${c.moved.length} ${t("chg.moved")}`);
                          const ids = [...c.added, ...c.changed].map((id) => prefix + id).join(", ");
                          return (
                            <li key={sec} onClick={() => { gotoScope(sec === "chains" ? "chain" : prefix + ([...c.touched][0] ?? "")); setHealthOpen(false); }}>
                              <b>{t("tab." + (sec === "chains" ? "chain" : sec))}</b>
                              <span className="chg-detail">{parts.join(" · ")}</span>
                              {ids && <code className="chg-ids">{ids}</code>}
                            </li>
                          );
                        })}
                    </ul>
                  </div>
                )}
                {allProblems.length === 0 && allWarnings.length === 0 && (changes?.total ?? 0) === 0 && <p className="health-pop-none">{t("health.noneBody")}</p>}
                {allProblems.length > 0 && (
                  <ul className="problem-list">
                    {allProblems.map((p, i) => (
                      <li key={"p" + i} onClick={() => { gotoScope(p.scope); setHealthOpen(false); }}>
                        <code>{p.scope}</code> {p.label ? <b>{p.label}</b> : null} — {pageMsg(p.msg, lang)}
                      </li>
                    ))}
                  </ul>
                )}
                {allWarnings.length > 0 && (
                  <ul className="problem-list warn-list">
                    {allWarnings.map((p, i) => (
                      <li key={"w" + i} onClick={() => { gotoScope(p.scope); setHealthOpen(false); }}>
                        <code>{p.scope}</code> {p.label ? <b>{p.label}</b> : null} — {pageMsg(p.msg, lang)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
        )}
        {/* Which document is open. A template is usually picked from the
            overview, so the label has to survive there and not only in the
            pipeline -- but it means nothing on the traffic or system pages. */}
        {docWorkspace && docSource === "template" && (
          <button className="tmpl-chip" onClick={() => setShowTemplates(true)}
            title={t("btn.fromTemplateTip")}>
            <span className="tmpl-chip-tag">{t("btn.fromTemplate")}</span>
            <span className="tmpl-chip-name">{(() => {
              const tp = TEMPLATES.find((x) => x.title === templateName);
              return tp ? tmplText(tp, "title", lang) : templateName;
            })()}</span>
          </button>
        )}
        {docWorkspace && <>
          {/* One control (2.369.0; the user: 如果只有一個run.xml就不用顯示出來,
              then 想辦法跟載入裝置設定按鈕整合成同一個): 載入裝置設定 reloads the
              file the document is, which it names when that is not run.xml,
              and a ▾ joined to it lists the device's run*.xml to switch to --
              only while there is something to switch to or back from. Every
              load reads the list, and so does the Export tab's other-files
              strip when it adds, uploads or deletes one. */}
          {login.who && returnTo && returnTo.to === docFile && returnTo.file !== docFile && (
            <button className="return-chip" onClick={goBack} disabled={load.state === "loading"}
              title={t("file.backTip").replace("{file}", returnTo.file)}>
              {t("file.back").replace("{file}", returnTo.file)}</button>
          )}
          {login.who && (
            <RunFilePicker file={docFile} choices={runFiles} open={fileMenu} t={t}
              split={!onMainFile || (runFiles?.length ?? 0) > 1 || canWriteFiles}
              canWrite={canWriteFiles} isNew={docSource === "new" && !onMainFile}
              onDelete={(name) => { setFileMenu(false); setFileOp({ kind: "delete", name }); }}
              onNew={(name) => { setFileMenu(false); newRunFile(name); }}
              onUpload={() => { setFileMenu(false); upInput.current?.click(); }}
              state={load.state} busy={load.state === "loading"}
              onOpen={() => { setFileMenu(true); fetchRunFiles(); }}
              onClose={() => setFileMenu(false)}
              onPick={(name) => { setFileMenu(false); if (name !== docFile) loadRunning(name); }}>
              <button className={"load-btn " + load.state + (docSource === "running" ? " src-active" : "")}
                onClick={() => { setFileMenu(false); loadRunning(); }} disabled={load.state === "loading"}
                title={(onMainFile ? "" : t("file.loadTip").replace("{file}", docFile) + "\n")
                  + (baseline !== null ? (dirty ? t("sync.dirtyTip") : syncDirty ? t("sync.dirtyModTip").replace("{m}", modDirtyNames(t)) : t("sync.syncedTip")) : t("btn.loadRunningTip"))}>
                {load.state === "loading" ? t("btn.loading") : load.state === "error" ? t("btn.loadFailed") : t("btn.loadRunning")}
                {!onMainFile && <span className="load-file">{docFile}</span>}
                {/* sync state belongs to the loaded config, so it rides on this button */}
                {baseline !== null && (
                  <span className={"load-sync " + (syncDirty ? "dirty" : "synced")}>
                    <span className="load-sync-dot" aria-hidden="true" />
                    {syncDirty ? t("sync.dirty") : t("sync.synced")}
                  </span>
                )}
              </button>
            </RunFilePicker>
          )}
        </>}
        </div>
      </div>
      {signedOutNotice && <div className="load-banner">{signedOutNotice}</div>}
      {login.ro && <div className="load-banner warn">{t("login.readOnlyBanner")}</div>}
      {load.state === "error" && <div className="load-banner err">{t("banner.loadFailed")}: {pageMsg(load.msg, lang)}.{" "}
        {load.cleared ? t("banner.clearedNotDevice") : t("banner.checkSignedIn")}</div>}
      {load.state === "ok" && load.msg.includes("warning") && <div className="load-banner warn">{pageMsg(load.msg, lang)} — {t("banner.someUnrecognised")}</div>}
      {/* An empty canvas right after signing in is ambiguous — say the device has
          nothing configured, so it does not read as a load that silently failed. */}
      {load.state === "ok" && load.empty && <div className="load-banner">{t("banner.deviceEmpty")}</div>}
      {load.fellBack && load.state !== "loading" && (
        <div className="load-banner warn">{t("file.fellBack." + load.fellBack.why).replace("{file}", load.fellBack.file)
          .replace("{max}", formatFileSize(EXTRA_RUN_FILE_EDIT_LIMIT))}</div>
      )}

      {login.open && (
        <div className="tmpl-scrim" onClick={() => setLogin((l) => ({ ...l, open: false }))}>
          <div className="login-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tmpl-modal-head">
              <span className="tmpl-modal-title">{t("login.title")}</span>
              <button className="tmpl-close" onClick={() => setLogin((l) => ({ ...l, open: false }))} aria-label={t("common.cancel")}>✕</button>
            </div>
            <div className="login-body">
              <label className="login-field"><span>{t("login.username")}</span>
                <input value={login.user} autoFocus
                  onChange={(e) => setLogin((l) => ({ ...l, user: e.target.value }))} /></label>
              <label className="login-field"><span>{t("login.password")}</span>
                <input type="password" value={login.pass}
                  onChange={(e) => setLogin((l) => ({ ...l, pass: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter" && !login.busy) doLogin(login.user, login.pass); }} /></label>
              {login.err && <p className="login-err">{pageMsg(login.err, lang)}</p>}
              <button className="primary login-submit" disabled={login.busy || !login.user}
                onClick={() => doLogin(login.user, login.pass)}>
                {login.busy ? t("login.signingIn") : t("login.signIn")}</button>
            </div>
          </div>
        </div>
      )}

      {showTemplates && (
        <div className="tmpl-scrim" onClick={() => setShowTemplates(false)}>
          <div className="tmpl-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tmpl-modal-head">
              <span className="tmpl-modal-title">{t("tmpl.modalTitle")}</span>
              <button className="tmpl-close" onClick={() => setShowTemplates(false)} aria-label={t("common.cancel")}>✕</button>
            </div>
            <TemplatesTab lang={lang} t={t} onApply={applyTemplate} />
          </div>
        </div>
      )}
      <input ref={upInput} type="file" accept=".xml,text/xml,application/xml" style={{ display: "none" }}
        onChange={(e) => pickUpload(e.target.files?.[0])} />
      {searchOpen && <SearchPanel doc={doc} query={searchQ} setQuery={setSearchQ} t={t} file={docFile}
        others={extraFilters.filter((d) => d.f).map((d) => ({ f: d.f, file: d.file }))}
        onClose={() => setSearchOpen(false)}
        onGo={(scope) => {
          setSearchOpen(false);
          // a filter of another file opens in its file (the ← chip comes back)
          const m = /^file:([^:]+):F(\d+)$/.exec(scope);
          if (m) openInFile(m[1], Number(m[2])); else gotoScope(scope);
        }} />}
      <RunFileOps op={fileOp} setOp={setFileOp} files={runFiles} docFile={docFile} t={t} lang={lang}
        onChanged={fetchRunFiles}
        onDeletedOpen={() => doLoadRunning(MAIN_RUN_FILE)}
        onUploadedOpen={(name) => loadRunning(name)} />
      {pendingLoad && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setPendingLoad(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t("confirm.discardTitle")}</div>
            <p className="modal-body">
              {pendingLoad.kind === "new" ? t("confirm.discardBodyNew").replace("{file}", pendingLoad.file)
                : pendingLoad.kind === "running"
                ? (pendingLoad.file && pendingLoad.file !== docFile
                    ? t("confirm.discardBodyFile").replace("{file}", pendingLoad.file)
                    : t("confirm.discardBodyRunning"))
                : t("confirm.discardBodyTemplate")}
              {pendingLoad.modules ? " " + t("confirm.discardModules").replace("{m}", modDirtyNames(t)) : ""}
            </p>
            <button className="opt drop" onClick={() => { const run = pendingLoad.run; setPendingLoad(null); run(); }}>
              <span className="opt-name">{t("confirm.discardLoad")}</span>
              <span className="opt-desc">{pendingLoad.kind === "running" ? t("confirm.replaceRunning") : pendingLoad.kind === "new" ? t("confirm.replaceNew") : t("confirm.replaceTemplate")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setPendingLoad(null)}>{t("common.cancel")}</button>
          </div>
        </div>
      )}

      <div className="body">
        <TabErrorBoundary tabKey={tab} label={t("err.tabFailed")} retryLabel={t("err.retry")}>
        {/* The document lives in the browser until it is submitted, and the
            submit is on another tab. Nothing on the editing tabs said so, so
            people finished their work and thought they were done. */}
        {(changes?.total ?? 0) > 0 && tab !== "export" &&
          [...PIPELINE_EDIT_TABS, "simulate"].includes(tab) && (
          <div className="to-export">
            <span className="to-export-badge">{t("ex.pending")}</span>
            <span>{t("ex.pendingBody").replace("{n}", String(changes.total))}</span>
            <button className="to-export-go" onClick={() => setTab("export")}>{t("ex.pendingGo")}</button>
          </div>
        )}
        {(tab === "inputs" || tab === "outputs" || tab === "actions") && (
          <div className="adv-note">
            <span className="adv-note-badge">{t("adv.badge")}</span>
            {tab === "inputs" && <span>{t("adv.inputs")}</span>}
            {tab === "outputs" && <span>{t("adv.outputs")}</span>}
            {tab === "actions" && <span>{t("adv.actions")}</span>}
          </div>
        )}
        {tab === "overview" && !onMainFile && (
          <div className="load-banner file-note">{t("file.ovNote").replace("{file}", docFile)}</div>
        )}
        {tab === "overview" && (
          <OverviewTab doc={doc} docSource={docSource} templateName={templateName} lang={lang} t={t} loggedIn={!!login.who} hbTargets={hbTargets} deviceFilters={deviceFiltersX} portDescs={portDescs} loopPorts={loopPorts}
            onOpenTemplates={() => setShowTemplates(true)}
            onGoto={setTab} />
        )}
        {tab === "status" && (
          <SystemStatusTab loggedIn={!!login.who} t={t} alerts={alerts} canAck={privAtLeast(login.priv, PRIV.OPERATOR)} onAck={ackAlert} />
        )}
        {tab === "syslog" && (
          <SystemLogTab loggedIn={!!login.who} t={t} priv={login.priv} />
        )}
        {tab === "settings" && (
          <SettingsTab loggedIn={!!login.who} readOnly={login.ro} priv={login.priv} t={t} lang={lang} portOptions={devicePorts ?? DEFAULT_PORTS} onSignedOut={doLogout} docFile={docFile}
            onDeviceChanged={() => { loadModules(); if (!dirty) doLoadRunning(); else loadBaseline(); }}
            onUseTemplate={(id) => applyTemplate(TEMPLATES.find((x) => x.id === id), "chain")}
            filterIds={doc.filters.map((f) => ({ id: "F" + f.id, label: filterLabel(f) }))} />
        )}
        {tab === "trafficPorts" && (
          <TrafficTab loggedIn={!!login.who} t={t} model={deviceModel} />
        )}
        {tab === "trafficSessions" && (
          <TrafficSessionsTab loggedIn={!!login.who} t={t}
            filterNames={Object.fromEntries(doc.filters.map((f) => [f.id, f.name || f.alt || ""]))} />
        )}
        {tab === "trafficServices" && (
          <TrafficServicesTab loggedIn={!!login.who} t={t} />
        )}
        {tab === "trafficCountries" && (
          <TrafficCountriesTab loggedIn={!!login.who} t={t} lang={lang} />
        )}
        {tab === "trafficL2gre" && (
          <L2greTab data={l2gre} correlating={l2greOn} onData={setL2gre} t={t} />
        )}
        {tab === "trafficMec" && (
          <MecTab loggedIn={!!login.who} t={t} />
        )}
        {tab === "trafficBlocked" && (
          <TrafficBlockedTab loggedIn={!!login.who} t={t}
            filterNames={Object.fromEntries(doc.filters.map((f) => [f.id, f.name || f.alt || ""]))} />
        )}
        {/* the MEC form stays mounted while the instance exists, hidden on the
            other tabs, as the ACL one does: its edits survive a trip to another
            tab, and the pill on 載入裝置設定 can say they are not applied
            (2.360.0). Its polls run only while it shows (`active`). */}
        {moduleTabs.includes("mec") && (
          <div style={tab === "mec" ? { display: "contents" } : { display: "none" }}>
          <ModulesTab mode="detail" moduleType="mec" loggedIn={!!login.who} canOperate={privAtLeast(login.priv, PRIV.OPERATOR)} t={t} lang={lang}
            file={docFile} active={tab === "mec"} ctx={{ onHistory: onModHistory.mec }}
            reloadSeq={modReloadSeq} onDeviceChanged={() => { loadModules(); if (!dirty) doLoadRunning(); else loadBaseline(); }} />
          </div>
        )}
        {/* the ACL module's tables name the document's filters and outputs, so
            the editor gets them (and the ports) from the loaded document. It
            stays mounted while the instance exists and is only hidden on the
            other tabs, so an edit in progress survives a trip to the Filters
            tab and back (the user, 2026-12-03: 過去之後 就回不到ACL). */}
        {tab === "capture" && (
          <CaptureTab loggedIn={!!login.who} t={t} lang={lang} doc={doc} loopPorts={loopPorts}
            ports={devicePorts ?? DEFAULT_PORTS} portDescs={portDescs}
            onApplyXml={applyXmlToDoc} onGoExport={() => setTab("export")}
            filterIds={doc.filters.map((f) => ({ id: "F" + f.id, label: filterLabel(f) }))} />
        )}
        {tab === "filters" && (
          <FiltersTab
            doc={doc} setDoc={setDoc}
            activeFilter={activeFilter} setActiveFilter={setActiveFilter}
            setFilterRoot={setFilterRoot} hbTargets={hbTargets} deviceFilters={deviceFiltersX} extraFilters={extraFilters} t={t} touched={changes?.filters?.touched}
            portOptions={devicePorts ?? DEFAULT_PORTS} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang}
            sideDocs={sideDocs} docFile={docFile} onOpenInFile={openInFile}
          />
        )}
        {tab === "inputs" && (
          <InputsTab doc={doc} setDoc={setDoc} activeInput={activeInput} setActiveInput={setActiveInput} portOptions={devicePorts ?? DEFAULT_PORTS} portDescs={portDescs} t={t} touched={changes?.inputs?.touched} />
        )}
        {tab === "outputs" && (
          <OutputsTab doc={doc} setDoc={setDoc} activeOutput={activeOutput} setActiveOutput={setActiveOutput} portOptions={[...(devicePorts ?? DEFAULT_PORTS), ...deviceStorages]} portDescs={portDescs} t={t} touched={changes?.outputs?.touched} />
        )}
        {tab === "actions" && (
          <ActionsTab doc={doc} setDoc={setDoc} activeAction={activeAction} setActiveAction={setActiveAction} portOptions={devicePorts ?? DEFAULT_PORTS} portDescs={portDescs} t={t} touched={changes?.actions?.touched} />
        )}
        {tab === "chain" && (
          <div className="chain-viewwrap">
          {/* the chains as their picture or as rule tables (2.375.0; the user: 會建議在鏈結裡面切換ACL嗎? -> 好) */}
          <div className="chain-viewbar" role="tablist" aria-label={t("ch.viewLabel")}>
            <span className="chain-viewseg">
              <button type="button" role="tab" aria-selected={chainView !== "rules"} className={chainView !== "rules" ? "on" : ""} onClick={() => setChainView("graph")}>{t("ch.viewGraph")}</button>
              <button type="button" role="tab" aria-selected={chainView === "rules"} className={chainView === "rules" ? "on" : ""} onClick={() => setChainView("rules")}>{t("ch.viewRules")}</button>
            </span>
          </div>
          {chainView === "rules" ? (
            <ChainRules key={docFile} doc={doc} setDoc={setDoc} ctx={aclCtx} tr={t} lang={lang}
              canOperate={privAtLeast(login.priv, PRIV.OPERATOR)} />
          ) : (
          <ChainTab doc={doc} definedIds={definedIds} outputIds={outputIds}
            setChainTreeFor={setChainTreeFor} setDoc={setDoc} touched={changes?.chains?.touched}
            activeChain={activeChain} setActiveChain={setActiveChain}
            setFilterRoot={setFilterRoot} mgmtPorts={mgmtPorts} lang={lang}
            outputPortOptions={[...(devicePorts ?? DEFAULT_PORTS), ...deviceStorages]}
            t={t}
            portOptions={devicePorts ?? DEFAULT_PORTS} portsFromDevice={devicePorts !== null}
            portDescs={portDescs} hbTargets={hbTargets} deviceFilters={deviceFiltersX}
            extraFilters={extraFilters} deviceIds={deviceIds} />
          )}
          </div>
        )}
        {tab === "simulate" && (
          <SimulateTab doc={doc} definedIds={definedIds} portOptions={devicePorts ?? DEFAULT_PORTS} portDescs={portDescs} loopPorts={loopPorts} t={t} loggedIn={!!login.who}
            simState={simState} simInPort={simInPort} simInlines={simInlines} simInlineDraft={simInlineDraft} simFlipped={simFlipped}
            hbTargets={hbTargets} deviceFilters={deviceFiltersX}
            deviceDoc={baselineDoc} dirty={dirty} mgmtPorts={mgmtPorts} disabledPorts={disabledPorts} panelPorts={allDataPorts} />
        )}
        {tab === "export" && (
          <ExportTab runXml={runXml} baseline={baseline} problems={allProblems} warnings={allWarnings} docSource={docSource} docFile={docFile} loggedIn={!!login.who} lang={lang} t={t}
            onApplied={() => { setBaseline(runXml); setBaselineDoc(doc); if (!onMainFile && docSource === "new") setDocSource("running"); fetchRunFiles(); }}
            onApplyXml={applyXmlToDoc}
            onGoto={gotoScope} />
        )}
        </TabErrorBoundary>
      </div>
    </div>
  );
}

/* 載入裝置設定 (the children) with the device's run*.xml to switch to on a ▾
   joined to it (Studio 2.368.0 a button of its own, 2.369.0 one control). A
   file over the size limit, or whose size the device does not report, is
   listed greyed with the reason; the Export tab's other files is where such a
   list is downloaded. No ▾ (split false) is the button alone. */
/* The MIB file as a download (the user, 2026-12-16: SNMP MIB 下載 (GRISM也幫我提供)). pywww 1.50.60 / 1.48.67 hands out the
   one the box's firmware came with (get_mib). Before that there was only /data/PACKETX-MIB.txt, left by the old web
   console: the 2017 file without the alert traps, and nothing at all on a box first installed since or through the
   manager -- so that one is the fall-back, named for what it is. */
function MibLink({ tr }) {
  const [st, setSt] = React.useState(null);          // busy | none | old
  const get = async () => {
    setSt("busy");
    const r = await fetchMib();
    if (r.text) {
      const url = URL.createObjectURL(new Blob([r.text], { type: "text/plain" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: "PACKETX-MIB.txt" });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    setSt(r.state);
  };
  return <><button type="button" className="mib-link" disabled={st === "busy"} onClick={get}>{tr("set.mibGet")}</button>
    {(st === "none" || st === "old") && <span className="set-hint warn"> {tr("set.mib." + st)}</span>}</>;
}

function RunFilePicker({ file, choices, open, split, state = "idle", busy, t, onOpen, onClose, onPick, children,
  canWrite = false, isNew = false, onDelete, onNew, onUpload }) {
  const ref = useRef(null);
  const [adding, setAdding] = useState(null);       // the name a new file would take, while choosing it
  useEffect(() => { if (!open) setAdding(null); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open, onClose]);
  // the ▾ goes when there is nothing left to switch to: its menu with it
  useEffect(() => { if (!split && open) onClose(); }, [split, open, onClose]);
  const max = formatFileSize(EXTRA_RUN_FILE_EDIT_LIMIT);
  const list = choices ?? [{ name: MAIN_RUN_FILE, size: null, why: "" }];
  // a new file not yet submitted is open but not on the device: listed, marked new
  const rows = isNew && !list.some((c) => c.name === file) ? [...list, { name: file, size: null, why: "", fresh: true }] : list;
  const free = freeExtraRunFileNames(rows.map((c) => c.name).filter((n) => !isMainRunFile(n)));
  return (
    <span className={"run-pick" + (split ? " split" : "")} ref={ref}>
      {children}
      {split && (
        <button className={"run-pick-caret " + state + (isMainRunFile(file) ? "" : " other") + (open ? " open" : "")} disabled={busy}
          onClick={() => (open ? onClose() : onOpen())} title={t("file.pickTip")}
          aria-label={t("file.pickTip")} aria-haspopup="listbox" aria-expanded={open}>▾</button>
      )}
      {split && open && (
        <div className="run-pick-menu" role="listbox">
          <div className="run-pick-head">{t("file.menuTitle")}</div>
          {rows.map((c) => {
            const off = !!c.why, cur = c.name === file;
            return (
              <div key={c.name} className={"run-pick-row" + (cur ? " cur" : "") + (off ? " off" : "")}>
                <button role="option" aria-selected={cur} aria-disabled={off}
                  className={"run-pick-item" + (cur ? " cur" : "") + (off ? " off" : "")}
                  onClick={() => { if (!off && !c.fresh) onPick(c.name); }}
                  title={off ? t("file.why." + c.why).replace("{max}", max) : undefined}>
                  <span className="run-pick-check" aria-hidden="true">{cur ? "✓" : ""}</span>
                  <span className="mono run-pick-name">{c.name}</span>
                  <span className="run-pick-size">{c.fresh ? t("file.newTag") : c.size !== null ? formatFileSize(c.size) : ""}</span>
                  {off && <span className="run-pick-why">{t("file.whyShort." + c.why).replace("{max}", max)}</span>}
                </button>
                {!c.fresh && <a className="run-pick-act" href={apiUrl(extraRunFileHref(c.name))} download={c.name}
                  title={t("file.download").replace("{file}", c.name)} aria-label={t("file.download").replace("{file}", c.name)}>↓</a>}
                {canWrite && !isMainRunFile(c.name) && !c.fresh && (
                  <button className="run-pick-act del" onClick={() => onDelete?.(c.name)}
                    title={t("file.delete").replace("{file}", c.name)} aria-label={t("file.delete").replace("{file}", c.name)}>✕</button>)}
              </div>);
          })}
          {choices === null && <div className="run-pick-note">{t("file.listing")}</div>}
          {canWrite && (
            <div className="run-pick-ops">
              {adding === null ? (
                <>
                  <button className="run-pick-op" disabled={!free.length} onClick={() => setAdding(free[0])}
                    title={free.length ? undefined : t("file.noFree")}>＋ {t("xf.add")}</button>
                  <button className="run-pick-op" onClick={() => onUpload?.()}>↑ {t("xf.upload")}</button>
                </>
              ) : (
                <span className="run-pick-new">
                  <select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label={t("xf.namePick")}>
                    {free.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <button className="run-pick-op on" onClick={() => onNew?.(adding)}>{t("xf.create")}</button>
                  <button className="run-pick-op" onClick={() => setAdding(null)}>{t("xf.cancel")}</button>
                </span>
              )}
            </div>
          )}
          <div className="run-pick-note">{t("file.note").replace("{max}", max)}</div>
        </div>
      )}
    </span>
  );
}

/* ============================================================
   Overview tab — auto-generated explanation of the current doc
   ============================================================ */
/* One ingress's rules. A row: its number, the conditions it tested positively
   (each filter a chip, the filter's conditions on hover; a step of several
   filters in parentheses with its and/or), what fires, and the step's own alt
   text as the note. A row no state can reach is dimmed and says so. Tables
   past the fourth start folded, a header line each. */
/* the rows a sentence of the Overview's reading stands on, one button a set of tables */
function PurposeRefs({ refs, tr, onShow }) {
  return refs.map((r, i) => {
    const sep = tr("rd.refSep"), many = r.rows.length > 1, ports = r.ports.join(sep), each = r.at.length > 4;
    const word = each ? (many ? "rd.refsEach" : "rd.refEach") : (many ? "rd.refs" : "rd.ref");
    return <React.Fragment key={i}> <button className="ov-ref" title={`${tr("rd.refTip")}${each ? ` (${ports})` : ""}`} onClick={() => onShow(r)}>{
      tr(word).replace("{ports}", ports).replace("{rows}", r.rows.join(sep))}</button></React.Fragment>;
  });
}
function RulesTable({ group: g, tr, portDescs = {}, open, onToggle, marked }) {
  /* No links into the editor: 2.334.0 had the ingress, the filter chips and the
     outputs open their chain, filter or output; the ingress and the chips went
     in 2.343.0 (the user: 首頁規則表 入口以及條件的連結拿掉) and the outputs in
     2.366.0 (首頁的規則表 自定義的output連結拿掉) -- the ACL tab is the editor. */
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  /* The chip shows the filter's name; one without a name shows its conditions,
     cut short (the hover has them whole), and an empty one a word for what it
     does, since "no conditions" reads as a mistake where it is a list. */
  const short = (s) => (s.length > 48 ? s.slice(0, 46) + "…" : s);
  const tokName = (x) => x.missing ? tr("ov.tag.missing") : x.device ? tr("ov.deviceList")
    : x.empty ? tr(x.blockIfEmpty ? "ov.emptyList" : "ov.emptyAny") : (x.name || short(x.cond || ""));
  /* A step wraps between its chips (the user, 2026-12-09: 152 首頁的規則表 V8,V9
     因為條件太長 已經看不到輸出): it was one nowrap run, and a group of three
     unnamed filters -- each chip its conditions cut at 48 characters -- made a
     1,100-pixel line that pushed the action and note columns out of the block.
     Each chip keeps its operator and bracket on its own line (`.ov-unit`), and
     the spaces between units are where a line may break, in English too. */
  const Step = ({ s }) => {
    const multi = s.toks.length > 1, last = s.toks.length - 1;
    return (
      <span className="ov-step">
        {s.toks.map((x, i) => (
          <React.Fragment key={x.id + i}>
            {i > 0 && " "}
            <span className="ov-unit">
              {i > 0 && (s.op === "and" ? <span className="ov-op">{tr("crit.and")}</span> : <span className="or-word ov">{tr("crit.or")}</span>)}
              {multi && i === 0 && "("}
              {/* a chip is plain text: the links into the editor went at the user's word
                  (2026-12-03: 首頁規則表 入口以及條件的連結拿掉); the ACL tab is the editor now */}
              <span className={"ov-tok" + (x.missing ? " missing" : "")} title={x.cond || tokName(x)}>
                {x.neg && <em className="ov-neg">{tr("crit.not")}</em>}<code>{x.id}</code><span className="ov-tok-name">{tokName(x)}</span>
              </span>
              {multi && i === last && ")"}
            </span>
          </React.Fragment>))}
      </span>);
  };
  const portTip = (p) => portDescs[p] ? `${p} · ${portDescs[p]}` : p;
  const Act = ({ a }) => a.kind === "drop" ? <span className="ov-act drop">{tr("ov.actDrop")}</span>
    : a.kind === "out" ? <span className="ov-act out" title={`${a.id}${a.name ? " · " + a.name : ""}`}>
        → <b title={portTip(a.port)}>{a.port}</b>
        {a.name && <span className="ov-act-name">{a.name}</span>}{a.mods.map((m, i) => <span className="ov-mod" key={i}>{m}</span>)}</span>
    : <span className="ov-act"><span className="ov-act-mode">{a.mode === "loadBalance" ? `${tr("flow.loadBalance")}${a.lb ? " · " + a.lb : ""}` : a.mode === "duplicate" ? tr("flow.duplicate") : ""}</span> → {a.ports.map((p, i) => <b key={p + i} title={portTip(p)}>{p}{i < a.ports.length - 1 ? ", " : ""}</b>)}</span>;
  /* the note cell's hover says where this row's note came from (the user:
     滑鼠一到說明那邊顯示這個欄位來源); the header's hover, how the column is filled */
  const noteSrcText = (r) => {
    const s = r.noteSrc;
    if (!r.note || !s) return tr("ov.noteNone");
    const base = s.kind === "alt" ? tr("ov.noteFromAlt").replace("{f}", s.fids) : s.kind === "comment" ? tr("ov.noteFromComment").replace("{f}", s.fids) : tr("ov.noteFromOut");
    return (s.inherited ? tr("ov.noteInherited") + " " : "") + base;
  };
  const tagLabel = { state: "ov.tag.state", session: "ov.tag.session", list: "ov.tag.list", missing: "ov.tag.missing", unreachable: "ov.tag.unreachable" };
  const tagTip = { state: "ov.tag.stateTip", session: "ov.tag.sessionTip", list: "ov.tag.listTip", missing: "ch.tipMissing", unreachable: "ov.tag.unreachableTip" };
  return (
    <div className={"ov-rules" + (open ? "" : " folded")}>
      <div className="ov-rules-head" onClick={onToggle}>
        <button type="button" className="ov-rules-caret" aria-expanded={open} aria-label={tr(open ? "ov.showLess" : "ov.showAll")} onClick={stop(onToggle)}>{open ? "▾" : "▸"}</button>
        <span className="ov-rules-in">{tr("ov.ingress")} <b>{g.ingress}</b></span>
        {g.desc && <span className="ov-rules-desc" title={g.desc}>{g.desc}</span>}
        <span className="ov-count">{g.rows.length} {tr("ov.unit.rules")}</span>
        {g.pre.length > 0 && <span className="ov-rules-pre" title={tr("ov.preTip")}>{tr("ov.pre")}: {g.pre.map((p, i) => (
          <span key={i} className="ov-mod">{g.ports.length > 1 ? p.port + " " : ""}{p.k === "Q" || p.k === "QinQ" ? tr("ov.preVlan").replace("{v}", p.val) : `${p.label} ${p.val}`.trim()}</span>))}</span>}
      </div>
      {open && (
        <table className="ov-rules-table">
          <thead><tr><th className="n">#</th><th>{tr("ov.col.cond")}</th><th>{tr("ov.col.act")}</th><th className="has-tip" title={tr("ov.noteSrcTip")}>{tr("ov.col.note")}</th></tr></thead>
          <tbody>
            {g.rows.map((r) => (
              <tr key={r.key} className={(r.unreachable ? "dead" : "") + (marked?.includes(r.n) ? " marked" : "")}>
                <td className="n">{r.n}</td>
                <td className="cond">
                  {r.conds.length === 0 ? <span className="ov-rest">{tr("ov.rest")}</span>
                    : r.conds.map((s, i) => <React.Fragment key={i}>{i > 0 && <> <span className="ov-op and">{tr("crit.and")}</span> </>}<Step s={s} /></React.Fragment>)}
                  {r.tags.map((tg) => <span key={tg} className={"ov-tag " + tg} title={tr(tagTip[tg])}>{tr(tagLabel[tg])}</span>)}
                </td>
                <td className="act">{r.acts.length === 0 ? <span className="ov-act none" title={tr("ov.actNoneTip")}>{tr("ov.actNone")}</span>
                  : r.acts.map((a, i) => <React.Fragment key={i}>{i > 0 && <span className="ov-op">+</span>}<Act a={a} /></React.Fragment>)}</td>
                <td className="note" title={noteSrcText(r)}>{r.note}</td>
              </tr>))}
          </tbody>
        </table>
      )}
    </div>);
}

function OverviewTab({ doc, docSource, templateName, onGoto, lang, t, loggedIn, onOpenTemplates, hbTargets, deviceFilters, portDescs = {}, loopPorts }) {
  const tr = t || ((k) => k);
  const info = useMemo(() => describeDoc(doc, tr, hbTargets), [doc, lang, hbTargets]);
  const rules = useMemo(() => docRules(doc, { t: tr, hbTargets, deviceFilters }), [doc, lang, hbTargets, deviceFilters]);
  const [openTables, setOpenTables] = React.useState({}); // Overview: the tables the reader opened, by group key (all folded by default, 2.337.0)

  /* templateName holds the English title -- it is the key the gallery is looked
     up by -- so anything shown to the reader goes through tmplText. */
  const template = docSource === "template" ? TEMPLATES.find((x) => x.title === templateName) : null;
  const tplName = template ? tmplText(template, "title", lang) : templateName;

  const sourceLabel = docSource === "running" ? tr("ov.src.running")
    : docSource === "template" ? tr("ov.src.template").replace("{name}", tplName) : tr("ov.src.manual");

  // one-line plain summary
  const summary = (() => {
    const { filters, chains, ports } = info.counts;
    const parts = [];
    parts.push(`${filters} ${filters !== 1 ? tr("ov.unit.filters") : tr("ov.unit.filter")}`);
    parts.push(`${chains} ${chains !== 1 ? tr("ov.unit.chains") : tr("ov.unit.chain")}`);
    if (ports) parts.push(`${ports} ${ports !== 1 ? tr("ov.unit.ports") : tr("ov.unit.port")} (${info.ports.join(", ")})`);
    return parts.join(" · ");
  })();

  // detailed explanation: an authored description for known templates, or a
  // best-effort inferred read for running configs / pasted XML.
  const authored = template ? (tmplText(template, "detail", lang) || tmplText(template, "blurb", lang)) : null;
  const inferred = useMemo(() => (docSource === "template" ? [] : readPurpose(doc, { t: tr, hbTargets, deviceFilters, loopPorts, portDescs })), [doc, docSource, lang, hbTargets, deviceFilters, loopPorts, portDescs]);
  /* A sentence's rows, shown: their tables open, the rows marked, the first of them in view. */
  const [mark, setMark] = React.useState(null);
  const wrapRef = React.useRef(null);
  const showRows = (ref) => {
    const keys = ref.at.map((i) => rules.groups[i]?.key).filter(Boolean);
    setOpenTables((o) => ({ ...o, ...Object.fromEntries(keys.map((k) => [k, true])) }));
    setMark({ keys, rows: ref.rows });
    setTimeout(() => wrapRef.current?.querySelector("tr.marked")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  };

  return (
    <div className="ov-wrap" ref={wrapRef}>
      {/* what the product does, before we get into the loaded document */}
      <section className="ov-intro">
        <h2 className="ov-intro-title">{tr("ov.welcomeTitle")}</h2>
        <p className="ov-intro-body">{tr("ov.welcomeBody")}</p>
        <div className="ov-caps">
          {[["ov.capFilters", "ov.capFiltersBody", "filters"],
            ["ov.capSimulate", "ov.capSimulateBody", "simulate"],
            ["ov.capTraffic", "ov.capTrafficBody", "trafficPorts"],
            ["ov.capSystem", "ov.capSystemBody", "status"]].map(([tk, bk, dest]) => (
            <div className={"ov-cap" + (dest ? " linked" : "")} key={tk}
              onClick={dest ? () => onGoto(dest) : undefined}
              role={dest ? "button" : undefined} tabIndex={dest ? 0 : undefined}
              onKeyDown={dest ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onGoto(dest); } } : undefined}>
              <span className="ov-cap-title">{tr(tk)}</span>
              <span className="ov-cap-body">{tr(bk)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Signed out, nothing has been read from a device — make it unmistakable that
          what's on screen is an example, not this device's configuration. */}
      {!loggedIn && docSource === "template" && (
        <div className="tmpl-banner">
          <div className="tmpl-banner-text">
            <b>{tr("ov.tmplBannerTitle")} · {tplName}</b>
            <span>{tr("ov.tmplBannerBody")}</span>
          </div>
          {onOpenTemplates && (
            <button className="tmpl-btn on" onClick={onOpenTemplates}>{tr("ov.tmplBannerBtn")}</button>
          )}
        </div>
      )}

      <div className="ov-head">
        <div>
          <h3 className="ov-section-label">{tr("ov.currentTitle")}</h3>
          <h2 className="ov-title">{tr("ov.title")}</h2>
          <p className="ov-sub">{tr("ov.loadedFrom")} {sourceLabel}. <span className="ov-summary">{summary}</span></p>
        </div>
        {onOpenTemplates && (
          <button className={"tmpl-btn" + (docSource === "template" ? " src-active" : "")} onClick={onOpenTemplates}
            title={docSource === "template" ? `${tr("btn.template_current")}: ${tplName}` : tr("tmpl.tip")}>
            {docSource === "template" ? `${tr("btn.template_current")} · ${tplName}` : tr("btn.templates")}
          </button>
        )}
      </div>

      {authored && (
        <div className="ov-explain">
          <p>{authored}</p>
        </div>
      )}
      {!authored && inferred.length > 0 && (
        <div className="ov-explain inferred">
          <div className="ov-explain-head">{tr("ov.looksLike")} <span className="ov-explain-tag">{tr("ov.inferred")}</span></div>
          <ul>{inferred.map((s, i) => (
            <li key={i}>{s.text}<PurposeRefs refs={s.refs} tr={tr} onShow={showRows} />
              {s.sub.length > 0 && <ul>{s.sub.map((x, j) => <li key={j}>{x.text}<PurposeRefs refs={x.refs} tr={tr} onShow={showRows} /></li>)}
                {s.more > 0 && <li>{tr("rd.more").replace("{n}", s.more)}</li>}</ul>}
            </li>))}</ul>
          <p className="ov-explain-note">{tr("ov.inferNote")}</p>
        </div>
      )}

      {/* The filters and chains as rules tables, one per chain (Studio 2.330.0; per ingress until 2.455.0; the
          user: 首頁原本呈現的篩選器跟鏈結 能否幫我改成ACL): what the device does with a
          packet, top to bottom, first match wins. The picture of each chain is still
          on the Chains tab. */}
      {(rules.groups.length > 0 || info.filters.length > 0) && (
        <section className="ov-section">
          <h3 className="ov-h3">{tr("ov.rules")} <span className="ov-count">{rules.rows}</span>
            {rules.groups.length > 1 && (
              <span className="ov-tools">
                <button className="ov-collapse" onClick={() => setOpenTables(Object.fromEntries(rules.groups.map((g) => [g.key, true])))}>{tr("ov.expandAll")}</button>
                <button className="ov-collapse" onClick={() => setOpenTables(Object.fromEntries(rules.groups.map((g) => [g.key, false])))}>{tr("ov.collapseAll")}</button>
              </span>
            )}
          </h3>
          <p className="ov-rules-note">{tr("ov.rulesNote")}{rules.shared && " " + tr("ov.rulesShared")}</p>
          {/* every table folded until the reader opens one, or opens them all
              (2.337.0; the user: 預設首頁的規則表改成全部收合 -- 2.331.0 had them
              all open) */}
          {rules.groups.map((g) => (
            <RulesTable key={g.key} group={g} tr={tr} portDescs={portDescs}
              marked={mark?.keys.includes(g.key) ? mark.rows : null}
              open={openTables[g.key] ?? false} onToggle={() => setOpenTables((o) => ({ ...o, [g.key]: !(o[g.key] ?? false) }))} />
          ))}
          {rules.unusedFilters.length > 0 && (
            <p className="ov-rules-unused">{tr("ov.unusedFilters")}: {rules.unusedFilters.map((f) => (
              <span className="ov-tok" key={f.id}><code>{f.id}</code>{f.name && <span className="ov-tok-name">{f.name}</span>}</span>))}</p>
          )}
        </section>
      )}

      <footer className="ov-footer">
        <a className="ov-logo" href="http://www.packetx.biz/" target="_blank" rel="noreferrer">
          <PacketxLogo />
        </a>
        <p>{tr("ov.copyright")}</p>
        <p>{tr("ov.website")}: <a href="http://www.packetx.biz/" target="_blank" rel="noreferrer">http://packetx.biz/</a></p>
        <p className="ov-build">GRISM Studio build {STUDIO_VERSION}</p>
      </footer>
    </div>
  );
}
// Pick a template field in the requested language, falling back to the base field.
// e.g. tmplText(tpl, "detail", "zh-TW") → tpl.detail_zh || tpl.detail.
/* The topbar's alert bell: how many are up, and a panel listing them. Red
   while any is unacknowledged; acknowledging only quiets the bell -- the
   alert stays until the device clears it. */
function fmtAlertTime(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000), today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString() : d.toLocaleString();
}
function alertTitle(a, tr) {
  return tr("alert.r." + a.rule) + (a.subject && a.rule !== "grism_zombie" ? " · " + a.subject : "");
}
function AlertList({ alerts, tr, canAck, onAck }) {
  const active = alerts?.active ?? [];
  if (!active.length) return <p className="sys-note dim">{tr("alert.none")}</p>;
  return (
    <ul className="alert-list">
      {active.map((a) => (
        <li key={a.key} className={"alert-row" + (a.acked ? " acked" : "")}>
          <span className="alert-dot" aria-hidden="true" />
          <span className="alert-what">{alertTitle(a, tr)}
            {alertValueText(a) && <span className="alert-val mono"> {alertValueText(a)}</span>}</span>
          <span className="alert-when dim">{tr("alert.since")} {fmtAlertTime(a.fired)}</span>
          {a.acked ? <span className="alert-acked dim">{tr("alert.acked")}</span>
            : canAck && <button className="copy-btn alert-ack" onClick={() => onAck(a.key)}>{tr("alert.ack")}</button>}
        </li>
      ))}
    </ul>
  );
}
function AlertBell({ alerts, t, canAck, onAck }) {
  const tr = t || ((k) => k);
  const [open, setOpen] = React.useState(false);
  const btnRef = React.useRef(null);
  const pos = useAnchoredPos(open, btnRef, 380);
  const count = alerts?.active?.length ?? 0;
  const unacked = alertUnacked(alerts);
  return (
    <div className="acct-wrap alert-wrap">
      <button ref={btnRef} className={"acct-btn alert-btn" + (unacked ? " hot" : count ? " warm" : "") + (open ? " on" : "")}
        onClick={() => setOpen((v) => !v)} title={tr("alert.bellTip")} aria-label={tr("alert.bellTip")} aria-expanded={open}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        {count > 0 && <span className="alert-count">{count}</span>}
      </button>
      {open && (<>
        <div className="acct-scrim" onClick={() => setOpen(false)} />
        <div className="acct-menu alert-panel" style={pos ? { top: pos.top, left: pos.left, width: pos.width } : undefined}>
          <div className="alert-head">
            <strong>{tr("alert.title")}</strong>
            {canAck && unacked > 1 && <button className="copy-btn" onClick={() => onAck("*")}>{tr("alert.ackAll")}</button>}
          </div>
          {alerts && !alerts.running && <p className="set-hint warn">{tr("alert.notRunning")}</p>}
          <AlertList alerts={alerts} tr={tr} canAck={canAck} onAck={onAck} />
          {(alerts?.events?.length ?? 0) > 0 && (<>
            <div className="alert-sub">{tr("alert.recent")}</div>
            <ul className="alert-events">
              {alerts.events.slice(0, 10).map((e, i) => (
                <li key={i}><span className={"alert-kind " + e.kind}>{tr(e.kind === "fired" ? "alert.fired" : "alert.cleared")}</span>
                  <span>{alertTitle(e, tr)}</span>
                  {alertValueText(e) && <span className="mono dim">{alertValueText(e)}</span>}
                  <span className="dim">{fmtAlertTime(e.ts)}</span></li>
              ))}
            </ul>
          </>)}
        </div>
      </>)}
    </div>
  );
}

function SystemStatusTab({ loggedIn, t, alerts = null, canAck = false, onAck }) {
  const tr = t || ((k) => k);
  const [status, setStatus] = React.useState(null);
  const [state, setState] = React.useState("idle"); // idle | loading | ok | error
  const [errMsg, setErrMsg] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState(null);
  const [auto, setAuto] = React.useState(false);
  // device identity (model / version / serial / machine id) — fetched once per login
  const [dev, setDev] = React.useState({ model: "", serial: "", version: "", machineId: "" });
  React.useEffect(() => {
    if (!loggedIn) { setDev({ model: "", serial: "", version: "", machineId: "" }); return; }
    let alive = true;
    (async () => {
      const out = { model: "", serial: "", version: "", machineId: "" };
      try {
        const r = await fetch("/grism/task/get_config", { credentials: "include" });
        if (r.ok) {
          const text = await r.text();
          let model = "";
          try { const cfg = JSON.parse(text); model = (cfg.args && cfg.args.model) || cfg.model || ""; }
          catch { const m = text.match(/<model>([^<]*)<\/model>/i); if (m) model = m[1]; }
          out.model = String(model || "").trim();
        }
      } catch (e) { warnFetch("device model", e); }
      try {
        const r = await fetch("/grism/get_sn", { credentials: "include" });
        if (r.ok) out.serial = (await r.text()).trim();
      } catch (e) { warnFetch("device serial number", e); }
      try {
        const r = await fetch("/grism/task/get_version", { credentials: "include" });
        if (r.ok) out.version = (await r.text()).trim().split("-")[0];
      } catch (e) { warnFetch("device version", e); }
      try {
        const r = await fetch("/grism/get_machine_id", { credentials: "include" });
        if (r.ok) out.machineId = (await r.text()).trim();
      } catch (e) { warnFetch("machine id", e); }
      if (alive) setDev(out);
    })();
    return () => { alive = false; };
  }, [loggedIn]);

  const load = React.useCallback(async () => {
    setState((s) => (s === "ok" ? "ok" : "loading"));
    try {
      const res = await fetch("/grism/task/get_system_status", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      setStatus(json); setState("ok"); setUpdatedAt(new Date()); setErrMsg("");
    } catch (e) { setState("error"); setErrMsg(String(e.message || e)); }
  }, []);

  // initial load when logged in
  React.useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);
  // auto-refresh every 5s while enabled
  React.useEffect(() => {
    if (!auto || !loggedIn) return;
    return everySeen(load, 5000);
  }, [auto, loggedIn, load]);

  const info = useMemo(() => summarizeStatus(status), [status]);
  /* What grism allocated, and what the configuration reserved for hugepages.
     Read once rather than polled: neither changes until grism restarts, and
     the status poll is already the expensive one on these devices. */
  const [memStats, setMemStats] = React.useState(null);
  const [memArgs, setMemArgs] = React.useState(null);
  // the configuration itself, for the current-settings card, and the timezone
  const [cfg, setCfg] = React.useState(null);
  const [zone, setZone] = React.useState("");
  React.useEffect(() => {
    if (!loggedIn) { setCfg(null); setZone(""); return; }
    let alive = true;
    (async () => {
      try {
        const [st, c] = await Promise.all([
          fetch("/grism/task/get_statistics_json", { credentials: "include" }).then((r) => (r.ok ? r.json() : null)),
          fetch("/grism/task/get_config", { credentials: "include" }).then((r) => (r.ok ? r.json() : null)),
        ]);
        if (!alive) return;
        setMemStats(st); setMemArgs(c?.args ?? null); setCfg(c);
      } catch { /* the card falls back to the plain total */ }
      try {
        const r = await fetch("/grism/get_time_zone", { credentials: "include" });
        if (r.ok && alive) setZone(currentTimezone(await r.json()));
      } catch (e) { warnFetch("timezone", e); }
    })();
    return () => { alive = false; };
  }, [loggedIn]);
  const fixed = useMemo(() => fixedMemory(info, memStats, memArgs), [info, memStats, memArgs]);
  const settings = useMemo(() => (cfg ? summarizeSettings(cfg, zone) : null), [cfg, zone]);

  /* What the device is set to do: how it is reached, the servers it uses, and
     of the packet handling, the log outputs and the services only what is on.
     It sits below the host row, so it moves there once the status has loaded. */
  /* A row only for what is there: a setting left empty, an output with no
     collector or a login that is not handed to a server says nothing about
     the device. */
  const setRow = (label, value) => value && (<React.Fragment key={label}>
    <span className="sys-set-k">{label}</span><span className="sys-set-v">{value}</span>
  </React.Fragment>);
  const settingsCard = settings && (
      <section className="sys-card wide sys-settings">
        <h3 className="sys-card-title">{tr("sys.settings")}</h3>
        <div className="sys-set-grid">
          {setRow(tr("sys.mgmtIp"), settings.management.length > 0 &&
            <span className="sys-set-lines">{settings.management.map((m) => (
              <span className="sys-set-line" key={m.name || m.ip}>
                {m.name && <span className="sys-set-tag">{m.name}</span>}
                <span className="mono">{m.ip}{m.netmask && " / " + m.netmask}</span>
                {m.gateway && <em className="dim">{tr("sys.gateway")} <span className="mono">{m.gateway}</span></em>}
              </span>
            ))}</span>)}
          {setRow(tr("sys.loginAuth"), settings.auth &&
            <span className="sys-set-line"><span className="sys-set-tag">{settings.auth.type}</span>
              <span className="mono">{settings.auth.host}:{settings.auth.port}</span></span>)}
          {setRow(tr("set.timeServers"), settings.timeServers.length > 0 &&
            <span className="mono">{settings.timeServers.join(", ")}</span>)}
          {setRow(tr("set.timezone"), settings.zone)}
          {setRow(tr("set.nameServers"), settings.nameServers.length > 0 &&
            <span className="mono">{settings.nameServers.join(", ")}</span>)}
          {setRow(tr("set.packet"), settings.packet.length > 0 &&
            <span className="sys-set-tags">{settings.packet.map((x) => (
              <span className="sys-set-tag" key={x.key}>{tr(x.key)}
                {x.all && <em> · {tr("set.dedupAllPorts")}</em>}
                {x.detail && <em className="mono"> · {x.detail}</em>}
                {x.count != null && <em> · {tr("sys.setTargets").replace("{n}", x.count)}</em>}</span>
            ))}</span>)}
          {setRow(tr("set.logging"), settings.logging.length > 0 &&
            <span className="sys-set-lines">{settings.logging.map((x) => (
              <span className="sys-set-line" key={x.key || x.label}>
                <span className="sys-set-tag">{x.key ? tr(x.key) : x.label}</span>
                <span className="mono">{x.targets.map((t) => (typeof t === "string" ? t
                  : `${t.dest} (${tr(t.type === "system" ? "sys.lgSystem" : "sys.lgMatched")})`)).join(", ")}</span>
              </span>
            ))}</span>)}
          {setRow(tr("sys.enabledServices"), settings.services.length > 0 &&
            <span className="sys-set-tags">{settings.services.map((n) => <span className="sys-set-tag mono" key={n}>{n}</span>)}</span>)}
        </div>
      </section>
  );

  if (!loggedIn) return (
    <div className="sys-wrap"><div className="sys-need-login">{tr("sys.needLogin")}</div></div>
  );

  return (
    <div className="sys-wrap">
      <div className="sys-head">
        <h2 className="sys-title">{tr("sys.title")}</h2>
        <div className="sys-controls">
          {updatedAt && <span className="sys-updated">{tr("sys.lastUpdated")} {updatedAt.toLocaleTimeString()}</span>}
          <label className="sys-auto"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {tr("sys.auto")}</label>
          <button className="sys-refresh" onClick={load} disabled={state === "loading"}>
            {state === "loading" && <Spinner inline label={tr("sys.refreshing")} />}
            {state === "loading" ? tr("sys.refreshing") : tr("sys.refresh")}</button>
        </div>
      </div>

      {state === "error" && <div className="sys-err">{tr("sys.loadFailed")}: {errMsg}</div>}

      {(alerts?.active?.length ?? 0) > 0 && (
        <section className="sys-card wide alert-banner">
          <h3 className="sys-card-title">{tr("sys.alertsActive")} <span className="sys-card-metric">{alerts.active.length}</span></h3>
          <AlertList alerts={alerts} tr={tr} canAck={canAck} onAck={onAck} />
        </section>
      )}

      {/* the first read, with nothing on the page behind it yet */}
      {state === "loading" && !status && <Spinner label={tr("sys.loadingStatus")} />}

      {(dev.model || dev.version || dev.serial || dev.machineId) && (
        <div className="sys-summary sys-identity">
          {dev.model && <div className="sys-kv"><span className="sys-k">{tr("sys.model")}</span><span className="sys-v">GRISM-{dev.model}</span></div>}
          {dev.version && <div className="sys-kv"><span className="sys-k">{tr("sys.version")}</span><span className="sys-v mono">{dev.version}</span></div>}
          {dev.serial && <div className="sys-kv"><span className="sys-k">{tr("sys.serial")}</span><span className="sys-v mono">{dev.serial}</span></div>}
          {dev.machineId && <div className="sys-kv"><span className="sys-k">{tr("sys.machineId")}</span><span className="sys-v mono sys-mid">{dev.machineId}</span></div>}
        </div>
      )}

      {!info && settingsCard}


      {info && <>
        <div className="sys-summary">
          <div className="sys-kv"><span className="sys-k">{tr("sys.host")}</span><span className="sys-v">{info.u.host} <em>{info.u.kernel} · {info.u.arch}</em></span></div>
          <div className="sys-kv"><span className="sys-k">{tr("sys.uptime")}</span><span className="sys-v">{info.uptime}</span></div>
          <div className="sys-kv"><span className="sys-k">{tr("sys.datetime")}</span><span className="sys-v">{info.datetime}</span></div>
          <div className="sys-kv"><span className="sys-k">{tr("sys.loadavg")}</span><span className="sys-v mono">{info.loadavg}</span></div>
        </div>

        {settingsCard}

        <div className="sys-grid">
          {/* CPU */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("sys.cpu")} <span className="sys-card-metric">{info.cpuOverall.toFixed(1)}%</span></h3>
            <div className="sys-bar big"><div className="sys-bar-fill" style={{ width: info.cpuOverall + "%" }} /></div>
            <div className="sys-cores">
              {info.cpu.map((c, i) => (
                <div className="sys-core" key={i}>
                  <span className="sys-core-label">{tr("sys.core")} {i}</span>
                  <div className="sys-bar"><div className="sys-bar-fill" style={{ width: c + "%" }} /></div>
                  <span className="sys-core-val">{c.toFixed(0)}%</span>
                </div>
              ))}
            </div>
          </section>

          {/* Memory. The headline is what is left once the startup reservations
              are set aside: a box that reserves 8GB of hugepages and 4GB of
              flow tables out of 16GB reads as 87% used while it is idle, and
              that number answers nothing anyone asks of it. */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("sys.memory")}
              <span className="sys-card-metric">{fixed.known ? fixed.restPct : info.memPct}%</span></h3>
            <div className="sys-bar big"><div className="sys-bar-fill"
              style={{ width: (fixed.known ? fixed.restPct : info.memPct) + "%" }} /></div>
            {fixed.known ? <>
              <p className="sys-note">{tr("sys.memRestNote")
                .replace("{used}", fmtKB(fixed.restUsed)).replace("{total}", fmtKB(fixed.restTotal))}</p>
              <div className="mem-fixed">
                <div className="mem-fixed-head">{tr("sys.memReserved")}
                  <span className="mono">{fmtKB(fixed.hugepages + fixed.tables)}</span></div>
                {fixed.hugepages > 0 && <div className="mem-fixed-row">
                  <span>{tr("sys.memHugepages")}</span><span className="mono">{fmtKB(fixed.hugepages)}</span></div>}
                {fixed.flow > 0 && <div className="mem-fixed-row">
                  <span>{tr("sys.memFlow")}</span><span className="mono">{fmtKB(fixed.flow)}</span></div>}
                {fixed.flowv6 > 0 && <div className="mem-fixed-row">
                  <span>{tr("sys.memFlowv6")}</span><span className="mono">{fmtKB(fixed.flowv6)}</span></div>}
                {fixed.dedup > 0 && <div className="mem-fixed-row">
                  <span>{tr("sys.memDedup")}</span><span className="mono">{fmtKB(fixed.dedup)}</span></div>}
                {/* the MIPS tables are outside this total, so they are listed
                    for what they cost and not taken off it */}
                {fixed.tables > 0 && !fixed.tablesInOs &&
                  <p className="set-hint">{tr("sys.memBootmem")}</p>}
              </div>
              <p className="sys-note dim">{tr("sys.used")} {fmtKB(info.memUsed)} {tr("sys.of")} {fmtKB(info.memTotal)}</p>
            </> : (
              <p className="sys-note">{tr("sys.used")} {fmtKB(info.memUsed)} {tr("sys.of")} {fmtKB(info.memTotal)}</p>
            )}
          </section>

          {/* Disk */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("sys.disk")}</h3>
            <div className="sys-disks">
              {info.disks.map((d, i) => (
                <div className="sys-disk" key={i}>
                  <div className="sys-disk-head"><code>{d.mount}</code><span className="sys-disk-dev">{d.dev}</span><span className="sys-disk-pct">{d.pctText}</span></div>
                  <div className="sys-bar"><div className="sys-bar-fill" style={{ width: d.pct + "%" }} /></div>
                  <p className="sys-note">{fmtKB(d.avail)} {tr("sys.availShort")} / {fmtKB(d.total)}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Temperature */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("sys.temp")}</h3>
            {info.temps.length === 0
              ? <p className="sys-note dim">{tr("sys.noData")}</p>
              : <div className="sys-temp-list">
                  {info.temps.map(([k, v]) => {
                    const num = parseFloat(String(v));
                    const hot = !isNaN(num) && num >= 70;
                    return <div className="sys-temp-row" key={k}><span className="sys-temp-k">{k}</span><span className={"sys-temp-v" + (hot ? " tf-bad" : "")}>{String(v)}</span></div>;
                  })}
                </div>}
          </section>

          {/* Fans + Power */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("sys.fan")} · {tr("sys.power")}</h3>
            {info.fans.length === 0 && info.psus.length === 0
              ? <p className="sys-note dim">{tr("sys.noData")}</p>
              : <>
                  {info.fans.map((f, i) => {
                    const fault = f.Fault === true;
                    return (
                      <div className="sys-hw-row" key={"f" + i}>
                        <span className="sys-hw-name">{tr("sys.fan")} {f.Index ?? i + 1}{f.Rear != null && <em> · {f.Rear ? tr("sys.rear") : tr("sys.front")}</em>}</span>
                        {f.Speed != null && <span className="sys-hw-val mono">{f.Speed} {tr("sys.fanRpm")}</span>}
                        <span className={"sys-hw-badge " + (fault ? "bad" : "ok")}>{fault ? tr("sys.fault") : tr("sys.ok")}</span>
                      </div>
                    );
                  })}
                  {info.psus.map((p, i) => {
                    const present = p.Present === true, powered = p.Powered === true;
                    const state = !present ? "absent" : powered ? "ok" : "off";
                    return (
                      <div className="sys-hw-row" key={"p" + i}>
                        <span className="sys-hw-name">{tr("sys.power")} {p.Index ?? i + 1}</span>
                        <span className={"sys-hw-badge " + (state === "ok" ? "ok" : state === "absent" ? "dim" : "bad")}>
                          {state === "ok" ? tr("sys.powered") : state === "absent" ? tr("sys.absent") : tr("sys.psuOff")}</span>
                      </div>
                    );
                  })}
                </>}
          </section>
        </div>

        {/* Processes */}
        <section className="sys-card wide">
          <h3 className="sys-card-title">{tr("sys.processes")} <span className="sys-card-metric">{info.procs.length}</span></h3>
          <table className="sys-proc-table">
            <thead><tr>
              <th>{tr("sys.proc.name")}</th><th>{tr("sys.proc.pid")}</th><th>{tr("sys.proc.core")}</th><th>{tr("sys.proc.cpu")}</th><th>{tr("sys.proc.rss")}</th><th>{tr("sys.proc.state")}</th>
            </tr></thead>
            <tbody>
              {info.procs.map((p, i) => (
                <tr key={i}>
                  <td className="sys-proc-name">{p.name}</td>
                  <td className="mono">{p.pid}</td>
                  <td className="mono">{p.core}</td>
                  <td><div className="sys-proc-cpu"><div className="sys-bar mini"><div className="sys-bar-fill" style={{ width: Math.min(100, p.cpu) + "%" }} /></div><span>{p.cpu.toFixed(1)}</span></div></td>
                  <td className="mono">{p.rss}</td>
                  <td><span className={"sys-state s-" + p.state}>{p.state}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>}
    </div>
  );
}

/* ============================================================
   Settings tab — device config (management IP + raw XML)
   ============================================================ */
/* Which interfaces an exporter covers. A dropdown rather than a row of checkboxes:
   the list can be long, and it keeps each target compact. */
/* One mapping table: a row per pair, the same shape whichever way round the
   two sides are named. Rows are added and removed here and only turn into
   add/delete when the card is applied. */
function SwitchMapping({ rows, tr, left, right, leftKey, rightKey, placeholders, problems, onPatch, onAdd, onDrop }) {
  return (
    <div className="sw-map">
      <div className="sw-map-head">
        <span>{left}</span><span>{right}</span><span />
      </div>
      {(rows ?? []).length === 0 && <p className="sys-note dim">{tr("set.swNoRows")}</p>}
      {(rows ?? []).map((m, row) => {
        const mine = (problems ?? []).filter((x) => x.row === row);
        return (
          <div className={"sw-map-row" + (mine.length ? " bad" : "")} key={row}>
            <input value={m[leftKey] ?? ""} placeholder={placeholders[0]} spellCheck="false"
              onChange={(e) => onPatch(row, { [leftKey]: e.target.value.trim() })} />
            <input value={m[rightKey] ?? ""} placeholder={placeholders[1]} spellCheck="false"
              onChange={(e) => onPatch(row, { [rightKey]: e.target.value.trim() })} />
            <button className="icon-btn" aria-label={tr("common.delete")} onClick={() => onDrop(row)}>✕</button>
            {mine.length > 0 && <p className="set-hint err">{tr("set.swErr." + mine[0].kind)}</p>}
          </div>
        );
      })}
      <button className="copy-btn sw-add" onClick={onAdd}>{tr("set.swAddRow")}</button>
    </div>
  );
}

function InterfacePicker({ value, ports, onChange, tr, hideBulk = false, descs = {} }) {
  const [open, setOpen] = React.useState(false);
  // "all" is a distinct value from "nothing chosen" — an empty string must not
  // fall back to all, or clearing the selection would tick every box instead.
  const isAll = String(value ?? "").trim().toLowerCase() === "all";
  const chosen = interfacesToList(value, ports);
  const toggle = (p) => onChange(listToInterfaces(
    chosen.includes(p) ? chosen.filter((x) => x !== p) : [...chosen, p], ports));
  // A <div>, not a <label>: a label forwards clicks anywhere inside it to its
  // control, which swallowed the scrim and the Select all / Clear buttons.
  return (
    <div className="ml iface-pick"><span>{tr("set.lgInterfaces")}</span>
      <button type="button" className="iface-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="mono">{isAll ? tr("set.lgAllInterfaces") : (chosen.join(",") || tr("set.lgNoInterfaces"))}</span>
        <span className="iface-caret" aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          <div className="iface-scrim" onClick={() => setOpen(false)} />
          <div className="iface-menu">
            {!hideBulk && (
              <div className="iface-menu-head">
                <button type="button" onClick={() => onChange("all")}>{tr("set.lgSelectAll")}</button>
                <button type="button" onClick={() => onChange("")}>{tr("set.lgSelectNone")}</button>
              </div>
            )}
            {ports.map((p) => (
              <label className="iface-opt" key={p}>
                <input type="checkbox" checked={chosen.includes(p)} onChange={() => toggle(p)} />
                <span className="mono">{p}</span>
                {/* a dozen ports named P0..P11 are told apart by what the
                    operator called them, so the name goes in the list */}
                {descs[p] && <span className="iface-desc">{descs[p]}</span>}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* One collector target. Every exporter shares this shape — address, port, which
   interfaces to cover and an optional filter — so they share one editor. */
function LogTarget({ target, onPatch, onRemove, tr, extra, dataPorts = [], portDescs = {}, filterIds = [], hideScope = false }) {
  return (
    <div className="hb-target">
      <div className="hb-target-head">
        <span className="log-target-name mono">{target.dip || tr("set.lgNoCollector")}</span>
        <button className="del" onClick={onRemove}>{tr("common.delete")}</button>
      </div>
      <div className="set-grid">
        <label className="ml"><span>{tr("set.lgCollector")}</span>
          <input value={target.dip} placeholder="192.168.1.10"
            onChange={(e) => onPatch({ dip: e.target.value })} /></label>
        <label className="ml" style={{ flex: "0 1 120px" }}><span>{tr("set.bkPort")}</span>
          <input type="number" min="1" max="65535" value={target.dport}
            onChange={(e) => onPatch({ dport: Number(e.target.value) || 0 })} /></label>
        {!hideScope && (
          <label className="ml"><span>{tr("set.lgFilter")}</span>
            <select value={target.filter} onChange={(e) => onPatch({ filter: e.target.value })}>
              <option value="">{tr("set.lgAllTraffic")}</option>
              {filterIds.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select></label>
        )}
      </div>
      {!hideScope && <InterfacePicker value={target.interfaces} ports={dataPorts} descs={portDescs} tr={tr}
        onChange={(v) => onPatch({ interfaces: v })} />}
      {extra}
    </div>
  );
}

/* A file chooser that shows what's selected and warns if the name doesn't match
   what the device expects — picking the wrong archive is an easy mistake. */
function FilePick({ accept, file, onPick, tr, hint }) {
  const ref = React.useRef(null);
  const wrong = file && hint && file.name !== hint;
  return (
    <div className="file-pick">
      <input ref={ref} type="file" accept={accept} style={{ display: "none" }}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
      <button className="copy-btn" onClick={() => ref.current?.click()}>{tr("set.chooseFile")}</button>
      <span className="file-name mono">{file ? file.name : tr("set.noFile")}</span>
      {file && <span className="file-size mono">{fmtBytes(file.size)}</span>}
      {wrong && <span className="file-warn">{tr("set.fileNameHint")} {hint}</span>}
    </div>
  );
}

/* An index of the cards on the settings section you are looking at.

   Sections run to seven cards, and the one you came for is usually below the
   fold. Rather than tag every card in the JSX with an id, read the headings
   back out of the rendered page -- they are the same strings the chips need,
   and no card has to remember to register itself. */
function CardJump({ rootRef, section }) {
  const [titles, setTitles] = React.useState([]);
  const stripRef = React.useRef(null);
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const heads = () => [...root.querySelectorAll(".sys-card > .sys-card-title, .set-card > .set-card-head")];
    const read = () => {
      const next = heads().map((n) => {
        const h = n.querySelector("h3") ?? n;
        // the heading carries trimmings -- "M0 role: management", a metric --
        // and the chip wants the name on its own
        const extra = h.querySelector(".set-role, .sys-card-metric");
        return (extra ? h.textContent.replace(extra.textContent, "") : h.textContent).trim();
      });
      // bail when nothing moved, or the observer below re-fires on our own render
      setTitles((prev) => prev.length === next.length && prev.every((x, i) => x === next[i]) ? prev : next);
    };
    read();
    const mo = new MutationObserver((recs) => {
      if (recs.every((r) => stripRef.current?.contains(r.target))) return;
      read();
    });
    // characterData too: switching language rewrites each heading's text node in
    // place, which emits no childList records at all, and the chips would keep
    // the old language forever
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [rootRef, section]);

  /* The strip wraps to more rows as the window narrows, so the offset a jump has
     to clear is not a constant. Publish the measured height for the CSS. */
  React.useEffect(() => {
    // measure the whole sticky block (page header + chips), since that is what
    // a jumped-to card has to clear
    const strip = stripRef.current?.closest(".set-sticky") ?? stripRef.current;
    const root = rootRef.current;
    if (!strip || !root) return;
    const publish = () => root.style.setProperty("--cj-h", strip.offsetHeight + "px");
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(strip);
    return () => { ro.disconnect(); root.style.removeProperty("--cj-h"); };
  }, [rootRef, titles.length]);

  if (titles.length < 3) return null;      // a short section indexes itself
  const jump = (i) => {
    const head = [...(rootRef.current?.querySelectorAll(".sys-card > .sys-card-title, .set-card > .set-card-head") ?? [])][i];
    const card = head?.closest(".sys-card, .set-card");
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    card.classList.remove("jump-hit");
    void card.offsetWidth;                 // restart the animation on a repeat click
    card.classList.add("jump-hit");
  };
  return (
    <div className="card-jump" ref={stripRef}>
      {titles.map((title, i) => (
        <button key={title + i} className="cj-chip" onClick={() => jump(i)}>{title}</button>
      ))}
    </div>
  );
}

/* A VPort problem in words. */
function vportProblemText(p, tr) {
  if (!p) return "";
  if (p.kind === "noName") return tr("set.vpErrNoName");
  if (p.kind === "badName") return tr("set.vpErrBadName");
  if (p.kind === "duplicate") return `${tr("set.vpErrDup")} ${p.name}`;
  if (p.kind === "noPorts") return tr("set.vpErrNoPorts");
  if (p.kind === "unknownPort") return `${tr("set.sdwanUnknownPort")} ${p.port}`;
  if (p.kind === "noVlan") return tr("set.vpErrNoVlan");
  if (p.kind === "badVlan") return tr("set.vpErrVlan");
  return "";
}

/* Crash debugging: core dumps switched on for the running processes (prlimit
   reaches them without a restart), the dumps listed for download, and the data
   plane restartable in place -- the remedy at a customer site used to be a
   reboot, which also destroyed the evidence. */
function DebugCard({ tr, onReboot }) {
  const [st, setSt] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [err, setErr] = React.useState("");
  const [ask, setAsk] = React.useState(null);   // "restart" | "reboot" | {del: name}
  const [copied, setCopied] = React.useState(false);
  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_debug_status", { credentials: "include" });
      if (res.ok) { setSt(await res.json()); setErr(""); }
    } catch { /* next poll */ }
  }, []);
  React.useEffect(() => { load(); return everySeen(load, 5000); }, [load]);
  const call = async (url, tag) => {
    setBusy(tag); setErr("");
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
    } catch (e) { setErr(String(e.message || e)); }
    finally { setBusy(""); load(); }
  };
  const alive = st?.grism_alive;
  return (
    <section className="sys-card">
      <h3 className="sys-card-title">{tr("dbg.title")}</h3>
      <p className="set-hint">{tr("dbg.note")}</p>
      {st === null ? <p className="sys-note dim">{tr("set.loading")}</p> : <>
        <div className="dbg-status">
          <span className={"dbg-dot" + (alive ? " up" : " down")} aria-hidden="true" />
          <span>{alive ? tr("dbg.grismUp") : tr("dbg.grismDown")}</span>
          {/* the process count says a partial death out loud: some cores gone, RPC still answering */}
          {st.grism_pids > 0 && <span className="dim"> · {tr("dbg.procs").replace("{n}", String(st.grism_pids))}</span>}
          {/* On MIPS a second start in the same boot wedges during init, so the
              recovery there is a reboot -- the back end says which. Restarting
              reloads the whole data plane; while grism is down there is
              nothing left to protect, so no confirmation on that side. */}
          {st.restart_supported === false
            ? <button className={alive ? "copy-btn" : "sys-refresh"} disabled={!!busy}
                onClick={() => setAsk("reboot")}>{tr("dbg.reboot")}</button>
            : alive
            ? <button className="copy-btn" disabled={!!busy} onClick={() => setAsk("restart")}>{tr("dbg.restart")}</button>
            : <button className="sys-refresh" disabled={!!busy} onClick={() => call("/grism/task/restart_grism", "restart")}>
                {busy === "restart" ? tr("dbg.restarting") : tr("dbg.restart")}</button>}
        </div>
        {/* Everything a crash report needs in one line: a core dump cannot be
            symbolized without the exact revision it came from, and asking for
            it afterwards is one more round-trip with a site that is already
            having a bad day. */}
        {(st.version || st.revision) && (
          <p className="dbg-ident mono">
            {st.model && <>{st.model} · </>}{st.version}
            {st.revision && <> · <span title={st.revision}>{st.revision.slice(0, 12)}</span></>}
            <button className="copy-btn" onClick={() => {
              const txt = `model=${st.model} version=${st.version} revision=${st.revision}`
                + (st.cores?.length ? ` cores=${st.cores.map((c) => c.name).join(",")}` : "");
              navigator.clipboard?.writeText(txt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
            }}>{copied ? tr("ex.copied") : tr("dbg.copyIdent")}</button>
          </p>
        )}
        <label className="set-check">
          <input type="checkbox" checked={!!st.debug_core} disabled={!!busy}
            onChange={(e) => call("/grism/task/set_debug_core?enable=" + (e.target.checked ? "1" : "0"), "toggle")} />
          <span>{tr("dbg.coreOn")}</span>
        </label>
        <p className="set-hint dim">{tr("dbg.coreHint")}</p>
        {(st.cores ?? []).length > 0 && (
          <p className="set-hint">
            {tr("dbg.manifestHint")}{" "}
            <a className="copy-btn" href={apiUrl("/grism/task/get_core_file?name=MANIFEST.txt")} download>{"MANIFEST.txt"}</a>
          </p>
        )}
        {(st.cores ?? []).length > 0 && (
          <table className="acct-table">
            <thead><tr><th>{tr("dbg.coreFile")}</th><th>{tr("xf.size")}</th><th>{tr("dbg.when")}</th><th /></tr></thead>
            <tbody>
              {st.cores.map((c) => (
                <tr key={c.name}>
                  <td className="mono">{c.name}</td>
                  <td className="mono">{fmtBytes(c.size)}</td>
                  <td>{new Date(c.mtime * 1000).toLocaleString()}</td>
                  <td className="acct-act">
                    <a className="copy-btn" href={apiUrl("/grism/task/get_core_file?name=" + encodeURIComponent(c.name))}
                      download>{tr("dbg.download")}</a>{" "}
                    <button className="del" disabled={!!busy} onClick={() => setAsk({ del: c.name })}>{tr("common.delete")}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {err && <p className="set-hint err">{err}</p>}
      </>}
      {ask && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsk(null)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{ask === "restart" ? tr("dbg.restartTitle")
              : ask === "reboot" ? tr("dbg.rebootTitle") : tr("dbg.delTitle")}</div>
            <p className="modal-body">{ask === "restart" ? tr("dbg.restartBody")
              : ask === "reboot" ? tr("dbg.rebootBody")
              : <>{tr("dbg.delBody")}<br /><code className="cap-del-name">{ask.del}</code></>}</p>
            <button className="opt drop" onClick={() => {
              const a = ask; setAsk(null);
              if (a === "restart") call("/grism/task/restart_grism", "restart");
              /* the settings tab owns the reboot machinery -- the held
                 screen, the countdown, the came-back watcher -- so the same
                 promise reads the same everywhere */
              else if (a === "reboot") onReboot();
              else call("/grism/task/del_core_file?name=" + encodeURIComponent(a.del), "del");
            }}>
              <span className="opt-name">{ask === "restart" ? tr("dbg.restart")
                : ask === "reboot" ? tr("dbg.reboot") : tr("common.delete")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAsk(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ===================== storages (Settings > System, 2.377.0) =====================
   The volumes captures and replays use: H1 the box's memory, H2 (and any
   other entry of the configuration) a local disk or a network share, mounted
   at boot. The 6.5 console had this page; the Studio had none. A storage
   that stays enabled is mounted at once and the engine reloads; one switched
   on or off needs the engine started again (an engine restart on arm64, a
   reboot on MIPS) -- storageApplyKind(). pywww before 1.50.44 / 1.48.50 has
   no test_storage / mount_storage: there the settings are saved and the box
   restarted, the 6.5 console's way. */
const STG_KINDS = ["nfs4", "ext4", "xfs", "vfat", "tmpfs", "other"];
function stgDraftOf(row, fwVersion, ifaces) {
  const known = STG_KINDS.includes(row.type) && row.type !== "other";
  const blank = !row.dev && !row.type;
  const kind = blank ? "nfs4" : (known ? row.type : (row.type === "nfs" ? "nfs4" : "other"));
  const p = nfsDevParts(row.dev);
  const vers = mountOptGet(row.options, "vers") || defaultNfsVers(fwVersion);
  return {
    name: row.name, enable: blank ? true : row.enable, kind,
    type: kind === "other" || row.type === "nfs" ? row.type : "", dev: row.dev, options: row.options,
    server: p.server, path: p.path || (blank ? "/srv/grism-capture" : ""), vers,
    client: mountOptGet(row.options, "clientaddr") ?? pickClientAddr(p.server, ifaces),
  };
}
const stgTypeOf = (d) => (d.kind === "other" ? d.type.trim() : (d.kind === "nfs4" && d.type === "nfs" ? "nfs" : d.kind));
function StorageCard({ tr, lang, fwVersion, ifaces, getConfig, onSaveReboot }) {
  const [rows, setRows] = React.useState(null);
  const [edit, setEdit] = React.useState(null);     // the draft of the storage being edited
  const [test, setTest] = React.useState(null);     // {busy} | {result} | {error}
  const [msg, setMsg] = React.useState(null);       // {ok, text}
  const [busy, setBusy] = React.useState("");       // "apply" | "save" | ""
  const [ask, setAsk] = React.useState(null);       // "apply" | "save"
  const [old, setOld] = React.useState(false);      // the device's pywww has no test/mount calls
  const mgmt = React.useMemo(() => (ifaces ?? []).map((f) => ({ ip: f.fields?.ip, netmask: f.fields?.netmask, enable: f.fields?.enable })), [ifaces]);
  const load = React.useCallback(async () => {
    try {
      const r = await fetch("/grism/task/get_storages", { credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const list = parseStorageRows(await r.json());
      if (list.some((x) => !x.dir && !x.sub)) {        // an older pywww says no dir; the configuration has it
        try {
          const cfg = await getConfig(true);
          for (const x of list) if (!x.dir) x.dir = (cfg?.storages ?? []).find((c) => c.name === x.name)?.dir ?? "";
        } catch { /* shown without */ }
      }
      setRows(list);
    } catch (e) { warnFetch("storages", e); setRows((o) => o ?? []); }
  }, [getConfig]);
  React.useEffect(() => { load(); }, [load]);
  const base = edit ? rows?.find((x) => x.name === edit.name) : null;
  const draftType = edit ? stgTypeOf(edit) : "";
  const want = edit ? { name: edit.name, enable: edit.enable, type: draftType, dev: edit.dev.trim(), options: edit.options.trim() } : null;
  const problems = want ? storageProblems(want, fwVersion) : [];
  const testProblems = want ? storageProblems({ ...want, enable: true }, fwVersion) : [];
  const changed = !!(want && base && (want.enable !== base.enable || want.type !== base.type || want.dev !== base.dev || want.options !== base.options));
  // an older pywww cannot mount: the settings are saved and the box restarted, the 6.5 console's way
  const kind = want && base ? (old ? "reboot" : storageApplyKind(base, want, fwVersion)) : "reload";
  const isNfs = edit && edit.kind === "nfs4";
  /* An output of the running configuration writes to it: the engine would
     refuse the whole configuration with the storage off. */
  const offInUse = !!(want && base && base.enable && !want.enable && (base.usedBy ?? []).length);

  /* The NFS fields write into dev and into options' own keys, leaving
     whatever else was typed into options where it was. */
  const setNfs = (patch) => setEdit((d) => {
    const n = { ...d, ...patch };
    if ("server" in patch || "path" in patch) n.dev = n.server || n.path ? `${n.server}:${n.path}` : "";
    if ("server" in patch && !d.client && n.server) n.client = pickClientAddr(n.server, mgmt);
    let o = n.options;
    if (!o.trim() && n.server) o = nfsDefaultOptions({ vers: n.vers, server: n.server, client: n.client });
    else {
      if ("server" in patch) o = mountOptSet(o, "addr", n.server);
      if ("vers" in patch) o = mountOptSet(o, "vers", n.vers);
      if ("client" in patch || ("server" in patch && n.client !== d.client)) o = mountOptSet(o, "clientaddr", n.client);
    }
    n.options = o;
    return n;
  });
  const setKind = (k) => setEdit((d) => {
    const n = { ...d, kind: k, type: k === "other" ? d.type : "" };
    if (k === "nfs4" && !nfsDevParts(d.dev).server) { n.dev = ""; n.options = ""; n.server = ""; n.path = "/srv/grism-capture"; }
    if (k === "tmpfs") { n.dev = "tmpfs"; if (!/size=/.test(d.options)) n.options = "size=512m"; }
    if (d.kind === "nfs4" && k !== "nfs4") { n.dev = ""; n.options = ""; }
    return n;
  });

  const runTest = async () => {
    setTest({ busy: true });
    try {
      const r = await fetch("/grism/task/test_storage", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: want.type, dev: want.dev, options: want.options }) });
      if (r.status === 404) { setOld(true); setTest({ error: tr("stg.oldPywww") }); return; }
      if (!r.ok) { setTest({ error: deviceMsg((await r.text()).trim() || "HTTP " + r.status, lang) }); return; }
      setTest({ result: await r.json() });
    } catch (e) { setTest({ error: String(e.message || e) }); }
  };
  const saveOnly = async () => {
    setBusy("save"); setMsg(null);
    try {
      const body = new URLSearchParams(); body.set("data", buildStorageConfigSet(want, base));
      const r = await fetch("/grism/task/submit_config", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!r.ok) throw new Error((await r.text()).trim() || "HTTP " + r.status);
      setMsg({ ok: true, text: tr("stg.saved").replace("{name}", want.name) }); setEdit(null); setTest(null);
      setTimeout(load, 3000);
    } catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
    finally { setBusy(""); }
  };
  const applyNow = async () => {
    if (kind === "reboot") { onSaveReboot(buildStorageConfigSet(want, base)); return; }
    setBusy("apply"); setMsg(null);
    try {
      const r = await fetch("/grism/task/mount_storage", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(want) });
      if (r.status === 404) { setOld(true); setMsg({ ok: false, text: tr("stg.oldPywww") }); return; }
      const ct = r.headers.get("content-type") || "";
      const a = ct.includes("json") ? await r.json() : { ok: false, error: (await r.text()).trim() || "HTTP " + r.status };
      if (!r.ok && !a.error) a.error = "HTTP " + r.status;
      if (!a.ok) {
        setMsg({ ok: false, text: (a.busy ? tr("stg.busy") + " " : "") + (a.error ? deviceMsg(a.error, lang) : "")
          + (a.restored ? " " + tr("stg.restored") : "") });
        return;
      }
      let text = want.enable
        ? tr("stg.mounted").replace("{name}", want.name).replace("{free}", a.free_kb ? formatFileSize(a.free_kb * 1024) : "—")
        : tr("stg.unmounted").replace("{name}", want.name);
      // pywww restarts the engine itself when a storage was switched on or off (arm64)
      if (a.engine === "restarted") text += " " + tr("stg.engineRestarted");
      else if (a.engine === "restart_failed") text += " " + tr("stg.engineRestartFailed") + (a.error ? " " + deviceMsg(a.error, lang) : "");
      else text += " " + tr("stg.reloaded");
      setMsg({ ok: a.engine !== "restart_failed", text }); setEdit(null); setTest(null);
      setTimeout(load, 2500);
    } catch (e) { setMsg({ ok: false, text: String(e.message || e) }); }
    finally { setBusy(""); }
  };

  const status = (x) => {
    if (x.sub) return <span className="stg-st on">{tr("stg.stMounted")}</span>;
    if (!x.enable) return <span className="stg-st off">{tr("stg.stOff")}</span>;
    if (x.silent) return <span className="stg-st warn" title={tr("stg.stSilentHint")}>{tr("stg.stSilent")}</span>;
    if (x.mounted === true) return <span className="stg-st on">{tr("stg.stMounted")}</span>;
    if (x.mounted === null) return <span className="stg-st">—</span>;
    if (/^unmounted-/.test(x.source)) return <span className="stg-st warn" title={tr("stg.stPlaceholderHint")}>{tr("stg.stPlaceholder")}</span>;
    return <span className="stg-st warn" title={x.source ? tr("stg.stOtherHint").replace("{src}", x.source) : tr("stg.stNotHint")}>{x.source ? tr("stg.stOther") : tr("stg.stNot")}</span>;
  };
  const applyLabel = kind === "reboot" ? tr("stg.applyReboot") : kind === "restart" ? tr("stg.applyRestart") : tr("stg.applyNow");
  const res = test?.result;
  return (
    <section className="sys-card" id="sec-storage">
      <h3 className="sys-card-title">{tr("stg.title")}</h3>
      <p className="set-hint">{tr("stg.note")}</p>
      {rows === null ? <p className="sys-note dim">{tr("set.loading")}</p> : rows.length === 0 ? <p className="sys-note dim">{tr("stg.none")}</p> : (
        <div className="tf-table-wrap">
          <table className="tf-table stg-table">
            <thead><tr><th>{tr("stg.name")}</th><th>{tr("stg.state")}</th><th>{tr("stg.dev")}</th><th>{tr("stg.type")}</th><th>{tr("stg.options")}</th><th className="tf-num">{tr("stg.space")}</th><th /></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.name} className={edit?.name === x.name ? "editing" : ""}>
                  <td className="mono">{x.name}</td>
                  <td>{status(x)}</td>
                  <td className="mono stg-cell" title={x.dev}>{x.dev || "—"}</td>
                  <td className="mono">{x.type || "—"}</td>
                  <td className="mono stg-cell" title={x.options}>{x.options || "—"}</td>
                  <td className="tf-num">{(x.mounted || x.sub) && x.total ? `${formatFileSize(x.used * 1024)} / ${formatFileSize(x.total * 1024)}` : "—"}</td>
                  <td>{x.editable
                    ? <button className="copy-btn stg-edit" disabled={!!busy} onClick={() => { setEdit(stgDraftOf(x, fwVersion, mgmt)); setTest(null); setMsg(null); load(); }}>{tr("stg.edit")}</button>
                    : <span className="nf-faint" title={x.sub ? tr("stg.subHint") : tr("stg.h1Hint")}>{x.sub ? tr("stg.sub") : tr("stg.h1")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {msg && <p className={"set-hint" + (msg.ok ? " ok" : " err")}>{msg.text}</p>}
      {edit && base && (
        <div className="mgmt-row stg-form">
          <div className="mgmt-head">
            <span className="mgmt-name">{tr("stg.editing").replace("{name}", edit.name)}</span>
            <span className="set-role mono">{base.dir}</span>
            <label className="set-enable"><input type="checkbox" checked={edit.enable}
              onChange={(e) => setEdit((d) => ({ ...d, enable: e.target.checked }))} /> {tr("set.enabled")}</label>
          </div>
          <div className="set-grid">
            <label className="set-field"><span>{tr("stg.kind")}</span>
              <select value={edit.kind} onChange={(e) => setKind(e.target.value)}>
                {STG_KINDS.map((k) => <option key={k} value={k}>{tr("stg.kind." + k)}</option>)}
              </select></label>
            {edit.kind === "other" && (
              <label className="set-field"><span>{tr("stg.type")}</span>
                <input className="mono" value={edit.type} placeholder="exfat" onChange={(e) => setEdit((d) => ({ ...d, type: e.target.value }))} /></label>
            )}
            {isNfs ? (<>
              <label className="set-field"><span>{tr("stg.server")}</span>
                <input className="mono" value={edit.server} placeholder="192.168.1.56" onChange={(e) => setNfs({ server: e.target.value.trim() })} /></label>
              <label className="set-field"><span>{tr("stg.path")}</span>
                <input className="mono" value={edit.path} placeholder="/srv/grism-capture" onChange={(e) => setNfs({ path: e.target.value.trim() })} /></label>
              <label className="set-field"><span>{tr("stg.vers")}</span>
                <select value={edit.vers} onChange={(e) => setNfs({ vers: e.target.value })}>
                  {[...new Set([...nfsVersChoices(fwVersion), edit.vers])].map((v) => <option key={v} value={v}>NFS {v}</option>)}
                </select></label>
              <label className="set-field"><span>{tr("stg.client")}</span>
                <input className="mono" list="stg-client-ips" value={edit.client} onChange={(e) => setNfs({ client: e.target.value.trim() })} />
                <datalist id="stg-client-ips">{mgmt.filter((f) => f.ip).map((f) => <option key={f.ip} value={f.ip} />)}</datalist></label>
            </>) : edit.kind !== "tmpfs" && (
              <label className="set-field"><span>{tr("stg.dev")}</span>
                <input className="mono" value={edit.dev} placeholder="/dev/sda1" onChange={(e) => setEdit((d) => ({ ...d, dev: e.target.value }))} /></label>
            )}
          </div>
          <label className="set-field stg-opts"><span>{tr("stg.options")}</span>
            <input className="mono" value={edit.options} placeholder={isNfs ? "" : tr("common.optional")}
              onChange={(e) => setEdit((d) => ({ ...d, options: e.target.value }))} /></label>
          <p className="set-hint">{isNfs ? tr("stg.nfsHint") + (firmwareRestartsOnly(fwVersion) ? "" : " " + tr("stg.nfsMipsHint")) : edit.kind === "tmpfs" ? tr("stg.tmpfsHint") : tr("stg.diskHint")}</p>
          {problems.length > 0 && <p className="set-hint err">{problems.map((k) => tr(k)).join(";")}</p>}
          {offInUse && <p className="set-hint err">{tr("stg.inUse").replace("{name}", want.name).replace("{list}", base.usedBy.join("、"))}</p>}
          {test?.busy && <p className="set-hint">{tr("stg.testing")}</p>}
          {test?.error && <p className="set-hint err">{test.error}</p>}
          {res && (res.ok
            ? <p className="set-hint ok">{tr("stg.testOk").replace("{free}", formatFileSize(res.free_kb * 1024)).replace("{total}", formatFileSize(res.total_kb * 1024)).replace("{s}", String(res.seconds))}</p>
            : <p className="set-hint err">{tr("stg.testFail." + (res.stage === "write" ? "write" : "mount"))} {deviceMsg(res.error || "", lang)}</p>)}
          {res && (res.notes || []).length > 0 && <p className="set-hint">{res.notes.map((n) => deviceMsg(n, lang)).join(";")}</p>}
          <p className="set-hint">{tr("stg.apply." + kind)}</p>
          <div className="set-actions">
            {edit.kind !== "tmpfs" && !old && (
              <button className="copy-btn" disabled={!!busy || test?.busy || testProblems.length > 0 || !want.dev}
                onClick={runTest}>{test?.busy ? tr("stg.testing") : tr("stg.test")}</button>
            )}
            <button className="copy-btn" disabled={!!busy || !changed || problems.length > 0 || offInUse} onClick={() => setAsk("save")}>{tr("stg.saveOnly")}</button>
            <button className="sys-refresh" disabled={!!busy || problems.length > 0 || offInUse || (!changed && !(want.enable && base.mounted === false))}
              onClick={() => setAsk("apply")}>{busy === "apply" ? tr("set.submitting") : applyLabel}</button>
            <button className="copy-btn" disabled={!!busy} onClick={() => { setEdit(null); setTest(null); }}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
      {ask && want && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsk(null)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{ask === "save" ? tr("stg.askSaveTitle") : applyLabel + "?"}</div>
            <p className="modal-body mono">{want.enable ? `${want.name}: mount -t ${want.type}${want.options ? " -o " + want.options : ""} ${want.dev} ${base?.dir ?? ""}` : `${want.name}: ${tr("stg.askOff")}`}</p>
            <p className="modal-body">{ask === "save" ? tr("stg.askSaveBody") : tr("stg.ask." + kind)}</p>
            <button className="opt drop" onClick={() => { const k = ask; setAsk(null); if (k === "save") saveOnly(); else applyNow(); }}>{ask === "save" ? tr("stg.saveOnly") : applyLabel}</button>
            <button className="opt" onClick={() => setAsk(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function SettingsTab({ loggedIn, readOnly: roProp = false, priv = null, t, lang = "en", portOptions = DEFAULT_PORTS, filterIds = [], onSignedOut, onUseTemplate, onDeviceChanged, docFile = MAIN_RUN_FILE }) {
  const tr = t || ((k) => k);
  /* What this account may do here. Below config the page is the one card
     everyone gets, changing their own password -- an operator's work is on
     the other tabs. Only an administrator sees accounts, the sign-in servers,
     management access, backup and restore, and firmware. */
  const level = privLevel(priv);
  const isAdmin = level >= PRIV.ADMIN;
  const readOnly = roProp || level < PRIV.CONFIG;
  const [raw, setRaw] = React.useState("");
  const [ifaces, setIfaces] = React.useState([]);
  const [xt, setXt] = React.useState([]);              // Xtunnel interfaces (ifcfgs ft..), as edited
  const [xtBase, setXtBase] = React.useState([]);      // and as the device holds them
  const [state, setState] = React.useState("idle");     // idle | loading | ok | error
  const [errMsg, setErrMsg] = React.useState("");
  const [submit, setSubmit] = React.useState({ state: "idle", msg: "" }); // idle|sending|ok|error
  const [confirm, setConfirm] = React.useState(null);   // { kind:"ip", iface } | { kind:"xml" }
  const [section, setSection] = React.useState("system");  // system | ports | raw
  // interface (port) settings: values as the device reports them, plus the edits
  const [portsBase, setPortsBase] = React.useState(null);
  const [ports, setPorts] = React.useState(null);
  // system / packet-handling / services sections, each with an untouched baseline
  const [sysBase, setSysBase] = React.useState(null);
  const [sys, setSys] = React.useState(null);        // { timeServer, timeServer2, resolveNameServer, ... }
  const [zones, setZones] = React.useState([]);      // available timezone names
  const [zone, setZone] = React.useState("");
  const [zoneBase, setZoneBase] = React.useState("");
  const [svcBase, setSvcBase] = React.useState(null);
  const [svc, setSvc] = React.useState(null);
  // grism_syslogd's own settings (enable, port, filter id), and the ids of the filters the engine runs
  const [syslBase, setSyslBase] = React.useState(null);
  const [sysl, setSysl] = React.useState(null);
  const [syslFilters, setSyslFilters] = React.useState(null);
  const [community, setCommunity] = React.useState("");
  /* SNMPv3 users (pywww 1.50.31 / 1.48.36): v3 is what the device answered,
     v3Users the rows being edited. A row's password fields are empty unless
     something is typed -- the device never hands a password out. */
  const [v3, setV3] = React.useState(null);
  const [v3Users, setV3Users] = React.useState([]);
  const [v3State, setV3State] = React.useState({ state: "idle", msg: "" });
  const loadV3 = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/get_snmp_v3_users", { credentials: "include" });
      // 404: a device whose pywww predates the call -- the card just leaves the table out
      if (!res.ok) { setV3(res.status === 404 ? { unavailable: true } : null); return; }
      const p = parseSnmpV3(await res.json());
      setV3(p); setV3Users(p.users);
    } catch (e) { warnFetch("SNMPv3 users", e); setV3(null); }
  }, []);
  const saveV3 = async () => {
    setV3State({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/set_snmp_v3_users", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildSnmpV3Body(v3Users)) });
      // the device says which row and why in a line of text
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      const p = parseSnmpV3({ ...(await res.json()), max: v3?.max, min_password: v3?.minPassword,
        auth_protocols: v3?.authProtocols, priv_protocols: v3?.privProtocols });
      setV3(p); setV3Users(p.users);
      setV3State({ state: "ok", msg: "" });
      setTimeout(() => setV3State({ state: "idle", msg: "" }), 2500);
    } catch (e) { setV3State({ state: "error", msg: String(e.message || e) }); }
  };
  /* Management access: the allow list pywww enforces with iptables. mgmt is
     what the device answered (null before), mgmtText what is being typed. */
  const [mgmt, setMgmt] = React.useState(null);
  const [mgmtText, setMgmtText] = React.useState("");
  const [mgmtState, setMgmtState] = React.useState({ state: "idle", msg: "" });
  const loadMgmt = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_mgmt_access", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const m = await res.json();
      setMgmt(m); setMgmtText((m.allow ?? []).join("\n"));
    } catch (e) { warnFetch("management access", e); setMgmt({ unavailable: true }); }
  }, []);
  const saveMgmt = async () => {
    setMgmtState({ state: "sending", msg: "" });
    try {
      const body = new URLSearchParams(); body.set("allow", parseAllowList(mgmtText).entries.join("\n"));
      const res = await fetch("/grism/task/set_mgmt_access", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      // the device says why in a line of text: not in the list, no iptables
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      const r = await res.json();
      setMgmt((m) => ({ ...m, allow: r.allow, rules: r.rules })); setMgmtText((r.allow ?? []).join("\n"));
      setMgmtState({ state: "ok", msg: "" });
      setTimeout(() => setMgmtState({ state: "idle", msg: "" }), 2500);
    } catch (e) { setMgmtState({ state: "error", msg: String(e.message || e) }); }
  };
  /* Allow Local Login Hosts: addresses that sign in with the accounts on the
     box even while TACACS+ or RADIUS is on. ll is what the device answered
     (null before), llText what is being typed. */
  const [ll, setLl] = React.useState(null);
  const [llText, setLlText] = React.useState("");
  const [llState, setLlState] = React.useState({ state: "idle", msg: "" });
  const loadLocalLogin = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_local_login_hosts", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const v = await res.json();
      setLl(v); setLlText((v.hosts ?? []).join("\n"));
    } catch (e) { warnFetch("local login hosts", e); setLl({ unavailable: true }); }
  }, []);
  const saveLocalLogin = async () => {
    setLlState({ state: "sending", msg: "" });
    try {
      const body = new URLSearchParams(); body.set("hosts", parseAllowList(llText).entries.join("\n"));
      const res = await fetch("/grism/task/set_local_login_hosts", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      const r = await res.json();
      setLl((o) => ({ ...o, hosts: r.hosts })); setLlText((r.hosts ?? []).join("\n"));
      setLlState({ state: "ok", msg: "" });
      setTimeout(() => setLlState({ state: "idle", msg: "" }), 2500);
    } catch (e) { setLlState({ state: "error", msg: String(e.message || e) }); }
  };
  /* API tokens (agent.py): a bearer token in place of a sign-in for an
     automation. Made here, shown once, kept by pywww as a hash. */
  const [tokens, setTokens] = React.useState(null);
  const [tokNew, setTokNew] = React.useState({ name: "", priv: PRIV.OPERATOR, days: 0, hosts: "" });
  const [tokShown, setTokShown] = React.useState(null);
  const [tokState, setTokState] = React.useState({ state: "idle", msg: "" });
  const loadTokens = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_api_tokens", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setTokens({ list: (await res.json()).tokens ?? [] });
    } catch (e) { warnFetch("api tokens", e); setTokens({ unavailable: true }); }
  }, []);
  const createToken = async () => {
    setTokState({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/create_api_token", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tokNew.name.trim(), priv: tokNew.priv, expires_days: Number(tokNew.days) || 0,
          hosts: tokNew.hosts.split(",").map((h) => h.trim()).filter(Boolean) }) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      setTokShown(await res.json()); setTokNew({ name: "", priv: PRIV.OPERATOR, days: 0, hosts: "" });
      setTokState({ state: "idle", msg: "" }); loadTokens();
    } catch (e) { setTokState({ state: "error", msg: String(e.message || e) }); }
  };
  const deleteToken = async (name) => {
    try {
      const res = await fetch("/grism/task/delete_api_token", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      loadTokens();
    } catch (e) { setTokState({ state: "error", msg: String(e.message || e) }); }
  };
  /* Webhooks (events.py): where the device POSTs its events. The whole list
     is one setting with its own apply, like the trap targets. */
  const WH_KINDS = ["alert", "config", "engine", "auth"];
  const [wh, setWh] = React.useState(null);
  const [whBase, setWhBase] = React.useState([]);
  const [whState, setWhState] = React.useState({ state: "idle", msg: "" });
  const [whTest, setWhTest] = React.useState(null);
  const loadWebhooks = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_webhooks", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const list = (await res.json()).webhooks ?? [];
      setWh(list); setWhBase(list);
    } catch (e) { warnFetch("webhooks", e); setWh({ unavailable: true }); }
  }, []);
  const whProblem = (list) => (list ?? []).some((h) => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(h.name || "") || !/^https?:\/\/\S+$/.test(h.url || ""));
  const saveWebhooks = async () => {
    setWhState({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/set_webhooks", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ webhooks: wh }) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      const list = (await res.json()).webhooks ?? [];
      setWh(list); setWhBase(list); setWhState({ state: "ok", msg: "" });
      setTimeout(() => setWhState({ state: "idle", msg: "" }), 2500);
    } catch (e) { setWhState({ state: "error", msg: String(e.message || e) }); }
  };
  const testWebhook = async (name) => {
    setWhTest({ name, busy: true });
    try {
      const res = await fetch("/grism/task/test_webhook", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      const r = await res.json(); setWhTest({ name, ok: r.ok, error: r.error });
    } catch (e) { setWhTest({ name, ok: false, error: String(e.message || e) }); }
  };
  /* E-mail for the alerts: one SMTP server, its own apply and test, like the
     webhooks. A pywww before 1.50.49 / 1.48.56 has no such call (404). */
  const [mail, setMail] = React.useState(null);
  const [mailBase, setMailBase] = React.useState(null);
  const [mailState, setMailState] = React.useState({ state: "idle", msg: "" });
  const [mailTest, setMailTest] = React.useState(null);
  const loadAlertEmail = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_alert_email", { credentials: "include" });
      if (res.status === 404) { setMail({ unsupported: true }); return; }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const m = parseAlertEmail(await res.json(), lang);
      setMail(m); setMailBase(m);
    } catch (e) { warnFetch("alert e-mail", e); setMail({ unavailable: true }); }
  }, [lang]);
  const saveAlertEmail = async () => {
    setMailState({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/set_alert_email", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(alertEmailPayload(mail)) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 300) || "HTTP " + res.status);
      const m = parseAlertEmail(await res.json(), lang);
      setMail(m); setMailBase(m); setMailState({ state: "ok", msg: "" });
      setTimeout(() => setMailState({ state: "idle", msg: "" }), 2500);
    } catch (e) { setMailState({ state: "error", msg: deviceMsg(String(e.message || e), lang) }); }
  };
  const testAlertEmail = async () => {
    setMailTest({ busy: true });
    try {
      const res = await fetch("/grism/task/test_alert_email", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(alertEmailPayload(mail)) });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 300) || "HTTP " + res.status);
      const r = await res.json();
      setMailTest({ ok: r.ok, error: r.error ? deviceMsg(r.error, lang) : "", refused: r.refused ?? [] });
    } catch (e) { setMailTest({ ok: false, error: deviceMsg(String(e.message || e), lang) }); }
  };
  const [communityBase, setCommunityBase] = React.useState("");
  const [extras, setExtras] = React.useState(null);      // xmlrpc / backup service settings
  const [snmpCopied, setSnmpCopied] = React.useState(null);
  const [mibText, setMibText] = React.useState("");   // the device's MIB: which OID examples it answers
  const [extrasBase, setExtrasBase] = React.useState(null);
  const [hb, setHb] = React.useState(null);              // heartbeat settings
  const [hbBase, setHbBase] = React.useState(null);
  const [hbRows, setHbRows] = React.useState([]);   // status rows lined up with targets
  const [lg, setLg] = React.useState(null);        // NetFlow / syslog / DPI logging
  const [lgBase, setLgBase] = React.useState(null);
  /* Switch interfaces. Two shapes behind one section: the normal file, which
     the device hands over already parsed into rows, and the custom one, which
     is the cpss config text itself. Applying either restarts the switch. */
  const [swRows, setSwRows] = React.useState(null);
  const [swBase, setSwBase] = React.useState(null);
  const [swText, setSwText] = React.useState(null);
  const [swTextBase, setSwTextBase] = React.useState("");
  const [swErr, setSwErr] = React.useState("");
  // seconds left of the switch restart; the page is held while it counts down
  const [swWait, setSwWait] = React.useState(0);
  const [cpssSvc, setCpssSvc] = React.useState(null);   // systemctl show cpss
  const [gaInfo, setGaInfo] = React.useState(null);     // the mode with a GRISM-A: {supported, active, trunks, ...}; false = not offered
  const [gaOpen, setGaOpen] = React.useState(false);    // its form, chosen in the list and not applied yet
  const [gaEngine, setGaEngine] = React.useState(false);   // the packet engine is loading its configuration after it
  const [gaLeave, setGaLeave] = React.useState(null);   // what going back to the normal mode would do

  const [rawCfg, setRawCfg] = React.useState(null);   // for the port pickers
  /* Every list on this page that offers a port to pick carries what the
     operator called it: P0..P11 are told apart by nothing else. Derived here
     rather than threaded in as a prop, because the page already holds the
     config body the names come from. */
  const portDescs = React.useMemo(() => portDescriptions(rawCfg), [rawCfg]);
  // LAN bypass: only some models have the relays, so the section appears only
  // when the config says so. null = not read yet, true/false = the relay state.
  /* pair number -> true | false. A pair missing from the map is one the device
     would not report: some T12S units have no bypass board, and there is
     nothing to show or offer for those ports. */
  const [bypass, setBypass] = React.useState({});
  const [bypassBusy, setBypassBusy] = React.useState(0);
  const [bypassErr, setBypassErr] = React.useState("");
  /* The model decides whether this device has bypass relays at all, and the
     nav entry has to be right before any section is opened -- rawCfg is only
     filled once one of the sections that needs it has loaded. getConfig caches,
     so asking here costs nothing. */
  const [devModel, setDevModel] = React.useState("");
  /* <args><cpss> -- the board has a Marvell switch in front of the packet
     engine -- and which of its two config files it is running. */
  const [hasCpss, setHasCpss] = React.useState(false);
  const [switchMode, setSwitchMode] = React.useState("normal");
  const bypassHw = React.useMemo(() => bypassSupport(devModel), [devModel]);
  // port name -> the pair it is wired into, so the interfaces table can say so
  const bypassPairOf = React.useMemo(() => {
    const map = {};
    (bypassHw?.pairs ?? []).forEach((pair) => pair.ports.forEach((n) => { map[n] = pair.n; }));
    return map;
  }, [bypassHw]);

  const loadBypass = React.useCallback(async (hw) => {
    if (!hw) return;
    const next = {};
    for (const pair of hw.pairs) {
      try {
        const res = await fetch(bypassStatusUrl(hw.key, pair.n), { credentials: "include" });
        if (!res.ok) continue;                 // a unit built without the bypass board
        const state = parseBypassStatus(await res.text(), hw);
        if (state !== null) next[pair.n] = state;
      } catch { /* leave it out, same as a refusal */ }
    }
    setBypass(next);
  }, []);

  /* ---- T12S port speed (1G/10G, four ports per QLM) ------------------
     The mode lives in the U-Boot environment, so it only takes effect at the
     next boot and the device reboots itself right after accepting it. That is
     why this is a switch of its own rather than one of the staged port fields:
     those wait for Apply, this one takes the machine down. */
  const speedHw = React.useMemo(() => speedSwitch(devModel), [devModel]);
  const speeds = React.useMemo(() => groupSpeeds(rawCfg, speedHw), [rawCfg, speedHw]);
  const [spDraft, setSpDraft] = React.useState({});
  // Re-seed when the device's own speeds arrive or change, so the page that comes
  // back after the reboot shows what the device now reports, not the old draft.
  const spKey = JSON.stringify(speeds);
  React.useEffect(() => { setSpDraft(JSON.parse(spKey)); }, [spKey]);
  const spChanged = React.useMemo(
    () => (speedHw?.groups ?? []).filter((g) => speeds[g.name] && spDraft[g.name] &&
      spDraft[g.name] !== speeds[g.name]),
    [speeds, spDraft, speedHw]);

  /* All the changed groups go in one request: each one costs a reboot, and
     sending them one at a time would cost three. The endpoint leaves any group
     it is not told about alone. */
  /* The cage's mode: written into the boot firmware's settings by the device,
     which then reboots and comes back with the cage split that way and its
     ports renumbered. Held like a firmware update afterwards -- the page would
     otherwise show the old ports table as if nothing had happened. */
  const submitPortMode = async () => {
    const want = portModeTarget(portMode, pmPick, pmFec, tr("set.portModeFecNone"));
    if (!want || !want.changed) return;
    setSubmit({ state: "sending", msg: "" });
    let ok = false;
    try {
      const res = await fetch("/grism/task/set_port_mode", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: want.mode, fec: want.fec }) });
      ok = res.ok;
      if (!ok) setSubmit({ state: "error", msg: (await res.text()).trim() || ("HTTP " + res.status) });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
    if (!ok) return;
    setSubmit({ state: "idle", msg: "" });
    // a FEC change alone keeps the ports as they are; the device still restarts, the FEC being a boot-firmware setting too
    setWait({ title: tr("set.portModeApplying"), body: tr(want.mode === portMode.mode ? "set.portModeFecApplyingBody" : "set.portModeApplyingBody"), phase: "updating" });
  };

  const submitSpeed = async () => {
    if (!spChanged.length) return;
    setSubmit({ state: "sending", msg: "" });
    const body = new URLSearchParams();
    for (const g of spChanged) body.set(g.name, spDraft[g.name]);
    let ok = false;
    try {
      const res = await fetch(speedHw.url, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      ok = res.ok;
      if (!ok) setSubmit({ state: "error", msg: (await res.text()).trim() || ("HTTP " + res.status) });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
    if (!ok) return;
    setSubmit({ state: "idle", msg: "" });
    // Hold the page the way a firmware update does: the reboot follows within a
    // second, and a user left on a live-looking page would read the stale ports
    // table as the change having done nothing.
    setWait({ title: tr("set.speedApplying"), body: tr("set.speedApplyingBody"),
      phase: "updating", phaseKey: "set.spPhase." });
  };


  const setBypassMode = async (hw, pair, on) => {
    setBypassBusy(pair.n); setBypassErr("");
    try {
      const body = new URLSearchParams(); body.set("data", bypassValue(hw, on));
      const res = await fetch(bypassModeUrl(hw.key, pair.n), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error("HTTP " + res.status);
      // read it back rather than assuming: the relay is what matters, not the
      // request, and on a T12S the two can differ
      await loadBypass(hw);
    } catch (e) {
      setBypassErr(String(e.message || e));
    } finally { setBypassBusy(0); }
  };
  const [views, setViews] = React.useState(null);     // RADIUS / TACACS+ login
  const [alRules, setAlRules] = React.useState(null); // alert rules, as edited
  const [alBase, setAlBase] = React.useState(null);   // ... and as the device has them
  const [trapTargets, setTrapTargets] = React.useState([]);
  const [trapBase, setTrapBase] = React.useState([]);
  const [trapTest, setTrapTest] = React.useState(null); // { busy } | { results } | { error }
  // whether the service that sends the system traps is switched on; null unknown
  const [trapSvcOn, setTrapSvcOn] = React.useState(null);
  const [viewsBase, setViewsBase] = React.useState(null);
  const [fsList, setFsList] = React.useState(null);   // traffic service catalogue
  const [copied, setCopied] = React.useState(false);
  const [editingRaw, setEditingRaw] = React.useState(false);
  const [rawBase, setRawBase] = React.useState("");   // text as it was before editing
  // checked as you type, so a mistake is visible before you reach for a button
  // submit_config takes a <configSet>; a run.xml pasted in here is well-formed
  // and would otherwise have been sent to the device unchanged.
  const rawErr = React.useMemo(() => (raw.trim() ? rootElementError(raw, "configSet") : ""), [raw]);
  const [backupUrl, setBackupUrl] = React.useState("");
  const [restoreFile, setRestoreFile] = React.useState(null);
  const [fwFile, setFwFile] = React.useState(null);
  const [fw, setFw] = React.useState({ model: "", version: "", available: "", checked: false });
  const [dl, setDl] = React.useState(null);          // firmware download progress
  const [dlErr, setDlErr] = React.useState("");      // why it stopped, if it did
  const [fwChecking, setFwChecking] = React.useState(false);

  const load = React.useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch("/grism/task/get_config_xml", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const text = await res.text();
      let pretty = text; try { pretty = formatXml(text); } catch { /* keep raw if unbalanced */ }
      setRaw(pretty); setIfaces(parseMgmtIfaces(text)); setState("ok"); setErrMsg("");
      const x = parseXtunnelIfaces(text); setXt(x); setXtBase(x);
    } catch (e) { setState("error"); setErrMsg(String(e.message || e)); }
  }, []);
  React.useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);

  // Port settings need both sources: get_config holds the editable values, the
  // statistics feed holds the live link state. Keep an untouched copy so we can
  // tell what the user changed and submit only that.
  // Several sections read the same get_config body, and the effect below can fire
  // again while a load is still in flight. Share one request: callers awaiting the
  // same fetch get the same promise, and only an explicit refresh starts a new one.
  const cfgReq = React.useRef(null);
  const getConfig = React.useCallback((fresh = false) => {
    if (fresh || !cfgReq.current) {
      cfgReq.current = fetch("/grism/task/get_config", { credentials: "include" })
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .catch((e) => { cfgReq.current = null; throw e; });
    }
    return cfgReq.current;
  }, []);

  /* Where releases are fetched from. Staged like the other settings: it is two
     fields in <args>, and changing it is a configSet like any other. */
  const [upd, setUpd] = React.useState(null);
  const [updBase, setUpdBase] = React.useState(null);
  const loadUpdateServer = React.useCallback(async () => {
    try {
      const where = parseUpdateServer(await getConfig());
      setUpd(where); setUpdBase(where);
    } catch (e) { warnFetch("update server", e); }
  }, [getConfig]);
  React.useEffect(() => {
    if (loggedIn && section === "firmware" && !upd) loadUpdateServer();
  }, [loggedIn, section, upd, loadUpdateServer]);
  const updChanged = !!upd && !!updBase &&
    (upd.server !== updBase.server || upd.port !== updBase.port);
  const updProblem = upd ? updateServerProblem(upd) : "";

  /* Hardware addresses for the interface table. Read once per visit: they are
     burned into the port, not a live counter. */
  const [portMacs, setPortMacs] = React.useState({});
  React.useEffect(() => {
    if (!loggedIn || section !== "ports") return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/grism/task/get_port_mac", { credentials: "include" });
        if (res.ok && alive) setPortMacs(portMacMap(await res.json()));
      } catch { /* the column simply stays empty */ }
    })();
    return () => { alive = false; };
  }, [loggedIn, section]);

  const loadPorts = React.useCallback(async () => {
    try {
      const [cfg, statRes] = await Promise.all([
        getConfig(),
        fetch("/grism/task/get_statistics_json", { credentials: "include" }),
      ]);
      const stats = statRes.ok ? (await statRes.json()).statistics : [];
      const rows = mergePortStats(parseInterfacePorts(cfg), stats);
      setPortsBase(rows); setPorts(rows);
      setRawCfg(cfg);                       // the speed groups are read off the same body
    } catch (e) { warnFetch("interface settings", e); setPortsBase([]); setPorts([]); }
  }, []);
  React.useEffect(() => { if (loggedIn && section === "ports" && !ports) loadPorts(); }, [loggedIn, section, ports, loadPorts]);
  const [loopWord, setLoopWord] = React.useState(false);   // this engine needs the LOOP ports' description as it is
  React.useEffect(() => {
    if (!loggedIn || section !== "ports") return;
    fetch("/grism/task/get_service_versions", { credentials: "include" }).then((r) => (r.ok ? r.json() : null))
      .then((v) => setLoopWord(loopByDescription(v?.grism))).catch((e) => warnFetch("service versions", e));
  }, [loggedIn, section]);

  // System + packet-handling settings all come out of get_config's <args> and
  // <filters>; the timezone list and SNMP community have endpoints of their own.
  const SYS_ARGS = ["timeServer", "timeServer2", "resolveNameServer", "resolveNameServer2",
    "grel2CorrelationPort", "vxlanCorrelationPort", "encapsulationEncryptKeyTimeout",
    "deduplicationPorts", "s1apItemsClearIdleCron", "s1apItemsClearIdleMax", "nrCellIdentityBits"];
  const PKT_ARGS = ["deduplication", "ipFragmentCorrelation", "tcpSegmentDataReassemble", "quicInitialReassemble", "sctpDataChunkReconstruct", "tryRunXmltoGdp",
    "grel2Correlation", "vxlanCorrelation", "encapsulationEncrypt",
    "s1cCorrelation", "flowExtensionGtpTunnelhdr"];
  const TUNNELS = ["GTP", "GRE", "IPV4", "VXLAN", "MPLS_IN_UDP", "MPLS_IN_GRE", "L2MPLS_IN_UDP", "L2MPLS_IN_GRE"];
  const busy = React.useRef({});
  const loadSys = React.useCallback(async () => {
    if (busy.current.sys) return; busy.current.sys = true;
    try {
      const cfg = await getConfig();
      const a = cfg.args ?? {}, t = cfg.filters?.["in-tunnels"] ?? {};
      const shaped = { ...parseFlowArgs(cfg) };
      shaped.statisticsFlowService = a.statisticsFlowService ?? "";
      setFsList(parseFlowServices(shaped.statisticsFlowService));
      SYS_ARGS.forEach((k) => { shaped[k] = a[k] ?? ""; });
      PKT_ARGS.forEach((k) => { shaped[k] = a[k] === true; });
      TUNNELS.forEach((k) => { shaped["tun_" + k] = t[k] === true; });
      setSysBase(shaped); setSys(shaped);
    } catch (e) { warnFetch("system settings", e); setSysBase({}); setSys({}); }
    finally { busy.current.sys = false; }
  }, [getConfig]);
  const loadZones = React.useCallback(async () => {
    if (busy.current.zones) return; busy.current.zones = true;
    try {
      const res = await fetch("/grism/get_time_zone", { credentials: "include" });
      if (res.ok) {
        const payload = await res.json();
        setZones(parseTimezones(payload));
        // the entry flagged with 1 is the zone the device is currently using
        const cur = currentTimezone(payload);
        setZone(cur); setZoneBase(cur);
      }
    } catch (e) { warnFetch("timezone list", e); }
    finally { busy.current.zones = false; }
  }, []);
  const loadServices = React.useCallback(async () => {
    try {
      const cfg = await getConfig();
      const list = parseServices(cfg);
      setSvcBase(list); setSvc(list);
      const ex = parseServiceExtras(cfg);
      setExtrasBase(ex); setExtras(ex);
      const sd = parseSyslogd(cfg);
      setSyslBase(sd); setSysl(sd);
      if (sd) {
        // which filters the engine runs, so the card can say when the id names none of them
        try {
          const r = await fetch("/grism/task/get_filter_counter", { credentials: "include" });
          if (r.ok) setSyslFilters(((await r.json()).filter_counter ?? []).map((f) => Number(f.id)));
        } catch { setSyslFilters(null); }
      }
    } catch (e) { warnFetch("services", e); setSvcBase([]); setSvc([]); }
    try {
      const res = await fetch("/grism/get_snmp_read_community", { credentials: "include" });
      if (res.ok) { const v = (await res.text()).trim(); setCommunity(v); setCommunityBase(v); }
    } catch (e) { warnFetch("SNMP community", e); }
    fetchMib().then((m) => setMibText(m.text));
    if (!readOnly) loadV3();          // the v3 users are a config-level setting
    if (isAdmin) loadMgmt();          // the allow list is an administrator's
  }, [loadMgmt, loadV3, isAdmin, readOnly]);
  React.useEffect(() => {
    if (!loggedIn) return;
    if ((section === "system" || section === "packet") && !sys) loadSys();
    // Zones are their own endpoint and must not hang off `sys`: visiting the packet
    // page first loads `sys`, and the system page would then never fetch them.
    if (section === "system" && zones.length === 0) loadZones();
    if (section === "services" && !svc) loadServices();
  }, [loggedIn, section, sys, svc, zones.length, loadSys, loadZones, loadServices]);

  /* What each service says it is. grism answers over the RPC, so it is the
     running binary speaking; the rest are what the device can tell us. */
  const [svcVersions, setSvcVersions] = React.useState({});
  /* And whether it is actually running, which the configuration cannot say.
     Re-read on a timer: a service that dies while the page is open is exactly
     what someone on this page is looking for. */
  const [svcStatus, setSvcStatus] = React.useState({});
  const loadSvcStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_service_status", { credentials: "include" });
      if (res.ok) setSvcStatus(parseServiceStatus(await res.json()));
    } catch { /* the column says "unknown", which is the truth here */ }
  }, []);
  React.useEffect(() => {
    if (!loggedIn || section !== "services") return;
    loadSvcStatus();
    return everySeen(loadSvcStatus, 5000);
  }, [loggedIn, section, loadSvcStatus]);

  /* Replacing a component with an uploaded build. The web UI is the awkward
     one: the code doing the upload is the code being replaced, so the page has
     to be reloaded afterwards rather than carrying on. */
  const [upload, setUpload] = React.useState({ target: "grism-studio", file: null, state: "idle", msg: "" });
  const upTarget = COMPONENT_TARGETS.find((c) => c.id === upload.target);
  const uploadComponent = async () => {
    if (!upload.file) return;
    setUpload((o) => ({ ...o, state: "sending", msg: "" }));
    try {
      const body = new FormData();
      body.append("target", upload.target);
      body.append("file", upload.file);
      const res = await fetch("/grism/task/upload_component", { method: "POST", credentials: "include", body });
      const text = await res.text();
      if (!res.ok) throw new Error(text.trim() || "HTTP " + res.status);
      let answer = null;
      try { answer = JSON.parse(text); } catch { /* an older pywww answers nothing */ }
      setUpload((o) => ({ ...o, state: "done", file: null, msg: "", answer }));
      loadSvcStatus();
      setSvcVersions({});
      fetch("/grism/task/get_service_versions", { credentials: "include" })
        .then((r) => r.ok && r.json().then(setSvcVersions)).catch(() => {});
    } catch (e) { setUpload((o) => ({ ...o, state: "error", msg: String(e.message || e) })); }
  };
  React.useEffect(() => {
    if (!loggedIn || section !== "services") return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/grism/task/get_service_versions", { credentials: "include" });
        if (res.ok && alive) setSvcVersions(await res.json());
      } catch { /* the column simply stays empty */ }
    })();
    return () => { alive = false; };
  }, [loggedIn, section]);

  /* Model and running version. Not gated on the firmware section any more: the
     packet-processing section needs the product line too, to say what a flow
     table setting is worth -- the arm64 tables are per-core and the MIPS ones
     are not. One GET, once per visit. */
  React.useEffect(() => {
    if (!loggedIn || fw.version) return;
    (async () => {
      try {
        const cfg = await getConfig();
        const r = await fetch("/grism/task/get_version", { credentials: "include" });
        const fwv = parseFirmwareVersion(r.ok ? await r.text() : "");
        setFw((o) => ({ ...o, model: cfg?.args?.model ?? "", version: fwv.version,
          build: fwv.build, revision: fwv.revision }));
      } catch (e) { warnFetch("firmware version", e); }
    })();
  }, [loggedIn, section, fw.version, getConfig]);

  /* Ask the device to fetch the image, then poll until the byte counts agree. */
  const dlTok = React.useRef("");                     // names the download the device is asked to make
  const startDownload = React.useCallback((version) => {
    // Kick the transfer off and start watching straight away — the request itself
    // stays open for the whole download, so waiting on it would leave the progress
    // bar hidden until the file had already arrived. The token goes with both the
    // download and every progress check: the device answers 0,0 to a check whose
    // token it has not seen, so a poll handled before the download request cannot
    // read a previous download's finished image as this one's (that showed
    // "complete" at once and let the install be asked for three seconds into the
    // transfer, when the device had no image to install).
    const tok = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    dlTok.current = tok;
    setDlErr("");
    fetch(`/grism/task/update_download?version=${encodeURIComponent(version)}&tok=${tok}`, { credentials: "include" })
      .then(async (res) => { if (!res.ok) { const why = (await res.text().catch(() => "")) || ("HTTP " + res.status); setDlErr(tr("set.fwDownloadFailed") + ": " + why); setDl(null); } })
      .catch((e) => { warnFetch("firmware download", e); setDlErr(tr("set.fwDownloadFailed") + ": " + String(e.message || e)); setDl(null); });
    setDl({ done: 0, total: 0, ratio: 0, complete: false });
  }, []);
  /* Key the poll on whether it should be running, not on the progress object:
     parseDownloadProgress returns a fresh literal every time, so depending on
     `dl` tore this effect down and rebuilt it on every answer -- and the rebuild
     calls poll() immediately, turning a once-a-second poll into back-to-back
     requests at whatever rate the device could answer. */
  const dlActive = !!dl && !dl.complete;
  React.useEffect(() => {
    if (!dlActive) return;
    let alive = true;
    let quiet = 0;                            // ticks with nothing to report
    const poll = async () => {
      try {
        const res = await fetch("/grism/task/update_download_check?tok=" + dlTok.current, { credentials: "include" });
        if (!res.ok) { if (alive) setDlErr(tr("set.fwDownloadFailed") + ": HTTP " + res.status); return; }
        if (!alive) return;
        const next = parseDownloadProgress(await res.text());
        // A download that never reports a byte is a download that is not
        // happening -- say so rather than sit at 0 B for as long as the tab is open.
        quiet = next.total > 0 ? 0 : quiet + 1;
        if (quiet >= 30) { setDlErr(tr("set.fwDownloadFailed") + ": " + tr("set.fwNoProgress")); setDl(null); return; }
        setDl(next);
      } catch { /* transient — the next tick tries again */ }
    };
    poll();                                   // report progress without waiting a tick
    const id = setInterval(poll, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [dlActive]);

  const loadAlertRules = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_alert_rules", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const payload = await res.json();
      const parsed = parseAlertRules(payload), traps = parseTrapTargets(payload);
      setAlBase(parsed); setAlRules(parsed); setTrapBase(traps); setTrapTargets(traps);
    } catch (e) { warnFetch("alert rules", e); setAlBase([]); setAlRules([]); }
    // read fresh: the switch may have just been flipped on the services page
    try { setTrapSvcOn(trapDispatcherEnabled(await getConfig(true))); } catch { setTrapSvcOn(null); }
  }, [getConfig]);
  React.useEffect(() => { if (loggedIn && section === "alerts" && !alRules) loadAlertRules(); }, [loggedIn, section, alRules, loadAlertRules]);
  const submitAlertRules = async () => {
    setSubmit({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/set_alert_rules", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...alertRulesPayload(alRules), trap_targets: trapTargetsPayload(trapTargets) }) });
      if (!res.ok) throw new Error((await res.text()).trim() || "HTTP " + res.status);
      const payload = await res.json();
      const parsed = parseAlertRules(payload), traps = parseTrapTargets(payload);
      setAlBase(parsed); setAlRules(parsed); setTrapBase(traps); setTrapTargets(traps);
      setSubmit({ state: "ok", msg: "" });
      setTimeout(() => setSubmit({ state: "idle", msg: "" }), 2500);
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };
  const testTraps = async () => {
    setTrapTest({ busy: true });
    try {
      const res = await fetch("/grism/task/test_alert_trap", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trap_targets: trapTargetsPayload(trapTargets) }) });
      if (!res.ok) throw new Error((await res.text()).trim() || "HTTP " + res.status);
      setTrapTest({ results: (await res.json()).results ?? [] });
    } catch (e) { setTrapTest({ error: String(e.message || e) }); }
  };
  const loadViews = React.useCallback(async () => {
    try {
      const parsed = parseViews(await getConfig());
      setViewsBase(parsed); setViews(parsed);
    } catch (e) { warnFetch("login authentication", e); }
  }, [getConfig]);
  React.useEffect(() => { if (loggedIn && isAdmin && section === "auth" && !views) loadViews(); }, [loggedIn, isAdmin, section, views, loadViews]);
  React.useEffect(() => { if (loggedIn && isAdmin && section === "auth" && ll === null) loadLocalLogin(); }, [loggedIn, isAdmin, section, ll, loadLocalLogin]);
  React.useEffect(() => { if (loggedIn && isAdmin && section === "auth" && tokens === null) loadTokens(); }, [loggedIn, isAdmin, section, tokens, loadTokens]);
  React.useEffect(() => { if (loggedIn && section === "alerts" && wh === null) loadWebhooks(); }, [loggedIn, section, wh, loadWebhooks]);
  React.useEffect(() => { if (loggedIn && section === "alerts" && mail === null) loadAlertEmail(); }, [loggedIn, section, mail, loadAlertEmail]);

  const loadHeartbeat = React.useCallback(async () => {
    try {
      const parsed = parseHeartbeat(await getConfig());
      setHbBase(parsed); setHb(parsed);
    } catch (e) { warnFetch("heartbeat settings", e); }
  }, []);
  const loadHbStatus = React.useCallback(async (targets) => {
    try {
      const res = await fetch("/grism/task/get_heartbeat_status", { credentials: "include" });
      if (res.ok) setHbRows(heartbeatStatusRows(targets, parseHeartbeatStatus(await res.json())));
    } catch { /* status is optional decoration */ }
  }, []);
  React.useEffect(() => {
    if (!loggedIn || section !== "packet") return;
    if (!hb) loadHeartbeat();
  }, [loggedIn, section, hb, loadHeartbeat]);
  /* The status read is about the targets the device has, not about what is
     being typed into the form. Keyed on `hb` it fired one request per keystroke;
     hbBase only changes when the settings are loaded or applied. */
  React.useEffect(() => {
    if (!loggedIn || section !== "packet" || !hbBase) return;
    /* read again while the card is open: a target just switched on has no
       state until the device has reloaded, and one read left it that way */
    const read = () => loadHbStatus(hbBase.targets);
    read();
    return everySeen(read, 5000);
  }, [loggedIn, section, hbBase, loadHbStatus]);

  const loadLogging = React.useCallback(async () => {
    try {
      const cfg = await getConfig();
      setRawCfg(cfg);                       // port lists come from the same body
      const parsed = parseLogging(cfg);
      setLgBase(parsed); setLg(parsed);
    } catch (e) { warnFetch("logging settings", e); }
  }, []);
  React.useEffect(() => {
    // the packet page shows the flow timeouts, which are stored inside <netflow>
    if (loggedIn && (section === "logging" || section === "packet") && !lg) loadLogging();
  }, [loggedIn, section, lg, loadLogging]);
  const lgAskKex = section === "logging" && lgBase?.ssl.kex === null;
  React.useEffect(() => {
    if (!lgAskKex) return;
    let alive = true;
    fetch("/grism/task/get_service_versions", { credentials: "include" }).then((r) => r.ok ? r.json() : null).then((v) => {
      if (!alive || !logsKeyExchange(v?.grism)) return;
      const has = (o) => o && o.ssl.kex === null ? { ...o, ssl: { ...o.ssl, kex: false } } : o;
      setLgBase(has); setLg(has);
    }).catch(() => { /* the option stays away */ });
    return () => { alive = false; };
  }, [lgAskKex]);
  const lgDirty = lg && lgBase && JSON.stringify(lg) !== JSON.stringify(lgBase);
  // every exporter keeps its targets the same way heartbeat does: adding reuses the
  // first disabled slot, removing switches a slot off
  const setLgTargets = (path, fn) => setLg((o) => {
    const next = structuredClone(o);
    const node = path === "netflow" ? next.netflow : path === "syslog" ? next.syslog : next[path];
    node.targets = fn(node.targets);
    return next;
  });

  const setHbField = (k, v) => setHb((o) => ({ ...o, [k]: v }));
  const setHbTarget = (i, patch) => setHb((o) => ({ ...o, targets: o.targets.map((t, j) => j === i ? { ...t, ...patch } : t) }));
  const hbDirty = hb && hbBase && JSON.stringify(hb) !== JSON.stringify(hbBase);

  const setSysField = (k, v) => setSys((o) => ({ ...o, [k]: v }));
  const sysDirty = (keys) => sys && sysBase && keys.some((k) => sys[k] !== sysBase[k]);

  // Two settings use plain form posts rather than a configSet.
  const submitForm = async (url, field, value, after) => {
    setSubmit({ state: "sending", msg: "" });
    try {
      const body = new URLSearchParams(); body.set(field, value);
      const res = await fetch(url, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setSubmit({ state: "ok", msg: "" });
      after?.();
      setTimeout(() => setSubmit({ state: "idle", msg: "" }), 2500);
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };

  // The device stops responding as it powers down, so a network error here is the
  // expected outcome rather than a failure to report.
  const [powered, setPowered] = React.useState(null);   // "reboot" | "halt" | "factory" once requested
  /* A factory reset that keeps the management interfaces: the box comes back
     where it is, so the session can watch for it as it does a reboot. On by
     default -- a reset made from afar that moved the address would be the last
     thing done with that box. */
  const [factoryKeepIp, setFactoryKeepIp] = React.useState(true);
  /* A reboot used to end at "reload this page once it is back", leaving the
     reader to guess when that was. Watch for it instead: the uptime it
     answers with is what proves it restarted rather than never having gone
     -- right after the request the old system is still answering. */
  const [rebootWatch, setRebootWatch] = React.useState(null);   // { secs, back }
  const [portMode, setPortMode] = React.useState(null);        // get_port_mode: the cage mode (HL1, H1), or null
  const [pmPick, setPmPick] = React.useState("");            // the mode chosen on that card, before Apply
  const [pmFec, setPmFec] = React.useState("");              // the FEC chosen with it ("" = the mode's default, or the current one when the mode stays)
  const pmWant = portMode ? portModeTarget(portMode, pmPick, pmFec, tr("set.portModeFecNone")) : null;   // what Apply would write
  // { title, body, phase } while the device installs and restarts.
  // A clock would only ever be a guess: how long an image takes to apply varies,
  // and the number keeps counting after the device is already back. Report what
  // we can actually observe instead — whether the device answers.
  //   updating  : still reachable, so it is applying the image
  //   rebooting : stopped answering, so it is on its way down or coming back up
  //   done      : answering again, but only after we saw it go away
  /* Internal accounts. Only some firmware serves these endpoints — a 404 puts the
     card into an unsupported state rather than showing controls that cannot work. */
  const [users, setUsers] = React.useState(null);          // null = not loaded yet
  const [acctErr, setAcctErr] = React.useState("");
  const [acctOk, setAcctOk] = React.useState("");
  const [newUser, setNewUser] = React.useState({ name: "", pass: "", confirm: "", priv: PRIV.VIEW });
  const [pw, setPw] = React.useState({ old: "", next: "", confirm: "" });
  const [acctBusy, setAcctBusy] = React.useState(false);
  /* Who the device says we are. The X-PacketX-Username cookie is HttpOnly, so
     document.cookie cannot see it — ask the endpoint instead. Null means unknown,
     and the password form stays disabled rather than guessing an account. */
  const [me, setMe] = React.useState(null);

  /* Changing your own password ends the session on the device, so the reply can
     be a success or an Unauthorized for the very same outcome — the credentials
     the request was authenticated with stopped being valid partway through.
     Either way the password changed and this session is gone, so sign out here
     instead of leaving a page whose every later call will fail. */
  const changeOwnPassword = async (oldPass, nextPass) => {
    setAcctBusy(true); setAcctErr(""); setAcctOk("");
    try {
      const res = await fetch("/change_password", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          Username: me,
          OldPasswordHash: await sha256Hex(oldPass),
          NewPasswordHash: await sha256Hex(nextPass),
        }),
      });
      const text = (await res.text().catch(() => "")).trim();
      const sessionEnded = res.status === 401 || /unauthor/i.test(text);
      if (!res.ok && !sessionEnded) throw new Error(text.slice(0, 120) || "HTTP " + res.status);
      onSignedOut?.(tr("set.acctChangedSignOut"));
    } catch (e) { setAcctErr(String(e.message || e)); }
    finally { setAcctBusy(false); }
  };

  const loadUsers = React.useCallback(async () => {
    setAcctErr("");
    try {
      const res = await fetch("/list_user", { credentials: "include" });
      if (!res.ok) {
        const key = accountsErrorKey(res.status);
        throw new Error(key ? tr(key) : "HTTP " + res.status);
      }
      setUsers(parseUserList(await res.text()));
    } catch (e) { setUsers([]); setAcctErr(String(e.message || e)); }
  }, []);

  /* Who is signed in, asked on its own.

     This used to run inside loadUsers, after /list_user had succeeded -- but
     that endpoint was lost when the Go app was retired and 404s on current
     firmware, so the throw came first and `me` stayed null. Changing your own
     password needs nothing from the account list, and changePasswordProblem
     refuses without a name: the button was therefore disabled for every
     account on every device that no longer serves /list_user. */
  const loadMe = React.useCallback(async () => {
    try {
      const who = await fetch("/grism/task/get_current_user", { credentials: "include" });
      setMe(who.ok ? (extractUsername(await who.text()) || null) : null);
    } catch { setMe(null); }
  }, []);

  /* Each account call posts JSON; on success reload the list rather than patching
     it here, so what is shown is what the device actually holds. */
  const acctPost = async (url, body, okKey) => {
    setAcctBusy(true); setAcctErr(""); setAcctOk("");
    try {
      const res = await fetch(url, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const text = await res.text().catch(() => "");
      if (!res.ok) throw new Error(text.trim().slice(0, 120) || "HTTP " + res.status);
      setAcctOk(tr(okKey));
      setTimeout(() => setAcctOk(""), 4000);
      await loadUsers();
      return true;
    } catch (e) { setAcctErr(String(e.message || e)); return false; }
    finally { setAcctBusy(false); }
  };

  // Below the state, not beside loadViews: the dependency array reads `users`,
  // which render evaluates in place — declared later, that is a TDZ error and the
  // whole Settings tab fails to render.
  React.useEffect(() => {
    if (!loggedIn) { setDevModel(""); setHasCpss(false); setSwitchMode("normal"); return; }
    getConfig().then((cfg) => {
      setDevModel(String((cfg.args && cfg.args.model) || cfg.model || ""));
      // the switch section's nav entry needs this before any section loads
      setHasCpss(cfg?.args?.cpss === true);
      setSwitchMode(String(cfg?.args?.switch_interface || "normal"));
    }).catch(() => { setDevModel(""); setHasCpss(false); });
  }, [loggedIn, getConfig]);
  // read the relays once when either section opens; they do not move on their own
  React.useEffect(() => {
    if (loggedIn && bypassHw && section === "ports") loadBypass(bypassHw);
  }, [loggedIn, section, bypassHw, loadBypass]);
  /* The port mode of a card whose cage can be split (the HL1's QSFP56):
     read from the boot firmware's saved settings by the device. Every other
     model answers 404 or supported: false, and shows nothing. */
  React.useEffect(() => {
    if (!loggedIn || section !== "ports") return;
    let alive = true;
    fetch("/grism/task/get_port_mode", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive) setPortMode(d && d.supported ? d : null); })
      .catch(() => { if (alive) setPortMode(null); });
    return () => { alive = false; };
  }, [loggedIn, section]);
  /* The privilege arrives after mount (it is fetched), so this cannot be an
     initial state -- and it has to keep holding, or the section the account was
     already on stays on screen. */
  React.useEffect(() => { if (readOnly && section !== "auth") setSection("auth"); }, [readOnly, section]);
  // /list_user is not shown to a read-only account, and 404s on current firmware anyway
  React.useEffect(() => { if (loggedIn && isAdmin && section === "auth" && users === null) loadUsers(); },
    [loggedIn, isAdmin, section, users, loadUsers]);
  // the administrator's sections are not offered below that level
  React.useEffect(() => { if (!isAdmin && (section === "backup" || section === "firmware")) setSection("system"); }, [isAdmin, section]);
  React.useEffect(() => { if (loggedIn && section === "auth" && me === null) loadMe(); },
    [loggedIn, section, me, loadMe]);

  const [wait, setWait] = React.useState(null);
  const waitPhase = wait?.phase;
  /* Tell the app above that the device is expected to restart, so the 404s it
     answers with once it is back are not taken for a sign-out (grism-core's
     deviceRestartHold). Cleared when the overlay goes, and on unmount. */
  React.useEffect(() => {
    deviceRestartHold.active = !!wait;
    return () => { deviceRestartHold.active = false; };
  }, [wait]);
  /* Under GRISM Manager the probes go through its proxy, which answers for a
     node it cannot reach (with X-GM-Proxy) and answers get_current_user
     itself, so neither "gone" nor "rebooted" can be read the device's way.
     What the manager knows about the node -- its uptime, and when it last
     answered the manager -- is read from the manager's own API instead:
     `mgr` holds the reading at the start of the wait and the manager's
     last_ok at the moment the device answered again, so that only a poll the
     manager made after that decides. */
  const mgrRef = React.useRef(null);
  const managedNode = MANAGER && MANAGER.node && MANAGER.node.id ? MANAGER.node.id : null;
  const managerNodeState = async () => {
    try {
      const r = await managerFetch(`/api/v1/nodes/${managedNode}`, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(4000) });
      if (!r.ok) return null;
      const d = await r.json();
      return d && d.state ? d.state : null;
    } catch { return null; }
  };
  React.useEffect(() => {
    if (!waitPhase || waitPhase === "done") return;
    if (waitPhase === "updating") mgrRef.current = null;     // a new wait starts here
    let alive = true;
    let downRun = 0;
    const ping = async () => {
      let reachable = false, ok = false, version = "";
      if (managedNode && !mgrRef.current) {
        const st = await managerNodeState();
        if (!alive) return;
        mgrRef.current = { t0: Date.now(), uptime0: st?.system?.uptime_s ?? null, lastOkBack: null };
      }
      try {
        /* no-store: a cached 200 would read as "back up" while it is still
           down. With a timeout: a device on its way down does not refuse the
           connection, it says nothing, and a fetch left to its own devices
           waits out the TCP timeout -- the poll that should count a failure
           every two seconds would count one a minute. Long enough that a box
           at 100% CPU unpacking an image is not mistaken for one that is gone. */
        const res = await fetch("/grism/task/get_version",
          { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(4000) });
        /* An HTTP status -- any status -- means something answered, so the
           device is still there: a 500 or 502 is nginx while runserver reloads
           under the pywww the image just replaced. Taking that for a reboot is
           what made the overlay say "finished" while the watcher was still
           applying the configSet and about to reboot (G8S, 2026-11-25). */
        reachable = true;
        ok = res.ok;
        /* ... unless the manager answered for a node it could not reach. */
        if (managedNode && res.headers.get(PROXY_GONE_HEADER)) { reachable = false; ok = false; }
        /* Parsed, not raw. get_version answers "<version>-<revision>", and
           wasVersion holds the parsed version alone -- so comparing the whole
           body against it made them differ on the very first poll, every time,
           and the update reported itself complete about a second after it was
           submitted. The arm64 line hid it behind its ten-second hold; MIPS has
           no hold, so there it finished before the upload did. */
        if (ok) version = parseFirmwareVersion(await res.text()).version;
      } catch { reachable = false; }
      if (!alive) return;
      downRun = reachable ? 0 : downRun + 1;
      const goneFor = downRun;
      /* Only where it decides something: the device answers again and the page
         is about to call the update finished. A session that still works means
         it never rebooted (pywww's sessions live on the /data tmpfs), so this
         is what tells a box that went quiet unpacking an image from one that
         has been round. null = the probe could not tell. */
      let sessionAlive = null;
      if (reachable && ok && waitPhase === "rebooting") {
        if (!managedNode) {
          try {
            const r = await fetch("/grism/task/get_current_user",
              { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(4000) });
            sessionAlive = r.ok ? /"username"/.test(await r.text()) : false;
          } catch { sessionAlive = null; }
          if (!alive) return;
        } else {
          /* Under the manager, its reading of the node -- and only a reading it
             took after the device answered again (its last_ok moved) that
             carries a new uptime figure (the system figures are refreshed on
             fewer polls than the status): until then "pending" keeps the
             overlay where it is. A manager that keeps answering with the old
             figure for two minutes cannot tell, and coming back from the
             silence is evidence enough then. */
          const st = await managerNodeState();
          if (!alive) return;
          const m = mgrRef.current || (mgrRef.current = { t0: Date.now(), uptime0: null, lastOkBack: null });
          if (m.lastOkBack == null) m.lastOkBack = Number(st?.last_ok) || 0;
          const up = st?.system?.uptime_s ?? null;
          const polledSinceBack = st && Number(st.last_ok) > m.lastOkBack;
          if (polledSinceBack && m.backSince == null) m.backSince = Date.now();
          if (!st) sessionAlive = null;
          else if (!polledSinceBack || (up != null && up === m.uptime0 && Date.now() - m.backSince < 120000)) sessionAlive = "pending";
          else if (up != null && up === m.uptime0) sessionAlive = null;
          else sessionAlive = managedSessionAlive(m.uptime0, up, (Date.now() - m.t0) / 1000);
        }
      }
      setWait((w) => {
        const phase = nextUpdatePhase(w, { reachable, ok, goneFor, version, sessionAlive, now: Date.now() });
        return !w || phase === w.phase ? w : { ...w, phase };
      });
    };
    ping();
    const id = setInterval(ping, 2000);
    return () => { alive = false; clearInterval(id); };
  }, [waitPhase]);

  /* What an update does to this device, and how the page will know it is over.
     The arm64 line restarts the services the image replaced and never goes
     down, so the wording says so and the finish is the version changing rather
     than the device disappearing. */
  const fwWait = () => {
    const restartOnly = firmwareRestartsOnly(fw.version);
    return {
      title: tr("set.fwUpdating"),
      body: tr(restartOnly ? "set.fwUpdatingBodyR" : "set.fwUpdatingBody"),
      phase: "updating",
      phaseKey: restartOnly ? "set.fwPhaseR." : "set.fwPhase.",
      wasVersion: fw.version || "",
      /* The services come back a few seconds apart and the version file is
         rewritten before the last of them is up, so the page holds for a fixed
         spell rather than letting go the moment the version changes. */
      holdUntil: restartOnly ? Date.now() + FIRMWARE_RESTART_HOLD_SECONDS * 1000 : 0,
    };
  };

  /* The firmware images the device keeps on its disk (pywww fwkeep.py): read while the firmware page is
     open, every 15 s -- an update's image is kept a little after the device comes back on it. A device
     whose pywww has no such call (404) shows no card. */
  const [kept, setKept] = React.useState(null);
  const [backErr, setBackErr] = React.useState("");
  const loadKept = React.useCallback(async () => {
    try {
      const r = await fetch("/grism/task/get_firmware_kept", { credentials: "include", cache: "no-store" });
      if (!r.ok) { if (r.status === 404) setKept({ none: true }); return; }
      setKept(firmwareKeptView(await r.json()) || { none: true });
    } catch (e) { warnFetch("firmware kept", e); }
  }, []);
  React.useEffect(() => {
    if (!loggedIn || section !== "firmware" || !isAdmin || wait) return undefined;
    loadKept();
    return everySeen(loadKept, 15000);
  }, [loggedIn, section, isAdmin, wait, loadKept]);

  /* One tick a second while a hold is running, so the count on screen moves.
     The poll behind it is every two seconds and would make it stutter. */
  const holdUntil = wait?.holdUntil ?? 0;
  const [holdLeft, setHoldLeft] = React.useState(0);
  React.useEffect(() => {
    if (!holdUntil) { setHoldLeft(0); return; }
    const tick = () => setHoldLeft(firmwareHoldLeft(holdUntil, Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [holdUntil]);

  /* POST a file and then hold the page while the device restarts. */
  const uploadAndWait = async (url, file, field, wait) => {
    setSubmit({ state: "sending", msg: "" });
    // Hold the page from the moment the upload starts, not after it returns. A
    // firmware image is tens of megabytes: waiting for the POST left the UI live
    // for the whole transfer, and a device that closed the connection while
    // applying landed in the catch below, so the overlay never appeared at all.
    setWait(wait);
    try {
      const fd = new FormData(); fd.append(field, file, file.name);
      const res = await fetch(url, { method: "POST", credentials: "include", body: fd });
      /* A 4xx means the device answered and refused -- a read-only account, a
         name it will not take: drop the hold and show why. A thrown fetch means
         the connection went away, and a 5xx means nginx answered while pywww
         was being replaced under it (a MIPS box applying an image kills it
         mid-request): both mean the update is on its way, so keep holding. */
      if (!res.ok && res.status < 500) { setWait(null); throw new Error("HTTP " + res.status); }
      setSubmit({ state: "idle", msg: "" });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };
  const submitPower = async (url, kind) => {
    setSubmit({ state: "sending", msg: "" });
    /* Same rule as uploadAndWait: a real HTTP status means the device answered
       and refused -- pywww returns 401 for a guest or a read-only account -- so
       show why instead of locking the page behind "restarting" for a restart
       that will never happen. A thrown fetch means the connection went away,
       which for these two endpoints means it is already on its way down. */
    try {
      const res = await fetch(url, { method: "POST", credentials: "include" });
      if (!res.ok) { setSubmit({ state: "error", msg: "HTTP " + res.status }); return; }
    } catch { /* connection dropped -- the device is going */ }
    setSubmit({ state: "idle", msg: "" });
    setPowered(kind);
    if (kind === "reboot" || kind === "factory") watchForReboot();
  };

  /* Watch for it to go away and come back. Both halves matter: right after the
     request the old system is still answering, so an answer on its own proves
     nothing, and a reboot loses the session -- nginx then answers 404 for
     every authenticated path, so waiting for a 200 from one waits forever.

     What is polled is the page's own directory, which nginx serves without a
     session. The uptime is read too where it can be, and a smaller one is
     proof of a restart even if nothing was ever seen to fail. Halting is not
     watched: nothing is coming back. */
  const watchForReboot = async () => {
    // read it now rather than reach for the status page's copy: this component
    // does not have one, and the number has to predate the restart anyway
    let before = NaN;
    try {
      const res = await fetch("/grism/task/get_system_status", { credentials: "include", cache: "no-store" });
      if (res.ok) before = Number((await res.json())?.uptime_s);
    } catch { /* already gone: any answer from here on is the new system */ }
    const started = Date.now();
    /* Counted, not flagged. Issuing the reboot tears down the connection it
       was sent on, so the very next poll fails while the device is still up --
       taken as "it went down", the poll after that reports it back within
       seconds, before it has even begun to restart. */
    let downs = 0, ups = 0, sawDown = false;
    setRebootWatch({ secs: 0, back: false });
    for (let i = 0; i < 300; i++) {                       // ~10 minutes, then give up quietly
      await new Promise((r) => setTimeout(r, 2000));
      const secs = Math.round((Date.now() - started) / 1000);
      let back = false;
      try {
        // no session needed, and cache-busted so a reply means the server replied
        /* With a timeout: a device that has gone away does not refuse the
           connection, it says nothing, and a fetch left to its own devices
           waits out the TCP timeout -- so the poll that should have counted a
           failure every two seconds counted one a minute, and it was back
           before the count said it had ever left. */
        await fetch(`./?ping=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(1500) });
        downs = 0;
        ups += 1;
        // two answers in a row, after it was gone for three polls
        if (sawDown && ups >= 2) back = true;
        else if (!sawDown && Number.isFinite(before)) {
          // never seen to fail: only a smaller uptime says it restarted
          try {
            const res = await fetch("/grism/task/get_system_status",
              { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(1500) });
            if (res.ok) {
              const now = Number((await res.json())?.uptime_s);
              if (Number.isFinite(now) && now < before) back = true;
            }
          } catch { /* going down between the two requests */ }
        }
      } catch {
        ups = 0;
        if (++downs >= 3) sawDown = true;                 // ~6s unreachable
      }
      setRebootWatch({ secs, back });
      if (back) return;
    }
  };

  // Flow settings straddle two places in the config: the on/off switches and table
  // sizes sit in <args>, the timeouts inside <netflow>. Send both, in order.
  const submitConfigs = async (xmls) => {
    setSubmit({ state: "sending", msg: "" });
    try {
      for (const xmlText of xmls) {
        const body = new URLSearchParams(); body.set("data", xmlText);
        const res = await fetch("/grism/task/submit_config", { method: "POST", credentials: "include",
          headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
        if (!res.ok) throw new Error("HTTP " + res.status);
      }
      setSubmit({ state: "ok", msg: "" });
      getConfig(true); setPorts(null); setSys(null); setSvc(null); setHb(null); setLg(null);
      setTimeout(() => setSubmit({ state: "idle", msg: "" }), 2500);
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };

  const submitConfig = async (xmlText) => {
    setSubmit({ state: "sending", msg: "" });
    try {
      const body = new URLSearchParams(); body.set("data", xmlText);
      const res = await fetch("/grism/task/submit_config", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setSubmit({ state: "ok", msg: "" });
      getConfig(true); setPorts(null); setSys(null); setSvc(null); setHb(null); setLg(null); setViews(null);   // re-read so baselines match
      setTimeout(() => setSubmit({ state: "idle", msg: "" }), 2500);
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };

  /* grism_syslogd reads its settings when it starts, so a change is the
     configSet and then, once the device's configuration shows it (the watcher
     applies a configSet within a second or two), a restart of the running
     daemon -- or a stop, when it was switched off. */
  const applySyslogd = async () => {
    const want = sysl;
    if (!want) return;
    await submitConfig(buildSyslogdConfigSet(want));
    let seen = false;
    for (let i = 0; i < 12 && !seen; i++) {
      await new Promise((r) => setTimeout(r, 500));
      try {
        const now = parseSyslogd(await getConfig(true));
        seen = !!now && now.enable === want.enable && String(now.port) === String(want.port) && String(now.filterId) === String(want.filterId)
          && String(now.live) === String(want.live);
      } catch { /* try again */ }
    }
    const body = new URLSearchParams();
    body.set("name", "grism_syslogd");
    body.set("enable", want.enable ? "1" : "0");
    if (want.enable) body.set("restart", "1");
    try {
      const r = await fetch("/grism/task/set_service_state", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!r.ok) throw new Error((await r.text()).trim() || "HTTP " + r.status);
      if (!seen) setSubmit({ state: "error", msg: tr("set.sdNotSeen") });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
    setSvc(null);          // the section re-reads the services, their state and this card
  };

  /* ---- virtual ports ------------------------------------------------
     Staged: rows to add and names to delete are collected and sent as one
     configSet, because applying it reboots the device. */
  const vports = React.useMemo(() => parseVports(rawCfg), [rawCfg]);
  const [vpAdds, setVpAdds] = React.useState([]);
  const [vpDeletes, setVpDeletes] = React.useState([]);
  // a reload of the device config invalidates a draft built against the old one
  const vpKey = React.useMemo(() => vports.map((v) => v.name).join(","), [vports]);
  React.useEffect(() => { setVpAdds([]); setVpDeletes([]); }, [vpKey]);
  const setVpAdd = (i, patch) => setVpAdds((rows) => rows.map((r, j) => j === i ? { ...r, ...patch } : r));
  const vpDirty = vpAdds.length > 0 || vpDeletes.length > 0;
  const vpProblems = React.useMemo(() => vportProblems({
    adds: vpAdds, deletes: vpDeletes, existing: vports,
    devicePorts: dataPortNames(rawCfg, { includeLoop: true }),
  }), [vpAdds, vpDeletes, vports, rawCfg]);

  /* The switch that feeds those VPorts, and the table pairing its ports with
     them. Staged like everything else here; the mapping rows go to the device
     as add/delete against what it already has, which buildAServersConfigSet
     works out. */
  const aBase = React.useMemo(() => parseAServers(rawCfg), [rawCfg]);
  const adsnBase = React.useMemo(() => parseAdsnAgents(rawCfg), [rawCfg]);
  const swKey = React.useMemo(() => JSON.stringify([aBase, adsnBase]), [aBase, adsnBase]);
  const [swA, setSwA] = React.useState([]);
  const [swAdsn, setSwAdsn] = React.useState([]);
  const [swPass, setSwPass] = React.useState({});     // slot -> the password typed, if any
  React.useEffect(() => {
    const [a, d] = JSON.parse(swKey);
    setSwA(a); setSwAdsn(d); setSwPass({});
  }, [swKey]);
  const swDirty = JSON.stringify([swA, swAdsn]) !== swKey ||
    Object.values(swPass).some((v) => v);
  const vportNames = React.useMemo(() => vports.map((v) => v.name), [vports]);
  /* While the switch is in the mode with a GRISM-A, the slots of its links are set there and nowhere else. */
  const gaMap = React.useMemo(() => gaMapping(gaInfo || null, aBase), [gaInfo, aBase]);
  const gaMapWait = gaInfo === null && hasCpss && String(rawCfg?.args?.switch_interface ?? "") === "grism-a";
  const swProblems = React.useMemo(() => [
    ...switchServerProblems(gaMap ? swA.filter((s) => gaMap.edit.includes(s.name)) : swA, { vports: vportNames }),
    ...(hasAdsnAgent(devModel) ? switchServerProblems(swAdsn, { vports: vportNames, kind: "adsn" }) : []),
  ], [swA, swAdsn, vportNames, devModel, gaMap]);
  const patchServer = (setter, i, patch) =>
    setter((rows) => rows.map((r, j) => j === i ? { ...r, ...patch } : r));
  const patchMapping = (setter, i, row, patch) => setter((rows) => rows.map((r, j) => j === i
    ? { ...r, mapping: r.mapping.map((m, k) => k === row ? { ...m, ...patch } : m) } : r));
  /* The new row continues the sequence rather than arriving empty: these are
     filled in P1→V1, P2→V2, and retyping both sides of every row is the whole
     work of the card. */
  const addMapping = (setter, i, keys) => setter((rows) => rows.map((r, j) => j === i
    ? { ...r, mapping: [...r.mapping, nextMappingRow(r.mapping, keys)] } : r));
  const dropMapping = (setter, i, row) => setter((rows) => rows.map((r, j) => j === i
    ? { ...r, mapping: r.mapping.filter((_, k) => k !== row) } : r));
  const applySwitchServers = async () => {
    const hashed = {};
    for (const [slot, plain] of Object.entries(swPass)) {
      if (plain) hashed[slot] = await sha256Hex(plain);
    }
    const xmls = [buildAServersConfigSet(swA, aBase, hashed),
      hasAdsnAgent(devModel) ? buildAdsnAgentsConfigSet(swAdsn, adsnBase) : ""].filter(Boolean);
    if (xmls.length) await submitConfigs(xmls);
    setSwPass({});
  };

  /* Write a configSet, then restart, holding the screen until the device is
     back. Two steps rather than configSet reboot="yes": with the reboot inside
     the write, a write that failed and a device that went down look the same
     from here. Used by anything the firmware only picks up at startup. */
  const submitAndReboot = async (xml, { title, body: bodyText, phaseKey }) => {
    setSubmit({ state: "sending", msg: "" });
    const body = new URLSearchParams();
    body.set("data", xml);
    try {
      const res = await fetch("/grism/task/submit_config", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) {
        setSubmit({ state: "error", msg: (await res.text()).trim() || ("HTTP " + res.status) });
        return;
      }
    } catch (e) {
      setSubmit({ state: "error", msg: String(e.message || e) });
      return;
    }
    setSubmit({ state: "idle", msg: "" });
    setWait({ title, body: bodyText, phase: "updating", phaseKey });
    // the restart is its own request; it may not answer, which is expected
    try { await fetch("/grism/task/reboot", { method: "POST", credentials: "include" }); }
    catch { /* the device is already on its way down */ }
  };

  const submitVports = () => submitAndReboot(buildVportConfigSet({ adds: vpAdds, deletes: vpDeletes }),
    { title: tr("set.vportApplying"), body: tr("set.vportApplyingBody"), phaseKey: "set.vpPhase." });

  /* Only an enable flag needs the restart: descriptions are picked up live. */
  const portEnableChanged = React.useMemo(() => {
    const base = new Map((portsBase ?? []).map((p) => [p.name, p]));
    return (ports ?? []).some((p) => base.has(p.name) && !!base.get(p.name).enable !== !!p.enable);
  }, [portsBase, ports]);

  const loadSwitchIf = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_switch_interface", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const rows = parseSwitchInterfaces(await res.json());
      setSwRows(rows); setSwBase(rows); setSwErr("");
    } catch (e) { setSwErr(String(e.message || e)); setSwRows([]); setSwBase([]); }
  }, []);
  const loadSwitchCustom = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_switch_interface_custom", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const text = await res.text();
      setSwText(text); setSwTextBase(text); setSwErr("");
    } catch (e) { setSwErr(String(e.message || e)); setSwText(""); }
  }, []);
  /* The switch is a service of its own, started at boot and restarted by every
     change below. It can also die while being reconfigured, and when it does
     the ports simply go dark -- so the page asks, and offers the restart. */
  const loadCpssSvc = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_cpss_service", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setCpssSvc(cpssService(await res.json()));
    } catch { setCpssSvc(cpssService(null)); }
  }, []);
  /* The mode the page works in is the one the switch is in -- the file it
     reads, which get_cpss_service names -- not the one <args> records: the two
     can differ (switchModeIssue says how), and a setting applied to the file
     the switch does not read changes nothing. An older pywww names no file,
     and then the <args> record is all there is. */
  const liveMode = switchModeOfFile(cpssSvc?.config) || switchMode;
  const loadGrisma = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_switch_interface_grisma", { credentials: "include" });
      const r = res.ok ? await res.json() : null;
      setGaInfo(r?.supported ? r : false);
    } catch { setGaInfo(false); }
  }, []);
  React.useEffect(() => { if (loggedIn && gaInfo === null && (section === "switchif" || (section === "ports" && hasCpss))) loadGrisma(); }, [loggedIn, section, gaInfo, loadGrisma, hasCpss]);
  React.useEffect(() => {
    if (!loggedIn || section !== "switchif") return;
    if (cpssSvc === null) { loadCpssSvc(); return; }   // the mode comes from this answer first
    if (liveMode === "custom") { if (swText === null) loadSwitchCustom(); }
    else if (swRows === null) loadSwitchIf();
  }, [loggedIn, section, liveMode, swRows, swText, cpssSvc, loadSwitchIf, loadSwitchCustom, loadCpssSvc]);

  /* Every one of these restarts the cpss service, which takes about twenty
     seconds and drops the links while it runs. Hold the page for that long and
     then read back, rather than letting someone apply twice into a switch that
     is still coming up. */
  const holdForSwitch = (after) => {
    setSwWait(SWITCH_RESTART_SECONDS);
    const id = setInterval(() => setSwWait((n) => {
      if (n > 1) return n - 1;
      clearInterval(id);
      after?.();
      return 0;
    }), 1000);
  };
  const applySwitchRows = async () => {
    setSubmit({ state: "sending", msg: "" }); setSwErr("");
    try {
      const res = await fetch("/grism/task/set_switch_interface", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(switchInterfacePayload(swRows)),
      });
      // the device's own words when it refuses (a FEC the speed cannot run; the switch in the other mode)
      if (!res.ok) throw new Error((await res.text()).trim() || "HTTP " + res.status);
      setSubmit({ state: "idle", msg: "" });
      holdForSwitch(() => { setSwRows(null); setSwBase(null); loadSwitchIf(); });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };
  const applySwitchCustom = async () => {
    setSubmit({ state: "sending", msg: "" }); setSwErr("");
    try {
      const res = await fetch("/grism/task/submit_switch_interface_custom", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "text/plain" }, body: swText ?? "",
      });
      if (!res.ok) throw new Error((await res.text()).trim() || "HTTP " + res.status);
      setSubmit({ state: "idle", msg: "" });
      holdForSwitch(() => { setSwText(null); loadSwitchCustom(); });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };
  const restartCpss = async () => {
    setSubmit({ state: "sending", msg: "" }); setSwErr("");
    try {
      const res = await fetch("/grism/task/set_cpss_restart", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error((await res.text()).trim() || "HTTP " + res.status);
      setSubmit({ state: "idle", msg: "" });
      holdForSwitch(() => {
        setCpssSvc(null); setSwRows(null); setSwBase(null); setSwText(null);
      });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };
  /* The device has changed the switch, the V ports and the mappings (or part of it, and said why not all): everything
     this page read from it is read again once the switch is back. */
  const switchChanged = (mode, engine) => {
    setSwitchMode(mode); setGaLeave(null);
    setCpssSvc((s) => (s ? { ...s, config: switchModeFile(mode), configured: mode } : s));
    holdForSwitch(async () => {
      if (engine === "restarted") {                 // no statistics until it has loaded its configuration: a minute with a big list
        setGaEngine(true);
        for (const t0 = Date.now(); Date.now() - t0 < 180000; await new Promise((r) => setTimeout(r, 2000))) {
          const up = await fetch("/grism/task/get_lite_statistics_json", { credentials: "include" }).then((r) => r.ok).catch(() => false);
          if (up) break;
        }
        setGaEngine(false);
      }
      setSwRows(null); setSwBase(null); setSwText(null); setCpssSvc(null); setGaInfo(null); setGaOpen(false);
      getConfig(true).then((c) => { setRawCfg(c); setPortsBase(null); setPorts(null); setSwitchMode(String(c?.args?.switch_interface || mode)); }).catch(() => {});
    });
  };
  /* Only where the GRISM-A is asked for its links changed: nothing restarted, so nothing to wait for. */
  const grismaServerChanged = async (r) => {
    if (r.ok) { setSubmit({ state: "ok", msg: "" }); setTimeout(() => setSubmit((s) => (s.state === "ok" ? { state: "idle", msg: "" } : s)), 2500); }
    await loadGrisma();
    getConfig(true).then((c) => setRawCfg(c)).catch(() => {});
  };
  /* Going back from the mode with a GRISM-A: the device says first what that takes away, and whether anything uses it. */
  const leaveGrisma = async (preview) => {
    setSubmit({ state: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/set_switch_interface_grisma", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enable: false, preview }) });
      const text = await res.text();
      if (!res.ok) throw new Error(text.trim() || "HTTP " + res.status);
      const r = JSON.parse(text);
      setSubmit({ state: r.ok || preview ? "idle" : "error", msg: r.ok || preview ? "" : deviceMsg(r.error, lang) });
      if (preview) setGaLeave(r); else switchChanged("normal", r.engine);
    } catch (e) { setGaLeave(null); setSubmit({ state: "error", msg: deviceMsg(String(e.message || e), lang) }); }
  };
  const chooseSwitchMode = (mode) => {
    setGaOpen(mode === "grism-a" && liveMode !== "grism-a");
    if (mode === "grism-a" || mode === liveMode) return;
    if (mode === "normal" && liveMode === "grism-a") { leaveGrisma(true); return; }
    setConfirm({ kind: "switchMode", mode });
  };
  /* Changing mode is two things: the symlink cpss actually reads, and the
     record of it in <args> so the device comes back up the same way. The link
     first: the watcher restarts the switch a second time when the record it is
     given names another file than the link. */
  const applySwitchMode = async (mode) => {
    setSubmit({ state: "sending", msg: "" }); setSwErr("");
    try {
      const r = await fetch(`/grism/task/set_cpss_config_default?path=${encodeURIComponent(switchModeFile(mode))}`,
        { credentials: "include" });
      if (!r.ok) throw new Error(deviceMsg((await r.text()).trim(), lang) || "HTTP " + r.status);
      const body = new URLSearchParams();
      body.set("data", buildArgsConfigSet({ switch_interface: mode }));
      const w = await fetch("/grism/task/submit_config", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!w.ok) throw new Error("HTTP " + w.status);
      setSubmit({ state: "idle", msg: "" });
      setSwitchMode(mode);
      // the link now points at the mode's file; read the service again once the switch is back
      setCpssSvc((s) => (s ? { ...s, config: switchModeFile(mode), configured: mode } : s));
      holdForSwitch(() => { setSwRows(null); setSwBase(null); setSwText(null); setCpssSvc(null); setGaInfo(null); });
    } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
  };

  const pageRef = React.useRef(null);
  /* A new section starts at its first card. The page owns the scroll, so
     switching sections used to leave it wherever the last one had been read
     down to -- landing halfway into a set of cards the user had not seen. */
  React.useEffect(() => { if (pageRef.current) pageRef.current.scrollTop = 0; }, [section]);

  /* The search (2.458.0). `needs` says which cards this device and this account have, where that is known before the
     card's section has been read; anything else is offered, and said to be absent if its card does not turn up. */
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [setQ, setSetQ] = React.useState("");
  const canSearch = loggedIn && !readOnly;               // a read-only account has one card
  React.useEffect(() => {
    if (!canSearch) return undefined;
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canSearch]);
  const [seek, setSeek] = React.useState(null);          // {s, t, key}: the card or field being gone to
  const [seekMiss, setSeekMiss] = React.useState("");
  const hasSyslogd = rawCfg ? (rawCfg.services ?? []).some((x) => x?.name === "grism_syslogd") : undefined;
  const needs = React.useMemo(() => ({ admin: isAdmin, cpss: hasCpss, switchGrisma: hasCpss && liveMode === "grism-a", switchNormal: hasCpss && liveMode !== "custom", switchCustom: hasCpss && liveMode === "custom",
    speed: !!speedHw, portMode: !!portMode || ["HL1", "H1"].includes(devModel), xtunnel: xt.length > 0, swMap: swA.length > 0 || (hasAdsnAgent(devModel) && swAdsn.length > 0),
    syslogd: hasSyslogd, fwBack: isAdmin && !kept?.none }), [isAdmin, hasCpss, liveMode, speedHw, portMode, devModel, xt, swA, swAdsn, hasSyslogd, kept]);
  React.useEffect(() => {
    if (!seek || seek.s !== section || !pageRef.current) return undefined;
    if (seek.s === "raw") return undefined;              // one panel, no cards
    return seekSetting(pageRef.current, seek, tr, () => setSeekMiss(settingText(seek.t, tr)));
  }, [seek, section]);
  React.useEffect(() => { if (!seekMiss) return undefined; const id = setTimeout(() => setSeekMiss(""), 6000); return () => clearTimeout(id); }, [seekMiss]);

  /* The card straddles <args> and <filters><in-tunnels>, so its dirty check has
     to cover both -- sysDirty alone would miss a decap flag being flipped. */
  /* Same shape as the SD-WAN check: the MEC card straddles <args> and the GTP
     flag under <filters><in-tunnels>, so both have to count as dirty. */
  const mecDirty = () =>
    [...MEC_ARG_KEYS, "tun_GTP"].some((k) => (sys[k] ?? "") !== (sysBase[k] ?? ""));

  const sdwanDirty = () =>
    [...SDWAN_ARG_KEYS, "tun_GRE", "tun_VXLAN"].some((k) => (sys[k] ?? "") !== (sysBase[k] ?? ""));

  const setIfaceField = (idx, k, v) => setIfaces((arr) => arr.map((it, i) => i === idx ? { ...it, fields: { ...it.fields, [k]: v } } : it));
  const setXtField = (idx, k, v) => setXt((arr) => arr.map((it, i) => i === idx ? { ...it, fields: { ...it.fields, [k]: v } } : it));
  const xtChanged = xt.filter((r, i) => JSON.stringify(r.fields) !== JSON.stringify(xtBase[i]?.fields));
  const xtIssues = xt.map(xtunnelProblems);


  /* Its own variable, not inline in the section below: a read-only account is
     shown this card and nothing else, so it has to render outside the
     `views`-loaded gate that the rest of the section sits behind. */
  const changePwCard = (
    <section className="sys-card">
      <h3 className="sys-card-title">{tr("set.acctChangePw")}</h3>
      {!me && <p className="set-hint warn">{tr("set.acctWhoUnknown")}</p>}
      <div className="set-grid">
        <label className="set-field"><span>{tr("set.acctOldPassword")}</span>
          <input type="password" value={pw.old} autoComplete="current-password"
            onChange={(e) => setPw((o) => ({ ...o, old: e.target.value }))} /></label>
        <label className="set-field"><span>{tr("set.acctNewPassword")}</span>
          <input type="password" value={pw.next} autoComplete="new-password"
            onChange={(e) => setPw((o) => ({ ...o, next: e.target.value }))} /></label>
        <label className="set-field"><span>{tr("set.acctConfirm")}</span>
          <input type="password" value={pw.confirm} autoComplete="new-password"
            onChange={(e) => setPw((o) => ({ ...o, confirm: e.target.value }))} /></label>
      </div>
      <div className="set-actions">
        {/* The change ends this session the moment it lands, so it is
            worth one question first -- and the fields are carried into
            the dialog rather than cleared, so cancelling loses nothing. */}
        {/* ro-allow: changing your own password is not a change to the
            device's configuration, so a read-only account keeps it. */}
        <button className="sys-refresh ro-allow"
          disabled={acctBusy || !!changePasswordProblem(pw.old, pw.next, pw.confirm, me)}
          onClick={() => setConfirm({ kind: "changePw", old: pw.old, next: pw.next })}>
          {tr("set.acctChangePwGo")}</button>
      </div>
    {acctErr && <p className="set-hint err">{acctErr}</p>}
    {acctOk && <p className="set-hint ok">{acctOk}</p>}
          </section>
  );

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("set.needLogin")}</div></div>;

  return (
    /* set-page scopes the card styling to this tab: System status shares
       .sys-wrap and .sys-card but wants its own compact look */
    <div className="sys-wrap set-page" ref={pageRef}>
      {/* The section switcher and the re-read button are how you move around
          this page, so they follow the scroll rather than being left at the top
          of it -- together with the card index, as one block. */}
      <div className="set-sticky">
      <div className="sys-head">
        <div className="set-title">
          <h2 className="sys-title">{tr("set.title")}</h2>
          {/* in the page, not in the bar (the user: 搜尋 放在 設定裡面感覺會比較適合) */}
          {canSearch && <button className="set-search" onClick={() => setSearchOpen(true)} title={tr("ssrch.tip")}>
            <span aria-hidden="true">⌕</span> {tr("ssrch.btn")}</button>}
        </div>
        <div className="sys-controls">
          {/* Nothing to switch between when only one section is shown.
              Rendered conditionally rather than with the hidden attribute: that
              attribute is only a UA-stylesheet display:none, and .set-seg sets
              display:inline-flex, which wins -- it stayed on screen. */}
          {!readOnly && (
          <div className="set-seg">
            <button className={section === "system" ? "on" : ""} onClick={() => setSection("system")}>{tr("set.system")}</button>
            <button className={section === "ports" ? "on" : ""} onClick={() => setSection("ports")}>{tr("set.interfaces")}</button>
            {/* only the boards with a Marvell switch in front of the packet
                engine have this; <args><cpss> is how they say so */}
            {hasCpss && (
              <button className={section === "switchif" ? "on" : ""}
                onClick={() => setSection("switchif")}>{tr("set.switchIf")}</button>
            )}
            <button className={section === "packet" ? "on" : ""} onClick={() => setSection("packet")}>{tr("set.packet")}</button>
            <button className={section === "modules" ? "on" : ""} onClick={() => setSection("modules")}>{tr("set.modules")}</button>
            <button className={section === "auth" ? "on" : ""} onClick={() => setSection("auth")}>{tr("set.auth")}</button>
            <button className={section === "logging" ? "on" : ""} onClick={() => setSection("logging")}>{tr("set.logging")}</button>
            <button className={section === "services" ? "on" : ""} onClick={() => setSection("services")}>{tr("set.services")}</button>
            <button className={section === "alerts" ? "on" : ""} onClick={() => setSection("alerts")}>{tr("set.alerts")}</button>
            {isAdmin && <button className={section === "backup" ? "on" : ""} onClick={() => setSection("backup")}>{tr("set.backup")}</button>}
            {isAdmin && <button className={section === "firmware" ? "on" : ""} onClick={() => setSection("firmware")}>{tr("set.firmware")}</button>}
            <button className={section === "raw" ? "on" : ""} onClick={() => setSection("raw")}>{tr("set.rawXml")}</button>
          </div>
          )}
          {/* refresh whichever section is on screen — they read different endpoints.
              Left out for a read-only account: the one card it is shown reads
              nothing this would re-read. */}
          {!readOnly && (
          <button className="sys-refresh" disabled={state === "loading"}
            onClick={() => {
              getConfig(true);          // refresh means re-read, not reuse the cache
              if (section === "ports") { setPorts(null); loadPorts(); setGaInfo(null); }
              else if (section === "system" || section === "packet") {
                setSys(null); loadSys();
                // the management addresses are parsed out of the raw config
                if (section === "system") { setZones([]); loadZones(); setEditingRaw(false); load(); }
                if (section === "packet") { setHb(null); loadHeartbeat(); }
              }
              else if (section === "services") { setSvc(null); loadServices(); }
              else if (section === "logging") { setLg(null); loadLogging(); }
              else if (section === "auth") { setViews(null); loadViews(); setLl(null); }
              else if (section === "alerts") { setAlRules(null); loadAlertRules(); setMail(null); setMailTest(null); }
              else { setEditingRaw(false); load(); }
            }}>
            {state === "loading" ? tr("set.loading") : tr("set.load")}</button>
          )}
        </div>
      </div>

      {/* an index of one card is not an index */}
      {!readOnly && <CardJump rootRef={pageRef} section={section} />}
      </div>

      {state === "error" && <div className="sys-err">{tr("set.loadFailed")}: {errMsg}</div>}
      {submit.state === "error" && <div className="sys-err">{tr("set.submitFailed")}: {submit.msg}</div>}
      {submit.state === "ok" && <div className="set-ok-banner">{tr("set.applied")}</div>}
      {/* The same state where it is seen: the Apply buttons sit on cards far
          down the page, and the banner above is out of view from there. The
          device takes a few seconds over a configuration, and nothing on the
          page moved while it did. */}
      {searchOpen && <SettingsSearch t={tr} lang={lang} needs={needs} query={setQ} setQuery={setSetQ} onClose={() => setSearchOpen(false)}
        onGo={(r, key) => { setSearchOpen(false); setSeekMiss(""); setSection(r.s); setSeek({ s: r.s, t: r.t, key }); }} />}
      {seekMiss && submit.state === "idle" && <div className="set-toast error" role="status">{tr("ssrch.miss").replace("{x}", seekMiss)}</div>}
      {submit.state !== "idle" && (
        <div className={"set-toast " + submit.state} role="status" aria-live="polite">
          {submit.state === "sending" && <><Spinner inline label={tr("set.applying")} /> {tr("set.applying")}</>}
          {submit.state === "ok" && tr("set.applied")}
          {submit.state === "error" && <>{tr("set.submitFailed")}: {submit.msg}
            <button className="set-toast-x" aria-label="close" onClick={() => setSubmit({ state: "idle", msg: "" })}>×</button></>}
        </div>
      )}

      {section === "switchif" && (
        <div className="set-forms">
          {/* First, because when the switch has died this is the only thing on
              the page worth reading: everything below it reports a switch that
              is not answering. */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.cpssSvc")}</h3>
            <p className="set-hint">{tr("set.cpssSvcNote")}</p>
            <div className="cpss-state">
              <span className={"tf-link " + (!cpssSvc?.known ? "" : cpssSvc.running && !cpssSvc.broken ? "up" : "down")}>
                {!cpssSvc ? tr("set.loading")
                  : !cpssSvc.known ? tr("set.cpssUnknown")
                  : cpssSvc.running && !cpssSvc.broken ? tr("set.cpssRunning") : tr("set.cpssStopped")}
              </span>
              {cpssSvc?.known && <>
                {cpssSvc.sub && <span className="mono dim">{cpssSvc.sub}</span>}
                {cpssSvc.pid && <span className="mono dim">PID {cpssSvc.pid}</span>}
                {cpssSvc.since && <span className="dim">{tr("set.cpssSince")} {cpssSvc.since}</span>}
                {cpssSvc.enabled && <span className="dim">{tr("set.cpssBoot")}: {cpssSvc.enabled}</span>}
              </>}
              <button className="copy-btn" disabled={swWait > 0} onClick={() => { setCpssSvc(null); loadCpssSvc(); }}>
                {tr("set.load")}</button>
              <button className="sys-refresh" disabled={submit.state === "sending" || swWait > 0}
                onClick={() => setConfirm({ kind: "cpssRestart" })}>{tr("set.cpssRestart")}</button>
            </div>
            {cpssSvc?.known && cpssSvc.broken &&
              <p className="set-hint warn">{tr("set.cpssDownNote")}</p>}
          </section>

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.switchIf")}</h3>
            <p className="set-hint">{tr("set.switchIfNote")}</p>
            {/* Which of the two config files the switch is reading. Changing it
                repoints the symlink and restarts the switch, so it is a
                confirmation rather than a plain toggle. */}
            <div className="set-grid">
              <label className="ml"><span>{tr("set.switchMode")}</span>
                <select value={gaOpen ? "grism-a" : liveMode} disabled={submit.state === "sending" || swWait > 0}
                  onChange={(e) => chooseSwitchMode(e.target.value)}>
                  {SWITCH_MODES.filter((m) => m !== "grism-a" || gaInfo || liveMode === m).map((m) => <option key={m} value={m}>{tr("set.switchMode." + m)}</option>)}
                </select></label>
            </div>
            {(() => {
              /* The switch reads a file other than the mode's own, or <args>
                 records another mode: say which, since the page follows the switch. */
              const issue = switchModeIssue(cpssSvc?.config, switchMode);
              const modeName = (m) => (SWITCH_MODES.includes(m) ? tr("set.switchMode." + m) : m);
              return issue && <p className="set-hint warn sw-mode-issue">{issue.kind === "file"
                ? tr("set.switchModeOtherFile").replace("{file}", issue.file)
                : tr("set.switchModeArgs").replace("{mode}", modeName(issue.mode)).replace("{configured}", modeName(issue.configured))}</p>;
            })()}
            <p className="set-hint">{tr("set.switchRestartNote").replace("{n}", String(SWITCH_RESTART_SECONDS))}</p>
            {swErr && <div className="sys-err">{tr("set.loadFailed")}: {swErr}</div>}
          </section>

          {gaInfo && (gaOpen || liveMode === "grism-a") &&
            <SwitchGrisma info={gaInfo} active={liveMode === "grism-a"} locked={submit.state === "sending" || swWait > 0} tr={tr} lang={lang}
              onCancel={() => setGaOpen(false)} onApply={(r) => (r.switch === "kept" ? grismaServerChanged(r) : switchChanged("grism-a", r.engine))} />}
          {gaLeave && <GrismaPlan plan={gaLeave} busy={submit.state === "sending"} tr={tr} lang={lang} onYes={() => leaveGrisma(false)} onNo={() => setGaLeave(null)} />}

          {gaOpen ? null : liveMode !== "custom" ? (
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.switchPorts")}</h3>
              {swRows === null ? <Spinner label={tr("set.switchLoading")} /> : (() => {
                const changed = switchIfaceChanged(swBase ?? [], swRows);
                const victims = bondVictims(swRows);
                const forced = new Set(Object.values(victims).flatMap((b) => b.ports));
                const setRow = (name, patch) => setSwRows((rows) =>
                  rows.map((r) => r.name === name ? { ...r, ...patch } : r));
                return (<>
                  <div className="tf-table-wrap">
                    <table className="tf-table">
                      <thead><tr>
                        <th>{tr("set.switchPort")}</th>
                        <th>{tr("tf.link")}</th><th>{tr("tf.speed")}</th><th>FEC</th>
                        <th>{tr("set.switchGbicPn")}</th><th>{tr("set.switchGbicSn")}</th>
                        <th>{tr("set.switchRx")}</th><th>{tr("set.switchTx")}</th>
                        <th>{tr("set.enabled")}</th>
                      </tr></thead>
                      <tbody>
                        {swRows.map((r) => {
                          /* A port one of its neighbours has taken the lanes of.
                             Its own settings mean nothing until that one drops
                             back below 40G, so they are shown but not offered. */
                          const link = liveMode === "grism-a" && (gaInfo?.trunks ?? []).some((t) => t.port === r.name);
                          const eaten = forced.has(r.name) || link;   // a link to a GRISM-A is set on its own card
                          return (
                          <tr key={r.name} className={link || (r.enable && !eaten) ? "" : "port-off"}>
                            <td className="tf-name mono">{r.name}{link && <span className="ga-tag">{"GRISM-A"}</span>}</td>
                            <td>{<span className={"tf-link " + (r.link ? "up" : "down")}>
                              {r.link ? tr("tf.up") : tr("tf.down")}</span>}
                              {!eaten && switchPortNotBuilt(r) &&
                                <span className="sw-notbuilt" title={tr("set.switchNotBuiltTip")}>{tr("set.switchNotBuilt")}</span>}</td>
                            <td><select value={r.speed} disabled={eaten}
                              onChange={(e) => setRow(r.name, switchSpeedPatch(r, e.target.value))}>
                              {[...new Set([r.speed, ...r.speedSupport])].filter(Boolean)
                                .map((v) => <option key={v} value={v}>{fmtSpeed(v)}</option>)}
                            </select></td>
                            <td><select value={r.fec} disabled={eaten}
                              onChange={(e) => setRow(r.name, { fec: e.target.value })}>
                              {[...new Set([r.fec, ...switchFecChoices(r)])].filter(Boolean)
                                .map((v) => <option key={v} value={v}
                                  disabled={v !== r.fec && !switchFecChoices(r).includes(v)}>
                                  {switchFecChoices(r).includes(v) || !SWITCH_FEC_BY_SPEED[r.speed] ? v : `${v} ✕`}</option>)}
                            </select>
                            {r.fecOper && r.link && r.fecOper !== r.fec &&
                              <div className="dim svc-ver">{tr("set.switchFecRuns").replace("{fec}", r.fecOper)}</div>}</td>
                            {/* the transceiver, as it identifies itself; empty
                                on an empty cage, which is a dash not a blank */}
                            <td className="mono svc-ver">{r.gbicPn || <span className="dim">—</span>}</td>
                            <td className="mono svc-ver">{r.gbicSn || <span className="dim">—</span>}</td>
                            <td className="mono svc-ver">{dbmText(r.rx) || <span className="dim">—</span>}</td>
                            <td className="mono svc-ver">{dbmText(r.tx) || <span className="dim">—</span>}</td>
                            <td><input type="checkbox" checked={r.enable} disabled={eaten}
                              onChange={(e) => setRow(r.name, { enable: e.target.checked })} /></td>
                          </tr>);
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* the back end forces these down whether the page says so or
                      not, so the page says so */}
                  {Object.entries(victims).map(([master, b]) => (
                    <p className="set-hint warn" key={master}>
                      {tr("set.switchBond").replace("{port}", master)
                        .replace("{speed}", fmtSpeed(b.speed)).replace("{ports}", b.ports.join(", "))}
                    </p>
                  ))}
                  {forced.size > 0 && <p className="set-hint">{tr("set.switchBondNote")}</p>}
                  {switchFecProblems(swRows, forced).map((r) => (
                    <p className="set-hint err" key={"fec" + r.name}>
                      {tr("set.switchFecBad").replace("{port}", r.name).replace("{speed}", fmtSpeed(r.speed))
                        .replace("{fec}", r.fec).replace("{ok}", switchFecChoices(r).join(" / "))}
                    </p>
                  ))}
                  <div className="set-actions">
                    <span className="set-changed">{changed.length
                      ? `${changed.length} ${tr("set.portsChanged")}` : ""}</span>
                    <button className="copy-btn" disabled={!changed.length}
                      onClick={() => setSwRows(swBase)}>{tr("set.revert")}</button>
                    <button className="sys-refresh"
                      disabled={submit.state === "sending" || swWait > 0 || !changed.length
                        || switchFecProblems(swRows, forced).length > 0}
                      onClick={() => setConfirm({ kind: "switchRows" })}>
                      {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                  </div>
                </>);
              })()}
            </section>
          ) : (
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.switchCustom")}</h3>
              <p className="set-hint">{tr("set.switchCustomNote")}</p>
              {swText === null ? <Spinner label={tr("set.switchLoading")} /> : (<>
                <textarea className="sw-custom mono" value={swText} spellCheck={false}
                  onChange={(e) => setSwText(e.target.value)} />
                <div className="set-actions">
                  <button className="copy-btn" disabled={swText === swTextBase}
                    onClick={() => setSwText(swTextBase)}>{tr("set.revert")}</button>
                  <button className="sys-refresh"
                    disabled={submit.state === "sending" || swWait > 0 || swText === swTextBase || !swText.trim()}
                    onClick={() => setConfirm({ kind: "switchCustom" })}>
                    {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                </div>
              </>)}
            </section>
          )}
        </div>
      )}

      {section === "ports" && (
        <div className="set-ports">
          <p className="page-note">{tr("set.portsNote")}</p>
          {!ports ? <p className="sys-note dim">{tr("set.loading")}</p> : (
            <>
              <section className="sys-card" id="sec-ports">
              <h3 className="sys-card-title">{tr("set.jumpPorts")}</h3>
              <div className="tf-table-wrap">
                <table className="tf-table">
                  <thead><tr>
                    <th className="tf-num">{tr("set.ifidx")}</th><th>{tr("set.port")}</th>
                    <th>{tr("set.portMac")}</th>
                    <th>{tr("tf.link")}</th><th>{tr("tf.speed")}</th>
                    <th>{tr("tf.desc")}</th><th>{tr("set.portSide")}</th><th>{tr("set.enabled")}</th>
                  </tr></thead>
                  <tbody>
                    {ports.map((p, i) => (
                      <tr key={p.name} className={p.enable ? "" : "port-off"}>
                        <td className="tf-num mono">{p.ifidx ?? "—"}</td>
                        <td className="tf-name">{p.name}
                          {p.type.toUpperCase() === "LOOP" && <span className="tf-side loop" title={tr("tf.loopTip")}>LOOP</span>}
                          {bypassPairOf[p.name] !== undefined &&
                            bypass[bypassPairOf[p.name]] !== undefined && (() => {
                            const pair = bypassHw.pairs.find((x) => x.n === bypassPairOf[p.name]);
                            const on = bypass[pair.n];
                            /* A button, not one of the staged fields beside it: every other control
                               on this page waits for Apply, and this one moves a relay as soon as it
                               is confirmed. */
                            return (
                              <button className={"tf-bypass as-toggle" + (on === true ? "" : " idle")}
                                disabled={bypassBusy === pair.n}
                                title={on === true ? tr("tf.bypassTip") : tr("set.bypassPairTip")}
                                onClick={() => setConfirm({ kind: "bypass", pair, on })}>
                                {bypassBusy === pair.n ? tr("set.bypassWorking")
                                  : on === true ? tr("tf.bypass")
                                  : tr("set.bypassPair") + " " + pair.n}
                              </button>
                            );
                          })()}
                        </td>
                        <td className="mono">{portMacs[p.name] || <span className="dim">—</span>}</td>
                        <td>{p.linkUp == null ? <span className="dim">—</span>
                          : <span className={"tf-link " + (p.linkUp ? "up" : "down")}>{p.linkUp ? tr("tf.up") : tr("tf.down")}</span>}</td>
                        <td className="mono">{p.speed ? fmtSpeed(p.speed) : "—"}</td>
                        <td>
                          <input className="port-desc" value={p.description}
                            {...(loopWord && p.type.toUpperCase() === "LOOP" && (portsBase?.[i]?.description ?? "") === "LOOP" ? { disabled: true, title: tr("set.loopDescTip") } : {})}
                            placeholder={tr("common.optional")}
                            onChange={(e) => setPorts((list) => list.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
                        </td>
                        <td>
                          {/* which side of the network the port faces: the country statistics
                              count the remote end of a flow once any port has one */}
                          <select className="port-side" value={p.side ?? ""} title={tr("set.portSideTip")}
                            onChange={(e) => setPorts((list) => list.map((x, j) => j === i ? { ...x, side: e.target.value } : x))}>
                            <option value="">{tr("set.portSideNone")}</option>
                            <option value="wan">WAN</option>
                            <option value="lan">LAN</option>
                          </select>
                        </td>
                        <td>
                          <input type="checkbox" checked={p.enable}
                            onChange={(e) => setPorts((list) => list.map((x, j) => j === i ? { ...x, enable: e.target.checked } : x))} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* the switch is the part that costs a restart, so say it before
                  the button rather than in the dialog only */}
              {portEnableChanged && <p className="set-hint warn">{tr("set.portsNeedReboot")}</p>}
              {sideChangedPorts(portsBase, ports).length > 0 && <p className="set-hint">{tr("set.portsSideReload")}</p>}
              <div className="set-actions">
                <span className="set-changed">{changedPorts(portsBase, ports).length > 0
                  ? `${changedPorts(portsBase, ports).length} ${tr("set.portsChanged")}` : ""}</span>
                <button className="copy-btn" disabled={changedPorts(portsBase, ports).length === 0}
                  onClick={() => setPorts(portsBase)}>{tr("set.revert")}</button>
                <button className="sys-refresh"
                  disabled={submit.state === "sending" || changedPorts(portsBase, ports).length === 0}
                  onClick={() => setConfirm({ kind: "ports" })}>
                  {submit.state === "sending" ? tr("set.submitting") : tr("set.applyPorts")}</button>
              </div>
              </section>

                  {/* Only a T12S can retune its QLMs, and only in fours. A group whose
                      speed the config does not report is left out rather than shown as
                      an unknown that the switch would then have to guess at.

                      Staged like the ports table above rather than applied per click:
                      one reboot covers all three groups, so let the user pick
                      everything first and pay for it once. */}
                  {speedHw && speedHw.groups.some((g) => speeds[g.name]) && (
                    <section className="sys-card set-speed" id="sec-speed">
                      <h3 className="sys-card-title">{tr("set.speedTitle")}</h3>
                      <p className="set-hint">{tr("set.speedNote")}</p>
                      {speedHw.groups.filter((g) => speeds[g.name]).map((g) => {
                        const picked = spDraft[g.name] ?? speeds[g.name];
                        const moved = picked !== speeds[g.name];
                        return (
                          <div className={"sp-row" + (moved ? " changed" : "")} key={g.name}>
                            <span className="sp-ports mono">{g.ports.join(" · ")}</span>
                            {/* spell out what it is still running as until Apply */}
                            <span className="sp-was">{moved
                              ? `${formatPortSpeed(speeds[g.name])} → ${formatPortSpeed(picked)}` : ""}</span>
                            <span className="sp-seg">
                              {PORT_SPEEDS.map((sp) => (
                                <button key={sp}
                                  className={"sp-opt" + (picked === sp ? " on" : "")}
                                  disabled={submit.state === "sending"}
                                  onClick={() => setSpDraft((d) => ({ ...d, [g.name]: sp }))}>
                                  {formatPortSpeed(sp)}
                                </button>
                              ))}
                            </span>
                          </div>
                        );
                      })}
                      <div className="set-actions">
                        <span className="set-changed">{spChanged.length
                          ? `${spChanged.length} ${tr("set.speedChanged")}` : ""}</span>
                        <button className="copy-btn" disabled={!spChanged.length}
                          onClick={() => setSpDraft(speeds)}>{tr("set.revert")}</button>
                        <button className="sys-refresh"
                          disabled={submit.state === "sending" || !spChanged.length}
                          onClick={() => setConfirm({ kind: "speed" })}>
                          {submit.state === "sending" ? tr("set.submitting") : tr("set.speedApply")}</button>
                      </div>
                    </section>
                  )}

                  {/* The HL1's QSFP56 cage: one 100G port, two 50G, four 25G or
                      10G ... as the boot firmware has it. Read-only for now: the
                      device reads the firmware's saved Setup out of its boot flash
                      and the change is still made in that firmware's console menu;
                      the page says so rather than offering a switch it cannot make. */}
                  {portMode && (
                    <section className="sys-card" id="sec-portmode">
                      <h3 className="sys-card-title">{tr("set.portModeTitle").replace("{cage}", portMode.cage || "")}</h3>
                      <p className="set-hint">{tr("set.portModeNote")}</p>
                      {/* the same figures block as the firmware card, the same table as the ports above */}
                      <div className="sess-figures">
                        <div><span className="sess-k">{tr("set.portModeNow")}</span>
                          <span className="sess-v mono">{portModeLabel(portMode)}</span></div>
                        <div><span className="sess-k">{tr("set.portModeBoard")}</span>
                          <span className="sess-v">{portMode.board_name || portMode.board}</span></div>
                      </div>
                      <div className="tf-table-wrap">
                        <table className="tf-table portmode-table">
                          {/* The lane is the cage's own number (what a breakout cable's legs
                              are labelled); the boot firmware's PORTM name is kept as a note,
                              since its P2..P5 read like GRISM's own port names and are not --
                              the GRISM port on each lane has its own column. */}
                          <thead><tr><th>{tr("set.portModeLane")}</th><th>{tr("set.portModePort")}</th><th>{tr("set.portModeProto")}</th><th>{tr("set.portModeSpeed")}</th><th>{tr("set.portModeLanes")}</th><th>FEC</th></tr></thead>
                          <tbody>
                            {(portMode.cage_portm || []).map((p) => (
                              <tr key={p.portm} style={p.speed ? undefined : { opacity: 0.55 }}>
                                <td>{tr("set.portModeLaneN").replace("{n}", String(p.lane ?? ""))}<span className="nf-faint mono" style={{ marginLeft: 6, fontSize: 11, opacity: 0.6 }}>{p.portm}</span></td>
                                <td className="mono">{p.port || "—"}</td>
                                <td className="mono">{p.protocol}</td>
                                <td>{laneSpeedLabel(p.speed)}</td>
                                <td>{p.lanes || "—"}</td>
                                <td>{p.fec || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {portMode.writable ? (
                        <>
                          <div className="sp-row">
                            <span className="sp-ports mono">{portMode.cage}</span>
                            <span className="sp-was">{pmWant.changed ? pmWant.label : ""}</span>
                            <span className="sp-seg">
                              {(portMode.modes || []).map((m) => (
                                <button key={m.mode} className={"sp-opt" + (pmWant.mode === m.mode ? " on" : "")}
                                  disabled={submit.state === "sending"}
                                  title={m.tried ? "" : tr("set.portModeUntried")}
                                  onClick={() => { setPmPick(m.mode); setPmFec(""); }}>{m.mode.replace("x", " × ")}{m.tried ? "" : " *"}</button>
                              ))}
                            </span>
                          </div>
                          {/* the FEC the lanes run: what the picked mode can take (the PAM4 modes RS-FEC alone); both ends must agree */}
                          <div className="sp-row" id="sec-portmode-fec">
                            <span className="sp-ports mono">FEC</span>
                            <span className="sp-was">{tr("set.portModeFecHint")}</span>
                            <span className="sp-seg">
                              {pmWant.fecs.map((c) => (
                                <button key={c} className={"sp-opt" + (pmWant.fec === c ? " on" : "")}
                                  disabled={submit.state === "sending" || pmWant.fecs.length < 2}
                                  onClick={() => setPmFec(c)}>{c === "0" ? tr("set.portModeFecNone") : (FEC_NAMES[c] || c)}</button>
                              ))}
                            </span>
                          </div>
                          <p className="set-hint">{tr("set.portModeWriteNote")}</p>
                          <div className="set-actions">
                            <button className="copy-btn" disabled={!pmWant.changed} onClick={() => { setPmPick(""); setPmFec(""); }}>{tr("set.revert")}</button>
                            <button className="sys-refresh" disabled={submit.state === "sending" || !pmWant.changed}
                              onClick={() => setConfirm({ kind: "portMode" })}>
                              {submit.state === "sending" ? tr("set.submitting") : tr("set.portModeApply")}</button>
                          </div>
                        </>
                      ) : <p className="set-hint">{tr("set.portModeHow")}</p>}
                    </section>
                  )}

                  {/* Virtual ports. Added and removed together, because the
                      device reboots to apply the change and doing it one row at
                      a time would cost a reboot each. */}
                  <section className="sys-card set-vport" id="sec-vport">
                    <h3 className="sys-card-title">{tr("set.vport")}</h3>
                    <p className="set-hint">{tr("set.vportNote")}</p>
                    {vports.length === 0 && vpAdds.length === 0 && (
                      <p className="sys-note dim">{tr("set.vportNone")}</p>
                    )}
                    {vports.map((v) => {
                      const gone = vpDeletes.includes(v.name);
                      return (
                        <div className={"vp-row" + (gone ? " gone" : "")} key={v.name}>
                          <span className="vp-name mono">{v.name}</span>
                          <span className="vp-ports mono">{v.ports || "—"}</span>
                          <span className="vp-vlan">{v.vlanid ? "VLAN " + v.vlanid : tr("set.vportNoVlan")}</span>
                          <button className={"copy-btn" + (gone ? " on" : "")}
                            onClick={() => setVpDeletes((d) => gone ? d.filter((x) => x !== v.name) : [...d, v.name])}>
                            {gone ? tr("set.vportUndo") : tr("common.delete")}</button>
                        </div>
                      );
                    })}
                    {vpAdds.map((a, i) => {
                      const mine = vpProblems.filter((x) => x.row === i);
                      return (
                        <div className="vp-row new" key={"add" + i}>
                          <label className="vp-f"><span>{tr("set.vportName")}</span>
                            <input value={a.name} placeholder="V3"
                              onChange={(e) => setVpAdd(i, { name: e.target.value.trim() })} /></label>
                          <label className="vp-f wide"><span>{tr("set.vportPorts")}</span>
                            <input value={a.ports} placeholder="P6,P7"
                              onChange={(e) => setVpAdd(i, { ports: e.target.value })} /></label>
                          <label className="vp-f"><span>{tr("set.vportVlan")} <b className="req">*</b></span>
                            <input value={a.vlanid} inputMode="numeric" placeholder="1–4094" required
                              aria-invalid={mine.some((x) => x.kind === "noVlan" || x.kind === "badVlan")}
                              onChange={(e) => setVpAdd(i, { vlanid: e.target.value.trim() })} /></label>
                          <button className="icon-btn" aria-label={tr("common.delete")}
                            onClick={() => setVpAdds((rows) => rows.filter((_, j) => j !== i))}>✕</button>
                          {mine.length > 0 && <p className="set-hint err">{vportProblemText(mine[0], tr)}</p>}
                        </div>
                      );
                    })}
                    <div className="set-actions">
                      <button className="copy-btn"
                        onClick={() => setVpAdds((rows) => [...rows,
                          nextVport(rows.at(-1) ?? vports.at(-1))])}>
                        {tr("set.vportAdd")}</button>
                      <span className="set-changed">{vpDirty
                        ? `${vpAdds.length} ${tr("set.vportAdded")} · ${vpDeletes.length} ${tr("set.vportRemoved")}` : ""}</span>
                      <button className="copy-btn" disabled={!vpDirty}
                        onClick={() => { setVpAdds([]); setVpDeletes([]); }}>{tr("set.revert")}</button>
                      <button className="sys-refresh"
                        disabled={submit.state === "sending" || !vpDirty || vpProblems.length > 0}
                        onClick={() => setConfirm({ kind: "vport" })}>
                        {submit.state === "sending" ? tr("set.submitting") : tr("set.vportApply")}</button>
                    </div>
                  </section>

                  {/* The switch those VPorts hang off. Its ports are what the
                      link lights really report, so the device has to be told
                      which of its VPorts is which port over there. */}
                  {(swA.length > 0 || (hasAdsnAgent(devModel) && swAdsn.length > 0)) && (
                  <section className="sys-card" id="sec-swmap">
                    <h3 className="sys-card-title">{tr("set.swMap")}</h3>
                    <p className={"set-hint" + (gaMap ? " sw-ga-note" : "")}>{tr(gaMap ? "set.swGaNote" : "set.swMapNote")}</p>
                    {gaMapWait && <Spinner label={tr("set.loading")} />}
                    {(gaMap?.links ?? []).map((l) => (
                      <div className="sw-srv sw-ga" key={l.server}>
                        <div className="sw-head">
                          <span className="sw-name">{"GRISM-A"}</span>
                          <span className="sw-slot mono">{l.server}</span>
                          <span className="ga-tag">{tr("set.swGa")}</span>
                          <button className="copy-btn sw-ga-go" onClick={() => setSection("switchif")}>{tr("set.swGaGo")}</button>
                        </div>
                        <p className="sw-ga-line"><b className="mono">{l.port}</b> <span className={l.ip ? "mono" : "dim"}>{l.ip || tr("set.swGaNoIp")}</span></p>
                        <p className="sw-ga-line"><span className="mono">{l.vports}</span> ↔ <span className="mono">{l.ports}</span> <span className="dim">{tr("set.swGaCount").replace("{n}", String(l.count))}</span></p>
                      </div>
                    ))}
                    {!gaMapWait && swA.map((srv, i) => (gaMap && !gaMap.edit.includes(srv.name) ? null :
                      <div className="sw-srv" key={srv.name}>
                        <div className="sw-head">
                          {/* what it is, not which slot it sits in -- though the
                              slot stays visible, since that is the name the
                              device and its log use */}
                          <span className="sw-name">{tr("set.swKind.sdn")}</span>
                          <span className="sw-slot mono">{srv.name}</span>
                          {/* both are SDN switches; what this picks is the
                              protocol the device speaks to one */}
                          {srv.hasAph && (
                            <select className="sw-kind-pick" value={aServerKind(srv)}
                              onChange={(e) => patchServer(setSwA, i, { aph: e.target.value === "aph" })}>
                              <option value="a">{tr("set.swProto.a")}</option>
                              <option value="aph">{tr("set.swProto.aph")}</option>
                            </select>
                          )}
                          <label className="set-check"><input type="checkbox" checked={srv.enable}
                            onChange={(e) => patchServer(setSwA, i, { enable: e.target.checked })} />
                            {tr("set.enabled")}</label>
                        </div>
                        <div className="set-grid">
                          <label className="ml"><span>{tr("set.swIp")}</span>
                            <input value={srv.ip} spellCheck="false"
                              onChange={(e) => patchServer(setSwA, i, { ip: e.target.value.trim() })} /></label>
                          <label className="ml"><span>{tr("set.swUser")}</span>
                            <input value={srv.user} spellCheck="false"
                              onChange={(e) => patchServer(setSwA, i, { user: e.target.value.trim() })} /></label>
                          {/* the config holds a hash, so the field starts empty
                              and only a new password is ever sent */}
                          <label className="ml"><span>{tr("set.swPass")}</span>
                            <input type="password" value={swPass[srv.name] ?? ""} autoComplete="new-password"
                              placeholder={tr("set.swPassKeep")}
                              onChange={(e) => setSwPass((o) => ({ ...o, [srv.name]: e.target.value }))} /></label>
                          <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.swInterval")}</span>
                            <input value={srv.interval} inputMode="numeric"
                              onChange={(e) => patchServer(setSwA, i, { interval: e.target.value.trim() })} /></label>
                        </div>
                        <SwitchMapping rows={srv.mapping} tr={tr} left={tr("set.swVport")} right={tr("set.swPort")}
                          leftKey="vport" rightKey="switchPort" placeholders={["V1", "P1"]}
                          problems={swProblems.filter((x) => x.scope === srv.name && x.row !== undefined)}
                          onPatch={(row, patch) => patchMapping(setSwA, i, row, patch)}
                          onAdd={() => addMapping(setSwA, i, ["vport", "switchPort"])}
                          onDrop={(row) => dropMapping(setSwA, i, row)} />
                      </div>
                    ))}
                    {/* The agent belongs to the boards that carry a switch of
                        their own; the shipped config has the block whatever the
                        model, and editing it elsewhere would be editing
                        something nothing reads. */}
                    {hasAdsnAgent(devModel) && swAdsn.map((srv, i) => (
                      <div className="sw-srv" key={srv.name}>
                        <div className="sw-head">
                          <span className="sw-name">{tr("set.swKind.cpss")}</span>
                          <span className="sw-slot mono">{srv.name}</span>
                          <label className="set-check"><input type="checkbox" checked={srv.enable}
                            onChange={(e) => patchServer(setSwAdsn, i, { enable: e.target.checked })} />
                            {tr("set.enabled")}</label>
                        </div>
                        <div className="set-grid">
                          <label className="ml"><span>{tr("set.swIp")}</span>
                            <input value={srv.ip} spellCheck="false"
                              onChange={(e) => patchServer(setSwAdsn, i, { ip: e.target.value.trim() })} /></label>
                          <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.swAgentPort")}</span>
                            <input value={srv.port} inputMode="numeric"
                              onChange={(e) => patchServer(setSwAdsn, i, { port: e.target.value.trim() })} /></label>
                          <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.swInterval")}</span>
                            <input value={srv.interval} inputMode="numeric"
                              onChange={(e) => patchServer(setSwAdsn, i, { interval: e.target.value.trim() })} /></label>
                        </div>
                        {gaMap ? <p className="sw-ga-line"><span className="mono">{gaRanges(srv.mapping.map((m) => m.vport))}</span> <span className="dim">{tr("set.swGaAgent")}</span></p> :
                        <SwitchMapping rows={srv.mapping} tr={tr} left={tr("set.swVport")} right={tr("set.swPortNo")}
                          leftKey="vport" rightKey="port" placeholders={["V0", "0"]}
                          problems={swProblems.filter((x) => x.scope === srv.name && x.row !== undefined)}
                          onPatch={(row, patch) => patchMapping(setSwAdsn, i, row, patch)}
                          onAdd={() => addMapping(setSwAdsn, i, ["vport", "port"])}
                          onDrop={(row) => dropMapping(setSwAdsn, i, row)} />}
                      </div>
                    ))}
                    {swProblems.filter((x) => x.row === undefined).map((x, i) => (
                      <p className="set-hint err" key={i}>{x.scope} — {tr("set.swErr." + x.kind)}</p>
                    ))}
                    <div className="set-actions">
                      <button className="copy-btn" disabled={!swDirty}
                        onClick={() => { const [a, d] = JSON.parse(swKey); setSwA(a); setSwAdsn(d); setSwPass({}); }}>
                        {tr("set.revert")}</button>
                      <button className="sys-refresh"
                        disabled={submit.state === "sending" || !swDirty ||
                          swProblems.some((x) => !x.warn)}
                        onClick={applySwitchServers}>
                        {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                    </div>
                  </section>
                  )}
            </>
          )}
        </div>
      )}

      {section === "system" && (
        <div className="set-forms">
          {/* The management addresses come first: they are what a new box needs
              set before anything else on this page is reachable. One card with a
              row per interface rather than a card each -- three near-identical
              cards made the section look like it had three separate subjects,
              and gave the index three chips that all meant the same thing. */}
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.mgmtIP")}</h3>
            {ifaces.map((it, idx) => (
              <div className="mgmt-row" key={it.role}>
                <div className="mgmt-head">
                  <span className="mgmt-name">{it.fields.name || it.role}</span>
                  <span className="set-role">{tr("set.role")}: {it.role}</span>
                  <label className="set-enable"><input type="checkbox" checked={it.fields.enable === "True"}
                    onChange={(e) => setIfaceField(idx, "enable", e.target.checked ? "True" : "False")} /> {tr("set.enabled")}</label>
                </div>
                <div className="set-grid">
                  {[["ip","set.ip",false],["netmask","set.netmask",false],["gateway","set.gateway",false],["eth","set.eth",true]].map(([k, lbl, ro]) => (
                    <label className="set-field" key={k}><span>{tr(lbl)}</span>
                      {ro
                        ? <input className="ro" value={it.fields[k]} readOnly tabIndex={-1} />
                        : <input value={it.fields[k]} onChange={(e) => setIfaceField(idx, k, e.target.value)} />}
                    </label>
                  ))}
                </div>
                <div className="set-actions">
                  <button className="sys-refresh" disabled={submit.state === "sending"}
                    onClick={() => setConfirm({ kind: "ip", iface: it })}>
                    {submit.state === "sending" ? tr("set.submitting") : tr("set.applyIP")}</button>
                </div>
              </div>
            ))}
          </section>

          {/* the Xtunnel addresses on data ports, where the device's configuration has them */}
          {xt.length > 0 && (
            <section className="sys-card" id="sec-xtunnel">
              <h3 className="sys-card-title">{tr("set.xtTitle")}</h3>
              <p className="set-hint">{tr("set.xtNote")}</p>
              {xt.map((it, idx) => (
                <div className="mgmt-row" key={it.role}>
                  <div className="mgmt-head">
                    <span className="mgmt-name">{tr("set.xtRow").replace("{n}", String(idx + 1))}</span>
                    <span className="set-role">{tr("set.role")}: {it.role}</span>
                    <label className="set-enable"><input type="checkbox" checked={/^true$/i.test(it.fields.enable)}
                      onChange={(e) => setXtField(idx, "enable", e.target.checked ? "True" : "False")} /> {tr("set.enabled")}</label>
                  </div>
                  <div className="set-grid">
                    <label className="set-field"><span>{tr("set.xtPort")}</span>
                      <select value={it.fields.name} onChange={(e) => setXtField(idx, "name", e.target.value)}>
                        {!it.fields.name && <option value="">—</option>}
                        {[...new Set([...(portOptions || []), it.fields.name].filter(Boolean))].map((p) => <option key={p} value={p}>{p}</option>)}
                      </select></label>
                    {[["ip", "set.ip", ""], ["netmask", "set.netmask", ""], ["gateway", "set.gateway", tr("common.optional")]].map(([k, lbl, ph]) => (
                      <label className="set-field" key={k}><span>{tr(lbl)}</span>
                        <input value={it.fields[k]} placeholder={ph} onChange={(e) => setXtField(idx, k, e.target.value)} /></label>
                    ))}
                  </div>
                  {xtIssues[idx].length > 0 && <p className="set-hint err">{xtIssues[idx].map((k) => tr(k)).join(";")}</p>}
                </div>
              ))}
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || xtChanged.length === 0 || xtIssues.some((x) => x.length)}
                  onClick={() => setConfirm({ kind: "xtunnel" })}>{submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
              </div>
            </section>
          )}

          {/* the storage volumes: H2 and the like mounted from here, at once where the engine allows */}
          <StorageCard tr={tr} lang={lang} fwVersion={fw.version} ifaces={ifaces} getConfig={getConfig}
            onSaveReboot={(xml) => submitAndReboot(xml, { title: tr("stg.rebooting"), body: tr("stg.rebootingBody"), phaseKey: "stg.phase." })} />

          {!sys ? <p className="sys-note dim">{tr("set.loading")}</p> : (<>
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.timeServers")}</h3>
              <p className="set-hint">{tr("set.timeServersNote")}</p>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.primary")}</span>
                  <input value={sys.timeServer ?? ""} placeholder="216.239.35.0"
                    onChange={(e) => setSysField("timeServer", e.target.value)} /></label>
                <label className="ml"><span>{tr("set.secondary")}</span>
                  <input value={sys.timeServer2 ?? ""} placeholder={tr("common.optional")}
                    onChange={(e) => setSysField("timeServer2", e.target.value)} /></label>
              </div>
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || !sysDirty(["timeServer", "timeServer2"])}
                  onClick={() => setConfirm({ kind: "args", keys: ["timeServer", "timeServer2"] })}>{tr("set.apply")}</button>
              </div>
            </section>

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.timezone")}</h3>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.timezone")}</span>
                  <select value={zone} onChange={(e) => setZone(e.target.value)}>
                    {zone === "" && <option value="">{tr("set.pickZone")}</option>}
                    {zones.map((z) => <option key={z} value={z}>{z}</option>)}
                  </select></label>
              </div>
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || !zone || zone === zoneBase}
                  onClick={() => setConfirm({ kind: "zone" })}>{tr("set.apply")}</button>
              </div>
            </section>

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.nameServers")}</h3>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.primary")}</span>
                  <input value={sys.resolveNameServer ?? ""} placeholder="8.8.8.8"
                    onChange={(e) => setSysField("resolveNameServer", e.target.value)} /></label>
                <label className="ml"><span>{tr("set.secondary")}</span>
                  <input value={sys.resolveNameServer2 ?? ""} placeholder={tr("common.optional")}
                    onChange={(e) => setSysField("resolveNameServer2", e.target.value)} /></label>
              </div>
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || !sysDirty(["resolveNameServer", "resolveNameServer2"])}
                  onClick={() => setConfirm({ kind: "args", keys: ["resolveNameServer", "resolveNameServer2"] })}>{tr("set.apply")}</button>
              </div>
            </section>
            <section className="sys-card danger-card">
              <h3 className="sys-card-title">{tr("set.power")}</h3>
              <p className="set-hint">{tr("set.powerNote")}</p>
              <div className="set-actions">
                <button className="del" disabled={submit.state === "sending"}
                  onClick={() => setConfirm({ kind: "reboot" })}>{tr("set.reboot")}</button>
                <button className="del" disabled={submit.state === "sending"}
                  onClick={() => setConfirm({ kind: "halt" })}>{tr("set.halt")}</button>
              </div>
            </section>
          </>)}
        </div>
      )}

      {section === "packet" && (
        <div className="set-forms">
          {!sys ? <p className="sys-note dim">{tr("set.loading")}</p> : (<>
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.flow")}</h3>
              <p className="set-hint">{tr("set.flowNote")}</p>
              <div className="set-checks">
                <label className="set-check"><input type="checkbox" checked={!!sys.flow}
                  onChange={(e) => setSysField("flow", e.target.checked)} /> {tr("set.flowV4")}</label>
                <label className="set-check"><input type="checkbox" checked={!!sys.flowv6}
                  onChange={(e) => setSysField("flowv6", e.target.checked)} /> {tr("set.flowV6")}</label>
              </div>
              {/* Neither figure is the number of sessions. Say what each one
                  works out to, and show the arithmetic -- someone checking a
                  capacity against a datasheet needs to see where it came from,
                  not just trust a total. */}
              {(() => {
                const perCore = firmwareRestartsOnly(fw.version);
                const cores = Number(rawCfg?.args?.cores);
                const cap = (v, family) => {
                  const c = flowTableCapacity(v, { family, cores, perCore });
                  if (!c) return null;
                  const bits = [];
                  if (c.buckets > 1) bits.push(`${c.buckets}`);
                  if (c.workers > 1) bits.push(`${c.workers}`);
                  /* Exact, not 2.40M: this is the figure someone checks against
                     a datasheet. And no "(150000)" when there was no sum to
                     show -- the working only earns its place when it changes
                     the answer. */
                  return tr(bits.length ? "set.flowReal" : "set.flowRealPlain")
                    .replace("{sum}", c.total.toLocaleString())
                    .replace("{how}", [String(v), ...bits].join(" × "));
                };
                const v4 = cap(sys.flowCacheBaseSize, "v4");
                const v6 = cap(sys.flowv6TableSize, "v6");
                return (<>
                  <div className="set-grid">
                    <label className="ml"><span>{tr("set.flowV4Size")}</span>
                      <input type="number" min="0" value={sys.flowCacheBaseSize ?? 0}
                        onChange={(e) => setSysField("flowCacheBaseSize", Number(e.target.value) || 0)} />
                      {v4 && <em className="set-derived">{v4}</em>}</label>
                    <label className="ml"><span>{tr("set.flowV6Size")}</span>
                      <input type="number" min="0" value={sys.flowv6TableSize ?? 0}
                        onChange={(e) => setSysField("flowv6TableSize", Number(e.target.value) || 0)} />
                      {v6 && <em className="set-derived">{v6}</em>}</label>
                  </div>
                  {/* replaceAll: both placeholders occur twice in the note, and
                      a plain replace() only ever changes the first. */}
                  <p className="set-hint">{tr(perCore ? "set.flowSizeNoteR" : "set.flowSizeNote")
                    .replaceAll("{n}", String(FLOW_CACHE_NODE_TOP))
                    .replaceAll("{cores}", Number.isFinite(cores) && cores > 1 ? String(cores - 1) : "?")}</p>
                </>);
              })()}
              {lg && (<>
                <div className="oattr-subhead">{tr("set.flowTimeouts")}</div>
                <p className="set-hint">{tr("set.flowTimeoutsNote")}</p>
                <div className="set-grid">
                  {[["active_timeout", "set.lgActive"], ["inactive_timeout", "set.lgInactive"],
                    ["tcp_fin_rst_timeout", "set.lgFinRst"]].map(([k, lbl]) => (
                    <label className="ml" style={{ flex: "0 1 170px" }} key={k}><span>{tr(lbl)}</span>
                      <input type="number" min="0" value={lg.netflow[k]}
                        onChange={(e) => setLg((o) => ({ ...o, netflow: { ...o.netflow, [k]: Number(e.target.value) || 0 } }))} /></label>
                  ))}
                </div>
              </>)}
              {/* The country page is a by-product of the flow table, and this is the
                  one setting it needs: which addresses are this site's own. Any entry
                  switches the page to counting the remote end of each flow. */}
              <div className="oattr-subhead">{tr("set.ctryLocal")}</div>
              <p className="set-hint">{tr("set.ctryLocalNote")}</p>
              <div className="set-grid">
                <label className="ml" style={{ flex: "1 1 420px" }}><span>{tr("set.ctryLocalNets")}</span>
                  <input type="text" value={sys.countryLocalNetworks ?? ""}
                    placeholder="203.0.113.0/24, 198.51.100.7, 2001:db8::/32"
                    onChange={(e) => setSysField("countryLocalNetworks", e.target.value)} /></label>
              </div>
              <CountryPorts cfg={rawCfg} descs={portDescs} nets={sys.countryLocalNetworks} value={sys.countryPorts} onChange={(v) => setSysField("countryPorts", v)} tr={tr} />
              {flowProblems(sys).length > 0 && (
                <ul className="problem-list">
                  {flowProblems(sys).map((p, i) => <li key={i}><code>{p.scope}</code> — {pageMsg(p.msg, lang)}</li>)}
                </ul>
              )}
              <div className="set-actions">
                <button className="sys-refresh"
                  disabled={submit.state === "sending" || flowProblems(sys).length > 0 || !(sysDirty(FLOW_ARGS) || lgDirty)}
                  onClick={() => setConfirm({ kind: "flow" })}>{tr("set.apply")}</button>
              </div>
            </section>

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.dedup")}</h3>
              <p className="set-hint">{tr("set.dedupNote")}</p>
              <label className="set-check"><input type="checkbox" checked={!!sys.deduplication}
                onChange={(e) => setSysField("deduplication", e.target.checked)} /> {tr("set.dedupOn")}</label>
              {(() => {
                /* Which ports get deduplicated. Empty is not "none": the
                   firmware then dedupes every port except LOOP ones, which it
                   skips on purpose. A named LOOP port is deduplicated, so the
                   list offers them too. */
                const known = dataPortNames(rawCfg, { includeLoop: true, enabledOnly: true });
                const chosen = parsePortList(sys.deduplicationPorts);
                const ports = [...new Set([...known, ...chosen])];
                const probs = dedupProblems(sys, known);
                return (<>
                  <div className="sdw-ports">
                    <span className="sdw-ports-label">{tr("set.dedupPorts")}</span>
                    {ports.length === 0
                      ? <span className="dim">{tr("set.loading")}</span>
                      : <CheckAccordion label={tr("set.dedupAllPorts")} alwaysMulti t={tr}
                          items={ports.map((n) => ({ id: n, b: n, sub: portDescs[n] ?? "", on: chosen.includes(n) }))}
                          onToggle={(n) => setSysField("deduplicationPorts", togglePortInList(sys.deduplicationPorts, n))}
                          onSetOne={(n) => setSysField("deduplicationPorts", n ?? "")}
                          onAll={(on) => setSysField("deduplicationPorts", on ? formatPortList(ports) : "")} />}
                  </div>
                  <p className="set-hint">{chosen.length ? tr("set.dedupSomeNote") : tr("set.dedupAllNote")}</p>
                  {probs.map((x, i) => (
                    <p className="set-hint err" key={i}>{tr("set.sdwanUnknownPort")} {x.port}</p>
                  ))}
                  <div className="set-actions">
                    <button className="copy-btn" disabled={!sysDirty(["deduplication", "deduplicationPorts"])}
                      onClick={() => setSys((o) => ({ ...o, deduplication: sysBase.deduplication,
                        deduplicationPorts: sysBase.deduplicationPorts }))}>{tr("set.revert")}</button>
                    <button className="sys-refresh"
                      disabled={submit.state === "sending" || !sysDirty(["deduplication", "deduplicationPorts"])}
                      onClick={() => setConfirm({ kind: "args", keys: ["deduplication", "deduplicationPorts"] })}>{tr("set.apply")}</button>
                  </div>
                </>);
              })()}
            </section>

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.reassembly")}</h3>
              <p className="set-hint">{tr("set.reassemblyNote")}</p>
              {[["ipFragmentCorrelation", "set.ipFrag"], ["tcpSegmentDataReassemble", "set.tcpSeg"], ["quicInitialReassemble", "set.quicInit"], ["sctpDataChunkReconstruct", "set.sctpChunk"]].map(([k, lbl]) => (
                <React.Fragment key={k}>
                  <label className="set-check"><input type="checkbox" checked={!!sys[k]}
                    onChange={(e) => setSysField(k, e.target.checked)} /> {tr(lbl)}</label>
                  {/* QUIC is the one switch whose effect is not obvious from its name: it
                      decrypts rather than reorders, so it gets a note of its own. */}
                  {k === "quicInitialReassemble" && <p className="set-hint">{tr("set.quicInitNote")}</p>}
                </React.Fragment>
              ))}
              <div className="set-actions">
                <button className="sys-refresh"
                  disabled={submit.state === "sending" || !sysDirty(["ipFragmentCorrelation", "tcpSegmentDataReassemble", "quicInitialReassemble", "sctpDataChunkReconstruct"])}
                  onClick={() => setConfirm({ kind: "args", keys: ["ipFragmentCorrelation", "tcpSegmentDataReassemble", "quicInitialReassemble", "sctpDataChunkReconstruct"] })}>{tr("set.apply")}</button>
              </div>
            </section>

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.liveUpdate")}</h3>
              <p className="set-hint">{tr("set.liveUpdateNote")}</p>
              <label className="set-check"><input type="checkbox" checked={!!sys.tryRunXmltoGdp}
                onChange={(e) => setSysField("tryRunXmltoGdp", e.target.checked)} /> {tr("set.liveUpdateOn")}</label>
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || !sysDirty(["tryRunXmltoGdp"])}
                  onClick={() => setConfirm({ kind: "args", keys: ["tryRunXmltoGdp"] })}>{tr("set.apply")}</button>
              </div>
            </section>


            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.inTunnels")}</h3>
              <p className="set-hint">{tr("set.inTunnelsNote")}</p>
              <div className="set-checks">
                {TUNNELS.map((k) => (
                  <label className="set-check" key={k}><input type="checkbox" checked={!!sys["tun_" + k]}
                    onChange={(e) => setSysField("tun_" + k, e.target.checked)} /> {k}</label>
                ))}
              </div>
              <div className="set-actions">
                <button className="sys-refresh"
                  disabled={submit.state === "sending" || !sysDirty(TUNNELS.map((k) => "tun_" + k))}
                  onClick={() => setConfirm({ kind: "tunnels" })}>{tr("set.apply")}</button>
              </div>
            </section>

            {/* Heartbeat lives here rather than in a tab of its own: it is one more
                thing the box does to traffic, and it is short enough to read in place. */}
          {!hb ? <p className="sys-note dim">{tr("set.loading")}</p> : (
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.heartbeat")}</h3>
              <p className="set-hint">{tr("set.heartbeatNote")}</p>
              {/* The status is not only for reading: a filter can test it, which
                  is how a missed target becomes a routing decision. */}
              <p className="set-hint">{tr("set.hbFilterHint")} <code>heartbeat.target.miss.id</code></p>
              <label className="set-check"><input type="checkbox" checked={hb.enable}
                onChange={(e) => setHbField("enable", e.target.checked)} /> {tr("set.hbEnable")}</label>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.hbFrequency")}</span>
                  <input type="number" min="1" value={hb.frequency}
                    onChange={(e) => setHbField("frequency", e.target.value)} /></label>
                <label className="ml"><span>{tr("set.hbTimeouts")}</span>
                  <input type="number" min="1" value={hb.maxAllowTimeouts}
                    onChange={(e) => setHbField("maxAllowTimeouts", e.target.value)} /></label>
              </div>

              <div className="hb-targets">
                {/* Disabled targets stay in the document (they're still submitted) but
                    aren't shown — removing one just switches it off. */}
                <div className="oattr-subhead">{tr("set.hbTargets")} ({hb.targets.filter((t) => t.enable).length})</div>
                {hb.targets.filter((t) => t.enable).length === 0 && <p className="out-empty">{tr("set.hbNoTargets")}</p>}
                {hb.targets.map((t, i) => t.enable && (
                    <div className="hb-target" key={i}>
                      <div className="hb-target-head">
                        {(() => {
                          const row = hbRows.find((r) => r.index === i);   // ids may repeat, places do not
                          return row === undefined
                            ? <span className="hb-state dim">{tr("set.hbUnknown")}</span>
                            : <span className={"hb-state " + (row.up ? "up" : "down")}>
                                <span className="dot" />{row.up ? tr("set.hbUp") : tr("set.hbDown")}</span>;
                        })()}
                        <button className="del" onClick={() => setHbTarget(i, { enable: false })}>
                          {tr("common.delete")}</button>
                      </div>
                      <div className="set-grid">
                        <label className="ml" style={{ flex: "0 1 110px" }}><span>ID</span>
                          <input type="number" min="0" value={t.id}
                            onChange={(e) => setHbTarget(i, { id: Number(e.target.value) || 0 })} /></label>
                        <label className="ml" style={{ flex: "0 1 140px" }}><span>{tr("set.hbSend")}</span>
                          <PortSelect value={t.sendPort} options={portOptions} descs={portDescs}
                            onChange={(v) => setHbTarget(i, { sendPort: v })} invalid={!t.sendPort} /></label>
                        <label className="ml" style={{ flex: "0 1 140px" }}><span>{tr("set.hbReceive")}</span>
                          <PortSelect value={t.receivePort} options={portOptions} descs={portDescs}
                            onChange={(v) => setHbTarget(i, { receivePort: v })} invalid={!t.receivePort} /></label>
                        <label className="ml"><span>{tr("tf.desc")}</span>
                          <input value={t.description} placeholder={tr("common.optional")}
                            onChange={(e) => setHbTarget(i, { description: e.target.value })} /></label>
                      </div>
                      <label className="ml hb-data"><span>{tr("set.hbPacket")}</span>
                        <textarea value={t.packetData} spellCheck={false} rows={2}
                          onChange={(e) => setHbTarget(i, { packetData: e.target.value.replace(/\s+/g, "") })} /></label>
                    </div>
                ))}
                {/* a new target takes the slot it will occupy among the enabled ones */}
                <button className="add-btn" onClick={() => setHb((o) => ({ ...o,
                  targets: insertHeartbeatTarget(o.targets,
                    mkHeartbeatTarget(Math.max(0, ...o.targets.map((x) => x.id)) + 1)) }))}>
                  {tr("set.hbAddTarget")}</button>
              </div>

              {heartbeatProblems({ ...hb, targets: hb.targets.filter((t) => t.enable) }).length > 0 && (
                <ul className="problem-list">
                  {heartbeatProblems({ ...hb, targets: hb.targets.filter((t) => t.enable) }).map((p, i) => <li key={i}><code>{p.scope}</code> — {pageMsg(p.msg, lang)}</li>)}
                </ul>
              )}
              <div className="set-actions">
                <button className="copy-btn" disabled={!hbDirty} onClick={() => setHb(hbBase)}>{tr("set.revert")}</button>
                <button className="sys-refresh" disabled={submit.state === "sending" || !hbDirty || heartbeatProblems({ ...hb, targets: hb.targets.filter((t) => t.enable) }).length > 0}
                  onClick={() => setConfirm({ kind: "heartbeat" })}>{tr("set.apply")}</button>
              </div>
            </section>
          )}

            {/* MEC. S1AP correlation and the GTP side of it: the item table is
                built while s1cCorrelation is on, the flow extension can carry
                the GTP tunnel header, and a cron sweep drops entries that have
                gone idle. The GTP decapsulation flag is the same one the
                In-tunnel card shows, deliberately -- correlating GTP without
                decapsulating it correlates nothing. */}
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.mec")}</h3>
              <p className="set-hint">{tr("set.mecNote")}</p>
              {(() => {
                const problems = mecProblems(sys);
                const MEC_SWITCHES = ["s1cCorrelation", "tun_GTP", "flowExtensionGtpTunnelhdr"];
                const mecOn = MEC_SWITCHES.filter((k) => !!sys[k]).length;
                const mecAllOn = mecOn === MEC_SWITCHES.length;
                const mecMixed = mecOn > 0 && !mecAllOn;
                const cronErr = problems.find((x) => x.scope === "cron");
                const maxErr = problems.find((x) => x.scope === "max");
                const bitsErr = problems.find((x) => x.scope === "nrbits");
                const cronText = String(sys.s1apItemsClearIdleCron ?? "").trim();
                const idleText = String(sys.s1apItemsClearIdleMax ?? "").trim();
                const cronMeans = cronText ? describeCron(cronText, tr) : null;
                return (<>
                  {/* One decision, three parameters. On their own they are not
                      independent -- correlating without decapsulating GTP
                      correlates nothing, and the tunnel header in the flow
                      extension is what makes the correlation usable -- so the
                      card offers the feature and writes all three. A config
                      that arrives with them out of step shows as part-on. */}
                  <label className="set-check">
                    <input type="checkbox" checked={mecAllOn}
                      ref={(el) => { if (el) el.indeterminate = mecMixed; }}
                      onChange={(e) => { const on = e.target.checked; MEC_SWITCHES.forEach((k) => setSysField(k, on)); }} />
                    {tr("set.mecEnable")}
                  </label>
                  <p className="set-hint">{tr("set.mecEnableNote")}{" "}
                    <code>s1cCorrelation</code>, <code>in-tunnels/GTP</code>, <code>flowExtensionGtpTunnelhdr</code></p>
                  {mecMixed && <p className="set-hint warn">{tr("set.mecMixed")}</p>}
                  {/* the switches correlate; the breakout itself is a pipeline */}
                  {onUseTemplate && (
                    <p className="sdw-tpl">
                      <button className="link-btn"
                        onClick={() => setConfirm({ kind: "template", tpl: "mec-breakout", label: tr("set.mecTemplateLabel") })}>
                        {tr("set.sdwanTemplate")}
                      </button>
                      <span className="dim"> {tr("set.mecTemplateNote")}</span>
                    </p>
                  )}

                  {/* 5G: the filters' cell id is the top N bits of the 36-bit NR
                      Cell Identity. Which bits are the gNB and which the cell
                      is the operator's choice (gNB ID length 22..32), so N is. */}
                  <div className="oattr-subhead">{tr("set.mecNrCell")}</div>
                  <p className="set-hint">{tr("set.mecNrCellNote")}</p>
                  <div className="set-grid">
                    <label className="ml" style={{ flex: "0 1 220px" }}><span>{tr("set.mecNrCellBits")}</span>
                      <input type="text" inputMode="numeric" value={sys.nrCellIdentityBits ?? ""}
                        placeholder="26"
                        onChange={(e) => setSysField("nrCellIdentityBits", e.target.value)} /></label>
                  </div>
                  {bitsErr && <p className="set-hint err">{tr("set.mecNrCellBitsBad")}</p>}

                  <div className="oattr-subhead">{tr("set.mecSweep")}</div>
                  <p className="set-hint">{tr("set.mecSweepNote")}</p>
                  <div className="set-grid">
                    <label className="ml"><span>{tr("set.mecCron")}</span>
                      <input type="text" value={sys.s1apItemsClearIdleCron ?? ""}
                        placeholder="0 2 * * 1"
                        onChange={(e) => setSysField("s1apItemsClearIdleCron", e.target.value)} /></label>
                    <label className="ml"><span>{tr("set.mecIdleMax")}</span>
                      <input type="text" inputMode="numeric" value={sys.s1apItemsClearIdleMax ?? ""}
                        placeholder="604800"
                        onChange={(e) => setSysField("s1apItemsClearIdleMax", e.target.value)} />
                      {!maxErr && idleText && <small className="dim">= {fmtDuration(idleText, tr)}</small>}</label>
                  </div>
                  {/* what the two fields add up to, in words -- the firmware's
                      cron is not the cron people know, so say what it will do */}
                  {cronMeans && <p className="set-hint ok">{idleText && !maxErr
                    ? tr("set.mecCronMeans").replace("{when}", cronMeans).replace("{idle}", fmtDuration(idleText, tr))
                    : tr("set.mecCronMeansNoMax").replace("{when}", cronMeans)}</p>}
                  {/* the firmware's cron is a restricted dialect and its month
                      field is tm_mon, which surprises everyone once */}
                  <p className="set-hint">{tr("set.mecCronHelp")}</p>
                  {!cronText && <p className="set-hint">{tr("set.mecCronEmpty")}</p>}
                  {cronErr && <p className="set-hint err">{
                    cronErr.kind === "fields" ? tr("set.mecCronFields")
                      : cronErr.kind === "range" ? `${tr("set.mecCronRange")} ${cronErr.field} ${cronErr.min}–${cronErr.max}`
                        : `${tr("set.mecCronSyntax")} ${cronErr.value}`}</p>}
                  {maxErr && <p className="set-hint err">{tr("set.mecIdleMaxBad")}</p>}
                  {/* the sweep is gated on correlation being on (main.c:1458) */}
                  {!sys.s1cCorrelation && (cronText || String(sys.s1apItemsClearIdleMax ?? "").trim()) &&
                    <p className="set-hint warn">{tr("set.mecSweepOff")}</p>}

                  <div className="set-actions">
                    <button className="copy-btn" disabled={!mecDirty()}
                      onClick={() => setSys((o) => ({ ...o,
                        ...Object.fromEntries(MEC_ARG_KEYS.map((k) => [k, sysBase[k]])),
                        tun_GTP: sysBase.tun_GTP }))}>{tr("set.revert")}</button>
                    <button className="sys-refresh"
                      disabled={submit.state === "sending" || !mecDirty() || problems.length > 0}
                      onClick={() => setConfirm({ kind: "mec" })}>
                      {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                  </div>
                </>);
              })()}
            </section>

            {/* SD-WAN tunnel correlation. Two halves that work the same way: a
                switch, the ports the encapsulated traffic arrives on, and the
                matching in-tunnel decapsulation flag -- which is the same
                setting the In-tunnel inspection card above shows, deliberately,
                because turning correlation on without it correlates nothing. */}
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.sdwan")}</h3>
              <p className="set-hint">{tr("set.sdwanNote")}</p>
              {(() => {
                /* Offer the ports encapsulated traffic can arrive on -- a LOOP
                   port is not one -- but keep anything the config already names
                   in the list, or a value set elsewhere would be invisible here
                   and impossible to clear. Validation knows about every port the
                   device has, so only a name it does not have is an error. */
                const known = dataPortNames(rawCfg, { includeLoop: true, enabledOnly: true });
                const chosen = [...parsePortList(sys.grel2CorrelationPort),
                                ...parsePortList(sys.vxlanCorrelationPort)];
                const ports = [...new Set([...dataPortNames(rawCfg, { enabledOnly: true }), ...chosen])];
                const problems = sdwanProblems(sys, known);
                const row = (tunnel, onKey, portKey, tunFlag, label) => {
                  const on = !!sys[onKey];
                  const decap = !!sys["tun_" + tunFlag];
                  const mixed = on !== decap;
                  const picked = parsePortList(sys[portKey]);
                  const mine = problems.filter((x) => x.tunnel === tunnel);
                  return (
                    <div className="sdw-block" key={tunnel}>
                      <div className="oattr-subhead">{label}</div>
                      {/* Same as MEC: correlation and decapsulation are one
                          decision -- correlating a tunnel the device does not
                          unwrap correlates nothing -- so one switch writes both. */}
                      <label className="set-check">
                        <input type="checkbox" checked={on && decap}
                          ref={(el) => { if (el) el.indeterminate = mixed; }}
                          onChange={(e) => { const v = e.target.checked; setSysField(onKey, v); setSysField("tun_" + tunFlag, v); }} />
                        {tr("set.sdwanEnable")}
                      </label>
                      <p className="set-hint">{tr("set.mecEnableNote")}{" "}
                        <code>{onKey}</code>, <code>in-tunnels/{tunFlag}</code></p>
                      {mixed && <p className="set-hint warn">{tr("set.sdwanMixed")}</p>}
                      <div className="sdw-ports">
                        <span className="sdw-ports-label">{tr("set.sdwanPorts")}</span>
                        {ports.length === 0
                          ? <span className="dim">{tr("set.loading")}</span>
                          : <CheckAccordion label={tr("set.sdwanPickPorts")} alwaysMulti
                              items={ports.map((n) => ({ id: n, b: n, sub: portDescs[n] ?? "", on: picked.includes(n) }))}
                              onToggle={(n) => setSysField(portKey, togglePortInList(sys[portKey], n))}
                              onSetOne={(n) => setSysField(portKey, n ?? "")}
                              onAll={(on) => setSysField(portKey, on ? formatPortList(ports) : "")}
                              t={tr} />}
                      </div>
                      {/* The card configures correlation; the pipeline that actually
                          unwraps and re-wraps the traffic is a separate document,
                          so offer the worked example from here. */}
                      {onUseTemplate && (
                        <p className="sdw-tpl">
                          <button className="link-btn"
                            onClick={() => setConfirm({ kind: "template",
                              tpl: tunnel === "l2gre" ? "sdwan-l2gre" : "sdwan-vxlan", label })}>
                            {tr("set.sdwanTemplate")}
                          </button>
                          <span className="dim"> {tr("set.sdwanTemplateNote")}</span>
                        </p>
                      )}
                      {mine.map((x, i) => (
                        <p className="set-hint err" key={i}>
                          {x.kind === "noPorts" ? tr("set.sdwanNoPorts") : `${tr("set.sdwanUnknownPort")} ${x.port}`}
                        </p>
                      ))}
                    </div>
                  );
                };
                return (<>
                  {row("l2gre", "grel2Correlation", "grel2CorrelationPort", "GRE", "L2GRE")}
                  {row("vxlan", "vxlanCorrelation", "vxlanCorrelationPort", "VXLAN", "VXLAN")}

                  <div className="sdw-block">
                    <div className="oattr-subhead">{tr("set.sdwanEncrypt")}</div>
                    <p className="set-hint">{tr("set.sdwanEncryptNote")}</p>
                    <label className="set-check"><input type="checkbox" checked={!!sys.encapsulationEncrypt}
                      onChange={(e) => setSysField("encapsulationEncrypt", e.target.checked)} /> {tr("set.sdwanEncryptOn")}</label>
                    <div className="set-grid">
                      <label className="ml"><span>{tr("set.sdwanKeyTimeout")}</span>
                        <input type="text" inputMode="numeric" value={sys.encapsulationEncryptKeyTimeout ?? ""}
                          placeholder={tr("common.optional")}
                          onChange={(e) => setSysField("encapsulationEncryptKeyTimeout", e.target.value)} /></label>
                    </div>
                    {/* main.c only runs the rotation handler when the timeout is
                        non-zero, and an absent arg reads as 0, so both mean the
                        key is never rotated. */}
                    {["", "0"].includes(String(sys.encapsulationEncryptKeyTimeout ?? "").trim()) &&
                      <p className="set-hint">{tr("set.sdwanKeyForever")}</p>}
                    {problems.some((x) => x.tunnel === "encrypt") &&
                      <p className="set-hint err">{tr("set.sdwanKeyTimeoutBad")}</p>}
                  </div>

                  <div className="set-actions">
                    <button className="copy-btn" disabled={!sdwanDirty()}
                      onClick={() => setSys((s) => ({ ...s,
                        ...Object.fromEntries(SDWAN_ARG_KEYS.map((k) => [k, sysBase[k]])),
                        tun_GRE: sysBase.tun_GRE, tun_VXLAN: sysBase.tun_VXLAN }))}>{tr("set.revert")}</button>
                    <button className="sys-refresh"
                      disabled={submit.state === "sending" || !sdwanDirty() || problems.length > 0}
                      onClick={() => setConfirm({ kind: "sdwan" })}>
                      {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                  </div>
                </>);
              })()}
            </section>


            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.flowServices")}</h3>
              <p className="set-hint">{tr("set.flowServicesNote")}</p>
              {(() => {
                const list = fsList ?? [];
                // keep the edited list authoritative and mirror it into the packed
                // string so the Apply button's dirty check still works
                const write = (next) => { setFsList(next); setSysField("statisticsFlowService", buildFlowServices(next)); };
                return (<>
                  {list.length === 0 && <p className="out-empty">{tr("set.fsNone")}</p>}
                  {list.map((svc, i) => (
                    <div className="hb-target" key={i}>
                      <div className="hb-target-head">
                        <span className="log-target-name mono">{svc.name || tr("set.fsUnnamed")}</span>
                        <button className="del" onClick={() => write(list.filter((_, j) => j !== i))}>{tr("common.delete")}</button>
                      </div>
                      <div className="set-grid">
                        <label className="ml"><span>{tr("set.fsName")}</span>
                          <input value={svc.name} placeholder="HTTPS"
                            onChange={(e) => write(list.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></label>
                      </div>
                      <div className="oattr-subhead">{tr("set.fsPorts")}</div>
                      <div className="fs-ports">
                        {svc.ports.map((p, k) => (
                          <span className="fs-port" key={k}>
                            <select value={p.proto} onChange={(e) => write(list.map((x, j) => j === i
                              ? { ...x, ports: x.ports.map((y, m) => m === k ? { ...y, proto: e.target.value } : y) } : x))}>
                              <option value="TCP">TCP</option><option value="UDP">UDP</option><option value="SCTP">SCTP</option>
                            </select>
                            <input type="number" min="1" max="65535" value={p.port}
                              onChange={(e) => write(list.map((x, j) => j === i
                                ? { ...x, ports: x.ports.map((y, m) => m === k ? { ...y, port: Number(e.target.value) || 0 } : y) } : x))} />
                            <button className="icon-btn" aria-label={tr("common.delete")}
                              onClick={() => write(list.map((x, j) => j === i
                                ? { ...x, ports: x.ports.filter((_, m) => m !== k) } : x))}>✕</button>
                          </span>
                        ))}
                        <button className="add-btn" onClick={() => write(list.map((x, j) => j === i
                          ? { ...x, ports: [...x.ports, { proto: "TCP", port: 0 }] } : x))}>{tr("set.fsAddPort")}</button>
                      </div>
                    </div>
                  ))}
                  <div className="add-row">
                    <button className="add-btn" onClick={() => write([...list, mkFlowService()])}>{tr("set.fsAddService")}</button>
                  </div>
                  {flowServiceProblems(list).length > 0 && (
                    <ul className="problem-list">
                      {flowServiceProblems(list).map((p, i) => <li key={i}><code>{p.scope}</code> — {pageMsg(p.msg, lang)}</li>)}
                    </ul>
                  )}
                  <div className="set-actions">
                    <button className="sys-refresh"
                      disabled={submit.state === "sending" || !sysDirty(["statisticsFlowService"]) || flowServiceProblems(list).length > 0}
                      onClick={() => setConfirm({ kind: "args", keys: ["statisticsFlowService"] })}>{tr("set.apply")}</button>
                  </div>
                </>);
              })()}
            </section>
          </>)}
        </div>
      )}

      {section === "auth" && (
        <div className="set-forms">
          {/* A read-only account gets this one card and nothing else -- not the
              account list, not the remote-auth servers, not even the note that
              introduces them: none of it is theirs to change, and showing it
              greyed out only invites the question of how to un-grey it. */}
          {!isAdmin ? changePwCard : !views ? <p className="sys-note dim">{tr("set.loading")}</p> : (<>
            <p className="page-note">{tr("set.authNote")}</p>

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.acct")}</h3>
            <p className="set-hint">{tr("set.acctNote")}</p>
            {/* With remote auth on these accounts are only a fallback. Say so here,
                or someone creates one and cannot work out why it is refused. */}
            {internalAccountsNoteKey(views) &&
              <p className="set-hint warn">{tr(internalAccountsNoteKey(views))}</p>}
            {/* The four levels spelled out, folded: the one-line tips on the
                selects say what a level adds, this says what each may do in
                full and how a TACACS+ priv-lvl lands on one. */}
            <details className="priv-help">
              <summary>{tr("role.help")}</summary>
              <table>
                <thead><tr><th>{tr("role.help.level")}</th><th>{tr("role.help.priv")}</th><th>{tr("role.help.may")}</th></tr></thead>
                <tbody>
                  {PRIV_ROLES.map(([role, p]) => (
                    <tr key={role}><td className="lvl">{tr("role." + role)}</td><td className="num">{p}</td><td>{tr("role." + role + ".detail")}</td></tr>
                  ))}
                </tbody>
              </table>
              <p>{tr("role.help.rules")}</p>
            </details>

              {users === null ? <p className="sys-note dim">{tr("set.loading")}</p> : (
                <table className="acct-table">
                  <thead><tr><th>{tr("set.acctUser")}</th><th>{tr("set.acctRole")}</th><th /></tr></thead>
                  <tbody>
                    {users.length === 0 && <tr><td colSpan={3} className="dim">{tr("set.acctNone")}</td></tr>}
                    {users.map((u) => (
                      <tr key={u.name}>
                        <td className="mono">{u.name}</td>
                        {/* the level, changeable in place except where it is fixed:
                            the device's own account, guest, and oneself */}
                        <td>{userLevelFixed(u.name, me) || isLastAdmin(u, users)
                          ? <span title={tr(isLastAdmin(u, users) ? "set.acctLastAdmin" : "role." + privRole(u.priv) + ".tip")}>{tr("role." + privRole(u.priv))}
                              {userLevelFixed(u.name, me) && <span className="dim"> {tr("set.acctSelf")}</span>}</span>
                          : <select className="acct-level" value={privLevel(u.priv)} disabled={acctBusy} title={tr("role." + privRole(u.priv) + ".tip")}
                              onChange={(e) => acctPost("/set_user_priv", { Username: u.name, Priv: Number(e.target.value) }, "set.acctLevelChanged")}>
                              {PRIV_ROLES.map(([role, p]) => <option key={role} value={p}>{tr("role." + role)}</option>)}
                            </select>}</td>
                        <td className="acct-act">
                          {isLastAdmin(u, users)
                            ? <span className="dim" title={tr("set.acctLastAdmin")}>{tr("set.acctNoDelete")}</span>
                            : userLevelFixed(u.name, me) ? null
                            : <button className="del" disabled={acctBusy}
                                onClick={() => setConfirm({ kind: "delUser", name: u.name })}>{tr("set.acctDelete")}</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="set-grid">
                <label className="set-field"><span>{tr("set.acctUser")}</span>
                  <input value={newUser.name} autoComplete="off"
                    onChange={(e) => setNewUser((o) => ({ ...o, name: e.target.value }))} /></label>
                <label className="set-field"><span>{tr("set.acctPassword")}</span>
                  <input type="password" value={newUser.pass} autoComplete="new-password"
                    onChange={(e) => setNewUser((o) => ({ ...o, pass: e.target.value }))} /></label>
                <label className="set-field"><span>{tr("set.acctConfirm")}</span>
                  <input type="password" value={newUser.confirm} autoComplete="new-password"
                    onChange={(e) => setNewUser((o) => ({ ...o, confirm: e.target.value }))} /></label>
                <label className="set-field"><span>{tr("set.acctRole")}</span>
                  <select className="acct-level" value={newUser.priv} title={tr("role." + privRole(newUser.priv) + ".tip")}
                    onChange={(e) => setNewUser((o) => ({ ...o, priv: Number(e.target.value) }))}>
                    {PRIV_ROLES.map(([role, p]) => <option key={role} value={p}>{tr("role." + role)}</option>)}
                  </select></label>
              </div>
              <p className="set-hint">{tr("role." + privRole(newUser.priv) + ".tip")}</p>
              <div className="set-actions">
                <button className="sys-refresh"
                  disabled={acctBusy || !!newUserProblem(newUser.name, newUser.pass, newUser.confirm, users ?? [])}
                  onClick={async () => {
                    if (await acctPost("/create_user",
                      { Username: newUser.name.trim(), PasswordHash: await sha256Hex(newUser.pass), Priv: newUser.priv }, "set.acctCreated"))
                      setNewUser({ name: "", pass: "", confirm: "", priv: PRIV.VIEW });
                  }}>{tr("set.acctAdd")}</button>
              </div>
            </section>

            {/* Its own card, not a second heading inside the accounts one: a card
                is what the index on this page indexes, and changing your own
                password is the thing people come to this section to find. */}
            {changePwCard}
            {[["radius", "RADIUS", 1812], ["tacacs", "TACACS+", 49]].map(([key, label, defPort]) => (
              <section className="sys-card" key={key}>
                <h3 className="sys-card-title">{label}</h3>
                {/* The device authenticates against one external server, so enabling
                    one switches the other off rather than leaving both claimed. */}
                <label className="set-check"><input type="checkbox" checked={!!views[key + "Login"]}
                  onChange={(e) => setViews((o) => ({ ...o,
                    radiusLogin: key === "radius" ? e.target.checked : false,
                    tacacsLogin: key === "tacacs" ? e.target.checked : false }))} />
                  {tr("set.authUse")} {label}</label>
                <div className="set-grid">
                  <label className="ml"><span>{tr("set.authServer")}</span>
                    <input value={views[key + "Host"]} placeholder="192.168.1.10"
                      onChange={(e) => setViews((o) => ({ ...o, [key + "Host"]: e.target.value }))} /></label>
                  <label className="ml" style={{ flex: "0 1 120px" }}><span>{tr("set.bkPort")}</span>
                    {/* Number(...)||defPort snapped an emptied box straight back
                        to 1812 with the caret at the end, so backspacing to
                        retype produced 18125. Hold the raw value; the submit
                        path and viewsProblems coerce and validate it. */}
                    <input type="number" min="1" max="65535" value={views[key + "Port"] ?? ""}
                      onChange={(e) => setViews((o) => ({ ...o, [key + "Port"]:
                        e.target.value === "" ? "" : Number(e.target.value) }))}
                      onBlur={(e) => { if (e.target.value === "") setViews((o) => ({ ...o, [key + "Port"]: defPort })); }} /></label>
                  <label className="ml"><span>{tr("set.authSecret")}</span>
                    <input type="password" value={views[key + "Secret"]} placeholder={tr("common.optional")}
                      onChange={(e) => setViews((o) => ({ ...o, [key + "Secret"]: e.target.value }))} /></label>
                </div>
              </section>
            ))}
            {viewsProblems(views).length > 0 && (
              <ul className="problem-list">
                {viewsProblems(views).map((p, i) => <li key={i}><code>{p.scope}</code> — {pageMsg(p.msg, lang)}</li>)}
              </ul>
            )}
            <div className="set-actions">
              <button className="copy-btn" disabled={JSON.stringify(views) === JSON.stringify(viewsBase)}
                onClick={() => setViews(viewsBase)}>{tr("set.revert")}</button>
              <button className="sys-refresh"
                disabled={submit.state === "sending" || JSON.stringify(views) === JSON.stringify(viewsBase) || viewsProblems(views).length > 0}
                onClick={() => setConfirm({ kind: "views" })}>{tr("set.apply")}</button>
            </div>

            {/* Allow Local Login Hosts: its own list and its own apply, kept by
                pywww rather than in the configuration, like the management
                access list -- so it takes effect at the next sign-in without
                a reload, and an update leaves it in place */}
            {ll && (() => {
              const parsed = parseAllowList(llText);
              const changed = parsed.entries.join("\n") !== (ll.hosts ?? []).join("\n");
              const remoteOn = !!(viewsBase?.tacacsLogin || viewsBase?.radiusLogin);
              const meIn = !!ll.client_ip && allowListCovers(parsed.entries, ll.client_ip);
              return (
                <section className="sys-card">
                  <h3 className="sys-card-title">{tr("set.llTitle")}</h3>
                  {ll.unavailable ? <p className="set-hint err">{tr("set.llUnavailable")}</p> : <>
                    <p className="set-hint">{tr("set.llNote")}</p>
                    {!remoteOn && <p className="set-hint warn">{tr("set.llNoRemote")}</p>}
                    <textarea className="mgmt-allow mono" rows={4} value={llText} placeholder={"192.168.1.10\n10.0.0.0/8"}
                      onChange={(e) => setLlText(e.target.value)} />
                    {ll.client_ip && <p className="set-hint">{tr("set.mgmtYou")} <span className="mono">{ll.client_ip}</span>
                      {" "}<button className="copy-btn" disabled={meIn}
                        onClick={() => setLlText((t) => (t.trim() ? t.trimEnd() + "\n" : "") + ll.client_ip)}>{tr("set.mgmtAddMe")}</button></p>}
                    {meIn && remoteOn && <p className="set-hint">{tr("set.llYouIn")}</p>}
                    {parsed.bad && <p className="set-hint err">{tr("set.mgmtBad").replace("{v}", parsed.bad)}</p>}
                    {llState.state === "error" && <p className="set-hint err">{llState.msg}</p>}
                    {llState.state === "ok" && <p className="set-hint ok">{tr("set.llSaved")}</p>}
                    <div className="set-actions">
                      <button className="copy-btn" disabled={!changed} onClick={() => setLlText((ll.hosts ?? []).join("\n"))}>{tr("set.revert")}</button>
                      <button className="sys-refresh" disabled={!changed || !!parsed.bad || llState.state === "sending"}
                        onClick={saveLocalLogin}>{tr("set.apply")}</button>
                    </div>
                  </>}
                </section>
              );
            })()}

            {/* API tokens: a bearer token that signs an automation in at a level
                of its own. The token is in the creation answer and nowhere else
                afterwards, so it is held on screen until dismissed. */}
            {tokens && (
              <section className="sys-card">
                <h3 className="sys-card-title">{tr("set.tokTitle")}</h3>
                {tokens.unavailable ? <p className="set-hint err">{tr("set.tokUnavailable")}</p> : <>
                  <p className="set-hint">{tr("set.tokNote")}</p>
                  {tokens.list.length === 0 && <p className="sys-note dim">{tr("set.tokNone")}</p>}
                  {tokens.list.length > 0 && (
                    <div className="al-table-wrap">
                      <table className="al-table">
                        <thead><tr><th>{tr("set.tokName")}</th><th>{tr("set.acctRole")}</th><th>{tr("set.tokHosts")}</th>
                          <th>{tr("set.tokExpires")}</th><th>{tr("set.tokLastUsed")}</th><th /></tr></thead>
                        <tbody>
                          {tokens.list.map((tk) => (
                            <tr key={tk.name}>
                              <td className="mono">{tk.name}</td>
                              <td>{tr("role." + privRole(tk.priv))}</td>
                              <td className="mono">{(tk.hosts ?? []).join(", ") || tr("set.tokAnyHost")}</td>
                              <td>{tk.expires ? new Date(tk.expires * 1000).toLocaleDateString() : tr("set.tokNever")}</td>
                              <td className="dim">{tk.last_used ? new Date(tk.last_used * 1000).toLocaleString() + (tk.last_from ? " · " + tk.last_from : "") : "—"}</td>
                              <td><button className="copy-btn" onClick={() => deleteToken(tk.name)}>{tr("set.trapRemove")}</button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {tokShown && (
                    <div className="tok-shown">
                      <p className="set-hint warn">{tr("set.tokShownNote")}</p>
                      <code className="mono tok-value">{tokShown.token}</code>
                      <div className="set-actions">
                        <button className="copy-btn" onClick={() => navigator.clipboard?.writeText(tokShown.token)}>{tr("ex.copy")}</button>
                        <button className="copy-btn" onClick={() => setTokShown(null)}>{tr("set.tokDismiss")}</button>
                      </div>
                    </div>
                  )}
                  <div className="set-grid">
                    <label className="set-field"><span>{tr("set.tokName")}</span>
                      <input value={tokNew.name} placeholder="agent-1" onChange={(e) => setTokNew({ ...tokNew, name: e.target.value })} /></label>
                    <label className="set-field"><span>{tr("set.acctRole")}</span>
                      <select value={tokNew.priv} onChange={(e) => setTokNew({ ...tokNew, priv: Number(e.target.value) })}>
                        {PRIV_ROLES.filter(([, p]) => p < PRIV.ADMIN).map(([role, p]) => <option key={role} value={p}>{tr("role." + role)}</option>)}
                      </select></label>
                    <label className="set-field"><span>{tr("set.tokExpiresDays")}</span>
                      <input type="number" min="0" max="3650" value={tokNew.days} onChange={(e) => setTokNew({ ...tokNew, days: e.target.value })} /></label>
                    <label className="set-field"><span>{tr("set.tokHosts")}</span>
                      <input value={tokNew.hosts} placeholder="192.168.1.0/24, 10.0.0.5" onChange={(e) => setTokNew({ ...tokNew, hosts: e.target.value })} /></label>
                  </div>
                  {tokState.state === "error" && <p className="set-hint err">{tokState.msg}</p>}
                  <div className="set-actions">
                    <button className="sys-refresh" disabled={!tokNew.name.trim() || tokState.state === "sending"} onClick={createToken}>{tr("set.tokCreate")}</button>
                  </div>
                </>}
              </section>
            )}
          </>)}
        </div>
      )}

      {section === "logging" && (
        <div className="set-forms">
          {!lg ? <p className="sys-note dim">{tr("set.loading")}</p> : (() => {
            // adding reuses the first disabled slot, the same way heartbeat targets work
            const addTo = (path, make) => setLgTargets(path, (l) => insertHeartbeatTarget(l, make()));
            const patch = (path, i, p) => setLgTargets(path, (l) => l.map((x, j) => j === i ? { ...x, ...p } : x));
            const drop = (path, i) => setLgTargets(path, (l) => l.map((x, j) => j === i ? { ...x, enable: false } : x));
            const shown = (l) => (l ?? []).map((x, i) => ({ x, i })).filter(({ x }) => x.enable);
            const srcPorts = logSourcePorts(rawCfg);
            const dataPorts = dataPortNames(rawCfg, { includeLoop: true, enabledOnly: true });   // scope may include LOOP

            const exporter = (path, title, note, head, targetExtra) => (
              <section className="sys-card" key={path}>
                <h3 className="sys-card-title">{title}
                  <span className="sys-card-metric">{shown(lg[path]?.targets ?? lg.netflow.targets).length}</span>
                </h3>
                {note && <p className="set-hint">{note}</p>}
                {path !== "netflow" && (
                  <label className="set-check"><input type="checkbox" checked={!!lg[path].enable}
                    onChange={(e) => setLg((o) => ({ ...o, [path]: { ...o[path], enable: e.target.checked } }))} />
                    {tr("set.lgEnable")}</label>
                )}
                {head}
                {shown(path === "netflow" ? lg.netflow.targets : lg[path].targets).length === 0 &&
                  <p className="out-empty">{tr("set.lgNoTargets")}</p>}
                {(path === "netflow" ? lg.netflow.targets : lg[path].targets).map((x, i) => x.enable && (
                  <LogTarget key={i} target={x} tr={tr} dataPorts={dataPorts} portDescs={portDescs} filterIds={filterIds}
                    onPatch={(p) => patch(path, i, p)} onRemove={() => drop(path, i)}
                    extra={targetExtra?.(x, i)} />
                ))}
                <button className="add-btn" onClick={() => addTo(path,
                  path === "netflow" ? mkNetflowTarget : () => mkLogTarget(514))}>{tr("set.lgAddTarget")}</button>
              </section>
            );

            return (<>
              {exporter("netflow", "NetFlow", tr("set.lgNetflowNote"), (
                <>
                <label className="set-check"><input type="checkbox" checked={lg.enable}
                  onChange={(e) => setLg((o) => ({ ...o, enable: e.target.checked }))} /> {tr("set.lgEnable")}</label>
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgPort")}</span>
                    <PortSelect value={lg.netflow.port} options={srcPorts} descs={portDescs}
                      onChange={(v) => setLg((o) => ({ ...o, netflow: { ...o.netflow, port: v } }))} /></label>
                </div>
                </>
              ), (x, i) => (
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgVersion")}</span>
                    <select value={x.version} onChange={(e) => patch("netflow", i, { version: Number(e.target.value) })}>
                      <option value={5}>v5</option><option value={9}>v9</option><option value={10}>IPFIX (v10)</option>
                    </select></label>
                </div>
              ))}

              <section className="sys-card">
                <h3 className="sys-card-title">{tr("set.lgSyslogTitle")}<span className="sys-card-metric">{shown(lg.syslog.targets).length}</span></h3>
                <p className="set-hint">{tr("set.lgSyslogNote")}</p>
                <label className="set-check"><input type="checkbox" checked={lg.syslog.enable}
                  onChange={(e) => setLg((o) => ({ ...o, syslog: { ...o.syslog, enable: e.target.checked } }))} /> {tr("set.lgEnable")}</label>
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgPort")}</span>
                    <PortSelect value={lg.syslog.port} options={srcPorts} descs={portDescs}
                      onChange={(v) => setLg((o) => ({ ...o, syslog: { ...o.syslog, port: v } }))} /></label>
                </div>
                {shown(lg.syslog.targets).length === 0 && <p className="out-empty">{tr("set.lgNoTargets")}</p>}
                {lg.syslog.targets.map((x, i) => x.enable && (
                  <LogTarget key={i} target={x} tr={tr} dataPorts={dataPorts} portDescs={portDescs} filterIds={filterIds}
                    hideScope={x.type === "system"}
                    onPatch={(p) => patch("syslog", i, p)} onRemove={() => drop("syslog", i)}
                    extra={(
                      <>
                        <div className="oattr-subhead">{x.type === "system" ? tr("set.lgSystemEvents") : tr("set.lgMatchedFields")}</div>
                        <div className="set-checks">
                          {(x.type === "system" ? SYSLOG_SYSTEM_SUBTYPES : SYSLOG_MATCHED_SUBTYPES).map((k) => (
                            <label className="set-check" key={k} title={k === "alert_device" ? tr("set.lgAlertDeviceTip") : undefined}><input type="checkbox" checked={!!x.subtype?.[k]}
                              onChange={(e) => patch("syslog", i, { subtype: { ...x.subtype, [k]: e.target.checked } })} /> {k}</label>
                          ))}
                        </div>
                      </>
                    )} />
                ))}
                {/* The matched-log options are the device's, not a collector's
                    (args.matchedLogDedup / matchedLogInterval / matchedLogBlocked),
                    so they stand once under the matched collectors and only while
                    there is one: adding a matched collector brings them out. They
                    go with the card's Apply, as an <args> configSet of their own. */}
                {shown(lg.syslog.targets).some(({ x }) => x.type === "matched") && (() => {
                  const m = lg.matched ?? {};
                  const setM = (p) => setLg((o) => ({ ...o, matched: { ...(o.matched ?? {}), ...p } }));
                  const iv = String(m.interval ?? "").trim(), n = Number(iv);
                  const ivOk = iv === "" || (Number.isInteger(n) && n >= 1 && n <= 86400);
                  return (
                    <div className="lg-matched-opts" id="sec-matchedlog">
                      <div className="oattr-subhead">{tr("set.lgMatchedOpts")}</div>
                      <label className="set-check"><input type="checkbox" checked={m.dedup !== false}
                        onChange={(e) => setM({ dedup: e.target.checked })} /> {tr("set.mlogDedupOn")}</label>
                      <div className="set-grid">
                        <label className="ml" style={{ flex: "0 1 160px" }}><span>{tr("set.mlogInterval")}</span>
                          <input type="number" min="1" max="86400" placeholder="60" value={m.interval ?? ""} disabled={m.dedup === false}
                            onChange={(e) => setM({ interval: e.target.value })} />
                          {!ivOk && <em className="set-derived">{tr("set.mlogIntervalBad")}</em>}</label>
                      </div>
                      <label className="set-check"><input type="checkbox" checked={m.blocked === true}
                        onChange={(e) => setM({ blocked: e.target.checked })} /> {tr("set.mlogBlockedOn")}</label>
                      <p className="set-hint">{tr("set.mlogBlockedNote")}</p>
                    </div>
                  );
                })()}
                <div className="add-row">
                  <button className="add-btn" onClick={() => addTo("syslog", () => mkSyslogTarget("system"))}>{tr("set.lgAddSystem")}</button>
                  <button className="add-btn" onClick={() => addTo("syslog", () => mkSyslogTarget("matched"))}>{tr("set.lgAddMatched")}</button>
                </div>
              </section>

              {exporter("dns", tr("set.lgDns"), tr("set.lgDnsNote"), (
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgPort")}</span>
                    <PortSelect value={lg.dns.port} options={srcPorts} descs={portDescs}
                      onChange={(v) => setLg((o) => ({ ...o, dns: { ...o.dns, port: v } }))} /></label>
                  {[["active_timeout", "set.lgActive"], ["inactive_timeout", "set.lgInactive"]].map(([k, lbl]) => (
                    <label className="ml" style={{ flex: "0 1 150px" }} key={k}><span>{tr(lbl)}</span>
                      <input type="number" min="0" value={lg.dns[k]}
                        onChange={(e) => setLg((o) => ({ ...o, dns: { ...o.dns, [k]: Number(e.target.value) || 0 } }))} /></label>
                  ))}
                  <label className="set-check"><input type="checkbox" checked={lg.dns.response_only}
                    onChange={(e) => setLg((o) => ({ ...o, dns: { ...o.dns, response_only: e.target.checked } }))} /> {tr("set.lgResponseOnly")}</label>
                  <label className="set-check"><input type="checkbox" checked={lg.dns.noerror_only}
                    onChange={(e) => setLg((o) => ({ ...o, dns: { ...o.dns, noerror_only: e.target.checked } }))} /> {tr("set.lgNoErrorOnly")}</label>
                </div>
              ))}

              {exporter("http", tr("set.lgHttp"), tr("set.lgHttpNote"), (
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgPort")}</span>
                    <PortSelect value={lg.http.port} options={srcPorts} descs={portDescs}
                      onChange={(v) => setLg((o) => ({ ...o, http: { ...o.http, port: v } }))} /></label>
                </div>
              ))}

              {exporter("ssl", tr("set.lgTls"), tr("set.lgTlsNote"), (<>
                <div className="set-grid">
                  <label className="ml" style={{ flex: "0 1 130px" }}><span>{tr("set.lgPort")}</span>
                    <PortSelect value={lg.ssl.port} options={srcPorts} descs={portDescs}
                      onChange={(v) => setLg((o) => ({ ...o, ssl: { ...o.ssl, port: v } }))} /></label>
                  <label className="set-check"><input type="checkbox" checked={lg.ssl.ja3}
                    onChange={(e) => setLg((o) => ({ ...o, ssl: { ...o.ssl, ja3: e.target.checked } }))} /> JA3</label>
                  <label className="set-check"><input type="checkbox" checked={lg.ssl.ja4}
                    onChange={(e) => setLg((o) => ({ ...o, ssl: { ...o.ssl, ja4: e.target.checked } }))} /> JA4</label>
                  {lg.ssl.kex !== null && <label className="set-check" title={tr("set.lgKexTip")}><input type="checkbox" checked={lg.ssl.kex}
                    onChange={(e) => setLg((o) => ({ ...o, ssl: { ...o.ssl, kex: e.target.checked } }))} /> {tr("set.lgKex")}</label>}
                </div>
                {tlsLogAdvice(lg, lgBase).length > 0 && (
                  <div className="lg-advice" id="sec-tlsreasm">
                    <p className="set-hint warn">{tr("set.lgReasm")}</p>
                    {tlsLogAdvice(lg, lgBase).map(([k, lbl]) => (
                      <label className="set-check" key={k}><input type="checkbox" checked={lg.reasm[k]}
                        onChange={(e) => setLg((o) => ({ ...o, reasm: { ...o.reasm, [k]: e.target.checked } }))} />
                        <span><b>{tr(lbl)}</b> {tr(`set.lgReasm.${k}`)}</span></label>
                    ))}
                  </div>
                )}
              </>))}

              {loggingProblems(lg).length > 0 && (
                <ul className="problem-list">
                  {loggingProblems(lg).map((p, i) => <li key={i}><code>{p.scope}</code> — {pageMsg(p.msg, lang)}</li>)}
                </ul>
              )}
              <div className="set-actions">
                <button className="copy-btn" disabled={!lgDirty} onClick={() => setLg(lgBase)}>{tr("set.revert")}</button>
                <button className="sys-refresh" disabled={submit.state === "sending" || !lgDirty || loggingProblems(lg).length > 0}
                  onClick={() => setConfirm({ kind: "logging" })}>{tr("set.apply")}</button>
              </div>
            </>);
          })()}
        </div>
      )}

      {section === "alerts" && (
        <div className="set-forms">
          {!alRules ? <p className="sys-note dim">{tr("set.loading")}</p> : (() => {
            const problems = alertRulesProblems(alRules);
            const bad = (id, f) => problems.some((p) => p.id === id && p.field === f);
            const patch = (id, p) => setAlRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
            const trapProblems = trapTargetsProblems(trapTargets);
            const dirty = JSON.stringify(alRules) !== JSON.stringify(alBase) || JSON.stringify(trapTargets) !== JSON.stringify(trapBase);
            const num = (r, f, step) => !ALERT_RULE_META[r.id].fields.includes(f) ? <span className="dim">—</span> : (
              <input type="number" min="0" step={step} className={"al-num" + (bad(r.id, f) ? " bad" : "")} value={r[f]}
                disabled={!r.enable} onChange={(e) => patch(r.id, { [f]: e.target.value })} />);
            return (
              <>
              <section className="sys-card">
                <h3 className="sys-card-title">{tr("set.alerts")}</h3>
                <p className="set-hint">{tr("set.alertsNote")}</p>
                <div className="al-table-wrap">
                  <table className="al-table">
                    <thead><tr><th>{tr("set.alRule")}</th><th>{tr("set.enabled")}</th><th>{tr("set.alThreshold")}</th>
                      <th>{tr("set.alClear")}</th><th>{tr("set.alMinPps")}</th><th>{tr("set.alSustain")}</th></tr></thead>
                    <tbody>
                      {alRules.map((r) => (
                        <tr key={r.id} className={r.enable ? "" : "port-off"}>
                          <td>{tr("alert.r." + r.id)}</td>
                          <td><input type="checkbox" checked={r.enable} onChange={(e) => patch(r.id, { enable: e.target.checked })} /></td>
                          <td>{num(r, "threshold", "any")}{ALERT_RULE_META[r.id].unit && ALERT_RULE_META[r.id].fields.includes("threshold") &&
                            <span className="dim"> {ALERT_RULE_META[r.id].unit}</span>}</td>
                          <td>{num(r, "clear", "any")}</td>
                          <td>{num(r, "min_pps", "1")}</td>
                          <td>{num(r, "sustain", "1")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {problems.length > 0 && <p className="set-hint warn">{tr("set.alBad")}</p>}
              </section>
              <section className="sys-card">
                <h3 className="sys-card-title">{tr("set.trapTitle")}</h3>
                <p className="set-hint">{tr("set.trapNote")} <MibLink tr={tr} /></p>
                {/* The alert traps are sent by the web API and need nothing more;
                    the system ones -- boot, shutdown, power -- come from
                    packetx_trap_dispatcher, which ships switched off. */}
                {trapSvcOn === false && (
                  <p className="set-hint warn">{tr("set.trapSvcOff")}{" "}
                    <button className="copy-btn" onClick={() => setSection("services")}>{tr("set.trapSvcGo")}</button></p>
                )}
                {trapTargets.length === 0 && <p className="sys-note dim">{tr("set.trapNone")}</p>}
                {trapTargets.length > 0 && (
                  <div className="al-table-wrap">
                    <table className="al-table">
                      <thead><tr><th>{tr("set.enabled")}</th><th>{tr("set.trapHost")}</th><th>{tr("set.bkPort")}</th>
                        <th>{tr("set.trapCommunity")}</th><th /></tr></thead>
                      <tbody>
                        {trapTargets.map((t, i) => {
                          const tbad = (f) => trapProblems.some((p) => p.row === i && p.field === f);
                          const tpatch = (p) => setTrapTargets((ts) => ts.map((x, j) => (j === i ? { ...x, ...p } : x)));
                          return (
                            <tr key={i} className={t.enable ? "" : "port-off"}>
                              <td><input type="checkbox" checked={t.enable} onChange={(e) => tpatch({ enable: e.target.checked })} /></td>
                              <td><input className={"al-host" + (tbad("host") ? " bad" : "")} value={t.host} placeholder="192.168.1.10"
                                onChange={(e) => tpatch({ host: e.target.value })} /></td>
                              <td><input type="number" min="1" max="65535" className={"al-num" + (tbad("port") ? " bad" : "")} value={t.port}
                                onChange={(e) => tpatch({ port: e.target.value })} /></td>
                              <td><input className={"al-host" + (tbad("community") ? " bad" : "")} value={t.community}
                                onChange={(e) => tpatch({ community: e.target.value })} /></td>
                              <td><button className="copy-btn" onClick={() => setTrapTargets((ts) => ts.filter((_, j) => j !== i))}>{tr("set.trapRemove")}</button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="add-row">
                  <button className="add-btn" disabled={trapTargets.length >= MAX_TRAP_TARGETS}
                    onClick={() => setTrapTargets((ts) => [...ts, mkTrapTarget()])}>{tr("set.trapAdd")}</button>
                  <button className="copy-btn" disabled={trapTest?.busy || trapProblems.length > 0 || !trapTargets.some((t) => t.enable)}
                    onClick={testTraps}>{trapTest?.busy ? tr("set.trapTesting") : tr("set.trapTest")}</button>
                </div>
                {trapProblems.length > 0 && <p className="set-hint warn">{tr("set.trapBad")}</p>}
                {trapTest?.error && <p className="set-hint warn">{trapTest.error}</p>}
                {trapTest?.results && (
                  <ul className="trap-results">
                    {trapTest.results.map((r, i) => (
                      <li key={i} className={r.ok ? "ok" : "bad"}><span className="mono">{r.target}</span>{" "}
                        {r.ok ? tr("set.trapSent") : tr("set.trapFailed") + (r.error ? ": " + r.error : "")}</li>
                    ))}
                    <li className="dim">{tr("set.trapSentNote")}</li>
                  </ul>
                )}
              </section>
              {/* E-mail: the alerts mailed through an SMTP server, batched by the
                  device (alertmail.py). Its own apply and its own test, which
                  takes the settings shown, applied or not. */}
              {mail && (
                <section className="sys-card" id="sec-mail">
                  <h3 className="sys-card-title">{tr("set.mailTitle")}</h3>
                  {mail.unsupported ? <p className="set-hint">{tr("set.mailUnsupported")}</p>
                    : mail.unavailable ? <p className="set-hint err">{tr("set.mailUnavailable")}</p> : (() => {
                    const mp = alertEmailProblems(mail), tp = alertEmailProblems(mail, true);
                    const mDirty = JSON.stringify(mail) !== JSON.stringify(mailBase);
                    const set = (p) => { setMail((m) => ({ ...m, ...p })); setMailTest(null); };
                    const bad = (f) => (mp.includes(f) ? "invalid" : "");
                    return <>
                      <p className="set-hint">{tr("set.mailNote")}</p>
                      <label className="set-check"><input type="checkbox" checked={mail.enable} onChange={(e) => set({ enable: e.target.checked })} />
                        {tr("set.mailEnable")}</label>
                      <div className="set-grid">
                        <label className="ml wide"><span>{tr("set.mailServer")}</span>
                          <input value={mail.server} placeholder="smtp.example.com" className={bad("server")} onChange={(e) => set({ server: e.target.value })} /></label>
                        <label className="ml"><span>{tr("set.mailSecurity")}</span>
                          <select value={mail.security} onChange={(e) => { setMail((m) => alertEmailSecurity(m, e.target.value)); setMailTest(null); }}>
                            {MAIL_SECURITY.map((k) => <option key={k} value={k}>{tr("set.mailSec." + k)}</option>)}</select></label>
                        <label className="ml mail-port"><span>{tr("set.bkPort")}</span>
                          <input type="number" min="1" max="65535" value={mail.port} className={bad("port")} onChange={(e) => set({ port: e.target.value })} /></label>
                      </div>
                      <div className="set-grid">
                        <label className="ml"><span>{tr("set.mailUser")}</span>
                          <input value={mail.username} autoComplete="off" placeholder={tr("set.mailPassNone")} className={bad("username")}
                            onChange={(e) => set({ username: e.target.value })} /></label>
                        {/* a kept password shows as ********; focusing selects it, so typing replaces it */}
                        <label className="ml"><span>{tr("set.mailPass")}</span>
                          <input type="password" value={mail.password} autoComplete="new-password" placeholder={tr("set.mailPassNone")} className={bad("password")}
                            onFocus={(e) => e.target.select()} onChange={(e) => set({ password: e.target.value })} /></label>
                        <label className="ml"><span>{tr("set.mailFrom")}</span>
                          <input value={mail.from} placeholder="grism@example.com" className={bad("from")} onChange={(e) => set({ from: e.target.value })} /></label>
                      </div>
                      {/* not a <label>: a click on one would press the first tag's remove button */}
                      <div className={"mail-to" + (mp.includes("to") ? " invalid" : "")}>
                        <div className="mail-to-label">{tr("set.mailTo")} <span className="dim">{mail.to.length}/{MAX_MAIL_RECIPIENTS}</span></div>
                        <TagList value={mail.to} onChange={(v) => set({ to: v })} placeholder={tr("set.mailToHint")} tr={tr} />
                      </div>
                      <div className="set-checks mail-opts">
                        <label className="set-check"><input type="checkbox" checked={mail.cleared} onChange={(e) => set({ cleared: e.target.checked })} />
                          {tr("set.mailCleared")}</label>
                        <label className="set-check"><input type="checkbox" checked={mail.verify} disabled={mail.security === "none"}
                          onChange={(e) => set({ verify: e.target.checked })} />{tr("set.mailVerify")}</label>
                        <label className="set-check">{tr("set.mailLang")}
                          <select value={mail.lang} onChange={(e) => set({ lang: e.target.value })}>
                            <option value="zh">{tr("set.mailLangZh")}</option><option value="en">{tr("set.mailLangEn")}</option></select></label>
                      </div>
                      {mail.security === "none" && mail.username && <p className="set-hint warn">{tr("set.mailPlainAuth")}</p>}
                      {mail.security !== "none" && !mail.verify && <p className="set-hint">{tr("set.mailNoVerify")}</p>}
                      {mp.length > 0 && <p className="set-hint warn">{tr("set.mailBad")}</p>}
                      <div className="add-row">
                        <button className="copy-btn" disabled={mailTest?.busy || tp.length > 0} onClick={testAlertEmail}>
                          {mailTest?.busy ? tr("set.mailTesting") : tr("set.mailTest")}</button>
                        <span className="mail-test-note">{tr("set.mailTestNote")}</span>
                      </div>
                      {mailTest && !mailTest.busy && (mailTest.ok
                        ? <p className="set-hint ok">{tr("set.mailSent")}{mailTest.refused?.length > 0 &&
                            <span className="warn"> {tr("set.mailRefused")}: {mailTest.refused.join("; ")}</span>}</p>
                        : <p className="set-hint err">{tr("set.mailFailed")}{mailTest.error}</p>)}
                      {mailState.state === "error" && <p className="set-hint err">{mailState.msg}</p>}
                      {mailState.state === "ok" && <p className="set-hint ok">{tr("set.mailSaved")}</p>}
                      <div className="set-actions">
                        <button className="copy-btn" disabled={!mDirty} onClick={() => { setMail(mailBase); setMailTest(null); }}>{tr("set.revert")}</button>
                        <button className="sys-refresh" disabled={!mDirty || mp.length > 0 || mailState.state === "sending"} onClick={saveAlertEmail}>{tr("set.apply")}</button>
                      </div>
                    </>;
                  })()}
                </section>
              )}
              {/* Webhooks: the device's events pushed as JSON. Its own list and
                  its own apply (events.py keeps it beside www.json). */}
              {wh && (
                <section className="sys-card">
                  <h3 className="sys-card-title">{tr("set.whTitle")}</h3>
                  {wh.unavailable ? <p className="set-hint err">{tr("set.whUnavailable")}</p> : (() => {
                    const whDirty = JSON.stringify(wh) !== JSON.stringify(whBase);
                    const patch = (i, p) => setWh((hs) => hs.map((x, j) => (j === i ? { ...x, ...p } : x)));
                    return <>
                      <p className="set-hint">{tr("set.whNote")}</p>
                      {wh.length === 0 && <p className="sys-note dim">{tr("set.whNone")}</p>}
                      {wh.length > 0 && (
                        <div className="al-table-wrap">
                          <table className="al-table">
                            <thead><tr><th>{tr("set.enabled")}</th><th>{tr("set.tokName")}</th><th>{tr("set.whUrl")}</th>
                              <th>{tr("set.whSecret")}</th><th>{tr("set.whKinds")}</th><th /></tr></thead>
                            <tbody>
                              {wh.map((h, i) => (
                                <tr key={i} className={h.enable === false ? "port-off" : ""}>
                                  <td><input type="checkbox" checked={h.enable !== false} onChange={(e) => patch(i, { enable: e.target.checked })} /></td>
                                  <td><input className="al-host" value={h.name} placeholder="noc-agent" onChange={(e) => patch(i, { name: e.target.value })} /></td>
                                  <td><input className="al-host wh-url" value={h.url} placeholder="https://host/path" onChange={(e) => patch(i, { url: e.target.value })} /></td>
                                  <td><input className="al-host" type="password" value={h.secret ?? ""} onChange={(e) => patch(i, { secret: e.target.value })} /></td>
                                  <td className="wh-kinds">{WH_KINDS.map((k) => (
                                    <label key={k}><input type="checkbox" checked={(h.events ?? []).includes(k)}
                                      onChange={(e) => patch(i, { events: e.target.checked ? [...(h.events ?? []), k] : (h.events ?? []).filter((x) => x !== k) })} /> {k}</label>))}</td>
                                  <td>
                                    <button className="copy-btn" disabled={whDirty || whTest?.busy} onClick={() => testWebhook(h.name)}>{whTest?.busy && whTest.name === h.name ? tr("set.whTesting") : tr("set.whTest")}</button>
                                    {" "}<button className="copy-btn" onClick={() => setWh((hs) => hs.filter((_, j) => j !== i))}>{tr("set.trapRemove")}</button>
                                    {whTest && !whTest.busy && whTest.name === h.name && (
                                      <span className={"dim " + (whTest.ok ? "ok" : "bad")}> {whTest.ok ? tr("set.whSent") : tr("set.whFailed") + (whTest.error ? ": " + whTest.error : "")}</span>)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div className="add-row">
                        <button className="add-btn" disabled={wh.length >= 8}
                          onClick={() => setWh((hs) => [...hs, { name: "", url: "", secret: "", events: [], enable: true }])}>{tr("set.whAdd")}</button>
                      </div>
                      {whProblem(wh) && <p className="set-hint warn">{tr("set.whBad")}</p>}
                      {whState.state === "error" && <p className="set-hint err">{whState.msg}</p>}
                      {whState.state === "ok" && <p className="set-hint ok">{tr("set.whSaved")}</p>}
                      <div className="set-actions">
                        <button className="copy-btn" disabled={!whDirty} onClick={() => setWh(whBase)}>{tr("set.revert")}</button>
                        <button className="sys-refresh" disabled={!whDirty || whProblem(wh) || whState.state === "sending"} onClick={saveWebhooks}>{tr("set.apply")}</button>
                      </div>
                    </>;
                  })()}
                </section>
              )}
              <div className="set-actions">
                <button className="copy-btn" disabled={!dirty} onClick={() => { setAlRules(alBase); setTrapTargets(trapBase); }}>{tr("set.revert")}</button>
                <button className="sys-refresh" disabled={submit.state === "sending" || !dirty || problems.length > 0 || trapProblems.length > 0}
                  onClick={submitAlertRules}>{tr("set.apply")}</button>
              </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Modules: a feature as a few fields. The device owns the catalogue and
          the schema (pywww modules.py); the tab only draws and asks. */}
      {section === "modules" && (
        <ModulesTab loggedIn={loggedIn} canOperate={privAtLeast(priv, PRIV.OPERATOR)} t={tr} lang={lang} onDeviceChanged={onDeviceChanged} file={docFile} />
      )}
      {section === "services" && (
        <div className="set-forms">
          {!svc ? <p className="sys-note dim">{tr("set.loading")}</p> : (<>
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.services")} <span className="sys-card-metric">{svc.filter((x) => x.enable).length}/{svc.length}</span></h3>
              <div className="tf-table-wrap">
                <table className="tf-table">
                  <thead><tr><th>{tr("set.service")}</th><th>{tr("set.svcState")}</th>
                    <th>{tr("set.svcPorts")}</th><th>{tr("set.svcVersion")}</th>
                    <th>{tr("tf.desc")}</th><th>{tr("set.enabled")}</th></tr></thead>
                  <tbody>
                    {svc.map((x, i) => (
                      <tr key={x.name} className={x.enable ? "" : "port-off"}>
                        <td className="tf-name mono">{x.name}</td>
                        {/* what is actually there, beside what the config asks
                            for -- the two disagree more often than one expects */}
                        <td>{(() => {
                          const st = serviceRowState(x, svcStatus);
                          if (st.state === "unknown") return <span className="dim">—</span>;
                          return (<>
                            <span className={"tf-link " + (st.state === "running" ? "up" : "down")}
                              title={st.pids?.length ? "PID " + st.pids.join(", ") : undefined}>
                              {tr(st.state === "running" ? "set.svcRunning" : "set.svcStopped")}</span>
                            {st.mismatch && <span className="svc-mismatch" title={tr(x.enable ? "set.svcShouldRun" : "set.svcShouldStop")}>!</span>}
                          </>);
                        })()}</td>
                        {/* the sockets it is actually listening on, read from
                            the process rather than assumed from its name */}
                        <td className="mono svc-ports">{(() => {
                          const ports = serviceRowState(x, svcStatus).ports ?? [];
                          return ports.length ? ports.join(" · ") : <span className="dim">—</span>;
                        })()}</td>
                        {/* Only the services that can say; the rest keep a dash
                            rather than an empty cell. The WWW service is two
                            programs -- nginx in front of pywww -- and pywww is
                            not a service of its own, so both are named here. */}
                        <td className="mono svc-ver">{(() => {
                          const v = svcVersions[x.name];
                          const behind = x.name === "pyhttpd" ? svcVersions.pywww : null;
                          if (!v && !behind) return <span className="dim">—</span>;
                          return (<>
                            {v && <span title={v}>{shortVersion(v)}</span>}
                            {behind && <span className="svc-ver-2" title={"pywww " + behind}>pywww {behind}</span>}
                          </>);
                        })()}</td>
                        {/* a few configurations describe a service wrongly (the trap
                            dispatcher calls itself a listener); a description of
                            our own wins where there is one */}
                        <td className="dim">{(tr("svcDesc." + x.name) !== "svcDesc." + x.name ? tr("svcDesc." + x.name) : x.description) || "—"}</td>
                        {/* The packet application has no switch: a device with
                            it off forwards nothing, which is not a configuration
                            anyone means to make. */}
                        <td>{ALWAYS_ON_SERVICES.has(x.name)
                          ? <span className="dim" title={tr("set.svcAlwaysOnTip")}>{tr("set.svcAlwaysOn")}</span>
                          : <input type="checkbox" checked={x.enable}
                              onChange={(e) => setSvc((l) => l.map((y, j) => j === i ? { ...y, enable: e.target.checked } : y))} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="set-actions">
                <span className="set-changed">{changedServices(svcBase, svc).length > 0 ? `${changedServices(svcBase, svc).length} ${tr("set.portsChanged")}` : ""}</span>
                <button className="copy-btn" disabled={changedServices(svcBase, svc).length === 0}
                  onClick={() => setSvc(svcBase)}>{tr("set.revert")}</button>
                <button className="sys-refresh" disabled={submit.state === "sending" || changedServices(svcBase, svc).length === 0}
                  onClick={() => setConfirm({ kind: "services" })}>{tr("set.apply")}</button>
              </div>
            </section>

            {/* grism_syslogd: a firewall's syslog verdicts into a live 5-tuple
                filter. Its own card, since a change means a restart of the
                daemon with the new settings, not only the enable flag. */}
            {sysl && (() => {
              const bad = syslogdProblems(sysl);
              const fid = Number(sysl.filterId);
              const missing = syslFilters !== null && !bad.includes("filterId") && !syslFilters.includes(fid);
              return (
              <section className="sys-card" id="sec-syslogd">
                <h3 className="sys-card-title">{tr("set.sdTitle")}</h3>
                <p className="set-hint">{tr("set.sdNote")}</p>
                <label className="set-check"><input type="checkbox" checked={sysl.enable}
                  onChange={(e) => setSysl((o) => ({ ...o, enable: e.target.checked }))} />
                  {tr("set.sdEnable")}</label>
                <div className="set-grid">
                  <label className="ml"><span>{tr("set.sdPort")}</span>
                    <input type="number" min="1" max="65535" value={sysl.port} className={bad.includes("port") ? "invalid" : ""}
                      onChange={(e) => setSysl((o) => ({ ...o, port: e.target.value }))} /></label>
                  <label className="ml"><span>{tr("set.sdFilter")}</span>
                    <input type="number" min="1" value={sysl.filterId} className={bad.includes("filterId") ? "invalid" : ""}
                      onChange={(e) => setSysl((o) => ({ ...o, filterId: e.target.value }))} /></label>
                  <label className="ml"><span>{tr("set.sdLive")}</span>
                    <input type="number" min="1" max="86400" value={sysl.live} className={bad.includes("live") ? "invalid" : ""}
                      onChange={(e) => setSysl((o) => ({ ...o, live: e.target.value }))} /></label>
                </div>
                {bad.length > 0 && <p className="set-hint warn">{tr("set.sdBad")}</p>}
                {missing && <p className="set-hint warn">{tr("set.sdFilterMissing").replace("{id}", String(fid))}</p>}
                <p className="set-hint">{tr("set.sdFilterNote").replace("{live}", String(sysl.live))}</p>
                <div className="set-actions">
                  <button className="copy-btn" disabled={!syslogdChanged(syslBase, sysl)}
                    onClick={() => setSysl(syslBase)}>{tr("set.revert")}</button>
                  <button className="sys-refresh" disabled={submit.state === "sending" || !syslogdChanged(syslBase, sysl) || bad.length > 0}
                    onClick={() => setConfirm({ kind: "syslogd" })}>{tr("set.apply")}</button>
                </div>
              </section>);
            })()}

            {/* Updating a component by hand: the same build that goes into a
                firmware image, uploaded on its own. Kept beside the services
                it updates rather than on the firmware page, which is about the
                whole image. */}
            {isAdmin && <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.upTitle")}</h3>
              <p className="set-hint">{tr("set.upNote")}</p>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.upTarget")}</span>
                  <select value={upload.target} disabled={upload.state === "sending"}
                    onChange={(e) => setUpload({ target: e.target.value, file: null, state: "idle", msg: "" })}>
                    {COMPONENT_TARGETS.map((c) => <option key={c.id} value={c.id}>{tr(c.labelKey)}</option>)}
                  </select></label>
                <label className="ml wide"><span>{tr("set.upFile")}</span>
                  <input type="file" accept={upTarget?.accept ?? ".tgz,.tar.gz,application/gzip"}
                    disabled={upload.state === "sending"}
                    onChange={(e) => setUpload((o) => ({ ...o, file: e.target.files?.[0] ?? null, state: "idle", msg: "" }))} /></label>
              </div>
              {/* what to upload, and what is installed now */}
              <p className="set-hint"><code>{upTarget?.file}</code> — {tr(upTarget?.noteKey ?? "")}
                {upload.target === "pywww" && svcVersions.pywww &&
                  <span className="svc-ver-2">{tr("set.upCurrent")} {svcVersions.pywww}</span>}
                {upload.target === "grism-studio" &&
                  <span className="svc-ver-2">{tr("set.upCurrent")} {STUDIO_VERSION}</span>}
                {upload.target === "sshd" && svcVersions.sshd &&
                  <span className="svc-ver-2">{tr("set.upCurrent")} {shortVersion(svcVersions.sshd)}</span>}
                {/* the month the database was cut, off its file name */}
                {upload.target === "mmdb" && svcVersions.mmdb &&
                  <span className="svc-ver-2" title={svcVersions.mmdb}>{tr("set.upCurrent")}{" "}
                    {countryDbDate(svcVersions.mmdb) || svcVersions.mmdb}</span>}
              </p>
              {upload.state === "error" && <p className="set-hint err">{tr("set.upFailed")}: {upload.msg}</p>}
              {/* The page that did the upload is the page that was replaced, so
                  it is stale from this moment on -- say so instead of pretending
                  the new build is what is on screen. */}
              {upload.state === "done" && (
                <p className={"set-hint " + (upload.answer?.reload === "failed" ? "err" : "ok")}>
                  {tr(uploadDoneKey(upload.target, upload.answer))}
                  {upload.target === "grism-studio" &&
                    <button className="copy-btn" onClick={() => window.location.reload()}>{tr("set.upReload")}</button>}
                </p>
              )}
              <div className="set-actions">
                <button className="sys-refresh" disabled={!upload.file || upload.state === "sending"}
                  onClick={() => setConfirm({ kind: "upload", target: upload.target, name: upload.file?.name ?? "" })}>
                  {upload.state === "sending" ? tr("set.upSending") : tr("set.upGo")}</button>
              </div>
            </section>}

            {extras && (
            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.svcExtras")}</h3>
              <p className="set-hint">{tr("set.svcExtrasNote")}</p>
              <label className="set-check"><input type="checkbox" checked={extras.xmlrpc.localhost_only}
                onChange={(e) => setExtras((o) => ({ ...o, xmlrpc: { localhost_only: e.target.checked } }))} />
                xmlrpc — {tr("set.localhostOnly")}</label>
              {/* Not a service of its own: it is the interface grism listens on,
                  which is why it has no row in the table above. */}
              <p className="set-hint">{tr("set.xmlrpcNote").replace("{port}", String(XMLRPC_PORT))}</p>
              <div className="oattr-subhead">backup</div>
              <div className="set-grid">
                {[["host", "set.bkHost"], ["port", "set.bkPort"], ["user", "set.bkUser"],
                  ["pass", "set.bkPass"], ["dir", "set.bkDir"], ["crontab", "set.bkCron"]].map(([k, lbl]) => (
                  <label className="ml" key={k}><span>{tr(lbl)}</span>
                    <input type={k === "pass" ? "password" : k === "port" ? "number" : "text"}
                      value={extras.backup[k]} placeholder={k === "crontab" ? "0 0 * * *" : tr("common.optional")}
                      onChange={(e) => setExtras((o) => ({ ...o, backup: { ...o.backup, [k]: e.target.value } }))} /></label>
                ))}
              </div>
              <div className="set-actions">
                <button className="sys-refresh"
                  disabled={submit.state === "sending" || JSON.stringify(extras) === JSON.stringify(extrasBase)}
                  onClick={() => setConfirm({ kind: "extras" })}>{tr("set.apply")}</button>
              </div>
            </section>
            )}

            {mgmt && isAdmin && (() => {
              const parsed = parseAllowList(mgmtText);
              const base = (mgmt.allow ?? []).join("\n");
              const changed = parsed.entries.join("\n") !== base;
              const locksOut = parsed.entries.length > 0 && mgmt.client_ip && !allowListCovers(parsed.entries, mgmt.client_ip);
              const noIpt = mgmt.iptables === false;
              return (
                <section className="sys-card">
                  <h3 className="sys-card-title">{tr("set.mgmtAccess")}</h3>
                  {mgmt.unavailable ? <p className="set-hint err">{tr("set.mgmtUnavailable")}</p> : <>
                    <p className="set-hint">{tr("set.mgmtNote").replace("{ports}", (mgmt.ports ?? []).join(", "))}</p>
                    {noIpt && <p className="set-hint warn">{tr("set.mgmtNoIptables")}</p>}
                    <p className="set-hint">{(mgmt.allow ?? []).length
                      ? tr("set.mgmtActive").replace("{n}", String(mgmt.allow.length))
                      : tr("set.mgmtOpen")}</p>
                    <textarea className="mgmt-allow mono" rows={5} value={mgmtText} placeholder={"192.168.1.10\n10.0.0.0/8"}
                      disabled={noIpt && !(mgmt.allow ?? []).length} onChange={(e) => setMgmtText(e.target.value)} />
                    {mgmt.client_ip && <p className="set-hint">{tr("set.mgmtYou")} <span className="mono">{mgmt.client_ip}</span>
                      {" "}<button className="copy-btn" disabled={allowListCovers(parsed.entries, mgmt.client_ip)}
                        onClick={() => setMgmtText((t) => (t.trim() ? t.trimEnd() + "\n" : "") + mgmt.client_ip)}>{tr("set.mgmtAddMe")}</button></p>}
                    {parsed.bad && <p className="set-hint err">{tr("set.mgmtBad").replace("{v}", parsed.bad)}</p>}
                    {!parsed.bad && locksOut && <p className="set-hint err">{tr("set.mgmtLockout").replace("{ip}", mgmt.client_ip)}</p>}
                    {mgmtState.state === "error" && <p className="set-hint err">{mgmtState.msg}</p>}
                    {mgmtState.state === "ok" && <p className="set-hint ok">{tr("set.mgmtSaved")}</p>}
                    <div className="set-actions">
                      <button className="sys-refresh" disabled={!changed || !!parsed.bad || locksOut || mgmtState.state === "sending" || (noIpt && parsed.entries.length > 0)}
                        onClick={() => setConfirm({ kind: "mgmtAccess", entries: parsed.entries })}>{tr("set.apply")}</button>
                    </div>
                  </>}
                </section>
              );
            })()}

            <section className="sys-card">
              <h3 className="sys-card-title">{tr("set.snmp")}</h3>
              <p className="set-hint">{tr("set.snmpNote")} <MibLink tr={tr} /></p>
              <div className="set-grid">
                <label className="ml"><span>{tr("set.readCommunity")}</span>
                  <input value={community} onChange={(e) => setCommunity(e.target.value)} /></label>
              </div>
              <div className="set-actions">
                <button className="sys-refresh" disabled={submit.state === "sending" || !community.trim() || community === communityBase}
                  onClick={() => setConfirm({ kind: "snmp" })}>{tr("set.apply")}</button>
              </div>

              {/* SNMPv3: users with their own passwords, optionally encrypted.
                  The shipped two have the same passwords on every box, so the
                  page says so until they have been set here once. */}
              {v3 && !v3.unavailable && (() => {
                const probs = snmpV3Problems(v3Users, v3.max);
                const changed = snmpV3Changed(v3Users, v3.users);
                const patch = (i, p) => setV3Users((l) => l.map((u, k) => (k === i ? { ...u, ...p } : u)));
                const rowBad = (i) => probs.some((x) => x.row === i + 1);
                return (<div className="snmp-v3" id="sec-snmpv3">
                  <div className="oattr-subhead">{tr("snmp.v3Title")}</div>
                  <p className="set-hint">{tr("snmp.v3Note")}</p>
                  {snmpV3OnDefaults(v3) && <p className="set-hint warn">{tr("snmp.v3Defaults")}</p>}
                  {v3Users.some((u) => u.access === "rw") && <p className="set-hint warn">{tr("snmp.v3RwWarn")}</p>}
                  {v3Users.length === 0 ? <p className="out-empty">{tr("snmp.v3None")}</p> : (
                    <div className="tf-table-wrap">
                      <table className="tf-table snmp-v3-table">
                        <thead><tr>
                          <th>{tr("snmp.v3Name")}</th><th>{tr("snmp.v3Access")}</th><th>{tr("snmp.v3Level")}</th>
                          <th>{tr("snmp.v3Auth")}</th><th>{tr("snmp.v3AuthPass")}</th>
                          <th>{tr("snmp.v3Priv")}</th><th>{tr("snmp.v3PrivPass")}</th><th />
                        </tr></thead>
                        <tbody>
                          {v3Users.map((u, i) => {
                            const keepsAuth = u.orig !== "" && u.orig === u.name.trim() && u.authSet;
                            const keepsPriv = u.orig !== "" && u.orig === u.name.trim() && u.privSet;
                            return (
                              <tr key={i} className={rowBad(i) ? "bad" : ""}>
                                <td><input className="snmp-v3-name" value={u.name} maxLength={32} autoComplete="off"
                                  onChange={(e) => patch(i, { name: e.target.value })} /></td>
                                {/* SNMP write access is off: every user reads only, and one a
                                    box still has as read-write is saved read-only */}
                                <td className={u.access === "rw" ? "snmp-v3-rw" : ""}>{u.access === "rw" ? tr("snmp.v3RwToRo") : tr("snmp.v3Ro")}</td>
                                <td><select value={u.level} onChange={(e) => patch(i, { level: e.target.value, ...(e.target.value === "priv" && !u.priv ? { priv: "AES" } : {}) })}>
                                  <option value="auth">{tr("snmp.v3LevelAuth")}</option><option value="priv">{tr("snmp.v3LevelPriv")}</option>
                                </select></td>
                                <td><select value={u.auth} onChange={(e) => patch(i, { auth: e.target.value })}>
                                  {v3.authProtocols.map((a) => <option key={a} value={a}>{a}</option>)}
                                </select></td>
                                <td><input type="password" autoComplete="new-password" value={u.authPass}
                                  placeholder={keepsAuth ? tr("snmp.v3Keep") : tr("snmp.v3Required")}
                                  onChange={(e) => patch(i, { authPass: e.target.value })} /></td>
                                <td><select value={u.priv} onChange={(e) => patch(i, { priv: e.target.value, ...(e.target.value === "" ? { level: "auth", privPass: "" } : {}) })}>
                                  {v3.privProtocols.map((a) => <option key={a} value={a}>{a}</option>)}
                                  <option value="">{tr("snmp.v3PrivNone")}</option>
                                </select></td>
                                <td><input type="password" autoComplete="new-password" value={u.privPass} disabled={!u.priv}
                                  placeholder={!u.priv ? "" : keepsPriv ? tr("snmp.v3Keep") : tr("snmp.v3Required")}
                                  onChange={(e) => patch(i, { privPass: e.target.value })} /></td>
                                <td><button className="copy-btn" onClick={() => setV3Users((l) => l.filter((_, k) => k !== i))}>{tr("snmp.v3Remove")}</button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {probs.length > 0 && (
                    <ul className="problem-list">
                      {probs.map((p, k) => <li key={k}>{p.row ? <code>#{p.row}</code> : null} {tr(p.key).replace("{x}", p.detail ?? "")}</li>)}
                    </ul>
                  )}
                  <p className="set-hint">{tr("snmp.v3Rules").replace("{n}", String(v3.minPassword))}</p>
                  {v3State.state === "error" && <p className="set-hint err">{v3State.msg}</p>}
                  {v3State.state === "ok" && <p className="set-hint ok">{tr("snmp.v3Saved")}</p>}
                  <div className="set-actions">
                    <button className="add-btn" disabled={v3Users.length >= v3.max}
                      onClick={() => setV3Users((l) => [...l, mkSnmpV3User()])}>{tr("snmp.v3Add")}</button>
                    <button className="copy-btn" disabled={!changed} onClick={() => setV3Users(v3.users)}>{tr("set.revert")}</button>
                    <button className="sys-refresh" disabled={!changed || probs.length > 0 || v3State.state === "sending"}
                      onClick={() => setConfirm({ kind: "snmpV3" })}>{tr("set.apply")}</button>
                  </div>
                </div>);
              })()}

              {/* A MIB file answers "what exists"; it does not answer "what do I
                  type to see this port's traffic". These are the OIDs for that,
                  with the device's own address and community filled in. */}
              <div className="oattr-subhead">{tr("snmp.exTitle")}</div>
              <p className="set-hint">{tr("snmp.exNote")}</p>
              <div className="tf-table-wrap">
                <table className="tf-table snmp-ex">
                  <thead><tr><th>{tr("snmp.exWhat")}</th><th>OID</th><th /></tr></thead>
                  {snmpExampleGroups(mibText).map((g) => (
                  <tbody key={g.id} data-group={g.id}>
                    <tr className="snmp-group"><td colSpan={3}><b>{tr("snmp.group." + g.id)}</b> <span>{tr("snmp.groupNote." + g.id)}</span></td></tr>
                    {g.rows.map((ex) => (
                      <tr key={ex.oid}>
                        <td>{tr(ex.key)}</td>
                        <td className="mono snmp-oid">{ex.oid}{ex.row && <span className="dim">.&lt;index&gt;</span>}</td>
                        <td className="snmp-copy">
                          <button className="copy-btn" onClick={() => {
                            const cmd = snmpCommand(ex, window.location.hostname, communityBase || community);
                            navigator.clipboard?.writeText(cmd).catch(() => {});
                            setSnmpCopied(ex.oid);
                            setTimeout(() => setSnmpCopied(null), 1500);
                          }}>{snmpCopied === ex.oid ? tr("ex.copied") : tr("snmp.exCopy")}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  ))}
                </table>
              </div>
              {/* The trap: the row index is not the port number. */}
              <p className="set-hint warn">{tr("snmp.exIndexNote")}</p>
              <p className="set-hint mono snmp-sample">{snmpCommand(SNMP_EXAMPLES[1], window.location.hostname, communityBase || community)}</p>
            </section>
          </>)}
          {/* outside the svc gate: crash debugging must work exactly when
              things are broken enough that other loads may be failing */}
          <DebugCard tr={tr} onReboot={() => submitPower("/grism/task/reboot", "reboot")} />
        </div>
      )}

      {section === "backup" && (
        <div className="set-forms">
          <p className="page-note">{tr("set.backupNote")}</p>

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.bkTake")}</h3>
            <p className="set-hint">{tr("set.bkTakeNote")}</p>
            <div className="set-actions">
              {backupUrl && <a className="copy-btn" href={apiUrl(backupUrl)} download>{tr("set.bkDownload")}</a>}
              <button className="sys-refresh" disabled={submit.state === "sending"}
                onClick={async () => {
                  setSubmit({ state: "sending", msg: "" });
                  try {
                    const res = await fetch("/grism/task/backup", { method: "POST", credentials: "include" });
                    if (!res.ok) throw new Error("HTTP " + res.status);
                    // pywww serves the file the backup just wrote; the Go app's file
                    // manager, which used to hand it over, is gone
                    setBackupUrl("/grism/task/download_backup");
                    setSubmit({ state: "idle", msg: "" });
                  } catch (e) { setSubmit({ state: "error", msg: String(e.message || e) }); }
                }}>{tr("set.bkCreate")}</button>
            </div>
          </section>

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.bkRestore")}</h3>
            <p className="set-hint">{tr("set.bkRestoreNote")}</p>
            <FilePick accept=".tgz" file={restoreFile} onPick={setRestoreFile} tr={tr} hint="grism-backup.tgz" />
            <div className="set-actions">
              <button className="del" disabled={!restoreFile || submit.state === "sending"}
                onClick={() => setConfirm({ kind: "restoreFile" })}>{tr("set.bkRestoreGo")}</button>
            </div>
          </section>

          <section className="sys-card danger-card">
            <h3 className="sys-card-title">{tr("set.bkFactory")}</h3>
            <p className="set-hint">{tr("set.bkFactoryNote")}</p>
            <label className="set-hint"><input type="checkbox" checked={factoryKeepIp}
              onChange={(e) => setFactoryKeepIp(e.target.checked)} /> {tr("set.factoryKeepIp")}</label>
            <p className="set-hint">{factoryKeepIp
              ? tr("set.factoryKeepNote")
              : <>{tr("set.factoryIp")} <span className="mono">{FACTORY_MGMT_IP}</span></>}</p>
            <div className="set-actions">
              <button className="del" disabled={submit.state === "sending"}
                onClick={() => setConfirm({ kind: "factory" })}>{tr("set.bkFactoryGo")}</button>
            </div>
          </section>
        </div>
      )}

      {section === "firmware" && (
        <div className="set-forms">
          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.fwCurrent")}</h3>
            <div className="sess-figures">
              <div><span className="sess-k">{tr("ov.model")}</span><span className="sess-v">{fw.model ? "GRISM-" + fw.model : "—"}</span></div>
              <div><span className="sess-k">{tr("ov.version")}</span><span className="sess-v mono">{fw.version || "—"}</span></div>
              {/* Which build of that day, and the commit it came from: with
                  several images a day the date no longer identifies one. */}
              {fw.build && <div><span className="sess-k">{tr("set.fwBuild")}</span>
                <span className="sess-v mono">{fw.build}</span></div>}
              {fw.revision && <div><span className="sess-k">{tr("set.fwRevision")}</span>
                <span className="sess-v mono" title={fw.revision}>{fw.revision.slice(0, 8)}</span></div>}
            </div>
          </section>

          {kept && !kept.none && (
            <section className="sys-card" id="sec-fwback">
              <h3 className="sys-card-title">{tr("set.fwBack")}</h3>
              <p className="set-hint">{tr("set.fwBackNote")}</p>
              {kept.back && (
                <div className="sess-figures">
                  <div><span className="sess-k">{tr("set.fwBackVersion")}</span><span className="sess-v mono">{kept.back.version}</span></div>
                  {kept.back.revision && <div><span className="sess-k">{tr("set.fwRevision")}</span>
                    <span className="sess-v mono" title={kept.back.revision}>{kept.back.revision.slice(0, 8)}</span></div>}
                  {kept.back.kept > 0 && <div><span className="sess-k">{tr("set.fwBackKept")}</span>
                    <span className="sess-v mono">{fwKeptTime(kept.back.kept)}</span></div>}
                  {kept.back.via && <div><span className="sess-k">{tr("set.fwBackFrom")}</span>
                    <span className="sess-v">{["upload", "online"].includes(kept.back.via) ? tr("set.fwBackVia." + kept.back.via) : kept.back.via}
                      {kept.back.who ? ` (${kept.back.who})` : ""}</span></div>}
                  {kept.back.size > 0 && <div><span className="sess-k">{tr("set.fwBackSize")}</span>
                    <span className="sess-v mono">{fmtBytes(kept.back.size)}</span></div>}
                </div>
              )}
              {!kept.back && !kept.pending && <p className="sys-note dim">{tr("set.fwBackNone")}</p>}
              {kept.pending && <p className="sys-note">{kept.pending.kind === "rollback"
                ? tr("set.fwBackPendingRb").replace("{v}", kept.pending.version)
                : tr("set.fwBackPending").replace("{n}", kept.pending.name || "grism-bin.tgz")}</p>}
              {kept.back && !kept.pending && <p className="set-hint">{tr(kept.runningKept ? "set.fwBackRunningKept" : "set.fwBackRunningNotKept")}</p>}
              {kept.note && <p className="set-hint err">{deviceMsg(kept.note, lang)}</p>}
              {kept.back && !kept.canBack && kept.why && !kept.pending && <p className="set-hint err">{deviceMsg(kept.why, lang)}</p>}
              {backErr && <p className="set-hint err">{tr("set.fwBackRefused")}: {deviceMsg(backErr, lang)}</p>}
              {kept.back && (
                <div className="set-actions">
                  <button className="del" disabled={!kept.canBack || submit.state === "sending"}
                    onClick={() => setConfirm({ kind: "fwBack", v: kept.back.version, cur: kept.running,
                      older: firmwareOlder(kept.back.version, kept.running), noForward: !kept.runningKept })}>
                    {tr("set.fwBackTo").replace("{v}", kept.back.version)}</button>
                </div>
              )}
            </section>
          )}

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.fwManual")}</h3>
            <p className="set-hint">{tr("set.fwManualNote")}</p>
            <FilePick accept=".tgz" file={fwFile} onPick={setFwFile} tr={tr} hint="grism-bin.tgz / grism-bin-<model>.tgz / grism-bin-<model>-<version>.tgz" />
            <div className="set-actions">
              <button className="del" disabled={!fwFile || submit.state === "sending"}
                onClick={() => setConfirm({ kind: "fwUpload" })}>{tr("set.fwUpload")}</button>
            </div>
          </section>

          <section className="sys-card">
            <h3 className="sys-card-title">{tr("set.fwOnline")}</h3>
            <p className="set-hint">{tr("set.fwOnlineNote")}</p>
            {upd && (
              <>
                <div className="set-grid">
                  <label className="ml"><span>{tr("set.fwServer")}</span>
                    <input value={upd.server} spellCheck="false"
                      onChange={(e) => setUpd((o) => ({ ...o, server: e.target.value }))} /></label>
                  <label className="ml" style={{ flex: "0 1 140px" }}><span>{tr("set.fwServerPort")}</span>
                    <input value={upd.port} inputMode="numeric"
                      onChange={(e) => setUpd((o) => ({ ...o, port: e.target.value }))} /></label>
                </div>
                {updProblem && updChanged && <p className="set-hint err">{updProblem}</p>}
                {updChanged && !updProblem && (
                  <div className="set-actions">
                    <button className="copy-btn" onClick={() => setUpd(updBase)}>{tr("set.revert")}</button>
                    <button className="sys-refresh" disabled={submit.state === "sending"}
                      onClick={() => submitConfigs([buildArgsConfigSet({
                        updateServer: upd.server.trim(), updateServerPort: upd.port.trim(),
                      })]).then(() => { setUpdBase({ server: upd.server.trim(), port: upd.port.trim() });
                        setUpd({ server: upd.server.trim(), port: upd.port.trim() }); })}>
                      {submit.state === "sending" ? tr("set.submitting") : tr("set.apply")}</button>
                  </div>
                )}
              </>
            )}
            {fwChecking
              ? <p className="sys-note dim">{tr("set.fwCheckingNote")}</p>
              : fw.available
                ? <p className="sys-note">{tr("set.fwFound")} <b className="mono">{fw.available}</b></p>
                /* why it could not be asked, rather than "no newer release" --
                   which is what an unreachable server used to read as */
                : fw.error
                  ? <p className="set-hint err">{tr("set.fwCheckFailed")}: {fw.error}</p>
                  : fw.checked && <p className="sys-note dim">{tr("set.fwUpToDate")}</p>}
            {dl && (
              <div className="fw-progress">
                <div className="apply-bar"><div style={{ width: (dl.ratio * 100).toFixed(1) + "%", animation: "none" }} /></div>
                <span className="mono">{fmtBytes(dl.done)} / {fmtBytes(dl.total)}</span>
              </div>
            )}
            {/* a refused or stalled download used to leave the bar at 0 B with
                nothing said, and the poll running for as long as the tab stayed open */}
            {dlErr && <p className="set-hint err">{dlErr}</p>}
            <div className="set-actions">
              {/* the device queries the update server, which can take a moment */}
              <button className="copy-btn" disabled={submit.state === "sending" || fwChecking}
                onClick={async () => {
                  setFwChecking(true);
                  try {
                    const res = await fetch("/grism/task/update_check", { credentials: "include" });
                    const r = parseUpdateCheck(await res.text(), res.ok);
                    setFw((o) => ({ ...o, available: r.version ?? "", error: r.error ?? "", checked: true }));
                  } catch (e) {
                    warnFetch("update check", e);
                    /* the device itself did not answer -- say that, rather than
                       leaving the last result standing */
                    setFw((o) => ({ ...o, available: "", error: String(e.message || e), checked: true }));
                  }
                  finally { setFwChecking(false); }
                }}>{fwChecking ? tr("set.fwChecking") : tr("set.fwCheck")}</button>
              {fw.available && !dl?.complete && (
                <button className="sys-refresh" disabled={submit.state === "sending"}
                  onClick={() => startDownload(fw.available)}>{tr("set.fwDownload")}</button>
              )}
              {dl?.complete && (
                <button className="sys-refresh" disabled={submit.state === "sending"}
                  onClick={() => setConfirm({ kind: "fwOnline" })}>{tr("set.fwInstall")}</button>
              )}
            </div>
          </section>
        </div>
      )}

      {section === "raw" && (
        <div className="set-raw xml-box export-main">
          {/* the same panel the export pane uses: header with the description and
              the actions, then the XML, all inside one rounded box */}
          <div className="xb-head">
            <span className="xb-title xb-title-plain">{tr("set.rawNote")}
              {editingRaw && <span className="xb-editing"> · {tr("ex.editing")}</span>}</span>
            <div className="xb-actions">
              <button className="copy-btn"
                disabled={!raw.trim()}
                onClick={() => {
                  if (editingRaw) { setRaw(rawBase); setEditingRaw(false); }
                  else { setRawBase(raw); setEditingRaw(true); }
                }}>{editingRaw ? tr("ex.cancel") : tr("ex.edit")}</button>
              <button className="copy-btn" disabled={!editingRaw || !raw.trim()}
                onClick={() => { try { setRaw(formatXml(raw)); } catch { /* indent only; the notice below reports syntax */ } }}>
                {tr("ex.format")}</button>
              <button className="copy-btn" disabled={!raw.trim()}
                onClick={async () => {
                  try { await navigator.clipboard.writeText(raw); setCopied(true); setTimeout(() => setCopied(false), 1600); }
                  catch { /* clipboard blocked — the text is still selectable */ }
                }}>{copied ? tr("ex.copied") : tr("ex.copy")}</button>
              <button className="submit-btn"
                disabled={submit.state === "sending" || !raw.trim() || !!rawErr}
                onClick={() => setConfirm({ kind: "raw" })}>
                {submit.state === "sending" ? tr("set.submitting") : tr("ex.submit")}</button>
            </div>
          </div>
          {rawErr && <div className="sys-err">{tr("set.xmlInvalid")}: {rawErr}</div>}
          {/* line numbers only matter while editing, so the read-only view is plain */}
          {editingRaw
            ? <XmlEditor value={raw} onChange={setRaw} />
            : <XmlView xml={raw} />}
        </div>
      )}

      {confirm && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setConfirm(null)}>
          {/* data-kind so the read-only rule can single one out: this dialog is
              shared by every write on the tab, and changePw is the exception. */}
          <div className="modal modal-warn" data-kind={confirm.kind} onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{confirm.kind === "ip" ? tr("set.confirmTitle") : confirm.kind === "ports" ? tr("set.confirmPortsTitle") : confirm.kind === "raw" ? tr("set.confirmXmlTitle") : confirm.kind === "reboot" ? tr("set.confirmRebootTitle") : confirm.kind === "halt" ? tr("set.confirmHaltTitle") : confirm.kind === "template" ? tr("set.tplConfirmTitle") : confirm.kind === "vport" ? tr("set.vportConfirmTitle") : confirm.kind === "speed" ? tr("set.speedConfirmTitle") : confirm.kind === "portMode" ? tr("set.portModeConfirmTitle") : confirm.kind === "bypass" ? tr("set.bypassConfirmTitle") : confirm.kind === "delUser" ? tr("set.acctConfirmDeleteTitle") : ["restoreFile","factory","fwUpload","fwOnline","fwBack","switchMode","switchRows","switchCustom","cpssRestart","changePw","upload","mgmtAccess","syslogd","snmpV3","xtunnel"].includes(confirm.kind) ? tr("set." + confirm.kind + "Title") : tr("set.confirmApplyTitle")}</div>
            <p className="modal-body">{confirm.kind === "ip" ? `${confirm.iface.fields.name || confirm.iface.role} (${confirm.iface.fields.ip || "—"}) — ${tr("set.confirmBody")}`
              : ["switchMode", "switchRows", "switchCustom", "cpssRestart"].includes(confirm.kind)
              ? `${tr("set." + confirm.kind + "Body")} ${tr("set.switchRestartNote").replace("{n}", String(SWITCH_RESTART_SECONDS))}`
              : confirm.kind === "ports" ? [tr("set.confirmPortsBody"), portEnableChanged ? tr("set.portsNeedReboot") : "", sideChangedPorts(portsBase, ports).length > 0 ? tr("set.portsSideReload") : ""].filter(Boolean).join(" ") : confirm.kind === "raw" ? tr("set.confirmXmlBody") : confirm.kind === "reboot" ? tr("set.confirmRebootBody") : confirm.kind === "halt" ? tr("set.confirmHaltBody") : confirm.kind === "template" ? `${confirm.label} — ${tr("set.tplConfirmBody")}` : confirm.kind === "vport" ? `${vpAdds.map((a) => "+" + a.name).concat(vpDeletes.map((n) => "−" + n)).join(" ")} — ${tr("set.vportConfirmBody")}` : confirm.kind === "speed" ? `${spChanged.map((g) => `${g.ports.join(" · ")} → ${formatPortSpeed(spDraft[g.qlm])}`).join("; ")} — ${tr("set.speedConfirmBody")}` : confirm.kind === "portMode" ? `${pmWant ? pmWant.label : ""} — ${tr(pmWant && pmWant.mode === portMode.mode ? "set.portModeFecConfirmBody" : "set.portModeConfirmBody")}` : confirm.kind === "bypass" ? `${confirm.pair.ports.join(" · ")} — ${confirm.on ? tr("set.bypassConfirmOff") : tr("set.bypassConfirmOn")}` : confirm.kind === "delUser" ? `${tr("set.acctConfirmDeleteBody")} (${confirm.name})` : confirm.kind === "services" && changedServices(svcBase, svc).some((x) => x.name === "pyhttpd" && !x.enable)
              ? `${tr("set.confirmApplyBody")} ${tr("set.svcWebWarn")}`
              : confirm.kind === "fwBack" ? [tr("set.fwBackBody" + (firmwareRestartsOnly(fw.version) ? "R" : "")).replace("{v}", confirm.v),
                  confirm.older ? tr("set.fwBackOlder").replace(/\{v\}/g, confirm.v).replace("{cur}", confirm.cur) : "",
                  confirm.noForward ? tr("set.fwBackNoForward").replace(/\{v\}/g, confirm.v).replace(/\{cur\}/g, confirm.cur) : ""].filter(Boolean).join(" ")
              : confirm.kind === "upload" ? `${tr("set.uploadBody")} (${confirm.target} · ${confirm.name})` : ["fwUpload","fwOnline"].includes(confirm.kind) ? tr("set." + confirm.kind + "Body" + (firmwareRestartsOnly(fw.version) ? "R" : "")) : confirm.kind === "factory" ? tr(factoryKeepIp ? "set.factoryBodyKeep" : "set.factoryBody") : ["restoreFile","changePw","xtunnel"].includes(confirm.kind) ? tr("set." + confirm.kind + "Body")
              : confirm.kind === "snmpV3" ? tr("set.snmpV3Body").replace("{list}", v3Users.map((u) => `${u.name.trim()} (${tr("snmp.v3Ro")})`).join(", ") || tr("snmp.v3None"))
              : confirm.kind === "mgmtAccess" ? (confirm.entries.length
                ? tr("set.mgmtAccessBody").replace("{list}", confirm.entries.join(", "))
                : tr("set.mgmtAccessBodyOpen")) : tr("set.confirmApplyBody")}</p>
            {/* The reset takes the management address with it, so this session
                ends the moment it is confirmed. Say where to continue while the
                user can still choose not to. */}
            {confirm.kind === "bypass" &&
              <p className="modal-body"><strong>{tr("set.bypassConfirmNow")}</strong></p>}
            {confirm.kind === "changePw" && me &&
              <p className="modal-body"><strong>{tr("set.changePwWho").replace("{user}", me)}</strong></p>}
            {confirm.kind === "factory" &&
              <p className="modal-body"><strong>{factoryKeepIp
                ? <>{tr("set.factoryIpKept")} <span className="mono">{window.location.hostname}</span></>
                : <>{tr("set.factoryIp")} <span className="mono">{FACTORY_MGMT_IP}</span></>}</strong></p>}
            <button className="opt drop" onClick={() => {
              const k = confirm.kind;
              setConfirm(null);
              if (k === "zone") { submitForm("/grism/set_time_zone", "timezone", zone, () => setZoneBase(zone)); return; }
              if (k === "reboot" || k === "halt") { submitPower(k === "reboot" ? "/grism/task/reboot" : "/grism/task/halt", k); return; }
              if (k === "restoreFile") {
                uploadAndWait("/grism/task/restore_from_file", restoreFile, "file",
                  { title: tr("set.bkRestoring"), body: tr("set.bkRestoringBody"), phase: "updating" }); return;
              }
              if (k === "fwUpload") {
                uploadAndWait("/grism/task/update", fwFile, "file", fwWait()); return;
              }
              /* Loading a template replaces the pipeline document, which is not
                 what this page is about -- so say so before leaving it. */
              if (k === "template") { onUseTemplate(confirm.tpl); return; }
              if (k === "switchMode") { applySwitchMode(confirm.mode); return; }
              if (k === "switchRows") { applySwitchRows(); return; }
              if (k === "switchCustom") { applySwitchCustom(); return; }
              if (k === "cpssRestart") { restartCpss(); return; }
              if (k === "snmpV3") { saveV3(); return; }
              if (k === "vport") { submitVports(); return; }
              if (k === "speed") { submitSpeed(); return; }
              if (k === "portMode") { submitPortMode(); return; }
              if (k === "bypass") {
                setBypassMode(bypassHw, confirm.pair, !confirm.on);
                return;
              }
              if (k === "upload") { uploadComponent(); return; }
              if (k === "changePw") {
                setPw({ old: "", next: "", confirm: "" });
                changeOwnPassword(confirm.old, confirm.next);
                return;
              }
              if (k === "delUser") {
                acctPost("/delete_user2", { Username: confirm.name, PasswordHash: "" }, "set.acctDeleted");
                return;
              }
              if (k === "factory") {
                if (factoryKeepIp) {
                  // the box comes back where it is: watched for like a reboot
                  submitPower("/grism/task/restore?keep_mgmt=1", "factory"); return;
                }
                fetch("/grism/task/restore", { method: "POST", credentials: "include" }).catch(() => {});
                // not bkRestoringBody: that one says to reload this page, which is
                // exactly what will not work once the address has moved
                setWait({ title: tr("set.bkResetting"), body: tr("set.factoryResetBody"),
                          phase: "updating", factory: true }); return;
              }
              if (k === "fwBack") {
                /* The request copies the kept image into place and writes the .ok last, so it answers
                   before the watcher starts: any HTTP status but 200 is a refusal, shown on the card. */
                setBackErr("");
                setWait(fwWait());
                fetch("/grism/task/rollback_firmware", { method: "POST", credentials: "include" })
                  .then(async (r) => {
                    if (r.ok) return;
                    const why = (await r.text().catch(() => "")) || ("HTTP " + r.status);
                    setWait(null); setBackErr(why.trim()); loadKept();
                  })
                  .catch(() => {});
                return;
              }
              if (k === "fwOnline") {
                // GET, like every other update endpoint. This one is a Django view
                // and its route is not wrapped in csrf_exempt, unlike the POST
                // routes next to it in urls.py — so a POST without a token was
                // rejected by CsrfViewMiddleware before the handler ever ran, and
                // the install silently never started. The handler reads nothing
                // from the request and does not check the method.
                fetch("/grism/task/update_download_update", { credentials: "include" })
                  .then(async (r) => {
                    if (r.ok) return;
                    // 409: the download is still running, or there is no whole image to install
                    const why = (await r.text().catch(() => "")) || ("HTTP " + r.status);
                    setWait(null); setDl(null); setDlErr(tr("set.fwInstallRefused") + ": " + why);
                  })
                  .catch(() => {});
                setWait(fwWait()); return;
              }
              if (k === "flow") {
                submitConfigs([
                  buildArgsConfigSet(Object.fromEntries(FLOW_ARGS.map((key) => [key, sys[key]]))),
                  ...(lg ? loggingConfigSets(lg, lgBase) : []),
                ]);
                return;
              }
              /* the log configSet and, when the matched-log options changed, their
                 args configSet: one at a time, as everywhere else */
              if (k === "logging") { submitConfigs(loggingConfigSets(lg, lgBase)); return; }
              if (k === "snmp") { submitForm("/grism/set_snmp_read_community", "read_community", community,
                () => setCommunityBase(community)); return; }
              if (k === "mgmtAccess") { saveMgmt(); return; }
              /* Correlation lives in <args>, decapsulation in <filters>; the
                 device takes one configSet at a time, so send both. */
              /* Same split as SD-WAN: the switches are <args>, the GTP
                 decapsulation flag is a filter, and the device takes one
                 configSet at a time. */
              if (k === "mec") {
                submitConfigs([
                  buildArgsConfigSet(Object.fromEntries(MEC_ARG_KEYS.map((key) => [key, sys[key]]))),
                  buildInTunnelsConfigSet({ GTP: !!sys.tun_GTP }),
                ]);
                return;
              }
              if (k === "sdwan") {
                const tidy = (k) => (k.endsWith("CorrelationPort")
                  ? formatPortList(parsePortList(sys[k]))     // the device had "    " in one of these
                  : sys[k]);
                submitConfigs([
                  buildArgsConfigSet(Object.fromEntries(SDWAN_ARG_KEYS.map((key) => [key, tidy(key)]))),
                  buildInTunnelsConfigSet({ GRE: !!sys.tun_GRE, VXLAN: !!sys.tun_VXLAN }),
                ]);
                return;
              }
              if (k === "args" && confirm.keys?.includes("deduplicationPorts")) {
                submitConfigs([buildArgsConfigSet({
                  deduplication: !!sys.deduplication,
                  deduplicationPorts: formatPortList(parsePortList(sys.deduplicationPorts)),
                })]);
                return;
              }
              /* The firmware reads the port enable flags at startup, so a
                 port switched on or off does nothing until it restarts. A
                 description-only edit is picked up live and applies as normal. */
              /* The configuration says what should happen at the next boot;
                 the service running right now is a separate thing, and until
                 now the page changed only the first. Apply both, so the row
                 the user just ticked matches what is actually running. */
              if (k === "syslogd") { applySyslogd(); return; }
              // the device reloads its configuration for it; read the rows back once it has
              if (k === "xtunnel") { submitConfig(buildXtunnelConfigSet(xtChanged)).then(() => setTimeout(load, 3000)); return; }
              if (k === "services") {
                const changes = changedServices(svcBase, svc);
                submitConfig(buildServicesConfigSet(changes));
                changes.forEach((x) => {
                  const body = new URLSearchParams();
                  body.set("name", x.name);
                  body.set("enable", x.enable ? "1" : "0");
                  fetch("/grism/task/set_service_state", { method: "POST", credentials: "include",
                    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })
                    .catch(() => { /* stopping the web server drops this very request */ });
                });
                if (changes.some((x) => x.name === "pyhttpd" && !x.enable)) {
                  setWait({ title: tr("set.svcWebStopping"), body: tr("set.svcWebStoppingBody"),
                            phase: "rebooting", phaseKey: "set.svcPhase." });
                }
                return;
              }
              if (k === "ports" && portEnableChanged) {
                submitAndReboot(buildPortConfigSet(changedPorts(portsBase, ports), portsBase),
                  { title: tr("set.portsApplying"), body: tr("set.portsApplyingBody"), phaseKey: "set.ptPhase." });
                return;
              }
              const xml =
                k === "ip" ? buildMgmtConfigSet(confirm.iface)
                : k === "ports" ? buildPortConfigSet(changedPorts(portsBase, ports), portsBase)
                : k === "services" ? buildServicesConfigSet(changedServices(svcBase, svc))
                : k === "tunnels" ? buildInTunnelsConfigSet(Object.fromEntries(TUNNELS.map((t) => [t, !!sys["tun_" + t]])))
                : k === "heartbeat" ? buildHeartbeatConfigSet(hb)
                : k === "views" ? buildViewsConfigSet(views)
                : k === "extras" ? buildServiceExtrasConfigSet(extras)
                : k === "args" ? buildArgsConfigSet(Object.fromEntries(confirm.keys.map((key) => [key, sys[key]])))
                : raw;
              submitConfig(xml);
            }}>
              <span className="opt-name">{tr("set.confirmApply")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setConfirm(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}

      {/* Firmware update, restore and factory reset take the device away for
          minutes. Hold the page so nothing else is submitted meanwhile and the
          user can see how long is left. setWait/setPowered had been setting this
          state, and the countdown effect had been ticking it down, but nothing
          ever rendered it — so every one of those flows looked like it had done
          nothing at all. */}
      {wait && (
        <div className="apply-overlay">
          <div className="apply-card">
            {wait.phase === "done" ? <div className="apply-tick">✓</div> : <div className="apply-spinner" />}
            <div className="apply-msg">{wait.title}</div>
            <div className="apply-sub">{wait.body}</div>
            {MANAGER && <div className="apply-sub">{tr("set.waitViaManager")}</div>}
            <div className={"apply-phase" + (wait.phase === "done" ? " ok" : "")}>
              {tr((wait.phaseKey ?? "set.fwPhase.") + wait.phase)}
              {holdLeft > 0 && wait.phase !== "done" &&
                <span className="apply-left"> · {tr("set.fwHoldLeft").replace("{n}", String(holdLeft))}</span>}
            </div>
            {/* A factory reset never reaches "done": the device comes back on its
                factory address, so the poll against this one can only ever see it
                offline. Send the user there instead of waiting for a completion
                that cannot arrive. Reloading this page would not help either. */}
            {wait.factory
              ? <a className="primary" href={`https://${FACTORY_MGMT_IP}/grism-studio/`}>
                  {tr("set.factoryIp")} <span className="mono">{FACTORY_MGMT_IP}</span>
                </a>
              : wait.phase === "done" &&
                /* The device may now be serving a different build of this page, so
                   offer a reload rather than dropping the user back into the old one. */
                <button className="primary" onClick={() => window.location.reload()}>{tr("set.fwReload")}</button>}
          </div>
        </div>
      )}
      {(swWait > 0 || gaEngine) && (
        <div className="apply-overlay">
          <div className="apply-card">
            <div className="apply-spinner" />
            <div className="apply-msg">{tr(gaEngine ? "set.ga.engineTitle" : "set.switchRestarting")}</div>
            <div className="apply-sub">{tr(gaEngine ? "set.ga.engineBody" : "set.switchRestartingBody")}</div>
            {!gaEngine && <div className="apply-phase">{tr("set.switchSeconds").replace("{n}", String(swWait))}</div>}
          </div>
        </div>
      )}

      {powered && (
        <div className="apply-overlay">
          <div className="apply-card">
            {!rebootWatch?.back && <div className="apply-spinner" />}
            <div className="apply-msg">{rebootWatch?.back ? tr("set.rebootBack")
              : tr(powered === "halt" ? "set.halting" : powered === "factory" ? "set.bkResetting" : "set.rebooting")}</div>
            <div className="apply-sub">{rebootWatch?.back
              ? tr("set.rebootBackBody").replace("{s}", String(rebootWatch.secs))
              : tr(powered === "halt" ? "set.haltingBody" : powered === "factory" ? "set.factoryResetBodyKeep" : "set.rebootingBody")}</div>
            {rebootWatch && !rebootWatch.back && (
              <div className="apply-sub mono">{tr("set.rebootWaiting").replace("{s}", String(rebootWatch.secs))}</div>
            )}
            {/* Long enough that something else is probably wrong, and saying so
                beats a spinner that never stops. */}
            {rebootWatch && !rebootWatch.back && rebootWatch.secs >= 180 && (
              <div className="apply-sub warn">{tr("set.rebootSlow").replace("{s}", String(rebootWatch.secs))}</div>
            )}
            {rebootWatch?.back && (
              <button className="sys-refresh" onClick={() => window.location.reload()}>{tr("set.rebootReload")}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Traffic tab — per-interface statistics from get_statistics_json
   ============================================================ */
// Compact large integers: 1234567 → "1.23M". Pure → testable.
/* Shared polling for the traffic pages: fetch on sign-in, refresh on an interval
   the user controls, and expose the plumbing each page needs for its header. */
function usePolledJson(url, loggedIn, { transform, defaultSec = 10, prefKey = "refreshSecStats", followSec = null } = {}) {
  const [data, setData] = React.useState(null);
  const [state, setState] = React.useState("idle");   // idle | loading | ok | error
  const [errMsg, setErrMsg] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState(null);
  // The statistics pages refresh less often than the interface counters — their
  // data moves slowly and the payloads are much larger.
  const [ownSec, setRefreshSec] = React.useState(() => readPrefs()[prefKey] ?? defaultSec);
  // a secondary poll on the same page follows the primary one's interval
  const refreshSec = followSec ?? ownSec;
  React.useEffect(() => { if (followSec == null) writePref(prefKey, ownSec); }, [prefKey, ownSec, followSec]);

  /* Two things a plain setInterval gets wrong against a slow device: it fires
     whether or not the last request came back, so requests stack up; and the
     answers can arrive out of order, so a late older sample overwrites a newer
     one and the counters visibly go backwards. A sequence number drops stale
     answers, and re-arming after each response means only one is ever in
     flight. */
  const seqRef = React.useRef(0);
  /* The polled state stays "ok" across refreshes on purpose -- a page that
     flickered "loading" every few seconds would be unreadable. But a refresh
     the user pressed is worth showing, and on a slow read it is several
     seconds of apparently nothing happening, so that one is tracked apart. */
  const [reloading, setReloading] = React.useState(false);
  const load = React.useCallback(async () => {
    const mine = ++seqRef.current;
    setState((s) => (s === "ok" ? "ok" : "loading"));
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      if (mine !== seqRef.current) return;             // a newer read already answered
      setData(transform ? transform(json) : json);
      setState("ok"); setUpdatedAt(new Date()); setErrMsg("");
    } catch (e) {
      if (mine !== seqRef.current) return;
      setState("error"); setErrMsg(String(e.message || e));
    }
  }, [url]);
  const reload = React.useCallback(async () => {
    setReloading(true);
    try { await load(); } finally { setReloading(false); }
  }, [load]);

  React.useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);
  React.useEffect(() => {
    if (!loggedIn) return;
    let alive = true, timer = 0;
    const gap = Math.max(1, Number(refreshSec) || 5) * 1000;
    const arm = () => { clearTimeout(timer); timer = setTimeout(tick, gap); };
    const tick = async () => {
      if (!alive) return;
      // a hidden tab is not being read; polling it only costs the device
      if (typeof document !== "undefined" && document.visibilityState === "hidden") { arm(); return; }
      await load();
      if (alive) arm();
    };
    arm();
    const seen = () => { if (document.visibilityState !== "hidden") { clearTimeout(timer); tick(); } };      // what is shown again is read again
    document.addEventListener("visibilitychange", seen);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener("visibilitychange", seen); };
  }, [refreshSec, loggedIn, load]);

  return { data, state, errMsg, updatedAt, refreshSec, setRefreshSec, reload, reloading };
}

/* The header every traffic page shares: title, last-updated, interval, refresh. */
function TrafficHead({ title, tr, poll, onClear }) {
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="sys-head">
      <h2 className="sys-title">{title}</h2>
      <div className="sys-controls">
        {poll.updatedAt && <span className="sys-updated">{tr("tf.updated")} {poll.updatedAt.toLocaleTimeString()}</span>}
        <label className="tf-interval">{tr("tf.every")}
          <input type="number" min="1" value={poll.refreshSec} onChange={(e) => poll.setRefreshSec(e.target.value)} />
          {tr("tf.seconds")}</label>
        {onClear && (
          <button className="del" disabled={busy} onClick={() => setAsking(true)}>
            {busy ? tr("tf.clearing") : tr("tf.clear")}</button>
        )}
        <button className="sys-refresh" onClick={poll.reload}
          disabled={poll.state === "loading" || poll.reloading}>
          {(poll.state === "loading" || poll.reloading) && <Spinner inline label={tr("tf.refreshing")} />}
          {poll.state === "loading" || poll.reloading ? tr("tf.refreshing") : tr("tf.refresh")}</button>
      </div>
      {asking && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsking(false)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("tf.clearTitle")}</div>
            <p className="modal-body">{tr("tf.clearBody")}</p>
            <button className="opt drop" onClick={async () => {
              setAsking(false); setBusy(true);
              try { await onClear(); await poll.reload(); } catch { /* reported by the poll */ }
              finally { setBusy(false); }
            }}>
              <span className="opt-name">{tr("tf.clear")}</span>
              <span className="opt-desc">{tr("tf.clearDesc")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAsking(false)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* Counters live on the device, so clearing is a request rather than local state. */
const clearCounters = (url) => fetch(url, { credentials: "include" })
  .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); });

/* A compact breakdown table (protocols / ports): busiest first with a share bar. */
function BreakdownTable({ rows, keyLabel, labelOf, tr, limit = 10 }) {
  const [showAll, setShowAll] = React.useState(false);
  if (!rows.length) return <p className="sys-note dim">{tr("sess.none")}</p>;
  const max = Math.max(...rows.map((r) => r.concurrent), 1);
  // rows arrive busiest-first, so the head of the list is the part worth showing
  const shown = showAll ? rows : rows.slice(0, limit);
  const hidden = rows.length - shown.length;
  return (
    <>
      <table className="tf-mini-table">
        <thead><tr><th>{keyLabel}</th><th className="tf-num">{tr("sess.sessions")}</th><th className="tf-num">{tr("sess.bytes")}</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.key}>
              <td className="mono">{labelOf(r.key)}</td>
              <td className="tf-num">
                <div className="tf-share"><div className="tf-share-bar"><div style={{ width: (r.concurrent / max) * 100 + "%" }} /></div><span className="mono">{fmtNum(r.concurrent)}</span></div>
              </td>
              <td className="tf-num mono">{fmtBytes(r.bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(hidden > 0 || showAll) && (
        <button className="tf-more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? `▴ ${tr("tf.showLess")}` : `▾ ${tr("tf.showAll")} (${hidden})`}
        </button>
      )}
    </>
  );
}

/* ============================================================
   T12S front panel — the ports as they sit on the box
   ============================================================ */
function FrontPanel({ model, stats, mgmtStat, bypassed, bypassedPorts, bonds, disabledPorts, ga = [], descs, stale = false, t }) {
  const tr = t || ((k) => k);
  /* Four cages bonded into one port are drawn as one cage. Four cages of which
     three are permanently dark would be the same picture as a board with three
     dead links, which is a different and alarming claim. */
  const L = bondPanelLayout(panelLayout(model), [...(bonds ?? []), ...ga.map((l) => ({ master: l.master, speed: l.speed, members: l.cages, ga: l }))]);
  // a Q16's links to a GRISM-A go on below, with that box and its V ports
  const G = ga.length ? gaPanelLayout(L, ga) : null;
  const st = panelStates(stats, model);
  const topRow = Math.min(...L.cages.map((c) => c.y));
  /* Nothing read yet, or nothing readable: the lamps say nothing rather than
     saying every link is down, which is a different and alarming claim. */
  const blind = !(stats ?? []).length;
  const mgmt = panelPortState(mgmtStat);
  /* Anything at all counts as activity: the panel answers "is traffic moving
     here", and the table above it carries the rates. */
  const moving = (v) => v > 0;
  return (
    <section className="panel-strip">
      <div className="panel-wrap">
        <svg viewBox={`0 0 ${(G ?? L).width} ${(G ?? L).height}`} style={G ? { height: G.height } : undefined}
          className={"fp" + (blind ? " blind" : "") + (stale ? " stale" : "")}
          role="img" aria-label={tr("panel.title")}>
          <rect x="1" y="1" width={L.width - 2} height={L.height - 2} rx="10" className="fp-chassis" />
          {/* management port, immediately left of P0 */}
          <g>
            {/* On some chassis the management interface is not a jack on the
                box at all but a USB network adapter in the front socket, so it
                is drawn plugged in rather than built in: the socket, a short
                lead, then the adapter. */}
            {L.mgmt.kind === "usb" && <>
              <rect x={L.mgmt.x - 18} y={L.mgmt.y + 4} width={10} height={9} rx="1.5" className="fp-usb-socket" />
              <line x1={L.mgmt.x - 8} y1={L.mgmt.y + L.mgmt.h / 2} x2={L.mgmt.x} y2={L.mgmt.y + L.mgmt.h / 2}
                className="fp-usb-lead" />
            </>}
            {/* Some boxes put a switch hub on the front instead of a single
                management socket: eight jacks, one interface behind them. Draw
                what is on the box, but carry one link state -- the interface's
                -- because that is the only state there is. */}
            {L.mgmt.jacks ? <>
              <rect x={L.mgmt.x} y={L.mgmt.y} width={L.mgmt.w} height={L.mgmt.h} rx="3" className="fp-hub-frame" />
              {L.mgmt.jacks.map((j, i) => (
                <g key={i}>
                  <rect x={j.x} y={j.y} width={j.w} height={j.h} rx="2.5" className="fp-mgmt hub" />
                  <rect x={j.x + 5} y={j.y + j.h - 7} width={j.w - 10} height={4} rx="1" className="fp-mgmt-clip" />
                </g>
              ))}
            </> : <>
              <rect x={L.mgmt.x} y={L.mgmt.y} width={L.mgmt.w} height={L.mgmt.h} rx="3"
                className={"fp-mgmt" + (L.mgmt.kind === "usb" ? " usb" : "")} />
              <rect x={L.mgmt.x + 8} y={L.mgmt.y + L.mgmt.h - 9} width={18} height={6} rx="1" className="fp-mgmt-clip" />
            </>}
            {/* the management interface has a link light like any other */}
            <circle cx={L.mgmt.x + 5} cy={L.mgmt.y + L.mgmt.h - 4} r="2.6"
              className={"fp-led" + (!blind && mgmt.link ? " on" : "")} />
            <title>{`${L.mgmt.jacks ? tr("panel.mgmtHub") : tr("panel.mgmt")} — ${blind ? tr("panel.unknown") : mgmt.link ? tr("panel.keyUp") : tr("panel.keyDown")}`}</title>
            <text x={L.mgmt.x + L.mgmt.w / 2} y={L.mgmt.y + L.mgmt.h + 11} className="fp-lbl mgmt">
              {L.mgmt.kind === "usb" ? tr("panel.mgmtUsb")
                : L.mgmt.jacks ? tr("panel.mgmtM0") : tr("panel.mgmt")}</text>
          </g>
          {/* the lamps this chassis carries, if any -- on a G8S the two bypass
              pairs, whose state the page already knows */}
          {bypassed && (L.lamps ?? []).map((l) => {
            const on = !blind && !!bypassed?.has(l.pair);
            return (
              <g key={l.id}>
                <circle cx={l.x} cy={l.y} r="3" className={"fp-led byp" + (on ? " on" : "")} />
                <text x={l.x + 8} y={l.y + 3} className="fp-lbl lamp">{l.id}</text>
                <title>{`${l.id} — ${blind ? tr("panel.unknown") : on ? tr("panel.bypassOn") : tr("panel.bypassOff")}`}</title>
              </g>
            );
          })}
          {L.cages.map((c) => {
            const s = c.ga ? { link: c.ga.link === true, rx: c.ga.rx, tx: c.ga.tx } : st[c.name] ?? { link: false, rx: 0, tx: 0 };
            const cx = c.x + c.w / 2;
            const labelAbove = c.y === topRow;
            return (
              <g key={c.name} className={"fp-port" + (!blind && s.link ? " up" : "")
                + (c.ga && c.ga.link === null ? " dim" : "")
                + (bypassedPorts?.has(c.name) ? " byp" : "")
                + (disabledPorts?.has(c.name) ? " off" : "")}>
                <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="3"
                  className={"fp-cage" + (c.bond ? " bond" : "")} />
                {c.bond ? (
                  /* still four cages on the box, so still four openings --
                     inside one outline, which is the port */
                  c.slots.map((s2, i) => (
                    <rect key={i} x={s2.x + 5} y={s2.y + 5} width={s2.w - 10} height={s2.h - 16}
                      rx="1.5" className="fp-slot" />
                  ))
                ) : c.kind === "rj45" ? (
                  /* a jack: the opening with the latch notch cut into its top */
                  <path className="fp-slot" d={`M ${c.x + 8} ${c.y + 4}
                    h ${c.w - 16} v ${c.h - 14} h -${c.w - 16} z
                    M ${c.x + c.w / 2 - 4} ${c.y + 4} h 8 v -3 h -8 z`} />
                ) : (
                  <rect x={c.x + 5} y={c.y + 5} width={c.w - 10} height={c.h - 16} rx="1.5" className="fp-slot" />
                )}
                {/* the state in words, for anyone not reading the colours */}
                <title>{`${c.ga ? c.members.join(", ") + " · " + tr("panel.gaCage").replace("{speed}", c.ga.speedText) : c.name + (c.bond ? " · " + fmtSpeed(c.bond) + " (" + c.members.join(", ") + ")" : "")} — ${blind || c.ga?.link === null ? tr("panel.unknown")
                  : s.link ? [tr("panel.keyUp"), moving(s.rx) && tr("panel.keyRx"), moving(s.tx) && tr("panel.keyTx")]
                    .filter(Boolean).join(", ")
                  : tr("panel.keyDown")}${bypassedPorts?.has(c.name) ? " · " + tr("tf.bypass") : ""}${disabledPorts?.has(c.name) ? " · " + tr("tf.disabled") : ""}`}</title>
                {/* the link light, as on the front of the box */}
                <circle cx={c.x + 6} cy={c.y + c.h - 5} r="2.6" className={"fp-led" + (!blind && s.link ? " on" : "")} />
                {/* in and out, lit only while something is moving */}
                <path d={`M ${cx - 9} ${c.y + c.h - 8} l 4 5 l 4 -5 z`}
                  className={"fp-act rx" + (!blind && moving(s.rx) ? " on" : "")} />
                <path d={`M ${cx + 1} ${c.y + c.h - 3} l 4 -5 l 4 5 z`}
                  className={"fp-act tx" + (!blind && moving(s.tx) ? " on" : "")} />
                <text x={cx} y={labelAbove ? c.y - 5 : c.y + c.h + 11} className="fp-lbl">
                  {c.ga ? `${c.ga.speedText} · GRISM-A` : c.bond ? `${c.name} · ${fmtSpeed(c.bond)}` : c.name}</text>
              </g>
            );
          })}
          {G && <GrismaBlocks layout={G} blind={blind} descs={descs} tr={tr} />}
        </svg>
      </div>
      {blind && <p className="sys-note dim">{tr("panel.noData")}</p>}
      {!blind && stale && <p className="set-hint warn">{tr("panel.stale")}</p>}
      <div className="fp-key" title={tr("panel.note")}>
        <span><i className="fp-key-led on" /> {tr("panel.keyUp")}</span>
        <span><i className="fp-key-led" /> {tr("panel.keyDown")}</span>
        <span><i className="fp-key-rx" /> {tr("panel.keyRx")}</span>
        <span><i className="fp-key-tx" /> {tr("panel.keyTx")}</span>
        {bypassed && (L.lamps ?? []).length > 0 &&
          <span><i className="fp-key-byp" /> {tr("panel.keyBypass")}</span>}
        {L.cages.some((c) => disabledPorts?.has(c.name)) &&
          <span><i className="fp-key-off" /> {tr("tf.disabled")}</span>}
        {ga.some((l) => l.ports.some((p) => p.state === "off")) && <span><i className="fp-key-off" /> {tr("panel.gaOff")}</span>}
        {ga.some((l) => l.ports.some((p) => p.state === "unused")) && <span><i className="fp-key-off" /> {tr("panel.gaUnused")}</span>}
        {!blind && ga.some((l) => l.link === null || l.ports.some((p) => p.state === "unknown")) && <span><i className="fp-key-dim" /> {tr("panel.unknown")}</span>}
      </div>
    </section>
  );
}

function TrafficTab({ loggedIn, t, model = "" }) {
  const tr = t || ((k) => k);
  const [rows, setRows] = React.useState([]);
  const [sessions, setSessions] = React.useState(null); // { v4:{total,concurrent}, v6:{total,concurrent} }
  const [descs, setDescs] = React.useState({});         // { portName: description }
  const [devModel, setDevModel] = React.useState("");   // from this page's own get_config
  const [state, setState] = React.useState("idle");   // idle | loading | ok | error
  const [errMsg, setErrMsg] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState(null);
  const [refreshSec, setRefreshSec] = React.useState(() => readPrefs().refreshSec ?? 5);
  React.useEffect(() => { writePref("refreshSec", refreshSec); }, [refreshSec]);
  const [expanded, setExpanded] = React.useState(null); // idx of the open detail row
  /* With both virtual and physical ports on the device, both are listed, and
     either can be ticked away; remembered, like the refresh interval. */
  const [showV, setShowV] = React.useState(() => readPrefs().tfShowV ?? true);
  const [showP, setShowP] = React.useState(() => readPrefs().tfShowP ?? true);
  React.useEffect(() => { writePref("tfShowV", showV); }, [showV]);
  React.useEffect(() => { writePref("tfShowP", showP); }, [showP]);
  // only the ports with a link (the user: 介面流量好像也可以放一個 只看連線中 的過濾條件); remembered too
  const [hasSwitch, setHasSwitch] = React.useState(false);   // <args><cpss>: V ports are a switch's
  const [unsent, setUnsent] = React.useState([]);            // V ports sent to while their link is down
  const [gaMode, setGaMode] = React.useState(false);         // a Q16 whose switch is in the mode with a GRISM-A
  const [gaInfo, setGaInfo] = React.useState(null);          // its links, the state of each, what the GRISM-As answer
  const [onlyUp, setOnlyUp] = React.useState(() => readPrefs().tfOnlyUp ?? false);
  React.useEffect(() => { writePref("tfOnlyUp", onlyUp); }, [onlyUp]);
  const [onlyGa, setOnlyGa] = React.useState(() => readPrefs().tfOnlyGa ?? false);   // only the V ports on a GRISM-A (the user: 然後也可以勾選只要GRISM-的介面)
  React.useEffect(() => { writePref("tfOnlyGa", onlyGa); }, [onlyGa]);
  // ports switched off in the configuration (interfaces > ports > enable)
  const [disabled, setDisabled] = React.useState(new Set());
  const [loops, setLoops] = React.useState(new Set());  // ports that hand back what they send
  const [sides, setSides] = React.useState({});         // { portName: "wan" | "lan" }: Settings > Interfaces says which way it faces
  /* Which ports sit behind a closed bypass relay. Read once when the page opens
     and not again: a relay only moves when somebody moves it, so polling it
     alongside the counters would be several ssh round trips a second on a T12S
     for a value that does not change. */
  const [bypassed, setBypassed] = React.useState(new Set());
  // the same answer keyed by pair, for the front panel's BYP lamps
  const [bypassedPairs, setBypassedPairs] = React.useState(null);   // null = the device would not say
  /* Heartbeat, as a mark beside the ports that carry it. The targets come from
     the configuration this page already reads; the status is only polled when
     there is something to poll, so a device with heartbeat off makes no extra
     request at all. */
  const [hb, setHb] = React.useState({ enable: false, targets: [] });
  const [hbStatus, setHbStatus] = React.useState([]);
  const hbOn = hb.enable && hb.targets.some((tg) => tg.enable);


  React.useEffect(() => {
    if (!loggedIn) { setBypassed(new Set()); setBypassedPairs(null); return; }
    let live = true;
    (async () => {
      try {
        const cfg = await (await fetch("/grism/task/get_config", { credentials: "include" })).json();
        const hw = bypassSupport((cfg.args && cfg.args.model) || cfg.model || "");
        if (!hw) return;
        const out = new Set(), pairs = new Set();
        let known = true;
        for (const pair of hw.pairs) {
          const res = await fetch(bypassStatusUrl(hw.key, pair.n), { credentials: "include" });
          const state = res.ok ? parseBypassStatus(await res.text(), hw) : null;
          if (state === null) { known = false; continue; }
          if (state === true) { pair.ports.forEach((n) => out.add(n)); pairs.add(pair.n); }
        }
        if (live) { setBypassed(out); setBypassedPairs(known ? pairs : null); }
      } catch { /* a device that cannot say leaves the column unmarked */ }
    })();
    return () => { live = false; };
  }, [loggedIn]);

  const load = React.useCallback(async () => {
    setState((s) => (s === "ok" ? "ok" : "loading"));
    try {
      const res = await fetch("/grism/task/get_statistics_json", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      setRows(Array.isArray(json.statistics) ? json.statistics : []);
      setSessions({
        v4: { total: json.sessions?.total ?? 0, concurrent: json.sessions?.concurrent ?? 0 },
        v6: { total: json.sessionsv6?.total ?? 0, concurrent: json.sessionsv6?.concurrent ?? 0 },
      });
      setState("ok"); setUpdatedAt(new Date()); setErrMsg("");
    } catch (e) { setState("error"); setErrMsg(String(e.message || e)); }
  }, []);

  // port descriptions come from get_config (interfaces > ports), keyed by name.
  const loadDescs = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_config", { credentials: "include" });
      if (!res.ok) return;
      const json = await res.json();
      const map = {}, off = new Set();
      (json.interfaces || []).forEach((grp) => (grp.ports || []).forEach((p) => {
        if (!p.name) return;
        map[p.name] = p.description || "";
        if (p.enable === false) off.add(p.name);
      }));
      setDescs(map);
      setDisabled(off);
      setSides(portSides(json));
      setLoops(loopPortSet(json));
      setDevModel(String((json.args ?? {}).model ?? ""));
      setHasSwitch((json.args ?? {}).cpss === true);
      setGaMode((json.args ?? {}).cpss === true && (json.args ?? {}).switch_interface === "grism-a");
      setHb(parseHeartbeat(json));
    } catch (e) { warnFetch("port descriptions", e); }
  }, []);

  React.useEffect(() => {
    if (!loggedIn || !hbOn) { setHbStatus([]); return; }
    let live = true;
    const tick = async () => {
      try {
        const res = await fetch("/grism/task/get_heartbeat_status", { credentials: "include" });
        if (res.ok && live) setHbStatus(parseHeartbeatStatus(await res.json()));
      } catch { /* a tick that fails leaves the previous marks standing */ }
    };
    tick();
    const stop = everySeen(tick, Math.max(1, Number(refreshSec) || 5) * 1000);
    return () => { live = false; stop(); };
  }, [loggedIn, hbOn, refreshSec]);

  // every ten seconds, not with the counters: the device asks its switch and the GRISM-A for this
  React.useEffect(() => {
    if (!loggedIn || !gaMode) { setGaInfo(null); return undefined; }
    let live = true;
    const read = async () => {
      try {
        const res = await fetch("/grism/task/get_switch_interface_grisma?state=1", { credentials: "include" });
        if (res.ok) { const d = await res.json(); if (live) setGaInfo(d); }
      } catch { /* the drawing stays as it was; the counters' own reading says when the device is gone */ }
    };
    read();
    const stop = everySeen(read, 10000);
    return () => { live = false; stop(); };
  }, [loggedIn, gaMode]);

  React.useEffect(() => { if (loggedIn) { load(); loadDescs(); } }, [loggedIn, load, loadDescs]);
  // always live: refresh on the chosen interval
  React.useEffect(() => {
    if (!loggedIn) return;
    const ms = Math.max(1, Number(refreshSec) || 5) * 1000;
    return everySeen(load, ms);
  }, [refreshSec, loggedIn, load]);

  /* Which ports carried something since the last poll, so the table can show
     it moving rather than just holding large numbers. The parity flips on each
     poll: the two classes carry the same animation, and swapping between them
     is what restarts it without remounting a cell. */
  const prevSample = React.useRef(new Map());
  const [moved, setMoved] = React.useState({});
  const [beat, setBeat] = React.useState(0);
  React.useEffect(() => {
    const { moved: m, next } = portMovement(prevSample.current, rows);
    prevSample.current = next;
    setMoved(m);
    setBeat((n) => n + 1);
  }, [rows]);
  React.useEffect(() => { setUnsent((was) => unsentVports(was, rows, hasSwitch)); }, [rows, hasSwitch]);
  const flow = (name, dir) => moved[name]?.[dir] ? " moved " + (beat % 2 ? "a" : "b") : "";

  /* Four cages bonded into one port, as the counters themselves report it: the
     master at 40G or 100G, the three it took at nothing. No extra request. */
  const bonds = React.useMemo(() => statsBonds(rows, model || devModel), [rows, model, devModel]);
  const gaLinks = React.useMemo(() => gaPanel(gaInfo, rows), [gaInfo, rows]);
  const unsure = React.useMemo(() => new Set(gaLinks.flatMap((l) => l.ports.filter((p) => p.state === "unknown").map((p) => p.v))), [gaLinks]);

  const hbRows = React.useMemo(() => heartbeatStatusRows(hb.targets, hbStatus), [hb.targets, hbStatus]);
  const hbMarks = React.useMemo(() => heartbeatPortMarks(hbRows), [hbRows]);
  const hbTip = (m) => {
    const parts = [];
    if (m.send.length) parts.push(tr("tf.hbSend").replace("{n}", m.send.join(", ")));
    if (m.recv.length) parts.push(tr("tf.hbRecv").replace("{n}", m.recv.join(", ")));
    parts.push(m.down ? tr("tf.hbMissTip") : tr("tf.hbOkTip"));
    return parts.join(" · ");
  };

  // Split virtual (V*) from physical ports once per data refresh rather than on
  // every render — the table re-renders on each poll and can hold many rows.
  // Only a device with both kinds gets the two ticks; with one kind there is
  // nothing to choose.
  const { vRows, physRows, gaRows, both, shownRows, upCount } = React.useMemo(() => {
    const isV = (r) => /^V/i.test(r.name || "");
    const v = gaOrder(rows.filter(isV), gaLinks), p = rows.filter((r) => !isV(r));
    const both = v.length > 0 && p.length > 0;
    const far = new Set(gaLinks.flatMap((l) => l.ports.map((x) => x.v))), ga = v.filter((r) => far.has(r.name));
    const kinds = onlyGa && ga.length ? ga : !both ? rows : [...(showV ? v : []), ...(showP ? p : [])];
    return { vRows: v, physRows: p, gaRows: ga, both, upCount: kinds.filter((r) => r.linkStatus === 1).length,
      shownRows: onlyUp ? kinds.filter((r) => r.linkStatus === 1) : kinds };
  }, [rows, showV, showP, onlyUp, onlyGa, gaLinks]);
  const gaAlone = onlyGa && gaRows.length > 0;               // the two kinds have nothing to say then

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;

  // detail field groups for the expanded ingress view
  const DETAIL_SIMPLE = ["inMulticastPackets", "inBroadcastPackets", "inDups", "inDropBytes"];
  const DETAIL_LEN = ["inLen64Packets", "inLen65-127Packets", "inLen128-255Packets", "inLen256-511Packets", "inLen512-1023Packets", "inLen1024-1518Packets", "inLen1519-MaxPackets"];
  const DETAIL_ERR = ["inFcsAlignErrorPackets", "inRuntErrorPackets", "inRuntCrcErrorPackets", "inOversizeErrorPackets", "inOversizeCrcErrorPackets"];
  const COLSPAN = 15;

  return (
    <div className="sys-wrap">
      {/* the same header the statistics pages use, so clearing works identically */}
      <TrafficHead title={tr("tf.title")} tr={tr}
        poll={{ updatedAt, refreshSec, setRefreshSec, reload: load, state }}
        onClear={() => clearCounters("/grism/task/clear_lite_counters")} />

      {state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {errMsg}</div>}

      {/* the ports as they sit on the box, above the table that lists them --
          it is the first thing worth looking at, so it goes first */}
      {hasFrontPanel(model || devModel) && (
        <FrontPanel model={model || devModel} stats={rows}
          mgmtStat={rows.find((r) => r.name === "H1")}
          bypassed={bypassedPairs} bypassedPorts={bypassed} bonds={bonds}
          disabledPorts={disabled} ga={gaLinks} descs={descs} stale={state === "error"} t={t} />
      )}
      {gaLinks.length > 0 && rows.length > 0 && <GrismaNotes links={gaLinks} tr={tr} />}

      {sessions && (
        <div className="tf-flow-line">
          <span className="tf-flow-seg"><b>{tr("tf.flowV4")}</b> {tr("tf.total")} <span className="mono">{fmtNum(sessions.v4.total)}</span> · {tr("tf.concurrent")} <span className="mono">{fmtNum(sessions.v4.concurrent)}</span></span>
          <span className="tf-flow-div">|</span>
          <span className="tf-flow-seg"><b>{tr("tf.flowV6")}</b> {tr("tf.total")} <span className="mono">{fmtNum(sessions.v6.total)}</span> · {tr("tf.concurrent")} <span className="mono">{fmtNum(sessions.v6.concurrent)}</span></span>
        </div>
      )}

      {rows.length > 0 && (
        <div className="tf-portfilter">
          {both && <>
            <label className={"tf-portfilter-toggle" + (gaAlone ? " off" : "")}><input type="checkbox" checked={showV} disabled={gaAlone} onChange={(e) => setShowV(e.target.checked)} /> {tr("tf.vports")} ({vRows.length})</label>
            <label className={"tf-portfilter-toggle" + (gaAlone ? " off" : "")}><input type="checkbox" checked={showP} disabled={gaAlone} onChange={(e) => setShowP(e.target.checked)} /> {tr("tf.physPorts")} ({physRows.length})</label>
          </>}
          {gaRows.length > 0 && <label className="tf-portfilter-toggle"><input type="checkbox" data-only-ga checked={onlyGa} onChange={(e) => setOnlyGa(e.target.checked)} /> {tr("tf.onlyGa")} ({gaRows.length})</label>}
          <label className="tf-portfilter-toggle"><input type="checkbox" checked={onlyUp} onChange={(e) => setOnlyUp(e.target.checked)} /> {tr("tf.onlyUp")} ({upCount})</label>
        </div>
      )}
      {/* above the table: with "only ports with a link" on, the rows it is about are not in it */}
      {unsent.length > 0 && (
        <p className="tf-unsent-note" role="status">{tr("tf.unsentNote")
          .replace("{ports}", unsent.map((p) => `${p.name} (${fmtNum(p.pps)} ${tr("tf.pps")})`).join(tr("tf.unsentSep")))}</p>
      )}
      {(both || onlyUp) && shownRows.length === 0 && <p className="sys-note dim">{onlyUp && upCount === 0 ? tr("tf.noneUp") : tr("tf.noneShown")}</p>}

      {shownRows.length > 0 && (
        <div className="tf-table-wrap">
          <table className="tf-table">
            <thead><tr>
              <th className="tf-expander" />
              <th>{tr("tf.iface")}</th><th>{tr("tf.desc")}</th><th>{tr("tf.link")}</th><th>{tr("tf.speed")}</th>
              <th className="tf-num">{tr("tf.inRate")}</th><th className="tf-num">{tr("tf.outRate")}</th>
              <th className="tf-num">{tr("tf.inPkts")}</th><th className="tf-num">{tr("tf.outPkts")}</th>
              <th className="tf-num">{tr("tf.inBytes")}</th><th className="tf-num">{tr("tf.outBytes")}</th>
              <th className="tf-num">{tr("tf.inDrops")}</th><th className="tf-num">{tr("tf.outDrops")}</th>
              <th className="tf-num">{tr("tf.errors")}</th>
            </tr></thead>
            <tbody>
              {shownRows.map((r) => {
                const up = r.linkStatus === 1;
                const errs = (Number(r.inErrors) || 0);
                const inDrops = (Number(r.inDrops) || 0), outDrops = (Number(r.outDrops) || 0);
                const open = expanded === r.idx;
                const bond = bondTag(bonds, r.name);
                const off = disabled.has(r.name);
                return (
                  <React.Fragment key={r.idx}>
                    <tr className={"tf-row" + (open ? " open" : "") + (off ? " off" : "")} onClick={() => setExpanded(open ? null : r.idx)}>
                      <td className="tf-expander"><span className="tf-caret" aria-hidden="true">{open ? "▾" : "▸"}</span></td>
                      <td className="tf-name">{r.name}
                        {/* right after the name, so the marks that come and go do not move it */}
                        {sides[r.name] &&
                          <span className={"tf-side " + sides[r.name]} title={tr(sides[r.name] === "wan" ? "tf.sideWanTip" : "tf.sideLanTip")}>{sides[r.name].toUpperCase()}</span>}
                        {loops.has(r.name) && <span className="tf-side loop" title={tr("tf.loopTip")}>LOOP</span>}
                        {moved[r.name] &&
                          <span className={"tf-live" + (beat % 2 ? " a" : " b")} title={tr("tf.movingTip")}
                            aria-label={tr("tf.movingTip")} />}
                        {off &&
                          <span className="tf-bypass off" title={tr("tf.disabledTip")}>{tr("tf.disabled")}</span>}
                        {unsent.some((p) => p.name === r.name) &&
                          <span className="tf-bypass unsent" title={tr("tf.unsentTip")}>{tr("tf.unsent")}</span>}
                        {bypassed.has(r.name) &&
                          <span className="tf-bypass" title={tr("tf.bypassTip")}>{tr("tf.bypass")}</span>}
                        {/* bonded away: the counters below are real but will
                            never move, because the lanes belong to another port */}
                        {/* the probe this port carries: quiet while it is
                            coming back, amber only when it stops */}
                        {hbMarks[r.name] &&
                          <span className={"tf-hb" + (hbMarks[r.name].down ? " miss" : "")}
                            title={hbTip(hbMarks[r.name])}>{tr("tf.hb")}</span>}
                        {bond &&
                          <span className="tf-bypass bond" title={tr("tf.bondedTip")
                            .replace("{port}", bond.master).replace("{speed}", fmtSpeed(bond.speed))}>
                            {bond.master === r.name ? fmtSpeed(bond.speed) : "→ " + bond.master}</span>}
                      </td>
                      <td className="tf-desc">{descs[r.name] || "—"}</td>
                      <td>{unsure.has(r.name) ? <span className="tf-link down" title={tr("tf.linkUnknownTip")}>{tr("tf.linkUnknown")}</span>
                        : <span className={"tf-link " + (up ? "up" : "down")}>{up ? tr("tf.up") : tr("tf.down")}</span>}</td>
                      <td className="mono">{r.speed ? fmtSpeed(r.speed) : "—"}</td>
                      <td className={"tf-num" + flow(r.name, "in")}><b>{(Number(r.inMbps) || 0).toFixed(2)}</b> <span className="tf-unit">Mbps</span></td>
                      <td className={"tf-num" + flow(r.name, "out")}><b>{(Number(r.outMbps) || 0).toFixed(2)}</b> <span className="tf-unit">Mbps</span></td>
                      <td className={"tf-num mono" + flow(r.name, "in")}>{fmtNum(r.inPackets)}</td>
                      <td className={"tf-num mono" + flow(r.name, "out")}>{fmtNum(r.outPackets)}</td>
                      <td className={"tf-num mono" + flow(r.name, "in")}>{fmtBytes(r.inBytes)}</td>
                      <td className={"tf-num mono" + flow(r.name, "out")}>{fmtBytes(r.outBytes)}</td>
                      <td className={"tf-num mono" + (inDrops ? " tf-bad" : "")}>{fmtNum(inDrops)}</td>
                      {/* out drops are normal on many setups — keep them in the default text colour */}
                      <td className="tf-num mono">{fmtNum(outDrops)}</td>
                      <td className={"tf-num mono" + (errs ? " tf-bad" : "")}>{fmtNum(errs)}</td>
                    </tr>
                    {open && (
                      <tr className="tf-detail-row">
                        <td colSpan={COLSPAN}>
                          <div className="tf-detail">
                            <div className="tf-detail-title">{tr("tf.detailTitle")} · <code>{r.name}</code></div>
                            <div className="tf-detail-sub">{tr("tf.rateGroup")}</div>
                            <div className="tf-detail-grid">
                              <div className="tf-dcell"><span className="tf-dk">{tr("tf.d.inPps")}</span><span className="tf-dv mono">{fmtNum(r.inPps)} {tr("tf.pps")}</span></div>
                              <div className="tf-dcell"><span className="tf-dk">{tr("tf.d.outPps")}</span><span className="tf-dv mono">{fmtNum(r.outPps)} {tr("tf.pps")}</span></div>
                            </div>
                            <div className="tf-detail-sub">{tr("tf.detailTitle")}</div>
                            <div className="tf-detail-grid">
                              {DETAIL_SIMPLE.map((k) => (
                                <div className="tf-dcell" key={k}><span className="tf-dk">{tr("tf.d." + k)}</span><span className="tf-dv mono">{/Bytes$/.test(k) ? fmtBytes(r[k]) : fmtNum(r[k])}</span></div>
                              ))}
                            </div>
                            <div className="tf-detail-sub">{tr("tf.d.lenGroup")}</div>
                            <div className="tf-detail-grid">
                              {DETAIL_LEN.map((k) => (
                                <div className="tf-dcell" key={k}><span className="tf-dk">{tr("tf.d." + k)}</span><span className="tf-dv mono">{fmtNum(r[k])}</span></div>
                              ))}
                            </div>
                            <div className="tf-detail-sub">{tr("tf.d.errGroup")}</div>
                            <div className="tf-detail-grid">
                              {DETAIL_ERR.map((k) => {
                                const v = Number(r[k]) || 0;
                                return <div className="tf-dcell" key={k}><span className="tf-dk">{tr("tf.d." + k)}</span><span className={"tf-dv mono" + (v ? " tf-bad" : "")}>{fmtNum(v)}</span></div>;
                              })}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}


/* ============================================================
   Traffic → Sessions: session tables, protocol/port breakdowns,
   packet types and filter hit counters
   ============================================================ */
function TrafficSessionsTab({ loggedIn, t, filterNames = {} }) {
  const tr = t || ((k) => k);
  const poll = usePolledJson("/grism/task/get_statistics_json", loggedIn);
  const fPoll = usePolledJson("/grism/task/get_filter_counter", loggedIn, { followSec: poll.refreshSec });
  // heartbeat: the status rows are positional, so the target list labels them
  /* The target list only labels the status rows, and it changes when someone
     edits the settings -- not every tick. Polling the whole configuration
     document alongside the counters re-downloaded it every refresh, on a device
     that is already the slow part, for a card that is not even drawn when there
     are no targets. */
  const [hbCfg, setHbCfg] = React.useState({ enable: false, targets: [] });
  React.useEffect(() => {
    if (!loggedIn) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/grism/task/get_config", { credentials: "include" });
        if (res.ok && alive) setHbCfg(parseHeartbeat(await res.json()));
      } catch { /* the rows simply stay unlabelled */ }
    })();
    return () => { alive = false; };
  }, [loggedIn]);
  /* The device answers get_heartbeat_status with a row for every enabled
     target whether or not heartbeat itself is switched on, so with the switch
     off this card listed targets as "down" that nothing was probing. Off means
     no card -- and no request for one, as on the interface page. */
  const hbTargets = hbCfg.targets;
  const hbOn = hbCfg.enable && hbTargets.some((tg) => tg.enable);
  const hbPoll = usePolledJson("/grism/task/get_heartbeat_status", loggedIn && hbOn, { followSec: poll.refreshSec });

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;

  const v4 = summarizeSessions(poll.data?.sessions);
  const v6 = summarizeSessions(poll.data?.sessionsv6, { v6: true });
  const pkts = summarizePacketTypes(poll.data?.packet_type_counter);
  const filters = summarizeFilterCounters(fPoll.data?.filter_counter);
  const hbRows = hbOn ? heartbeatStatusRows(hbTargets, parseHeartbeatStatus(hbPoll.data)) : [];

  const family = (info, label, protoLabel) => info && (
    <section className="sys-card">
      <h3 className="sys-card-title">{label}
        <span className="sys-card-metric">{fmtNum(info.concurrent)} {tr("sess.concurrent").toLowerCase()}</span>
      </h3>
      <div className="sess-figures">
        <div><span className="sess-k">{tr("sess.total")}</span><span className="sess-v mono">{fmtNum(info.total)}</span></div>
        <div><span className="sess-k">{tr("sess.concurrent")}</span><span className="sess-v mono">{fmtNum(info.concurrent)}</span>
          <span className="sess-sub mono">{fmtPct(info.usage)} {tr("sess.ofTotal")}</span></div>
        <div><span className="sess-k">{tr("sess.netflow")}</span><span className="sess-v mono">{fmtNum(info.netflowCount)}</span>
          <span className="sess-sub mono">{info.netflowEps} {tr("sess.eps")}</span></div>
      </div>
      <div className="sess-breakdowns">
        <div><div className="sess-bd-head">{protoLabel}</div>
          <BreakdownTable rows={info.protocols} keyLabel={tr("sess.proto")} labelOf={protocolName} tr={tr} /></div>
        {/* The engine only counts ports 1-1023 (FLOW_CACHE_ACTIVE_PORT_MAX), and
            a session with neither end below that is not counted here at all --
            which reads as missing traffic unless the table says so itself. */}
        <div><div className="sess-bd-head">{tr("sess.tcpPorts")}
          <span className="sess-bd-qual" title={tr("sess.portRangeTip")}>{tr("sess.portRange")}</span></div>
          <BreakdownTable rows={info.tcp} keyLabel={tr("sess.port")} labelOf={portLabel} tr={tr} /></div>
        <div><div className="sess-bd-head">{tr("sess.udpPorts")}
          <span className="sess-bd-qual" title={tr("sess.portRangeTip")}>{tr("sess.portRange")}</span></div>
          <BreakdownTable rows={info.udp} keyLabel={tr("sess.port")} labelOf={portLabel} tr={tr} /></div>
      </div>
    </section>
  );

  return (
    <div className="sys-wrap">
      <TrafficHead title={tr("sess.title")} tr={tr} poll={poll}
        onClear={() => clearCounters("/grism/task/clear_counters").then(() => fPoll.reload())} />
      <p className="page-note">{tr("sess.note")}</p>
      {poll.state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {poll.errMsg}</div>}

      <div className="sess-families">
        {family(v4, tr("sess.v4"), tr("sess.protocols"))}
        {family(v6, tr("sess.v6"), tr("sess.nextHdr"))}
      </div>

      {pkts.length > 0 && (
        <section className="sys-card">
          <h3 className="sys-card-title">{tr("sess.pktTypes")}</h3>
          <div className="tf-detail-grid">
            {pkts.map((p) => (
              <div className="tf-dcell" key={p.key}>
                <span className="tf-dk">{p.key}</span>
                <span className={"tf-dv mono" + (p.count ? "" : " dim")}>{fmtNum(p.count)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {hbRows.length > 0 && (
        <section className="sys-card">
          <h3 className="sys-card-title">{tr("set.heartbeat")}
            <span className="sys-card-metric">{hbRows.filter((r) => r.up).length}/{hbRows.length} {tr("set.hbUp")}</span>
          </h3>
          <table className="tf-table">
            <thead><tr>
              <th>{tr("set.hbTargets")}</th><th>{tr("set.hbSend")}</th><th>{tr("set.hbReceive")}</th>
              <th>{tr("tf.desc")}</th><th>{tr("tf.link")}</th>
            </tr></thead>
            <tbody>
              {hbRows.map((r) => (
                <tr key={r.index}>
                  <td className="tf-name mono">{r.id == null ? `#${r.index}` : `ID ${r.id}`}</td>
                  <td className="mono">{r.sendPort || "—"}</td>
                  <td className="mono">{r.receivePort || "—"}</td>
                  <td className="dim">{r.description || "—"}</td>
                  <td><span className={"hb-state " + (r.up ? "up" : "down")}>
                    <span className="dot" />{r.up ? tr("set.hbUp") : tr("set.hbDown")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="sys-card">
        <h3 className="sys-card-title">{tr("sess.filters")} <span className="sys-card-metric">{filters.length}</span></h3>
        {filters.length === 0 ? <p className="sys-note dim">{tr("sess.noFilters")}</p> : (
          <table className="tf-table sess-filter-table">
            <thead><tr>
              <th>{tr("sess.filterId")}</th><th>{tr("common.name")}</th><th className="tf-num">{tr("sess.refs")}</th>
              <th className="tf-num">{tr("sess.tried")}</th><th className="tf-num">{tr("sess.matched")}</th>
              <th>{tr("sess.rate")}</th><th className="tf-num">{tr("sess.perSec")}</th>
            </tr></thead>
            <tbody>
              {filters.map((f) => (
                <tr key={f.id}>
                  <td className="tf-name">F{f.id}</td>
                  <td className="dim">{filterNames?.[f.id] || <span className="dim">—</span>}</td>
                  <td className="tf-num mono">{f.refs}</td>
                  <td className="tf-num mono">{fmtNum(f.tried)}</td>
                  <td className="tf-num mono">{fmtNum(f.matched)}</td>
                  <td>
                    <div className="tf-share">
                      <div className="tf-share-bar"><div style={{ width: (f.rate * 100).toFixed(1) + "%" }} /></div>
                      <span className="mono">{(f.rate * 100).toFixed(f.rate >= 0.1 ? 0 : 2)}%</span>
                    </div>
                  </td>
                  <td className="tf-num mono">{f.perSecond}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

    </div>
  );
}

/* Hosts behind one service. Busy services can list hundreds, so only the top
   talkers are shown until the user asks for the rest. */
function HostTable({ hosts, tr, limit = 20 }) {
  const [showAll, setShowAll] = React.useState(false);
  const shown = showAll ? hosts : hosts.slice(0, limit);
  const hidden = hosts.length - shown.length;
  return (
    <>
      <table className="tf-mini-table">
        <thead><tr><th>{tr("svc.host")}</th><th className="tf-num">{tr("sess.sessions")}</th><th className="tf-num">{tr("sess.bytes")}</th></tr></thead>
        <tbody>
          {shown.map((h) => (
            <tr key={h.ip}>
              <td className="mono">{h.ip}</td>
              <td className="tf-num mono">{fmtNum(h.sessions)}</td>
              <td className="tf-num mono">{fmtBytes(h.bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(hidden > 0 || showAll) && (
        <button className="tf-more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? `▴ ${tr("tf.showLess")}` : `▾ ${tr("tf.showAll")} (${hidden})`}
        </button>
      )}
    </>
  );
}

/* ============================================================
   Traffic → Blocked: the connections grism_syslogd holds in a live 5-tuple
   filter from a firewall's syslog, each with its seconds left. A page of its
   own (the user's call), shown only while that service is enabled; twenty
   rows a page, a search over addresses, ports, protocol and filter.
   ============================================================ */
const BLOCKED_PAGE = 20;
function TrafficBlockedTab({ loggedIn, t, filterNames = {} }) {
  const tr = t || ((k) => k);
  // its own interval: an entry lives seconds, so 5 s by default rather than the statistics pages' 10
  const poll = usePolledJson("/grism/task/get_tuple5live", loggedIn, { defaultSec: 5, prefKey: "refreshSecBlocked" });
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);
  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;
  const live = poll.data ? parseTuple5Live(poll.data) : null;
  const matched = live ? filterTuple5Rows(live.rows, query) : [];
  const pg = pageSlice(matched, page, BLOCKED_PAGE);
  const filtersOf = (l) => l.tables.map((x) => "F" + x.filterId).join(", ");

  return (
    <div className="sys-wrap">
      <TrafficHead title={tr("blk.title")} tr={tr} poll={poll} />
      <p className="page-note">{tr("blk.note")}</p>
      {poll.state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {poll.errMsg}</div>}
      {poll.state === "loading" && !poll.data ? <Spinner label={tr("blk.loading")} />
        : !live ? null
        : live.tables.length === 0 ? (
          /* no filter of the running configuration has a live table: the engine
             refuses every push, which is what an empty page would hide */
          <p className="sys-note warn">{tr("blk.noTable")}</p>
        ) : (<>
          <div className="mec-pager blk-bar">
            <label className="ml blk-search"><span>{tr("blk.search")}</span>
              <input type="text" value={query} placeholder={tr("blk.searchPh")}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
            <span className="dim blk-count">{tr("blk.count").replace("{n}", matched.length.toLocaleString()).replace("{total}", live.rows.length.toLocaleString()).replace("{filters}", filtersOf(live))}</span>
            {pg.pages > 1 && (
              <div className="mec-pager-btns">
                <button className="copy-btn" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}>‹</button>
                <span className="mono">{pg.page} / {pg.pages}</span>
                <button className="copy-btn" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}>›</button>
              </div>
            )}
          </div>
          {/* each table's fill, and the advice when pushes found it full: the
              engine replaces the entry expiring soonest, so the table is the
              one thing the operator has to size */}
          {live.tables.filter((x) => x.size > 0).map((x) => {
            const issue = tuple5TableIssue(x);
            return (
              <p key={x.filterId} className={"set-hint blk-cap" + (issue ? " warn" : "")}>
                {/* exact counts: a slot count abbreviated to "1.36K" says nothing one can set */}
                {tr("blk.capacity").replace("{filter}", "F" + x.filterId).replace("{used}", x.used.toLocaleString()).replace("{size}", x.size.toLocaleString())}
                {x.replaced > 0 && " " + tr("blk.replaced").replace("{n}", x.replaced.toLocaleString()).replace("{ago}", String(x.replacedAgo ?? "?"))}
                {/* the engine answers at most a few MB: a table bigger than that is listed in part */}
                {x.rows.length < x.used * 0.95 && " " + tr("blk.listed").replace("{n}", x.rows.length.toLocaleString())}
                {issue && " " + tr(issue === "replacing" ? "blk.tableFull" : "blk.tableNearFull").replace("{size}", x.size.toLocaleString())}
              </p>
            );
          })}
          {matched.length === 0 ? <p className="sys-note dim">{query ? tr("blk.noMatch") : tr("blk.none")}</p> : (
            <div className="tf-table-wrap">
              <table className="tf-table blk-table">
                <thead><tr>
                  <th>{tr("sess.filterId")}</th><th>{tr("blk.src")}</th><th>{tr("blk.dst")}</th>
                  <th>{tr("sess.proto")}</th><th className="tf-num">{tr("blk.left")}</th>
                </tr></thead>
                <tbody>
                  {pg.rows.map((r) => (
                    <tr key={`${r.filterId}-${r.sip}-${r.sport}-${r.dip}-${r.dport}-${r.proto}`}>
                      <td className="tf-name">F{r.filterId}{filterNames?.[r.filterId] ? <span className="dim"> · {filterNames[r.filterId]}</span> : null}</td>
                      <td className="mono">{r.sip}:{r.sport}</td>
                      <td className="mono">{r.dip}:{r.dport}</td>
                      <td>{protocolName(r.proto)}</td>
                      <td className="tf-num mono">{r.left}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>)}
    </div>
  );
}

/* ============================================================
   Traffic → Services: flow services and the hosts behind them
   ============================================================ */
function TrafficServicesTab({ loggedIn, t }) {
  const tr = t || ((k) => k);
  const poll = usePolledJson("/grism/task/get_flow_service", loggedIn);
  const [open, setOpen] = React.useState(null);

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;
  const services = summarizeFlowServices(poll.data?.flow_service);

  return (
    <div className="sys-wrap">
      <TrafficHead title={tr("svc.title")} tr={tr} poll={poll} />
      <p className="page-note">{tr("svc.note")}</p>
      {poll.state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {poll.errMsg}</div>}

      {poll.state === "loading" && !poll.data ? <Spinner label={tr("svc.loading")} />
        : services.length === 0 ? <p className="sys-note dim">{tr("svc.none")}</p> : (
        <div className="tf-table-wrap">
          <table className="tf-table">
            <thead><tr>
              <th className="tf-expander" /><th>{tr("svc.service")}</th><th>{tr("svc.scope")}</th>
              <th className="tf-num">{tr("svc.hosts")}</th><th className="tf-num">{tr("sess.sessions")}</th>
              <th className="tf-num">{tr("sess.bytes")}</th>
            </tr></thead>
            <tbody>
              {services.map((s, i) => {
                const isOpen = open === i;
                return (
                  <React.Fragment key={i}>
                    <tr className={"tf-row" + (isOpen ? " open" : "")} onClick={() => setOpen(isOpen ? null : i)}>
                      <td className="tf-expander"><span className="tf-caret" aria-hidden="true">{isOpen ? "▾" : "▸"}</span></td>
                      <td className="tf-name">{s.name}</td>
                      <td><span className={"svc-scope " + s.scope}>{tr("svc." + s.scope)}</span></td>
                      <td className="tf-num mono">{s.hosts.length}</td>
                      <td className="tf-num mono">{fmtNum(s.sessions)}</td>
                      <td className="tf-num mono">{fmtBytes(s.bytes)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="tf-detail-row"><td colSpan={6}>
                        <div className="tf-detail">
                          <div className="tf-detail-title">{tr("svc.hosts")} · <code>{s.name}</code></div>
                          <HostTable hosts={s.hosts} tr={tr} />
                        </div>
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}

/* Which ports the country statistics count (args.countryPorts, empty = all). Whether the engine knows the
   setting is read off the answer of get_country_counter: an older one would take it without a word, so the
   choice is not offered there. LOOP ports are offered too -- a chain can send traffic through one, and that
   is where the same packets come in a second time. */
function CountryPorts({ cfg, descs, nets, value, onChange, tr }) {
  const [known, setKnown] = React.useState(null);
  const [v6, setV6] = React.useState(null);      // does the engine take IPv6 networks among the local ones
  React.useEffect(() => {
    let gone = false;
    fetch("/grism/task/get_country_counter", { credentials: "include" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!gone) { setKnown(d ? countryPortsKnown(d) : null); setV6(d ? countryIpv6Known(d) : null); } }).catch(() => {});
    return () => { gone = true; };
  }, []);
  const chosen = parsePortList(value);
  const real = dataPortNames(cfg, { includeLoop: true, enabledOnly: true });
  const ports = [...new Set([...real, ...chosen])];
  const set = (list) => onChange(formatPortList(sortPortNames(list)));
  return (
    <div id="set-ctry-ports">
      {v6 === false && parseCountryLocalNetworks(nets).v6.length > 0 && <p className="set-hint warn">{tr("set.ctryV6Old")}</p>}
      <div className="oattr-subhead">{tr("set.ctryPorts")}</div>
      {known === false ? <p className="set-hint">{tr("set.ctryPortsOld")}</p> : (<>
        <div className="sdw-ports">
          <span className="sdw-ports-label">{tr("set.ctryPortsLabel")}</span>
          {ports.length === 0 ? <span className="dim">{tr("set.loading")}</span>
            : <CheckAccordion label={tr("set.ctryPortsAll")} alwaysMulti t={tr}
                items={ports.map((n) => ({ id: n, b: n, sub: descs[n] ?? "", on: chosen.includes(n) }))}
                onToggle={(n) => set(chosen.includes(n) ? chosen.filter((p) => p !== n) : [...chosen, n])}
                onSetOne={(n) => set(n ? [n] : [])}
                onAll={(on) => set(on ? ports : [])} />}
        </div>
        <p className="set-hint">{tr(chosen.length ? "set.ctryPortsSomeNote" : "set.ctryPortsAllNote")}</p>
        {real.length > 0 && chosen.filter((p) => !real.includes(p)).map((p) => <p className="set-hint err" key={p}>{tr("set.sdwanUnknownPort")} {p}</p>)}
      </>)}
    </div>
  );
}

/* ============================================================
   Traffic → Countries: GeoIP traffic breakdown
   ============================================================ */
function TrafficCountriesTab({ loggedIn, t, lang = "en" }) {
  const tr = t || ((k) => k);
  const [showAll, setShowAll] = React.useState(false);
  const poll = usePolledJson("/grism/task/get_country_counter", loggedIn);

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;
  const { rows, totalBytes, totalPackets, totalFlows } = summarizeCountries(poll.data?.country_counter);
  // "both": each end's country, the way it always was; "remote": the remote end
  // only, with the direction, once a port has a side or a local network is set
  const extras = summarizeCountryExtras(poll.data);
  const remote = extras.mode === "remote";
  const hasFlows = totalFlows > 0;      // an older engine reports no flow counts
  // rows arrive busiest-first, so the head of the list is the part worth showing
  const shownRows = showAll ? rows : rows.slice(0, 20);
  const hiddenRows = rows.length - shownRows.length;
  // What is not a country, after the countries and never folded away. Only "local to local"
  // is shown: the firmware also reports `unknown` (a remote end the database has no country
  // for) and `undirected` (a flow neither the list nor a port side could place, counted under
  // both countries as before), but those two raised more questions than they answered on the
  // page and are kept to the JSON (user's call, 2026-11-10).
  const extraRows = [["local", extras.local]]
    .filter(([, b]) => b && (b.flows > 0 || b.packets > 0));
  const cols = 4 + (remote ? 2 : 0) + (hasFlows ? 1 : 0);

  return (
    <div className="sys-wrap">
      {/* the clear is the country table's own (clear_country_counter): the port, filter
          and flow counters stay, unlike the other pages' clear */}
      <TrafficHead title={tr("ctry.title")} tr={tr} poll={poll}
        onClear={() => clearCounters("/grism/task/clear_country_counter")} />
      {poll.state === "error" && <div className="sys-err">{tr("tf.loadFailed")}: {poll.errMsg}</div>}
      {extras.ports.length > 0 && <p className="sys-note ctry-ports">{tr("ctry.ports").replace("{ports}", extras.ports.join(lang.startsWith("zh") ? "、" : ", "))}</p>}
      {poll.data && <p className="sys-note dim">{tr(remote ? "ctry.modeRemote" : "ctry.modeBoth")}</p>}

      {rows.length === 0 && extraRows.length === 0 ? <p className="sys-note dim">{tr("ctry.none")}</p> : (
        <>
          <div className="tf-flow-line">
            <span className="tf-flow-seg"><b>{tr("ctry.packets")}</b> <span className="mono">{fmtNum(totalPackets)}</span></span>
            <span className="tf-flow-div">|</span>
            <span className="tf-flow-seg"><b>{tr("ctry.bytes")}</b> <span className="mono">{fmtBytes(totalBytes)}</span></span>
            {hasFlows && <>
              <span className="tf-flow-div">|</span>
              <span className="tf-flow-seg"><b>{tr("ctry.flows")}</b> <span className="mono">{fmtNum(totalFlows)}</span></span>
            </>}
          </div>
          <div className="tf-table-wrap">
            <table className="tf-table">
              <thead><tr>
                <th>{tr("ctry.country")}</th><th className="tf-num">{tr("ctry.packets")}</th>
                <th className="tf-num">{tr("ctry.bytes")}</th>
                {remote && <><th className="tf-num">{tr("ctry.in")}</th><th className="tf-num">{tr("ctry.out")}</th></>}
                {hasFlows && <th className="tf-num">{tr(remote ? "ctry.flowsInOut" : "ctry.flows")}</th>}
                <th>{tr("ctry.share")}</th>
              </tr></thead>
              <tbody>
                {shownRows.map((r) => (
                  <tr key={r.iso}>
                    <td className="tf-name">
                      <span className="ctry-code mono">{r.iso}</span>
                      <span className="ctry-name">{countryName(r.iso, lang)}</span>
                    </td>
                    <td className="tf-num mono">{fmtNum(r.packets)}</td>
                    <td className="tf-num mono">{fmtBytes(r.bytes)}</td>
                    {remote && <>
                      <td className="tf-num mono">{fmtBytes(r.inBytes)}</td>
                      <td className="tf-num mono">{fmtBytes(r.outBytes)}</td>
                    </>}
                    {hasFlows && <td className="tf-num mono">{remote ? `${fmtNum(r.inFlows)} / ${fmtNum(r.outFlows)}` : fmtNum(r.flows)}</td>}
                    <td>
                      <div className="tf-share">
                        <div className="tf-share-bar"><div style={{ width: (r.share * 100).toFixed(1) + "%" }} /></div>
                        <span className="mono">{(r.share * 100).toFixed(r.share >= 0.1 ? 0 : 1)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
                {extraRows.length > 0 && hiddenRows > 0 && !showAll && (
                  <tr className="ctry-extra"><td colSpan={cols} className="dim">…</td></tr>
                )}
                {extraRows.map(([k, b]) => (
                  <tr key={k} className="ctry-extra">
                    <td className="tf-name"><span className="ctry-code mono">—</span><span className="ctry-name">{tr("ctry." + k)}</span></td>
                    <td className="tf-num mono">{fmtNum(b.packets)}</td>
                    <td className="tf-num mono">{fmtBytes(b.bytes)}</td>
                    {remote && <><td /><td /></>}
                    {hasFlows && <td className="tf-num mono">{fmtNum(b.flows)}</td>}
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(hiddenRows > 0 || showAll) && (
            <button className="tf-more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? `▴ ${tr("tf.showLess")}` : `▾ ${tr("tf.showAll")} (${hiddenRows})`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/* ===================== storage browsing =====================
   Shared by the capture page and the replay-pcap inputs: list the enabled
   volumes, the directories inside one, and the files inside that. */
function useStorageBrowser(loggedIn, { defaultDir = "", defaultStorage = "", dirFor = null } = {}) {
  const [storages, setStorages] = React.useState([]);
  const [storage, setStorage] = React.useState("");
  const defaultStorageRef = React.useRef(defaultStorage);
  /* dirFor(volume) names the folder to open a volume on (the capture page: the
     one last used there); without it every volume opens on defaultDir. */
  const dirForRef = React.useRef(dirFor);
  dirForRef.current = dirFor;
  const [dir, setDir] = React.useState(() => (dirFor && defaultStorage ? dirFor(defaultStorage) : defaultDir));
  const [files, setFiles] = React.useState([]);
  const [topDirs, setTopDirs] = React.useState([]);   // the volume's top-level folders
  /* True from a volume change until its folder is settled: until then `dir`
     is still the previous volume's, which a caller remembering folders per
     volume must not file under the new one. A ref, so an effect of the same
     commit sees it. */
  const settlingRef = React.useRef(false);

  // Fetched again after every upload and delete, and right before an upload
  // is checked against it: the free space is what changes under the page.
  const loadStorages = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_storages", { credentials: "include" });
      if (!res.ok) return null;
      const list = parseStorages(await res.json());
      setStorages(list);
      // the caller's volume when the device has it, else the first one
      const want = defaultStorageRef.current;
      setStorage((cur) => cur || (want && list.some((x) => x.name === want) ? want : list[0]?.name || ""));
      return list;
    } catch (e) { warnFetch("storage volumes", e); return null; }
  }, []);
  React.useEffect(() => { if (loggedIn) loadStorages(); }, [loggedIn, loadStorages]);

  const post = React.useCallback(async (fields) => {
    const body = new URLSearchParams();
    Object.entries(fields).forEach(([k, v]) => body.set(k, v));
    const res = await fetch("/grism/task/get_storage_file_list", { method: "POST", credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }, []);

  // Open on the caller's preferred directory when the volume actually has it;
  // otherwise start at the volume root and let the user walk down from there.
  React.useEffect(() => {
    if (!loggedIn || !storage) return;
    const want = dirForRef.current ? dirForRef.current(storage) : defaultDir;
    if (!want && !dirForRef.current) return;
    settlingRef.current = true;
    let alive = true;
    (async () => {
      let next = "";
      try {
        const top = parseStorageDirs(await post({ name: storage }));
        if (!alive) return;
        setTopDirs(top);
        // a nested default ("sda1/day1") is there when its first level is
        next = want && top.includes(want.split("/")[0]) ? want : "";
      } catch { if (!alive) return; setTopDirs([]); }
      settlingRef.current = false;
      setDir(next);
    })();
    return () => { alive = false; };
  }, [loggedIn, storage, post, defaultDir]);

  // The folder dropdown reads the volume's top level again whenever it is
  // opened, so a folder made since shows up.
  const loadTopDirs = React.useCallback(async () => {
    if (!storage) return;
    try { setTopDirs(parseStorageDirs(await post({ name: storage }))); } catch { /* keep what is shown */ }
  }, [storage, post]);

  // Listing a volume with no directory gives its root; with one, that directory.
  const listFiles = React.useCallback(async () => {
    if (!storage) { setFiles([]); return; }
    try {
      const payload = dir ? await post({ name: storage, dir }) : await post({ name: storage });
      setFiles(parseStorageFiles(payload, { storage, dir }));
    } catch { setFiles([]); }
  }, [storage, dir, post]);
  React.useEffect(() => { if (loggedIn) listFiles(); }, [loggedIn, listFiles]);

  const enterDir = React.useCallback((name) => setDir((cur) => joinDir(cur, name)), []);
  const goUp = React.useCallback(() => setDir((cur) => parentDir(cur)), []);

  /* Delete one or several files. The device takes one filename per request, so
     they go in sequence; every failure is collected rather than stopping at the
     first, so a bad file can't hide the ones that did work. */
  const removeFiles = React.useCallback(async (names) => {
    const list = (Array.isArray(names) ? names : [names]).filter(Boolean);
    const failed = [];
    for (const name of list) {
      try {
        const body = new URLSearchParams();
        body.set("name", storage); body.set("dir", dir); body.set("filename", name);
        const res = await fetch("/grism/task/del_storage_file", { method: "POST", credentials: "include",
          headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
        if (!res.ok) throw new Error("HTTP " + res.status);
      } catch (e) { failed.push(`${name}: ${e.message || e}`); }
    }
    await listFiles(); loadStorages();
    if (failed.length) throw new Error(failed.join("; "));
  }, [storage, dir, listFiles, loadStorages]);
  const removeFile = React.useCallback((name) => removeFiles([name]), [removeFiles]);

  return { storages, storage, setStorage, dir, setDir, files, listFiles, loadStorages, removeFile, removeFiles,
    enterDir, goUp, crumbs: dirCrumbs(dir), topDirs, loadTopDirs, settlingRef,
    volume: storages.find((x) => x.name === storage) };
}

/* The volume and directory selectors both pages share. */
/* Just the volume. The replay picker walks folders by its breadcrumbs; the
   capture page adds CaptureFolderPicker beside this. */
function StoragePickers({ br, tr }) {
  return (
    <label className="ml"><span>{tr("cap.storage")}</span>
      <select value={br.storage} onChange={(e) => br.setStorage(e.target.value)}>
        {br.storages.length === 0 && <option value="">{tr("cap.noStorage")}</option>}
        {br.storages.map((x) => <option key={x.name} value={x.name}>{x.name}{x.silent ? " — " + tr("stg.stSilent") : ""}</option>)}
      </select></label>
  );
}

/* The capture page's folder: the volume's folders as a list (2.371.0; before,
   the folder was reached only by walking the file list's breadcrumbs). It and
   the breadcrumbs move the same `dir`, so the files listed are always the
   folder a capture writes to. */
function CaptureFolderPicker({ br, tr }) {
  const choices = captureFolderChoices(br.topDirs, br.dir);
  return (
    <label className="ml"><span>{tr("cap.folder")}</span>
      <select value={br.dir} disabled={!br.storage}
        onMouseDown={br.loadTopDirs} onFocus={br.loadTopDirs}
        onChange={(e) => br.setDir(e.target.value)}>
        {!br.dir && <option value="" disabled>{choices.length ? tr("cap.pickFolder") : tr("cap.noFolder")}</option>}
        {choices.map((d) => <option key={d} value={d}>{d}</option>)}
      </select></label>
  );
}

/* A render error in one tab used to blank the whole application, leaving nothing
   to diagnose from. Contain it: the rest of the UI keeps working and the failure
   is shown with its stack so it can be reported. */
class TabErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("[GRISM Studio] tab render failed:", error, info); }
  componentDidUpdate(prev) { if (prev.tabKey !== this.props.tabKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="sys-wrap">
        <div className="sys-err tab-error">
          <b>{this.props.label}</b>
          <p>{String(this.state.error?.message || this.state.error)}</p>
          <pre>{String(this.state.error?.stack || "").split("\n").slice(0, 6).join("\n")}</pre>
          <button className="copy-btn" onClick={() => this.setState({ error: null })}>{this.props.retryLabel}</button>
        </div>
      </div>
    );
  }
}

/* Tracks which files are ticked for deletion, forgetting the selection whenever
   the listing changes so a stale name can't be sent.

   protectPartial holds back the .tmp the device is writing *right now*: deleting
   it mid-capture leaves the capture running with nowhere to put its packets.
   Once the capture stops -- or the page is reloaded, which is another way of
   saying nobody here started one -- a leftover .tmp is just a file, and holding
   it back would leave something on the volume that cannot be removed. */
function useFileSelection(files, protectPartial = false) {
  const [marked, setMarked] = React.useState([]);
  const names = files.map((f) => f.name).join("\u0000");
  // keyed on the listing's contents: when the folder changes, drop names that
  // are no longer there so a stale selection can't be submitted
  React.useEffect(() => { setMarked((m) => m.filter((n) => !(protectPartial && isPartialCapture(n)) && files.some((f) => !f.isDir && f.name === n))); },
    [names, files, protectPartial]);
  const held = (name) => protectPartial && isPartialCapture(name);
  const deletable = files.filter((f) => !f.isDir && !held(f.name));
  return {
    marked, setMarked,
    toggle: (n) => { if (held(n)) return; setMarked((m) => (m.includes(n) ? m.filter((x) => x !== n) : [...m, n])); },
    allOn: deletable.length > 0 && marked.length === deletable.length,
    toggleAll: () => setMarked((m) => (m.length === deletable.length ? [] : deletable.map((f) => f.name))),
    clear: () => setMarked([]),
    count: deletable.length,
    held,
  };
}

/* Where you are in the volume, and a way back out. */
function StorageCrumbs({ br, tr }) {
  return (
    <div className="crumbs">
      <button className="crumb" disabled={!br.dir} onClick={br.goUp} title={tr("in.up")}>↑</button>
      <button className={"crumb" + (br.dir ? "" : " on")} onClick={() => br.setDir("")}>
        {br.storage || tr("cap.storage")}
      </button>
      {br.crumbs.map((c, i) => (
        <React.Fragment key={c.path}>
          <span className="crumb-sep">/</span>
          <button className={"crumb" + (i === br.crumbs.length - 1 ? " on" : "")}
            onClick={() => br.setDir(c.path)}>{c.name}</button>
        </React.Fragment>
      ))}
    </div>
  );
}

/* Choose pcap files straight off the device's storage. Used inline by the
   replay-pcap input so paths never have to be typed. */
function StorageFilePicker({ tr, loggedIn, chosen = [], onChange, max = 100 }) {
  /* Open where the input's first file is, when it has one -- picking more
     files for a replay of H1/sda1/... used to start over at H1/in every time.
     Taken once, as the picker opens: picking or dropping files must not move
     the folder under the reader. */
  const [start] = React.useState(() => storageLocationOf(chosen[0]));
  const br = useStorageBrowser(loggedIn, start
    ? { defaultStorage: start.storage, defaultDir: start.dir }
    : { defaultDir: "in" });
  const fileRef = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [ask, setAsk] = React.useState(null);        // files queued for deletion
  const sel = useFileSelection(br.files);

  /* Picking several at once: Shift+click picks (or drops) every file between
     the last name clicked and this one, and the header button takes the whole
     folder. Folders and captures still being written are never picked. */
  const lastPick = React.useRef(null);
  const pickable = br.files.filter((f) => !f.isDir && !isPartialCapture(f.name))
    .map((f) => storagePath(br.storage, br.dir, f.name));
  const setMany = (paths, on) => onChange(on
    ? [...chosen, ...paths.filter((p) => !chosen.includes(p))].slice(0, max)
    : chosen.filter((p) => !paths.includes(p)));
  const toggle = (path, shift = false) => {
    const a = pickable.indexOf(lastPick.current), b = pickable.indexOf(path);
    if (shift && a >= 0 && b >= 0) {
      const span = pickable.slice(Math.min(a, b), Math.max(a, b) + 1);
      setMany(span, chosen.includes(lastPick.current));   // follow the anchor's state
    } else {
      onChange(chosen.includes(path)
        ? chosen.filter((p) => p !== path)
        : [...chosen, path].slice(0, max));
    }
    lastPick.current = path;
  };
  const allHere = pickable.length > 0 && pickable.every((p) => chosen.includes(p));

  /* Upload one or more pcaps into the selected volume and directory. Checked
     against the volume's free space first -- H1 is a 1000M tmpfs, and a file
     that does not fit used to be written until the volume was full and then
     left there half-written. Sent with XHR, which reports upload progress;
     fetch does not. */
  const [prog, setProg] = React.useState(null);  // { i, n, name, sent, total, writing, t0 }
  const xhrRef = React.useRef(null);
  const upload = async (list) => {
    const files = [...(list ?? [])];
    if (!files.length || !br.storage || !br.dir) return;
    setBusy(true); setErr("");
    try {
      const vols = await br.loadStorages();
      const vol = vols?.find((x) => x.name === br.storage);
      const chk = uploadSpaceCheck(files, vol ? vol.available : null, br.files);
      if (chk.tooBig.length) throw new Error(tr("in.upTooBig").replace("{name}", chk.tooBig.join(", ")));
      if (!chk.fits) throw new Error(tr("in.upNoSpace")
        .replace("{need}", formatFileSize(chk.need)).replace("{free}", formatFileSize(chk.free)));
      const total = chk.need;
      let done = 0;
      const t0 = Date.now();
      for (const [i, f] of files.entries()) {
        const fd = new FormData();
        fd.append("storage", br.storage);
        fd.append("dir", br.dir);
        fd.append("file", f, f.name);
        const base = { i: i + 1, n: files.length, name: f.name, total, t0 };
        setProg({ ...base, sent: done, writing: false });
        const res = await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          xhrRef.current = x;
          // the destination rides in the URL too, so the device knows it before
          // the body arrives: it checks the room first and writes the file
          // straight into place instead of spooling a copy through /tmp
          x.open("POST", "/grism/task/upload_pcap_file?" +
            new URLSearchParams({ storage: br.storage, dir: br.dir, name: f.name }));
          x.withCredentials = true;
          // e.loaded counts the multipart framing too, so hold it to the file
          x.upload.onprogress = (e) => setProg({ ...base, sent: done + Math.min(e.loaded, f.size),
            writing: e.loaded >= e.total });
          x.onload = () => resolve(x);
          x.onerror = () => reject(new Error(`${f.name}: ${tr("in.upNetErr")}`));
          x.onabort = () => reject(new Error(tr("in.upCancelled")));
          x.send(fd);
        });
        if (res.status < 200 || res.status >= 300) {
          const why = (res.responseText || "").trim().slice(0, 200);
          // 413 comes from nginx (over 1 GB, an HTML page) or from the device
          // itself (no room, a line of text saying how much)
          const nginx413 = res.status === 413 && (!why || why.startsWith("<"));
          throw new Error(`${f.name}: ${nginx413 ? tr("in.upTooBig").replace("{name}", f.name) : why || "HTTP " + res.status}`);
        }
        done += f.size;
      }
    } catch (e) { setErr(String(e.message || e)); }
    finally {
      xhrRef.current = null; setProg(null); setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
      br.listFiles(); br.loadStorages();
    }
  };
  React.useEffect(() => () => xhrRef.current?.abort(), []);

  const remove = async (names) => {
    setErr("");
    const list = Array.isArray(names) ? names : [names];
    try { await br.removeFiles(list); }
    catch (e) { setErr(String(e.message || e)); }
    finally {
      // deleted files can't be replayed, so drop them from the selection too
      const gone = new Set(list.map((n) => storagePath(br.storage, br.dir, n)));
      if (chosen.some((p) => gone.has(p))) onChange(chosen.filter((p) => !gone.has(p)));
      sel.clear();
    }
  };

  return (
    <div className="storage-picker">
      <div className="set-grid">
        <StoragePickers br={br} tr={tr} />
        <button className="copy-btn storage-reload" onClick={br.listFiles}>{tr("sys.refresh")}</button>
      </div>
      {br.volume && (
        <p className="set-hint">{tr("cap.used")} <span className="mono">{fmtKB(br.volume.usage)}</span>
          {" · "}{tr("cap.free")} <span className="mono">{fmtKB(br.volume.available)}</span></p>
      )}

      <div className="storage-upload">
        <input ref={fileRef} type="file" accept=".pcap,.pcapng,.cap" multiple style={{ display: "none" }}
          onChange={(e) => upload(e.target.files)} />
        <button className="copy-btn" disabled={busy || !br.storage || !br.dir}
          onClick={() => fileRef.current?.click()}>
          {busy ? tr("in.uploading") : tr("in.upload")}</button>
        <span className="dim">{tr("in.uploadHint")}</span>
      </div>
      {prog && (() => {
        const p = prog.total > 0 ? Math.min(100, Math.floor((prog.sent / prog.total) * 100)) : 0;
        const secs = (Date.now() - prog.t0) / 1000;
        const rate = secs > 1 ? prog.sent / secs : 0;
        return (
          <div className="upload-prog">
            <div className="upload-prog-row">
              <span className="mono upload-prog-name">{prog.name}</span>
              {prog.n > 1 && <span className="dim">{prog.i}/{prog.n}</span>}
              <span className="upload-prog-pct mono">{prog.writing ? tr("in.upWriting") : p + "%"}</span>
              <button className="copy-btn" onClick={() => xhrRef.current?.abort()}>{tr("xf.cancel")}</button>
            </div>
            <div className="upload-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
              <div style={{ width: p + "%" }} /></div>
            <div className="dim mono upload-prog-sub">{formatFileSize(prog.sent)} / {formatFileSize(prog.total)}
              {rate > 0 && <> · {formatFileSize(Math.round(rate))}/s</>}</div>
          </div>
        );
      })()}
      {err && <div className="sys-err">{err}</div>}

      <StorageCrumbs br={br} tr={tr} />
      <div className="storage-upload">
        <button className="copy-btn" disabled={pickable.length === 0}
          onClick={() => setMany(pickable, !allHere)}>
          {allHere ? tr("in.unpickAll") : tr("in.pickAll")}
          {pickable.length > 0 ? ` (${pickable.length})` : ""}</button>
        <span className="dim">{tr("in.pickRangeHint")}</span>
      </div>
      <div className="tf-table-wrap storage-files">
        <table className="tf-table cap-table">
          <thead><tr>
            <th>{tr("cap.file")}</th>
            <th className="tf-num">{tr("sess.bytes")}</th>
            <th>{tr("cap.modified")}</th>
            <th className="sel-head" colSpan={2}>
              <div className="sel-head-in">
                <button className="del" disabled={sel.marked.length === 0}
                  onClick={() => setAsk(sel.marked)}>
                  {tr("cap.delSelected")}{sel.marked.length > 0 ? ` (${sel.marked.length})` : ""}</button>
                <input type="checkbox" title={tr("cap.selectAll")}
                  checked={sel.allOn} disabled={sel.count === 0} onChange={sel.toggleAll} />
              </div>
            </th>
          </tr></thead>
          <tbody>
            {br.files.length === 0 && (
              <tr><td colSpan={5} className="dim storage-empty">{tr("cap.noFiles")}</td></tr>
            )}
            {br.files.map((f) => {
              if (f.isDir) return (
                <tr key={"d:" + f.name} className="cap-dir" onClick={() => br.enterDir(f.name)}>
                  <td className="mono cap-name"><span className="dir-icon" aria-hidden="true">▸</span> {f.name}</td>
                  <td className="tf-num dim">{tr("in.folder")}</td>
                  <td className="mono dim">{f.modified}</td>
                  <td /><td className="sel-col" />
                </tr>
              );
              const path = storagePath(br.storage, br.dir, f.name);
              return (
                <tr key={"f:" + f.name} className={sel.marked.includes(f.name) ? "marked" : ""}>
                  {/* the name is the control: clicking it queues the file for replay */}
                  <td className={"mono cap-name pick-name" + (chosen.includes(path) ? " picked" : "")}
                    onClick={(e) => toggle(path, e.shiftKey)} role="button" tabIndex={0}
                    onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); /* no text selection */ }}
                    title={chosen.includes(path) ? tr("in.remove") : tr("in.pickFiles")}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(path); } }}>
                    <span className="pick-mark" aria-hidden="true">{chosen.includes(path) ? "✓" : ""}</span>
                    {f.name}
                  </td>
                  <td className="tf-num mono">{fmtBytes(f.bytes)}</td>
                  <td className="mono dim">{f.modified}</td>
                  <td className="cap-actions">
                    {isPartialCapture(f.name)
                      ? <span className="dim file-partial">{tr("cap.writing")}</span>
                      : <a className="copy-btn" href={apiUrl(f.href)} download>{tr("cap.download")}</a>}
                  </td>
                  <td className="sel-col">
                    <input type="checkbox" disabled={sel.held(f.name)}
                      title={sel.held(f.name) ? tr("cap.noDelWriting") : tr("cap.markForDelete")}
                      checked={sel.marked.includes(f.name)} onChange={() => sel.toggle(f.name)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {ask && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsk(null)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{ask.length > 1 ? `${tr("cap.delTitleN")} (${ask.length})` : tr("cap.delTitle")}</div>
            <p className="modal-body">{tr("cap.delBody")}
              <br />{ask.map((n) => <code className="cap-del-name" key={n}>{n}</code>)}</p>
            <button className="opt drop" onClick={() => { const n = ask; setAsk(null); remove(n); }}>
              <span className="opt-name">{tr("common.delete")}</span>
              <span className="opt-desc">{tr("cap.delDesc")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAsk(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Traffic → Capture: record packets to a storage volume for a
   fixed number of seconds, then download the pcap
   ============================================================ */
/* The hover that says what a filter is testing or what an output does. Several
   places can only fit "F1" or "O2" -- the overview's chain diagram, and the
   simulator's switches and trace -- and the reference is enough to find the
   thing but not to read the page.

   Fixed rather than absolute: each of those sits inside something that
   scrolls, and a box that scrolls on one axis clips on both. */
function useNodeTip() {
  const [tip, setTip] = React.useState(null);
  const show = (ev, { rows = [], outs = [], op = "", ports = [], vlan = "", kind = "" }) => {
    // nothing more to say than the node already does
    if (!rows.length && !outs.length && !ports.length && !vlan) return;
    const b = ev.currentTarget.getBoundingClientRect();
    // both edges of the anchor: the tip goes above it, or below when the top
    // of the window is too close -- a filter with a dozen conditions is tall
    setTip({ x: b.left + b.width / 2, top: b.top, bottom: b.bottom, rows, outs, op, ports, vlan, kind });
  };
  return { tip, show, hide: () => setTip(null) };
}

/* What a blocked write answers with. Read by whatever error path the caller
   already has, so no call site needs to know about the account. */
const READ_ONLY_BODY = "read-only account: this device session may not change the configuration";

const GAP = 8;   // breathing room kept between a tip and the window edge

function NodeTip({ tip }) {
  const ref = React.useRef(null);
  const [at, setAt] = React.useState(null);
  /* Placed after measuring, before paint: a long tip above a node near the top
     of the window was drawn off-screen entirely, and a wide one beside a node
     at the edge ran past it. */
  React.useLayoutEffect(() => {
    if (!tip || !ref.current) { setAt(null); return; }
    const b = ref.current.getBoundingClientRect();
    /* Above unless there is more room below. Measuring both sides matters for
       the node at the top of a long chain as much as for the one at the
       bottom: flipping on "does it fit above" alone put a tall tip below a
       node near the foot of the window, where it fit even less. */
    const above = tip.top - GAP, under = window.innerHeight - tip.bottom - GAP;
    const below = b.height > above && under > above;
    const room = below ? under : above;
    const half = b.width / 2;
    setAt({
      x: Math.min(Math.max(tip.x, half + GAP), window.innerWidth - half - GAP),
      y: below ? tip.bottom : tip.top,
      below,
      // still taller than the side it sits on: let it scroll rather than run off
      maxH: b.height > room ? Math.max(room, 90) : null,
    });
  }, [tip]);
  if (!tip) return null;
  return (
    <div ref={ref} className={"ch-tip fixed" + (at?.below ? " below" : "")}
      style={{ left: at?.x ?? tip.x, top: at?.y ?? tip.top,
               maxHeight: at?.maxH ? at.maxH + "px" : undefined,
               overflowY: at?.maxH ? "auto" : undefined }} role="tooltip">
      {(tip.ports ?? []).map((p) => (
        <div className="ch-tip-row" key={"p" + p.name}>
          <span className="ch-tip-id out">{p.name}</span>
          {p.desc && <span className="ch-tip-name">{p.desc}</span>}
          {tip.kind && <span className="ch-tip-cond">{tip.kind}</span>}
        </div>
      ))}
      {/* the chain's own VLAN handling, which nothing else in the picture shows */}
      {tip.vlan && (
        <div className="ch-tip-row">
          <span className="ch-tip-id">VLAN</span>
          <span className="ch-tip-cond">{tip.vlan}</span>
        </div>
      )}
      {tip.outs.map((o) => (
        <div className="ch-tip-row" key={o.id}>
          <span className="ch-tip-id out">{o.id}{o.port ? ` → ${o.port}` : ""}</span>
          {o.name && <span className="ch-tip-name">{o.name}</span>}
          <span className="ch-tip-cond">{o.actions.join(" · ")}</span>
        </div>
      ))}
      {tip.rows.map((r, i) => (
        <div className="ch-tip-row" key={r.id + i}>
          <span className={"ch-tip-id" + (r.neg ? " neg" : "") + (r.missing ? " miss" : "")}>
            {(r.neg ? "!" : "") + r.id}</span>
          {r.name && <span className="ch-tip-name">{r.name}</span>}
          <span className={"ch-tip-cond" + (r.missing ? " miss" : "")}>{r.cond}</span>
          {i < tip.rows.length - 1 && <span className="ch-tip-op">{tip.op}</span>}
        </div>
      ))}
    </div>
  );
}

/* Reads a capture file as it grows and shows the packets in it.

   Nothing here asks the device for anything new: the listing already says
   which file is being written, and download_storage_file hands back the slice
   after the last one read. The decoding is all in the browser, so the filter
   box costs the device nothing either.

   The reader is deliberately one-shot. If it loses the record boundary it
   stops rather than guessing, and the way back is a fresh reader on the next
   file -- rotation guarantees that one starts with a clean pcap header. */
const LIVE_KEEP = [200, 500, 1000, 2000, 5000];   // packets kept; older fall off the top
const LIVE_SLICE = 1024 * 1024;                  // bytes asked for per poll

function PacketLive({ storage, dir, filename, names = [], q, onQ, tr, onClose }) {
  const [packets, setPackets] = React.useState([]);
  const [selNo, setSelNo] = React.useState(null);
  const [paused, setPaused] = React.useState(false);
  const [follow, setFollow] = React.useState(true);
  const [keep, setKeep] = React.useState(() => {
    const n = Number(readPrefs().captureLiveKeep);
    return LIVE_KEEP.includes(n) ? n : 1000;
  });
  const [stat, setStat] = React.useState({ read: 0, size: 0, seen: 0, err: "", ended: false, name: "" });
  const reader = React.useRef(null);
  const tail = React.useRef({ offset: 0, name: "" });
  const seq = React.useRef(0);
  const listRef = React.useRef(null);
  /* Held in a ref, not read from the prop: the listing refreshes every second
     while a capture runs, and depending on it would tear down the poll -- and
     the reader with it -- once a second. */
  const namesRef = React.useRef(names);
  React.useEffect(() => { namesRef.current = names; }, [names]);
  const missing = React.useRef(0);          // consecutive unresolved 404s
  /* Read through a ref inside the poll: making the poll depend on the setting
     would tear the reader down and restart it mid-file every time the number
     changed. Lowering it trims what is already held, in its own effect. */
  const keepRef = React.useRef(keep);
  React.useEffect(() => {
    keepRef.current = keep;
    setPackets((prev) => (prev.length > keep ? prev.slice(prev.length - keep) : prev));
  }, [keep]);

  // a different file is a different capture: new reader, nothing carried over
  React.useEffect(() => {
    reader.current = createPcapReader();
    tail.current = { offset: 0, name: filename || "" };
    seq.current = 0;
    missing.current = 0;
    setPackets([]); setSelNo(null);
    setStat({ read: 0, size: 0, seen: 0, err: "", ended: false, name: filename || "" });
  }, [storage, dir, filename]);

  React.useEffect(() => {
    if (!filename || paused) return;
    let cancelled = false, timer = null;
    const slice = async (name) => {
      const res = await fetch(`${captureFileHref(storage, dir, name)}&offset=${tail.current.offset}&limit=${LIVE_SLICE}`,
        { credentials: "include" });
      return res;
    };
    const run = async () => {
      let again = true;
      try {
        let res = await slice(tail.current.name);
        /* The capture ended and the device renamed the file out from under us.
           Its last bytes are still unread, so follow the rename rather than
           dropping the end of the capture the user was watching. */
        if (res.status === 404 && isPartialCapture(tail.current.name)) {
          const done = finishedCaptureName(tail.current.name, namesRef.current.map((f) => f.name ?? f));
          if (!done) {
            /* Not in the listing -- but the listing refreshes on its own clock
               and the rename lands first, so absence from it is not yet proof.
               Only after several polls is the file really gone, which is what
               happens to a capture that matched no traffic: it is unlinked
               rather than renamed. */
            if (!cancelled && ++missing.current >= 5) { setStat((s) => ({ ...s, ended: true })); return; }
            if (!cancelled) timer = setTimeout(run, 1000);
            return;
          }
          missing.current = 0;
          tail.current.name = done;
          res = await slice(done);
          if (res.ok && !cancelled) setStat((s) => ({ ...s, ended: true, name: done }));
        }
        if (!res.ok) throw new Error("HTTP " + res.status);
        const size = Number(res.headers.get("X-File-Size") || 0);
        const buf = new Uint8Array(await res.arrayBuffer());
        if (cancelled) return;
        tail.current.offset += buf.length;
        if (buf.length) {
          /* Only the newest records of a slice can stay in the list, so only
             those are decoded: a megabyte of small packets is nine thousand
             of them, and all but the last `keep` used to be decoded and
             dropped in the same breath. They are still counted. */
          const recs = reader.current.feed(buf);
          const skip = Math.max(0, recs.length - keepRef.current);
          seq.current += skip;
          const rows = (skip ? recs.slice(skip) : recs).map((p) => {
            const d = decodePacket(p.data, reader.current.linktype);
            return {
              no: ++seq.current, tsMs: p.tsMs, caplen: p.caplen, origlen: p.origlen,
              data: p.data, d,
              /* built once here: rebuilding it per packet on every filter
                 recompute was most of what filtering cost */
              text: packetRowText(d),
            };
          });
          if (rows.length) setPackets((prev) => {
            const all = prev.concat(rows);
            return all.length > keepRef.current ? all.slice(all.length - keepRef.current) : all;
          });
        }
        setStat((s) => ({ ...s, read: tail.current.offset, size, seen: seq.current,
          err: reader.current.error || "" }));
        // a file that is not being written any more has nothing left to give
        if (reader.current.error || (!isPartialCapture(tail.current.name) && size > 0 && tail.current.offset >= size)) again = false;
      } catch (e) {
        if (!cancelled) setStat((s) => ({ ...s, err: String(e.message || e) }));
      }
      /* Scheduled after the request finishes rather than on an interval: a poll
         on a MIPS device can take longer than the gap, and overlapping requests
         would read the same bytes twice and desync the reader. */
      if (!cancelled && again) timer = setTimeout(run, 1000);
    };
    run();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [storage, dir, filename, paused]);

  const expr = React.useMemo(() => parseFilterExpr(q), [q]);
  const shown = React.useMemo(() => {
    if (!expr.ok || expr.empty) return packets;   // a broken filter shows everything, and says so
    return packets.filter((p) => expr.test({ text: p.text, f: p.d.f }));
  }, [packets, expr]);

  /* Keyed on the newest packet, not on how many are held.

     The list is a ring: once it reaches LIVE_KEEP the oldest fall off the top
     as new ones arrive, so the length stops changing while packets keep
     coming -- and the effect, which only watched the length, stopped firing.
     The view followed the newest right up until the buffer filled and then
     quietly stopped, which is exactly when there is most to follow. A filter
     that matches at a steady rate plateaus the same way.

     A layout effect, so the scroll lands in the same frame the rows do rather
     than a painted frame later. */
  const newestNo = shown.length ? shown[shown.length - 1].no : 0;
  React.useLayoutEffect(() => {
    if (follow && !paused && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [newestNo, shown.length, follow, paused]);

  /* Walking the list with the arrow keys, over what is on screen rather than
     what is held -- with a filter on, Down goes to the next matching packet.
     Following the newest is turned off by the first keypress: otherwise the
     next second's packets scroll the selection away again. */
  const step = (to) => {
    if (!shown.length) return;
    const at = shown.findIndex((p) => p.no === selNo);
    const next = to === "first" ? 0 : to === "last" ? shown.length - 1
      : at < 0 ? (to > 0 ? 0 : shown.length - 1)
      : Math.min(shown.length - 1, Math.max(0, at + to));
    setFollow(false);
    setSelNo(shown[next].no);
  };
  const onKeys = (e) => {
    const k = e.key;
    if (k !== "ArrowDown" && k !== "ArrowUp" && k !== "Home" && k !== "End") return;
    e.preventDefault();          // the list would scroll under the selection
    step(k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : k === "Home" ? "first" : "last");
  };
  // keep the selected row in view when it was moved by the keyboard
  React.useEffect(() => {
    if (selNo == null || !listRef.current) return;
    listRef.current.querySelector(".pl-row.on")?.scrollIntoView({ block: "nearest" });
  }, [selNo]);

  const sel = packets.find((p) => p.no === selNo) || null;
  const behind = Math.max(0, stat.size - stat.read);

  return (
    <section className="sys-card">
      <h3 className="sys-card-title">{tr("cap.live")}
        <span className="sys-card-metric">{stat.seen}</span>
        <span className="pl-file mono dim">{tr("cap.liveOf")} {stat.name || filename}</span>
        {stat.ended && <span className="pl-ended">{tr("cap.liveEnded")}</span>}
        <button className="copy-btn" onClick={onClose}>{tr("cap.liveClose")}</button>
      </h3>

      <div className="pl-bar">
        <label className="pl-q"><span>{tr("cap.liveFilter")}</span>
          <input className={expr.ok ? "" : "bad"} value={q} onChange={(e) => onQ(e.target.value)}
            placeholder="tcp.port == 443 and not arp" title={tr("cap.liveFilterHint")} /></label>
        <button className="copy-btn" onClick={() => setPaused((v) => !v)}>
          {paused ? tr("cap.liveResume") : tr("cap.livePause")}</button>
        <label className="tf-interval"><input type="checkbox" checked={follow}
          onChange={(e) => setFollow(e.target.checked)} /> {tr("cap.liveFollow")}</label>
        <label className="pl-keep" title={tr("cap.liveKeepHint")}><span>{tr("cap.liveKeep")}</span>
          <select value={keep} onChange={(e) => {
            const n = Number(e.target.value); setKeep(n); writePref("captureLiveKeep", n);
          }}>{LIVE_KEEP.map((n) => <option key={n} value={n}>{n.toLocaleString()}</option>)}</select></label>
        <span className="pl-stats dim">
          {shown.length} {tr("cap.liveShown")}
          {stat.seen > packets.length && <> · {tr("cap.liveTrimmed").replace("{n}", keep.toLocaleString())}</>}
          {behind > 0 && <> · <span className="pl-behind">{tr("cap.liveBehind")} {fmtBytes(behind)}</span></>}
        </span>
      </div>
      {/* A filter that does not parse shows everything rather than nothing:
          an empty list is indistinguishable from "no packet matched". */}
      {!expr.ok && <p className="pl-flt-bad">{tr("cap.fltBad")} {tr(
        expr.error === "operand" ? "cap.fltOperand" : expr.error === "field" ? "cap.fltField" : "cap.fltUnbalanced")}</p>}
      {/* Said out loud rather than left in a tooltip: "filter" on a packet
          list reads as Wireshark's display filter, and someone typing
          tcp.port == 443 here would get an empty list and no idea why. */}
      <p className="pl-flt-help dim">{tr("cap.liveFilterWhat")}</p>
      {stat.err && <div className="sys-err">{stat.err}</div>}

      <div className="pl-split">
        <div className="pl-list" ref={listRef} tabIndex={0} onKeyDown={onKeys}
          role="listbox" aria-label={tr("cap.live")} aria-activedescendant={selNo == null ? undefined : "pl-" + selNo}>
          {packets.length === 0 ? <p className="sys-note dim">{tr("cap.liveWaiting")}</p>
            : shown.length === 0 ? <p className="sys-note dim">{tr("cap.liveNoMatch")}</p> : (
            <table className="tf-table pl-table">
              <thead><tr>
                <th className="tf-num">{tr("cap.colNo")}</th><th>{tr("cap.colTime")}</th>
                <th>{tr("cap.colSrc")}</th><th>{tr("cap.colDst")}</th>
                <th>{tr("cap.colProto")}</th><th className="tf-num">{tr("cap.colLen")}</th>
                <th>{tr("cap.colInfo")}</th>
              </tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.no} id={"pl-" + p.no} role="option" aria-selected={p.no === selNo}
                    className={"pl-row" + (p.no === selNo ? " on" : "")}
                    onClick={(e) => { e.currentTarget.closest(".pl-list")?.focus(); setSelNo(p.no === selNo ? null : p.no); }}>
                    <td className="tf-num dim mono">{p.no}</td>
                    <td className="mono">{fmtPacketTime(p.tsMs)}</td>
                    <td className="mono pl-addr">{p.d.src}</td>
                    <td className="mono pl-addr">{p.d.dst}</td>
                    <td className="pl-protos"><span className={"pl-proto " + p.d.proto.replace(/[^a-z0-9]/gi, "").toLowerCase()}>{p.d.proto}</span>
                      {p.d.via && <span className="pl-via" title={tr("cap.liveVia").replace("{tunnel}", p.d.via)}>{p.d.via}</span>}</td>
                    <td className="tf-num mono">{p.origlen}</td>
                    <td className="pl-info" title={p.d.info}>{p.d.info}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Below the list rather than beside it: the layers read across the
            full width instead of down a narrow column, and a hex dump is 71
            characters wide -- in a side pane it was cut off. */}
        <div className="pl-detail">
          <div className="pl-detail-head">{tr("cap.liveDetail")}
            <span className="pl-keys dim">{tr("cap.liveKeys")}</span>
            {sel && <span className="pl-meta mono dim">
              #{sel.no} · {fmtPacketTime(sel.tsMs)} · {sel.origlen} {tr("cap.liveBytes")}
              {sel.caplen !== sel.origlen && <> · {sel.caplen} {tr("cap.liveCaptured")}</>}
            </span>}
          </div>
          {!sel ? <p className="sys-note dim">{tr("cap.livePick")}</p> : (
            <div className="pl-detail-body">
              <div className="pl-layers">
                {sel.d.layers.map((l, i) => (
                  <div className="pl-layer" key={i}>
                    <div className="pl-layer-name">{l.name}</div>
                    <dl className="pl-fields">
                      {l.fields.map(([k, v], j) => (
                        <React.Fragment key={j}><dt>{k}</dt><dd className="mono">{String(v)}</dd></React.Fragment>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
              <pre className="pl-hex mono">{hexDump(sel.data).join("\n")}</pre>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function CaptureTab({ loggedIn, t, lang, ports, portDescs = {}, filterIds, doc, loopPorts = [], onApplyXml, onGoExport }) {
  const tr = t || ((k) => k);
  /* The last capture's settings come back (2.371.0; the user: 封包側錄幫我記住上次
     選擇的參數): interfaces, filter, seconds, volume, and the folder last used on
     each volume -- per device, since a manager serves every node from one
     origin. What the device no longer has is left out where it is used (an
     interface it lacks, a filter the document no longer holds), not dropped
     from what is kept: the port list and the document arrive after the page. */
  const prefKey = capturePrefKey(API_BASE);
  const [saved] = React.useState(() => restoredCapture(readPrefs()[prefKey]));
  const [sel, setSel] = React.useState(saved.ports);  // ingress ports
  const [filter, setFilter] = React.useState(saved.filter);
  const [stl, setStl] = React.useState(saved.stl);
  const dirsRef = React.useRef(saved.dirs);
  const br = useStorageBrowser(loggedIn, { defaultDir: "snapshot", defaultStorage: saved.storage,
    dirFor: (vol) => captureDirFor({ dirs: dirsRef.current }, vol) });
  const { storage, dir, files, listFiles } = br;
  const selOn = sel.filter((p) => ports.includes(p));
  const filterOn = filter && filterIds.some((f) => String(f.id) === filter) ? filter : "";
  React.useEffect(() => {
    if (!loggedIn) return;
    const keep = { ports: sel, filter, stl: Number(stl) || saved.stl, storage: storage || saved.storage, dirs: dirsRef.current };
    if (storage && !br.settlingRef.current) keep.dirs = dirsRef.current = { ...dirsRef.current, [storage]: dir };
    writePref(prefKey, keep);
  }, [loggedIn, sel, filter, stl, storage, dir]);
  const [running, setRunning] = React.useState(0);   // seconds left while capturing
  const [err, setErr] = React.useState("");
  const [auto, setAuto] = React.useState(true);     // keep the folder listing fresh
  const [ask, setAsk] = React.useState(null);       // { kind: "start" | "delete", file? }
  const [applying, setApplying] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  /* Whether this page has an instant capture loaded on the device. The
     countdown is not the same thing: <stl> only stops the output emitting, and
     the configuration -- with the file it is writing -- stays on the device
     until something replaces it. So the .tmp stays held from the moment the
     capture is submitted until Stop clears it, or until the page is opened
     again, which is the only other way this state goes away. */
  const [loaded, setLoaded] = React.useState(false);
  const fileSel = useFileSelection(files, loaded);
  /* Offering the detour rather than only describing it. The edit is handed to
     the Export tab rather than submitted: this rearranges the packet path of a
     device that is carrying traffic, and that is the user's call to make after
     reading it. */
  const [fixAsk, setFixAsk] = React.useState(null);
  const [fixErr, setFixErr] = React.useState("");
  /* The file the live view is reading. Latched rather than derived from the
     listing: the device renames the .tmp when the capture ends, and deriving
     it would tear the view away at exactly the moment the last packets
     arrive. PacketLive follows the rename itself. */
  const [liveFile, setLiveFile] = React.useState(null);
  /* Decoding every packet in the browser is not something to impose: it polls
     the file while it is being written, and someone who only wants the pcap
     should be able to say so before starting. Remembered like the other UI
     preferences, so the choice survives the next visit. */
  const [liveOn, setLiveOn] = React.useState(() => readPrefs().captureLive !== false);
  /* Held here, not in PacketLive: starting a capture takes the card away until
     the next .tmp appears, and a filter someone typed should not go with it. */
  const [liveQ, setLiveQ] = React.useState("");
  /* A .tmp in the listing is the device's own record that a capture output is
     still open -- it renames the file, stamping the end time into the name,
     only when it closes it. So that, not `loaded`, is what decides whether
     there is something live to show.

     `loaded` is per-mount state, and this tab unmounts when you navigate away.
     Requiring it meant coming back to a capture that was still running showed
     the folder and nothing else: the packets were still being written, and the
     page had simply forgotten it was the one that asked for them. */
  React.useEffect(() => {
    if (liveFile || !liveOn) return;
    const tmp = files.find((f) => !f.isDir && isPartialCapture(f.name));
    if (tmp) setLiveFile(tmp.name);
  }, [files, liveFile, liveOn]);

  // while a capture runs, count down and refresh the folder every second
  React.useEffect(() => {
    if (running <= 0) return;
    const id = setInterval(() => { listFiles(); setRunning((n) => n - 1); }, 1000);
    return () => clearInterval(id);
  }, [running, listFiles]);
  React.useEffect(() => { if (running === 0) listFiles(); }, [running]);  // final refresh
  React.useEffect(() => {
    if (!loggedIn || !auto || running > 0) return;   // the capture poll covers the running case
    return everySeen(listFiles, 5000);
  }, [loggedIn, auto, running, listFiles]);

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;

  const opts = { ports: selOn, filter: filterOn, stl: Number(stl) || 0, storage, dir };
  const problems = captureProblems(opts);
  const rewrites = captureRewriteRisk(doc, selOn);
  const offerFix = () => {
    setFixErr("");
    const plan = buildLoopFix(doc, selOn, loopPorts);
    if (!plan.ok) { setFixErr(tr("cap.rwFixNone")); return; }
    setFixAsk(plan);
  };
  const applyFix = (plan) => {
    setFixAsk(null);
    try {
      onApplyXml(serializeRun(plan.doc));     // throws if it will not parse back
      onGoExport?.();
    } catch (e) { setFixErr(tr("cap.rwFixFailed") + ": " + (e.message || e)); }
  };

  const start = async () => {
    setErr("");
    setLiveFile(null);              // the next .tmp is what the live view follows
    try {
      const body = new URLSearchParams(); body.set("data", buildInstantCapture(opts));
      const res = await fetch("/grism/task/submit_instant", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) {
        const why = res.status === 400 ? (await res.text().catch(() => "")).trim() : "";
        throw new Error(why ? deviceMsg(why.slice(0, 1200), lang) : "HTTP " + res.status);
      }
      setLoaded(true);
      // The device needs a moment to apply the configuration. Counting down from
      // the submit would start the clock before the capture does, so wait until
      // it reports it has finished loading.
      setApplying(true);
      await new Promise((r) => setTimeout(r, 1000));
      for (let i = 0; i < 60; i++) {
        try {
          const st = await fetch("/grism/task/get_status", { credentials: "include" });
          if (st.ok) {
            const body = await st.json().catch(() => null);
            if (body && body.loading === false) break;
          }
        } catch { /* keep waiting */ }
        await new Promise((r) => setTimeout(r, 1000));
      }
      setApplying(false);
      setRunning(Number(stl) || 0);
    } catch (e) { setApplying(false); setErr(String(e.message || e)); }
  };

  /* Cut a capture short. The <stl> only stops the output emitting; the instant
     configuration stays loaded until something replaces it, and an empty <run/>
     is what forces that reload. The countdown stops with it, and the listing is
     read again because the device renames the .tmp it was writing. */
  const stop = async () => {
    setErr("");
    setStopping(true);
    try {
      const body = new URLSearchParams(); body.set("data", "<run/>");
      const res = await fetch("/grism/task/submit_instant", { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setRunning(0);
      setLoaded(false);
      await new Promise((r) => setTimeout(r, 1500));
      listFiles();
    } catch (e) { setErr(String(e.message || e)); }
    finally { setStopping(false); }
  };

  return (
    <div className="sys-wrap">
      <div className="sys-head"><h2 className="sys-title">{tr("cap.title")}</h2></div>
      <p className="page-note">{tr("cap.note")}</p>

      <section className="sys-card">
        <div className="set-grid">
          <InterfacePicker value={selOn.length === ports.length ? "all" : selOn.join(",")} ports={ports} descs={portDescs} tr={tr}
            hideBulk onChange={(v) => setSel(interfacesToList(v, ports))} />
          <label className="ml"><span>{tr("set.lgFilter")}</span>
            <select value={filterOn} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{tr("set.lgAllTraffic")}</option>
              {filterIds.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select></label>
          <label className="ml" style={{ flex: "0 1 150px" }}><span>{tr("cap.stl")}</span>
            <input type="number" min="1" max="3600" value={stl}
              onChange={(e) => setStl(e.target.value)} /></label>
          <StoragePickers br={br} tr={tr} />
          <CaptureFolderPicker br={br} tr={tr} />
        </div>
        <label className="cap-live-toggle" title={tr("cap.liveOnHint")}>
          <input type="checkbox" checked={liveOn} onChange={(e) => {
            const on = e.target.checked;
            setLiveOn(on); writePref("captureLive", on);
            if (!on) setLiveFile(null);          // close what is open now
          }} />
          <span>{tr("cap.liveOn")}</span>
          <span className="cap-live-hint dim">{tr("cap.liveOnHint")}</span>
        </label>
        <p className="set-hint">
          {tr("cap.writesTo")} <code className="mono">{storagePath(storage, dir) || storage || "—"}</code>
          {br.volume && <> {" · "}{tr("cap.used")} <span className="mono">{fmtKB(br.volume.usage)}</span>
            {" · "}{tr("cap.free")} <span className="mono">{fmtKB(br.volume.available)}</span></>}
        </p>
        {problems.length > 0 && (
          <ul className="problem-list">{problems.map((p, i) => <li key={i}>{pageMsg(p.msg, lang)}</li>)}</ul>
        )}
        {/* Not a problem to fix before starting: a capture that may show
            rewritten packets is still worth taking once that is known. */}
        {rewrites.length > 0 && (
          <div className="cap-warn">
            <b>{tr("cap.rwTitle")}</b>
            <p>{tr("cap.rwBody").replace("{list}", rewrites.map((r) =>
              `${r.id}${r.port ? " → " + r.port : ""}${r.name ? " · " + r.name : ""} (${tr("cap.rwVia")} ${r.via.join(", ")})`).join("、"))}</p>
            <p>{tr("cap.rwUnstable")}</p>
            <p>{tr("cap.rwHint")}</p>
            <p className="dim">{tr("cap.rwStillOk")}</p>
            {loggedIn && onApplyXml && (
              <div className="cap-warn-act">
                <button className="copy-btn" onClick={offerFix}>{tr("cap.rwFix")}</button>
              </div>
            )}
            {fixErr && <p className="set-hint err">{fixErr}</p>}
          </div>
        )}
        {fixAsk && (
          <div className="modal-scrim confirm-load-scrim" onClick={() => setFixAsk(null)}>
            <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
              <div className="modal-title">{tr("cap.rwFixTitle")}</div>
              {/* a LOOP port per output when there are enough; one shared LOOP
                  port with a VLAN tag per output only when there are not */}
              <p className="modal-body">{tr(fixAsk.method === "loop" ? "cap.rwFixBodyLoop" : "cap.rwFixBody")
                .replaceAll("{loop}", fixAsk.loop)}</p>
              <div className="fix-plan">
                <div className="fix-plan-head">{tr("cap.rwFixList")}</div>
                {fixAsk.pairs.map((p) => (
                  <div className="fix-plan-row mono" key={p.output}>
                    <code>{p.via.join(", ")}</code> → <code>{p.output}</code>
                    <span className="dim"> {tr("cap.rwFixVia")} </span>
                    <code className="fix-loop">{p.loop}</code>
                    {p.vlan != null && <><span className="dim"> · VLAN </span>
                      <code className="fix-loop">{p.vlan}</code></>}
                    {p.port && <span className="dim"> → {p.port}</span>}
                  </div>
                ))}
              </div>
              <p className="modal-body dim">{fixAsk.method === "loop" ? tr("cap.rwFixKeepLoop")
                : tr("cap.rwFixKeep").replace("{free}", fixAsk.free).replace("{need}", fixAsk.need)}
                <br />{tr("cap.rwFixAfter")}</p>
              <button className="opt" onClick={() => applyFix(fixAsk)}>
                <span className="opt-name">{tr("cap.rwFixGo")}</span>
              </button>
              <button className="opt-cancel" onClick={() => setFixAsk(null)}>{tr("common.cancel")}</button>
            </div>
          </div>
        )}
        {err && <div className="sys-err">{err}</div>}
        <div className="set-actions">
          <button className="sys-refresh" disabled={problems.length > 0 || running > 0 || applying}
            onClick={() => setAsk({ kind: "start" })}>
            {running > 0 ? tr("cap.running") : tr("cap.start")}</button>
          {/* always live: an instant configuration outlives the countdown this
              page is showing -- a capture started before the page was opened,
              or one whose <stl> has run out while its filters stay loaded --
              and there has to be a way to clear it without starting another. */}
          {/* Asks first, as starting does: both submit an instant configuration
              and both make the device read its running configuration again. */}
          <button className="copy-btn" onClick={() => setAsk({ kind: "stop" })}>
            {stopping ? tr("cap.stopping") : tr("cap.stop")}</button>
          {running > 0 && <span className="cap-countdown">
            <span className="cap-dot" aria-hidden="true" />{tr("cap.capturing")} <b className="mono">{running}s</b>
          </span>}
        </div>
      </section>

      {liveFile && <PacketLive storage={storage} dir={dir} filename={liveFile} names={files} tr={tr}
        q={liveQ} onQ={setLiveQ} onClose={() => setLiveFile(null)} />}
      {!liveOn && running > 0 && <p className="page-note dim">{tr("cap.liveOff")}</p>}

      <section className="sys-card">
        <h3 className="sys-card-title">{tr("cap.files")}
          <span className="sys-card-metric">{files.length}</span>
          <label className="tf-interval cap-refresh"><input type="checkbox" checked={auto}
            onChange={(e) => setAuto(e.target.checked)} /> {tr("cap.auto")}</label>
          <button className="copy-btn" onClick={listFiles}>{tr("sys.refresh")}</button>
        </h3>
        <StorageCrumbs br={br} tr={tr} />
        {files.length === 0 ? <p className="sys-note dim">{tr("cap.noFiles")}</p> : (
          <div className="tf-table-wrap">
            <table className="tf-table cap-table">
              <thead><tr>
                <th>{tr("cap.file")}</th><th className="tf-num">{tr("sess.bytes")}</th>
                <th>{tr("cap.modified")}</th>
                <th className="sel-head" colSpan={2}>
                  <div className="sel-head-in">
                    {/* always shown, so the tick boxes on the right have an obvious purpose */}
                    <button className="del" disabled={fileSel.marked.length === 0}
                      onClick={() => setAsk({ kind: "delete", files: fileSel.marked })}>
                      {tr("cap.delSelected")}{fileSel.marked.length > 0 ? ` (${fileSel.marked.length})` : ""}</button>
                    <input type="checkbox" title={tr("cap.selectAll")}
                      checked={fileSel.allOn} disabled={fileSel.count === 0} onChange={fileSel.toggleAll} />
                  </div>
                </th>
              </tr></thead>
              <tbody>
                {files.map((f) => f.isDir ? (
                  <tr key={"d:" + f.name} className="cap-dir" onClick={() => br.enterDir(f.name)}>
                    <td className="mono cap-name"><span className="dir-icon" aria-hidden="true">▸</span> {f.name}</td>
                    <td className="tf-num dim">{tr("in.folder")}</td>
                    <td className="mono dim">{f.modified}</td>
                    <td /><td />
                  </tr>
                ) : (
                  <tr key={"f:" + f.name} className={fileSel.marked.includes(f.name) ? "marked" : ""}>
                    <td className="mono cap-name">{f.name}</td>
                    <td className="tf-num mono">{fmtBytes(f.bytes)}</td>
                    <td className="mono dim">{f.modified}</td>
                    <td className="cap-actions">
                      {/* A .tmp is never offered for download: it is a capture
                          cut off part way, and a truncated pcap is worse than
                          no pcap. While one is being written it says so; once
                          the capture is over the cell is simply empty, and the
                          file can be deleted. */}
                      {isPartialCapture(f.name)
                        ? (fileSel.held(f.name) ? <span className="dim file-partial">{tr("cap.writing")}</span> : null)
                        : <>
                            {liveOn && <button className="copy-btn" onClick={() => setLiveFile(f.name)}>{tr("cap.view")}</button>}
                            <a className="copy-btn" href={apiUrl(f.href)} download>{tr("cap.download")}</a>
                          </>}
                    </td>
                    <td className="sel-col"><input type="checkbox"
                      checked={fileSel.marked.includes(f.name)} disabled={fileSel.held(f.name)}
                      title={fileSel.held(f.name) ? tr("cap.noDelWriting") : tr("cap.markForDelete")}
                      onChange={() => fileSel.toggle(f.name)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {ask && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsk(null)}>
          <div className={"modal" + (ask.kind === "delete" ? " modal-warn" : "")} onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              {ask.kind === "start" ? tr("cap.confirmTitle")
                : ask.kind === "stop" ? tr("cap.stopConfirmTitle")
                : ask.files.length > 1 ? `${tr("cap.delTitleN")} (${ask.files.length})` : tr("cap.delTitle")}
            </div>
            <p className="modal-body">
              {ask.kind === "start" ? tr("cap.confirmBody")
                : ask.kind === "stop" ? tr("cap.stopConfirmBody") : tr("cap.delBody")}
              {ask.kind === "delete" && <><br />{ask.files.map((n) => <code className="cap-del-name" key={n}>{n}</code>)}</>}
            </p>
            <button className={"opt" + (ask.kind === "delete" ? " drop" : "")} onClick={() => {
              const a = ask; setAsk(null);
              if (a.kind === "start") { start(); return; }
              if (a.kind === "stop") { stop(); return; }
                br.removeFiles(a.files).catch((e) => setErr(String(e.message || e))).finally(() => fileSel.clear());
            }}>
              <span className="opt-name">{ask.kind === "start" ? tr("cap.start")
                : ask.kind === "stop" ? tr("cap.stop") : tr("common.delete")}</span>
              <span className="opt-desc">{ask.kind === "start" ? tr("cap.confirmDesc")
                : ask.kind === "stop" ? tr("cap.stopConfirmDesc") : tr("cap.delDesc")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAsk(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}

      {/* Only while the device is applying the configuration, when there is
          genuinely nothing to see yet. Once packets are being written this
          used to cover the page they are written to -- which is the one thing
          someone watching a capture wants to look at. The countdown moves to
          the settings card, and Start is disabled while it runs. */}
      {applying && (
        <div className="apply-lock" role="alertdialog" aria-busy="true">
          <div className="apply-lock-box">
            <div className="apply-bar"><div /></div>
            <div className="apply-lock-title">{tr("cap.applying")}</div>
            <div className="apply-lock-body">{tr("cap.applyingBody")}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Templates tab
   ============================================================ */
function TemplatesTab({ onApply, lang, t }) {
  const tr = t || ((k) => k);
  return (
    <div className="tmpl-wrap">
      <p className="tmpl-lead">
        {tr("tmpl.lead")}
      </p>
      <div className="tmpl-grid">
        {TEMPLATES.map((tpl) => (
          <button key={tpl.id} className="tmpl-card" onClick={() => onApply(tpl)}>
            <span className="tmpl-tag">{tmplText(tpl, "tag", lang)}</span>
            <span className="tmpl-title">{tmplText(tpl, "title", lang)}</span>
            <span className="tmpl-blurb">{tmplText(tpl, "blurb", lang)}</span>
            <span className="tmpl-cta">{tr("tmpl.apply")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   Filters tab — recursive boolean tree editor
   ============================================================ */
/* Editable ID field for top-level elements. Shows the letter prefix (F/I/O/A),
   lets the user edit the numeric id, and blocks invalid or duplicate values —
   an id must be a positive integer unique within its own collection. Commits
   only a valid, non-duplicate change; otherwise shows the typed value as invalid
   until corrected. */
/* A name field that offers a suggestion read from the element itself. The
   suggestion is only ever a placeholder and a button -- nothing is written
   until it is taken, so a deliberately blank name stays blank. */
function NameField({ kind, item, value, onChange, t }) {
  const tr = t || ((k) => k);
  const hint = suggestName(kind, item);
  const empty = !String(value ?? "").trim();
  return (
    <label className="ml name"><span>{tr("common.name")}</span>
      <span className="name-with-hint">
        <input value={value ?? ""} onChange={onChange}
          placeholder={hint || tr("common.optional")} />
        {hint && empty && (
          <button type="button" className="name-take" title={tr("common.useSuggested")}
            onClick={() => onChange({ target: { value: hint } })}>{tr("common.use")}</button>
        )}
      </span>
    </label>
  );
}

/* The XML comment of an item: what the exported XML writes as <!-- … --> on the
   line above the element, and what an imported XML's comment above it shows as.
   The box holds the typed text as typed (a trailing space included) and gives
   the item the padded, legalised form; it is keyed by the item, so another
   item's comment never shows through. */
function XmlCommentField({ value, onChange, t }) {
  const tr = t || ((k) => k);
  const [text, setText] = useState(() => xmlCommentText(value));
  // an import or an undo can change the item's comment under the box
  const shown = xmlCommentText(value);
  useEffect(() => { setText((cur) => xmlCommentText(cur) === shown ? cur : shown); }, [shown]);
  return (
    <label className="ml xcomment" title={tr("common.xmlCommentTip")}><span>{tr("common.xmlComment")}</span>
      <input value={text} placeholder={tr("common.optional")}
        onChange={(e) => { setText(e.target.value); onChange(xmlCommentFromText(e.target.value)); }} />
    </label>
  );
}

function IdField({ prefix, id, siblingIds, onCommit, lang }) {
  const [draft, setDraft] = useState(String(id));
  useEffect(() => { setDraft(String(id)); }, [id]);
  const others = siblingIds.filter((x) => x !== id);
  const n = parseInt(draft, 10);
  const valid = /^\d+$/.test(draft) && n >= 1;
  const dup = valid && others.includes(n);
  const err = !valid ? "positive integer" : dup ? "id already in use" : null;
  const commit = () => {
    if (valid && !dup && n !== id) onCommit(n);
    else if (err || n === id) setDraft(String(id)); // revert invalid/duplicate/unchanged on blur
  };
  return (
    <label className="ml"><span>id</span>
      <div className="id-edit">
        <span className="id-prefix">{prefix}</span>
        <input className={"m-id editable" + (err ? " invalid" : "")} value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} />
      </div>
      {err && <span className="id-err">{pageMsg(err, lang)}</span>}
    </label>
  );
}

/* Left-hand list with drag-to-reorder and a per-item duplicate button. Reorder
   changes the underlying array order (and therefore XML output order). */
function SortableList({ items, activeKey, getKey, renderLabel, onSelect, onReorder, onDuplicate, addLabel, dupLabel, onAdd, title, dragTitle = "Drag to reorder", after = null }) {
  const [dragKey, setDragKey] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const move = (fromKey, toKey) => {
    if (fromKey === toKey) return;
    const from = items.findIndex((it) => getKey(it) === fromKey);
    const to = items.findIndex((it) => getKey(it) === toKey);
    if (from < 0 || to < 0) return;
    const next = items.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  };
  const active = items.find((it) => getKey(it) === activeKey);
  return (
    <aside className="filter-list" role="listbox" aria-label={title || undefined}>
      {title && <div className="chain-list-head">{title}</div>}
      {items.map((it, i) => {
        const k = getKey(it);
        return (
          <div key={k}
            className={"filter-item sortable" + (k === activeKey ? " on" : "") + (k === overKey && dragKey !== k ? " drop-target" : "") + (k === dragKey ? " dragging" : "")}
            draggable
            onDragStart={(e) => { setDragKey(k); e.dataTransfer.effectAllowed = "move"; }}
            onDragOver={(e) => { e.preventDefault(); if (overKey !== k) setOverKey(k); }}
            onDragEnd={() => { setDragKey(null); setOverKey(null); }}
            onDrop={(e) => { e.preventDefault(); if (dragKey != null) move(dragKey, k); setDragKey(null); setOverKey(null); }}
            onClick={() => onSelect(it)}
            /* Selecting an item was mouse-only: tab went straight past the list
               to "+ Add", so a keyboard user could only ever edit whichever
               item happened to be active. */
            tabIndex={0} role="option" aria-selected={k === activeKey}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(it); } }}>
            <span className="drag-handle" title={dragTitle} aria-hidden="true">⠿</span>
            {renderLabel(it, i)}
          </div>
        );
      })}
      <button className="filter-add" onClick={onAdd}>{addLabel}</button>
      {active && <button className="filter-dup" onClick={() => onDuplicate(active)}>{dupLabel}</button>}
      {after}
    </aside>
  );
}

/* The filter editor card: the right-hand pane of the Filters page, and the same
   card the chain editor opens over a filter it references (ch.fidEdit). One
   component so that both show and edit exactly the same thing -- the document's
   filter `f`, through setDoc / setFilterRoot. onDelete is optional: the chain's
   pop-up leaves the filter in place, since the chain is pointing at it. */
function FilterEditorCard({ doc, setDoc, f, setFilterRoot, hbTargets, portOptions, mgmtPorts, portDescs = {}, lang, t, onIdChange, onDelete, usedElsewhere = [] }) {
  const tr = t || ((k) => k);
  /* the advanced attributes panel opens by itself on a filter that sets one
     (2.355.0; the user: 篩選器 編輯 如果進階有設定 就直接展開), and still folds */
  const advSet = Object.values(f?.fattrs ?? {}).some((v) => v && v !== "no");
  const [attrsOpen, setAttrsOpen] = useState(advSet);
  useEffect(() => { setAttrsOpen(advSet); }, [f?.id]);   // another filter in the same card
  const problems = useMemo(() => f ? filterProblems(f.root, []) : [], [f]);
  const patchMeta = (patch) => setDoc((d) => ({ ...d, filters: d.filters.map((x) => x.id === f.id ? { ...x, ...patch } : x) }));
  const patchFattr = (name, v) => patchMeta({ fattrs: { ...(f.fattrs ?? {}), [name]: v } });

  const mutate = (id, fn) => setFilterRoot(f.id, (root) => tUpdate(root, id, fn));
  const onChangeOp = (id, op) => mutate(id, (n) => {
    // switching a group to/from NOT changes its shape, not just its tag:
    // <not> wraps exactly one group, whereas <and>/<or> hold a flat child list.
    if (op === "not" && n.t !== "not") {
      // wrap current group's children under a single group inside the not
      const inner = { id: nid(), t: n.t === "and" ? "and" : "or", children: n.children ?? [mkFind()] };
      return { id: n.id, t: "not", children: [inner] };
    }
    if (n.t === "not" && op !== "not") {
      // unwrap: promote the inner group's children back up
      const inner = n.children?.[0];
      return { id: n.id, t: op, children: inner?.children ?? [mkFind()] };
    }
    return { ...n, t: op };
  });
  const onChangeFind = (id, patch) => mutate(id, (n) => ({ ...n, ...patch }));
  const onAddCond = (id) => mutate(id, (n) => ({ ...n, children: [...(n.children ?? []), mkFind(lastFindField(n))] }));
  const onAddGroup = (id) => mutate(id, (n) => ({ ...n, children: [...(n.children ?? []), mkGroup("or")] }));
  const onAddNot = (id) => mutate(id, (n) => ({ ...n, children: [...(n.children ?? []), mkNot()] }));
  const onRemove = (id) => setFilterRoot(f.id, (root) => tRemove(root, id));

  return (
      <div className="filter-editor">
        {usedElsewhere.length > 0 && (
          <div className="used-elsewhere" role="note">
            {tr("flt.usedElsewhere").replace("{where}", usedElsewhere.map((u) => tr("flt.usedElsewhereOne").replace("{file}", u.file).replace("{chains}", u.ins.join("、"))).join(";"))}
          </div>)}
        <div className="filter-meta">
          <IdField lang={tr.lang} prefix="F" id={f.id} siblingIds={doc.filters.map((x) => x.id)}
            onCommit={(newId) => { setDoc((d) => ({ ...d, filters: d.filters.map((x) => x.id === f.id ? { ...x, id: newId } : x) })); onIdChange?.(newId); }} />
          <NameField kind="filter" item={f} t={t} value={f[f.labelAttr ?? "name"] ?? f.name ?? ""}
            onChange={(e) => { const k = f.labelAttr ?? "name"; patchMeta(k === "alt" ? { alt: e.target.value } : { name: e.target.value }); }} />
          <XmlCommentField key={"c" + f.id} t={tr} value={f._comment}
            onChange={(c) => patchMeta({ _comment: c ?? undefined })} />
          <label className="ml" title={`sessionBase — ${tr("flt.sessionBaseTip")}`}><span>{tr("flt.sessionBase")}</span>
            <select value={f.sessionBase} onChange={(e) => patchMeta({ sessionBase: e.target.value })}>
              <option value="no">no</option><option value="yes">yes</option>
            </select></label>
          <label className="ml" title={`blockifempty — ${tr("flt.blockIfEmptyTip")}`}><span>{tr("flt.blockIfEmpty")}</span>
            <select value={f.blockifempty || "no"} onChange={(e) => patchMeta({ blockifempty: e.target.value })}>
              <option value="no">no</option><option value="yes">yes</option>
            </select></label>
          <label className="ml" title={`matchedlog — ${tr("flt.matchedLogTip")}`}><span>{tr("flt.matchedLog")}</span>
            <select value={f.matchedlog || "no"} onChange={(e) => patchMeta({ matchedlog: e.target.value })}>
              <option value="no">no</option><option value="yes">yes</option>
            </select></label>
          <AttrToggle t={tr} open={attrsOpen} onToggle={() => setAttrsOpen((v) => !v)}
            label={tr("flt.advAttrs")} active={advSet} />
          {onDelete && <button className="del" onClick={() => onDelete(f.id)}>{tr("common.delete")}</button>}
        </div>

        {attrsOpen && (
        <div className="oattr-bar">
          <div className="oattr-panel">
            <div className="oattr-grid">
              {[{ name: "maxPackets", label: "Max packets per session", kind: "num" }].map((a) => (
                <label key={a.name} className="oattr-field"
                  title={a.name === "mpslog" ? `mpslog — ${tr("flt.mpslogTip")}` : a.name}>
                  <span>{a.label ?? a.name}</span>
                  <input value={(f.fattrs ?? {})[a.name] ?? ""} placeholder={a.name}
                    onChange={(e) => patchFattr(a.name, e.target.value)} />
                </label>
              ))}
            </div>
            <div className="oattr-subhead">{tr("flt.regexOnly")}</div>
            <div className="oattr-grid">
              {[
                { name: "masking", label: "Mask the match", opts: ["no","yes"] },
                { name: "start", label: "Search from", opts: ["","l2","l3","l4","l7","http_body"] },
                { name: "position", label: "Offset from start (bytes)", kind: "num" },
                { name: "within", label: "Search length (bytes)", kind: "num" },
              ].map((a) => (
                <label key={a.name} className="oattr-field" title={a.name}>
                  <span>{a.label ?? a.name}</span>
                  {a.opts
                    ? <select value={(f.fattrs ?? {})[a.name] ?? ""} onChange={(e) => patchFattr(a.name, e.target.value)}>
                        {a.opts.map((op) => <option key={op} value={op}>{op || "—"}</option>)}
                      </select>
                    : <input value={(f.fattrs ?? {})[a.name] ?? ""} placeholder={a.name}
                        onChange={(e) => patchFattr(a.name, e.target.value)} />}
                </label>
              ))}
            </div>
            <div className="oattr-grid">
              {[
                { name: "tuple5_live_hashtable_size", label: "5-tuple table size", kind: "num" },
                { name: "mpslog", label: "Matches/sec → syslog", kind: "num" },
              ].map((a) => (
                <label key={a.name} className="oattr-field"
                  title={a.name === "mpslog" ? `mpslog — ${tr("flt.mpslogTip")}` : a.name}>
                  <span>{a.label ?? a.name}</span>
                  <input value={(f.fattrs ?? {})[a.name] ?? ""} placeholder={a.name}
                    onChange={(e) => patchFattr(a.name, e.target.value)} />
                </label>
              ))}
            </div>
          </div>
        </div>
        )}

        <div className="tree-scroll">
          <CritNode node={f.root} depth={0} canRemove={false} isRoot={true} hbTargets={hbTargets}
            portOptions={portOptions} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={tr}
            onChangeOp={onChangeOp} onChangeFind={onChangeFind}
            onAddCond={onAddCond} onAddGroup={onAddGroup} onAddNot={onAddNot} onRemove={onRemove} />
        </div>

        {isEmptyFilter(f) && (
          <div className="empty-note">
            <div className="empty-note-body">
              <b>{tr("flt.emptyTitle")}</b>{" "}
              {f.blockifempty === "yes"
                ? <>{tr("flt.emptyWith")} <code>blockifempty="yes"</code>,{" "}
                  <span dangerouslySetInnerHTML={{ __html: tr("flt.emptyNone") }} /></>
                : <>{tr("flt.emptyByDefault")}{" "}
                  <span dangerouslySetInnerHTML={{ __html: tr("flt.emptyAll") }} /></>}
            </div>
            <button className="empty-toggle"
              onClick={() => patchMeta({ blockifempty: f.blockifempty === "yes" ? "no" : "yes" })}>
              {f.blockifempty === "yes" ? tr("flt.switchToAll") : tr("flt.switchToNone")}
            </button>
          </div>
        )}

        <div className={"pane-validity " + (problems.length ? "bad" : "ok")}>
          <span className="dot" />
          {problems.length ? `F${f.id} ${problems.length} ${problems.length>1?tr("flt.issuesIn"):tr("flt.issueIn")}` : `F${f.id} ${tr("flt.validIn")}`}
        </div>
      </div>
  );
}

function FiltersTab({ doc, setDoc, activeFilter, setActiveFilter, setFilterRoot, hbTargets, portOptions, mgmtPorts, portDescs = {}, lang, t, touched, extraFilters = [],
  sideDocs = {}, docFile = MAIN_RUN_FILE, onOpenInFile }) {
  const tr = t || ((k) => k);
  // one of the device's own filters, shown instead of an editor while chosen
  const [devSel, setDevSel] = useState(null);
  const devF = devSel != null ? extraFilters.find((d) => Number(d.id) === devSel) ?? null : null;
  const f = doc.filters.find((x) => x.id === activeFilter) || doc.filters[0];

  const addFilter = () => {
    // past this document's ids, and clear of the filters the device runs from its other files
    const nextId = nextFreeId(doc.filters.map((x) => x.id), extraFilters.map((d) => d.id));
    const newFilter = { id: nextId, name: "", sessionBase: "no", matchedlog: "no", root: mkGroup("or") };
    setDoc((d) => ({ ...d, filters: [...d.filters, newFilter] }));
    setActiveFilter(nextId);
    setDevSel(null);
  };
  const delFilter = (id) => {
    setDoc((d) => ({ ...d, filters: d.filters.filter((x) => x.id !== id) }));
    setActiveFilter(selectAfterRemoval(doc.filters, id));
  };
  /* A bare button straight inside .empty-pane got none of the centring and width
     .empty-cta carries, so the one page that can legitimately start empty was
     also the one that looked broken. Same shape as inputs/outputs/actions. */
  if (!f && !extraFilters.length) return (
    <div className="empty-pane">
      <div className="empty-cta">
        <p>{tr("flt.emptyMsg")}</p>
        <button className="primary" onClick={addFilter}>{tr("common.newFilter")}</button>
      </div>
    </div>
  );

  return (
    <div className="filters-layout">
      <SortableList dragTitle={tr("ch.dragReorder")}
        title={tr("tab.filters")} items={doc.filters} activeKey={devF ? null : f?.id} getKey={(x) => x.id}
        renderLabel={(x) => <><b>F{x.id}</b><span>{x.name || <em>{tr("flt.unnamed")}</em>}</span>{touched?.has(x.id) && <span className="row-changed" title={tr("chg.rowTip")} />}</>}
        onSelect={(x) => { setActiveFilter(x.id); setDevSel(null); }}
        after={extraFilters.length > 0 && (
          /* grouped by the file each is in (2.373.0): run.xml or a list beside it, read
             whole when small enough, else named by the device's file list; what no file
             holds (an instant config, a list the device made) last */
          devGroups(extraFilters).map(([file, rows]) => (
          <div key={file || "-"} className="dev-filters" role="group" aria-label={file || tr("flt.devHead")}>
            <div className={"chain-list-head" + (file ? " file" : "")}>{file ? tr("flt.fileHead").replace("{file}", file) : tr("flt.devHead")}</div>
            {rows.map((d) => {
              const on = devF && Number(devF.id) === Number(d.id);
              const label = d.f ? (d.f.name || d.f.alt || "") : "";
              return (
                <div key={d.id} className={"filter-item device" + (d.f ? " in-file" : "") + (on ? " on" : "")}
                  title={d.f ? tr("flt.fileRowTip").replace("{file}", d.file) : tr("flt.devRowTip")}
                  tabIndex={0} role="option" aria-selected={!!on}
                  onClick={() => setDevSel(Number(d.id))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDevSel(Number(d.id)); } }}>
                  <span className="dev-mark" aria-hidden="true" />
                  <b>F{d.id}</b>
                  <span>{d.f ? (label || <em>{tr("flt.unnamed")}</em>)
                    : d.refs ? tr("flt.devRowSub").replace("{n}", d.refs.toLocaleString()) : tr("flt.devNoCount")}</span>
                  <span className="dev-tag">{d.f ? tr("flt.roTag") : tr("flt.devTag")}</span>
                </div>
              );
            })}
          </div>))
        )}
        onReorder={(next) => setDoc((d) => ({ ...d, filters: next }))}
        onDuplicate={(x) => { const nextId = nextFreeId(doc.filters.map((y) => y.id), extraFilters.map((d) => d.id)); const copy = { ...cloneForDup(x), id: nextId }; setDoc((d) => ({ ...d, filters: [...d.filters, copy] })); setActiveFilter(nextId); }}
        addLabel={tr("common.addFilter")} dupLabel={tr("flt.dupFilter")} onAdd={addFilter} />

      {devF ? (devF.f
        ? <SideFilterPane d={devF} doc={doc} sideDoc={sideDocs[devF.file]} docFile={docFile} hbTargets={hbTargets} portOptions={portOptions}
            mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={tr} onOpenInFile={onOpenInFile} />
        : <DeviceFilterPane d={devF} t={tr} />) : !f ? (
        <div className="filter-editor">
          <div className="empty-pane">
            <div className="empty-cta">
              <p>{tr("flt.emptyMsg")}</p>
              <button className="primary" onClick={addFilter}>{tr("common.newFilter")}</button>
            </div>
          </div>
        </div>
      ) : (
      <FilterEditorCard doc={doc} setDoc={setDoc} f={f} setFilterRoot={setFilterRoot} hbTargets={hbTargets}
        usedElsewhere={filterUsersElsewhere(sideDocs, docFile, f.id)}
        portOptions={portOptions} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={tr}
        onIdChange={setActiveFilter} onDelete={delFilter} />
      )}
    </div>
  );
}

/* One of the device's own filters (deviceOnlyFilters). The device says nothing
   about it but its id and size, so that is all there is to show -- and nothing
   to edit: this document does not hold it, and a change here would go
   nowhere. */
function DeviceFilterPane({ d, t }) {
  const tr = t || ((k) => k);
  return (
    <div className="filter-editor dev-filter-pane">
      <div className="filter-meta">
        <span className="dev-title"><b>F{d.id}</b> {tr("flt.devTitle")}</span>
        <span className="dev-tag">{tr("flt.devTag")}</span>
      </div>
      <div className="dev-body">
        <dl className="dev-stats">
          {d.file && <div><dt>{tr("flt.devFile")}</dt><dd className="mono">{d.file}</dd></div>}
          <div><dt>{tr("flt.devEntries")}</dt><dd>{d.refs ? d.refs.toLocaleString() : "—"}</dd></div>
        </dl>
        <p className="insp-note">{d.file ? tr("flt.devBigBody").replace("{file}", d.file) : tr("flt.devBody")}</p>
      </div>
    </div>
  );
}

/* The filters page's list of the device's other filters, by file: run.xml,
   run1..run15.xml, then what no file holds. */
function devGroups(rows) {
  const by = new Map();
  for (const d of rows) { const k = d.file || ""; if (!by.has(k)) by.set(k, []); by.get(k).push(d); }
  const rank = (k) => (!k ? 1000 : isMainRunFile(k) ? 0 : Number(/^run(\d+)\.xml$/.exec(k)?.[1]) || 999);
  return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
}

/* A filter of another of the device's files, read beside the document
   (2.373.0; the user, on .160: 如果看到另一個xml檔案的filter 還是沒辦法觀看跟編輯):
   the same card the editor uses, inside a disabled fieldset so nothing in it
   takes an edit, with the chains of this document that name it, and a button
   that opens its file in the editor with it picked. */
function SideFilterPane({ d, doc, sideDoc, docFile, hbTargets, portOptions, mgmtPorts, portDescs, lang, t, onOpenInFile }) {
  const tr = t || ((k) => k);
  const users = docChainsUsing(doc, d.id);
  const noop = () => {};
  return (
    <div className="side-filter-pane">
      <div className="side-filter-bar">
        <span className="side-filter-where">
          <b>F{d.id}</b> {tr("flt.inFile").replace("{file}", d.file)}
          <span className="dev-tag">{tr("flt.roTag")}</span>
        </span>
        {onOpenInFile && <button className="primary" onClick={() => onOpenInFile(d.file, Number(d.id))}>
          {tr("flt.editInFile").replace("{file}", d.file)}</button>}
      </div>
      <p className="insp-note side-filter-note">
        {users.length ? tr("flt.usedHere").replace("{file}", docFile).replace("{chains}", users.join("、")) : tr("flt.usedHereNone").replace("{file}", docFile)}
        {" "}{tr("flt.roNote").replace("{file}", d.file)}
      </p>
      <fieldset disabled className="ro-card">
        <FilterEditorCard doc={sideDoc ?? { filters: [d.f] }} setDoc={noop} f={d.f} setFilterRoot={noop} hbTargets={hbTargets}
          portOptions={portOptions} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={tr} />
      </fieldset>
    </div>
  );
}

const RAILS = ["#5eead4", "#7dd3fc", "#c4b5fd", "#fda4af", "#fcd34d"];
function CritNode(props) {
  const { node, depth, isRoot } = props;
  if (node.t === "find") return <FindRow node={node} onChange={props.onChangeFind} onRemove={props.onRemove} canRemove={props.canRemove}
    hbTargets={props.hbTargets} portOptions={props.portOptions} mgmtPorts={props.mgmtPorts} portDescs={props.portDescs} lang={props.lang} t={props.t} />;
  const isNot = node.t === "not";
  const rail = RAILS[depth % RAILS.length];
  return (
    <div className="cnode" style={{ borderColor: rail }}>
      <div className="cnode-head">
        {isRoot ? (
          <div className="op-toggle">
            <button className={node.t === "and" ? "on" : ""} onClick={() => props.onChangeOp(node.id, "and")}>AND</button>
            <button className={node.t === "or" ? "on" : ""} onClick={() => props.onChangeOp(node.id, "or")}>OR</button>
            <button className={"not-btn" + (isNot ? " on" : "")} onClick={() => props.onChangeOp(node.id, "not")}>NOT</button>
          </div>
        ) : isNot ? <span className="op-badge not">NOT</span> : (
          <div className="op-toggle">
            <button className={node.t === "and" ? "on" : ""} onClick={() => props.onChangeOp(node.id, "and")}>AND</button>
            <button className={node.t === "or" ? "on" : ""} onClick={() => props.onChangeOp(node.id, "or")}>OR</button>
          </div>
        )}
        <span className="op-desc">{isNot ? props.t("flt.opNotMatch") : node.t === "and" ? props.t("flt.opAllMatch") : props.t("flt.opAnyMatch")}</span>
        <div className="spacer" />
        {props.canRemove && <button className="icon-btn" onClick={() => props.onRemove(node.id)} aria-label={props.t("common.delete")}>✕</button>}
      </div>
      <div className="cnode-body">
        {(node.children ?? []).map((c) => <CritNode key={c.id} {...props} node={c} depth={depth + 1} canRemove={true} isRoot={false} />)}
      </div>
      <div className="cnode-actions">
        {!isNot && <>
          <button className="add-btn" onClick={() => props.onAddCond(node.id)}>{props.t("flt.addCondition")}</button>
          <button className="add-btn" onClick={() => props.onAddGroup(node.id)}>{props.t("flt.addGroup")}</button>
          <button className="add-btn subtle" onClick={() => props.onAddNot(node.id)}>{props.t("flt.addNot")}</button>
        </>}
        {isNot && (!node.children || !node.children.length) && <>
          <button className="add-btn" onClick={() => props.onAddCond(node.id)}>{props.t("flt.addCondition")}</button>
          <button className="add-btn" onClick={() => props.onAddGroup(node.id)}>{props.t("flt.addGroup")}</button>
        </>}
      </div>
    </div>
  );
}
function FindRow({ node, onChange, onRemove, canRemove, hbTargets, portOptions, mgmtPorts, portDescs = {}, lang, t }) {
  const tr = t || ((k) => k);
  const f = FIELD_INDEX[node.field]; const kind = f?.kind ?? "str";
  const rels = relationsFor(kind); const isEx = kind === "exists";
  const err = isEx ? null : validate(kind, node.val);
  const isHbId = node.field === "heartbeat.target.miss.id";
  const targets = hbTargets ?? [];
  /* Fields whose value comes from a known set get a picker rather than a text
     box. A value outside the set is still offered, so a config written
     elsewhere never silently loses what it had. */
  const isCountry = kind === "country";
  const isPort = PORT_PICKER_FIELDS.has(node.field);
  const countries = isCountry ? countryOptions(lang) : [];
  const ports = isPort ? portOptionsForField(node.field, portOptions, mgmtPorts) : [];
  const listed = isCountry ? countries.some((c) => c.code === node.val)
    : isPort ? ports.includes(node.val) : true;
  // when the current value isn't among fetched targets, still show it so it's not lost
  const hbHasVal = !node.val || targets.some((t) => String(t.id) === String(node.val));
  const idErr = findIdProblem(node.findId);
  return (
    <div className="find-row">
      <select className="fld" value={node.field} onChange={(e) => {
        const nf = FIELD_INDEX[e.target.value]; const nr = relationsFor(nf.kind);
        onChange(node.id, { field: e.target.value, rel: nr.includes(node.rel) ? node.rel : (nr[0] ?? ""), val: nf.kind === "exists" ? "" : node.val });
      }}>
        {FIELDS.map((g) => <optgroup key={g.g} label={g.g}>{g.items.map((i) => <option key={i.v} value={i.v}>{i.label}</option>)}</optgroup>)}
      </select>
      {rels.length > 0 && <select className="rel" value={node.rel} onChange={(e) => onChange(node.id, { rel: e.target.value })}>
        {rels.map((r) => <option key={r} value={r}>{r}</option>)}</select>}
      {isEx ? <span className="exists-note">{node.rel === "!=" ? tr("flt.notExistsNote") : tr("flt.existsNote")}</span>
        : isHbId
          ? (targets.length > 0 || node.val
              ? <select className={"val" + (err ? " invalid" : "")} value={node.val}
                  onChange={(e) => onChange(node.id, { val: e.target.value })}>
                  {!node.val && <option value="">— select target —</option>}
                  {!hbHasVal && node.val && <option value={node.val}>id {node.val} (not in config)</option>}
                  {targets.map((t) => <option key={t.id} value={t.id}>id {t.id} · {t.sendPort}→{t.receivePort}</option>)}
                </select>
              : <input className={"val" + (err ? " invalid" : "")} value={node.val} placeholder={tr("flt.signInList")}
                  onChange={(e) => onChange(node.id, { val: e.target.value })} />)
          : isCountry && countries.length > 0
            ? <select className={"val" + (err ? " invalid" : "")} value={node.val}
                onChange={(e) => onChange(node.id, { val: e.target.value })}>
                {!node.val && <option value="">{tr("flt.pickCountry")}</option>}
                {!listed && node.val && <option value={node.val}>{node.val}</option>}
                {countries.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
              </select>
          : isPort && ports.length > 0
            ? <select className={"val" + (err ? " invalid" : "")} value={node.val}
                onChange={(e) => onChange(node.id, { val: e.target.value })}>
                {!node.val && <option value="">{tr("flt.pickPort")}</option>}
                {!listed && node.val && <option value={node.val}>{node.val} {tr("flt.notOnDevice")}</option>}
                {ports.map((pn) => <option key={pn} value={pn}>{ifacePortLabel(pn, portDescs)}</option>)}
              </select>
          : <input className={"val" + (err ? " invalid" : "")} value={node.val} placeholder={ph(kind)}
              onChange={(e) => onChange(node.id, { val: e.target.value })} />}
      {/* <find id>: optional, the number the matched-packet syslog names (find_id=).
          It pushes itself, the caption and ✕ to the right (margin-left:auto), where a
          .spacer used to: one flex gap less, which the row needs at 1280 px. */}
      <input className={"find-id" + (idErr ? " invalid" : "")} value={node.findId ?? ""} inputMode="numeric"
        placeholder={tr("flt.findIdPh")} title={tr("flt.findIdTip")} aria-label={tr("flt.findIdPh")}
        onChange={(e) => onChange(node.id, { findId: e.target.value })} />
      <span className="fld-code" title={node.field}>{node.field}</span>
      {canRemove && <button className="icon-btn" onClick={() => onRemove(node.id)} aria-label={tr("common.delete")}>✕</button>}
      {err && !isEx && <div className="row-err">{pageMsg(err, tr.lang)}</div>}
      {idErr && <div className="row-err">{pageMsg(idErr, tr.lang)}</div>}
    </div>
  );
}

/* ============================================================
   Outputs tab — <output> rewrite/tagging editor
   ============================================================ */
/* ============================================================
   Inputs tab — <input> pcap replay / traffic generator
   ============================================================ */
/* Single-port dropdown built from the device's port list. If the current value
   isn't in the list (e.g. loaded from an older config), it's shown anyway so it
   never silently disappears. */
function PortSelect({ value, options, onChange, invalid, descs }) {
  const opts = options.includes(value) || !value ? options : [value, ...options];
  const label = (p) => ifacePortLabel(p, descs) + (!options.includes(p) ? " (custom)" : "");
  return (
    <select className={"m-port" + (invalid ? " invalid" : "")} value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">— select —</option>}
      {opts.map((p) => <option key={p} value={p}>{label(p)}</option>)}
    </select>
  );
}

function InputsTab({ doc, setDoc, activeInput, setActiveInput, portOptions, portDescs = {}, t, touched }) {
  const [showPicked, setShowPicked] = React.useState(false);
  const [portMacs, setPortMacs] = React.useState(null);
  React.useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/grism/task/get_port_mac", { credentials: "include" });
        if (res.ok) setPortMacs(await res.json());
      } catch { /* defaults simply omit the MACs */ }
    })();
  }, []);
  const tr = t || ((k) => k);
  const inputs = doc.inputs ?? [];
  const inp = inputs.find((x) => x.id === activeInput) || inputs[0];
  const problems = useMemo(() => inp ? inputProblems(inp, []) : [], [inp]);

  const addInput = () => {
    const nextId = Math.max(0, ...inputs.map((x) => x.id)) + 1;
    const newInput = mkInput(nextId);
    setDoc((d) => ({ ...d, inputs: [...(d.inputs ?? []), newInput] }));
    setActiveInput(nextId);
  };
  const delInput = (id) => {
    setDoc((d) => ({ ...d, inputs: (d.inputs ?? []).filter((x) => x.id !== id) }));
    setActiveInput(selectAfterRemoval(inputs, id));
  };
  const patch = (p) => setDoc((d) => ({ ...d, inputs: d.inputs.map((x) => x.id === inp.id ? { ...x, ...p } : x) }));
  const setField = (k, v) => patch({ fields: { ...(inp.fields ?? {}), [k]: v } });
  const setScanAttr = (k, v) => patch({ scanAttrs: { ...(inp.scanAttrs ?? {}), [k]: v } });

  if (!inp) return (
    <div className="empty-pane">
      <div className="empty-cta">
        <p>{tr("in.emptyMsg")}</p>
        <button className="primary" onClick={addInput}>{tr("in.newInput")}</button>
      </div>
    </div>
  );

  const fields = inputFieldsFor(inp.type);
  const renderField = (f) => {
    const v = inp.fields?.[f.k] ?? "";
    const err = (f.kind === "enum" || f.kind === "str") ? null
      : v ? validate(f.kind === "t1f0" ? "bit" : f.kind === "int" ? "num" : f.kind, v) : null;
    return (
      <div className="mod-row" key={f.k}>
        <span className="mod-key">{f.label}</span>
        {f.kind === "enum"
          ? <select className="mod-val" value={v} onChange={(e) => setField(f.k, e.target.value)}>
              {f.opts.map((o) => <option key={o} value={o}>{o === "" ? "—" : o}</option>)}
            </select>
          : f.kind === "t1f0"
            ? <select className="mod-val" value={v || "0"} onChange={(e) => setField(f.k, e.target.value)}>
                <option value="0">0 (off)</option><option value="1">1 (on)</option>
              </select>
            : <input className={"mod-val" + (err ? " invalid" : "")} value={v} placeholder={f.ph || ""}
                onChange={(e) => setField(f.k, e.target.value)} />}
        <code className="mod-tag">&lt;{f.k}&gt;</code>
        {f.k === "scandir" && v && <span className="scan-attrs">
          {["interval", "minbytes", "timeout"].map((a) => (
            <input key={a} className="scan-attr" placeholder={a} value={inp.scanAttrs?.[a] ?? ""}
              onChange={(e) => setScanAttr(a, e.target.value)} />
          ))}
        </span>}
        {err && <div className="row-err">{pageMsg(err, tr.lang)}</div>}
      </div>
    );
  };

  return (
    <div className="filters-layout">
      <SortableList dragTitle={tr("ch.dragReorder")}
        title={tr("tab.inputs")} items={inputs} activeKey={inp.id} getKey={(x) => x.id}
        renderLabel={(x, i) => <><b>{i + 1}</b><span>{x.name || <em>{x.type === "traffic-gen" ? "traffic-gen" : x.port}</em>}</span>{touched?.has(x.id) && <span className="row-changed" title={tr("chg.rowTip")} />}</>}
        onSelect={(x) => setActiveInput(x.id)}
        onReorder={(next) => setDoc((d) => ({ ...d, inputs: next }))}
        onDuplicate={(x) => { const nextId = Math.max(0, ...inputs.map((y) => y.id)) + 1; const copy = { ...cloneForDup(x), id: nextId }; setDoc((d) => ({ ...d, inputs: [...d.inputs, copy] })); setActiveInput(nextId); }}
        addLabel={tr("common.addInput")} dupLabel={tr("common.dupInput")} onAdd={addInput} />

      <div className="filter-editor">
        <div className="filter-meta">
              {/* No id field, as for actions: <input id> is optional in run.xsd,
                  nothing references an input by it, and it is not written out. */}
          <NameField kind="input" item={inp} t={t} value={inp[inp.labelAttr ?? "name"] ?? inp.name ?? ""}
            onChange={(e) => { const k = inp.labelAttr ?? "name"; patch(k === "alt" ? { alt: e.target.value } : { name: e.target.value }); }} />
          <XmlCommentField key={"c" + inp.id} t={tr} value={inp._comment}
            onChange={(c) => patch({ _comment: c ?? undefined })} />
          <label className="ml"><span>{tr("common.type")}</span>
            <select value={inp.type} onChange={(e) => {
              const type = e.target.value;
              if (type !== "traffic-gen") { patch({ type }); return; }
              // Generator settings live under `fields`, not on the input itself.
              // Seed only the ones still empty so existing values survive a
              // round trip through the type selector.
              const seed = trafficGenDefaults(portMacs);
              const cur = inp.fields ?? {};
              const fill = Object.fromEntries(
                Object.entries(seed).filter(([k]) => !String(cur[k] ?? "").trim()));
              patch({ type, fields: { ...cur, ...fill } });
            }}>
              <option value="replayPcap">replayPcap</option>
              <option value="traffic-gen">traffic-gen</option>
            </select></label>
          <label className="ml" title="port"><span>{tr("in.outputPort")}</span>
            <PortSelect value={inp.port} options={portOptions} descs={portDescs} onChange={(v) => patch({ port: v })}
              invalid={!/^[A-Z][0-9]+$/.test(inp.port)} /></label>
          <button className="del" onClick={() => delInput(inp.id)}>{tr("common.delete")}</button>
        </div>

        <div className="tree-scroll">
          <p className="out-empty">
            {inp.type === "traffic-gen" ? tr("in.helpGen") : tr("in.helpPcap")}
          </p>
          {inp.type === "traffic-gen" && fields.map(renderField)}

          {inp.type === "replayPcap" && <>
            <div className="mod-row">
              <span className="mod-key">{tr("in.source")}</span>
              {/* Switching to a file list takes the played-files handling with
                  it: the firmware would still act on it, and a setting that is
                  applied but cannot be seen is how the last one went wrong. */}
              <select className="mod-val" value={inp.pcapMode || "files"} onChange={(e) => {
                const mode = e.target.value;
                if (mode !== "files") { patch({ pcapMode: mode }); return; }
                const fields = { ...(inp.fields ?? {}) };
                delete fields.playedFilesHandle; delete fields.playedFilesMoveTo;
                patch({ pcapMode: mode, fields });
              }}>
                <option value="files">{tr("in.fileList")}</option>
                <option value="scandir">{tr("in.scanDir")}</option>
              </select>
            </div>

            {(inp.pcapMode || "files") === "files" && (
              <div className="filepath-list">
                {(() => {
                  const picked = (inp.filepaths ?? []).filter(Boolean);
                  return (<>
                    <div className="mod-row">
                      <span className="mod-key">{tr("in.filePaths")}</span>
                      {/* the count alone hides which files are queued — let it open */}
                      <button className="picked-toggle" disabled={picked.length === 0}
                        onClick={() => setShowPicked((v) => !v)} aria-expanded={showPicked}>
                        {picked.length}/100
                        {picked.length === 0
                          ? ` — ${tr("in.pickFiles")}`
                          : <span className="picked-caret" aria-hidden="true">{showPicked ? " ▲" : " ▼"}</span>}
                      </button>
                    </div>
                    {showPicked && picked.length > 0 && (
                      <ol className="picked-list">
                        {picked.map((p, i) => (
                          <li key={p}>
                            <span className="picked-idx mono">{i + 1}</span>
                            <code className="picked-path">{p}</code>
                            <button className="fp-del" title={tr("in.remove")} aria-label={tr("in.remove")}
                              onClick={() => patch({ filepaths: picked.filter((x) => x !== p) })}>✕</button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </>);
                })()}
                <StorageFilePicker key={inp.id} tr={tr} loggedIn chosen={(inp.filepaths ?? []).filter(Boolean)}
                  onChange={(paths) => patch({ filepaths: paths.length ? paths : [""] })} />
              </div>
            )}

            {(inp.pcapMode || "files") === "scandir" && <>
              <div className="mod-row">
                <span className="mod-key">{tr("in.scanDirLabel")}</span>
                <input className="mod-val" value={inp.fields?.scandir ?? ""} placeholder="H1/in" onChange={(e) => setField("scandir", e.target.value)} />
                <code className="mod-tag">&lt;scandir&gt;</code>
                {(inp.fields?.scandir) && <span className="scan-attrs">
                  {["interval", "minbytes", "timeout"].map((a) => (
                    <input key={a} className="scan-attr" placeholder={a} value={inp.scanAttrs?.[a] ?? ""} onChange={(e) => setScanAttr(a, e.target.value)} />
                  ))}
                </span>}
              </div>
              {/* What to do with a file once it has been replayed. Offered for a
                  scanned directory only: a named file list is a list someone
                  chose, and deleting or moving its files out from under it is
                  not what that choice means. */}
              <div className="mod-row">
                <span className="mod-key">{tr("in.afterReplay")}</span>
                <select className="mod-val" value={inp.fields?.playedFilesHandle ?? ""} onChange={(e) => setField("playedFilesHandle", e.target.value)}>
                  <option value="">—</option><option value="delete">delete</option><option value="move">move</option>
                </select>
                <code className="mod-tag">&lt;playedFilesHandle&gt;</code>
              </div>
              {inp.fields?.playedFilesHandle === "move" && <div className="mod-row">
                <span className="mod-key">{tr("in.moveTo")}</span>
                <input className="mod-val" value={inp.fields?.playedFilesMoveTo ?? ""} placeholder="H1/in/played" onChange={(e) => setField("playedFilesMoveTo", e.target.value)} />
                <code className="mod-tag">&lt;playedFilesMoveTo&gt;</code>
              </div>}
            </>}

            {/* shared playback fields */}
            {REPLAY_PLAYBACK_KEYS.map((k) => renderField(INPUT_FIELD_INDEX[k]))}
          </>}
        </div>

        <div className={"pane-validity " + (problems.length ? "bad" : "ok")}>
          <span className="dot" />
          {problems.length ? `I${inp.id} ${problems.length} ${problems.length>1?tr("common.issuesIn"):tr("common.issueIn")}` : `I${inp.id} ${tr("common.valid")}`}
        </div>
      </div>
    </div>
  );
}

/* The output editor card: the right-hand pane of the Outputs page, and the card the
   chain editor opens over an output it sends to (ch.fidEdit on an O row). One
   component, bound to the document's output `o` through setDoc. onDelete is
   optional: the chain's pop-up leaves the output in place. */
function OutputEditorCard({ doc, setDoc, o, portOptions, portDescs = {}, t, onIdChange, onDelete }) {
  const tr = t || ((k) => k);
  /* the attributes panel opens by itself on an output that sets one, as the
     filter editor's does (the user, 2026-12-09: 如果輸出的進階有設定 一樣預設點進去
     就展開 -- .152's O1001/O1002 carry minbps/maxbps), and still folds */
  const advSet = Object.values(o?.oattrs ?? {}).some((v) => v && v !== "no");
  const [attrsOpen, setAttrsOpen] = useState(advSet);   // output attributes panel
  useEffect(() => { setAttrsOpen(advSet); }, [o?.id]);   // another output in the same card
  const problems = useMemo(() => o ? outputProblems(o, []) : [], [o]);

  // Which modifiers are offered for a given output type.
  //   httprequesthijack → only redirect2safeweb
  //   tcpreset          → none
  //   udpencap          → only dip/sport/dport
  //   (no type)         → everything EXCEPT redirect2safeweb/dip/sport/dport
  const TYPE_ONLY = { httprequesthijack: ["redirect2safeweb"], tcpreset: [], udpencap: ["dip","sport","dport"] };
  const TYPE_SCOPED_KEYS = ["redirect2safeweb","dip","sport","dport"]; // only shown under a specific type
  const modAllowed = (k, type) => {
    if (type && TYPE_ONLY[type] !== undefined) return TYPE_ONLY[type].includes(k);
    return !TYPE_SCOPED_KEYS.includes(k); // no type: all except the scoped ones
  };
  const patch = (patchObj) => setDoc((d) => ({ ...d, outputs: d.outputs.map((x) => x.id === o.id ? { ...x, ...patchObj } : x) }));
  const patchAttr = (name, v) => {
    if (name === "type") {
      // prune any modifiers not allowed under the new type
      const keptMods = (o.mods ?? []).filter((m) => modAllowed(m.k, v));
      patch({ oattrs: { ...(o.oattrs ?? {}), type: v }, mods: keptMods });
    } else {
      patch({ oattrs: { ...(o.oattrs ?? {}), [name]: v } });
    }
  };
  const addMod = (k) => patch({ mods: [...(o.mods ?? []), mkOutputMod(k)] });
  const setMod = (mid, val) => patch({ mods: o.mods.map((m) => m.id === mid ? { ...m, val } : m) });
  const setModOp = (mid, op) => patch({ mods: o.mods.map((m) => m.id === mid ? { ...m, op } : m) });
  const setModAttr = (mid, name, v) => patch({ mods: o.mods.map((m) => m.id === mid ? { ...m, attrs: { ...(m.attrs ?? {}), [name]: v } } : m) });
  const delMod = (mid) => patch({ mods: o.mods.filter((m) => m.id !== mid) });
  const usedKeys = new Set((o.mods ?? []).map((m) => m.k));
  return (
      <div className="filter-editor">
        <div className="filter-meta">
          <IdField lang={tr.lang} prefix="O" id={o.id} siblingIds={doc.outputs.map((x) => x.id)}
            onCommit={(newId) => { setDoc((d) => ({ ...d, outputs: d.outputs.map((x) => x.id === o.id ? { ...x, id: newId } : x) })); onIdChange?.(newId); }} />
          <NameField kind="output" item={o} t={t} value={o[o.labelAttr ?? "name"] ?? o.name ?? ""}
            onChange={(e) => { const k = o.labelAttr ?? "name"; patch(k === "alt" ? { alt: e.target.value } : { name: e.target.value }); }} />
          <XmlCommentField key={"c" + o.id} t={tr} value={o._comment}
            onChange={(c) => patch({ _comment: c ?? undefined })} />
          <label className="ml"><span>{tr("out.port")}</span>
            <PortSelect value={o.port} options={portOptions} descs={portDescs} onChange={(v) => patch({ port: v })}
              invalid={!/^[A-Z][0-9]+$/.test(o.port)} /></label>
          <AttrToggle t={tr} open={attrsOpen} onToggle={() => setAttrsOpen((v) => !v)}
            label={tr("out.attrs")} active={advSet} />
          {onDelete && <button className="del" onClick={() => onDelete(o.id)}>{tr("common.delete")}</button>}
        </div>

        {attrsOpen && (
        <div className="oattr-bar">
          <div className="oattr-panel">
            <div className="oattr-grid">
              {[
                { name: "type", label: "Type", opts: ["","httprequesthijack","tcpreset","udpencap"] },
                { name: "mtu", label: "MTU", kind: "num" },
                { name: "stl", label: "Seconds to Live", kind: "num" },
                { name: "arp_srcip", label: "ARP source IP", kind: "ip" },
                { name: "arp_dstip_mac", label: "ARP destination IP → MAC", opts: ["no","yes"] },
                { name: "minbps", label: "Minimum bitrate (bps)", kind: "num" },
                { name: "maxbps", label: "Maximum bitrate (bps)", kind: "num" },
              ].map((a) => (
                <label key={a.name} className="oattr-field" title={a.name}>
                  <span>{a.label ?? a.name}</span>
                  {a.opts
                    ? <select value={(o.oattrs ?? {})[a.name] ?? "" } onChange={(e) => patchAttr(a.name, e.target.value)}>
                        {a.opts.map((op) => <option key={op} value={op}>{op || "—"}</option>)}
                      </select>
                    : <input value={(o.oattrs ?? {})[a.name] ?? ""} placeholder={a.name}
                        onChange={(e) => patchAttr(a.name, e.target.value)} />}
                </label>
              ))}
            </div>
          </div>
        </div>
        )}

        <div className="tree-scroll">
          {(o.mods ?? []).length === 0 && (
            <p className="out-empty">{tr("out.forwardNote")}</p>
          )}
          {(o.mods ?? []).map((m) => <OutputModRow t={tr} key={m.id} mod={m} onChange={setMod} onOp={setModOp} onAttr={setModAttr} onRemove={delMod} />)}

          <div className="mod-palette">
            {[["rewrite",tr("out.pAdd")],["reply",tr("out.pReply")],["redirect",tr("out.pRedirect")],["mirror",tr("out.pMirror")],["vxlan",tr("out.pVxlan")],["nvgre",tr("out.pNvgre")]].map(([grp, label]) => {
              const curType = (o.oattrs ?? {}).type || "";
              const items = OUT_MODS.filter((meta) => meta.grp === grp && modAllowed(meta.k, curType));
              if (items.length === 0) return null; // hide groups with nothing to offer under this type
              return (
              <div key={grp} className="mod-palette-group">
                <span className="mod-palette-label">{label}</span>
                <div className="mod-palette-grid">
                  {items.map((meta) => (
                    <button key={meta.k} className="mod-add"
                      onClick={() => addMod(meta.k)}
                      disabled={usedKeys.has(meta.k) && (meta.k === "stripping" || meta.k === "tagging" ? false : true)}
                      title={meta.k}>
                      {meta.label}
                    </button>
                  ))}
                </div>
              </div>
              );
            })}
            {((o.oattrs ?? {}).type === "tcpreset") &&
              <p className="out-empty">{tr("out.noMods").replace("{type}", "tcpreset")}</p>}
          </div>
        </div>

        <div className={"pane-validity " + (problems.length ? "bad" : "ok")}>
          <span className="dot" />
          {problems.length ? `O${o.id} ${problems.length} ${problems.length>1?tr("common.issuesIn"):tr("common.issueIn")}` : `O${o.id} ${tr("common.valid")}`}
        </div>
      </div>
  );
}

function OutputsTab({ doc, setDoc, activeOutput, setActiveOutput, portOptions, portDescs = {}, t, touched }) {
  const tr = t || ((k) => k);
  const outputs = doc.outputs ?? [];
  const o = outputs.find((x) => x.id === activeOutput) || outputs[0];
  const addOutput = () => {
    const nextId = Math.max(0, ...outputs.map((x) => x.id)) + 1;
    setDoc((d) => ({ ...d, outputs: [...(d.outputs ?? []), mkOutput(nextId)] }));
    setActiveOutput(nextId);
  };
  const delOutput = (id) => {
    setDoc((d) => ({ ...d, outputs: (d.outputs ?? []).filter((x) => x.id !== id) }));
    setActiveOutput(selectAfterRemoval(outputs, id));
  };

  if (!o) return (
    <div className="empty-pane">
      <div className="empty-cta">
        <p>{tr("out.emptyMsg")}</p>
        <button className="primary" onClick={addOutput}>{tr("out.newOutput")}</button>
      </div>
    </div>
  );


  return (
    <div className="filters-layout">
      <SortableList dragTitle={tr("ch.dragReorder")}
        title={tr("tab.outputs")} items={outputs} activeKey={o.id} getKey={(x) => x.id}
        renderLabel={(x) => <><b>O{x.id}</b><span>{x.name || <em>{x.port}</em>}</span>{touched?.has(x.id) && <span className="row-changed" title={tr("chg.rowTip")} />}</>}
        onSelect={(x) => setActiveOutput(x.id)}
        onReorder={(next) => setDoc((d) => ({ ...d, outputs: next }))}
        onDuplicate={(x) => { const nextId = Math.max(0, ...outputs.map((y) => y.id)) + 1; const copy = { ...cloneForDup(x), id: nextId }; setDoc((d) => ({ ...d, outputs: [...d.outputs, copy] })); setActiveOutput(nextId); }}
        addLabel={tr("common.addOutput")} dupLabel={tr("common.dupOutput")} onAdd={addOutput} />

      <OutputEditorCard doc={doc} setDoc={setDoc} o={o} portOptions={portOptions} portDescs={portDescs} t={tr}
        onIdChange={setActiveOutput} onDelete={delOutput} />
    </div>
  );
}

function OutputModRow({ mod, onChange, onOp, onAttr, onRemove, t }) {
  const tr = t || ((k) => k);
  const meta = OUT_MOD_INDEX[mod.k]; if (!meta) return null;
  const isVlanOp = meta.kind === "vlanop";
  const isFlag = meta.kind === "flag";
  const op = mod.op || meta.defOp;
  const err = (meta.kind === "enum" || isFlag) ? null
    : isVlanOp ? (op === "remove" ? null : validate("vlan", mod.val))
    : validate(meta.kind, mod.val);
  return (
    <div className="mod-row">
      <span className="mod-key">{meta.label}</span>
      {isFlag ? <span className="exists-note">{tr("out.noValue")}</span>
        : meta.kind === "enum"
        ? <select className="mod-val" value={mod.val} onChange={(e) => onChange(mod.id, e.target.value)}>
            {meta.opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        : isVlanOp
          ? <>
              <select className="mod-op" value={op} onChange={(e) => onOp(mod.id, e.target.value)}>
                {VLAN_OPS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
              {op !== "remove"
                ? <input className={"mod-val" + (err ? " invalid" : "")} value={mod.val} placeholder={meta.ph || ""}
                    onChange={(e) => onChange(mod.id, e.target.value)} />
                : <span className="exists-note">removes tag — no id</span>}
            </>
          : <input className={"mod-val" + (err ? " invalid" : "")} value={mod.val} placeholder={meta.ph || ""}
              onChange={(e) => onChange(mod.id, e.target.value)} />}
      {(meta.attrs ?? []).map((a) => (
        <label key={a.name} className="mod-attr">
          <span>{a.name}</span>
          {a.opts
            ? <select value={mod.attrs?.[a.name] ?? a.def ?? ""} onChange={(e) => onAttr(mod.id, a.name, e.target.value)}>
                {a.def === "" && <option value="">—</option>}
                {a.opts.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            : <input value={mod.attrs?.[a.name] ?? ""} placeholder={String(a.def ?? "")}
                onChange={(e) => onAttr(mod.id, a.name, e.target.value)} />}
        </label>
      ))}
      <code className="mod-tag">&lt;{mod.k}{isVlanOp ? ` type=${op}` : ""}&gt;</code>
      <div className="spacer" />
      <button className="icon-btn" onClick={() => onRemove(mod.id)} aria-label={tr("out.removeMod")}>✕</button>
      {err && <div className="row-err">{pageMsg(err, tr.lang)}</div>}
    </div>
  );
}

/* ============================================================
   Actions tab — <action> input-packet-process / linkpairs
   ============================================================ */
function ActionsTab({ doc, setDoc, activeAction, setActiveAction, portOptions, portDescs = {}, t, touched }) {
  const tr = t || ((k) => k);
  const actions = doc.actions ?? [];
  const a = actions.find((x) => x.id === activeAction) || actions[0];
  const problems = useMemo(() => a ? actionProblems(a, []) : [], [a]);

  const addAction = () => {
    const nextId = Math.max(0, ...actions.map((x) => x.id)) + 1;
    setDoc((d) => ({ ...d, actions: [...(d.actions ?? []), mkAction(nextId)] }));
    setActiveAction(nextId);
  };
  const delAction = (id) => {
    setDoc((d) => ({ ...d, actions: (d.actions ?? []).filter((x) => x.id !== id) }));
    setActiveAction(selectAfterRemoval(actions, id));
  };
  const patch = (patchObj) => setDoc((d) => ({ ...d, actions: d.actions.map((x) => x.id === a.id ? { ...x, ...patchObj } : x) }));
  const addMod = (k) => patch({ mods: [...(a.mods ?? []), mkActionMod(k)] });
  const setMod = (mid, val) => patch({ mods: a.mods.map((m) => m.id === mid ? { ...m, val } : m) });
  const delMod = (mid) => patch({ mods: a.mods.filter((m) => m.id !== mid) });

  if (!a) return (
    <div className="empty-pane">
      <div className="empty-cta">
        <p>{tr("act.emptyMsg")}</p>
        <button className="primary" onClick={addAction}>{tr("act.newAction")}</button>
      </div>
    </div>
  );

  const isLink = a.type === "linkpairs";
  const usedKeys = new Set((a.mods ?? []).map((m) => m.k));

  return (
    <div className="filters-layout">
      <SortableList dragTitle={tr("ch.dragReorder")}
        title={tr("tab.actions")} items={actions} activeKey={a.id} getKey={(x) => x.id}
        renderLabel={(x, i) => <><b>{i + 1}</b><span>{x.name || <em>{x.type === "linkpairs" ? "linkpairs" : x.port}</em>}</span>{touched?.has(x.id) && <span className="row-changed" title={tr("chg.rowTip")} />}</>}
        onSelect={(x) => setActiveAction(x.id)}
        onReorder={(next) => setDoc((d) => ({ ...d, actions: next }))}
        onDuplicate={(x) => { const nextId = Math.max(0, ...actions.map((y) => y.id)) + 1; const copy = { ...cloneForDup(x), id: nextId }; setDoc((d) => ({ ...d, actions: [...d.actions, copy] })); setActiveAction(nextId); }}
        addLabel={tr("common.addAction")} dupLabel={tr("common.dupAction")} onAdd={addAction} />

      <div className="filter-editor">
        <div className="filter-meta">
          {/* No id field: <action id> is optional in run.xsd, nothing references
              an action by it, and it is no longer written out. The id stays
              internal, as the key for selection and reordering. */}
          <NameField kind="action" item={a} t={t} value={a.name}
            onChange={(e) => patch({ name: e.target.value })} />
          <XmlCommentField key={"c" + a.id} t={tr} value={a._comment}
            onChange={(c) => patch({ _comment: c ?? undefined })} />
          <label className="ml"><span>{tr("common.type")}</span>
            <select value={a.type} onChange={(e) => patch({ type: e.target.value })}>
              <option value="input-packet-process">{tr("act.typeProcess")}</option>
              <option value="linkpairs">{tr("act.typeLinkPairs")}</option>
            </select></label>
          {isLink ? (<>
            <label className="ml" title="portA"><span>{tr("act.portA")}</span>
              <PortSelect value={a.portA} options={portOptions} descs={portDescs} onChange={(v) => patch({ portA: v })}
                invalid={!/^[A-Z][0-9]+$/.test(a.portA)} /></label>
            <label className="ml" title="portB"><span>{tr("act.portB")}</span>
              <PortSelect value={a.portB} options={portOptions} descs={portDescs} onChange={(v) => patch({ portB: v })}
                invalid={!/^[A-Z][0-9]+$/.test(a.portB)} /></label>
          </>) : (
            <label className="ml" title="port"><span>{tr("act.inputPort")}</span>
              <PortSelect value={a.port} options={portOptions} descs={portDescs} onChange={(v) => patch({ port: v })}
                invalid={!/^[A-Z][0-9]+$/.test(a.port)} /></label>
          )}
          <button className="del" onClick={() => delAction(a.id)}>{tr("common.delete")}</button>
        </div>

        <div className="tree-scroll">
          {isLink ? (
            <div className="link-form">
              <p className="out-empty">{tr("act.linkNote")}</p>
            </div>
          ) : (
            <>
              {(a.mods ?? []).length === 0 && (
                <p className="out-empty">{tr("act.modNote")}</p>
              )}
              {(a.mods ?? []).map((m) => <ActionModRow t={tr} key={m.id} mod={m} onChange={setMod} onRemove={delMod} onMtu={(mid, mtu) => patch({ mods: a.mods.map((x) => x.id === mid ? { ...x, mtu } : x) })} />)}

              <div className="mod-palette">
                <span className="mod-palette-label">{tr("act.addModifier")}</span>
                <div className="mod-palette-grid">
                  {ACT_MODS.map((meta) => (
                    <button key={meta.k} className="mod-add" onClick={() => addMod(meta.k)}
                      disabled={usedKeys.has(meta.k) && !(meta.k === "stripping" || meta.k === "tagging" || meta.k === "Q" || meta.k === "QinQ")}
                      title={meta.k}>{meta.label}</button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className={"pane-validity " + (problems.length ? "bad" : "ok")}>
          <span className="dot" />
          {problems.length ? `A${a.id} ${problems.length} ${problems.length>1?tr("common.issuesIn"):tr("common.issueIn")}` : `A${a.id} ${tr("common.valid")}`}
        </div>
      </div>
    </div>
  );
}

function ActionModRow({ mod, onChange, onRemove, onMtu, t }) {
  const tr = t || ((k) => k);
  const meta = ACT_MOD_INDEX[mod.k]; if (!meta) return null;
  const isFlag = meta.kind === "flag";
  const isMtu = meta.kind === "mtu";
  const err = (meta.kind === "enum" || isFlag) ? null : (isMtu ? (/^\d+$/.test(mod.mtu || "") ? null : "MTU required") : validate(meta.kind, mod.val));
  return (
    <div className="mod-row">
      <span className="mod-key">{meta.label}</span>
      {meta.kind === "enum"
        ? <select className="mod-val" value={mod.val} onChange={(e) => onChange(mod.id, e.target.value)}>
            {meta.opts.map((op) => <option key={op} value={op}>{op}</option>)}
          </select>
        : isFlag
          ? <span className="exists-note">no value — emits &lt;{mod.k}/&gt;</span>
          : isMtu
            ? <input className={"mod-val" + (err ? " invalid" : "")} value={mod.mtu ?? ""} placeholder="mtu, e.g. 1440"
                onChange={(e) => onMtu(mod.id, e.target.value)} />
            : <input className={"mod-val" + (err ? " invalid" : "")} value={mod.val} placeholder={meta.ph || ""}
                onChange={(e) => onChange(mod.id, e.target.value)} />}
      <code className="mod-tag">&lt;{mod.k}{isMtu ? " mtu" : ""}&gt;</code>
      <div className="spacer" />
      <button className="icon-btn" onClick={() => onRemove(mod.id)} aria-label={tr("out.removeMod")}>✕</button>
      {err && <div className="row-err">{pageMsg(err, tr.lang)}</div>}
    </div>
  );
}

/* ============================================================
   Chain tab — decision tree canvas
   ============================================================ */
/* A meta-row toggle for a panel that opens below the row. Keeps the row compact
   while still signalling (via the dot) that values are set inside. */
/* Position a popup under its trigger using viewport coordinates, clamped so it can
   never run off either edge. Absolute positioning anchored to the trigger breaks
   once the topbar wraps and the trigger sits near the left of the screen. */
function useAnchoredPos(open, triggerRef, width) {
  const [pos, setPos] = React.useState(null);
  React.useLayoutEffect(() => {
    if (!open || !triggerRef.current) { setPos(null); return; }
    /* This hook is called from the root component, so every setPos re-renders
       the whole app. It ran on every scroll event -- capture phase, so nested
       scrollers counted too -- and always allocated a new object, which React
       cannot bail out of. Scrolling the health popover's own list rebuilt the
       Export tab's highlighting before each paint. Keep the same value when
       nothing moved, and do the work once per frame. */
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = triggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
      const top = r.bottom + 8;
      setPos((prev) => (prev && prev.top === top && prev.left === left && prev.width === w) ? prev : { top, left, width: w });
    };
    const place = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true);
    };
  }, [open, triggerRef, width]);
  return pos;
}

function AttrToggle({ label, active, open, onToggle, t }) {
  const tr = t || ((k) => k);
  return (
    <button className={"attr-toggle" + (open ? " open" : "")} onClick={onToggle} aria-expanded={open}>
      <span>{label}</span>
      {active && !open && <span className="coll-dot" title={tr("common.valueSet")} />}
      <span className="attr-toggle-caret" aria-hidden="true">{open ? "▲" : "▼"}</span>
    </button>
  );
}

function CollapseSection({ label, active, children, t }) {
  const tr = t || ((k) => k);

  const [open, setOpen] = useState(false);
  return (
    <div className="coll">
      <button className={"coll-head" + (open ? " open" : "")} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span>
        {active && !open && <span className="coll-dot" title={tr("common.valueSet")} />}
      </button>
      {open && <div className="coll-body">{children}</div>}
    </div>
  );
}

function CheckAccordion({ label, items, onToggle, onAll, onSetOne, onNegate, onOpen, emptyNote, defaultOpen = false,
  alwaysMulti = false, joiner, onJoiner, joinerOptions, joinerLabel, joinerText, prefix, extra, t }) {
  const tr = t || ((k) => k);
  // the chosen rows, named, for the header -- listed up to a few, then counted
  const chosenAll = items.filter((it) => it.on)
    .map((it) => ({ id: it.neg ? "!" + it.b : it.b, sub: it.sub }));
  const chosen = chosenAll;
  const [open, setOpen] = useState(defaultOpen);
  const picked = items.filter((it) => it.on).length;
  // default single, unless already multiple -- except where the underlying field
  // is a list (port sets), which has no single-value state to fall back to
  const [multi, setMulti] = useState(alwaysMulti || picked > 1);
  // if the current value becomes multiple (e.g. selecting a different node that
  // already has several), reflect that by switching the picker to multi mode.
  useEffect(() => { if (picked > 1) setMulti(true); }, [picked]);
  const allOn = items.length > 0 && picked === items.length;
  const switchToSingle = () => {
    // keep only the first selected when leaving multi mode
    const first = items.find((it) => it.on);
    if (picked > 1 && onSetOne) onSetOne(first ? first.id : null);
    setMulti(false);
  };
  return (
    <div className="known acc">
      <button className={"acc-head" + (open ? " open" : "")} onClick={() => setOpen((o) => !o)}>
        {/* what is chosen, named -- the generic label is only the empty state */}
        {chosen.length
          ? <span className="known-chosen">
              {prefix && chosen.length > 1 && <span className="chosen-join">{prefix}</span>}
              {chosen.map((c, i) => (
              <React.Fragment key={c.id}>
                {/* the joiner reads between the filters it joins, so the header
                    states the whole condition rather than just its parts */}
                {i > 0 && !prefix && (joinerText ?? joiner) &&
                  <span className="chosen-join">{joinerText ?? joiner}</span>}
                <span className="chosen-one">
                  <b>{c.id}</b>{c.sub && <span>{c.sub}</span>}
                </span>
              </React.Fragment>))}</span>
          : <span className="known-label">{label}</span>}
        {chosenAll.length > 2 && <span className="acc-count">{chosenAll.length}</span>}
      </button>
      {open && <div className="acc-body">
        <div className="acc-toolbar">
          {!alwaysMulti && (
            <label className="acc-multi">
              <input type="checkbox" checked={multi} onChange={(e) => e.target.checked ? setMulti(true) : switchToSingle()} />
              multi-select
            </label>
          )}
          {/* how the chosen rows combine -- and/or for filters, duplicate or
              load balance for ports. Only meaningful once there are two. */}
          {onJoiner && picked > 1 && (
            <label className="acc-join">{joinerLabel ?? tr("ch.combine")}
              <select value={joiner} onChange={(e) => onJoiner(e.target.value)}>
                {(joinerOptions ?? [{ v: "or", l: "or" }, { v: "and", l: "and" }])
                  .map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </label>
          )}
          {picked > 1 && extra}
          {multi && items.length > 0 && <button className="acc-all" onClick={() => onAll(!allOn)}>
            {tr(allOn ? "set.lgSelectNone" : "set.lgSelectAll")}
          </button>}
        </div>
        <div className="fid-checks">
          {items.map((it) => (
            <label key={it.id} className={"fid-check" + (it.on ? " on" : "") + (it.neg ? " neg" : "") + (it.dev ? " dev" : "")}>
              <input type={multi ? "checkbox" : "radio"} checked={it.on}
                onChange={() => multi ? onToggle(it.id) : onSetOne(it.id)} />
              <b>{it.neg ? "!" + it.b : it.b}</b>
              {it.neg && <span className="fid-negword">{tr("ch.doesNotMatch")}</span>}
              {it.sub && <span>{it.sub}</span>}
              {/* negation belongs on the row it negates, not in a text box the
                  reader has to know the syntax for */}
              {onNegate && it.on && (
                <button type="button" className={"fid-neg" + (it.neg ? " on" : "")}
                  title={it.neg ? tr("ch.negOff") : tr("ch.negOn")}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onNegate(it.id); }}>NOT</button>
              )}
              {/* a row the caller can open in place -- the chain editor's filters,
                  whose editor card pops up over the chain (not the device's own,
                  which this document cannot edit) */}
              {onOpen && it.edit && (
                <button type="button" className="fid-open" title={tr("ch.fidEditTip")}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onOpen(it.id); }}>{tr("ch.fidEdit")}</button>
              )}
            </label>
          ))}
        </div>
        {items.length === 0 && emptyNote && <p className="fid-empty">{emptyNote}</p>}
      </div>}
    </div>
  );
}

function ChainTab({ doc, definedIds, outputIds, setChainTreeFor, setDoc, activeChain, setActiveChain, portOptions, portsFromDevice, portDescs = {}, hbTargets, deviceFilters, extraFilters = [], deviceIds, t, touched, setFilterRoot, mgmtPorts = [], lang, outputPortOptions }) {
  const tr = t || ((k) => k);
  // {name} placeholders, so a translation can put the value where its own
  // grammar needs it rather than where English happened to put it
  const fill = (str, vals) => String(str).replace(/\{(\w+)\}/g, (_, k) => vals[k] ?? "");
  /* "match" / "notmatch" as the chain draws them -- on the edges, in the path
     over the editor, in the remove buttons and dialog: the XML's own words in
     English, 符合 / 不符合 in Chinese. The edges used to say match and notmatch
     in every language. */
  const sideWord = (side) => tr(side === "match" ? "ch.sideMatch" : "ch.sideNotmatch");
  const [selId, setSelId] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [chipConfirm, setChipConfirm] = useState(null); // { field: "fids"|"ports", from, to, nodeId }
  // the id of this document's filter / output whose editor card is open over the chain (ch.fidEdit)
  const [fidEdit, setFidEdit] = useState(null);
  const [oidEdit, setOidEdit] = useState(null);
  const chains = doc.chains ?? [];
  // resolve active chain (fall back to first)
  const chain = chains.find((c) => c.cid === activeChain) || chains[0];
  const cid = chain?.cid;

  /* Which side each test's aside was first drawn on, and where each node was
     first placed, per chain, for as long as the tab is open: handed to the
     layout so that an edit -- a test inserted, a side removed -- moves what it
     changed and leaves the rest of the drawing where it was. */
  const sidesRef = React.useRef({});
  const { placed, edges, totalW, totalH, spineX } = useMemo(() => {
    if (!chain) return { placed: [], edges: [], totalW: 0, totalH: 0, spineX: 0 };
    const memo = (sidesRef.current[chain.cid] ??= { sides: new Map(), slots: new Map(), seen: null });
    return layoutChain(chain, memo.sides, memo);
  }, [chain]);
  const problems = useMemo(() => {
    if (!chain) return [];
    const probs = chainProblems(chain.tree, []);
    if (!String(chain.ports ?? "").trim()) probs.push({ id: "__in__", msg: "ingress has no port set" });
    return probs;
  }, [chain]);
  const problemIds = useMemo(() => new Set(problems.map((p) => p.id)), [problems]);
  const refs = useMemo(() => chain ? collectRefs(chain.tree, definedIds, deviceIds) : [], [chain, definedIds, deviceIds]);
  // what the filter picker offers: this document's filters, then the device's own
  const pickFids = useMemo(() => [...doc.filters.map((f) => "F" + f.id), ...extraFilters.map((d) => "F" + d.id)],
    [doc.filters, extraFilters]);
  const knownNames = useMemo(() => Object.fromEntries(doc.filters.map((f) => ["F" + f.id, f.name])), [doc.filters]);
  // alt labels keyed by reference id, for the chain node captions
  const filterAlt = useMemo(() => Object.fromEntries(doc.filters.map((f) => { const lbl = f.name || f.alt || ""; return lbl ? ["F" + f.id, lbl] : null; }).filter(Boolean)), [doc.filters]);
  const outputAlt = useMemo(() => Object.fromEntries((doc.outputs ?? []).map((o) => { const lbl = outputLabel(o); return lbl ? ["O" + o.id, lbl] : null; }).filter(Boolean)), [doc.outputs]);
  // build a caption from all referenced filters, joined by the node's and/or:
  //   "F1,!F3" (op=and) → "is https AND NOT blocked geo"
  //   a filter with no alt shows its id (e.g. "is https AND F2")
  const branchAlt = (fids, fidOp) => {
    const toks = String(fids || "").split(",").map((t) => t.trim()).filter(Boolean);
    if (!toks.length) return "";
    const joiner = (fidOp === "and" ? " AND " : " OR ");
    const parts = toks.map((tok) => {
      const neg = tok.startsWith("!");
      const id = tok.replace(/^!/, "");
      const label = filterAlt[id] || id;              // alt, else the id itself
      return (neg ? "NOT " : "") + label;
    });
    // only worth showing as a caption if at least one filter actually has an alt
    return parts.some((_, i) => filterAlt[toks[i].replace(/^!/, "")]) ? parts.join(joiner) : "";
  };
  const outAlt = (ports) => { for (const tok of String(ports).split(",")) { const t = tok.trim(); if (outputAlt[t]) return outputAlt[t]; } return ""; };
  const capAlt = (s) => s && s.length > 30 ? s.slice(0, 29) + "…" : s; // visible cap; full text in a hover tooltip
  /* The main line is 14px monospace (measured: 8.43px a character) inside the
     fixed NODE_W box, with a little room left at each wall. */
  const NODE_CHARS = Math.floor((NODE_W - 12) / 8.43);

  const [destOpen, setDestOpen] = useState(null);   // chain whose full output list is showing
  const [inOpen, setInOpen] = useState(null);       // and whose full ingress list is
  const sel = placed.find((n) => n.id === selId) || null;
  const mutate = (id, fn) => setChainTreeFor(cid, (tree) => cUpdate(tree, id, fn));
  // Apply a chip (defined filter/output) to the selected node. If the field
  // already has a value that differs from the chip, confirm before overwriting.
  const applyChip = (nodeId, field, to, current) => {
    const cur = (current ?? "").trim();
    if (cur && cur !== to) { setChipConfirm({ nodeId, field, from: cur, to }); return; }
    mutate(nodeId, (n) => ({ ...n, [field]: to }));
  };
  const resolveChip = () => {
    if (!chipConfirm) return;
    const { nodeId, field, to } = chipConfirm;
    mutate(nodeId, (n) => ({ ...n, [field]: to }));
    setChipConfirm(null);
  };
  // fids is a comma list like "F1,!F3". These helpers let the checkbox list
  // reflect and edit it without disturbing negation or the text field.
  const fidsTokens = (fids) => String(fids || "").split(",").map((s) => s.trim()).filter(Boolean);
  const fidsHas = (fids, fid) => fidsTokens(fids).some((t) => t.replace(/^!/, "") === fid);
  const fidsNegated = (fids, fid) => fidsTokens(fids).some((t) => t === "!" + fid);
  const negateFid = (nodeId, fids, fid) => {
    const next = fidsTokens(fids).map((t) =>
      t.replace(/^!/, "") === fid ? (t.startsWith("!") ? fid : "!" + fid) : t);
    mutate(nodeId, (n) => ({ ...n, fids: next.join(",") }));
  };
  const toggleFid = (nodeId, fids, fid) => {
    const toks = fidsTokens(fids);
    const idx = toks.findIndex((t) => t.replace(/^!/, "") === fid);
    const next = idx >= 0 ? toks.filter((_, i) => i !== idx) : [...toks, fid];
    mutate(nodeId, (n) => ({ ...n, fids: next.join(",") }));
  };
  // generic comma-list toggle for port fields (ingress ports, output ports)
  const listTokens = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
  const listHas = (v, item) => listTokens(v).includes(item);
  /* On the canvas an output reference reads as "O2(P0)": the id it is written
     as, and the port it actually leaves by. */
  const withOutPorts = (ports) => listTokens(ports).map((tok) => {
    const o = (doc.outputs ?? []).find((x) => "O" + x.id === tok);
    return o && o.port ? `${tok}(${o.port})` : tok;
  }).join(",");
  /* Everything a chain's <out> accepts, in one list: ports, the outputs this
     document defines, then the standalone value. (The firmware also takes
     "S", hand the packet to the switch; it is not offered any more, but a
     chain that already says it keeps it listed, so it can be seen and
     removed.) */
  const SOLO_OUTS = [{ id: "0", subKey: "ch.outDrop" }];
  const outChoices = useMemo(() => [
    ...portOptions.map((p) => ({ id: p, sub: portDescs[p] ?? "" })),
    ...(doc.outputs ?? []).map((o) => ({
      id: "O" + o.id,
      label: o.port ? `O${o.id}(${o.port})` : "O" + o.id,
      sub: String(o.name || o.alt || "").trim(),
      edit: true,     // this document's: its editor card can open over the chain
    })),
    ...SOLO_OUTS.map((x) => ({ id: x.id, sub: tr(x.subKey), solo: true })),
  ], [portOptions, portDescs, doc.outputs, tr]);
  const toggleOutChoice = (nodeId, ports, item) => {
    const solo = SOLO_OUTS.some((x) => x.id === item);
    const toks = listTokens(ports);
    let next;
    if (solo) next = toks.includes(item) ? [] : [item];
    else next = (toks.includes(item) ? toks.filter((t) => t !== item) : [...toks, item])
      .filter((t) => !SOLO_OUTS.some((x) => x.id === t));
    mutate(nodeId, (n) => ({ ...n, ports: next.join(",") }));
  };
  const toggleInPort = (item) => {
    const toks = listTokens(chain.ports);
    const next = toks.includes(item) ? toks.filter((t) => t !== item) : [...toks, item];
    setPorts(next.join(","));
  };
  const toggleOutPort = (nodeId, ports, item) => {
    const toks = listTokens(ports);
    const next = toks.includes(item) ? toks.filter((t) => t !== item) : [...toks, item];
    mutate(nodeId, (n) => ({ ...n, ports: next.join(",") }));
  };
  // bulk select/clear, preserving any tokens not in `all` (e.g. hand-typed !F3,
  // special port values like 0/S) — we only add/remove the offered options.
  const setAllFids = (nodeId, fids, all, on) => {
    const keep = fidsTokens(fids).filter((t) => !all.includes(t.replace(/^!/, "")));
    mutate(nodeId, (n) => ({ ...n, fids: (on ? [...keep, ...all] : keep).join(",") }));
  };
  const setAllInPorts = (all, on) => {
    const keep = listTokens(chain.ports).filter((t) => !all.includes(t));
    setPorts((on ? [...keep, ...all] : keep).join(","));
  };
  const setAllOutPorts = (nodeId, ports, all, on) => {
    const keep = listTokens(ports).filter((t) => !all.includes(t));
    mutate(nodeId, (n) => ({ ...n, ports: (on ? [...keep, ...all] : keep).join(",") }));
  };
  // single-select: replace the offered options with just `one` (preserve tokens
  // outside the offered set, e.g. hand-typed !F3 or special port values).
  const setOneFid = (nodeId, fids, all, one) => {
    const keep = fidsTokens(fids).filter((t) => !all.includes(t.replace(/^!/, "")));
    mutate(nodeId, (n) => ({ ...n, fids: [...keep, ...(one ? [one] : [])].join(",") }));
  };
  const setOneInPort = (all, one) => {
    const keep = listTokens(chain.ports).filter((t) => !all.includes(t));
    setPorts([...keep, ...(one ? [one] : [])].join(","));
  };
  const setOneOutPort = (nodeId, ports, all, one) => {
    const keep = listTokens(ports).filter((t) => !all.includes(t));
    mutate(nodeId, (n) => ({ ...n, ports: [...keep, ...(one ? [one] : [])].join(",") }));
  };
  const setPorts = (v) => setDoc((d) => ({ ...d, chains: d.chains.map((c) => c.cid === cid ? { ...c, ports: v } : c) }));
  const setInVlan = (patch) => setDoc((d) => ({ ...d, chains: d.chains.map((c) => c.cid === cid ? { ...c, inVlan: { ...(c.inVlan ?? {}), ...patch } } : c) }));
  // the chain's XML comment (the line above its <chain>): kept on the chain, edited from the ingress inspector
  const setChainComment = (c) => setDoc((d) => ({ ...d, chains: d.chains.map((x) => x.cid === cid ? { ...x, _comment: c ?? undefined } : x) }));

  const addChain = () => {
    const [ingress, egress] = firstTwoPorts(portOptions);
    const c = mkChain(ingress, egress);
    setDoc((d) => ({ ...d, chains: [...d.chains, c] }));
    setActiveChain(c.cid); setSelId(null);
  };
  const delChain = (targetCid) => {
    setDoc((d) => ({ ...d, chains: d.chains.filter((c) => c.cid !== targetCid) }));
    setActiveChain(selectAfterRemoval(chains, targetCid, "cid"));
    setSelId(null);
  };
  const [chainDragCid, setChainDragCid] = useState(null);
  const [chainOverCid, setChainOverCid] = useState(null);
  const moveChain = (fromCid, toCid) => {
    if (fromCid === toCid) return;
    setDoc((d) => {
      const arr = d.chains.slice();
      const from = arr.findIndex((c) => c.cid === fromCid);
      const to = arr.findIndex((c) => c.cid === toCid);
      if (from < 0 || to < 0) return d;
      const [moved] = arr.splice(from, 1);
      arr.splice(to, 0, moved);
      return { ...d, chains: arr };
    });
  };
  const dupChain = (c) => {
    const copy = { ...cloneForDup(c), cid: nid() };
    setDoc((d) => ({ ...d, chains: [...d.chains, copy] }));
    setActiveChain(copy.cid); setSelId(null);
  };

  // first out-port(s) a chain routes to, for the flow summary
  const chainDest = (c) => {
    const outs = [];
    (function walk(n) {
      if (!n || isUnset(n)) return;
        if (n.t === "out") {
          String(n.ports ?? "").split(",").map((x) => x.trim()).filter(Boolean)
            .forEach((tok) => outs.push(tok === "0" ? "drop" : tok));
          return;
        }
      ["match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
    })(c.tree);
      return [...new Set(outs)].map((tok) => {
        const o = (doc.outputs ?? []).find((x) => "O" + x.id === tok);
        return o && o.port ? `${tok}(${o.port})` : tok;
      });
  };
  /* Every ingress port, not just the first. The row used to show ports[0] and
     nothing else, so a chain taking six ports read as if it took one -- while
     the destination beside it had carried a "+N" for the rest all along.
     Consecutive ports collapse to a range first, which usually leaves nothing
     to hide: P2,P3,P4,P5,P6,P7,P12 is two entries, not seven. */
  const chainInPortsOf = (c) => compactPorts(c.ports || "").split(",").filter(Boolean);

  const ownerOf = (nid2) => {
    let found = null;
    (function walk(n) {
      if (!n || found) return;
      if (n.t === "branch") {
        if (n.match && n.match.id === nid2) found = { branchId: n.id, side: "match", branch: n };
        if (n.notmatch && n.notmatch.id === nid2) found = { branchId: n.id, side: "notmatch", branch: n };
      }
      ["match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
    })(chain.tree);
    return found;
  };
  const selOwner = sel && sel.t !== "in" ? ownerOf(sel.id) : null;

  // Insert a new (empty) filter test directly above the clicked node: the new
  // branch becomes the parent, the original node goes on `keepSide` (match or
  // notmatch), and the other side gets a fresh empty output. Both the new fids
  // and the new output start blank for the user to fill in. The new branch is
  // then selected so its filter can be set right away.
  const insertFilterAbove = (id, keepSide) => {
    const otherSide = keepSide === "match" ? "notmatch" : "match";
    const newId = nid();
    // the side not being kept is left unspecified rather than an output with no
      // port: an empty <out> is an error, "unspecified" is a decision still to make
      const wrap = (node) => ({ id: newId, t: "branch", fids: "", fidOp: "or",
      [keepSide]: node, [otherSide]: mkUnset() });
    setChainTreeFor(cid, (tree) => tree.id === id ? wrap(tree) : cUpdate(tree, id, wrap));
    setSelId(newId);
  };
  /* Removing a test keeps one of its sides, chosen like inserting one: that
     side takes the test's place, joined to what was above it, and the other
     side goes with the test. It used to replace the test, and both its sides,
     with an output. The kept node is selected, as an inserted one is. */
  const removeTest = (id, keepSide) => {
    const fallback = mkUnset();
    const keptId = (sel?.id === id ? sel[keepSide] : null)?.id ?? fallback.id;
    setChainTreeFor(cid, (tree) => removeTestKeeping(tree, id, keepSide, fallback));
    setSelId(keptId);
  };
  // what a side holds, in a few characters, for the buttons that keep it
  const sideSummary = (n) => !n || isUnset(n) ? tr("ch.unspecified")
    : isDrop(n) ? "drop (0)"
    : n.t === "out" ? (fitNodeText(withOutPorts(n.ports), 18) || tr("ch.pickOutput"))
    : (fitNodeText(n.fids, 14) || tr("ch.pickFilter")) + (n.match || n.notmatch ? " …" : "");
  const requestRemove = (nid2) => {
    const o = ownerOf(nid2); if (!o) return;
    const other = o.side === "match" ? "notmatch" : "match";
    setConfirm({ branchId: o.branchId, side: o.side, fids: o.branch.fids, blockUnset: isUnset(o.branch[other]), otherSide: other });
  };
  const resolveRemove = (intent) => {
    if (!confirm) return;
    setChainTreeFor(cid, (tree) => setSide(tree, confirm.branchId, confirm.side, intent === "drop" ? mkDrop() : mkUnset()));
    setSelId(null); setConfirm(null);
  };
  /* Turning an unspecified side into a real route drops the user on the output
     with nothing chosen, rather than guessing a port for them. The node is
     replaced where it is, by its id: the chain's first slot has no test above
     it, and looking for one there made the button do nothing at all on a
     chain that was down to its ingress. */
  const restoreSide = (nid2) => {
    const out = mkOut("");
    setChainTreeFor(cid, (tree) => cUpdate(tree, nid2, () => out));
    setSelId(out.id);
  };

  /* The drawing is as wide either side of the ingress as its wider side, so the
     ingress -- the spine -- is the centre line of the canvas. Centring the
     bounding box instead put a chain with one aside 92px off to the left, and
     slid everything sideways whenever an edit made one side wider. */
  const PAD = 40;
  const spineC = (spineX ?? 0) + NODE_W / 2, halfW = Math.max(spineC, totalW - spineC), shiftX = halfW - spineC;
  const svgW = halfW * 2 + PAD * 2, svgH = totalH + PAD * 2;

  /* Zoom. The viewBox stays at the drawing's own size and only the rendered
     width and height scale, so nothing has to know about it -- node positions,
     hit areas and edges are all still in layout units. */
  const ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.25, 1.5, 2];
  const [zoom, setZoom] = React.useState(() => readPrefs().chainZoom ?? 1);
  React.useEffect(() => { writePref("chainZoom", zoom); }, [zoom]);
  const paneRef = React.useRef(null);
  /* "Home" is the ingress on the pane's centre line, the top of the drawing at
     the top: where a chain opens, and where the fit and 100% buttons return. */
  const homeRef = React.useRef(true);
  const [homeTick, setHomeTick] = React.useState(0);
  const goHome = React.useCallback(() => { homeRef.current = true; setHomeTick((n) => n + 1); }, []);
  const stepZoom = (dir) => setZoom((z) => {
    const i = ZOOM_STEPS.findIndex((v) => v >= z - 0.001);
    const next = dir > 0 ? ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, i + 1)]
      : ZOOM_STEPS[Math.max(0, (i < 0 ? ZOOM_STEPS.length : i) - 1)];
    return next ?? z;
  });
  const fitZoom = React.useCallback(() => {
    const pane = paneRef.current;
    if (!pane || !svgW) return;
    const cs = getComputedStyle(pane);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    // scale to whichever side runs out first, enlarging a small chain as well
    // as shrinking a large one, within the range the buttons can reach
    const f = Math.min((pane.clientWidth - padX) / svgW, (pane.clientHeight - padY) / svgH);
    setZoom(Math.min(2, Math.max(0.2, Math.floor(f * 100) / 100)));
    goHome();
  }, [svgW, svgH, goHome]);

  /* React attaches wheel handlers as passive, so preventDefault inside one is
     ignored and the pane scrolls under the zoom. Bind it ourselves. */
  React.useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;   // plain scrolling still scrolls
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 1 : -1);
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    return () => pane.removeEventListener("wheel", onWheel);
    /* paneRef is only attached in the main return, below an early return for
       the no-chain empty state -- so with [] this ran once, found nothing, and
       never looked again. Creating the first chain does not remount the tab,
       so ctrl+wheel stayed dead until the user switched tabs and back. */
  }, [chain]);
  /* Hovering a filter node shows what it is testing. The node can only fit
     "F1,!F3", which is enough to find the filter and not enough to read the
     chain -- and reading the chain is the whole point of the picture. */
  /* The shared tip, not a local one: this used to place itself inside the pane
     with position:absolute and no clamping at all, so a node near an edge --
     which on a wide chain is most of them -- hung the tip outside the window. */
  const { tip, show, hide: hideTip } = useNodeTip();
  const showTip = (ev, node) => {
    const rows = node.t === "branch" ? branchConditions(node.fids, doc.filters, tr, hbTargets, deviceFilters) : [];
    const outs = node.t === "out" ? outDestinations(node.ports, doc.outputs, tr) : [];
    /* The ingress and the plain-port destinations had no hover at all: the
       node shows "P4" and the name the operator gave it is elsewhere, and the
       chain's own VLAN handling is on an attribute nothing in the picture
       draws. */
    const ports = node.t === "in" ? plainPortRuns(chain?.ports, portDescs)
      : node.t === "out" ? plainPortRuns(node.ports, portDescs) : [];
    const vlan = node.t === "in" ? vlanOpText(chain?.inVlan, tr)
      : node.t === "out" ? vlanOpText(node, tr) : "";
    const kind = node.t === "in" ? tr("ch.tipIngress") : node.t === "out" ? tr("ch.tipEgress") : "";
    show(ev, { rows, outs, ports, vlan, kind,
               op: node.fidOp === "and" ? tr("crit.and") : tr("crit.or") });
  };
  const center = (n) => ({ x: n._x + shiftX + NODE_W / 2 + PAD, y: n._y + PAD });
  const svgRef = React.useRef(null);
  const sideRef = React.useRef(null);

  /* Room to move the drawing in. The pane scrolls, and a drawing smaller than
     the pane has nowhere to scroll to -- so the stage around it is padded by
     most of a pane each way, and dragging the empty canvas (below) can take
     any part of the chain to any part of the view. */
  const hasChain = !!chain;
  const [slack, setSlack] = React.useState({ x: 0, y: 0 });
  React.useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const measure = () => setSlack((cur) => {
      const x = Math.max(0, pane.clientWidth - 160), y = Math.max(0, pane.clientHeight - 160);
      return cur.x === x && cur.y === y ? cur : { x, y };
    });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(pane);
    return () => ro.disconnect();
  }, [hasChain]);
  /* Whatever changes the drawing's size -- an inserted test, a zoom step, the
     window -- its top centre (the ingress) stays where it was on screen: the
     pane is scrolled by exactly as far as that point moved. Without this an
     edit that widened the canvas slid the whole chain sideways under the
     pointer. Runs before the chosen node is brought into view, below, which
     measures the result. */
  const anchorRef = React.useRef(null);
  React.useLayoutEffect(() => { homeRef.current = true; }, [cid]);
  React.useLayoutEffect(() => {
    const pane = paneRef.current, svg = svgRef.current;
    if (!pane || !svg) { anchorRef.current = null; return; }
    const pb = pane.getBoundingClientRect(), sb = svg.getBoundingClientRect();
    const cx = sb.left - pb.left - pane.clientLeft + pane.scrollLeft + sb.width / 2;
    const top = sb.top - pb.top - pane.clientTop + pane.scrollTop;
    if (homeRef.current || !anchorRef.current) {
      pane.scrollLeft = Math.max(0, cx - pane.clientWidth / 2);
      pane.scrollTop = Math.max(0, top - 24);
      homeRef.current = false;
    } else {
      pane.scrollLeft += cx - anchorRef.current.cx;
      pane.scrollTop += top - anchorRef.current.top;
    }
    anchorRef.current = { cx, top };
  }, [cid, svgW, svgH, zoom, slack.x, slack.y, homeTick]);

  /* Dragging the empty canvas moves the drawing. Only from the canvas itself --
     a node is a click target, the editor and the zoom buttons are their own
     thing -- and only once the pointer has really moved, so a click still
     closes the editor and a drag does not. Touch is left alone: the pane
     already pans under a finger. */
  const dragRef = React.useRef(null);
  const draggedRef = React.useRef(false);
  const [panning, setPanning] = React.useState(false);
  const panDown = (e) => {
    draggedRef.current = false;
    if (e.button !== 0 || e.pointerType === "touch") return;
    if (e.target.closest(".gnode, .zoom-bar")) return;
    const pane = paneRef.current;
    dragRef.current = { x: e.clientX, y: e.clientY, left: pane.scrollLeft, top: pane.scrollTop, id: e.pointerId, moved: false };
  };
  const panMove = (e) => {
    const d = dragRef.current, pane = paneRef.current;
    if (!d || !pane) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      d.moved = true; setPanning(true); hideTip();
      try { pane.setPointerCapture(d.id); } catch { /* the drag still works while the pointer is over the pane */ }
    }
    pane.scrollLeft = d.left - dx; pane.scrollTop = d.top - dy;
  };
  const panUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.moved) { draggedRef.current = true; setPanning(false); }
  };

  /* A node chosen while partly outside the pane -- clicked at an edge, or
     the one an insert or a removal selects -- is scrolled just far enough to
     be whole, and one that already is moves nothing. The editor has a column
     of its own, so a node needs no room beside it any more: when it floated
     beside the node, a click on one half-hidden at the bottom put that node
     at the top of the pane and took the rest of the drawing out of view.
     Keyed on the choice alone: a zoom, or an edit that moves the chosen node,
     leaves the pane where the ingress anchor above put it. */
  React.useLayoutEffect(() => {
    const pane = paneRef.current, svg = svgRef.current;
    if (!sel || !pane || !svg) return;
    const c = center(sel), h = isUnset(sel) ? PH_H : NODE_H, M = 12;
    /* the svg's origin in the pane's scroll space (an svg has no offsetLeft) */
    const pb = pane.getBoundingClientRect(), sb = svg.getBoundingClientRect();
    const ox = sb.left - pb.left - pane.clientLeft + pane.scrollLeft, oy = sb.top - pb.top - pane.clientTop + pane.scrollTop;
    const nodeL = ox + (c.x - NODE_W / 2) * zoom, nodeR = ox + (c.x + NODE_W / 2) * zoom;
    const nodeT = oy + (c.y - h / 2) * zoom, nodeB = nodeT + h * zoom;
    const viewL = pane.scrollLeft, viewT = pane.scrollTop;
    const viewR = viewL + pane.clientWidth, viewB = viewT + pane.clientHeight;
    if (nodeL < viewL + M) pane.scrollLeft = nodeL - M;
    else if (nodeR > viewR - M) pane.scrollLeft = viewL + nodeR - (viewR - M);
    if (nodeT < viewT + M) pane.scrollTop = nodeT - M;
    else if (nodeB > viewB - M) pane.scrollTop = viewT + nodeB - (viewB - M);
    /* On a phone the editor is a sheet over the bottom of the screen: a node
       it would cover goes up above it, page and all. */
    const side = sideRef.current, rect = svg.querySelector(".gnode.sel rect");
    if (side && rect && getComputedStyle(side).position === "fixed") {
      const over = rect.getBoundingClientRect().bottom - (side.getBoundingClientRect().top - M);
      const page = pane.closest(".chain-layout3");
      if (over > 0 && page) page.scrollTop += over;
    }
  }, [selId]);
  const byId = Object.fromEntries(placed.map((n) => [n.id, n]));
  /* The chosen node's place in the chain, read from the ingress down: each
     test on the way and the side taken out of it. The editor sits in its own
     column, away from the node, so this is what names the node it edits;
     each step selects that node. */
  const selPath = useMemo(() => {
    if (!chain || !sel || sel.t === "in") return [];
    let found = null;
    (function walk(n, trail) {
      if (!n || found) return;
      if (n.id === sel.id) { found = trail; return; }
      if (n.t === "branch") ["match", "notmatch"].forEach((k) => walk(n[k], [...trail, { node: n, side: k }]));
    })(chain.tree, []);
    return found ?? [];
  }, [chain, sel]);
  const nodeShort = (n) => isUnset(n) ? tr("ch.unspecified")
    : n.t === "in" ? fitNodeText(compactPorts(chain.ports || ""), 14) || "?"
    : isDrop(n) ? "drop (0)"
    : n.t === "out" ? (fitNodeText(withOutPorts(n.ports), 18) || tr("ch.pickOutput"))
    : (fitNodeText(n.fids, 14) || tr("ch.pickFilter"));

  if (!chain) return (
    <div className="empty-pane">
      <div className="empty-cta">
        <p>{tr("ch.emptyTitle")}</p>
        <button className="primary" onClick={addChain}>{tr("ch.newChain")}</button>
      </div>
    </div>
  );

  return (
    <div className="chain-layout3">
      <aside className="chain-list" role="listbox" aria-label={tr("tab.chain")}>
        <div className="chain-list-head">{tr("tab.chain")}</div>
        {chains.map((c) => {
          const inAll = chainInPortsOf(c);
          return (
            <div key={c.cid}
              className={"chain-item sortable" + (c.cid === cid ? " on" : "") + (c.cid === chainOverCid && chainDragCid !== c.cid ? " drop-target" : "") + (c.cid === chainDragCid ? " dragging" : "")}
              draggable
              onDragStart={(e) => { setChainDragCid(c.cid); e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { e.preventDefault(); if (chainOverCid !== c.cid) setChainOverCid(c.cid); }}
              onDragEnd={() => { setChainDragCid(null); setChainOverCid(null); }}
              onDrop={(e) => { e.preventDefault(); if (chainDragCid != null) moveChain(chainDragCid, c.cid); setChainDragCid(null); setChainOverCid(null); }}
              onClick={() => { setActiveChain(c.cid); setSelId(null); }}
              tabIndex={0} role="option" aria-selected={c.cid === cid}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActiveChain(c.cid); setSelId(null); } }}>
              <span className="drag-handle" title={tr("ch.dragReorder")} aria-hidden="true">⠿</span>
              <span className="chain-flow"><b>{(() => {
                if (!inAll.length) return "?";
                const open = inOpen === c.cid;
                const shown = open ? inAll : inAll.slice(0, 3);
                return (<>
                  {shown.join(",")}
                  {/* the rest is a click away rather than gone, the way the
                      destination beside it has always done it */}
                  {inAll.length > shown.length && (
                    <button className="dest-more"
                      onClick={(e) => { e.stopPropagation(); setInOpen(c.cid); }}>+{inAll.length - shown.length}</button>
                  )}
                  {open && inAll.length > 3 && (
                    <button className="dest-more" onClick={(e) => { e.stopPropagation(); setInOpen(null); }}>−</button>
                  )}
                </>);
              })()}</b> <span className="arr">→</span> <span className="dest">{(() => {
                const all = chainDest(c);
                if (!all.length) return "—";
                const open = destOpen === c.cid;
                const shown = open ? all : all.slice(0, 3);
                return (<>
                  {shown.join(", ")}
                  {/* the rest is a click away rather than gone */}
                  {all.length > shown.length && (
                    <button className="dest-more"
                      onClick={(e) => { e.stopPropagation(); setDestOpen(c.cid); }}>+{all.length - shown.length}</button>
                  )}
                  {open && all.length > 3 && (
                    <button className="dest-more" onClick={(e) => { e.stopPropagation(); setDestOpen(null); }}>−</button>
                  )}
                </>);
              })()}</span></span>
              {touched?.has(c.cid) && <span className="row-changed" title={tr("chg.rowTip")} />}
            </div>
          );
        })}
        <button className="filter-add" onClick={addChain}>{tr("ch.addChain")}</button>
        {chain && <button className="filter-dup" onClick={() => dupChain(chain)}>{tr("ch.dupChain")}</button>}
        {/* including the last one: a configuration with no chains is a
            legitimate thing to build towards, and the empty state offers the
            way back. Hiding the button left the final chain undeletable. */}
        {chain && <button className="chain-del" onClick={() => delChain(cid)}>{tr("ch.deleteChain")}</button>}
      </aside>

      <div className="chain-main">
      <section className={"canvas-wrap" + (panning ? " panning" : "")} ref={paneRef}
        onClick={() => { if (draggedRef.current) { draggedRef.current = false; return; } setSelId(null); }}
        onPointerDown={panDown} onPointerMove={panMove} onPointerUp={panUp} onPointerCancel={panUp}>
        <div className="zoom-bar" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => stepZoom(-1)} disabled={zoom <= ZOOM_STEPS[0]}
            title={tr("ch.zoomOut")} aria-label={tr("ch.zoomOut")}>−</button>
          <button className="zoom-pct" onClick={() => { setZoom(1); goHome(); }} title={tr("ch.zoomReset")}>
            {Math.round(zoom * 100)}%</button>
          <button onClick={() => stepZoom(1)} disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
            title={tr("ch.zoomIn")} aria-label={tr("ch.zoomIn")}>+</button>
          <button className="zoom-fit" onClick={fitZoom} title={tr("ch.zoomFitTip")}>{tr("ch.zoomFit")}</button>
        </div>
        <div className="canvas-stage" style={{ padding: `${slack.y}px ${slack.x}px` }}>
        <svg ref={svgRef} width={svgW * zoom} height={svgH * zoom} viewBox={`0 0 ${svgW} ${svgH}`} className="canvas">
          <defs>
            <marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#3a5064" /></marker>
            <marker id="ard" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#3a4654" /></marker>
          </defs>
          {edges.map((e) => {
            const a = byId[e.from], b = byId[e.to]; if (!a || !b) return null;
            const tu = isUnset(b); const p1 = center(a), p2 = center(b);
            const y1 = p1.y + NODE_H / 2, y2 = p2.y - (tu ? PH_H : NODE_H) / 2, midY = (y1 + y2) / 2;
            const path = `M ${p1.x} ${y1} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${y2}`;
            const base = e.kind === "match" ? "match" : e.kind === "notmatch" ? "notmatch" : "flow";
            const label = e.kind === "match" || e.kind === "notmatch" ? sideWord(e.kind) : null;
            return <g key={e.from + ">" + e.to}>
              <path d={path} className={"edge " + base + (tu ? " toUnset" : "")} markerEnd={tu ? "url(#ard)" : "url(#ar)"} />
              {label && <text x={(p1.x + p2.x) / 2} y={midY - 4} className={"edge-label " + base + (tu ? " dim" : "")} textAnchor="middle">{label}</text>}
            </g>;
          })}
          {placed.map((n) => {
            const c = center(n), isSel = n.id === selId;
            if (isUnset(n)) {
              const x = c.x - NODE_W / 2, y = c.y - PH_H / 2;
              return <g key={n.id} className={"gnode unset" + (isSel ? " sel" : "")} onClick={(ev) => { ev.stopPropagation(); setSelId(n.id); }}>
                <rect x={x} y={y} width={NODE_W} height={PH_H} rx="8" />
                <text x={c.x} y={c.y - 3} className="n-kind dim">{tr("ch.capUnspecified")}</text>
                <text x={c.x} y={c.y + 11} className="n-default">{tr("ch.capDeviceDefault")}</text>
              </g>;
            }
            const x = c.x - NODE_W / 2, y = c.y - NODE_H / 2, drop = isDrop(n), bad = problemIds.has(n.id);
            /* A test with no filter yet, or an output with nowhere to go -- what
               inserting a test or routing a side leaves -- says what it is
               waiting for in its own main line, in a dashed outline, rather
               than a "!" in the corner of an otherwise blank box. */
            const todo = n.t === "branch" ? !String(n.fids ?? "").trim()
              : n.t === "out" && !String(n.ports ?? "").trim();
            return <g key={n.id} className={`gnode ${n.t}${drop ? " drop" : ""}${bad && !todo ? " bad" : ""}${todo ? " todo" : ""}${isSel ? " sel" : ""}`}
              onClick={(ev) => { ev.stopPropagation(); setSelId(n.id); }}
              onMouseEnter={(ev) => showTip(ev, n)}
              onMouseLeave={hideTip}>
              <rect x={x} y={y} width={NODE_W} height={NODE_H} rx="9" />
              {bad && !todo && <text x={x + NODE_W - 13} y={y + 16} className="n-warn">!</text>}
              {n.t === "in" && <><text x={c.x} y={c.y - 5} className="n-kind">{tr("ch.capIngress")}</text><text x={c.x} y={c.y + 12} className="n-main"><title>{n.ports}</title>{fitNodeText(n.ports, NODE_CHARS)}</text></>}

              {n.t === "branch" && (() => { const full = String(n.fidAlt || "").trim() || branchAlt(n.fids, n.fidOp); return <><text x={c.x} y={c.y - 5} className={full ? "n-alt" : "n-kind"}>{full && <title>{full}</title>}{capAlt(full) || tr("ch.capFilter")}</text>{todo
                ? <text x={c.x} y={c.y + 11} className="n-todo">{tr("ch.pickFilter")}</text>
                : <text x={c.x} y={c.y + 12} className="n-main"><title>{n.fids}</title>{fitNodeText(n.fids, NODE_CHARS)}</text>}</>; })()}
              {n.t === "out" && <><text x={c.x} y={c.y - 5} className="n-kind">{drop ? tr("ch.capDiscard") : (n.mode === "loadBalance" ? tr("ch.capBalance") : tr("ch.capOutput"))}</text>{todo
                ? <text x={c.x} y={c.y + 11} className="n-todo">{tr("ch.pickOutput")}</text>
                : <text x={c.x} y={c.y + 12} className="n-main"><title>{drop ? "drop (0)" : withOutPorts(n.ports)}</title>{drop ? "drop (0)" : fitNodeText(withOutPorts(n.ports), NODE_CHARS)}</text>}</>}
            </g>;
          })}
        </svg>
        </div>
        <NodeTip tip={tip} />
      </section>
      </div>

      {/* The editor for the chosen node, in a column of its own at the right.
          It floated beside the node for a while (2.246.0-2.255.0), and covered
          the node's neighbours on most clicks -- the next node to edit, more
          often than not -- and moved two hundred pixels with every click.
          Here it stays put and the canvas keeps its width whatever is chosen;
          the path under its heading says which node it is editing. With
          nothing chosen it lists the filters the chain refers to. */}
      <aside className={"chain-side" + (sel ? " editing" : "")} ref={sideRef} aria-label={tr("ch.editorLabel")}
        onKeyDown={(e) => { if (e.key === "Escape" && sel) { e.stopPropagation(); setSelId(null); } }}>
        {sel ? (
          <div className="inspector">
            <div className="insp-head"><span>{isUnset(sel) ? tr("ch.unspecified") : sel.t === "in" ? tr("ch.ingress") : sel.t === "branch" ? tr("ch.filter") : isDrop(sel) ? tr("ch.discard") : tr("ch.output")}</span>
              <button className="side-close" onClick={() => setSelId(null)} title={tr("cap.liveClose")} aria-label={tr("cap.liveClose")}>×</button></div>
            {sel.t !== "in" && (
              <ol className="node-path" aria-label={tr("ch.pathLabel")}>
                <li><button className="path-step" onClick={() => setSelId("__in__")}>{tr("ch.ingress")} {nodeShort({ t: "in" })}</button></li>
                {selPath.map(({ node, side }) => <li key={node.id}>
                  <button className="path-step" onClick={() => setSelId(node.id)}>{nodeShort(node)}</button>
                  <span className={"path-side " + side}>{sideWord(side)}</span></li>)}
                <li className="path-here" aria-current="true"><span>{nodeShort(sel)}</span></li>
              </ol>
            )}
            {/* portChoices: a port turned off after this chain was written is
                still listed, so it can be seen and removed. */}
            {sel && sel.t === "in" && <>
              <CheckAccordion
                label={tr("ch.ingressPorts")}
                t={t}
                items={portChoices(portOptions, chain.ports).map((p) => ({ id: p, b: p, sub: portDescs[p] ?? "", on: listHas(chain.ports, p) }))}
                onToggle={(p) => toggleInPort(p)}
                onAll={(on) => setAllInPorts(portOptions, on)}
                onSetOne={(p) => setOneInPort(portOptions, p)}
                emptyNote={!portsFromDevice ? tr("ch.defaultPorts") : null} />
              <CollapseSection t={tr} label={tr("ch.advancedOp")} active={!!chain.inVlan?.vlantype}>
                <label className="fld2"><span>{tr("ch.vlanOp")}</span>
                  <select value={chain.inVlan?.vlantype ?? ""} onChange={(e) => setInVlan({ vlantype: e.target.value || undefined })}>
                    <option value="">none</option><option value="tagging">tagging</option><option value="stripping">stripping</option>
                  </select><em>optional — tag or strip VLAN at ingress</em></label>
                {chain.inVlan?.vlantype === "tagging" && <label className="fld2"><span>{tr("ch.vlanId")}</span>
                  <input value={chain.inVlan?.vlanid ?? ""} onChange={(e) => setInVlan({ vlanid: e.target.value })} placeholder="100" /></label>}
              </CollapseSection>
              {/* the chain's own XML comment lives with its ingress, the chain's
                  only node that is the chain itself rather than a step of it */}
              <div className="filter-meta chain-comment">
                <XmlCommentField key={"c" + cid} t={tr} value={chain._comment} onChange={setChainComment} />
              </div>
            </>}
            {sel && isUnset(sel) && <><p className="insp-note">{tr("ch.unsetNote")}</p>
              <button className="primary" onClick={() => restoreSide(sel.id)}>{tr("ch.routeExplicitly")}</button></>}
            {sel && sel.t === "branch" && <>
              {/* This step's own note, the <fid>'s alt (2.335.0; the user: 目前<fid>沒有
                  地方可以填寫alt 是否建議放在鏈結裡面的篩選卡片裡面 -> 開始做): the same
                  filter means different things in different chains, so the note
                  belongs to the step, not the filter. The canvas node and the
                  Overview's rules table show it. */}
              <div className="filter-meta step-note">
                <label className="ml" title={tr("ch.stepNoteTip")}><span>{tr("ch.stepNote")}</span>
                  <input value={sel.fidAlt || ""} placeholder={tr("ch.stepNotePh")} maxLength={120}
                    onChange={(e) => { const v = e.target.value; mutate(sel.id, (n) => ({ ...n, fidAlt: v })); }} />
                </label>
              </div>
              {/* No free-text fids: every value it could hold is a filter that is
                  either defined or a reference to nothing, and "!" is a control,
                  not something to spell. The chosen value reads off the picker. */}
              <CheckAccordion
                label={tr("ch.definedFilters")}
                t={t} joiner={sel.fidOp} onJoiner={(v) => mutate(sel.id, (n) => ({ ...n, fidOp: v }))}
                items={[...doc.filters.map((f) => ({ id: "F" + f.id, b: "F" + f.id, sub: f.name || tr("flt.unnamed"), edit: true,
                  on: fidsHas(sel.fids, "F" + f.id), neg: fidsNegated(sel.fids, "F" + f.id) })),
                  /* the device's own, after this document's: chosen like any other,
                     though nothing here can say what they match */
                  ...extraFilters.map((d) => ({ id: "F" + d.id, b: "F" + d.id, dev: true,
                    sub: d.refs ? tr("ch.devPickSub").replace("{n}", d.refs.toLocaleString()) : tr("ch.devPickSubNone"),
                    on: fidsHas(sel.fids, "F" + d.id), neg: fidsNegated(sel.fids, "F" + d.id) }))]}
                onToggle={(fid) => toggleFid(sel.id, sel.fids, fid)}
                onNegate={(fid) => negateFid(sel.id, sel.fids, fid)}
                onAll={(on) => setAllFids(sel.id, sel.fids, pickFids, on)}
                onSetOne={(fid) => setOneFid(sel.id, sel.fids, pickFids, fid)}
                onOpen={setFilterRoot ? (fid) => setFidEdit(Number(String(fid).replace(/^F/, ""))) : undefined}
                emptyNote={tr("ch.noFiltersDefined")} />
              <div className="add-filter-group">
                <span className="add-filter-label">{tr("ch.insertKeepTest")}</span>
                <div className="add-filter-btns">
                  <button className="primary" onClick={() => insertFilterAbove(sel.id, "match")}>{tr("ch.filterToMatch")}</button>
                  <button className="primary" onClick={() => insertFilterAbove(sel.id, "notmatch")}>{tr("ch.filterToNotmatch")}</button>
                </div>
              </div>
              <div className="add-filter-group">
                <span className="add-filter-label">{tr("ch.removeKeep")}</span>
                <div className="add-filter-btns">
                  <button className="danger" onClick={() => removeTest(sel.id, "match")}>
                    {tr("ch.keepMatch").replace("{what}", sideSummary(sel.match))}</button>
                  <button className="danger" onClick={() => removeTest(sel.id, "notmatch")}>
                    {tr("ch.keepNotmatch").replace("{what}", sideSummary(sel.notmatch))}</button>
                </div>
                <span className="add-filter-note">{tr("ch.removeKeepNote")}</span>
              </div>
            </>}
            {sel && sel.t === "out" && <>
              {/* One list: the device's ports, the outputs this document defines,
                  and the one value that is neither -- 0 discards. It stands
                  alone, so choosing it clears the rest and choosing a port
                  clears it. */}
              {isDrop(sel) && <p className="insp-note">{tr("ch.dropNote")}</p>}
              <>
                {/* Same for an out: a port it already names stays listed even
                    after the device turns that port off. */}
                <CheckAccordion
                  label={tr("ch.outputPorts")}
                  t={t}
                  items={[...outChoices,
                          ...portChoices([], sel.ports).filter((p2) => !outChoices.some((c) => c.id === p2))
                            .map((p2) => ({ id: p2, sub: portDescs[p2] ?? "" }))]
                    .map((c) => ({ id: c.id, b: c.label ?? c.id, sub: c.sub, edit: c.edit, on: listHas(sel.ports, c.id) }))}
                  onToggle={(p2) => toggleOutChoice(sel.id, sel.ports, p2)}
                  onOpen={(oid) => setOidEdit(Number(String(oid).replace(/^O/, "")))}
                  onAll={(on) => setAllOutPorts(sel.id, sel.ports, outChoices.filter((c) => !c.solo).map((c) => c.id), on)}
                  onSetOne={(p2) => setOneOutPort(sel.id, sel.ports, outChoices.map((c) => c.id), p2)}
                  joiner={sel.mode} onJoiner={(v) => mutate(sel.id, (n) => ({ ...n, mode: v }))}
                  joinerLabel={tr("ch.mode")}
                  joinerOptions={[{ v: "duplicate", l: tr("ch.modeDuplicate") }, { v: "loadBalance", l: tr("ch.modeBalance") }]}
                  prefix={sel.mode === "loadBalance" ? tr("ch.modeBalanceTo") : tr("ch.modeDuplicateTo")}
                  extra={sel.mode === "loadBalance" && (
                    <label className="acc-join">{tr("ch.balanceBy")}
                      <select value={sel.lb} onChange={(e) => mutate(sel.id, (n) => ({ ...n, lb: e.target.value }))}>
                        {["session", "5thash", "rr", "sip", "dip"].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </label>
                  )}
                  emptyNote={!portsFromDevice ? tr("ch.portsDefaultNote") : null} />
                <CollapseSection t={tr} label={tr("ch.advancedOp")} active={!!sel.vlantype}>
                  <label className="fld2"><span>{tr("ch.vlanOp")}</span>
                    <select value={sel.vlantype ?? ""} onChange={(e) => mutate(sel.id, (n) => ({ ...n, vlantype: e.target.value || undefined }))}>
                      <option value="">none</option><option value="tagging">tagging</option><option value="stripping">stripping</option>
                    </select><em>optional — tag or strip VLAN on egress</em></label>
                  {sel.vlantype === "tagging" && <label className="fld2"><span>{tr("ch.vlanId")}</span>
                    <input value={sel.vlanid ?? ""} onChange={(e) => mutate(sel.id, (n) => ({ ...n, vlanid: e.target.value }))} placeholder="100" /></label>}
                </CollapseSection>
                <div className="add-filter-group">
                  <span className="add-filter-label">{tr("ch.insertKeepOutput")}</span>
                  <div className="add-filter-btns">
                    <button className="primary" onClick={() => insertFilterAbove(sel.id, "match")}>{tr("ch.filterToMatch")}</button>
                    <button className="primary" onClick={() => insertFilterAbove(sel.id, "notmatch")}>{tr("ch.filterToNotmatch")}</button>
                  </div>
                </div>
              </>
              {selOwner && <button className="danger" onClick={() => requestRemove(sel.id)}>{tr("ch.removeBranch").replace("{side}", sideWord(selOwner.side))}</button>}
            </>}
          </div>
        ) : (
          <div className="inspector side-overview">
            <p className="side-hint">{tr("ch.selectNode")}</p>
            {/* what this chain refers to: the filters it names and whether
                each is defined here, on the device only, or nowhere */}
            {refs.length > 0 && (
              <div className="refs">
                <div className="refs-head"><span>{tr("ch.filtersReferenced")}</span><span className="refs-count">{refs.length}</span></div>
                {refs.map((r) => <div key={r.id} className={"ref-row " + (r.defined ? "here" : r.onDevice ? "device" : "missing")}>
                  <span className="ref-dot" /><code className="ref-id">{r.id}</code>
                  <span className="ref-name">{knownNames[r.id] || ""}</span>
                  <span className="ref-where">{r.defined ? tr("ch.definedHere") : r.onDevice ? tr("ch.onDevice") : tr("ch.notDefined")}</span>
                </div>)}
                {refs.some((r) => r.onDevice) && <p className="refs-note">{tr("ch.deviceNote")}</p>}
                {refs.some((r) => !r.defined && !r.onDevice) && <p className="refs-note bad">{tr("ch.missingNote")}</p>}
              </div>
            )}
          </div>
        )}
      </aside>

      {confirm && <div className="modal-scrim" onClick={() => setConfirm(null)}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">{fill(tr("ch.rmTitle"), { side: sideWord(confirm.side), fids: confirm.fids })}</div>
          <p className="modal-body">{tr("ch.rmBody")}</p>
          {confirm.blockUnset
            ? <div className="rule-note">{fill(tr("ch.rmOnlySide"), { side: sideWord(confirm.otherSide) })}</div>
            : <button className="opt" onClick={() => resolveRemove("unset")}><span className="opt-name">{tr("ch.rmUnset")}</span><span className="opt-desc">{tr("ch.rmUnsetDesc")}</span></button>}
          <button className="opt drop" onClick={() => resolveRemove("drop")}><span className="opt-name">{tr("ch.rmDrop")}</span><span className="opt-desc">{tr("ch.rmDropDesc")}</span></button>
          <button className="opt-cancel" onClick={() => setConfirm(null)}>{tr("common.cancel")}</button>
        </div>
      </div>}

      {/* the editor of a filter this chain references -- the Filters page's own
          card, shared -- over the chain: a change here is a change to the filter */}
      {fidEdit != null && (() => {
        const ef = doc.filters.find((x) => x.id === fidEdit);
        if (!ef) return null;
        return (
          <div className="modal-scrim" onClick={() => setFidEdit(null)}>
            <div className="modal modal-filter" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div className="modal-title">{fill(tr("ch.fidEditTitle"), { id: ef.id })}</div>
                <button className="copy-btn" onClick={() => setFidEdit(null)}>{tr("common.close")}</button>
              </div>
              <p className="modal-note">{tr("ch.fidEditNote")}</p>
              <FilterEditorCard doc={doc} setDoc={setDoc} f={ef} setFilterRoot={setFilterRoot} hbTargets={hbTargets}
                portOptions={portOptions} mgmtPorts={mgmtPorts} portDescs={portDescs} lang={lang} t={tr}
                onIdChange={(nid) => setFidEdit(nid)} />
            </div>
          </div>
        );
      })()}
      {/* the same for an output the chain sends to: the Outputs page's card, over the chain */}
      {oidEdit != null && (() => {
        const eo = (doc.outputs ?? []).find((x) => x.id === oidEdit);
        if (!eo) return null;
        return (
          <div className="modal-scrim" onClick={() => setOidEdit(null)}>
            <div className="modal modal-filter" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div className="modal-title">{fill(tr("ch.oidEditTitle"), { id: eo.id })}</div>
                <button className="copy-btn" onClick={() => setOidEdit(null)}>{tr("common.close")}</button>
              </div>
              <p className="modal-note">{tr("ch.oidEditNote")}</p>
              <OutputEditorCard doc={doc} setDoc={setDoc} o={eo} portOptions={outputPortOptions ?? portOptions} portDescs={portDescs} t={tr}
                onIdChange={(nid) => setOidEdit(nid)} />
            </div>
          </div>
        );
      })()}

      {chipConfirm && <div className="modal-scrim" onClick={() => setChipConfirm(null)}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">{tr(chipConfirm.field === "fids" ? "ch.repTitleF" : "ch.repTitleO")}</div>
          <p className="modal-body">{fill(tr("ch.repBody"), { from: chipConfirm.from, to: chipConfirm.to })}</p>
          <button className="opt" onClick={resolveChip}><span className="opt-name">{fill(tr("ch.repGo"), { to: chipConfirm.to })}</span><span className="opt-desc">{tr("ch.repDesc")}</span></button>
          <button className="opt-cancel" onClick={() => setChipConfirm(null)}>{tr("common.cancel")}</button>
        </div>
      </div>}
    </div>
  );
}


/* The device serves the schema it was built with at /data/run.xsd, so a config
   can be checked against the same firmware it is going to. Fetched once and
   remembered; if it cannot be had -- an older image, or the tool opened away
   from a device -- the editors fall back to their own checks rather than
   refusing everything. */
let _runSchema;                  // undefined = not tried, null = unavailable
let _runSchemaPending = null;
async function loadRunSchema() {
  if (_runSchema !== undefined) return _runSchema;
  if (!_runSchemaPending) {
    _runSchemaPending = (async () => {
      try {
        const res = await fetch("/data/run.xsd", { credentials: "include" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        _runSchema = parseXsd(await res.text());
      } catch {
        _runSchema = null;
      }
      return _runSchema;
    })();
  }
  return _runSchemaPending;
}

/* Poll /grism/task/get_status once a second until the device reports it has
   finished applying. Shared by the run.xml submit and the extra-files pane so
   both hold the screen the same way and neither can spin forever. Resolves to
   a warning to show the user, or "" when it completed cleanly. */


/* ============================================================
   Saved configurations

   Snapshots of run.xml kept on the device. Sits under the Export pane beside
   the other-files strip: save what is on screen, bring an earlier one back
   into the editor, retitle it, or drop it.

   Loading one replaces the whole working configuration, so it goes through a
   confirmation the same way submitting does.
   ============================================================ */
/* Opened from the Export command row, as a card over the page rather than an
   inline section: the list, its rename fields and its confirmations are a task
   of their own, and unfolding them in the middle of the XML pushed everything
   else around. The caller owns "open". */
function SavedConfigs({ runXml, onLoadXml, lang, open, onClose, t, inline = false }) {
  const tr = t || ((k) => k);
  const [files, setFiles] = useState(null);
  const [listErr, setListErr] = useState(false);
  const [state, setState] = useState({ kind: "idle", msg: "" });
  const [saving, setSaving] = useState(null);      // description being typed for a new save
  const [renaming, setRenaming] = useState(null);  // { name, description }
  const [confirmDel, setConfirmDel] = useState(null);
  const [confirmLoad, setConfirmLoad] = useState(null);

  const fetchList = async () => {
    const res = await fetch("/grism/task/get_save_xml_list", { credentials: "include" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    // the pre-submit snapshots share this directory but are not saves the user
    // made, and are listed on their own in the Export tab
    return userSaves(savedConfigsFrom(await res.json()));
  };
  const load = useCallback(async () => {
    try { setFiles(await fetchList()); setListErr(false); }
    catch { setFiles([]); setListErr(true); }
  }, []);
  useEffect(() => { if (open && files === null) load(); }, [open, files, load]);

  const post = async (path, fields) => {
    const body = new URLSearchParams();
    Object.entries(fields).forEach(([k, v]) => body.set(k, v));
    const res = await fetch("/grism/task/" + path, {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
  };

  const doSave = async (description) => {
    setState({ kind: "sending", msg: "" });
    try {
      const name = buildSaveXmlName({
        description,
        slot: nextSaveSlot(files ?? []),
        timestamp: Date.now(),
        size: new TextEncoder().encode(runXml).length,
      });
      await post("save_xml", { name, data: runXml, description });
      setSaving(null);
      await load();
      setState({ kind: "ok", msg: tr("sv.saved") });
      setTimeout(() => setState({ kind: "idle", msg: "" }), 2500);
    } catch (e) { setState({ kind: "err", msg: tr("sv.saveFailed") + ": " + (e.message || e) }); }
  };

  const doRename = async (name, description) => {
    setState({ kind: "sending", msg: "" });
    try {
      await post("set_xml_description", { name, description });
      setRenaming(null);
      await load();
      setState({ kind: "ok", msg: tr("sv.renamed") });
      setTimeout(() => setState({ kind: "idle", msg: "" }), 2500);
    } catch { setState({ kind: "err", msg: tr("sv.renameFailed") }); }
  };

  const doDelete = async (name) => {
    setConfirmDel(null);
    setState({ kind: "sending", msg: "" });
    try {
      await post("del_xml", { name });
      await load();
      setState({ kind: "ok", msg: tr("sv.deleted") });
      setTimeout(() => setState({ kind: "idle", msg: "" }), 2500);
    } catch { setState({ kind: "err", msg: tr("sv.deleteFailed") }); }
  };

  const doLoad = async (name) => {
    setConfirmLoad(null);
    setState({ kind: "sending", msg: "" });
    try {
      const body = new URLSearchParams(); body.set("name", name);
      const res = await fetch("/grism/task/get_save_xml", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const xml = await res.text();
      if (!xml.trim()) throw new Error(tr("sv.empty"));
      onLoadXml(xml);                              // throws if it will not parse
      setState({ kind: "ok", msg: tr("sv.loaded") });
      setTimeout(() => setState({ kind: "idle", msg: "" }), 2500);
    } catch (e) { setState({ kind: "err", msg: tr("sv.loadFailed") + ": " + (e.message || e) }); }
  };

  if (!open) return null;
  /* Opened in place rather than over the page: it belongs to the panel beside
     the configuration it saves, and a dialog for it meant covering that
     configuration to look at the list of copies of it. */
  const Shell = inline
    ? ({ children }) => <div className="saved-inline">{children}</div>
    : ({ children }) => (
      <div className="modal-scrim saved-scrim" onClick={onClose}>
        <section className="saved-modal" onClick={(e) => e.stopPropagation()}>
          <div className="saved-head">
            <span className="saved-title">{tr("sv.title")}
              {files && files.length > 0 && <span className="xf-count">{files.length}</span>}</span>
            <button className="tmpl-close" onClick={onClose} aria-label={tr("xf.cancel")}>✕</button>
          </div>
          {children}
        </section>
      </div>
    );
  return (
    <Shell>
      {true && (
        <div className="xf-body">
          <p className="xf-note">{tr("sv.note")}</p>
          {listErr && <p className="submit-note err">{tr("sv.listFailed")}</p>}
          {files !== null && files.length === 0 && !listErr && <p className="xf-empty">{tr("sv.none")}</p>}
          {files !== null && files.length > 0 && (
            <ul className="xf-list sv-list">
              {files.map((f) => (
                <li key={f.name}>
                  {renaming?.name === f.name
                    ? <>
                        <input className="sv-desc-input" value={renaming.description} autoFocus
                          placeholder={tr("sv.describePlaceholder")}
                          onChange={(e) => setRenaming({ ...renaming, description: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Enter") doRename(f.name, renaming.description); }} />
                        <button className="copy-btn" onClick={() => doRename(f.name, renaming.description)}>{tr("sv.save")}</button>
                        <button className="copy-btn" onClick={() => setRenaming(null)}>{tr("xf.cancel")}</button>
                      </>
                    : <>
                        <span className="sv-desc" title={f.name}>
                          {f.description || <em className="sv-nodesc">{tr("sv.noDescription")}</em>}
                        </span>
                        <span className="xf-size">
                          {f.size === null ? "" : formatFileSize(f.size)}
                          {f.mtime ? " · " + formatSavedTime(f.mtime, lang) : ""}
                        </span>
                        <button className="copy-btn" onClick={() => setConfirmLoad(f)}>{tr("sv.load")}</button>
                        <button className="copy-btn" onClick={() => setRenaming({ name: f.name, description: f.description })}>{tr("sv.describe")}</button>
                        <button className="copy-btn xf-del" onClick={() => setConfirmDel(f)}>{tr("xf.delete")}</button>
                      </>}
                </li>
              ))}
            </ul>
          )}

          {saving === null
            ? <button className="xf-add" onClick={() => setSaving("")}>{tr("sv.saveCurrent")}</button>
            : (
              <div className="xf-new">
                <label>{tr("sv.description")}
                  <input className="sv-desc-input" value={saving} autoFocus placeholder={tr("sv.describePlaceholder")}
                    onChange={(e) => setSaving(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") doSave(saving); }} />
                </label>
                <button className="copy-btn" disabled={state.kind === "sending"} onClick={() => doSave(saving)}>{tr("sv.save")}</button>
                <button className="copy-btn" onClick={() => setSaving(null)}>{tr("xf.cancel")}</button>
              </div>
            )}

          {state.kind === "err" && <p className="submit-note err">{state.msg}</p>}
          {state.kind === "ok" && <p className="submit-note ok">{state.msg}</p>}

          {confirmDel && (
            <div className="modal-scrim" onClick={() => setConfirmDel(null)}>
              <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
                <div className="modal-title">{tr("sv.deleteTitle")}</div>
                <p className="modal-body">{confirmDel.description || confirmDel.name} — {tr("sv.deleteBody")}</p>
                <button className="opt drop" onClick={() => doDelete(confirmDel.name)}>
                  <span className="opt-name">{tr("xf.deleteConfirm")}</span>
                  <span className="opt-desc">{tr("sv.deleteBody")}</span>
                </button>
                <button className="opt-cancel" onClick={() => setConfirmDel(null)}>{tr("xf.cancel")}</button>
              </div>
            </div>
          )}
          {confirmLoad && (
            <div className="modal-scrim" onClick={() => setConfirmLoad(null)}>
              <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
                <div className="modal-title">{tr("sv.loadTitle")}</div>
                <p className="modal-body">{confirmLoad.description || confirmLoad.name} — {tr("sv.loadBody")}</p>
                <button className="opt drop" onClick={() => doLoad(confirmLoad.name)}>
                  <span className="opt-name">{tr("sv.loadConfirm")}</span>
                  <span className="opt-desc">{tr("sv.loadBody")}</span>
                </button>
                <button className="opt-cancel" onClick={() => setConfirmLoad(null)}>{tr("xf.cancel")}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

/* ============================================================
   Search the open file (2.376.0)

   The user: 封包處理內新增搜尋功能 例如我想知道 鏈結 有哪幾個地方有P1輸出 或是
   篩選器哪裡有出現ip 192.168.1.19等. searchDoc() in grism-core decides how the
   query compares (a port or an id token for token, an address with the
   networks holding it, else text); this lists what it found by kind, each
   item with the places in it, and a click goes there. Ctrl+K opens it on any
   pipeline tab; ↑ ↓ and Enter pick an item.
   ============================================================ */
function SearchPanel({ doc, query, setQuery, t, file, others = [], onClose, onGo }) {
  const [q, setQ] = useState(query);
  const [sel, setSel] = useState(0);
  const deb = useRef(null);
  useEffect(() => { clearTimeout(deb.current); deb.current = setTimeout(() => setQuery(q), 150); return () => clearTimeout(deb.current); }, [q]);
  const results = useMemo(() => searchDoc(doc, query, t, others), [doc, query, t, others]);
  useEffect(() => { setSel(0); }, [query]);
  const total = results.reduce((n, r) => n + r.hits.length, 0);
  const KIND_LABEL = { chain: t("tab.chain"), filter: t("tab.filters"), output: t("tab.outputs"), input: t("tab.inputs"), action: t("tab.actions") };
  const listRef = useRef(null);
  useEffect(() => { listRef.current?.querySelector(".srch-item.sel")?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && results[sel]) { e.preventDefault(); onGo(results[sel].scope); }
  };
  let lastKind = null;
  return (
    // Esc arrives as a click made by the page's own handler for every window (detail 0); a press of the mouse closes at once
    <div className="modal-scrim srch-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && e.detail === 0) onClose(); }}>
      <div className="srch-panel" role="dialog" aria-label={t("srch.btn")}>
        <div className="srch-head">
          <span className="srch-icon" aria-hidden="true">⌕</span>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={t("srch.ph")} aria-label={t("srch.btn")} />
          <button className="srch-close" onClick={onClose} aria-label={t("common.close")}>✕</button>
        </div>
        <div className="srch-sub">{query.trim()
          ? (results.length ? t("srch.found").replace("{n}", String(total)).replace("{m}", String(results.length)).replace("{file}", file) : t("srch.none").replace("{file}", file))
          : t("srch.hint").replace("{file}", file)}</div>
        <div className="srch-list" ref={listRef}>
          {results.map((r, i) => {
            const head = r.kind !== lastKind ? (lastKind = r.kind, (
              <div className="srch-kind" key={"k-" + r.kind}>{KIND_LABEL[r.kind]} <span className="srch-n">{results.filter((x) => x.kind === r.kind).length}</span></div>)) : null;
            return (
              <React.Fragment key={r.scope}>
                {head}
                <button className={"srch-item" + (i === sel ? " sel" : "")} onMouseEnter={() => setSel(i)} onClick={() => onGo(r.scope)}>
                  <span className="srch-title">{r.title}</span>
                  <span className="srch-hits">{r.hits.slice(0, 8).map((h, j) => (
                    <span key={j} className="srch-hit">
                      <span className={"srch-how " + h.how}>{t("srch.how." + h.how)}</span>
                      <span className="srch-hit-text">{h.text}</span>
                    </span>))}
                    {r.hits.length > 8 && <span className="srch-more">{t("srch.more").replace("{n}", String(r.hits.length - 8))}</span>}
                  </span>
                </button>
              </React.Fragment>);
          })}
        </div>
      </div>
    </div>);
}

/* ============================================================
   The device's run files: new, upload, delete (2.374.0)

   The Export tab's 其他設定檔 strip is gone (the user: 這樣其他設定檔那邊好像
   可以拿掉 把新增檔案跟上傳檔案放到載入裝置設定的下拉選單裡面): a list file
   opens in the editor itself since 2.368.0, and a filter of another file is
   seen from the one open since 2.373.0, so what the strip still did moved
   into the ▾ beside 載入裝置設定 -- each file's download and delete on its
   row, 新增檔案 and 上傳檔案 under the list. This holds what those start:
   the upload's staging (the name it goes in under, a replace said so), its
   progress and the wait for the device, and the delete's confirm.
   ============================================================ */
function RunFileOps({ op, setOp, files, docFile, t, lang, onChanged, onDeletedOpen, onUploadedOpen }) {
  const tr = t || ((k) => k);
  const [state, setState] = useState({ kind: "idle", msg: "" });
  const [apply, setApply] = useState({ active: false, msg: "" });
  const [prog, setProg] = useState(null);        // { sent, total, writing, t0 } while a file goes up
  const upXhr = useRef(null);
  useEffect(() => () => upXhr.current?.abort(), []);
  useEffect(() => { setState({ kind: "idle", msg: "" }); }, [op?.kind, op?.name]);
  const taken = (files ?? []).filter((f) => !isMainRunFile(f.name)).map((f) => f.name);
  const close = () => { if (!prog && state.kind !== "sending" && state.kind !== "wait") setOp(null); };

  const fetchList = async () => {
    const res = await fetch("/grism/task/get_running_filelist", { credentials: "include" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return extraRunFilesFrom(await res.json());
  };
  /* submitxml writes the file to ftproot and the watcher moves it a moment
     later -- and a list loaded live never sets loading -- so the list is read
     until the file shows with the size it was sent with. */
  const untilPresent = async (name, size, tries = 60) => {
    for (let i = 0; i < tries; i++) {
      try { if ((await fetchList()).some((f) => f.name === name && (size === null || f.size === null || f.size === size))) return true; }
      catch { /* keep trying */ }
      await new Promise((r) => setTimeout(r, 600));
    }
    return false;
  };

  const deleteFile = async (name) => {
    setState({ kind: "sending", msg: "" });
    try {
      const res = await fetch("/grism/task/del_running?name=" + encodeURIComponent(name), { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setOp(null);
      await onChanged?.();
      if (name === docFile) onDeletedOpen?.();
    } catch {
      setState({ kind: "err", msg: tr("xf.deleteFailed") });
    }
  };

  const sendUpload = async () => {
    const { file: f, name } = op;
    setState({ kind: "sending", msg: "" });
    try {
      // the device's own word on whether it streams a submit; an older pywww
      // answers 200 to the streamed call without writing anything
      let canStream = false;
      try {
        const r = await fetch("/grism/task/get_capabilities", { credentials: "include" });
        if (r.ok) canStream = "submit_file" in ((await r.json())?.agent ?? {});
      } catch { /* no capabilities: the form way, if the file is small enough */ }
      const way = runFileUploadWay(f.size, canStream);
      if (way.problem) throw new Error(tr(way.problem).replace("{max}", formatFileSize(16 * 1024 * 1024)));
      const text = way.way === "form" ? await f.text() : null;
      const t0 = Date.now();
      setProg({ sent: 0, total: f.size, writing: false, t0 });
      const res = await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        upXhr.current = x;
        x.open("POST", "/grism/task/submitxml" + (way.way === "stream" ? "?" + new URLSearchParams({ filename: name }) : ""));
        x.withCredentials = true;
        x.upload.onprogress = (e) => setProg({ sent: Math.min(e.loaded, f.size), total: f.size, writing: e.loaded >= e.total, t0 });
        x.onload = () => resolve(x);
        x.onerror = () => reject(new Error(tr("in.upNetErr")));
        x.onabort = () => reject(new Error(tr("in.upCancelled")));
        if (way.way === "stream") {
          const fd = new FormData();
          fd.append("file", f, name);
          x.send(fd);
        } else {
          const fd = new URLSearchParams();
          fd.set("filename", name); fd.set("data", text);
          x.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
          x.send(fd.toString());
        }
      });
      upXhr.current = null; setProg(null);
      const why = (res.responseText || "").trim();
      if (res.status < 200 || res.status >= 300) {
        // 413 from nginx is an HTML page (over 1 GB); from the device a line saying how much room there is
        throw new Error(res.status === 413 && (!why || why.startsWith("<")) ? tr("xf.upTooBig") : (deviceMsg(why.slice(0, 1200), lang) || "HTTP " + res.status));
      }
      if (way.way === "stream") {
        let ans = null;
        try { ans = JSON.parse(why); } catch { /* below */ }
        if (!ans?.ok || Number(ans.size) !== f.size) throw new Error(tr("xf.upNotTaken"));
      }
      setApply({ active: true, msg: tr("ex.applying") });
      const warn = await waitForDeviceApply((msg) => setApply({ active: true, msg }));
      setApply({ active: false, msg: "" });
      setState({ kind: "wait", msg: tr("xf.upWaiting").replace("{name}", name) });
      // what the form submit leaves on the device: pywww strips the data
      const landed = await untilPresent(name, way.way === "stream" ? f.size : new TextEncoder().encode(String(text).trim()).length);
      await onChanged?.();
      if (!landed) { setState({ kind: "warn", msg: tr("xf.upNotListed").replace("{name}", name) }); return; }
      if (warn) { setState({ kind: "err", msg: warn }); return; }
      setOp(null);
      if (name === docFile) onUploadedOpen?.(name);
    } catch (e) {
      upXhr.current = null; setProg(null);
      setState({ kind: "err", msg: tr("xf.upFailed") + ": " + (e.message || e) });
    }
  };

  if (!op && !apply.active) return null;
  const busy = state.kind === "sending" || state.kind === "wait" || !!prog;
  const target = op?.kind === "upload" ? (files ?? []).find((f) => f.name === op.name) : null;
  return (
    <>
      {apply.active && (
        <div className="apply-overlay">
          <div className="apply-card">
            <div className="apply-spinner" />
            <div className="apply-msg">{deviceMsg(apply.msg, lang)}</div>
            <div className="apply-sub">{tr("ex.applyingToDevice")}</div>
          </div>
        </div>
      )}
      {op?.kind === "delete" && (
        <div className="modal-scrim" onClick={close}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("xf.deleteTitle")}</div>
            <p className="modal-body"><code>{op.name}</code> — {tr("xf.deleteBody")}
              {op.name === docFile && <> {tr("file.delOpen")}</>}</p>
            <button className="opt drop" disabled={busy} onClick={() => deleteFile(op.name)}>
              <span className="opt-name">{state.kind === "sending" ? tr("xf.submitting") : tr("xf.deleteConfirm")}</span>
              <span className="opt-desc">{tr("xf.deleteBody")}</span>
            </button>
            {state.kind === "err" && <p className="submit-note err">{state.msg}</p>}
            <button className="opt-cancel" onClick={close}>{tr("xf.cancel")}</button>
          </div>
        </div>
      )}
      {op?.kind === "upload" && (
        <div className="modal-scrim" onClick={close}>
          <div className="modal run-up-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("file.upTitle")}</div>
            <p className="modal-body"><code>{op.file.name}</code> <span className="dim">{formatFileSize(op.file.size)}</span></p>
            <label className="run-up-as">{tr("xf.upAs")}
              <select value={op.name} disabled={busy} onChange={(e) => setOp({ ...op, name: e.target.value })}>
                {!op.name && <option value="">{tr("xf.upPick")}</option>}
                {extraRunFileNames().map((n) => <option key={n} value={n}>
                  {n}{taken.includes(n) ? " · " + tr("xf.upReplaces") : ""}</option>)}
              </select>
            </label>
            {op.problem && <p className="submit-note err">{tr(op.problem)}</p>}
            {!op.problem && target && <p className="submit-note warn">
              {tr("xf.upReplaceNote").replace("{name}", target.name)
                .replace("{size}", target.size === null ? tr("xf.unknownSize") : formatFileSize(target.size))}</p>}
            {prog && (() => {
              const pc = prog.total > 0 ? Math.min(100, Math.floor((prog.sent / prog.total) * 100)) : 0;
              const secs = (Date.now() - prog.t0) / 1000;
              const rate = secs > 1 ? prog.sent / secs : 0;
              return (
                <div className="upload-prog">
                  <div className="upload-prog-row">
                    <span className="mono upload-prog-name">{op.name}</span>
                    <span className="upload-prog-pct mono">{prog.writing ? tr("in.upWriting") : pc + "%"}</span>
                    <button className="copy-btn" onClick={() => upXhr.current?.abort()}>{tr("xf.cancel")}</button>
                  </div>
                  <div className="upload-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pc}>
                    <div style={{ width: pc + "%" }} /></div>
                  <div className="dim mono upload-prog-sub">{formatFileSize(prog.sent)} / {formatFileSize(prog.total)}
                    {rate > 0 && <> · {formatFileSize(Math.round(rate))}/s</>}</div>
                </div>
              );
            })()}
            {state.kind === "wait" && <p className="submit-note">{state.msg}</p>}
            {state.kind === "warn" && <p className="submit-note warn">{state.msg}</p>}
            {state.kind === "err" && <p className="submit-note err">{state.msg}</p>}
            {!prog && (
              <div className="run-up-actions">
                <button className="copy-btn" disabled={busy} onClick={close}>{tr("xf.cancel")}</button>
                <button className="submit-btn" disabled={!op.name || !!op.problem || busy} onClick={sendUpload}>
                  {busy ? tr("xf.submitting") : target ? tr("xf.upReplace") : tr("xf.upGo")}</button>
              </div>)}
          </div>
        </div>
      )}
    </>
  );
}

/* ============================================================
   Export tab
   ============================================================ */
/* Syntax-highlighted read-only XML view. Tokenises the text into tags,
   attribute names/values, and content, wrapping each in a coloured span.
   Pure React nodes (no dangerouslySetInnerHTML) so it's injection-safe. */
function highlightXmlLine(line, keyBase) {
  const nodes = [];
  let i = 0, key = 0;
  const push = (cls, text) => { if (text) nodes.push(<span key={`${keyBase}-${key++}`} className={cls}>{text}</span>); };
  // match a tag: <...> possibly self-closing, else treat as text
  const tagRe = /<\/?[\w:-]+((?:\s+[\w:-]+(?:\s*=\s*"[^"]*")?)*)\s*\/?>/g;
  let m, last = 0;
  while ((m = tagRe.exec(line)) !== null) {
    if (m.index > last) push("xt-text", line.slice(last, m.index));
    const tag = m[0];
    // break the tag into: opening bracket + name, attributes, closing bracket
    const head = tag.match(/^<\/?[\w:-]+/)[0];
    const tailMatch = tag.match(/\/?>$/);
    const tail = tailMatch ? tailMatch[0] : "";
    const attrsPart = tag.slice(head.length, tag.length - tail.length);
    push("xt-punct", head[0] + (head[1] === "/" ? "/" : ""));
    push("xt-tag", head.replace(/^<\/?/, ""));
    // attributes: name="value" pairs
    const attrRe = /([\w:-]+)(\s*=\s*)("[^"]*")|(\s+)/g;
    let am;
    while ((am = attrRe.exec(attrsPart)) !== null) {
      if (am[4]) { push("xt-text", am[4]); continue; }
      push("xt-attr", am[1]);
      push("xt-punct", am[2]);
      push("xt-val", am[3]);
    }
    push("xt-punct", tail);
    last = m.index + tag.length;
  }
  if (last < line.length) push("xt-text", line.slice(last));
  return nodes;
}
/* The XML editor used by both the export pane and the device-settings page: a
   highlighted copy under a transparent textarea, with a gutter of line numbers.
   All three layers share the same metrics so the text lines up exactly. */
function XmlEditor({ value, onChange, readOnly = false, className = "" }) {
  const taRef = React.useRef(null);
  const hlRef = React.useRef(null);
  const gutRef = React.useRef(null);
  const lineCount = React.useMemo(() => String(value ?? "").split("\n").length, [value]);
  const sync = (e) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (hlRef.current) { hlRef.current.scrollTop = scrollTop; hlRef.current.scrollLeft = scrollLeft; }
    if (gutRef.current) gutRef.current.scrollTop = scrollTop;
  };
  return (
    <div className={"xml-editor" + (readOnly ? "" : " editing") + (className ? " " + className : "")}>
      <pre className="xml-gutter" ref={gutRef} aria-hidden="true"><code>
        {Array.from({ length: lineCount }, (_, i) => String(i + 1)).join("\n")}
      </code></pre>
      <div className="xml-editor-main">
        <pre className="xml-hl" ref={hlRef} aria-hidden="true"><code>
          {tokenizeXml(value).map((t, i) => <span key={i} className={"x-" + t.type}>{t.text}</span>)}
          {"\n"}
        </code></pre>
        <textarea ref={taRef} className="set-raw-xml" value={value} spellCheck={false} readOnly={readOnly}
          onChange={(e) => onChange?.(e.target.value)} onScroll={sync} />
      </div>
    </div>
  );
}

function XmlView({ xml }) {
  const lines = xml.split("\n");
  return (
    <pre className="xml"><code>{lines.map((ln, i) => (
      <span key={i} className="xt-line">{highlightXmlLine(ln, i)}{"\n"}</span>
    ))}</code></pre>
  );
}

/* ============================================================
   Simulate tab — trace a packet from an ingress port through the
   matching chain(s), with each filter's match/not-match set by hand.
   ============================================================ */

/* A stylised front panel of the GRISM device: a row of ports, with those used
   as chain ingress / output highlighted. Clicking a port selects it as the
   simulation ingress. Below, user-added inline devices (e.g. an external IPS)
   are drawn bridging two ports. */
function DevicePanel({ portOptions, disabledPorts = [], portDescs = {}, inPortSet, outPortSet, selected, onPick, inlines, onRemoveInline, inlineDraft, setInlineDraft, onAddInline, animPlan, flipState, loopPorts = [], inputPorts = {}, livePorts = null, autoPlay = false, syncState = null, flashPorts = null, t }) {
  const tr = t || ((k) => k);
  const portRole = (p) => { const i = inPortSet.has(p), o = outPortSet.has(p); return i && o ? "both" : i ? "in" : o ? "out" : "idle"; };
  const inlinePorts = new Set(inlines.flatMap((x) => [x.portA, x.portB]));
  const [flipped, setFlipped] = flipState; // lifted so row orientation persists across tab switches
  const loopSet = new Set(loopPorts);
  /* Disabled ports stay on the panel, greyed: a box has its cages whether or
     not they are switched on, and leaving one out shifts every pair after it. */
  const offSet = new Set(disabledPorts);

  // number extracted from a port name (P0 -> 0); ports without a number get their own column
  const portNum = (p) => { const m = /(\d+)/.exec(p); return m ? +m[1] : null; };
  const density = panelDensity(portOptions.length);
  // Build columns two ports at a time. Ports are grouped by prefix (P, V, …) so
  // different families don't mix; each group is sorted low→high and chunked into
  // pairs — 1st+2nd share a column, 3rd+4th the next, and so on, regardless of
  // odd/even. Within a column the smaller sits on the bottom, larger on top.
  // Prefix groups keep first-appearance order so an upstream ordering (VPORT
  // first) is preserved; numberless ports fall to the end.
  const buildColumns = (ports) => {
    const groups = new Map(); // prefix -> [names]
    const groupOrder = [];
    const extras = [];
    ports.forEach((p) => {
      const n = portNum(p);
      if (n == null) { extras.push(p); return; }
      const prefix = p.slice(0, p.length - String(n).length); // "P", "V", etc.
      if (!groups.has(prefix)) { groups.set(prefix, []); groupOrder.push(prefix); }
      groups.get(prefix).push(p);
    });
    const cols = [];
    groupOrder.forEach((prefix) => {
      const sorted = groups.get(prefix).slice().sort((a, b) => portNum(a) - portNum(b));
      for (let i = 0; i < sorted.length; i += 2) {
        const lo = sorted[i], hi = sorted[i + 1] ?? null; // lo is smaller (bottom), hi larger (top)
        cols.push({ key: prefix + ":" + i, bottom: lo, top: hi });
      }
    });
    let out = cols;
    if (flipped) out = out.map((c) => ({ ...c, top: c.bottom, bottom: c.top }));
    extras.forEach((p, i) => out.push({ key: "x" + i, top: null, bottom: p }));
    return out;
  };
  // normal ports on the left, LOOP-interface ports grouped on the right
  const columns = useMemo(() => buildColumns(portOptions.filter((p) => !loopSet.has(p))), [portOptions, flipped, loopPorts]);
  const loopColumns = useMemo(() => buildColumns(portOptions.filter((p) => loopSet.has(p))), [portOptions, flipped, loopPorts]);

  const wrapRef = useRef(null);
  const chassisRef = useRef(null);
  const portRefs = useRef({});   // portName -> button el
  const devRefs = useRef({});    // inline id -> element
  const geomRef = useRef({ ports: {}, inlines: {}, center: null }); // measured points for animation
  const [cables, setCables] = useState([]);
  const [devPos, setDevPos] = useState(() => readPrefs().simInlinePos ?? {});   // devId -> {x,y} floating position within the panel
  const dragRef = useRef(null);               // active drag: { id, offx, offy }
  const [packets, setPackets] = useState([]);  // [{x,y}] current positions (one per active path)
  const [trails, setTrails] = useState([]);     // [[{x,y}...]] fading tails, one per packet
  const [activeDev, setActiveDev] = useState(null); // IPS id currently being traversed (for highlight)
  const [nextPortSet, setNextPortSet] = useState(() => new Set());   // ports any packet is heading toward
  const [nextDevSet, setNextDevSet] = useState(() => new Set());     // IPSs any packet is heading toward
  const [prevPortSet, setPrevPortSet] = useState(() => new Set());   // source ports (just left)
  const [prevDevSet, setPrevDevSet] = useState(() => new Set());     // source IPSs
  const [playState, setPlayState] = useState("idle"); // 'idle' | 'playing' | 'paused'
  const rafRef = useRef(0);
  // packets currently inside the device, each with the route it was launched on
  const animRef = useRef({ packets: [], last: 0, sinceSpawn: 0, seq: 0 });
  const planRef = useRef(animPlan);

  // measure port + inline-device anchor points relative to the wrapper, then
  // build a cable path (port edge → device top) for each lead. Also snapshot
  // geometry (port centres, chassis centre, inline centres) for the animation.
  useLayoutEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const wb = wrap.getBoundingClientRect();
      const portPt = (name) => {
        const el = portRefs.current[name];
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2 - wb.left, y: b.bottom - wb.top };
      };
      const portCenter = (name) => {
        const el = portRefs.current[name];
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2 - wb.left, y: b.top + b.height / 2 - wb.top };
      };
      const next = [];
      const geo = { ports: {}, inlines: {}, center: null };
      // which ports sit on the top row vs bottom row of their column (across all
      // wrapped rows), so the packet can enter/exit from the correct side.
      const topRow = new Set(), bottomRow = new Set();
      [...columns, ...loopColumns].forEach((c) => { if (c.top) topRow.add(c.top); if (c.bottom) bottomRow.add(c.bottom); });
      portOptions.forEach((p) => {
        const el = portRefs.current[p]; if (!el) return;
        const b = el.getBoundingClientRect();
        geo.ports[p] = {
          x: b.left + b.width / 2 - wb.left,
          y: b.top + b.height / 2 - wb.top,
          topEdge: b.top - wb.top,
          bottomEdge: b.bottom - wb.top,
          row: topRow.has(p) ? "top" : bottomRow.has(p) ? "bottom" : "bottom",
        };
      });
      const ch = chassisRef.current;
      if (ch) { const cb = ch.getBoundingClientRect(); geo.center = { x: cb.left + cb.width / 2 - wb.left, y: cb.top + cb.height / 2 - wb.top }; }
      geo.wrapH = wb.height;   // how far a packet may travel before it is clipped
      const portEdges = (name) => {
        const el = portRefs.current[name];
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2 - wb.left, top: b.top - wb.top, bottom: b.bottom - wb.top, midY: b.top + b.height / 2 - wb.top };
      };
      inlines.forEach((d) => {
        const dev = devRefs.current[d.id];
        if (!dev) return;
        const db = dev.getBoundingClientRect();
        const ax = db.left + db.width * 0.32 - wb.left, bx = db.left + db.width * 0.68 - wb.left;
        const devTop = db.top - wb.top, devBottom = db.bottom - wb.top, devMidY = db.top + db.height / 2 - wb.top;
        // jack points used by the packet path: connect on whichever device edge
        // faces the ports (so the line is visible whether the IPS floats above or
        // below). We pick per side based on the port's position.
        const jackFor = (pname, dx) => {
          const pe = portEdges(pname);
          if (!pe) return null;
          const above = devMidY < pe.midY;                 // IPS sits above this port?
          const devY = above ? devBottom : devTop;          // connect on the facing device edge
          const portY = above ? pe.top : pe.bottom;         // and the facing port edge
          return { dx, devY, portX: pe.x, portY };
        };
        // remember jack points (facing edge) keyed by port, plus interior mid point
        const jA = jackFor(d.portA, ax), jB = jackFor(d.portB, bx);
        geo.inlines[d.id] = {
          [d.portA]: jA ? { x: ax, y: jA.devY } : { x: ax, y: devTop },
          [d.portB]: jB ? { x: bx, y: jB.devY } : { x: bx, y: devTop },
          mid: { x: (ax + bx) / 2, y: devMidY }, top: devTop,
        };
        [jA, jB].forEach((j, i) => {
          if (!j) return;
          const midY = (j.portY + j.devY) / 2;
          next.push({ key: d.id + "-" + i, devId: d.id, d: `M ${j.portX} ${j.portY} C ${j.portX} ${midY}, ${j.dx} ${midY}, ${j.dx} ${j.devY}`, x1: j.portX, y1: j.portY, x2: j.dx, y2: j.devY });
        });
      });
      geomRef.current = geo;
      setCables(next);
      // Seed a floating position for any inline that doesn't have one yet: below and
      // to the right of its port A, nudged further down if that spot is already
      // taken, so new devices land in free space rather than on top of each other.
      setDevPos((prev) => {
        let changed = false; const nextPos = { ...prev };
        const wrapH = wrap.getBoundingClientRect().height;
        inlines.forEach((d) => {
          if (nextPos[d.id]) return;
          const pa = geo.ports[d.portA];
          if (!pa) return;
          const bottom = pa.bottomEdge ?? pa.y;
          let x = pa.x + 34, y = bottom + 40;
          const taken = (px, py) => Object.values(nextPos).some((p) => Math.abs(p.x - px) < 120 && Math.abs(p.y - py) < 70);
          let guard = 0;
          while (taken(x, y) && guard++ < 12) y += 72;               // stack downward…
          if (y > wrapH - 60) { y = bottom + 40; x += 150; }          // …then start a new column
          nextPos[d.id] = { x: Math.max(4, x), y: Math.max(4, y) };
          changed = true;
        });
        // drop positions for removed inlines
        Object.keys(nextPos).forEach((id) => { if (!inlines.some((d) => d.id === id)) { delete nextPos[id]; changed = true; } });
        return changed ? nextPos : prev;
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [inlines, portOptions, inPortSet, outPortSet, flipped, loopPorts, devPos]);

  // --- dragging floating inline devices ---
  const onDevMouseDown = (e, id) => {
    const wrap = wrapRef.current; if (!wrap) return;
    const wb = wrap.getBoundingClientRect();
    const pos = devPos[id] || { x: 0, y: 0 };
    dragRef.current = { id, offx: e.clientX - wb.left - pos.x, offy: e.clientY - wb.top - pos.y };
    e.preventDefault();
  };
  useEffect(() => {
    const onMove = (e) => {
      const drag = dragRef.current; if (!drag) return;
      const wrap = wrapRef.current; if (!wrap) return;
      const wb = wrap.getBoundingClientRect();
      let x = e.clientX - wb.left - drag.offx;
      let y = e.clientY - wb.top - drag.offy;
      // keep the box within the panel
      x = Math.max(0, Math.min(x, wb.width - 60));
      y = Math.max(0, Math.min(y, wb.height - 40));
      setDevPos((prev) => ({ ...prev, [drag.id]: { x, y } }));
    };
    const onUp = () => { if (dragRef.current) { dragRef.current = null; setCables((c) => c.slice()); setDevPos((p) => { writePref("simInlinePos", p); return p; }); } };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, []);

  // stop any running animation on unmount
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);
  /* Keep the newest route where the spawner can reach it. Changing a filter
     switch mid-stream is not a reason to restart: packets already inside keep
     the route they entered on, and the next one to arrive picks up the new one.
     Losing the ingress port is different -- there is then nothing to send. */
  useEffect(() => {
    planRef.current = animPlan;
    if (!animPlan) {
      cancelAnimationFrame(rafRef.current);
      animRef.current = { packets: [], last: 0, sinceSpawn: 0, seq: 0 };
      setPlayState("idle"); setPackets([]); setTrails([]); setActiveDev(null);
      setNextPortSet(new Set()); setNextDevSet(new Set()); setPrevPortSet(new Set()); setPrevDevSet(new Set());
    }
  }, [animPlan]);

  // Map the semantic animation plan to concrete coordinates using measured
  // geometry. "outside" points sit beyond the port, away from the chassis, so
  // the packet visibly enters from and leaves to outside the device.
  const nodesToPts = (nodes, outsidePt, geo) => {
    const pts = [];
    for (const n of nodes) {
      if (n.kind === "outside-in" || n.kind === "outside-out") { const o = outsidePt(n.port); if (o) { if (n.kind === "outside-in") { pts.push({ ...o }); if (geo.ports[n.port]) pts.push({ ...geo.ports[n.port], port: n.port }); } else { if (geo.ports[n.port]) pts.push({ ...geo.ports[n.port], port: n.port }); pts.push({ ...o }); } } }
      else if (n.kind === "port") { const p = geo.ports[n.port]; if (p) pts.push({ ...p, port: n.port }); }
      else if (n.kind === "ips-in") { const j = geo.inlines[n.devId]; if (j && j[n.port]) { pts.push({ ...j[n.port], dev: n.devId }); if (j.mid) pts.push({ ...j.mid, dev: n.devId }); } }
      else if (n.kind === "ips-out") { const j = geo.inlines[n.devId]; if (j && j[n.port]) pts.push({ ...j[n.port], dev: n.devId }); }
      else if (n.kind === "loop") { const o = outsidePt(n.port); if (o) { pts.push({ ...o, loop: true }); if (geo.ports[n.port]) pts.push({ ...geo.ports[n.port], port: n.port }); } }
      else if (n.kind === "fizzle") { const p = geo.ports[n.port]; if (p) pts.push({ x: p.x, y: p.y }); }
    }
    const clean = pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y);
    return clean.length >= 2 ? clean : null;
  };
  // one waypoint list per path in the plan (multiple when a chain fans out to
  // several ports); each animates its own packet simultaneously.
  const buildAllWaypoints = () => {
    const geo = geomRef.current;
    const plan = planRef.current;              // read at launch, not at play
    if (!plan || !plan.paths || !geo.center) return null;
    const OUT = 46;
    /* Outside the port, away from the chassis -- but never past the edge of the
       panel, which is scroll-clipped: a packet that starts there is invisible
       until it is already inside the device. */
    const H = geo.wrapH || 0;
    const outsidePt = (port) => {
      const p = geo.ports[port]; if (!p) return null;
      if (p.row === "top") return { x: p.x, y: Math.max(7, (p.topEdge ?? p.y) - OUT) };
      return { x: p.x, y: H ? Math.min(H - 7, (p.bottomEdge ?? p.y) + OUT) : (p.bottomEdge ?? p.y) + OUT };
    };
    const lists = plan.paths.map((nodes, i) => ({ pts: nodesToPts(nodes, outsidePt, geo), share: plan.shares?.[i] ?? 1 })).filter((x) => x.pts);
    return lists.length ? lists : null;
  };

  // advance every packet in flight by its own elapsed time; aggregate highlights
  // (active IPS, next/prev ports & IPSs) across all of them.
  const applyFrame = () => {
    const A = animRef.current;
    const positions = [], trailsOut = [];
    const activeDevs = new Set(), nextP = new Set(), nextD = new Set(), prevP = new Set(), prevD = new Set();
    A.packets.forEach((pk) => {
      const { pts, segs, total, dur } = pk;
      const t = Math.min(1, pk.elapsed / dur);
      let dist = t * total, i = 0;
      while (i < segs.length && dist > segs[i]) { dist -= segs[i]; i++; }
      let pos;
      if (i >= segs.length) pos = pts[pts.length - 1];
      else { const f = segs[i] ? dist / segs[i] : 0; pos = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f }; }
      positions.push(pos);
      pk.trail.push(pos); while (pk.trail.length > 14) pk.trail.shift();
      trailsOut.push(pk.trail.slice());
      const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
      if (a && b && a.dev && a.dev === b.dev) activeDevs.add(a.dev);
      for (let k = i + 1; k < pts.length; k++) { if (pts[k].dev) { nextD.add(pts[k].dev); break; } if (pts[k].port) { nextP.add(pts[k].port); break; } }
      for (let k = i; k >= 0; k--) { if (pts[k].dev) { prevD.add(pts[k].dev); break; } if (pts[k].port) { prevP.add(pts[k].port); break; } }
    });
    setPackets(positions);
    setTrails(trailsOut);
    setActiveDev(activeDevs.size ? [...activeDevs][0] : null);
    setNextPortSet(nextP); setNextDevSet(nextD); setPrevPortSet(prevP); setPrevDevSet(prevD);
  };

  const clearAnim = () => { setPackets([]); setTrails([]); setActiveDev(null); setNextPortSet(new Set()); setNextDevSet(new Set()); setPrevPortSet(new Set()); setPrevDevSet(new Set()); };

  // Travel time is distance-based so short hops feel snappy, but it's clamped at
  // both ends: without a ceiling, a packet routed through an inline device or a
  // LOOP port covers so much distance that the animation drags.
  const SPEED = 320;      // px/sec for ordinary distances
  const MIN_DUR = 650, MAX_DUR = 2000;
  const SPAWN_MS = 520;   // gap between arrivals -- a steady stream, never empty

  /* Launch one arrival: its route is resolved from the plan as it stands right
     now, so the filter switches decide where THIS packet goes. A chain that
     fans out to several ports launches one packet per branch. */
  const spawn = () => {
    const lists = buildAllWaypoints();
    if (!lists || !lists.length) return false;
    const A = animRef.current;
    /* A way through that carries a small share of the traffic sends packets
       less often -- though never so seldom that it seems not to be there. */
    lists.forEach(({ pts, share }) => {
      if (share < 1 && Math.random() > Math.max(share, 0.15)) return;
      const segs = []; let total = 0;
      for (let i = 0; i < pts.length - 1; i++) { const dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y; const len = Math.hypot(dx, dy); segs.push(len); total += len; }
      const dur = Math.min(MAX_DUR, Math.max(MIN_DUR, (total / SPEED) * 1000));
      A.packets.push({ id: ++A.seq, pts, segs, total, dur, elapsed: 0, trail: [] });
    });
    return true;
  };

  const runLoop = () => {
    animRef.current.last = performance.now();
    const tick = (now) => {
      const A = animRef.current;
      const dt = Math.min(64, now - A.last);   // a backgrounded tab must not jump
      A.last = now;
      A.sinceSpawn += dt;
      if (A.sinceSpawn >= SPAWN_MS) { A.sinceSpawn = 0; spawn(); }
      A.packets.forEach((pk) => { pk.elapsed += dt; });
      A.packets = A.packets.filter((pk) => pk.elapsed < pk.dur);   // gone off the far end
      applyFrame();
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const play = () => {
    cancelAnimationFrame(rafRef.current);
    animRef.current = { packets: [], last: 0, sinceSpawn: 0, seq: 0 };
    if (!spawn()) return;                   // no geometry yet / nothing to trace
    setPlayState("playing");
    runLoop();
  };

  /* Following the device: the panel plays by itself while there is something
     to show, and stops the moment there is not. Nobody presses play. Only the
     switch going off stops anything -- a playback the user started must not
     be stopped by this effect noticing its own state change. */
  const autoRef = useRef(false);
  useEffect(() => {
    const was = autoRef.current;
    autoRef.current = autoPlay;
    if (!autoPlay) { if (was) stop(); return; }
    if (animPlan && playState === "idle") play();
  }, [autoPlay, animPlan, playState]);

  const pause = () => { cancelAnimationFrame(rafRef.current); setPlayState("paused"); };
  const resume = () => { setPlayState("playing"); runLoop(); };
  const stop = () => {
    cancelAnimationFrame(rafRef.current);
    animRef.current = { packets: [], last: 0, sinceSpawn: 0, seq: 0 };
    setPlayState("idle");
    clearAnim();
  };

  /* An input's badge is a play button: pick the input, and send as soon as
     the route for it is known -- which is the next render, since the route
     is built from the selection. Picked already: just send. */
  const pendingPlay = useRef(false);
  const pickInput = (id) => {
    if (autoPlay) { onPick(id); return; }        // following the device: nothing to start by hand
    if (selected === id) { if (playState === "idle") play(); return; }
    pendingPlay.current = true;
    onPick(id);
  };
  useEffect(() => {
    if (pendingPlay.current && animPlan && !autoPlay) { pendingPlay.current = false; play(); }
  }, [animPlan, autoPlay]);

  const renderPort = (p) => {
    const role = portRole(p);
    const wired = inlinePorts.has(p);
    const isLoop = loopSet.has(p);
    const srcs = inputPorts[p] ?? [];
    const picked = selected === p || srcs.some((i) => i.id === selected);
    const liveOn = !!(livePorts && livePorts[p]);
    const off = offSet.has(p);
    return (
      <button key={p} ref={(el) => { portRefs.current[p] = el; }}
        className={"dev-port " + role + (picked ? " selected" : "") + (wired ? " wired" : "") + (isLoop ? " loop" : "") + (off ? " off" : "") + (liveOn ? " live" : "") + (flashPorts?.has(p) ? " flash" : "") + (nextPortSet.has(p) ? " next" : prevPortSet.has(p) ? " from" : "")}
        onClick={() => onPick(p)} title={off ? tr("sim.portOffTip") : isLoop ? tr("sim.loopTip") : role === "both" ? tr("sim.roleBoth") : role === "in" ? tr("sim.roleIn") : role === "out" ? tr("sim.roleOut") : tr("sim.roleIdle")}>
        <span className="dev-port-led" />
        <span className="dev-port-name">{p}</span>
        {off ? <span className="dev-port-role off">{tr("sim.portOff")}</span>
          : isLoop ? <span className="dev-port-role loop">LOOP ↻</span> : role !== "idle" && <span className="dev-port-role">{role === "both" ? "IN/OUT" : role.toUpperCase()}</span>}
        {wired && <span className="dev-port-jack" title={tr("sim.wiredTip")} />}
        {srcs.length > 0 && (
          <span className="dev-port-inputs">
            {srcs.map((i) => (
              <span key={i.id} role="button" tabIndex={0}
                className={"dev-port-input" + (selected === i.id ? " on" : "")}
                title={i.id + (i.name ? " · " + i.name : "") + " — " + tr("sim.inputPlayTip")}
                onClick={(e) => { e.stopPropagation(); pickInput(i.id); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); pickInput(i.id); } }}>
                {i.id} ▲
              </span>
            ))}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="dev-panel" data-dense={density}>
      <div className="dev-wrap" ref={wrapRef}>
        <svg className="dev-cables" width="100%" height="100%">
          {cables.map((c) => {
            const on = activeDev && c.devId === activeDev;
            const next = !on && nextDevSet.has(c.devId);
            return (
              <g key={c.key}>
                <path d={c.d} className={"dev-cable" + (on ? " active" : next ? " next" : "")} />
                <circle cx={c.x1} cy={c.y1} r="3" className={"dev-cable-end" + (on || next ? " active" : "")} />
                <circle cx={c.x2} cy={c.y2} r="3" className={"dev-cable-end" + (on || next ? " active" : "")} />
              </g>
            );
          })}
        </svg>

        <div className="dev-chassis" ref={chassisRef}>
          <div className="dev-chassis-head">
            <div className="dev-brand"><span className="dev-logo">◇</span> GRISM<span className="dev-model"> · packet broker</span></div>
            {/* the legend rides in the head rather than taking a row of its own,
                which is height the chain view below needs more than it does */}
            {/* the same four states the port tooltips already name */}
            <div className="dev-legend">
              <span className="dev-leg in"><span className="dev-leg-dot" />{tr("sim.roleIn")}</span>
              <span className="dev-leg out"><span className="dev-leg-dot" />{tr("sim.roleOut")}</span>
              <span className="dev-leg both"><span className="dev-leg-dot" />{tr("sim.roleBoth")}</span>
              <span className="dev-leg idle"><span className="dev-leg-dot" />{tr("sim.roleIdle")}</span>
            </div>
            <div className="dev-head-btns">
              {!autoPlay && playState === "idle" && <button className="dev-play" onClick={play} disabled={!animPlan} title={animPlan ? tr("sim.playTip") : tr("sim.selectIngress")}>{tr("sim.play")}</button>}
              {!autoPlay && playState === "playing" && <button className="dev-play" onClick={pause} title={tr("sim.pauseTip")}>{tr("sim.pause")}</button>}
              {!autoPlay && playState === "paused" && <button className="dev-play" onClick={resume} title={tr("sim.resumeTip")}>{tr("sim.resume")}</button>}
              {!autoPlay && playState !== "idle" && <button className="dev-stop" onClick={stop} title={tr("sim.stopTip")}>{tr("sim.stop")}</button>}
              {/* following the device sits with the playback controls: it is
                  the other way of making the panel move */}
              {syncState && (
                <button className={"dev-sync" + (syncState[0] ? " on" : "")} aria-pressed={syncState[0]}
                  onClick={() => syncState[1]((v) => !v)} title={tr("sim.syncTip")}>
                  {syncState[0] ? "● " + tr("sim.liveChip") : "⟳ " + tr("sim.sync")}
                </button>
              )}
              <div className="inline-add-wrap">
                <button className={"inline-add-btn" + (inlineDraft.open ? " on" : "")}
                  onClick={() => setInlineDraft((s) => {
                    if (s.open) return { ...s, open: false };
                    // Prefill with the selected port and the one after it; with nothing
                    // selected, fall back to the first two ports on the device.
                    const i = selected ? portOptions.indexOf(selected) : -1;
                    const a = i >= 0 ? portOptions[i] : portOptions[0] ?? "";
                    const b = i >= 0 ? (portOptions[i + 1] ?? portOptions[i - 1] ?? "")
                                     : (portOptions[1] ?? "");
                    return { ...s, open: true, portA: a, portB: b };
                  })}>{tr("sim.addInline")}</button>
                {inlineDraft.open && (
                  <div className="inline-add-pop">
                    <input className="inline-name-in" value={inlineDraft.name} placeholder={tr("sim.namePh")}
                      onChange={(e) => setInlineDraft((s) => ({ ...s, name: e.target.value }))} />
                    <div className="inline-pop-ports">
                      <select value={inlineDraft.portA} onChange={(e) => setInlineDraft((s) => ({ ...s, portA: e.target.value }))}>
                        <option value="">{tr("sim.portA")}</option>
                        {portOptions.map((p) => <option key={p} value={p}>{ifacePortLabel(p, portDescs)}</option>)}
                      </select>
                      <span className="inline-lead-bridge">⇄</span>
                      <select value={inlineDraft.portB} onChange={(e) => setInlineDraft((s) => ({ ...s, portB: e.target.value }))}>
                        <option value="">{tr("sim.portB")}</option>
                        {portOptions.map((p) => <option key={p} value={p}>{ifacePortLabel(p, portDescs)}</option>)}
                      </select>
                    </div>
                    <div className="inline-pop-actions">
                      <button className="inline-add-ok" disabled={!inlineDraft.portA || !inlineDraft.portB || inlineDraft.portA === inlineDraft.portB} onClick={onAddInline}>{tr("sim.add")}</button>
                      <button className="inline-add-cancel" onClick={() => setInlineDraft((s) => ({ ...s, open: false }))}>{tr("sim.cancel")}</button>
                    </div>
                  </div>
                )}
              </div>
              <button className="dev-flip" onClick={() => setFlipped((v) => !v)} title={tr("sim.flipTip")}>{tr("sim.flipRows")}</button>
            </div>
          </div>
          <div className="dev-port-area">
            <div className="dev-port-cols">
              {columns.map((col) => (
                <div key={col.key} className="dev-port-col">
                  <div className="dev-port-slot">{col.top ? renderPort(col.top) : <span className="dev-port-empty" />}</div>
                  <div className="dev-port-slot">{col.bottom ? renderPort(col.bottom) : <span className="dev-port-empty" />}</div>
                </div>
              ))}
            </div>
            {loopColumns.length > 0 && (
              <div className="dev-loop-group">
                <div className="dev-loop-label">LOOP</div>
                <div className="dev-port-cols">
                  {loopColumns.map((col) => (
                    <div key={col.key} className="dev-port-col">
                      <div className="dev-port-slot">{col.top ? renderPort(col.top) : <span className="dev-port-empty" />}</div>
                      <div className="dev-port-slot">{col.bottom ? renderPort(col.bottom) : <span className="dev-port-empty" />}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="dev-inlines">
          {inlines.map((d) => {
            const pos = devPos[d.id];
            const cls = "inline-dev floating" + (activeDev === d.id ? " active" : nextDevSet.has(d.id) ? " next" : prevDevSet.has(d.id) ? " from" : "") + (dragRef.current?.id === d.id ? " dragging" : "");
            return (
              <div key={d.id} className={cls} ref={(el) => { devRefs.current[d.id] = el; }}
                style={pos ? { left: pos.x, top: pos.y } : { visibility: "hidden" }}
                onMouseDown={(e) => onDevMouseDown(e, d.id)}>
                <div className="inline-dev-jacks"><span className="inline-jack" /><span className="inline-jack" /></div>
                <div className="inline-dev-body">
                  <span className="inline-dev-name">{d.name}</span>
                  <span className="inline-dev-sub">inline · {d.portA} ⇄ {d.portB}</span>
                </div>
                <span className="inline-dev-grip" title={tr("sim.dragReposition")}>⠿</span>
                <button className="inline-dev-del" onMouseDown={(e) => e.stopPropagation()} onClick={() => onRemoveInline(d.id)} title={tr("sim.remove")} aria-label={tr("sim.remove")}>✕</button>
              </div>
            );
          })}
        </div>

        {(packets.length > 0 || trails.some((t) => t.length)) && (
          <svg className="dev-packet-layer" width="100%" height="100%">
            {trails.map((trail, ti) => trail.map((p, i) => {
              const a = (i + 1) / (trail.length + 1);
              return <circle key={ti + "-" + i} cx={p.x} cy={p.y} r={2 + a * 3} className="dev-trail" style={{ opacity: a * 0.5 }} />;
            }))}
            {packets.map((pk, i) => (
              <g key={i}>
                <circle cx={pk.x} cy={pk.y} r="10" className="dev-packet-glow" />
                <circle cx={pk.x} cy={pk.y} r="5" className="dev-packet-core" />
              </g>
            ))}
          </svg>
        )}
      </div>

      <div className="dev-inline-controls" />

    </div>
  );
}

/* ============================================================
   L2GRE correlation — which tunnel each inner MAC was seen inside
   ============================================================ */
/* ============================================================
   MEC mapping table — the S1AP/NGAP item table, a page at a time
   ------------------------------------------------------------
   The table holds up to a million rows and the firmware builds its answer in a
   64KB buffer, so the page asks for a window (offset/limit) rather than the
   whole thing, and reads the matched total back to know how many pages there
   are. Auto-refresh is off by default here, unlike the counter pages: rows move
   under a reader who is on page 7 of 400, and re-sorting the ground under them
   every five seconds is not a service.
   ============================================================ */
function MecTab({ loggedIn, t }) {
  const tr = t || ((k) => k);
  const [data, setData] = React.useState(null);      // null = not read yet
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(S1AP_PAGE_DEFAULT);
  const [jump, setJump] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  /* This page refreshes by default, unlike the other tables: the mapping is a
     live thing an operator watches while traffic runs. Five seconds, and the
     interval is theirs to change. */
  const [auto, setAuto] = React.useState(true);
  const [every, setEvery] = React.useState(5);
  /* The MME/AMF and RAN UE IDs and the two TEIDs are for tracing a session,
     not for watching the table: folded away until asked for, and the choice
     is remembered in this browser. */
  const [showIds, setShowIds] = React.useState(() => !!readPrefs().mecShowIds);
  const toggleIds = () => setShowIds((v) => { writePref("mecShowIds", !v); return !v; });
  const [updatedAt, setUpdatedAt] = React.useState(null);
  // filters, applied by the device: a UE address or subnet, and an idle time
  // with the comparison the firmware implements (at most / longer than)
  const [ue, setUe] = React.useState("");
  const [all, setAll] = React.useState(false);     // include rows with no UE address
  /* The view an operator wants first is the sessions that are still current,
     so the filter starts at "idle at most an hour". Emptying the seconds box
     shows everything. */
  const [idleOp, setIdleOp] = React.useState("le");
  const [idleSecs, setIdleSecs] = React.useState("3600");
  const [confirm, setConfirm] = React.useState(null);   // { kind: "idle" | "all" }
  const [cleared, setCleared] = React.useState("");
  const seq = React.useRef(0);
  /* Column order, applied by the device over every matching row; null keeps
     the table's own order. */
  const [sort, setSort] = React.useState(null);
  const filters = React.useRef({ ue: "", all: false, idleOp: "le", idleSecs: "3600", sort: null });
  filters.current = { ue, all, idleOp, idleSecs, sort };
  const sortBy = (key) => {
    const next = s1apNextSort(sort, key);
    setSort(next); filters.current = { ...filters.current, sort: next };
    setPage(1); read(1, size);
  };
  const sortHead = (key, label, extra = "") => {
    const on = data?.sort?.key === key;
    return (
      <th className={"mec-sortable" + (extra ? " " + extra : "") + (on ? " on" : "")} aria-sort={on ? (data.sort.order === "asc" ? "ascending" : "descending") : "none"}
        title={tr("mec.sortTip")} onClick={() => sortBy(key)}>
        {label}<span className="mec-sort-arrow" aria-hidden="true">{on ? (data.sort.order === "asc" ? " ▲" : " ▼") : " ↕"}</span>
      </th>
    );
  };

  const read = React.useCallback(async (wantPage, wantSize) => {
    const mine = ++seq.current;
    setBusy(true);
    try {
      const f = filters.current;
      const res = await fetch(`/grism/task/get_s1ap_items?${s1apQuery({ page: wantPage, size: wantSize, ...f })}`,
        { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const parsed = parseS1apItems(await res.json());
      if (mine !== seq.current) return;               // a newer read already answered
      setData(parsed); setErr(""); setUpdatedAt(new Date());
      /* The table can shrink between reads -- the idle sweep runs, or someone
         clears it -- so a page that no longer exists comes back to the last one
         that does, and reads again rather than showing an empty screen. */
      const clamped = s1apClampPage(wantPage, parsed.matched, wantSize);
      if (clamped !== wantPage) setPage(clamped);
    } catch (e) {
      if (mine === seq.current) setErr(String(e.message || e));
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, []);

  /* The filters are part of what a page means, so changing one starts again at
     the first page rather than leaving the reader on page 7 of a different
     result set. */
  const applyFilters = () => { setPage(1); read(1, size); };
  const clearFilters = () => {
    setUe(""); setAll(false); setIdleOp("le"); setIdleSecs("3600");
    filters.current = { ue: "", all: false, idleOp: "le", idleSecs: "3600", sort };
    setPage(1); read(1, size);
  };
  const filtered = !!String(ue).trim() || all || String(idleSecs).trim() !== "3600" || idleOp !== "le";
  /* Clearing by idle time only means anything for rows idle LONGER than the
     number given -- that is what the device does with it. Offering the button
     next to "at most" would invite clearing everything that is still in use. */
  const idleSecsN = String(idleSecs).trim();
  const canClearIdle = idleOp === "gt" && /^\d+$/.test(idleSecsN) && +idleSecsN > 0;
  const ueProblem = s1apUeFilterProblem(ue);
  const idleProblem = s1apIdleProblem(idleSecs);

  /* Both clears are the device's own: one drops the rows that have been idle
     longer than the number given, the other empties the S1AP tables outright.
     Destructive, so both go through a confirmation. */
  const runClear = async (kind) => {
    setConfirm(null); setBusy(true);
    try {
      const url = kind === "idle"
        ? `/grism/task/clear_s1ap_items?max-idle=${encodeURIComponent(String(idleSecs).trim() || "0")}`
        : "/grism/task/clear_s1ap_tables";
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      setCleared(kind);
      setTimeout(() => setCleared(""), 2500);
      setPage(1); await read(1, size);
    } catch (e) { setErr(String(e.message || e)); }
    finally { setBusy(false); }
  };

  React.useEffect(() => { if (loggedIn) read(page, size); }, [loggedIn, page, size, read]);
  React.useEffect(() => {
    if (!auto || !loggedIn) return;
    return everySeen(() => read(page, size), Math.max(1, Number(every) || 5) * 1000);
  }, [auto, every, loggedIn, page, size, read]);

  if (!loggedIn) return <div className="sys-wrap"><div className="sys-need-login">{tr("tf.needLogin")}</div></div>;

  const rows = data?.rows ?? [];
  const matched = data?.matched ?? 0;
  const pages = s1apPageCount(matched, size);
  const first = matched === 0 ? 0 : (page - 1) * size + 1;
  const last = Math.min(matched, (page - 1) * size + rows.length);
  const go = (n) => { const next = s1apClampPage(n, matched, size); setJump(""); setPage(next); };

  return (
    <div className="sys-wrap">
      <div className="sys-head">
        <h2 className="sys-title">{tr("tab.trafficMec")}</h2>
        <div className="sys-controls">
          {updatedAt && <span className="sys-updated">{tr("tf.updated")} {updatedAt.toLocaleTimeString()}</span>}
          <label className="sys-auto"><input type="checkbox" checked={auto}
            onChange={(e) => setAuto(e.target.checked)} /> {tr("sys.auto")}</label>
          {/* typed, like the interface page: five seconds suits a busy device
              and thirty suits a quiet one, and neither is worth a dropdown */}
          <label className="tf-interval">{tr("tf.every")}
            <input type="number" min="1" value={every} disabled={!auto}
              onChange={(e) => setEvery(e.target.value)} />
            {tr("tf.seconds")}</label>
          <button className="sys-refresh" onClick={() => read(page, size)} disabled={busy}>
            {busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
        </div>
      </div>
      <p className="page-note">{tr("mec.note")}</p>

      <div className="mec-filters">
        <div className="mec-filter-group">
        <label className="ml"><span>{tr("mec.ueFilter")}</span>
          <input type="text" value={ue} placeholder="172.16.0.0/16"
            onChange={(e) => setUe(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !ueProblem && !idleProblem) applyFilters(); }} /></label>
        {/* without this the device only returns rows that already have a UE
            address; the ones still being set up are invisible */}
        <label className="set-check"><input type="checkbox" checked={all} disabled={!!String(ue).trim()}
          onChange={(e) => setAll(e.target.checked)} /> {tr("mec.showAll")}</label>
        </div>
        <label className="ml"><span>{tr("mec.idleFilter")}</span>
          <select value={idleOp} onChange={(e) => setIdleOp(e.target.value)}>
            <option value="le">{tr("mec.idleLe")}</option>
            <option value="gt">{tr("mec.idleGt")}</option>
          </select></label>
        <label className="ml"><span>{tr("mec.idleSecs")}</span>
          <input type="text" inputMode="numeric" value={idleSecs} placeholder="600"
            onChange={(e) => setIdleSecs(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !ueProblem && !idleProblem) applyFilters(); }} /></label>
        <button className="sys-refresh" disabled={busy || !!ueProblem || !!idleProblem}
          onClick={applyFilters}>{tr("mec.search")}</button>
        {filtered && <button className="copy-btn" disabled={busy} onClick={clearFilters}>{tr("mec.clearFilter")}</button>}
        {/* both of these change the device, so they sit apart from the search */}
        <span className="mec-filter-gap" />
        <button className="copy-btn" disabled={busy || !canClearIdle}
          title={tr("mec.clearIdleTip")}
          onClick={() => setConfirm({ kind: "idle" })}>{tr("mec.clearIdle")}</button>
        <button className="del" disabled={busy} onClick={() => setConfirm({ kind: "all" })}>{tr("mec.clearAll")}</button>
      </div>
      {ueProblem && <p className="set-hint err">{tr("mec.ueFilterBad")}</p>}
      {idleProblem && <p className="set-hint err">{tr("mec.idleSecsBad")}</p>}
      {cleared && <div className="set-ok-banner">{tr(cleared === "idle" ? "mec.clearedIdle" : "mec.clearedAll")}</div>}

      {err && <div className="sys-err">{tr("set.loadFailed")}: {err}</div>}
      {data === null && !err && <p className="sys-note dim">{tr("set.loading")}</p>}

      {data && (
        <div className="mec-summary">
          <span>{tr("mec.inTable")} <b className="mono">{fmtCount(data.used)}</b>
            <span className="dim"> / {fmtCount(data.capacity)}</span></span>
          <button className={"ex-fold mec-ids-toggle" + (showIds ? " on" : "")} aria-expanded={showIds} onClick={toggleIds}>
            <span className="ex-fold-caret" aria-hidden="true">{showIds ? "▾" : "▸"}</span>
            {tr(showIds ? "mec.hideIds" : "mec.showIds")}</button>
        </div>
      )}
      {/* The firmware fills a 64KB buffer; when that ends the page rather than
          the data, the page is short and the reader has to be told why. */}
      {data?.truncated && <p className="set-hint warn">{tr("mec.truncated")}</p>}

      {data && rows.length === 0 && <p className="sys-note dim">{tr("mec.empty")}</p>}
      {sort && data && !data.sort && <p className="set-hint warn">{tr("mec.sortUnsupported")}</p>}
      {/* idle time and traffic move between refreshes, so rows can change
          places -- and pages -- under a reader paging through them */}
      {data?.sort && data.sort.key !== "ue-ipv4" && auto && data.matched > size && <p className="set-hint">{tr("mec.sortLive")}</p>}

      {rows.length > 0 && <div className="tf-table-wrap">
        <table className="tf-table">
          {/* The device does not say whether a row came from S1AP or NGAP --
              the isngap bit is not on the wire -- so the identity columns name
              both. The request/response E-RAB pair is the uplink and downlink
              GTP tunnel respectively. */}
          <thead><tr>
            {showIds && <th>{tr("mec.mmeUeId")}</th>}
            {showIds && <th>{tr("mec.ranUeId")}</th>}
            <th>{tr("mec.plmnId")}</th>
            <th>{tr("mec.cellId")}</th>
            <th>{tr("mec.spid")}</th>
            {showIds && <th>{tr("mec.ulTeid")}</th>}
            <th>{tr("mec.ulIp")}</th>
            {showIds && <th>{tr("mec.dlTeid")}</th>}
            <th>{tr("mec.dlIp")}</th>
            {sortHead("ue-ipv4", tr("mec.ueIp"))}
            {sortHead("ul-bytes", tr("mec.ulTraffic"), "tf-num")}
            {sortHead("dl-bytes", tr("mec.dlTraffic"), "tf-num")}
            {sortHead("idle", tr("mec.idle"))}
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${data.offset}-${i}`}>
                {showIds && <td className="mono">{r.mmeid}</td>}
                {showIds && <td className="mono">{r.enbid}</td>}
                {/* verbatim: the firmware prints this decimal when it can
                    decode the PLMN and as raw BCD hex when it cannot, and the
                    two are indistinguishable here */}
                <td className="mono">{r.plmnid}</td>
                <td className="mono">{r.cellid}</td>
                {/* 0 is a real SPID as far as this table can tell: the field is
                    left at zero when the setup carried none */}
                <td className="mono">{r.spid}</td>
                {showIds && <td className="mono">{r.reqTeid}</td>}
                <td className="mono">{r.reqIp}</td>
                {showIds && <td className="mono">{r.resTeid}</td>}
                <td className="mono">{r.resIp}</td>
                <td className="mono">{r.ueIp || "—"}</td>
                {/* counted only once the UE IP is known; "—" before that, and
                    from a firmware that does not count at all */}
                <td className="tf-num mono">{r.traffic && r.ueIp
                  ? <>{fmtBytes(r.traffic.ulBytes)}<span className="dim"> · {fmtNum(r.traffic.ulPackets)} {tr("mec.pkts")}</span></>
                  : "—"}</td>
                <td className="tf-num mono">{r.traffic && r.ueIp
                  ? <>{fmtBytes(r.traffic.dlBytes)}<span className="dim"> · {fmtNum(r.traffic.dlPackets)} {tr("mec.pkts")}</span></>
                  : "—"}</td>
                <td className="mono">{fmtIdle(r.idle)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}

      {confirm && (
        <div className="modal-scrim" onClick={() => setConfirm(null)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr(confirm.kind === "idle" ? "mec.clearIdleTitle" : "mec.clearAllTitle")}</div>
            <p className="modal-body">{confirm.kind === "idle"
              ? tr("mec.clearIdleBody").replace("{n}", String(idleSecs).trim())
              : tr("mec.clearAllBody")}</p>
            <button className="opt drop" onClick={() => runClear(confirm.kind)}>
              <span className="opt-name">{tr(confirm.kind === "idle" ? "mec.clearIdle" : "mec.clearAll")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setConfirm(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}

      {data && (
        <div className="mec-pager">
          {/* exact, not compacted: this is a row range the reader may want to
              compare or type into the page box */}
          <span className="mec-range">{tr("mec.showing")
            .replace("{from}", fmtCount(first)).replace("{to}", fmtCount(last)).replace("{total}", fmtCount(matched))}</span>
          <label className="ml mec-size"><span>{tr("mec.perPage")}</span>
            <select value={size} onChange={(e) => { setPage(1); setSize(+e.target.value); }}>
              {S1AP_PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div className="mec-pager-btns">
            <button className="copy-btn" disabled={page <= 1 || busy} onClick={() => go(page - 1)}>{tr("mec.prev")}</button>
            {s1apPageList(page, pages).map((n, i) => (n === "gap"
              ? <span className="mec-gap" key={"g" + i}>…</span>
              : <button key={n} className={"mec-page" + (n === page ? " on" : "")}
                  disabled={busy} onClick={() => go(n)}>{n}</button>))}
            <button className="copy-btn" disabled={page >= pages || busy} onClick={() => go(page + 1)}>{tr("mec.next")}</button>
          </div>
          <form className="mec-jump" onSubmit={(e) => {
            e.preventDefault();
            const n = s1apParsePage(jump, matched, size);
            if (n !== null) go(n);
          }}>
            <label className="ml"><span>{tr("mec.jump")}</span>
              <input type="text" inputMode="numeric" value={jump} placeholder={String(page)}
                onChange={(e) => setJump(e.target.value)} /></label>
            <button className="copy-btn" type="submit"
              disabled={busy || s1apParsePage(jump, matched, size) === null}>{tr("mec.go")}</button>
            <span className="dim">{tr("mec.ofPages").replace("{n}", fmtCount(pages))}</span>
          </form>
        </div>
      )}
    </div>
  );
}

function L2greTab({ data, correlating, onData, t }) {
  const tr = t || ((k) => k);
  const rows = data?.rows ?? [];
  const loading = data === null;
  const [auto, setAuto] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const read = React.useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/grism/task/get_l2gre_correlation_table", { credentials: "include" });
      if (res.ok) onData?.(parseL2greCorrelation(await res.json()));
    } catch { /* keep whatever was last read */ }
    finally { setBusy(false); }
  }, [onData]);

  React.useEffect(() => {
    if (!auto) return;
    return everySeen(read, 5000);
  }, [auto, read]);
  return (
    <div className="sys-wrap">
      <div className="sys-head">
        <h2 className="sys-title">{tr("tab.trafficL2gre")}</h2>
        <div className="sys-controls">
          <label className="sys-auto"><input type="checkbox" checked={auto}
            onChange={(e) => setAuto(e.target.checked)} /> {tr("sys.auto")}</label>
          <button className="sys-refresh" onClick={read} disabled={busy}>
            {busy ? tr("sys.refreshing") : tr("sys.refresh")}</button>
        </div>
      </div>
      <p className="page-note">{tr("l2g.note")}</p>
      {data?.hidden > 0 && (
        <p className="set-hint warn">{tr("l2g.truncated").replace("{n}", data.hidden)}</p>
      )}
      {/* The two states worth explaining rather than showing as an empty table */}
      {!loading && rows.length === 0 && correlating && (
        <p className="sys-note dim">{tr("l2g.emptyOn")}</p>
      )}
      {rows.length > 0 && !correlating && (
        <p className="set-hint warn">{tr("l2g.staleOff")}</p>
      )}
      {loading && <p className="sys-note dim">{tr("set.loading")}</p>}
      {rows.length > 0 && <div className="tf-table-wrap">
        <table className="tf-table">
          <thead><tr>
            <th>{tr("l2g.outerDst")}</th>
            <th>{tr("l2g.outerSrc")}</th>
            <th>{tr("l2g.inner")}</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {/* the tunnel endpoint the traffic went to, then where it came
                    from, then the MAC that was riding inside */}
                <td className="mono">{r.outerDstIp} <span className="l2g-mac">({r.outerDstMac})</span></td>
                <td className="mono">{r.outerSrcIp} <span className="l2g-mac">({r.outerSrcMac})</span></td>
                <td className="mono">{r.innerMac}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {rows.length > 0 && <p className="sys-note dim">{rows.length} {tr("l2g.entries")}</p>}
    </div>
  );
}

function SimulateTab({ doc, definedIds, portOptions, portDescs = {}, loopPorts = [], simState, simInPort, simInlines, simInlineDraft, simFlipped, hbTargets, deviceFilters, loggedIn = false, deviceDoc = null, dirty = false, mgmtPorts = [], disabledPorts = [], panelPorts = null, t }) {
  /* Following the device: its own counters decide. Which ports are carrying
     ingress traffic comes from the interface counters moving between two
     readings, and each filter's match / not-match from its matched count
     moving -- so the trace shows what the device is doing now, not a guess.
     The manual switches are kept aside and come back when this is off. */
  const [sync, setSync] = useState(false);
  useEffect(() => { if (!loggedIn) setSync(false); }, [loggedIn]);
  const live = loggedIn && sync;
  /* While following the device, the configuration it runs is the one to walk:
     the editor's copy may hold changes not applied yet. */
  const simDoc = live && deviceDoc ? deviceDoc : doc;
  /* Where each "On" in an outcome actually sends the packet. */
  const outIdx = React.useMemo(() => outputIndex(simDoc), [simDoc.outputs]);
  const destLines = (text) => String(text ?? "").split(",").map((x) => x.trim()).filter(Boolean)
    .map((tok) => { const d = destLabel(tok, outIdx); return d ? `${tok} → ${d}` : ""; })
    .filter(Boolean);
  const tr = t || ((k) => k);
  // a port list stays as it is; anything else names a translated sentence
  const outcomeText = (o) => (o.key ? tr(o.key) : o.text);
  // all filter ids to offer as switches: defined here + referenced-but-undefined
  const filterIds = useMemo(() => {
    const s = new Set(simDoc.filters.map((f) => "F" + f.id));
    (simDoc.chains ?? []).forEach((c) => chainFilterRefs(c.tree, s));
    return [...s].sort((a, b) => (+a.slice(1)) - (+b.slice(1)));
  }, [simDoc.filters, simDoc.chains]);
  const filterAlt = useMemo(() => Object.fromEntries(simDoc.filters.map((f) => ["F" + f.id, f.name || f.alt || ""])), [simDoc.filters]);
  const definedSet = useMemo(() => new Set(simDoc.filters.map((f) => "F" + f.id)), [simDoc.filters]);

  const [states, setStates] = simState;      // { F1: true(match)/false(not-match) }, the manual switches
  const [inPort, setInPort] = simInPort;      // chosen ingress port
  const [inlines, setInlines] = simInlines;   // [{ id, name, portA, portB }] — remembered in this browser
  const [inlineDraft, setInlineDraft] = simInlineDraft;
  const chainForPort = (p) => (simDoc.chains ?? []).find((c) => (c.ports || "").split(",").map((x) => x.trim()).includes(p));

  /* The document's inputs, by the port each transmits out of. An input is a
     packet source, not an ingress: the firmware sends what it generates or
     replays out of the port, and it only meets a chain if the port brings it
     back in (a LOOP port, or a wire to another port). */
  const inputs = useMemo(() => (simDoc.inputs ?? []).filter((i) => i.port)
    .map((i) => ({ id: "I" + i.id, port: String(i.port).trim(), type: i.type, name: i.name || i.alt || "" })), [simDoc.inputs]);
  const inputPorts = useMemo(() => { const m = {}; inputs.forEach((i) => { (m[i.port] ??= []).push(i); }); return m; }, [inputs]);
  const originInput = useMemo(() => inputs.find((i) => i.id === inPort) ?? null, [inputs, inPort]);
  const inputReentry = useMemo(() => {
    if (!originInput) return null;
    const p = originInput.port;
    if (loopPorts.includes(p)) return { how: "loop", port: p };
    const wire = inlines.find((d) => d.portA === p || d.portB === p);
    if (wire) return { how: "wire", port: wire.portA === p ? wire.portB : wire.portA, dev: wire.name };
    return { how: "out" };
  }, [originInput, loopPorts, inlines]);

  const statsPoll = usePolledJson("/grism/task/get_statistics_json", live, { defaultSec: 3, prefKey: "refreshSecSim" });
  const fcPoll = usePolledJson("/grism/task/get_filter_counter", live, { followSec: statsPoll.refreshSec });
  const prevStats = useRef(new Map());
  const [portReads, setPortReads] = useState({});    // per port: what moved since the last reading
  const [readings, setReadings] = useState(0);
  useEffect(() => {
    if (!live) { prevStats.current = new Map(); setPortReads({}); setReadings(0); return; }
    const rows = statsPoll.data?.statistics;
    if (!Array.isArray(rows)) return;
    const r = portReadings(prevStats.current, rows);
    prevStats.current = r.next; setPortReads(r.ports); setReadings((n) => n + 1);
  }, [live, statsPoll.data]);
  // the panel's view of it: which ports moved, and which way
  const moved = useMemo(() => Object.fromEntries(Object.entries(portReads)
    .filter(([, v]) => v.in > 0 || v.out > 0).map(([p, v]) => [p, { in: v.in > 0, out: v.out > 0 }])), [portReads]);
  const prevFc = useRef(null);
  const [liveFilters, setLiveFilters] = useState({});
  const [fcReadings, setFcReadings] = useState(0);
  useEffect(() => {
    if (!live) { prevFc.current = null; setLiveFilters({}); setFcReadings(0); return; }
    const list = fcPoll.data?.filter_counter;
    if (!Array.isArray(list)) return;
    const r = liveFilterStates(prevFc.current, list);
    prevFc.current = r.next; setLiveFilters(r.filters); setFcReadings((n) => n + 1);
  }, [live, fcPoll.data]);
  /* The check against the device needs two readings of each, so that every
     figure is a movement and not a lifetime total. */
  const checkReady = live && readings >= 2 && fcReadings >= 2;
  /* A round is one port reading and one filter reading. They arrive apart,
     and checking between the two halves mixes this interval's ports with
     the last one's filters -- a filter shown as partly matching beside a
     finding that it matched nothing. So the check runs once both halves of
     a round are in, and holds its last answer in between. */
  const roundIn = readings === fcReadings;
  const lastCheck = useRef(null);
  const check = useMemo(() => (!checkReady ? (lastCheck.current = null) : !roundIn ? lastCheck.current : (lastCheck.current = liveFindings({
    doc: simDoc, readings: portReads, filters: liveFilters, loopPorts, disabledPorts, mgmtPorts, portOptions,
    hbSendPorts: (hbTargets ?? []).filter((x) => x.enable).map((x) => x.sendPort).filter(Boolean),
    hbReceivePorts: (hbTargets ?? []).filter((x) => x.enable).map((x) => x.receivePort).filter(Boolean),
    hbPorts: (hbTargets ?? []).filter((x) => x.enable).flatMap((x) => [x.sendPort, x.receivePort]).filter(Boolean),
    inlines,
  }))), [checkReady, roundIn, simDoc, portReads, liveFilters, loopPorts, disabledPorts, mgmtPorts, portOptions, hbTargets, inlines]);
  const fill = (text, f) => {
    const vars = { port: f.port ?? "", from: f.from ?? "", back: f.back ?? "", dev: f.dev ?? "", fid: f.fid ?? "",
      id: f.id ? f.id + (f.name ? ` · ${f.name}` : "") : "", n: fmtNum(f.n ?? 0),
      sent: fmtNum(f.sent ?? 0), got: fmtNum(f.got ?? 0), pct: String(f.pct ?? ""),
      share: f.share != null && f.share < 0.995 ? tr("sim.shareOf").replace("{pct}", pctText(f.share)) : "",
      roles: (f.roles ?? []).map((x) => tr("sim.role." + x.k).replace("{dev}", x.dev ?? "")).join(tr("sim.roleJoin")) };
    return Object.entries(vars).reduce((s, [k, v]) => s.split("{" + k + "}").join(v), text);
  };
  const findingText = (f) => fill(tr("sim.f." + f.kind), f);

  /* A finding is shown once it has held for two readings in a row, so one
     quiet interval on a light link does not flash a warning that is gone the
     next; once it clears it stays a minute, greyed, marked resolved. The
     readings come in two halves (ports, then filters); only a new port
     reading counts as a new interval. */
  const CONFIRM = 2, RESOLVED_KEEP_MS = 60000;
  const findingKey = (f) => [f.kind, f.port, f.from, f.fid, f.id, f.dev, f.back].join("|");
  const trackRef = useRef({ tick: -1, items: new Map() });
  const [tracked, setTracked] = useState([]);
  useEffect(() => {
    if (!live) { trackRef.current = { tick: -1, items: new Map() }; setTracked([]); return; }
    if (!check) return;
    const T = trackRef.current, now = Date.now();
    const fresh = T.tick !== readings;
    const keys = new Set();
    check.findings.forEach((f) => {
      const k = findingKey(f); keys.add(k);
      const it = T.items.get(k);
      if (!it || it.resolvedAt) T.items.set(k, { f, first: now, count: 1, resolvedAt: 0 });
      else { it.f = f; if (fresh) it.count += 1; }
    });
    if (fresh) {
      T.items.forEach((it, k) => {
        if (keys.has(k) || it.resolvedAt) return;
        if (it.count >= CONFIRM) it.resolvedAt = now; else T.items.delete(k);
      });
    }
    T.items.forEach((it, k) => { if (it.resolvedAt && now - it.resolvedAt > RESOLVED_KEEP_MS) T.items.delete(k); });
    T.tick = readings;
    const rank = { error: 0, warn: 1, info: 2 };
    setTracked([...T.items.entries()].map(([k, it]) => ({ key: k, ...it }))
      .filter((it) => it.resolvedAt || it.count >= CONFIRM)
      .sort((a, b) => (a.resolvedAt ? 1 : 0) - (b.resolvedAt ? 1 : 0) || rank[a.f.sev] - rank[b.f.sev]));
  }, [live, check, readings]);
  const activeFindings = tracked.filter((x) => !x.resolvedAt);
  const age = (ms) => fmtDuration(Math.max(1, Math.round(ms / 1000)), tr);

  /* Clicking a finding points at what it is about: its ports flash on the
     panel, and the trace of the chain it concerns, or the filter's switch,
     is scrolled to and flashes too. */
  const [flash, setFlash] = useState(null);   // { ports: Set, trace, fid }
  const flashTimer = useRef(0);
  const pointAt = (f) => {
    const ports = new Set([f.port, f.from, f.back].filter(Boolean));
    const trace = [f.from, f.port].find((p) => p && document.querySelector(`.sim-trace[data-port="${p}"]`)) ?? null;
    clearTimeout(flashTimer.current);
    setFlash(null);
    requestAnimationFrame(() => {
      setFlash({ ports, trace, fid: f.fid ?? null });
      const el = trace ? document.querySelector(`.sim-trace[data-port="${trace}"]`)
        : f.fid ? document.querySelector(`.sim-switch-row[data-fid="${f.fid}"]`) : null;
      el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashTimer.current = setTimeout(() => setFlash(null), 2600);
    });
  };
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  // a destination wired to an inline device says so in the agreeing paths
  const wiredTo = (p) => inlines.find((d) => d.portA === p || d.portB === p)?.name;
  const liveStates = useMemo(() => Object.fromEntries(Object.entries(liveFilters).map(([k, v]) => [k, v.state === "match"])), [liveFilters]);
  // the share of a filter's traffic that matched, for walking a chain both ways
  const shareOf = useCallback((fid) => liveFilters[fid]?.share ?? 0, [liveFilters]);
  const pctText = (s) => (s >= 0.995 ? "" : s < 0.01 ? "<1%" : Math.round(s * 100) + "%");
  const liveInPorts = useMemo(() => (live ? Object.keys(moved).filter((p) => moved[p].in && chainForPort(p)) : []), [live, moved, simDoc.chains]);
  const liveInputs = useMemo(() => (live ? inputs.filter((i) => moved[i.port]?.out) : []), [live, moved, inputs]);
  // resizable device-panel height (session only; null = auto/natural height)
  const [panelHeight, setPanelHeight] = useState(null);
  const resizeRef = useRef(null);
  const onResizeStart = (e) => {
    const startY = e.clientY;
    const startH = panelHeight ?? e.currentTarget.parentElement.querySelector(".dev-panel-outer")?.getBoundingClientRect().height ?? 300;
    resizeRef.current = { startY, startH };
    e.preventDefault();
  };
  useEffect(() => {
    const onMove = (e) => {
      const r = resizeRef.current; if (!r) return;
      const h = Math.max(140, Math.min(r.startH + (e.clientY - r.startY), window.innerHeight * 0.62));
      setPanelHeight(h);
    };
    const onUp = () => { resizeRef.current = null; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, []);

  // ingress ports available: union of chains' ingress ports and the device list
  const chainInPorts = useMemo(() => {
    const s = new Set();
    (simDoc.chains ?? []).forEach((c) => (c.ports || "").split(",").map((p) => p.trim()).filter(Boolean).forEach((p) => s.add(p)));
    return [...s];
  }, [simDoc.chains]);

  // output ports any chain routes to (physical P-ports only; O-refs and 0/drop excluded)
  const chainOutPorts = useMemo(() => {
    const s = new Set();
    (simDoc.chains ?? []).forEach((c) => (function walk(n) {
      if (!n) return;
      if (n.t === "out" && n.ports) n.ports.split(",").map((p) => p.trim()).filter(Boolean).forEach((p) => { if (/^[A-Z]\d+$/.test(p) && !/^O\d+$/.test(p)) s.add(p); });
      ["child", "match", "notmatch"].forEach((k) => n[k] && walk(n[k]));
    })(c.tree));
    return s;
  }, [simDoc.chains]);
  const inPortSet = useMemo(() => new Set(chainInPorts), [chainInPorts]);

  // the switches that decide: the device's while following it, otherwise the manual ones
  const effStates = live ? liveStates : states;
  /* Where the traces start: every port with ingress traffic while following
     the device; the port an input's packets come back in on; or the chosen
     ingress port. */
  const traceOrigins = useMemo(() => {
    if (live) return liveInPorts;
    if (originInput) return inputReentry && inputReentry.how !== "out" ? [inputReentry.port] : [];
    return inPort ? [inPort] : [];
  }, [live, liveInPorts, originInput, inputReentry, inPort]);
  const results = useMemo(() => traceOrigins.flatMap((port) => (simDoc.chains ?? [])
    .filter((c) => (c.ports || "").split(",").map((p) => p.trim()).includes(port))
    .flatMap((c) => (live
      /* following the device, a branch whose filters partly match goes both
         ways, each with the share of the traffic that takes it */
      ? chainLeaves(c, shareOf, filterAlt).map((l, k) => ({ port, chain: c, steps: l.steps, outcome: l.outcome, share: l.share, key: c.cid + ":" + k }))
      : [{ port, chain: c, ...simulateChain(c, effStates, filterAlt), share: 1, key: c.cid }]))), [live, traceOrigins, simDoc.chains, effStates, filterAlt, shareOf]);

  /* The switches and the trace say "F1" and "O2" and nothing else, which is the
     same problem the chain pictures have. Same hover, same two sources. */
  const { tip, show, hide } = useNodeTip();
  const showFids = (ev, fids, op) => show(ev, {
    rows: branchConditions(fids, simDoc.filters, tr, hbTargets, deviceFilters),
    op: op === "and" ? tr("crit.and") : tr("crit.or"),
  });
  const showOuts = (ev, ports) => show(ev, { outs: outDestinations(ports, simDoc.outputs, tr) });

  const setFilter = (fid, on) => setStates((s) => ({ ...s, [fid]: on }));
  const allNotMatch = () => setStates({});
  const allMatch = () => setStates(Object.fromEntries(filterIds.map((id) => [id, true])));

  const addInline = () => {
    const { name, portA, portB } = inlineDraft;
    if (!portA || !portB || portA === portB) return;
    setInlines((xs) => [...xs, { id: nid(), name: name || "inline", portA, portB }]);
    setInlineDraft({ open: false, name: "IPS", portA: "", portB: "" });
  };
  const removeInline = (id) => setInlines((xs) => xs.filter((x) => x.id !== id));

  // Build a full animation plan: the packet enters from outside the ingress
  // port, runs the chain to an out port, and if that port is wired to an inline
  // device it loops A-in/B-out and re-enters via the paired port — if THAT port
  // has a chain, it runs again (using the same filter switches), continuing until
  // it reaches a port with no chain (exits to the outside) or hits the hop cap.
  // An input's packet starts at its port and leaves by it the same way a
  // chain's output does; following the device, every port with ingress
  // traffic sends and every input whose port is transmitting sends.
  const animPlan = useMemo(() => {
    const loopSet = new Set(loopPorts);
    // Resolve an out token (physical port, or O-ref → its physical port). Returns
    // { port } or { exitAt } when the output is undefined (nowhere to send).
    const resolveOut = (tok) => {
      const t = tok.trim();
      const oMatch = /^O(\d+)$/.exec(t);
      if (!oMatch) return { port: t };
      const outDef = (simDoc.outputs ?? []).find((o) => o.id === +oMatch[1]);
      if (outDef && outDef.port) return { port: outDef.port, ref: t };
      return { exitAt: t };
    };
    // what becomes of a packet leaving by a port: back in on a LOOP port, round
    // an inline device to its paired port, or out of the device for good
    // each path is { nodes, share }: the share of the traffic that takes it
    const leaveBy = (outPort, lead, guard, ingress) => {
      if (loopSet.has(outPort)) {
        const head = [...lead, { kind: "port", port: outPort }, { kind: "loop", port: outPort }, { kind: "port", port: outPort }];
        if (ingress === outPort || guard >= 8) return [{ nodes: head, share: 1 }];               // safety
        return buildFrom(outPort, guard + 1).map((tail) => ({ nodes: [...head, ...tail.nodes.slice(1)], share: tail.share })); // drop tail's outside-in
      }
      const wire = inlines.find((d) => d.portA === outPort || d.portB === outPort);
      if (!wire) return [{ nodes: [...lead, { kind: "port", port: outPort }, { kind: "outside-out", port: outPort }], share: 1 }];
      const paired = wire.portA === outPort ? wire.portB : wire.portA;
      const head = [...lead, { kind: "port", port: outPort }, { kind: "ips-in", devId: wire.id, port: outPort }, { kind: "ips-out", devId: wire.id, port: paired }, { kind: "port", port: paired }];
      if (guard >= 8) return [{ nodes: head, share: 1 }];
      return buildFrom(paired, guard + 1).map((tail) => ({ nodes: [...head, ...tail.nodes.slice(1)], share: tail.share }));
    };
    const leavesFor = (chain) => (live
      ? chainLeaves(chain, shareOf, filterAlt).map((l) => ({ share: l.share, outcome: l.outcome }))
      : [{ share: 1, outcome: simulateChain(chain, effStates, filterAlt).outcome }]);
    // Build all paths from an ingress port. Returns an array of node-lists. A chain
    // that outputs to several ports fans out: the common prefix (ingress → out
    // point) is shared, then each port continues as its own path.
    const buildFrom = (ingress, guard) => {
      const prefix = [{ kind: "outside-in", port: ingress }];
      const chain = chainForPort(ingress);
      if (!chain) return [{ nodes: [...prefix, { kind: "port", port: ingress }, { kind: "fizzle", port: ingress, label: "no chain" }], share: 1 }];
      // continue a single out token from the point it leaves the chain
      const continuePort = (tok) => {
        const r = resolveOut(tok);
        const lead = [];
        if (r.ref) lead.push({ kind: "output-ref", ref: r.ref, port: r.port });
        if (r.exitAt) return [{ nodes: [{ kind: "port", port: r.exitAt }, { kind: "outside-out", port: r.exitAt }], share: 1 }];
        return leaveBy(r.port, lead, guard, ingress);
      };
      const paths = [];
      leavesFor(chain).forEach(({ share, outcome }) => {
        if (outcome.kind !== "out") { paths.push({ nodes: [...prefix, { kind: "fizzle", port: ingress, label: outcome.kind }], share }); return; }
        // each token becomes one or more paths; prepend the shared ingress prefix
        outcome.text.split(",").map((s) => s.trim()).filter(Boolean)
          .forEach((tok) => { continuePort(tok).forEach((rest) => paths.push({ nodes: [...prefix, ...rest.nodes], share: share * rest.share })); });
      });
      return paths.length ? paths : [{ nodes: [...prefix, { kind: "port", port: ingress }, { kind: "fizzle", port: ingress, label: "no output" }], share: 1 }];
    };
    const fromInput = (i) => leaveBy(i.port, [], 0, null);
    let paths = [];
    const others = [];                     // ports moving that no chain or input accounts for
    if (live) {
      /* A port whose ingress the device itself feeds -- the far side of an
         inline device that is sending into it, or a LOOP port that is
         sending -- gets no packets of its own from outside: they are the
         ones already drawn coming back through the IPS or round the LOOP,
         and drawing both showed every packet twice. */
      const fed = new Set();
      inlines.forEach((d) => {
        if (moved[d.portA]?.out) fed.add(d.portB);
        if (moved[d.portB]?.out) fed.add(d.portA);
      });
      loopPorts.forEach((p) => { if (moved[p]?.out) fed.add(p); });
      liveInPorts.filter((p) => !fed.has(p)).forEach((p) => paths.push(...buildFrom(p, 0)));
      liveInputs.forEach((i) => paths.push(...fromInput(i)));
      /* Traffic on a port no chain takes is still traffic: what comes in is
         drawn arriving (the device handles it by default, so it goes no
         further), and what goes out of a port no drawn path reaches is drawn
         leaving -- round its LOOP, or into its inline device. */
      const onPanel = new Set(panelPorts ?? portOptions);
      Object.keys(moved).filter((p) => moved[p].in && onPanel.has(p) && !chainForPort(p) && !fed.has(p)).forEach((p) => {
        paths.push({ nodes: [{ kind: "outside-in", port: p }, { kind: "port", port: p }], share: 1 });
        others.push({ port: p, dir: "in" });
      });
      const leaving = new Set(paths.flatMap((x) => x.nodes.filter((n) => ["outside-out", "loop", "ips-in"].includes(n.kind)).map((n) => n.port)));
      const inputPortSet = new Set(inputs.map((i) => i.port));
      /* Traffic going out of a port that no drawn path reaches: drawn leaving,
         and -- into an inline device or round a LOOP -- on through whatever
         takes it on the far side, since that side was left to this path. */
      Object.keys(moved).filter((p) => moved[p].out && onPanel.has(p) && !leaving.has(p) && !inputPortSet.has(p)).forEach((p) => {
        paths.push(...leaveBy(p, [], 0, null));
        others.push({ port: p, dir: "out" });
      });
    } else if (originInput) {
      paths = fromInput(originInput);
    } else if (inPort) {
      paths = buildFrom(inPort, 0);
    }
    if (!paths.length) return null;
    return { paths: paths.map((x) => x.nodes), shares: paths.map((x) => x.share), split: paths.length > 1, others };
  }, [live, liveInPorts, liveInputs, originInput, inPort, effStates, filterAlt, shareOf, inlines, simDoc.chains, simDoc.outputs, loopPorts, moved, panelPorts, portOptions, inputs]);

  return (
    <div className="sim-page">
      <div className="dev-panel-outer" style={panelHeight ? { height: panelHeight, flex: "0 0 auto" } : undefined}>
        <DevicePanel portOptions={panelPorts ?? portOptions} disabledPorts={disabledPorts} portDescs={portDescs} inPortSet={inPortSet} outPortSet={chainOutPorts}
          selected={inPort} onPick={(p) => setInPort(p)}
          inlines={inlines} onRemoveInline={removeInline}
          inlineDraft={inlineDraft} setInlineDraft={setInlineDraft} onAddInline={addInline}
          animPlan={animPlan} flipState={simFlipped} loopPorts={loopPorts} t={tr}
          inputPorts={inputPorts} livePorts={live ? moved : null} autoPlay={live}
          syncState={loggedIn ? [sync, setSync] : null} flashPorts={flash?.ports ?? null} />
      </div>
      <div className="sim-resizer" onMouseDown={onResizeStart} title={tr("sim.resizeTip")}>
        <span className="sim-resizer-grip" />
      </div>
      <div className="sim-layout">
      <aside className="sim-controls">
        <div className="sim-section">
          <div className="sim-label">{tr("sim.ingressPort")}</div>
          <select className="sim-inport" value={live ? "" : inPort} disabled={live} onChange={(e) => setInPort(e.target.value)}>
            <option value="">— {live ? tr("sim.syncPorts") : tr("sim.selectIngressOpt")} —</option>
            {[...new Set([...chainInPorts, ...portOptions])].map((p) => <option key={p} value={p}>{ifacePortLabel(p, portDescs)}{chainInPorts.includes(p) ? "" : ` (${tr("sim.noChain")})`}</option>)}
            {inputs.length > 0 && (
              <optgroup label={tr("sim.inputs")}>
                {inputs.map((i) => <option key={i.id} value={i.id}>{i.id}{i.name ? ` · ${i.name}` : ""} → {i.port}</option>)}
              </optgroup>
            )}
          </select>
          {live && <p className="sim-note">{tr("sim.syncNote").replace("{n}", String(statsPoll.refreshSec))}</p>}
        </div>

        <div className="sim-section">
          <div className="sim-filters-head">
            <span className="sim-label">{tr("sim.filterResults")}</span>
            <div className="sim-bulk">
              <button onClick={allNotMatch} disabled={live}>{tr("sim.allNotMatch")}</button>
              <button onClick={allMatch} disabled={live}>{tr("sim.allMatch")}</button>
            </div>
          </div>
          {filterIds.length === 0 && <p className="sim-empty">{tr("sim.noFilters")}</p>}
          <div className="sim-switch-list">
            {filterIds.map((fid) => {
              const on = !!effStates[fid];
              const undef = !definedSet.has(fid);
              const lf = live ? liveFilters[fid] : null;
              /* following the device: the switch shows its reading and what the
                 reading rests on -- how many matched in the last interval, or
                 that nothing reached the filter at all */
              const liveNote = !live ? "" : !lf ? tr("sim.liveUnknown")
                : lf.idle ? tr("sim.liveIdle")
                  : lf.dMatched ? "+" + fmtNum(lf.dMatched) : lf.perSecond ? fmtNum(lf.perSecond) + "/s" : "+" + fmtNum(lf.dTried) + " " + tr("sim.liveTried");
              return (
                <div key={fid} className={"sim-switch-row" + (flash?.fid === fid ? " flash" : "")} data-fid={fid}
                  onMouseEnter={(ev) => showFids(ev, fid)} onMouseLeave={hide}>
                  <span className="sim-fid">{fid}{undef && <span className="sim-undef" title={tr("sim.notDefined")}> ·dev</span>}</span>
                  <span className="sim-falt">{filterAlt[fid]}</span>
                  {live && <span className="sim-live-k">{liveNote}</span>}
                  {lf?.state === "partial" ? (
                    <button className="sim-toggle partial live" disabled title={tr("sim.partialTip")}>
                      {tr("sim.partial")} {pctText(lf.share)}
                    </button>
                  ) : (
                    <button className={"sim-toggle" + (on ? " match" : " notmatch") + (live ? " live" : "")} disabled={live}
                      onClick={() => setFilter(fid, !on)}>
                      {on ? tr("flow.match") : tr("flow.nomatch")}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      <section className="sim-results">
        {!live && !inPort && <div className="sim-hint">{tr("sim.pickIngress")}</div>}
        {!live && inPort && !originInput && results.length === 0 &&
          <div className="sim-hint">{tr("sim.noChainFor").replace("{port}", inPort)}</div>}
        {live && results.length === 0 && liveInputs.length === 0 && !(animPlan?.others?.length) && (
          <div className="sim-hint">{statsPoll.state === "error" ? `${tr("tf.loadFailed")}: ${statsPoll.errMsg}`
            : readings < 2 ? tr("sim.liveWait") : tr("sim.noLiveTraffic")}</div>
        )}
        {/* an input: the packet leaves by its port, and what the port does with
            it is the whole story -- the chain traces below only follow when it
            comes back in */}
        {originInput && !live && (
          <div className="sim-trace input">
            <div className="sim-trace-head"><span className="sim-chip out">OUT {originInput.port}</span></div>
            <div className="sim-trace-body">
              {tr("sim.inputFrom").replace("{id}", originInput.id + (originInput.name ? ` · ${originInput.name}` : "")).replace("{port}", originInput.port)}{" "}
              {inputReentry.how === "loop" ? tr("sim.inputLoops").replace(/\{port\}/g, originInput.port)
                : inputReentry.how === "wire" ? tr("sim.inputWired").replace("{dev}", inputReentry.dev).replace("{back}", inputReentry.port)
                  : tr("sim.inputLeaves").replace(/\{port\}/g, originInput.port)}
              {inputReentry.how !== "out" && results.length === 0 && " " + tr("sim.noChainFor").replace("{port}", inputReentry.port)}
            </div>
          </div>
        )}
        {live && (
          <div className="sim-check">
            <div className="sim-check-head">
              <span>{tr("sim.checkTitle")}</span>
              {dirty && deviceDoc && <span className="sim-check-note" title={tr("sim.checkDirtyTip")}>{tr("sim.checkDirty")}</span>}
            </div>
            {!checkReady && <p className="sim-note">{statsPoll.state === "error" ? `${tr("tf.loadFailed")}: ${statsPoll.errMsg}` : tr("sim.liveWait")}</p>}
            {check && activeFindings.length === 0 && (
              <p className="sim-check-ok">✓ {check.checked ? tr("sim.checkOk") : tr("sim.checkQuiet")}</p>
            )}
            {tracked.map((it) => (
              <div key={it.key} className={"sim-finding " + it.f.sev + (it.resolvedAt ? " resolved" : "")}
                role="button" tabIndex={0} title={tr("sim.findingTip")}
                onClick={() => pointAt(it.f)} onKeyDown={(e) => { if (e.key === "Enter") pointAt(it.f); }}>
                <span className="sim-finding-mark">{it.resolvedAt ? "✓" : it.f.sev === "error" ? "✕" : it.f.sev === "warn" ? "!" : "i"}</span>
                <span>{findingText(it.f)}</span>
                <span className="sim-finding-age">{it.resolvedAt ? tr("sim.resolved") : tr("sim.lasting").replace("{t}", age(Date.now() - it.first))}</span>
              </div>
            ))}
            {check && check.agree.length > 0 && (
              <p className="sim-check-agree">✓ {tr("sim.checkAgree").replace("{n}", String(check.agree.length))} {check.agree.map((a) => `${a.from} → ${a.to.map((p) => (wiredTo(p) ? `${p} (${wiredTo(p)})` : p)).join(", ")}${a.share < 0.995 ? ` (${pctText(a.share)})` : ""}`).join(" · ")}</p>
            )}
            {check && check.inlineOk.map((x, i) => (
              <p key={"il" + i} className="sim-check-agree">✓ {fill(tr("sim.inlineOk"), x)}</p>
            ))}
          </div>
        )}
        {live && liveInputs.length > 0 && (
          <div className="sim-trace input">
            <div className="sim-trace-body">{tr("sim.liveInputs")} {liveInputs.map((i) => `${i.id}${i.name ? ` · ${i.name}` : ""} → ${i.port}`).join(", ")}</div>
          </div>
        )}
        {live && animPlan?.others?.length > 0 && (
          <div className="sim-trace input">
            <div className="sim-trace-body">{tr("sim.liveOther")} {animPlan.others.map((o) => `${ifacePortLabel(o.port, portDescs)} ${tr(o.dir === "in" ? "sim.dirIn" : "sim.dirOut")}`).join("、")}</div>
          </div>
        )}
        {results.map(({ port, chain, steps, outcome, share, key }, i) => (
          <div key={key} className={"sim-trace" + (flash?.trace === port ? " flash" : "")} data-port={port}>
            <div className="sim-trace-head">
              <span className="sim-chip in">IN {port}</span>
              {results.length > 1 && <span className="sim-trace-n">{tr("sim.chainN").replace("{n}", i + 1)}</span>}
              {live && share < 0.995 && <span className="sim-chip share" title={tr("sim.shareTip")}>{pctText(share)}</span>}
            </div>
            <div className="sim-flow">
              <div className="sim-node in"><span className="sim-node-k">{tr("sim.ingress")}</span><span className="sim-node-v">{port}</span></div>
              {steps.map((s) => (
                <React.Fragment key={s.id}>
                  <div className="sim-arrow">↓</div>
                  <div className={"sim-node branch " + (s.matched ? "matched" : "notmatched")}
                    onMouseEnter={(ev) => showFids(ev, s.fids, s.op)} onMouseLeave={hide}>
                    <span className="sim-node-k">{s.fids}{s.alt && s.alt !== s.fids ? ` · ${s.alt}` : ""}</span>
                    <span className={"sim-node-badge " + (s.matched ? "match" : "notmatch")}>{(s.matched ? tr("sim.match") : tr("sim.notMatch")) + (s.share != null && s.share < 0.995 ? " " + pctText(s.share) : "") + " →"}</span>
                  </div>
                </React.Fragment>
              ))}
              <div className="sim-arrow">↓</div>
              <div className={"sim-node out " + outcome.kind}
                onMouseEnter={(ev) => { if (outcome.kind === "out") showOuts(ev, outcome.text); }} onMouseLeave={hide}>
                <span className="sim-node-k">{outcome.kind === "out" ? (outcome.mode === "loadBalance" ? tr("sim.loadBalance") : tr("sim.output")) : outcome.kind === "drop" ? tr("sim.discard") : tr("sim.default")}</span>
                <span className="sim-node-v">{outcomeText(outcome)}{outcome.kind === "out" && outcome.mode === "loadBalance" ? ` (${outcome.lb})` : ""}</span>
                {/* "O2" is a reference; say which port it leaves by, and what it
                    was called, as the overview flow does */}
                {destLines(outcome.text ?? "").map((line, k) => (
                  <span className="sim-node-dest" key={k}>{line}</span>
                ))}
              </div>
            </div>
            <div className="sim-summary">
              {tr("sim.packetOn")} <code>{port}</code>
              {steps.length > 0 && <> → {steps.map((s, j) => <span key={j}>{j > 0 ? ", " : ""}<code>{s.fids}</code> {s.matched ? tr("sim.match") : tr("sim.notMatch")}</span>)}</>}
              {" → "}<b className={"sim-out-" + outcome.kind}>{outcomeText(outcome)}</b>
              {destLines(outcome.text ?? "").length > 0 && <span className="sim-summary-dest"> ({destLines(outcome.text ?? "").join("; ")})</span>}
            </div>
          </div>
        ))}
      </section>
      </div>
      <NodeTip tip={tip} />
    </div>
  );
}

/* What this document changed, line by line, against the version it was loaded
   from. The simDoc-level diff drives the tab badges; this is the text itself,
   which is what anyone about to submit wants to read.

   Untouched stretches are collapsed -- a run.xml is hundreds of lines and an
   edit is usually a handful -- with the whole file one button away. */
function XmlDiff({ base, current, tr, inline = false }) {
  const [open, setOpen] = React.useState(inline);
  // in the card it is the whole file: that is what is about to be submitted
  const [whole, setWhole] = React.useState(inline);
  const rows = React.useMemo(() => (base == null ? [] : diffLines(base, current)), [base, current]);
  const stat = React.useMemo(() => diffStat(rows), [rows]);
  const shown = React.useMemo(() => (whole ? rows : collapseDiff(rows, 3)), [rows, whole]);
  const changed = stat.added + stat.removed;

  const bodyRef = React.useRef(null);
  const at = React.useRef({ current: -1, kind: "" }).current;
  /* The card shows the whole file, so a change can be a long way down. The
     counts step through them, one press at a time, wrapping at the end. */
  const jump = (kind) => {
    const rows = [...(bodyRef.current?.children ?? [])];
    /* A replaced line is a removal and an addition side by side, and an edited
       block is a run of them: stepping line by line stops several times in the
       same place. Jump between runs instead. */
    const blocks = [];
    rows.forEach((el, i) => {
      const changed = el.classList.contains("plus") || el.classList.contains("minus");
      if (!changed) return;
      const prev = rows[i - 1];
      if (prev && (prev.classList.contains("plus") || prev.classList.contains("minus"))) return;
      // a run counts for whichever kinds it actually contains
      const kinds = new Set();
      for (let e = el; e && (e.classList.contains("plus") || e.classList.contains("minus")); e = e.nextElementSibling) {
        kinds.add(e.classList.contains("plus") ? "plus" : "minus");
      }
      if (kinds.has(kind)) blocks.push(el);
    });
    if (!blocks.length) return;
    if (at.kind !== kind) { at.kind = kind; at.current = -1; }   // each count keeps its own place
    at.current = (at.current + 1 + blocks.length) % blocks.length;
    // scrolling to it is the whole feedback: the lines are already coloured,
    // and marking one again only added a box around text that reads fine
    blocks[at.current].scrollIntoView({ block: "center", behavior: "smooth" });
  };
  if (inline) {
    return (
      <div className="ex-diff inline">
        <div className="ex-diff-bar">
          <button className="ex-diff-n plus jump" onClick={() => jump("plus")} title={tr("ex.diffJump")}>+{stat.added}</button>
          <button className="ex-diff-n minus jump" onClick={() => jump("minus")} title={tr("ex.diffJump")}>−{stat.removed}</button>
          <span className="set-hint">{tr("ex.diffVsLoaded")} · {tr("ex.diffJump")}</span>
        </div>
        {/* The same highlighter the plain view uses, so a line reads as XML
            whether or not it changed; the marker column stays outside it so
            the text lines up and can still be copied as XML. */}
        {changed === 0 ? <p className="sys-note dim">{tr("ex.diffNone")}</p> : (
          <pre className="ex-diff-body inline mono xml" ref={bodyRef}>{shown.map((r, i) => (
            r.kind === "gap"
              ? <span className="dl gap" key={i}>{`    ⋯ ${tr("ex.diffGap").replace("{n}", String(r.count))}\n`}</span>
              : <span className={"dl " + (r.kind === "add" ? "plus" : r.kind === "del" ? "minus" : r.kind)} key={i}>
                  <span className="dl-mark">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</span>
                  {highlightXmlLine(r.text, i)}{"\n"}</span>
          ))}</pre>
        )}
      </div>
    );
  }
  return (
    <section className="ex-diff">
      <h4 className="ex-diff-title">{tr("ex.diffTitle")}
        {base != null && changed > 0 && <>
          <span className="ex-diff-n plus">+{stat.added}</span>
          <span className="ex-diff-n minus">−{stat.removed}</span>
        </>}
        {base != null && changed > 0 && (
          <button className="copy-btn ex-diff-toggle" onClick={() => setOpen((v) => !v)}>
            {open ? tr("ex.diffHide") : tr("ex.diffShow")}</button>
        )}
      </h4>
      {base == null ? <p className="sys-note dim">{tr("ex.diffNoBase")}</p>
        : changed === 0 ? <p className="sys-note dim">{tr("ex.diffNone")}</p>
        : (<>
          <p className="set-hint">{tr("ex.diffVsLoaded")}</p>
          {open && (<>
            <label className="tf-interval ex-diff-whole"><input type="checkbox" checked={whole}
              onChange={(e) => setWhole(e.target.checked)} /> {tr("ex.diffWhole")}</label>
            <pre className="ex-diff-body mono xml">{shown.map((r, i) => (
              r.kind === "gap"
                ? <span className="dl gap" key={i}>{`    ⋯ ${tr("ex.diffGap").replace("{n}", String(r.count))}\n`}</span>
                : <span className={"dl " + (r.kind === "add" ? "plus" : r.kind === "del" ? "minus" : r.kind)} key={i}>
                    <span className="dl-mark">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</span>
                    {highlightXmlLine(r.text, i)}{"\n"}</span>
            ))}</pre>
          </>)}
        </>)}
    </section>
  );
}

/* What the device was running before each submit. Kept in the same directory
   as the user's saved configurations but under its own type, so the two lists
   never show each other's files.

   Reloading one only replaces the document being edited -- getting it back
   onto the device is a submit like any other, which is itself snapshotted. */
function VersionHistory({ files, file = MAIN_RUN_FILE, onLoad, onDelete, busy, lang, tr }) {
  const [ask, setAsk] = React.useState(null);
  const [askDel, setAskDel] = React.useState(null);
  // the open file's own snapshots (Studio 2.368.0): run.xml's never mix with a list's
  const rows = snapshotsOf(files ?? [], file);
  return (
    <section className="ex-hist">
      <h4 className="ex-hist-title">{tr("ex.histTitle")}{!isMainRunFile(file) && <code className="xb-file">{file}</code>}
        {rows.length > 0 && <span className="ex-hist-n">{rows.length}</span>}
      </h4>
      <p className="set-hint">{tr("ex.histNote").replace("{n}", String(AUTO_SAVE_KEEP))}</p>
      {rows.length === 0 ? <p className="sys-note dim">{tr("ex.histEmpty")}</p> : (
        <ul className="ex-hist-list">
          {rows.map((f, i) => (
            <li key={f.name}>
              <span className="ex-hist-when mono">{formatSavedTime(Math.floor((f.saved ?? 0) / 1000), lang)}</span>
              {/* the newest is what the last submit replaced */}
              {i === 0 && <span className="ex-hist-tag">{tr("ex.histLatest")}</span>}
              <span className="ex-hist-size dim mono">{f.size ? fmtBytes(f.size) : ""}</span>
              <button className="copy-btn" disabled={!!busy} onClick={() => setAsk(f)}>
                {busy === f.name ? tr("ex.histLoading") : tr("ex.histLoad")}</button>
              <button className="icon-btn" disabled={!!busy} aria-label={tr("ex.histDel")}
                title={tr("ex.histDel")} onClick={() => setAskDel(f)}>✕</button>
            </li>
          ))}
        </ul>
      )}
      {askDel && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAskDel(null)}>
          <div className="modal modal-warn" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("ex.histDelTitle")}</div>
            <p className="modal-body">{tr("ex.histDelBody")}<br />
              <code className="cap-del-name">{formatSavedTime(Math.floor((askDel.saved ?? 0) / 1000), lang)}</code></p>
            <button className="opt drop" onClick={() => { const f = askDel; setAskDel(null); onDelete(f); }}>
              <span className="opt-name">{tr("common.delete")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAskDel(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
      {ask && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setAsk(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{tr("ex.histConfirm")}</div>
            <p className="modal-body">{tr("ex.histConfirmBody")}<br />
              <code className="cap-del-name">{formatSavedTime(Math.floor((ask.saved ?? 0) / 1000), lang)}</code></p>
            <button className="opt" onClick={() => { const f = ask; setAsk(null); onLoad(f); }}>
              <span className="opt-name">{tr("ex.histLoad")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setAsk(null)}>{tr("common.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function ExportTab({ runXml, baseline = null, problems, warnings = [], onGoto, onApplyXml, onApplied, docSource, docFile = MAIN_RUN_FILE, loggedIn, lang, t }) {
  const tr = t || ((k) => k);
  const [copied, setCopied] = useState(false);
  const [submit, setSubmit] = useState({ state: "idle", msg: "" }); // idle | sending | ok | error
  const [confirmSubmit, setConfirmSubmit] = useState(false); // show the "submit to device?" confirmation
  const [apply, setApply] = useState({ active: false, msg: "", warn: "" }); // device-side apply polling
  /* commit-confirm (agent.py): a submit the device rolls back by itself unless
     confirmed in time. The pending state is the device's, so a submit made by
     an automation shows here too, with the same two buttons. */
  const [hold, setHold] = useState(false);
  const [holdSecs, setHoldSecs] = useState(60);
  const [pending, setPending] = useState(null);
  const [pendingMsg, setPendingMsg] = useState("");
  const refreshPending = React.useCallback(async () => {
    try {
      const res = await fetch("/grism/task/get_pending_submit", { credentials: "include" });
      if (!res.ok) return;
      const p = await res.json();
      setPending(p.pending ? p : null);
    } catch { /* the next poll tells */ }
  }, []);
  /* every five seconds while signed in -- a submit made by an automation has
     to show up here too -- and every two while one is counting down */
  React.useEffect(() => {
    if (!loggedIn) return undefined;
    refreshPending();
    return everySeen(refreshPending, pending ? 2000 : 5000);
  }, [loggedIn, pending, refreshPending]);
  const settlePending = async (keep) => {
    try {
      const res = await fetch(keep ? "/grism/task/confirm_submit" : "/grism/task/rollback_submit", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error((await res.text()).trim().slice(0, 200) || "HTTP " + res.status);
      setPending(null); setPendingMsg(keep ? tr("ex.pendingDone") : tr("ex.pendingRolled"));
      setTimeout(() => setPendingMsg(""), 4000);
      if (!keep) pollApplyStatus();   // the device is loading the previous configuration again
    } catch (e) { setPendingMsg(String(e.message || e)); }
  };
  const [edit, setEdit] = useState(null); // null = read-only; string = editing draft
  const [applyErr, setApplyErr] = useState("");
  const [showSaved, setShowSaved] = useState(false);
  const [applyWarn, setApplyWarn] = useState([]);
  const diffCount = React.useMemo(() => {
    if (baseline == null) return 0;
    const d = diffStat(diffLines(baseline, runXml));
    return d.added + d.removed;
  }, [baseline, runXml]);
  const [history, setHistory] = useState([]);          // pre-submit snapshots
  const [histBusy, setHistBusy] = useState("");
  const [histErr, setHistErr] = useState("");

  const savePost = async (path, fields) => {
    const body = new URLSearchParams();
    Object.entries(fields).forEach(([k, v]) => body.set(k, v));
    const res = await fetch("/grism/task/" + path, { method: "POST", credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res;
  };
  const loadHistory = useCallback(async () => {
    if (!loggedIn) return [];
    try {
      const res = await fetch("/grism/task/get_save_xml_list", { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const all = savedConfigsFrom(await res.json());
      setHistory(all);
      return all;
    } catch { return []; }
  }, [loggedIn]);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  /* Keep what the device is running now, before it is replaced. The snapshot
     is of the device, not of the document being submitted: that is what makes
     the list a way back rather than a record of what was sent.

     It never blocks the submit. Failing to take a safety net is worth saying
     and not worth refusing to go on for. */
  const snapshotBeforeSubmit = async () => {
    try {
      // the file this submit replaces; a list's snapshot carries its name
      // (snapshotFile), and each file keeps its own AUTO_SAVE_KEEP
      const res = await fetch("/grism/task/get_running_file?filename=" + encodeURIComponent(docFile), { credentials: "include" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const current = await res.text();
      if (!current.trim()) return "";                      // nothing running yet: nothing to keep
      const all = await loadHistory();
      const name = buildSaveXmlName({
        type: AUTO_SAVE_TYPE,
        slot: nextSaveSlot(autoSaves(all)),
        timestamp: Date.now(),
        size: new TextEncoder().encode(current).length,
        description: isMainRunFile(docFile) ? "" : docFile,
      });
      await savePost("save_xml", { name, data: current });
      const after = await loadHistory();
      // prune oldest-first; one failing to go is not worth failing the submit
      for (const gone of autoSavesToPrune(snapshotsOf(after, docFile), AUTO_SAVE_KEEP)) {
        try { await savePost("del_xml", { name: gone }); } catch { /* next time */ }
      }
      await loadHistory();
      return "";
    } catch { return tr("ex.histSaveFailed"); }
  };

  const deleteVersion = async (f) => {
    setHistBusy(f.name); setHistErr("");
    try { await savePost("del_xml", { name: f.name }); await loadHistory(); }
    catch { setHistErr(tr("ex.histDelFailed")); }
    finally { setHistBusy(""); }
  };

  const loadVersion = async (f) => {
    setHistBusy(f.name); setHistErr("");
    try {
      const res = await savePost("get_save_xml", { name: f.name });
      const xml = await res.text();
      if (!xml.trim()) throw new Error("empty");
      onApplyXml(xml);                                     // throws if it will not parse
    } catch { setHistErr(tr("ex.histLoadFailed")); }
    finally { setHistBusy(""); }
  };
  const copy = () => { if (problems.length) return; navigator.clipboard?.writeText(runXml); setCopied(true); setTimeout(() => setCopied(false), 1400); };

  const startEdit = () => { setEdit(runXml); setApplyErr(""); setApplyWarn([]); };
  const cancelEdit = () => { setEdit(null); setApplyErr(""); setApplyWarn([]); };
  const formatEdit = () => {
    try { setEdit(formatXml(edit)); } catch { /* indent only; editErr reports syntax */ }
  };

  /* Checked as you type: a mistake shows up immediately rather than when a button
     is pressed, and the GRISM checks only run once the XML itself parses. */
  /* Structure, not just syntax: a well-formed document with no <run> in it
     used to leave "apply changes" enabled, and only failed once pressed. */
  const [schema, setSchema] = useState(undefined);
  useEffect(() => { loadRunSchema().then(setSchema); }, []);
  /* Validation is expensive -- a structural check is three parses of the whole
     document and the schema check two more -- and it used to run on the value
     as typed, with grismStructureError called twice over. A large config made
     every keystroke a visible stall. Validate the deferred value, so typing
     stays ahead of it, and compute the structural error once. */
  const deferredEdit = React.useDeferredValue(edit);
  const structErr = React.useMemo(
    () => (deferredEdit && deferredEdit.trim() ? grismStructureError(deferredEdit) : ""), [deferredEdit]);
  const xsdProblems = React.useMemo(
    () => (deferredEdit && deferredEdit.trim() && schema && !structErr ? validateAgainstXsd(deferredEdit, schema) : []),
    [deferredEdit, schema, structErr]);
  const editErr = React.useMemo(
    () => (deferredEdit && deferredEdit.trim()
      ? pageMsg(structErr, lang) || (xsdProblems.length ? xsdProblemLine(pageProblem(xsdProblems[0], lang)) : "")
      : ""), [deferredEdit, structErr, xsdProblems, lang]);
  const editIssues = React.useMemo(
    () => (deferredEdit && deferredEdit.trim() && !editErr ? grismXmlProblems(deferredEdit) : []), [deferredEdit, editErr]);
  const applyEdit = () => {
    try {
      // an edit to the document already open, so it goes on the undo stack
      const warnings = onApplyXml(edit, { keepHistory: true });
      setEdit(null); setApplyErr("");
      setApplyWarn(warnings || []);
    } catch (e) {
      setApplyErr(e.message || "couldn't parse the XML");
    }
  };

  const submitToDevice = async () => {
    if (problems.length || submit.state === "sending" || apply.active || edit !== null) return;
    setSubmit({ state: "sending", msg: "" });
    try {
      const snapWarn = await snapshotBeforeSubmit();
      setHistErr(snapWarn);
      // same-origin: the tool is served from the device, so a relative path
      // needs no host and shares the device's session cookie automatically.
      const body = new URLSearchParams();
      body.set("filename", docFile);
      body.set("data", runXml);
      if (hold) body.set("confirm", String(Math.min(3600, Math.max(10, Number(holdSecs) || 60))));
      const res = await fetch("/grism/task/submitxml", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        credentials: "include",
      });
      if (!res.ok) {
        const why = (await res.text()).trim();
        // 400: the device read the file and refused it (a chain naming a filter it would not find, a confirm already
        // pending) -- its reason is the message, and the sign-in has nothing to do with it
        const err = new Error(why ? deviceMsg(why.slice(0, 1200), lang) : `device responded ${res.status}`);
        err.refused = res.status === 400 && !!why;
        throw err;
      }
      if (hold) {
        try { const p = await res.json(); if (p?.pending) setPending(p); } catch { refreshPending(); }
      }
      setSubmit({ state: "idle", msg: "" });
      // the device now applies the config; lock the screen and poll for completion
      pollApplyStatus();
    } catch (e) {
      setSubmit({ state: "error", msg: e.message || "submit failed", refused: !!e.refused });
    }
  };

  // Locks the screen with an overlay; unlocks on completion, timeout, or
  // repeated request failure so the UI can never get stuck.
  const pollApplyStatus = async () => {
    setApply({ active: true, msg: "applying configuration…", warn: "" });
    const warn = await waitForDeviceApply((msg) => setApply({ active: true, msg, warn: "" }));
    setApply({ active: false, msg: "", warn });
    if (warn) return;
    setSubmit({ state: "ok", msg: "applied" });
    loadHistory();
    onApplied?.(); // config is now live on the device → clear dirty state
    setTimeout(() => setSubmit({ state: "idle", msg: "" }), 2500);
  };

  const submitLabel = problems.length ? tr("ex.fixToSubmit")
    : apply.active ? tr("ex.applying")
    : submit.state === "sending" ? tr("ex.submitting")
    : submit.state === "ok" ? tr("ex.applied")
    : submit.state === "error" ? tr("ex.retrySubmit")
    : tr("ex.submit");

  const editing = edit !== null;

  return (
    <div className="export-layout">
      {apply.active && (
        <div className="apply-overlay">
          <div className="apply-card">
            <div className="apply-spinner" />
            <div className="apply-msg">{deviceMsg(apply.msg, lang)}</div>
            <div className="apply-sub">{tr("ex.applyingToDevice")}</div>
          </div>
        </div>
      )}
      {confirmSubmit && (
        <div className="modal-scrim confirm-load-scrim" onClick={() => setConfirmSubmit(false)}>
          <div className={"modal" + (docSource === "template" ? " modal-warn" : "")} onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{docSource === "template" ? tr("ex.confirmTitleTmpl") : tr("ex.confirmTitle")}</div>
            <p className="modal-body">
              {docSource === "template" ? tr("ex.confirmBodyTmpl")
                : isMainRunFile(docFile) ? tr("ex.confirmBody") : tr("ex.confirmBodyFile").replace(/\{file\}/g, docFile)}
            </p>
            <label className="hold-row">
              <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} /> {tr("ex.confirmHold")}{" "}
              <input type="number" className="al-num" min="10" max="3600" value={holdSecs} disabled={!hold}
                onChange={(e) => setHoldSecs(e.target.value)} /> {tr("ex.confirmHoldSecs")}
            </label>
            {hold && <p className="modal-body dim">{tr("ex.confirmHoldDesc")}</p>}
            <button className={"opt" + (docSource === "template" ? " drop" : "")}
              onClick={() => { setConfirmSubmit(false); submitToDevice(); }}>
              <span className="opt-name">{docSource === "template" ? tr("ex.submitAnyway") : tr("ex.submitApply")}</span>
              <span className="opt-desc">{tr("ex.overwriteDesc")}</span>
            </button>
            <button className="opt-cancel" onClick={() => setConfirmSubmit(false)}>{tr("ex.cancel")}</button>
          </div>
        </div>
      )}
      <div className="export-main">
        {pending && (
          <div className="tmpl-banner pending-banner">
            <div className="tmpl-banner-text">
              <b>{tr("ex.pendingTitle")} · {pending.remaining} s</b>
              <span>{tr("ex.holdBody").replace("{file}", pending.filename || "run.xml").replace("{who}", pending.who || "?").replace("{s}", String(pending.remaining))}</span>
            </div>
            <button className="tmpl-btn on" onClick={() => settlePending(true)}>{tr("ex.pendingKeep")}</button>
            <button className="tmpl-btn" onClick={() => settlePending(false)}>{tr("ex.pendingRollback")}</button>
          </div>
        )}
        {pendingMsg && <p className="set-hint ok pending-msg">{pendingMsg}</p>}
        <div className="xb-head">
          <span className="xb-title">{tr("ex.completeRun")} <code className="xb-file">{docFile}</code>{editing && <span className="xb-editing"> · {tr("ex.editing")}</span>}</span>
          {/* Edited, and the card shows the whole file as a diff -- the last
              look before submitting is at this card, and there is nothing to
              choose between: unedited it is the XML, as it always was. The
              counts live on the diff's own bar, not here as well. */}
          <div className="xb-actions">
            {/* same button order in both states, and the same order the device
                settings page uses: edit/cancel · format · copy · primary action */}
            <button className="copy-btn" onClick={editing ? cancelEdit : startEdit}>
              {editing ? tr("ex.cancel") : tr("ex.edit")}</button>
            <button className="copy-btn" disabled={!editing} onClick={formatEdit}>{tr("ex.format")}</button>
            <button className="copy-btn" disabled={!editing && problems.length > 0}
              onClick={() => { if (editing) { navigator.clipboard?.writeText(edit); setCopied(true); setTimeout(() => setCopied(false), 1400); } else copy(); }}>
              {copied ? tr("ex.copied") : (!editing && problems.length) ? tr("ex.fixToCopy") : tr("ex.copy")}</button>
            {editing
              ? <button className="submit-btn" disabled={!!editErr} onClick={applyEdit}>{tr("ex.applyChanges")}</button>
              : loggedIn && (
                <button className={"submit-btn" + (submit.state === "error" ? " err" : submit.state === "ok" ? " ok" : "")}
                  disabled={problems.length > 0 || submit.state === "sending" || apply.active}
                  onClick={() => setConfirmSubmit(true)}>{submitLabel}</button>
              )}
          </div>
        </div>
        {editing
          ? (
            <XmlEditor value={edit} onChange={setEdit} className="xml-editor-flex" />
          )
          : diffCount > 0
            ? <XmlDiff base={baseline} current={runXml} tr={tr} inline />
            : <XmlView xml={runXml} />}
      </div>
      <aside className="export-side">
        {!editing && <div className={"pane-validity " + (problems.length ? "bad" : warnings.length ? "warn" : "ok")}>
          <span className="dot" />{problems.length ? `${problems.length} ${problems.length>1?tr("ex.issues"):tr("ex.issue")}` : warnings.length ? `${warnings.length} ${warnings.length>1?tr("ex.warningsWord"):tr("ex.warningWord")} ${tr("ex.canSubmit")}` : tr("ex.readyExport")}
        </div>}
        {editing && <div className="edit-help">
          <p>{tr("ex.editHelp")}</p>
          {/* live feedback while typing: syntax first, then the GRISM checks */}
          {editErr && <p className="submit-note err">{tr("set.xmlInvalid")}: {editErr}
            {xsdProblems.length > 1 && <> ({xsdProblems.length} {tr("ex.issues")})</>}</p>}
          {!editErr && editIssues.length > 0 && (
            <p className="submit-note warn">{editIssues.length} {editIssues.length > 1 ? tr("ex.issues") : tr("ex.issue")}:{" "}
              {editIssues.slice(0, 3).map((p) => problemLine(pageProblem(p, lang))).join("; ")}{editIssues.length > 3 ? "…" : ""}</p>
          )}
          {!editErr && editIssues.length === 0 && <p className="submit-note ok">{tr("ex.xmlOk")}</p>}
          {applyErr && <p className="submit-note err">{tr("ex.cantApply")}: {pageMsg(applyErr, lang)}. {tr("ex.fixTryAgain")}</p>}
        </div>}
        {!editing && applyWarn.length > 0 && <p className="submit-note warn">{tr("ex.appliedWith")} {applyWarn.length} {applyWarn.length>1?tr("ex.warningsWord"):tr("ex.warningWord")}: {applyWarn.slice(0,3).map((w) => pageMsg(w, lang)).join("; ")}{applyWarn.length>3?"…":""}</p>}
        {!editing && apply.warn && <p className="submit-note warn">{deviceMsg(apply.warn, lang)}</p>}
        {!editing && submit.state === "error" && <p className="submit-note err">{tr("ex.submitFailed")}: {pageMsg(submit.msg, lang)}{submit.refused ? "" : ". " + tr("ex.checkSignedIn")}</p>}
        {!editing && submit.state === "ok" && <p className="submit-note ok">{tr("ex.appliedLive")} <code>{docFile}</code>.</p>}
        {!editing && problems.length > 0 && <ul className="problem-list">
          {problems.map((p, i) => <li key={i} onClick={() => onGoto(p.scope)}><code>{p.scope}</code> {p.label ? <b>{p.label}</b> : null} — {pageMsg(p.msg, lang)}</li>)}
        </ul>}
        {!editing && warnings.length > 0 && <ul className="problem-list warn-list">
          {warnings.map((p, i) => <li key={i} onClick={() => onGoto(p.scope)}><code>{p.scope}</code> {p.label ? <b>{p.label}</b> : null} — {pageMsg(p.msg, lang)}</li>)}
        </ul>}
        {!editing && problems.length === 0 && submit.state === "idle" && applyWarn.length === 0 && <p className="export-ok">{tr("ex.allValidate")}</p>}
        {loggedIn && !editing && <>
          {/* Folded away by default: it is a place to go when something is
              wanted from it, not something to read on the way past. */}
          <section className="ex-hist ex-saved">
            <button className={"ex-fold" + (showSaved ? " on" : "")} aria-expanded={showSaved}
              onClick={() => setShowSaved((v) => !v)}>
              <span className="ex-fold-caret" aria-hidden="true">{showSaved ? "▾" : "▸"}</span>
              {tr("sv.title")}
            </button>
            <SavedConfigs runXml={runXml} onLoadXml={onApplyXml} lang={lang} inline
              open={showSaved} onClose={() => setShowSaved(false)} t={t} />
          </section>
          {histErr && <p className="submit-note warn">{histErr}</p>}
          <VersionHistory files={history} file={docFile} onLoad={loadVersion} onDelete={deleteVersion} busy={histBusy} lang={lang} tr={tr} />
        </>}
      </aside>
    </div>
  );
}

