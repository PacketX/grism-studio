import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, renameSync } from 'node:fs'

// The GRISM-A switch's web UI: `npm run build:grisma` -> dist-grisma/, which the GRISM-A agent serves at its own
// root (port 443; GRISM-A-series agent/ui/), and GRISM Manager serves at /n/<id>/grism-studio/. The paths are relative ("./assets/..."), so the same files work at
// any prefix. The page is written as index.html, the name the agent serves at "/".
const asIndex = {
  name: 'grisma-index',
  closeBundle() { try { renameSync('dist-grisma/grisma.html', 'dist-grisma/index.html') } catch { /* dev server */ } },
}

// The page names its version and that it is GRISM-A's build, as
//   <meta name="grism-studio-version" content="2.423.0"> <meta name="grism-studio-build" content="grisma">
// so that GRISM Manager can open a switch with the GRISM-A Studio the switch carries (signed by `npm run
// build:grisma`, scripts/sign-dist.mjs), as it does a GRISM node with its own Studio, and never mixes the two.
const STUDIO_VERSION =
  (readFileSync(new URL('./src/i18n.js', import.meta.url), 'utf8').match(/export const STUDIO_VERSION = "([^"]+)"/) || [])[1] || ''
const buildMeta = {
  name: 'grism-studio-build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { name: 'grism-studio-version', content: STUDIO_VERSION }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'grism-studio-build', content: 'grisma' }, injectTo: 'head' },
  ],
}

export default defineConfig({
  plugins: [react(), buildMeta, asIndex],
  base: "./",
  build: {
    outDir: "dist-grisma",
    emptyOutDir: true,
    rollupOptions: { input: "grisma.html" },
  },
})
