import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      manifest: {
        name: 'AttendGuard — 월말 출결 마감 & 체험학습·증빙 점검관',
        short_name: 'AttendGuard',
        description:
          'Zero-PII 100% 오프라인 출결 규칙 엔진과 Gemini 3.5 Flash-Lite 증빙 OCR 교차 검산 웹앱',
        theme_color: '#4338ca',
        background_color: '#f8fafc',
        display: 'standalone',
        lang: 'ko',
        start_url: './',
      },
    }),
  ],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-genai': ['@google/genai'],
          'vendor-export': ['jszip', 'papaparse', 'idb'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
  },
});
