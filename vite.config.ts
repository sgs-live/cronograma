import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // GitHub Pages publisha o projeto em /cronograma/
  const basePath = env.VITE_BASE_PATH || '/cronograma/'

  return {
    base: basePath,
    plugins: [react(), tailwindcss()],
    // O pacote do Gantt (SVAR) só e importado por rotas carregadas sob demanda.
    // Inclui-lo no pre-bundle evita que o Vite o descubra em tempo de execucao e
    // responda 504 (Outdated Optimize Dep), quebrando o import dinamico da rota.
    optimizeDeps: {
      include: ['@svar-ui/react-gantt'],
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
  }
})
