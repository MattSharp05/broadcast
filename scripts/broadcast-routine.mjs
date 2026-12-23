#!/usr/bin/env node
// Sets up a posting routine on Broadcast (ADR 0014; docs/content-api.md → Routines). For Claude
// sessions and any other agent: no dependencies, Node 22's fetch only.
//
//   node scripts/broadcast-routine.mjs options
//   node scripts/broadcast-routine.mjs create --accounts codingjourney --per-day 5 --days 5 \
//     --posts "3d,2d,3d,any,carousel" [--dry-run]
//
// `create` saves the routine and starts planning it. Nothing is made or posted until Matthew
// approves the plan on the routine's page. Exit codes: 0 done, 1 refused or failed, 2 wrong usage.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const USAGE = `Usage: node scripts/broadcast-routine.mjs options [--json]
       node scripts/broadcast-routine.mjs create --accounts <handle,handle> --per-day <n>
         (--days <n> | --until <YYYY-MM-DDTHH:MM>) [--from <YYYY-MM-DDTHH:MM>]
         [--posts <rule,rule,…>] [--window 09:00-21:00] [--lead <minutes>] [--name <text>]
         [--rules <text>] [--styles <key,key>] [--music-only] [--template <name>]
         [--wait-for-approval] [--more <file.json>] [--dry-run] [--json]
--posts: one rule per post of the day, in order. Each is words joined by ":", in any order:
  any | 2d | 3d | video | carousel | a style key | genre=<key>      e.g. "3d,2d,carousel:2d,any"
--music-only: videos have music and on-screen text, and no voiceover (ADR 0015).
--more: a JSON file with any other field of POST /api/routines (voices, music, genre_mix, …).
Environment: BROADCAST_API_KEY (a content API key from /dev/api-keys), unless the session has it as a
network secret in the X-Api-Key header (then run node with NODE_USE_ENV_PROXY=1). BROADCAST_URL
defaults to production.`;

function usage(message) {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

let args;
let command;
try {
  const parsed = parseArgs({
    allowPositionals: true,
    options: {
      accounts: { type: "string" },
      "per-day": { type: "string" },
      days: { type: "string" },
      from: { type: "string" },
      until: { type: "string" },
      posts: { type: "string" },
      window: { type: "string" },
      lead: { type: "string" },
      name: { type: "string" },
      rules: { type: "string" },
      styles: { type: "string" },
      "music-only": { type: "boolean", default: false },
      template: { type: "string" },
      "wait-for-approval": { type: "boolean", default: false },
      more: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  args = parsed.values;
  command = parsed.positionals[0];
} catch (err) {
  usage(err.message);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
if (command !== "options" && command !== "create") usage("Say `options` or `create`.");

const base = (process.env.BROADCAST_URL || "https://broadcast-iota-murex.vercel.app")
  .trim()
  .replace(/\/+$/, "");
// Without a key in the environment, the session's proxy may add it (a network secret, X-Api-Key).
const key = (process.env.BROADCAST_API_KEY ?? "").trim();

/** Never prints the key: errors show the API's message only. */
async function api(method, body) {
  let res;
  try {
    res = await fetch(`${base}/api/routines`, {
      method,
      headers: {
        ...(key ? { "x-api-key": key } : {}),
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    console.error(`Couldn't reach ${base}: ${err.message}`);
    process.exit(1);
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: "bad_response", message: text.slice(0, 200) };
  }
  if (!res.ok) {
    if (args.json) console.log(JSON.stringify({ ok: false, status: res.status, ...json }));
    else console.error(`Refused (${res.status}, ${json.error}): ${json.message}`);
    process.exit(1);
  }
  return json;
}

const list = (text) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

function rule(text) {
  const out = {};
  for (const word of text.split(":").map((w) => w.trim().toLowerCase())) {
    if (word === "2d" || word === "3d" || word === "any") out.look = word;
    else if (word === "video" || word === "carousel") out.format = word;
    else if (word.startsWith("genre=")) out.genre = word.slice(6);
    else if (word) out.styles = [...(out.styles ?? []), word];
  }
  return out;
}

if (command === "options") {
  const o = await api("GET");
  if (args.json) console.log(JSON.stringify(o));
  else {
    const line = (title, items) => {
      console.log(`${title}: ${items.join(", ") || "none"}`);
    };
    console.log(`${o.workspace} workspace, ${o.timezone}`);
    line(
      "Accounts",
      o.accounts.map((a) => `@${a.handle}`),
    );
    line(
      "Styles",
      o.styles.map((s) => `${s.key} (${s.look})`),
    );
    line(
      "Voices",
      o.voices.map((v) => v.key),
    );
    line(
      "Music",
      o.music.map((m) => m.key),
    );
    line(
      "Genres",
      o.genres.map((g) => g.key),
    );
    line(
      "Templates",
      o.templates.map((t) => t.name),
    );
    line(
      "Routines",
      o.routines.map((r) => `${r.name} (${r.status}, ${r.accounts.join(" ")})`),
    );
  }
  process.exit(0);
}

if (!args.accounts) usage("--accounts is required (comma-separated handles).");
if (!args["per-day"]) usage("--per-day is required.");
if (!args.days === !args.until) usage("Send --days or --until.");
const window = args.window?.split("-");
if (window && window.length !== 2) usage('--window looks like "09:00-21:00".');

let more = {};
if (args.more) {
  try {
    more = JSON.parse(await readFile(args.more, "utf8"));
  } catch (err) {
    usage(`Can't read ${args.more}: ${err.message}`);
  }
}

const made = await api("POST", {
  ...more,
  accounts: list(args.accounts),
  posts_per_day: Number(args["per-day"]),
  ...(args.days ? { days: Number(args.days) } : { ends_at: args.until }),
  ...(args.from ? { starts_at: args.from } : {}),
  ...(args.posts ? { posts: list(args.posts).map(rule) } : {}),
  ...(window ? { window_start: window[0].trim(), window_end: window[1].trim() } : {}),
  ...(args.lead ? { lead_minutes: Number(args.lead) } : {}),
  ...(args.name ? { name: args.name } : {}),
  ...(args.rules ? { rules: args.rules } : {}),
  ...(args.styles ? { styles: list(args.styles) } : {}),
  ...(args["music-only"] ? { voices: ["none"] } : {}),
  ...(args.template ? { template: args.template } : {}),
  ...(args["wait-for-approval"] ? { approval: "review" } : {}),
  ...(args["dry-run"] ? { dry_run: true } : {}),
});

if (args.json) {
  console.log(JSON.stringify({ ok: true, ...made }));
} else {
  console.log(`${made.name}: ${made.posts} posts (${made.timezone})`);
  for (const s of made.schedule)
    console.log(
      `  ${s.local}  ${s.account}  ${s.what}${s.short_notice ? "  (short notice: may post late or be missed)" : ""}`,
    );
  if (made.dry_run) console.log("Dry run: nothing was saved.");
  else console.log(`${made.planning}\n${made.message}\n${made.url}`);
}
