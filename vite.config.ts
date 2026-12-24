/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  base: './', // GitHub Pages 의 레포 하위 주소에서도 열리게
  server: { host: true, port: 5180 },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 6000 },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
    maxWorkers: 10, // 로컬 PC 코어의 절반까지만 쓴다
  },
});
