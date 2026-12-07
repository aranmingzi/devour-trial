import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5178,
    watch: {
      // 编辑器原子写入会在 tmpdir 里生成临时文件；截图/构建产物也会在被写入时锁文件。
      // watcher 遇到 EBUSY 会直接崩溃，所以这些目录整体忽略。
      ignored: [
        '**/.*.tmpdir/**',
        '**/*.tmp',
        '**/*.tmpdir/**',
        '**/screenshots/**',
        '**/dist/**',
        '**/build/**',
        '**/release/**',
        '**/electron/**',
      ],
    },
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 2000 },
});