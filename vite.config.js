import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

// The Studio's version in index.html itself, as
//   <meta name="grism-studio-version" content="2.382.0">
// so that GRISM Manager, which serves a node's own Studio since its 0.20.0,
// can tell which build a node carries from the 1 KB page without the bundle.
const STUDIO_VERSION =
  (readFileSync(new URL('./src/i18n.js', import.meta.url), 'utf8').match(/export const STUDIO_VERSION = "([^"]+)"/) || [])[1] || ''
const versionMeta = {
  name: 'grism-studio-version',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'grism-studio-version', content: STUDIO_VERSION }, injectTo: 'head' }],
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), versionMeta],
  base: "/grism-studio/",
})
