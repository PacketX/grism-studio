/* The foot of a page, as GRISM Studio's overview ends: the PacketX mark linking to the website, the copyright, the
   website, and what this page is with its versions -- for GRISM Manager and GRISM-A Studio (the user, 2026-12-11:
   manager跟Grism-A下方都幫我放grism的資訊以及copyright, 參考grism-studio). Their own wording, since neither build
   carries GRISM Studio's i18n. */
import { PacketxLogo } from "./PacketxLogo.jsx";

const TEXT = {
  en: { copyright: "Copyright © 2000-2026 PacketX Technology Co., LTD. All rights reserved", website: "Website" },
  "zh-TW": { copyright: "版權所有 © 2000-2026 瑞擎數位股份有限公司", website: "網站" },
};

export function PageFooter({ lang, product }) {
  const tx = TEXT[lang] || TEXT["zh-TW"];
  return (
    <footer className="ov-footer page-footer">
      <a className="ov-logo" href="http://www.packetx.biz/" target="_blank" rel="noreferrer"><PacketxLogo /></a>
      <p>{tx.copyright}</p>
      <p>{tx.website}: <a href="http://www.packetx.biz/" target="_blank" rel="noreferrer">http://packetx.biz/</a></p>
      {product && <p className="ov-build">{product}</p>}
    </footer>
  );
}
