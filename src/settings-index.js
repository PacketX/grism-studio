/* What there is to set under Settings, for its search (2.458.0; the user: GRISM系統 設定 新增搜尋功能).

   One entry per card, in the order of the page:
     s  the section it is in            t  its title's key ("=Text" for a title that is not translated)
     need  what the device or the account must have for the card to be there (settingsNeeds() in GrismStudio.jsx says)
     n  the keys of its notes           w  other words people look for it by, both languages
     f  its fields: a label's key, or [key, words] -- the name the device's configuration gives it and other words
   test.js reads the page's source and fails when a card or a label of it is missing here. */
export const SETTINGS = [
  { s: "system", t: "set.mgmtIP", w: "management ip M0 M1 mgmt 管理 IP 管理埠 改 IP ifcfgs route 路由",
    f: ["set.ip", ["set.netmask", "subnet mask"], ["set.gateway", "gateway default route 預設閘道"], ["set.eth", "eth0 nic"], "set.enabled"] },
  { s: "system", t: "set.xtTitle", need: "xtunnel", n: ["set.xtNote"], w: "ft encapsulation 封裝 3060 3070",
    f: ["set.xtPort", "set.ip", "set.netmask", "set.gateway"] },
  { s: "system", t: "stg.title", n: ["stg.note"], w: "storage H1 H2 disk usb nfs mount 掛載 硬碟 磁碟",
    f: ["stg.dev", "stg.type", "stg.options", "stg.space", "stg.server", "stg.path", "stg.vers", "stg.client", "stg.test"] },
  { s: "system", t: "set.timeServers", n: ["set.timeServersNote"], w: "ntp clock 校時 對時 時間",
    f: [["set.primary", "timeServer"], ["set.secondary", "timeServer2"]] },
  { s: "system", t: "set.timezone", w: "timezone clock 時間", f: ["set.timezone"] },
  { s: "system", t: "set.nameServers", w: "dns resolver 網域名稱", f: [["set.primary", "resolveNameServer"], ["set.secondary", "resolveNameServer2"]] },
  { s: "system", t: "set.power", n: ["set.powerNote"], f: [["set.reboot", "reboot restart 重開機 重啟"], ["set.halt", "shutdown power off halt 關閉"]] },

  { s: "ports", t: "set.jumpPorts", n: ["set.portsNote"], w: "interface port 埠 網口",
    f: ["set.ifidx", "set.portMac", "tf.link", ["tf.speed", "1G 10G 25G 100G"], ["tf.desc", "description alias 名稱"], ["set.portSide", "wan lan side 內網 外網"], "set.enabled",
      ["set.bypassPair", "lan bypass relay 旁路"]] },
  { s: "ports", t: "set.speedTitle", need: "speed", n: ["set.speedNote"], w: "1G 10G sfp sfp+ qlm" },
  { s: "ports", t: "set.portModeTitle", need: "portMode", n: ["set.portModeNote"], w: "qsfp56 qsfp breakout 4x25G 2x50G 1x100G 4x10G",
    f: ["set.portModeNow", "set.portModeBoard", "set.portModeLane", "set.portModePort", "set.portModeProto", "set.portModeSpeed", "set.portModeLanes", "=FEC"] },
  { s: "ports", t: "set.vport", n: ["set.vportNote"], w: "vport vlan", f: ["set.vportName", "set.vportPorts", ["set.vportVlan", "vlan id"], "set.vportAdd"] },
  { s: "ports", t: "set.swMap", need: "swMap", n: ["set.swMapNote"], w: "sdn grism-a cpss vport trunk",
    f: ["set.swIp", "set.swUser", "set.swPass", "set.swInterval", "set.swAgentPort", "set.swVport", "set.swPort", "set.swPortNo"] },

  { s: "switchif", t: "set.cpssSvc", need: "cpss", n: ["set.cpssSvcNote"], w: "marvell switch", f: ["set.cpssBoot", ["set.cpssRestart", "restart 重啟"]] },
  { s: "switchif", t: "set.switchIf", need: "cpss", n: ["set.switchIfNote"], f: ["set.switchMode"] },
  { s: "switchif", t: "set.ga.title", need: "switchGrisma", n: ["set.ga.note"], w: "grism-a extend_grism vport 40G 100G",
    f: ["set.ga.cage", "tf.speed", "=FEC", "set.ga.ports", ["set.ga.vlan", "vlan_id_start"], "set.ga.pick", "set.ga.ip", "set.swUser", "set.swPass"] },
  { s: "switchif", t: "set.switchPorts", need: "switchNormal", w: "V0 V1 vport sfp gbic optics 光模組",
    f: ["set.switchPort", "tf.link", ["tf.speed", "1G 10G 25G 40G 100G"], "=FEC", "set.switchGbicPn", "set.switchGbicSn", ["set.switchRx", "dBm 光功率"], ["set.switchTx", "dBm 光功率"], "set.enabled"] },
  { s: "switchif", t: "set.switchCustom", need: "switchCustom", n: ["set.switchCustomNote"], w: "custom.config" },

  { s: "packet", t: "set.flow", n: ["set.flowNote", "set.flowSizeNote", "set.ctryLocalNote"], w: "flow session table 連線表 會談",
    f: [["set.flowV4", "flow"], ["set.flowV6", "flowv6"], ["set.flowV4Size", "flowCacheBaseSize"], ["set.flowV6Size", "flowv6TableSize"], ["set.flowTimeouts", "timeout"],
      ["set.lgActive", "active_timeout"], ["set.lgInactive", "inactive_timeout"], ["set.lgFinRst", "tcp_fin_rst_timeout"],
      ["set.ctryLocal", "country geoip 國家 國別 國籍"], ["set.ctryLocalNets", "countryLocalNetworks 國別"], ["set.ctryPorts", "country 國家 國別 國籍"], ["set.ctryPortsLabel", "countryPorts"]] },
  { s: "packet", t: "set.dedup", n: ["set.dedupNote"], w: "duplicate dedup 重複封包", f: [["set.dedupOn", "deduplication"], ["set.dedupPorts", "deduplicationPorts"]] },
  { s: "packet", t: "set.reassembly", n: ["set.reassemblyNote", "set.quicInitNote"], w: "fragment",
    f: [["set.ipFrag", "ipFragmentCorrelation"], ["set.tcpSeg", "tcpSegmentDataReassemble"], ["set.quicInit", "quicInitialReassemble http3"], ["set.sctpChunk", "sctpDataChunkReconstruct"]] },
  { s: "packet", t: "set.liveUpdate", n: ["set.liveUpdateNote"], w: "gdp list blacklist 黑名單 清單 即時載入", f: [["set.liveUpdateOn", "tryRunXmltoGdp"]] },
  { s: "packet", t: "set.inTunnels", n: ["set.inTunnelsNote"], w: "tunnel decapsulation 解封裝 in-tunnels",
    f: ["=GTP", "=GRE", "=IPV4", "=VXLAN", "=MPLS_IN_UDP", "=MPLS_IN_GRE", "=L2MPLS_IN_UDP", "=L2MPLS_IN_GRE"] },
  { s: "packet", t: "set.heartbeat", n: ["set.heartbeatNote"], w: "inline health check 心跳 偵測",
    f: ["set.hbEnable", ["set.hbFrequency", "interval frequency 頻率"], ["set.hbTimeouts", "maxAllowTimeouts"], "set.hbTargets", "set.hbSend", "set.hbReceive", "set.hbPacket", "tf.desc"] },
  { s: "packet", t: "set.mec", n: ["set.mecNote"], w: "mec lte 4g 5g s1ap ngap gtp cell imsi 行動 基地台 邊緣運算",
    f: [["set.mecEnable", "s1cCorrelation flowExtensionGtpTunnelhdr"], ["set.mecNrCell", "cell id"], ["set.mecNrCellBits", "nrCellIdentityBits"], "set.mecSweep",
      ["set.mecCron", "s1apItemsClearIdleCron"], ["set.mecIdleMax", "s1apItemsClearIdleMax"], ["set.sdwanTemplate", "template 範本 範例"]] },
  { s: "packet", t: "set.sdwan", n: ["set.sdwanNote"], w: "sdwan overlay vxlan gre l2gre 加密", f: ["set.sdwanEnable", "set.sdwanPorts", ["set.sdwanEncrypt", "encryption"], "set.sdwanEncryptOn", ["set.sdwanKeyTimeout", "encapsulationEncryptKeyTimeout"], ["set.sdwanTemplate", "template 範本 範例"]] },
  { s: "packet", t: "set.flowServices", n: ["set.flowServicesNote"], w: "service 協定 埠號", f: ["set.fsName", "set.fsPorts", "set.fsAddPort", "set.fsAddService"] },

  { s: "modules", t: "mod.title", w: "module mec breakout 分流 套用 解除" },

  { s: "auth", t: "set.acct", need: "admin", n: ["set.acctNote"], w: "user account login 使用者 帳戶 登入", f: ["set.acctUser", ["set.acctRole", "level privilege role 等級"], "set.acctPassword", ["set.acctAdd", "create user"]] },
  { s: "auth", t: "set.acctChangePw", w: "password 修改密碼 改密碼", f: ["set.acctOldPassword", "set.acctNewPassword", "set.acctConfirm"] },
  { s: "auth", t: "=RADIUS", need: "admin", w: "aaa login server 登入伺服器 驗證伺服器", f: ["set.authUse", "set.authServer", "set.bkPort", ["set.authSecret", "shared secret key"]] },
  { s: "auth", t: "=TACACS+", need: "admin", w: "tacacs aaa login server 登入伺服器 驗證伺服器", f: ["set.authUse", "set.authServer", "set.bkPort", ["set.authSecret", "shared secret key"]] },
  { s: "auth", t: "set.llTitle", need: "admin", n: ["set.llNote"], w: "local login 本機登入 來源" },
  { s: "auth", t: "set.tokTitle", need: "admin", n: ["set.tokNote"], w: "token bearer automation 自動化 api key 金鑰", f: ["set.tokName", "set.tokHosts", "set.tokExpiresDays", "set.tokCreate"] },

  { s: "logging", t: "=NetFlow", n: ["set.lgNetflowNote"], w: "ipfix v5 v9 v10 collector 流量紀錄", f: ["set.lgEnable", "set.lgPort", "set.lgVersion", "set.lgCollector", "set.lgFilter"] },
  { s: "logging", t: "set.lgSyslogTitle", n: ["set.lgSyslogNote"], w: "syslog matched collector siem 命中 log 日誌",
    f: ["set.lgEnable", "set.lgPort", "set.lgSystemEvents", "set.lgMatchedFields", "set.lgMatchedOpts", ["set.mlogDedupOn", "matchedLogDedup"], ["set.mlogInterval", "matchedLogInterval"],
      ["set.mlogBlockedOn", "matchedLogBlocked"], "set.lgAddSystem", "set.lgAddMatched", "set.lgCollector", "set.lgFilter"] },
  { s: "logging", t: "set.lgDns", n: ["set.lgDnsNote"], w: "dns query log syslog 查詢 日誌", f: ["set.lgEnable", "set.lgActive", "set.lgInactive", "set.lgResponseOnly", "set.lgNoErrorOnly", "set.lgCollector", "set.lgFilter"] },
  { s: "logging", t: "set.lgHttp", n: ["set.lgHttpNote"], w: "http url log syslog 日誌", f: ["set.lgEnable", "set.lgCollector", "set.lgFilter"] },
  { s: "logging", t: "set.lgTls", n: ["set.lgTlsNote"], w: "ssl sni ja4 fingerprint log syslog reassembly 指紋 日誌 重組", f: [["set.lgKex", "post-quantum pqc cbom ipsec ike 後量子"], "set.lgEnable", "set.lgCollector", "set.lgFilter"] },

  { s: "alerts", t: "set.alerts", n: ["set.alertsNote"], w: "alert threshold 警報 警告",
    f: ["set.alThreshold", "set.alClear", "set.alMinPps", "set.alSustain", "alert.r.cpu", "alert.r.memory", "alert.r.disk", ["alert.r.temperature", "overheat 過熱"], "alert.r.fan",
      ["alert.r.in_drops", "drop loss"], "alert.r.rx_queue", "alert.r.mec_table", "alert.r.list_load", "alert.r.service_down", "alert.r.grism_zombie"] },
  { s: "alerts", t: "set.trapTitle", n: ["set.trapNote"], w: "snmp trap mib 網管 162", f: ["set.trapHost", "set.bkPort", "set.trapCommunity", "set.trapAdd", "set.trapTest"] },
  { s: "alerts", t: "set.mailTitle", n: ["set.mailNote"], w: "smtp email mail 郵件 寄信 信箱",
    f: ["set.mailEnable", ["set.mailServer", "gmail"], ["set.mailSecurity", "starttls ssl tls"], "set.bkPort", "set.mailUser", "set.mailPass", "set.mailFrom", "set.mailTo", "set.mailCleared", "set.mailVerify", "set.mailLang", "set.mailTest"] },
  { s: "alerts", t: "set.whTitle", n: ["set.whNote"], w: "webhook http post slack teams", f: ["set.tokName", "set.whUrl", "set.whSecret", "set.whKinds", "set.whAdd", "set.whTest"] },

  { s: "services", t: "set.services", w: "daemon ssh sshd ftp ftpd nginx snmpd pywww grism packetx_trap_dispatcher busybox python version 開關",
    f: ["set.service", "set.svcState", "set.svcPorts", ["set.svcVersion", "version"], "tf.desc", "set.enabled"] },
  { s: "services", t: "set.sdTitle", need: "syslogd", n: ["set.sdNote"], w: "fortigate fortinet firewall block 封鎖 防火牆",
    f: ["set.sdEnable", "set.sdPort", ["set.sdFilter", "fortinet_5t_block_filter_id"], ["set.sdLive", "fortinet_5t_block_live_seconds hold"]] },
  { s: "services", t: "set.upTitle", n: ["set.upNote", "set.upMmdbNote"], w: "upload component studio pywww ssh mmdb country database 國別資料庫 國家資料庫 geoip", f: ["set.upTarget", "set.upFile", "set.upGo"] },
  { s: "services", t: "set.svcExtras", n: ["set.svcExtrasNote", "set.xmlrpcNote"], w: "xmlrpc 9125 ftp backup 自動備份 定時備份",
    f: [["set.localhostOnly", "xmlrpc localhost_only"], ["set.bkHost", "backup 備份"], ["set.bkPort", "backup 備份"], ["set.bkUser", "backup 備份"], ["set.bkPass", "backup 備份"], ["set.bkDir", "backup 備份"], ["set.bkCron", "backup crontab schedule 備份 定時"]] },
  { s: "services", t: "set.mgmtAccess", need: "admin", w: "allow list whitelist acl iptables 白名單 允許來源 連線限制" },
  { s: "services", t: "set.snmp", n: ["set.snmpNote"], w: "snmp mib oid v2c v3 網管",
    f: [["set.readCommunity", "community"], ["snmp.v3Title", "usm"], "snmp.v3Name", "snmp.v3Level", ["snmp.v3Auth", "sha md5"], "snmp.v3AuthPass", ["snmp.v3Priv", "aes des"], "snmp.v3PrivPass", "snmp.v3Add", ["snmp.exTitle", "oid mib"]] },
  { s: "services", t: "dbg.title", n: ["dbg.note"], w: "debug core dump crash engine 引擎 當機 除錯", f: [["dbg.restart", "restart engine 重啟引擎"], "dbg.coreOn", "dbg.coreFile", "dbg.copyIdent"] },

  { s: "backup", t: "set.bkTake", need: "admin", n: ["set.bkTakeNote"], w: "backup export 匯出設定", f: ["set.bkCreate", "set.bkDownload"] },
  { s: "backup", t: "set.bkRestore", need: "admin", n: ["set.bkRestoreNote"], w: "restore import 匯入設定 復原", f: ["set.bkRestoreGo"] },
  { s: "backup", t: "set.bkFactory", need: "admin", n: ["set.bkFactoryNote"], w: "factory default reset 恢復原廠 重置", f: ["set.factoryKeepIp", "set.bkFactoryGo"] },
  { s: "firmware", t: "set.fwCurrent", need: "admin", w: "firmware version model serial 版本 型號 序號", f: ["set.fwRevision"] },
  { s: "firmware", t: "set.fwBack", need: "fwBack", n: ["set.fwBackNote"], w: "rollback downgrade previous 降版 退版 還原韌體" },
  { s: "firmware", t: "set.fwManual", need: "admin", n: ["set.fwManualNote"], w: "firmware upload upgrade 上傳韌體 升級", f: ["set.fwUpload"] },
  { s: "firmware", t: "set.fwOnline", need: "admin", n: ["set.fwOnlineNote"], w: "firmware upgrade 升級", f: ["set.fwServer", "set.fwServerPort", "set.fwCheck"] },
  { s: "raw", t: "set.rawXml", n: ["set.rawNote"], w: "xml configset config.json 設定檔" },
];

export const SETTING_SECTIONS = { system: "set.system", ports: "set.interfaces", switchif: "set.switchIf", packet: "set.packet", modules: "set.modules", auth: "set.auth",
  logging: "set.logging", services: "set.services", alerts: "set.alerts", backup: "set.backup", firmware: "set.firmware", raw: "set.rawXml" };

const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase();
const isCjk = (s) => /[\u3400-\u9fff]/.test(s);
/* A Latin word is looked for from its start ("ip" is not in "description"); Chinese anywhere, spaces aside
   ("IP位址" finds "IP 位址"). */
const has = (text, word) => {
  const x = norm(text);
  if (isCjk(word)) return x.replace(/\s+/g, "").includes(word);
  for (let i = x.indexOf(word); i >= 0; i = x.indexOf(word, i + 1)) if (i === 0 || !/[a-z0-9]/.test(x[i - 1]) || !/[a-z0-9]/.test(word[0])) return true;
  return false;
};
/* A name of the device's configuration: any part of it, from three letters on (gdp in tryRunXmltoGdp). */
const hasName = (words, word) => has(words, word) || (word.length >= 3 && norm(words).split(/\s+/).some((x) => x.includes(word)));
const isName = (words, word) => norm(words).split(/\s+/).includes(word);          // the whole of one of them
/* A label as it reads on the page, without its placeholders and the + of an "add" button. */
export const settingText = (key, t) => (key[0] === "=" ? key.slice(1) : t(key)).replace(/\{\w+\}/g, "").replace(/^\+\s*/, "").replace(/\s+/g, " ").trim();
const cutAround = (text, word) => {
  const i = Math.max(0, norm(text).indexOf(word)), a = Math.max(0, i - 24), b = Math.min(text.length, i + 56);
  return (a ? "…" : "") + text.slice(a, b).trim() + (b < text.length ? "…" : "");
};

/* The cards a query finds: every word of it must be somewhere on the card (its section's name counts), in the page's
   language or the other one (`list`, `sections`: GRISM Manager's own, manager/mgr-settings-index.js). Without a query, every card the device has, as a list of what there is to set.
   -> [{s, t, title, section, fields: [{key, text, name}], note, score}] */
export function searchSettings(query, t, tOther = t, needs = {}, list = SETTINGS, sections = SETTING_SECTIONS) {
  const words = norm(query).split(/[\s,，、]+/).filter(Boolean);
  const out = [];
  list.forEach((c, order) => {
    if (c.need && needs[c.need] === false) return;
    const title = settingText(c.t, t), section = settingText(sections[c.s], t);
    const row = { s: c.s, t: c.t, title, section, fields: [], note: "", onTitle: words.length === 0, score: 0, order };
    const about = c.n ? cutAround(settingText(c.n[0], t), "") : "";
    if (!words.length) { out.push({ ...row, note: about }); return; }
    const fields = (c.f ?? []).map((f) => (Array.isArray(f) ? f : [f, ""])).map(([key, w]) => ({ key, w, text: settingText(key, t), hits: 0, name: "" }));
    let score = 0;
    const titled = words.filter((word) => has(title, word) || has(settingText(c.t, tOther), word));
    for (const word of words) {
      let best = 0;
      const titles = [title, settingText(c.t, tOther)];
      row.onTitle ||= titles.some((x) => has(x, word));
      if (titles.some((x) => norm(x) === word)) best = 140;
      else if (titles.some((x) => norm(x).startsWith(word))) best = 110;
      else if (titles.some((x) => has(x, word))) best = 100;
      for (const f of fields) {
        const label = has(f.text, word) || has(settingText(f.key, tOther), word), name = !label && hasName(f.w, word);
        if (!label && !name) continue;
        if (titled.length === words.length || !titled.includes(word)) f.hits += 1;
        best = Math.max(best, label ? 70 : isName(f.w, word) ? 75 : 50);
        if (name) f.name ||= f.w.split(/\s+/).find((x) => /^[a-z][a-z0-9]*([A-Z_]|v6$)/.test(x) && norm(x).includes(word)) ?? "";
      }
      if (hasName(c.w ?? "", word)) best = Math.max(best, isName(c.w, word) ? 80 : 60);
      if (!best && (has(section, word) || has(settingText(sections[c.s], tOther), word))) best = 10;
      if (!best) for (const n of c.n ?? []) if (has(t(n), word) || has(tOther(n), word)) { best = 20; if (has(t(n), word)) row.note ||= cutAround(t(n), word); break; }
      if (!best) return;
      score += best;
    }
    const most = Math.max(0, ...fields.map((f) => f.hits)), seen = new Set();
    row.fields = fields.filter((f) => f.hits && f.hits === most && !seen.has(f.text) && seen.add(f.text)).map(({ key, text, name }) => ({ key, text, name }));
    row.note ||= about;
    row.score = score / words.length;
    out.push(row);
  });
  return words.length ? out.sort((a, b) => b.score - a.score || a.order - b.order) : out;
}
