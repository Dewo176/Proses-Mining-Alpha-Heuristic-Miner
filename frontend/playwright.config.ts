import { defineConfig } from '@playwright/test'

/**
 * Semua test berjalan seperti saat demo: versi build, dan tanpa internet.
 * Chrome tidak bisa menemukan alamat selain localhost, begitu juga backend.
 */
export default defineConfig({
  testDir: 'e2e',
  // Subfolder sendiri, karena Playwright mengosongkannya di setiap awal run.
  outputDir: 'test-results/artifacts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    // Memakai Google Chrome yang sudah terpasang, tanpa mengunduh browser lain.
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    locale: 'id-ID',
    launchOptions: {
      args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  // Server yang sudah berjalan tidak dipakai ulang, karena internetnya tidak diblokir.
  webServer: [
    {
      command: '.venv\\Scripts\\python ..\\frontend\\e2e\\offline_backend.py 8000',
      cwd: '../backend',
      url: 'http://localhost:8000/api/health',
      reuseExistingServer: false,
    },
    {
      command: 'npm run demo',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
    },
  ],
})
