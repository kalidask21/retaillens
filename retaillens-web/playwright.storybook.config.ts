import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './storybook-tests',
  use: { baseURL: 'http://127.0.0.1:6007', headless: true },
  webServer: {
    command: 'python3 -m http.server 6007 --bind 127.0.0.1 --directory storybook-static',
    url: 'http://127.0.0.1:6007',
    reuseExistingServer: false,
  },
});
