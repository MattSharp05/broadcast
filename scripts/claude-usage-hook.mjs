#!/usr/bin/env node
// Reports a Content Factory session's Claude token usage to Broadcast (ADR 0010 → Tokens).
//
// Install in video-editor as a Claude Code hook on Stop and SessionEnd (docs/factory-api.md →
// Usage). Claude Code passes `{session_id, transcript_path}` on stdin. The script reads the
// transcript (and its subagents' transcripts), sums the tokens per model, finds BROADCAST_URL,
// BROADCAST_TOKEN, BROADCAST_VIDEO_ID and STEP in the session's prompt, and posts the totals to
// `POST {BROADCAST_URL}/api/factory/{video}/usage`. Each report replaces the session's last one,
// so running it after every turn is safe. Sessions that aren't making a video are skipped.
// Plain Node 18+, no dependencies; it never fails the session (always exits 0).

import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const PROMPT_KEYS = ["BROADCAST_URL", "BROADCAST_TOKEN", "BROADCAST_VIDEO_ID", "STEP"];

function lines(text) {
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A partly written last line: skip it.
    }
  }
  return out;
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c) => (c && typeof c === "object" && typeof c.text === "string" ? c.text : ""))
    .join("\n");
}

/** `KEY=value` lines from the session's own prompts (the first value of each key wins). */
export function promptValues(entries) {
  const found = {};
  for (const e of entries) {
    if (e?.type !== "user" || e.isSidechain) continue;
    const text = textOf(e.message?.content);
    for (const key of PROMPT_KEYS) {
      if (found[key]) continue;
      const m = new RegExp(`^${key}=(\\S+)`, "m").exec(text);
      if (m) found[key] = m[1];
    }
    if (PROMPT_KEYS.every((k) => found[k])) break;
  }
  return found;
}

/**
 * Tokens per model over transcript entries. One API response can be written as several lines
 * (one per content block), each carrying the same usage, so a message id counts once.
 */
export function usageByModel(entries) {
  const byMessage = new Map();
  for (const e of entries) {
    const m = e?.type === "assistant" ? e.message : null;
    if (!m || !m.usage || typeof m.model !== "string" || m.model.startsWith("<")) continue;
    byMessage.set(m.id ?? e.uuid ?? byMessage.size, m);
  }
  const models = new Map();
  for (const m of byMessage.values()) {
    const t = models.get(m.model) ?? {
      model: m.model,
      input_tokens: 0,
      output_tokens: 0,
      cache_read_tokens: 0,
      cache_write_tokens: 0,
    };
    t.input_tokens += m.usage.input_tokens ?? 0;
    t.output_tokens += m.usage.output_tokens ?? 0;
    t.cache_read_tokens += m.usage.cache_read_input_tokens ?? 0;
    t.cache_write_tokens += m.usage.cache_creation_input_tokens ?? 0;
    models.set(m.model, t);
  }
  return [...models.values()];
}

/** The main transcript plus `<session>/subagents/*.jsonl` next to it. */
function transcripts(path) {
  const out = [readFileSync(path, "utf8")];
  const dir = join(dirname(path), basename(path, ".jsonl"), "subagents");
  try {
    for (const f of readdirSync(dir)) {
      if (f.endsWith(".jsonl")) out.push(readFileSync(join(dir, f), "utf8"));
    }
  } catch {
    // No subagents.
  }
  return out;
}

/** The report for a hook input, or null when the session isn't making a Broadcast video. */
export function buildReport(hook, read = transcripts) {
  if (!hook?.transcript_path || !hook.session_id) return null;
  const [main, ...subagents] = read(hook.transcript_path);
  const mainEntries = lines(main ?? "");
  const p = promptValues(mainEntries);
  if (!p.BROADCAST_URL || !p.BROADCAST_TOKEN || !p.BROADCAST_VIDEO_ID) return null;
  const models = usageByModel([...mainEntries, ...subagents.flatMap(lines)]);
  if (models.length === 0) return null;
  return {
    url: `${p.BROADCAST_URL.replace(/\/+$/, "")}/api/factory/${encodeURIComponent(p.BROADCAST_VIDEO_ID)}/usage`,
    token: p.BROADCAST_TOKEN,
    body: { session_id: hook.session_id, step: p.STEP ?? null, models },
  };
}

async function main() {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const report = buildReport(JSON.parse(input || "{}"));
  if (!report) return;
  const res = await fetch(report.url, {
    method: "POST",
    headers: { authorization: `Bearer ${report.token}`, "content-type": "application/json" },
    body: JSON.stringify(report.body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) console.error(`Broadcast usage report: ${res.status} ${await res.text()}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error(`Broadcast usage report failed: ${err instanceof Error ? err.message : err}`);
  });
}
