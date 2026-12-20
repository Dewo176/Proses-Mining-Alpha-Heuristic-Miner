import { defineConfig } from '@playwright/test'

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
  },
  webServer: [
    {
      command: '.venv\\Scripts\\python -m uvicorn app.main:app --port 8000',
      cwd: '../backend',
      url: 'http://localhost:8000/api/health',
      reuseExistingServer: true,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
    },
  ],
})
