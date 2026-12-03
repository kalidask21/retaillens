import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  use: { baseURL: process.env.WEB_URL || 'http://localhost:5173', headless: true },
  workers: 1,
  reporter: 'list',
});
