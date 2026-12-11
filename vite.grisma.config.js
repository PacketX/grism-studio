import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { renameSync } from 'node:fs'

// The GRISM-A switch's web UI: `npm run build:grisma` -> dist-grisma/, which the GRISM-A agent serves at its own
// root (port 8443; GRISM-A-series agent/ui/). The paths are relative ("./assets/..."), so the same files work at
// any prefix. The page is written as index.html, the name the agent serves at "/".
const asIndex = {
  name: 'grisma-index',
  closeBundle() { try { renameSync('dist-grisma/grisma.html', 'dist-grisma/index.html') } catch { /* dev server */ } },
}

export default defineConfig({
  plugins: [react(), asIndex],
  base: "./",
  build: {
    outDir: "dist-grisma",
    emptyOutDir: true,
    rollupOptions: { input: "grisma.html" },
  },
})
