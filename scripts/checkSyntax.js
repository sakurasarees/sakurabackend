import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
const roots = ["src", "scripts", "tests"];
const files = [];
const walk = (directory) => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(target);
    else if (target.endsWith(".js")) files.push(target);
  }
};
for (const root of roots) if (fs.existsSync(root)) walk(root);
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) { failed += 1; process.stderr.write(`${file}\n${result.stderr}`); }
}
console.log(`Checked ${files.length} JavaScript files; failures: ${failed}`);
process.exit(failed ? 1 : 0);
