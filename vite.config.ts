import { defineConfig } from 'vite'
// Rutas relativas: el sitio funciona en cualquier carpeta (GitHub Pages, un subdominio o un servidor propio)
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 } })
