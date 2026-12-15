import { defineConfig, devices } from '@playwright/test';

// Pruebas de extremo a extremo sobre la build de producción (incluye service worker).
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    ...devices['iPhone 13'],
    browserName: 'chromium',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
    colorScheme: 'dark',
  },
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173/', reuseExistingServer: true, timeout: 180_000 },
});
