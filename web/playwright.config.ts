import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const webPort = process.env.E2E_WEB_PORT ?? "3003";
const apiPort = process.env.E2E_API_PORT ?? "8080";
const webUrl = `http://127.0.0.1:${webPort}`;
const apiUrl = `http://127.0.0.1:${apiPort}`;
const apiDirectory = path.resolve(process.cwd(), "../api");
const apiServer = {
  command: "go run .",
  cwd: apiDirectory,
  url: `${apiUrl}/health`,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI,
  env: {
    API_ADDR: `127.0.0.1:${apiPort}`,
    WEB_ORIGIN: webUrl,
    OPENAI_API_KEY: "",
  },
};

// Run `npm run build` before `npm run test:e2e`; this suite starts the production server.
const webServers = [
  ...(process.env.E2E_REAL_API ? [apiServer] : []),
  {
    command: `npm run start -- --hostname 127.0.0.1 --port ${webPort}`,
    cwd: process.cwd(),
    url: webUrl,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_PUBLIC_API_URL: apiUrl },
  },
];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: webUrl,
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: webServers,
});
