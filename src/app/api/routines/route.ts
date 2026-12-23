import { NextResponse, type NextRequest } from "next/server";
import { configuredAppOrigin } from "@/lib/app-url";
import { nowFor } from "@/lib/clock";
import { createAdminSupabase } from "@/lib/db/admin";
import { authenticateApiKey } from "@/lib/db/api-keys";
import { resolveAccounts } from "@/lib/db/content-api";
import { FactoryError } from "@/lib/db/factory";
import { loadWorkspace } from "@/lib/db/workspace";
import { UNAUTHORIZED, problem, refLabel } from "@/lib/domain/content-api";
import { styleLook } from "@/lib/domain/factory/looks";
import { SUGGESTED_GENRES } from "@/lib/domain/genres";
import { parseRoutineRequest } from "@/lib/domain/routine-request";
import {
  layoutSlots,
  ruleFor,
  ruleLabel,
  scheduleIssues,
  toLocalInput,
} from "@/lib/domain/routines";
import { loadFormOptions, loadRoutineList } from "@/lib/routines/page";
import { startPlanning } from "@/lib/routines/planner";
import { saveRoutine } from "@/lib/routines/store";
import { SERVER_ERROR, apiKeyHeader, authorizedBody, problemResponse } from "../content/shared";

export const dynamic = "force-dynamic";

/**
 * Routines set up by a Claude session with the content API key (ADR 0014; docs/content-api.md →
 * Routines). A routine made here is laid out and planned; nothing is made or posted until Matthew
 * approves its plan on the routine's page.
 */

/** GET: what a routine can be made from (accounts, styles, voices, music…) and the routines so far. */
export async function GET(request: NextRequest) {
  try {
    const db = createAdminSupabase();
    const auth = await authenticateApiKey(db, apiKeyHeader(request));
    if (!auth) return problemResponse(UNAUTHORIZED, { "WWW-Authenticate": "Bearer" });
    const workspace = await loadWorkspace(db, auth.kind);
    const [options, routines] = await Promise.all([
      loadFormOptions(db, auth.workspaceId),
      loadRoutineList(db, auth.workspaceId),
    ]);
    return NextResponse.json({
      workspace: auth.kind,
      now: nowFor(workspace).toISOString(),
      timezone: workspace.timezone ?? "UTC",
      accounts: options.accounts.map((a) => ({ handle: a.handle, brand: a.brand })),
      formats: ["video", "carousel"],
      styles: options.styles.map((s) => ({ ...s, look: styleLook(s.key) })),
      voices: options.voices,
      music: options.music,
      genres: SUGGESTED_GENRES.map((g) => ({ key: g.key, label: g.label })),
      templates: options.templates.map((t) => ({ name: t.name, description: t.description })),
      routines: routines.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        accounts: r.accounts,
        starts_at: r.startsAt,
        ends_at: r.endsAt,
        posts_per_day: r.postsPerDay,
        posts: r.total,
        next_post_at: r.nextPostAt,
      })),
    });
  } catch (err) {
    console.error("GET /api/routines failed:", err);
    return problemResponse(SERVER_ERROR);
  }
}

/** POST: makes a routine and starts planning it, or with `dry_run` only answers with its schedule. */
export async function POST(request: NextRequest) {
  try {
    const req = await authorizedBody(request);
    if (!req.ok) return req.response;
    const { admin: db, auth } = req;
    const ws = auth.workspaceId;
    const workspace = await loadWorkspace(db, auth.kind);
    const timezone = workspace.timezone ?? "UTC";
    const now = nowFor(workspace);
    const options = await loadFormOptions(db, ws);

    const parsed = parseRoutineRequest(req.body, {
      now,
      timezone,
      choices: {
        styles: options.styles.map((s) => s.key),
        voices: options.voices.map((v) => v.key),
        music: options.music.map((m) => m.key),
        templates: options.templates,
      },
    });
    if (!parsed.ok) return problemResponse(problem(422, "invalid", parsed.problems.join(" ")));
    const { accounts, dryRun, ...input } = parsed.value;

    const found = await resolveAccounts(db, ws, accounts);
    if (!found.ok)
      return problemResponse(
        problem(
          422,
          "unknown_account",
          `No account ${found.missing.map(refLabel).join(", ")} in this key's workspace. Accounts: ${options.accounts.map((a) => `@${a.handle}`).join(", ")}.`,
        ),
      );
    const routine = { ...input, accountIds: found.accountIds, budgetUsd: null };
    const [issue] = scheduleIssues({ ...routine, timezone });
    if (issue) return problemResponse(problem(422, "invalid", issue.message));

    const handle = new Map(options.accounts.map((a) => [a.id, `@${a.handle}`]));
    const styleName = (key: string) => options.styles.find((s) => s.key === key)?.label ?? key;
    const schedule = layoutSlots({ ...routine, timezone }).map((s) => ({
      post_at: s.postAt.toISOString(),
      local: toLocalInput(s.postAt, timezone).replace("T", " "),
      account: handle.get(s.accountId) ?? null,
      post_of_day: s.postOfDay + 1,
      what: ruleLabel(ruleFor(routine.config, s.postOfDay), styleName),
      making_starts: s.buildAt.toISOString(),
      // Less time than asked for to make it: it may post late or be missed.
      short_notice: s.buildAt < now,
    }));
    const summary = {
      name: routine.name,
      timezone,
      approval: routine.approval,
      posts: schedule.length,
      schedule,
    };
    if (dryRun) return NextResponse.json({ dry_run: true, ...summary });

    const ctx = {
      db,
      workspaceId: ws,
      now,
      timezone,
      appUrl: configuredAppOrigin() ?? request.nextUrl.origin,
    };
    const id = await saveRoutine(ctx, null, routine);
    // The routine is saved either way: a planner that didn't start is started from its page.
    let planning: string;
    try {
      const plan = await startPlanning(ctx, id);
      planning =
        plan.kind === "fake"
          ? "Planned."
          : plan.kind === "session"
            ? "A planner session is writing the plan."
            : plan.kind === "error"
              ? `Planning didn't start: ${plan.message}`
              : `Planning didn't start by itself: ${plan.reason}`;
    } catch (err) {
      console.error(`POST /api/routines: planning ${id} failed:`, err);
      planning = "Planning didn't start. Start it from the routine's page.";
    }
    return NextResponse.json(
      {
        id,
        url: `${ctx.appUrl}/routines/${id}`,
        planning,
        message: "Nothing is made or posted until Matthew approves the plan on the routine's page.",
        ...summary,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof FactoryError) return problemResponse(problem(422, err.code, err.message));
    console.error("POST /api/routines failed:", err);
    return problemResponse(SERVER_ERROR);
  }
}
