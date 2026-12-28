import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/**
 * Alur demo lengkap, persis seperti di kelas: server dinyalakan oleh
 * start-demo.ps1 (bukan oleh Playwright), lalu satu test berjalan berurutan.
 *   npx playwright test --config playwright.demo.config.ts
 * Port 8000 dan 5173 harus kosong, supaya waktu start-demo terukur dari nol.
 */
export default defineConfig({
  ...base,
  testDir: 'e2e-demo',
  outputDir: 'test-results/artifacts-demo',
  timeout: 300_000,
  globalSetup: './e2e-demo/start-demo.ts',
  globalTeardown: './e2e-demo/stop-demo.ts',
  webServer: undefined,
})
