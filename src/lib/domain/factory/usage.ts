// Claude tokens a Content Factory video used (ADR 0010 → Tokens). Pure: no I/O.

export interface ModelUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface UsageReport {
  sessionId: string;
  step: string | null;
  models: ModelUsage[];
}

export interface TokenTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** A session can't plausibly use more than this per model (guards against garbage). */
const MAX_TOKENS = 10_000_000_000;
const MAX_MODELS = 20;

function count(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_TOKENS ? v : null;
}

/** Checks a session's report (`POST /api/factory/{id}/usage`); the error says what to fix. */
export function parseUsageReport(
  body: Record<string, unknown>,
): { ok: true; value: UsageReport } | { ok: false; error: string } {
  const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
  if (!sessionId || sessionId.length > 200)
    return { ok: false, error: "session_id is the Claude Code session id (1–200 characters)." };
  const step =
    typeof body.step === "string" && body.step.trim() ? body.step.trim().slice(0, 40) : null;
  if (!Array.isArray(body.models) || body.models.length === 0 || body.models.length > MAX_MODELS)
    return { ok: false, error: `models is a list of 1–${MAX_MODELS} entries, one per model.` };
  const byModel = new Map<string, ModelUsage>();
  for (const raw of body.models as unknown[]) {
    const m = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const model = typeof m.model === "string" ? m.model.trim() : "";
    const input = count(m.input_tokens ?? 0);
    const output = count(m.output_tokens ?? 0);
    const cacheRead = count(m.cache_read_tokens ?? 0);
    const cacheWrite = count(m.cache_write_tokens ?? 0);
    if (!model || model.length > 100)
      return { ok: false, error: "Each entry names its model (1–100 characters)." };
    if (input === null || output === null || cacheRead === null || cacheWrite === null)
      return {
        ok: false,
        error:
          "input_tokens, output_tokens, cache_read_tokens and cache_write_tokens are whole numbers ≥ 0.",
      };
    // The same model twice: add them up.
    const t = byModel.get(model) ?? {
      model,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    t.inputTokens += input;
    t.outputTokens += output;
    t.cacheReadTokens += cacheRead;
    t.cacheWriteTokens += cacheWrite;
    byModel.set(model, t);
  }
  return { ok: true, value: { sessionId, step, models: [...byModel.values()] } };
}

/** Every token the model processed: new input, output, and the cached prompt read or written. */
export function totalTokens(t: TokenTotals): number {
  return t.input + t.output + t.cacheRead + t.cacheWrite;
}

export function addTotals(a: TokenTotals, b: TokenTotals): TokenTotals {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

export const NO_TOKENS: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** "1.2M tokens: 40K new input, 18K output, 1.1M cached" for a tooltip. */
export function tokenBreakdown(t: TokenTotals, compact: (n: number) => string): string {
  return [
    `${compact(totalTokens(t))} tokens: ${compact(t.input)} new input`,
    `${compact(t.output)} output`,
    `${compact(t.cacheRead + t.cacheWrite)} cached`,
  ].join(", ");
}
