import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { glyphs } from './glyphs.config.ts';

export default defineConfig({
  base: '/moire/',
  plugins: [glyphs(), react()],
  build: { license: { fileName: 'licenses/packages.md' } },
  test: { include: ['src/**/*.test.ts'] },
});
