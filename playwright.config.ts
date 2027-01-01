import { defineConfig } from '@playwright/test';

// Runs the production build against the local Supabase stand-in, with an empty in-memory database.
const env = { LOCAL_SUPABASE_PORT: '54322', NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54322', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-development-only', NEXT_PUBLIC_SITE_URL: 'http://localhost:3100' };

export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 60_000, expect: { timeout: 8_000 }, reporter: 'list',
  use: { baseURL: 'http://localhost:3100', channel: process.env.PW_CHANNEL ?? 'chrome', actionTimeout: 8_000, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node dev/supabase.mjs --memory', port: 54322, env },
    { command: 'npx next build && npx next start -p 3100', port: 3100, env, timeout: 180_000 },
  ],
});
