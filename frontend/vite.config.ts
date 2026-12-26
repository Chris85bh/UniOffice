import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand', 'lucide-react'],
          'vendor-word': ['@tiptap/react', '@tiptap/starter-kit', 'mammoth', 'docx'],
          'vendor-excel': ['xlsx'],
          'vendor-pdf': ['pdfjs-dist', 'pdf-lib'],
          'vendor-ppt': ['jszip', 'pptxgenjs'],
        },
      },
    },
  },
});
