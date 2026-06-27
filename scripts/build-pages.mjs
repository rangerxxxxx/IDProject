import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = process.platform === "win32"
  ? join(root, "node_modules", ".bin", "vite.cmd")
  : join(root, "node_modules", ".bin", "vite");

cpSync(join(root, "index.dev.html"), join(root, "index.html"));

const result = spawnSync(viteBin, ["build"], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const rootAssets = join(root, "assets");
if (existsSync(rootAssets)) {
  rmSync(rootAssets, { recursive: true, force: true });
}

mkdirSync(rootAssets, { recursive: true });
cpSync(join(root, "dist", "assets"), rootAssets, { recursive: true });
cpSync(join(root, "dist", "index.html"), join(root, "index.html"));
