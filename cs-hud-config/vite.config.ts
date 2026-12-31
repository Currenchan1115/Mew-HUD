import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { readFileSync } from 'node:fs'
import preview from './layout-preview.mjs'

const desktop = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'))

export default defineConfig({
  base: './',
  plugins: [react(),preview()],
  define: {
    __MEW_VERSION__: JSON.stringify(desktop.version),
    'process.env.DRAGGABLE_DEBUG': 'false',
    __UMA_PLAYGROUND_ENABLED__: 'false',
  },
  resolve: { alias: { '@': resolve('src') } },
  server: { port: 5173, strictPort: true },
})
