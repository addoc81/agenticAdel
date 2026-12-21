import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:3123" },
  webServer: {
    command: "npm run start -- -p 3123",
    url: "http://localhost:3123/connexion",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
