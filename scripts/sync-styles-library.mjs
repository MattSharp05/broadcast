// Mirrors video-editor's styles library (lab/styles-page-mockups/build/library.json and the frames
// it names) into src/lib/styles-library/styles.json and public/styles-library/. video-editor is the
// source of truth: rebuild there (cd lab/styles-page-mockups/build && python3 build.py), then sync.
// Usage: node scripts/sync-styles-library.mjs [path to the video-editor checkout]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const repo = resolve(process.argv[2] ?? "../video-editor");
const lab = join(repo, "lab/styles-page-mockups");
const src = join(lab, "build/library.json");
if (!existsSync(src)) {
  console.error(`No library at ${src}. Pass the video-editor checkout as the first argument.`);
  process.exit(1);
}
const root = fileURLToPath(new URL("..", import.meta.url));
const pub = join(root, "public/styles-library");
rmSync(pub, { recursive: true, force: true });
mkdirSync(pub, { recursive: true });

// "img/x/ch-ref1.jpg" -> "/styles-library/x-ch-ref1.jpg"
const copied = new Set();
const img = (p) => {
  if (!p) return null;
  const name = p.replace(/^img\//, "").replaceAll("/", "-");
  if (!copied.has(name)) {
    copyFileSync(join(lab, "carousel", p), join(pub, name));
    copied.add(name);
  }
  return `/styles-library/${name}`;
};

const styles = JSON.parse(readFileSync(src, "utf8")).map((s) => ({
  ...s,
  slides: s.slides.map((x) => ({ ...x, img: img(x.img) })),
  failure_img: img(s.failure_img),
  examples: s.examples.map((e) => ({ ...e, img: img(e.img) })),
  refs: s.refs.map((r) => ({ ...r, img: img(r.img) })),
  versions: s.versions.map((v) => ({ ...v, img: img(v.img) })),
  issues: s.issues.map((i) => ({ ...i, img: img(i.img) })),
}));
const out = join(root, "src/lib/styles-library/styles.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(styles, null, 2)}\n`);
execFileSync("pnpm", ["exec", "prettier", "--write", out], { stdio: "ignore", cwd: root });
console.log(`Synced ${styles.length} styles and ${copied.size} frames into ${out} and ${pub}`);
