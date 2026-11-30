// Usage: node scripts/with-env.mjs <env-file> <command...>
// Runs a command with variables from an env file (values are never printed).
import { spawn } from "node:child_process";
import { config } from "dotenv";

const [file, ...cmd] = process.argv.slice(2);
if (!file || cmd.length === 0) throw new Error("Usage: with-env.mjs <env-file> <command...>");
const loaded = config({ path: file, override: true, quiet: true });
if (loaded.error) throw new Error(`Cannot read ${file}`);
const child = spawn(cmd.join(" "), { stdio: "inherit", shell: true, env: process.env });
child.on("exit", (code) => process.exit(code ?? 1));
