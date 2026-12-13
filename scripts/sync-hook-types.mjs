// Mirrors video-editor's hook techniques into src/lib/factory/hook-types.json: the explainer set
// (.claude/skills/video-script/references/hook-types.json: verbal techniques and visual approaches)
// and the creator formulas for avatar accounts (references/hooks.json). video-editor is the source
// of truth; sync after any change there.
// Usage: node scripts/sync-hook-types.mjs [path to the video-editor checkout]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(process.argv[2] ?? "../video-editor");
const dir = join(repo, ".claude/skills/video-script/references");
const typesPath = join(dir, "hook-types.json");
const creatorPath = join(dir, "hooks.json");
if (!existsSync(typesPath) || !existsSync(creatorPath)) {
  console.error(`No hook lists in ${dir}. Pass the video-editor checkout as the first argument.`);
  process.exit(1);
}
const types = JSON.parse(readFileSync(typesPath, "utf8"));
const creator = JSON.parse(readFileSync(creatorPath, "utf8"));
// Same key as video-editor's check_script.py slug(): lower case, runs of other characters → "-".
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const mirror = {
  version: types.version,
  verbal: types.verbal.map((v) => ({ id: v.id, code: v.code, name: v.name, how: v.how })),
  visual: types.visual.map((v) => ({ id: v.id, code: v.code, name: v.name, frame0: v.frame0 })),
  creator: creator.hooks.map((h) => ({ id: slug(h.name), name: h.name, template: h.template })),
};
if (!mirror.verbal.length || !mirror.visual.length || !mirror.creator.length) {
  console.error("A hook list is empty; not writing the mirror.");
  process.exit(1);
}
const out = fileURLToPath(new URL("../src/lib/factory/hook-types.json", import.meta.url));
writeFileSync(out, `${JSON.stringify(mirror, null, 2)}\n`);
execFileSync("pnpm", ["exec", "prettier", "--write", out], { stdio: "ignore" });
console.log(
  `Synced ${out} (${mirror.verbal.length} verbal, ${mirror.visual.length} visual, ${mirror.creator.length} creator)`,
);
