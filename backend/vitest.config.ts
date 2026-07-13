import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    env: {
      JWT_SECRET: "test-secret",
      // Dummy value so the pg Pool can be constructed; tests never query it.
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
    },
  },
});
