import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;

          if (id.includes('/@firebase/firestore') || id.includes('/firebase/firestore')) {
            return 'vendor-firestore';
          }
          if (id.includes('/firebase/') || id.includes('/@firebase/')) {
            return 'vendor-firebase-core';
          }
          if (id.includes('/pdf-lib/')) {
            return 'vendor-pdflib';
          }
          if (
            id.includes('/@pdf-lib/fontkit/') ||
            id.includes('/fontkit/') ||
            id.includes('/unicode-properties/') ||
            id.includes('/linebreak/') ||
            id.includes('/brotli/') ||
            id.includes('/restructure/')
          ) {
            return 'vendor-fontkit';
          }
          if (id.includes('/jspdf/')) {
            return 'vendor-jspdf';
          }
          if (id.includes('/html2canvas/')) {
            return 'vendor-html2canvas';
          }
          if (id.includes('/mammoth/') || id.includes('/jszip/')) {
            return 'vendor-mammoth';
          }
          if (id.includes('/lucide-react/') || id.includes('/motion/') || id.includes('/framer-motion/')) {
            return 'vendor-ui';
          }
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/') ||
            id.includes('/@react-oauth/')
          ) {
            return 'vendor-react';
          }
        },
      },
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR === 'true' ? false : true,
  },
});
