import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { trueForgeProxy } from './proxy/trueForgeProxy';

export default defineConfig({
  plugins: [react(), tailwindcss(), trueForgeProxy()],
  preview: {
    host: '0.0.0.0',
    port: 8080,
    allowedHosts: true,
  },
  resolve: {
    dedupe: ['react', 'react-dom', '@assistant-ui/core', '@assistant-ui/store', '@assistant-ui/react'],
  },
});
