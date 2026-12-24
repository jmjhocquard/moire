import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/moire/',
  plugins: [react()],
  build: { license: { fileName: 'licenses/packages.md' } },
  test: { include: ['src/**/*.test.ts'] },
});
