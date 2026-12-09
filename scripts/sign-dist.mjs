#!/usr/bin/env node
/* Sign the Studio build for GRISM Manager:  node scripts/sign-dist.mjs [dist]

   GRISM Manager (0.20.0) serves a node the Studio the node carries itself, from
   the manager's own address -- where the page runs with the signed-in account's
   manager session. So it takes a node's build only when PacketX signed it:
   MANIFEST.sha256 lists every file of the build with its SHA-256, and SIGNATURE
   is an Ed25519 signature over that list with the same key the manager's
   plugins and release packages are signed with (`ed25519 <key id> <hex>`, the
   format of the manager's plugins.sign_tree, whose file order this follows).
   An unsigned build still works on the device itself; the manager then serves
   that node its own copy, as it always did.

   The key is GRISM_STUDIO_KEY, else the plugin key on the build host. Without
   one the build is left unsigned with a warning (a build elsewhere still
   builds); GRISM_STUDIO_SIGN=required makes that an error. */
import { createHash, createPrivateKey, sign } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const HASHES = "MANIFEST.sha256";
const SIG = "SIGNATURE";
const dir = process.argv[2] || "dist";
const keyPath = process.env.GRISM_STUDIO_KEY || "/data/release-tools/plugin-signing/packetx-plugin-2026.key";

if (!existsSync(join(dir, "index.html"))) {
  console.error(`sign-dist: ${dir}/index.html is not there: build first`);
  process.exit(1);
}
if (!existsSync(keyPath)) {
  const msg = `sign-dist: no signing key at ${keyPath} (GRISM_STUDIO_KEY): ${dir} is left unsigned, and GRISM Manager will serve a node that runs it the manager's own Studio`;
  if (process.env.GRISM_STUDIO_SIGN === "required") { console.error(msg); process.exit(1); }
  console.warn(msg);
  process.exit(0);
}

// every regular file but the two written here and hidden ones, as path parts,
// in the order Python's sorted(Path.rglob("*")) gives (part by part)
const files = [];
const walk = (parts) => {
  for (const name of readdirSync(join(dir, ...parts))) {
    const p = [...parts, name];
    const st = lstatSync(join(dir, ...p));
    if (st.isSymbolicLink() || name.startsWith(".")) continue;
    if (st.isDirectory()) walk(p);
    else if (st.isFile() && !(p.length === 1 && (name === HASHES || name === SIG))) files.push(p);
  }
};
walk([]);
const cmp = (a, b) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return a.length - b.length;
};
files.sort(cmp);

const list = files.map((p) => `${createHash("sha256").update(readFileSync(join(dir, ...p))).digest("hex")}  ${p.join("/")}`).join("\n") + "\n";
const keyId = basename(keyPath).replace(/\.[^.]*$/, "");
const sig = sign(null, Buffer.from(list), createPrivateKey(readFileSync(keyPath))).toString("hex");
writeFileSync(join(dir, HASHES), list);
writeFileSync(join(dir, SIG), `ed25519 ${keyId} ${sig}\n`);
console.log(`sign-dist: ${files.length} files of ${dir} signed by ${keyId}`);
