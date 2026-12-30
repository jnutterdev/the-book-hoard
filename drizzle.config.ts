import { mkdirSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";
import { DATABASE_PATH } from "./src/lib/paths";

// On a new machine, migrating comes before the app has made its data folder.
mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: DATABASE_PATH,
  },
});
