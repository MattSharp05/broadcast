// Types for scripts/claude-usage-hook.mjs (unit tested from src/lib/domain/factory/usage.test.ts).

export interface ModelUsage {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

export function promptValues(entries: readonly unknown[]): Record<string, string>;
export function usageByModel(entries: readonly unknown[]): ModelUsage[];
export function buildReport(
  hook: { session_id?: string; transcript_path?: string } | null,
  read?: (path: string) => string[],
): {
  url: string;
  token: string;
  body: { session_id: string; step: string | null; models: ModelUsage[] };
} | null;
