#!/usr/bin/env node
// Queues a finished video on Broadcast through the content API (BC-17, docs/content-api.md).
// For video-editor sessions and any other agent: no dependencies, Node 22's fetch only.
//
//   BROADCAST_URL=https://… BROADCAST_API_KEY=bc_live_… \
//   node scripts/broadcast-upload.mjs --file render.mp4 --caption "Day 42" \
//     --accounts codingjourney,trip.app [--pin 2026-11-08T12:00] [--json]
//
// Three steps: ask for an upload URL, PUT the file straight to storage, queue it. The API only
// queues; the scheduler publishes at the scheduled time. Prints each post's scheduled time.
// Exit codes: 0 queued, 1 refused or failed, 2 wrong usage.
import { readFile, stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Usage: node scripts/broadcast-upload.mjs (--file <video.mp4> | --images <1.jpg,2.jpg,…>)
         --accounts <handle,handle> [--alt "<text>" …]
         [--caption "<text>" | --caption-file <path>] [--pin <YYYY-MM-DDTHH:MM>] [--json]
Environment: BROADCAST_URL (the dashboard's address) and BROADCAST_API_KEY (from /dev/api-keys).`;

function usage(message) {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({
    options: {
      file: { type: "string" },
      images: { type: "string" },
      alt: { type: "string", multiple: true },
      caption: { type: "string" },
      "caption-file": { type: "string" },
      accounts: { type: "string" },
      pin: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  }).values;
} catch (err) {
  usage(err.message);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}

const base = (process.env.BROADCAST_URL ?? "").trim().replace(/\/+$/, "");
const key = (process.env.BROADCAST_API_KEY ?? "").trim();
if (!base) usage("BROADCAST_URL is not set.");
if (!key) usage("BROADCAST_API_KEY is not set.");
if (!args.file === !args.images) usage("Send --file (a video) or --images (a carousel).");
const accounts = (args.accounts ?? "")
  .split(",")
  .map((a) => a.trim())
  .filter(Boolean);
if (accounts.length === 0) usage("--accounts is required (comma-separated handles).");

const caption =
  args["caption-file"] !== undefined
    ? (await readFile(args["caption-file"], "utf8")).trim()
    : (args.caption ?? "");

/** Never prints the key: errors show the API's message only. */
function fail(step, status, body) {
  const message = body?.message ?? `HTTP ${status}`;
  if (args.json) console.log(JSON.stringify({ ok: false, step, status, ...body }));
  else
    console.error(`${step} failed (${status}${body?.error ? `, ${body.error}` : ""}): ${message}`);
  process.exit(1);
}

async function api(path, body, step) {
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    fail(step, 0, { error: "network", message: `Couldn't reach ${base}: ${err.message}` });
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: "bad_response", message: text.slice(0, 200) };
  }
  if (!res.ok) fail(step, res.status, json);
  return json;
}

const files = args.images
  ? args.images
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean)
  : [args.file];
const sizes = [];
for (const file of files) {
  try {
    sizes.push((await stat(file)).size);
  } catch {
    usage(`Can't read ${file}.`);
  }
}
const contentType = args.images
  ? "image/jpeg"
  : extname(files[0]).toLowerCase() === ".mov"
    ? "video/quicktime"
    : "video/mp4";

// 1. An upload URL for the video, or one per image.
const ticket = await api(
  "/api/content/uploads",
  args.images
    ? { slides: sizes.map((bytes) => ({ bytes })) }
    : { file_name: basename(files[0]), bytes: sizes[0], content_type: contentType },
  "Upload request",
);

// 2. The files go straight to storage (never through the app's server).
for (const [i, url] of (ticket.upload_urls ?? [ticket.upload_url]).entries()) {
  const put = await fetch(url, {
    method: ticket.method ?? "PUT",
    headers: { "content-type": ticket.content_type ?? contentType },
    body: await readFile(files[i]),
  });
  if (!put.ok) {
    fail("Upload", put.status, {
      error: "upload_failed",
      message: (await put.text()).slice(0, 200),
    });
  }
}

// 3. Queue it.
const queued = await api(
  "/api/content",
  {
    upload_id: ticket.upload_id,
    caption,
    accounts,
    ...(args.images ? { alt_texts: args.alt ?? [] } : {}),
    timing: args.pin ? { pinned_at: args.pin } : "next_slot",
  },
  "Queueing",
);

if (args.json) {
  console.log(JSON.stringify({ ok: true, ...queued }));
} else {
  console.log(queued.message);
  for (const post of queued.posts) {
    const when = post.scheduled_at ?? "waiting for a slot (the account has no posting times)";
    console.log(
      `  @${post.handle}  ${when}${post.status === "paused" ? "  (paused: the account needs attention)" : ""}`,
    );
  }
}
