import { defineConfig } from '@playwright/test';

// Runs the production build against the local Supabase stand-in, with an empty in-memory database.
// E2E_SLOT=1, 2... gives a run its own ports and build folder, so test files can run side by side.
const slot = Number(process.env.E2E_SLOT ?? 0), db = 54322 + slot, web = 3100 + slot;
process.env.E2E_API = `http://localhost:${db}`;
const env = { LOCAL_SUPABASE_PORT: String(db), NEXT_DIST_DIR: `.next-e2e/slot-${slot}`, NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${db}`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-development-only', NEXT_PUBLIC_SITE_URL: `http://localhost:${web}` };

export default defineConfig({
  testDir: 'e2e', outputDir: `test-results/slot-${slot}`, workers: 1, timeout: 60_000, expect: { timeout: 8_000 }, reporter: 'list',
  use: { baseURL: `http://localhost:${web}`, channel: process.env.PW_CHANNEL ?? 'chrome', actionTimeout: 8_000, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node dev/supabase.mjs --memory', port: db, env },
    { command: `npx next build && npx next start -p ${web}`, port: web, env, timeout: 180_000 },
  ],
});
