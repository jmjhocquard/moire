import type { Page } from '@playwright/test';
import { build } from 'vite';

type Engine = typeof import('./engine-entry');
declare global {
  interface Window {
    engine: Engine;
  }
}

let source: Promise<string> | undefined;

/** The engine as one script, for pages that draw without the app around it. */
function bundle(): Promise<string> {
  source ??= build({
    configFile: false,
    // The worker that traces SVG is not used here, and its address would raise a warning.
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'e2e/engine-entry.ts', formats: ['iife'], name: 'engine' },
    },
  }).then((result) => {
    const [first] = Array.isArray(result) ? result : [result];
    if (!first || !('output' in first)) throw new Error('No bundle');
    return `${first.output[0].code}\nwindow.engine = engine;`;
  });
  return source;
}

/** An empty page with `window.engine` on it. */
export async function openEngine(page: Page): Promise<void> {
  await page.route('**/blank.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Engine</title>' }),
  );
  await page.goto('./blank.html');
  await page.addScriptTag({ content: await bundle() });
}
