import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const webUrl = "http://127.0.0.1:3003";
const apiUrl = "http://127.0.0.1:8080";
const apiDirectory = path.resolve(process.cwd(), "../api");
const apiServer = {
  command: "go run .",
  cwd: apiDirectory,
  url: `${apiUrl}/health`,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI,
  env: {
    API_ADDR: "127.0.0.1:8080",
    WEB_ORIGIN: webUrl,
    OPENAI_API_KEY: "",
  },
};

// Run `npm run build` before `npm run test:e2e`; this suite starts the production server.
const webServers = [
  ...(process.env.E2E_REAL_API ? [apiServer] : []),
  {
    command: "npm run start -- --hostname 127.0.0.1 --port 3003",
    cwd: process.cwd(),
    url: webUrl,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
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
