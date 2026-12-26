import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
// Rutas relativas: el sitio funciona en cualquier carpeta (GitHub Pages, un subdominio o un servidor propio)
export default defineConfig({
  base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
  // Las licencias exigen atribución: el sitio lleva la lista completa de fuentes
  plugins: [{ name: 'creditos', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'creditos.txt', source: readFileSync('CREDITS.md', 'utf8') }) } }],
})
