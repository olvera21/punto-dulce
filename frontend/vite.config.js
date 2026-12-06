import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Escritorio (vite --mode desktop): la API está en el mismo origen que las pantallas
  ...(mode === 'desktop' ? { define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') } } : {}),
  server: {
    port: 5173,
    strictPort: true,
    // Solo para el escritorio en desarrollo (npm run dev en la raíz): /api y /uploads
    // se reenvían al backend que arranca Electron. La versión web usa VITE_API_URL completo.
    proxy: {
      '/api': 'http://127.0.0.1:3918',
      '/uploads': 'http://127.0.0.1:3918',
    },
  },
}));
