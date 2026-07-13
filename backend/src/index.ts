import { createApp } from "./app.js";
import { runMigrations } from "./db/migrate.js";

// Server bootstrap: apply migrations first, then start listening.
async function main() {
  await runMigrations();

  const app = createApp();
  const port = Number(process.env.BACKEND_PORT ?? 4000);
  app.listen(port, () => {
    console.log(`backend listening on :${port}`);
  });
}

main().catch((err) => {
  console.error("failed to start backend:", err);
  process.exit(1);
});
