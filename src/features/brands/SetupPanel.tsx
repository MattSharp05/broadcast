"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { TextArea } from "@/components/TextArea";
import { AudioPlayButton } from "@/features/factory/AudioPlayButton";
import type { SetupResult } from "@/app/(app)/accounts/brands/[id]/setup-actions";
import type { SetupView, StepRow } from "@/lib/brands/setup";
import {
  BRAND_PART_LABELS,
  COLOR_ROLES,
  TREATMENTS,
  TREATMENT_LABELS,
} from "@/lib/domain/brand-kit";
import { STEP_ASKS, type SetupOption } from "@/lib/domain/brand-setup";
import { PROFILE_PLATFORMS, PROFILE_PLATFORM_LABELS } from "@/lib/domain/profile-kit";
import type { VoiceOption } from "./BrandView";
import styles from "./setup.module.css";

export interface SetupActions {
  start: (brandId: string, idea: string) => Promise<SetupResult>;
  pick: (brandId: string, step: string, index: number) => Promise<SetupResult>;
  redo: (brandId: string, step: string, note: string) => Promise<SetupResult>;
  load: (brandId: string) => Promise<SetupResult>;
}

interface SetupPanelProps {
  view: SetupView;
  voices: readonly VoiceOption[];
  actions: SetupActions;
  /** A pick was written into the brand: the parts below show it. */
  onChanged: (view: SetupView) => void;
}

const STATUS_LABELS: Record<StepRow["status"], string> = {
  pending: "To come",
  running: "Drawing options",
  waiting: "Your pick",
  approved: "Picked",
  failed: "Needs a redo",
};

const POLL_MS = 8000;

/**
 * The guided set-up (ADR 0011, BC-50): Claude sessions propose options for each part of the
 * brand; Matthew picks one (written into the brand at once) or leaves a note for a redo.
 */
export function SetupPanel({ view, voices, actions, onChanged }: SetupPanelProps) {
  const [state, setState] = useState(view);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const brandId = state.brand.id;
  const steps = state.steps;
  const current =
    steps.find((s) => s.status === "running" || s.status === "waiting" || s.status === "failed") ??
    null;
  const running = current?.status === "running";

  const apply = (work: () => Promise<SetupResult>) => {
    setError(null);
    start(async () => {
      const res = await work();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setState(res.view);
      setPrompt(res.start?.kind === "manual" ? res.start.prompt : null);
      if (res.start?.kind === "error") setError(res.start.message);
      onChanged(res.view);
    });
  };

  // While a session draws options, check every few seconds for them.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void actions.load(brandId).then((res) => {
        if (res.ok) setState(res.view);
      });
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [running, brandId, actions]);

  if (!steps.length)
    return (
      <StartSetup
        view={state}
        pending={pending}
        error={error}
        onStart={(idea) => {
          apply(() => actions.start(brandId, idea));
        }}
      />
    );

  const done = steps.every((s) => s.status === "approved");
  return (
    <section className={styles.panel} aria-labelledby="setup-title">
      <header className={styles.head}>
        <h2 id="setup-title">Guided set-up</h2>
        <span className={styles.count}>
          {steps.filter((s) => s.status === "approved").length} of {steps.length} picked
        </span>
      </header>
      <ol className={styles.strip} aria-label="Set-up steps">
        {steps.map((s) => (
          <li key={s.step} data-status={s.status} aria-current={s === current ? "step" : undefined}>
            <span className={styles.stripLabel}>{BRAND_PART_LABELS[s.step]}</span>
            <span className={styles.stripState}>{STATUS_LABELS[s.status]}</span>
          </li>
        ))}
      </ol>

      {done ? (
        <p className={styles.note}>Set-up done. Every part can still be changed below.</p>
      ) : null}

      {current ? (
        <CurrentStep
          key={`${current.step}-${current.attempt}-${current.status}`}
          row={current}
          files={state.files}
          voices={voices}
          pending={pending}
          onPick={(i) => {
            apply(() => actions.pick(brandId, current.step, i));
          }}
          onRedo={(note) => {
            apply(() => actions.redo(brandId, current.step, note));
          }}
        />
      ) : null}

      {prompt ? (
        <div className={styles.manual}>
          <p>
            The set-up routine isn&apos;t connected yet. Paste this into a new Claude Code session
            on video-editor:
          </p>
          <TextArea aria-label="Session prompt" value={prompt} readOnly rows={6} maxRows={10} />
        </div>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function StartSetup({
  view,
  pending,
  error,
  onStart,
}: {
  view: SetupView;
  pending: boolean;
  error: string | null;
  onStart: (idea: string) => void;
}) {
  const [idea, setIdea] = useState(view.brand.idea);
  return (
    <section className={styles.panel} aria-labelledby="setup-title">
      <header className={styles.head}>
        <h2 id="setup-title">Guided set-up</h2>
      </header>
      <p className={styles.note}>
        Write what the brand is about. Claude sessions then propose options for each part, in order:
        name, palette, typefaces, logo, voiceover, video rules and profiles. You pick one, or leave
        a note and ask for others.
      </p>
      <label className={styles.ideaField}>
        <span>Brand idea</span>
        <TextArea
          value={idea}
          rows={3}
          maxRows={8}
          maxLength={2000}
          placeholder="What the videos are about and who they're for"
          onChange={(e) => {
            setIdea(e.target.value);
          }}
        />
      </label>
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={pending || !idea.trim()}
          onClick={() => {
            onStart(idea);
          }}
        >
          {pending ? "Starting…" : "Start set-up"}
        </Button>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function CurrentStep({
  row,
  files,
  voices,
  pending,
  onPick,
  onRedo,
}: {
  row: StepRow;
  files: Record<string, string>;
  voices: readonly VoiceOption[];
  pending: boolean;
  onPick: (index: number) => void;
  onRedo: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const label = BRAND_PART_LABELS[row.step];
  return (
    <div className={styles.current} data-step={row.step}>
      <h3 className={styles.stepTitle}>
        {label}
        {row.attempt > 1 ? <span className={styles.attempt}> · try {row.attempt}</span> : null}
      </h3>
      <p className={styles.ask}>{STEP_ASKS[row.step]}</p>
      {row.note ? <p className={styles.yourNote}>Your note: {row.note}</p> : null}

      {row.status === "running" ? (
        <p className={styles.waiting} role="status">
          {row.message ?? "A Claude session is drawing the options."}{" "}
          {row.sessionUrl ? (
            <a href={row.sessionUrl} target="_blank" rel="noreferrer">
              Open the session
            </a>
          ) : null}
        </p>
      ) : null}

      {row.status === "failed" ? (
        <p className={styles.error} role="alert">
          {row.message ?? "The session couldn't finish this step."}
        </p>
      ) : null}

      {row.status === "waiting" ? (
        <ul className={styles.options} aria-label={`${label} options`}>
          {row.options.map((o, i) => (
            <li key={i} className={styles.option}>
              <OptionBody option={o} index={i} files={files} voices={voices} />
              {o.why ? <p className={styles.why}>{o.why}</p> : null}
              <Button
                variant="primary"
                disabled={pending}
                aria-label={`Pick option ${i + 1}`}
                onClick={() => {
                  onPick(i);
                }}
              >
                Pick
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {row.status !== "running" ? (
        <div className={styles.redo}>
          <label className={styles.ideaField}>
            <span>None of these? Say what to change</span>
            <TextArea
              value={note}
              rows={2}
              maxRows={6}
              maxLength={2000}
              placeholder="e.g. warmer colours, a shorter name"
              onChange={(e) => {
                setNote(e.target.value);
              }}
            />
          </label>
          <div className={styles.actions}>
            <Button
              disabled={pending || !note.trim()}
              onClick={() => {
                onRedo(note);
              }}
            >
              Redo with note
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OptionBody({
  option,
  index,
  files,
  voices,
}: {
  option: SetupOption;
  index: number;
  files: Record<string, string>;
  voices: readonly VoiceOption[];
}) {
  const preview = option.preview ? files[option.preview] : undefined;
  const previewImg = preview ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed Storage URL
    <img className={styles.preview} src={preview} alt={`Preview of option ${index + 1}`} />
  ) : null;

  if ("name" in option)
    return (
      <div className={styles.nameOption}>
        <b>{option.name}</b>
        <span>{option.promise}</span>
      </div>
    );
  if ("palette" in option)
    return (
      <div>
        <div className={styles.paletteRow}>
          {COLOR_ROLES.map((role) => (
            <span key={role} className={styles.chip}>
              <span
                className={styles.chipColour}
                // Brand colours are data, shown only inside the chip.
                style={{ background: option.palette[role] }}
                aria-hidden="true"
              />
              <span className={styles.chipLabel}>
                {role} {option.palette[role]}
              </span>
            </span>
          ))}
        </div>
        {previewImg}
      </div>
    );
  if ("typefaces" in option)
    return (
      <div className={styles.typeOption}>
        <span className={styles.typeSample} style={{ fontFamily: option.typefaces.headline }}>
          How a zipper works
        </span>
        <span style={{ fontFamily: option.typefaces.body }}>
          {option.typefaces.headline} with {option.typefaces.body}
        </span>
        {previewImg}
      </div>
    );
  if ("logo" in option) {
    const src = files[option.logo];
    return src ? (
      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed Storage URL
      <img
        className={styles.logo}
        src={src}
        width={110}
        height={110}
        alt={`Logo option ${index + 1}`}
      />
    ) : (
      <span className={styles.why}>The logo file is missing.</span>
    );
  }
  if ("voice_key" in option) {
    const v = voices.find((x) => x.key === option.voice_key);
    return (
      <div className={styles.voiceOption}>
        <b>{v?.label ?? option.voice_key}</b>
        {v?.description ? <span>{v.description}</span> : null}
        {v ? <AudioPlayButton src={v.sample_url} label={`Play ${v.label}`} /> : null}
      </div>
    );
  }
  if ("treatments" in option)
    return (
      <div className={styles.rulesOption}>
        <p>
          <b>Signature:</b> {option.signature}
        </p>
        <p>
          <b>Never:</b> {option.never.join(" · ")}
        </p>
        <details>
          <summary>Treatments</summary>
          <dl>
            {TREATMENTS.map((t) => (
              <div key={t}>
                <dt>{TREATMENT_LABELS[t]}</dt>
                <dd>{option.treatments[t]}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    );
  return (
    <dl className={styles.profilesOption}>
      {PROFILE_PLATFORMS.map((p) => {
        const c = option.profiles[p];
        if (!c) return null;
        return (
          <div key={p}>
            <dt>{PROFILE_PLATFORM_LABELS[p]}</dt>
            <dd>
              <b>@{c.handles[0]}</b> · {c.name}
              <br />
              {c.bio}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
