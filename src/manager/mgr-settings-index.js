/* What there is under the manager's 設定, for its search (Studio 2.462.0; the user, 2026-12-24: 設定這邊新增搜尋). One entry per card,
   as settings-index.js has them for a GRISM: s the page, t the card's title, need the level it takes ("bypass": and that feature on), n its notes, w other words,
   f its fields. test.js reads the pages' source and fails when a card is missing here. */
import { NOTICE_GROUPS, noticeItemKey } from "./mgr-core.js";

const NOTICE_WORDS = { bypass: "bypass heartbeat 旁路 心跳 切換", node: "alert 告警 離線 節點", work: "job result 失敗 變更 登入失敗", host: "disk service 硬碟 主機", behaviour: "netflow scan flood 掃描 洪水", threat: "threat ioc 情資 惡意", syslog: "matched blacklist 黑名單 命中" };
export const MGR_SETTINGS = [
  { s: "settings", t: "set.network", need: "admin", w: "ip address dhcp gateway nat ipmi bmc idrac 管理 IP 位址 改 IP 閘道 網路",
    f: [["host.mgmt", "management 管理埠"], ["host.mode", "dhcp static 靜態"], "host.addr", ["host.gw", "gateway"], ["host.nat", "nat masquerade 轉址"], ["host.bmc", "ipmi idrac 帶外管理"]] },
  { s: "settings", t: "host.ntp", need: "admin", n: ["host.ntpHint"], w: "ntp clock time 時間 對時", f: ["host.ntpServers"] },
  { s: "settings", t: "host.syslog", need: "admin", n: ["host.syslogHint"], w: "log collector 紀錄 日誌", f: ["host.server", "host.port", "host.proto"] },
  { s: "settings", t: "host.access", need: "admin", n: ["host.accessHint"], w: "whitelist firewall ssh https 白名單 來源限制 防火牆", f: ["host.src", "host.sport", "host.dport"] },
  { s: "settings", t: "auth.title", need: "admin", w: "tacacs tacacs+ radius ldap 登入伺服器 認證 驗證", f: ["auth.server", "host.port", ["auth.secret", "shared key 金鑰"], "auth.timeout", "auth.defaultPriv", "auth.localHosts", "auth.try"] },
  { s: "settings", t: "feed.title", need: "admin", w: "api key threat intelligence 情資 金鑰", f: ["feed.host", ["feed.key", "api key"], ["feed.threats", "threat lists 威脅名單"], ["feed.threats.urls", "url 網址 不計算"], ["feed.except", "squarespace exclude ignore whitelist 排除 例外 白名單 不計算"]] },
  { s: "settings", t: "probe.title", need: "admin", n: ["probe.lead", "probe.certsHint", "probe.tlsHint", "probe.sshHint", "probe.macsHint", "probe.namesHint", "probe.snmpHint"], w: "snmp community sysdescr 型號 ssh openssh mac oui vendor arp hostname netbios mdns pqc post-quantum 後量子 主機名稱 廠商 製造商 certificate cbom tls scan probe 憑證 到期 金鑰 掃描 主動", f: [["probe.certs", "certificate expiry 憑證到期"], ["probe.tls", "weak cipher tls 1.0 1.1 弱加密 舊版"], ["probe.macs", "mac maker vendor 廠商 製造商"], ["probe.names", "hostname 主機名稱"], ["probe.dns", "dns reverse 反查"], ["probe.snmp", "snmp model 型號 設備描述"], ["probe.community", "snmp community"], ["probe.nets", "network range 範圍"], ["probe.skip", "exclude 排除"]] },
  { s: "settings", t: "vmp.title", need: "admin", n: ["vmp.lead"], w: "vmware esxi vcenter vsphere proxmox pve vm hypervisor 虛擬機 虛擬化", f: [] },
  { s: "settings", t: "mcp.title", need: "admin", n: ["mcp.lead", "mcp.trust"], w: "ai agent mcp claude cursor token certificate 人工智慧 權杖 憑證 工具", f: ["mcp.on", "mcp.tokens", ["mcp.new", "token"], ["mcp.new", "propose change capture approve 提議 核准 變更 側錄"], ["mcp.renew", "certificate san"]] },
  { s: "settings", t: "set.policy", n: ["set.policyLead", "set.lockoutNote"], w: "password 密碼 複雜度 鎖定", f: ["set.minLength", "set.minClasses", ["set.maxAge", "expire 到期"], "set.notUsername"] },
  { s: "settings", t: "set.about", n: ["set.aboutBody"], w: "version 版本" },
  { s: "settings", t: "fr.title", need: "admin", n: ["fr.lead"], w: "factory reset default 出廠 清除 重設", f: ["fr.admin", "fr.pw"] },
  ...NOTICE_GROUPS.map((g) => ({ s: "notices", t: "nt.grp." + g.id, need: "config", n: [`nt.grp.${g.id}.note`], w: "notification bell 通知 鈴鐺 " + NOTICE_WORDS[g.id], f: g.items.length > 1 ? g.items.map(noticeItemKey) : [] })),
  { s: "notices", t: "nt.mutes", need: "config", n: ["nt.mutesLead"], w: "mute muted 靜音 恢復通知" },
  { s: "plugins", t: "pl.title", need: "admin", n: ["pl.lead"], w: "plugin feature netflow syslog filterlist bypass failover 旁路 切換 install enable disable clickhouse 套件 外掛 安裝 啟用 停用 過濾清單", f: ["pl.enable", "pl.disable", "pl.drop"] },
  { s: "plugins", t: "lic.title", need: "admin", n: ["lic.lead"], w: "license licence serial key trial activate expire 序號 啟用 試用 到期 主機碼 續約 付費", f: ["lic.host", "lic.have", "lic.paste"] },
  { s: "firmware", t: "fw.host", need: "admin", n: ["fw.hostLead"], w: "manager upgrade update 平台升級 平台更新 更新平台 版本", f: ["fw.hostUpload"] },
  { s: "firmware", t: "fw.batch", need: "admin", n: ["fw.batchLead", "fw.imagesLead"], w: "firmware image upgrade 韌體 映像 升級", f: ["fw.images", "fw.upload"] },
  { s: "firmware", t: "fw.jobs", need: "admin", w: "job history 工作 紀錄" },
  { s: "backups", t: "bk.now", need: "admin", n: ["bk.nowLead"], w: "backup restore 立即備份 上傳備份", f: ["bk.hostName", "bk.hostUpload"] },
  { s: "backups", t: "bk.daily", need: "admin", w: "schedule daily 排程 自動備份 定時備份 每天備份 備份時間", f: ["bk.dailyOn", "bk.time", "bk.keep", "bk.keepHost"] },
  { s: "backups", t: "bk.list", need: "admin", w: "restore download 還原 下載 備份檔" },
  { s: "backups", t: "bk.jobs", need: "admin", w: "job history 工作 紀錄" },
  { s: "files", t: "fm.title", n: ["fm.lead"], w: "pcap capture file 側錄 檔案 下載" },
  { s: "files", t: "ns.title", need: "admin", n: ["ns.lead"], w: "nfs h2 storage 儲存空間 掛載", f: ["ns.dir", "ns.enable"] },
  { s: "px:filterlist", t: "fl.title", need: "px:filterlist", n: ["fl.lead"], w: "filter list blacklist whitelist ip domain url deliver run1.xml 黑名單 白名單 名單 配送", f: [] },          // a page of its own: opened, not looked through
  { s: "bypass", t: "bp.title", need: "bypass", n: ["bp.lead"], w: "bypass heartbeat udp 3090 failover 旁路 心跳 備援 切換", f: [["bp.on", "enable 啟用"], ["bp.iface", "interface 網卡"], ["bp.target", "xtunnel data port"], ["bp.interval", "frequency 間隔"], "bp.timeout", ["bp.misses", "threshold 門檻"], ["bp.test", "try 詢問"]] },
  { s: "bypass", t: "bp.switches", need: "bypass", n: ["bp.switchesLead"], w: "grism-a switch working disable_all saved configuration 交換器 儲存的設定", f: [] },
  { s: "bypass", t: "bp.log", need: "bypass", n: ["bp.logLead"], w: "history log records count sent answered 歷史 統計 送出 收到 次數", f: ["bp.log.switch", "bp.log.count"] },
  { s: "accounts", t: "acc.title", need: "admin", n: ["acc.lead"], w: "user account password unlock 使用者 密碼 解鎖 權限", f: ["acc.add", "acc.level", "acc.source"] },
];
/** The cards of one page an account has, in the page's order: what its row of jump buttons shows. A page of one card needs none. */
export const cardsOf = (s, needs = {}) => { const c = MGR_SETTINGS.filter((e) => e.s === s && !(e.need && needs[e.need] === false)); return c.length > 1 ? c : []; };
export const MGR_SECTIONS = { settings: "tab.general", notices: "tab.notices", plugins: "tab.plugins", firmware: "tab.firmware", backups: "tab.backups", files: "tab.files", "px:filterlist": "tab.settings", bypass: "tab.bypass", accounts: "tab.accounts" };
