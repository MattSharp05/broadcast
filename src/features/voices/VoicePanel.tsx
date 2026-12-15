"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { StatusDot, type StatusTone } from "@/components/StatusDot";
import { Tag } from "@/components/Tag";
import {
  lineForTone,
  paceVerdict,
  projectName,
  stressParts,
  type LibraryVoice,
  type TakeKind,
  type VoiceLine,
  type VoiceTake,
  type VoiceTone,
} from "@/lib/domain/voices-library";
import { PlayButton } from "./PlayButton";
import { Waveform } from "./Waveform";
import styles from "./voices.module.css";

const STATUS_TONE: Record<LibraryVoice["status"], StatusTone> = {
  "In use": "good",
  Ready: "accent",
  Candidate: "neutral",
};

const ENGINE_NAME: Record<VoiceTake["engine"], string> = {
  qwen: "Qwen3-TTS clone",
  chatterbox: "Chatterbox",
  kokoro: "Kokoro",
};

interface VoicePanelProps {
  voice: LibraryVoice;
  tones: readonly VoiceTone[];
  take: TakeKind;
  onTake: (t: TakeKind) => void;
  onClose: () => void;
}

/** A voice opened in the grid: its tones, the sample script line by line, and how it was made. */
export function VoicePanel({ voice, tones, take, onTake, onClose }: VoicePanelProps) {
  const [tab, setTab] = useState<"tones" | "about">("tones");
  const [tone, setTone] = useState("hook");
  const toneOf = (id: string) => tones.find((t) => t.id === id);
  const line = lineForTone(voice, tone) ?? voice.lines[0];
  const current = line?.takes[take] ?? null;
  const target = toneOf(tone)?.targetWpm;

  return (
    <li
      className={styles.panel}
      id={`voice-panel-${voice.id}`}
      data-testid="voice-panel"
      aria-label={`${voice.name} details`}
    >
      <div className={styles.ph}>
        <div className={styles.phText}>
          <div className={styles.phTitle}>
            <h2>{voice.name}</h2>
            <StatusDot tone={STATUS_TONE[voice.status]}>{voice.status}</StatusDot>
            <Tag label={voice.who} />
            <Tag label={voice.kind} />
            <Tag label={voice.engine} />
          </div>
          <p>{voice.design ?? voice.picked ?? ""}</p>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={`Close ${voice.name}`}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>

      <div className={styles.seg} role="tablist" aria-label="Sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tones"}
          onClick={() => {
            setTab("tones");
          }}
        >
          Tones and direction
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "about"}
          onClick={() => {
            setTab("about");
          }}
        >
          How it’s made
        </button>
      </div>

      {tab === "tones" ? (
        <>
          <div className={styles.top}>
            <div className={styles.player} data-testid="voice-player">
              <div className={styles.darkSeg} role="group" aria-label="Tone">
                {tones.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tone === t.id}
                    onClick={() => {
                      setTone(t.id);
                    }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              {line ? (
                <p className={styles.quote}>
                  “<Stressed line={line} />”
                </p>
              ) : null}
              <p className={styles.dir}>Direction: {line?.direction}</p>
              <div className={styles.row}>
                <PlayButton
                  src={current?.file}
                  label={`${voice.name}, ${toneOf(tone)?.name ?? tone}`}
                  size="lg"
                  tone="light"
                />
                <Waveform src={current?.file} peaks={current?.peaks ?? []} height={40} />
              </div>
              <div className={styles.darkSeg} role="group" aria-label="Take">
                {(["directed", "today"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={take === k}
                    onClick={() => {
                      onTake(k);
                    }}
                  >
                    {k === "directed" ? "Directed" : "Today’s method"}
                  </button>
                ))}
              </div>
              <ul className={styles.foot}>
                {current ? (
                  <>
                    <li>
                      Pace <b>{current.wpm}</b> wpm{target ? ` (aim ${target})` : ""}
                    </li>
                    <li>
                      Pitch range <b>{current.pitchRangeSt}</b> semitones
                    </li>
                    <li>
                      Words <b>{current.wordsOk ? "all heard" : "check"}</b>
                    </li>
                  </>
                ) : (
                  <li>Not generated yet</li>
                )}
              </ul>
            </div>
            <div className={styles.side}>
              <div className={styles.box}>
                <h3>Whole read</h3>
                <p className={styles.muted}>The five lines joined with each take’s pauses.</p>
                {(["directed", "today"] as const).map((k) => (
                  <div key={k} className={styles.readRow}>
                    <PlayButton
                      src={voice.reads[k]?.file}
                      label={`${voice.name} whole read, ${k}`}
                      size="sm"
                      tone="soft"
                    />
                    <span>{k === "directed" ? "Directed" : "Today’s method"}</span>
                    <span className={styles.muted}>
                      {voice.reads[k]
                        ? `${voice.reads[k].seconds.toFixed(1)} s`
                        : "Not generated yet"}
                    </span>
                  </div>
                ))}
              </div>
              {voice.reference ? (
                <div className={styles.box}>
                  <h3>Reference clip</h3>
                  <div className={styles.readRow}>
                    <PlayButton
                      src={voice.reference.file}
                      label={`${voice.name} reference clip`}
                      size="sm"
                      tone="soft"
                    />
                    <span className={styles.muted}>{voice.reference.seconds.toFixed(1)} s</span>
                  </div>
                  <p className={styles.muted}>“{voice.reference.text}”</p>
                </div>
              ) : null}
            </div>
          </div>

          <h3 className={styles.sh}>
            Tones{" "}
            <span>Every line is read in one of these. Its role in the script picks the tone.</span>
          </h3>
          <div className={styles.toneGrid}>
            {tones.map((t) => {
              const l = lineForTone(voice, t.id);
              const d = l?.takes.directed ?? null;
              const v = d ? paceVerdict(d.wpm, t.targetWpm) : null;
              return (
                <div key={t.id} className={styles.tone} data-testid="voice-tone">
                  <div className={styles.toneHead}>
                    <b>{t.name}</b>
                    <PlayButton
                      src={d?.file}
                      label={`${voice.name}, ${t.name}, directed`}
                      size="sm"
                    />
                  </div>
                  <p className={styles.muted}>{t.when}</p>
                  <div className={styles.instr}>
                    <b>Direction</b>
                    {t.direction}
                  </div>
                  <dl className={styles.set}>
                    {voice.engine === "Kokoro" ? (
                      <>
                        <dt>Emotion</dt>
                        <dd>Not available in Kokoro</dd>
                      </>
                    ) : (
                      <>
                        <dt>Exaggeration</dt>
                        <dd>{t.exaggeration}</dd>
                        <dt>CFG weight</dt>
                        <dd>{t.cfgWeight}</dd>
                      </>
                    )}
                    <dt>Target pace</dt>
                    <dd>{t.targetWpm} wpm</dd>
                    <dt>Pauses</dt>
                    <dd>
                      {t.pauseBeforeS ? `${t.pauseBeforeS} s before, ` : ""}
                      {t.pauseAfterS} s after
                    </dd>
                    <dt>Roles</dt>
                    <dd>{t.roles.join(", ")}</dd>
                  </dl>
                  <p className={styles.measured} data-verdict={v ?? undefined}>
                    {d
                      ? `${d.wpm} wpm${v === "fast" ? ", fast" : v === "slow" ? ", slow" : ""}, ${d.pitchRangeSt} st range`
                      : "Not generated yet"}
                  </p>
                </div>
              );
            })}
          </div>

          <h3 className={styles.sh}>
            Direction, line by line{" "}
            <span>
              Each line’s tone, its direction, what the engine received, and what came out.
            </span>
          </h3>
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="voice-direction">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Line</th>
                  <th>Tone</th>
                  <th>Direction</th>
                  <th>Applied (directed)</th>
                  <th>Directed</th>
                  <th>Today’s method</th>
                </tr>
              </thead>
              <tbody>
                {voice.lines.map((l) => (
                  <tr key={l.id}>
                    <td className={styles.muted}>{l.id}</td>
                    <td className={styles.ln}>
                      <Stressed line={l} />
                    </td>
                    <td>
                      <span className={styles.chip}>{toneOf(l.tone)?.name ?? l.tone}</span>
                    </td>
                    <td className={styles.d}>{l.direction}</td>
                    <td className={styles.ap}>
                      <Applied t={l.takes.directed} />
                    </td>
                    <td>
                      <Measured
                        t={l.takes.directed}
                        target={toneOf(l.tone)?.targetWpm}
                        label={`${voice.name} line ${l.id}, directed`}
                      />
                    </td>
                    <td>
                      <Measured
                        t={l.takes.today}
                        target={toneOf(l.tone)?.targetWpm}
                        label={`${voice.name} line ${l.id}, today’s method`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className={styles.about}>
          <div className={styles.box}>
            <h3>Made from</h3>
            <dl className={styles.kv}>
              <dt>Key</dt>
              <dd>{voice.id}</dd>
              <dt>Engine</dt>
              <dd>{voice.engine}</dd>
              <dt>Kind</dt>
              <dd>{voice.kind}</dd>
              <dt>Picked</dt>
              <dd>{voice.picked ?? "Not picked yet"}</dd>
            </dl>
            {voice.design ? (
              <>
                <h3>Design prompt</h3>
                <p>{voice.design}</p>
              </>
            ) : null}
          </div>
          <div className={styles.box}>
            <h3>Suits</h3>
            <p>{voice.suits}</p>
            <h3>Avoid for</h3>
            <p>{voice.avoid}</p>
          </div>
          <div className={styles.box}>
            <h3>Used in</h3>
            {voice.usedIn.length ? (
              <ul className={styles.used}>
                {voice.usedIn.map((p) => (
                  <li key={p}>{projectName(p)}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>No videos yet.</p>
            )}
          </div>
          <div className={styles.box}>
            <h3>How a take is made</h3>
            <p>
              <b>Today’s method:</b>{" "}
              {voice.engine === "Qwen3-TTS"
                ? "Qwen3-TTS Base cloned from the reference clip (seed 7). It takes no instruction and copies the reference’s delivery."
                : `${voice.engine} with its default settings.`}{" "}
              A line above 168 wpm is slowed toward 162, never below 0.85×.
            </p>
            <p>
              <b>Directed:</b>{" "}
              {voice.engine === "Kokoro"
                ? "Kokoro has no emotion control, so only the tone’s speed and pauses apply."
                : `Chatterbox ${voice.reference ? "cloned from the same reference clip" : "in its built-in voice"} with the tone’s exaggeration and CFG weight.`}{" "}
              Then the line is moved toward the tone’s target pace (0.85–1.10×, pitch kept) and
              joined with the tone’s pauses.
            </p>
            <p className={styles.muted}>
              {voice.rights ??
                "AI voice: the caption credits it and the post carries the AI label."}
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

function Stressed({ line }: { line: VoiceLine }) {
  return (
    <>
      {stressParts(line.text, line.stress).map((p, i) =>
        p.stressed ? (
          <mark key={i} className={styles.stress}>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function Applied({ t }: { t: VoiceTake | null }) {
  if (!t) return <span className={styles.muted}>Not generated yet</span>;
  return (
    <>
      <span>{ENGINE_NAME[t.engine]}</span>
      {t.exaggeration != null ? (
        <span>
          Exaggeration {t.exaggeration}, CFG {t.cfgWeight}
        </span>
      ) : null}
      <span>Speed {t.speed === 1 ? "unchanged" : `${t.speed.toFixed(2)}×`}</span>
      <span>
        Pause {t.pauseBeforeS ? `${t.pauseBeforeS} s before, ` : ""}
        {t.pauseAfterS} s after
      </span>
    </>
  );
}

function Measured({ t, target, label }: { t: VoiceTake | null; target?: number; label: string }) {
  if (!t) return <span className={styles.muted}>Not generated yet</span>;
  const v = target ? paceVerdict(t.wpm, target) : "on";
  return (
    <div className={styles.ms}>
      <PlayButton src={t.file} label={label} size="sm" tone="soft" />
      <span>
        <span className={styles.verdict} data-verdict={v}>
          {t.wpm} wpm
        </span>
        <br />
        {t.pitchRangeSt} st
        <br />
        {t.wordsOk ? (
          "Words ✓"
        ) : (
          <span className={styles.verdict} data-verdict="fast" title={`Heard: ${t.heard}`}>
            Heard “{t.heard}”
          </span>
        )}
      </span>
    </div>
  );
}
