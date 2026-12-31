import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { config as dotenvConfig } from "dotenv";

// Load .env before any other module (e.g. server/db.ts) reads process.env.DATABASE_URL.
// Checks both process.cwd() and the project root relative to this module so PM2/systemd/cPanel
// launches from any working directory always pick up .env reliably.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRootEnv = path.resolve(__dirname, "..", ".env");
const cwdEnv = path.resolve(process.cwd(), ".env");

if (fs.existsSync(cwdEnv)) {
  dotenvConfig({ path: cwdEnv, override: true });
} else if (fs.existsSync(projectRootEnv)) {
  dotenvConfig({ path: projectRootEnv, override: true });
}
