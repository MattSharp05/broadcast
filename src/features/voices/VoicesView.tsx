"use client";

import { Fragment, useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import {
  VOICE_FILTERS,
  averageWpm,
  filterVoices,
  findVoice,
  lineForTone,
  voiceCounts,
  type LibraryVoice,
  type TakeKind,
  type VoiceFilter,
  type VoicesLibrary,
} from "@/lib/domain/voices-library";
import { PlayButton } from "./PlayButton";
import { PlayerProvider } from "./player";
import { VoicePanel } from "./VoicePanel";
import { Waveform } from "./Waveform";
import styles from "./voices.module.css";

export const TAKE_LABEL: Record<TakeKind, string> = {
  directed: "Directed",
  today: "Today’s method",
};

/**
 * The Voices tab: a card per voice, each playing the same sample script in five tones. Clicking a
 * card opens its panel under its row (the grid packs densely, so the row stays full).
 */
export function VoicesView({
  library,
  initialOpen,
}: {
  library: VoicesLibrary;
  initialOpen?: string;
}) {
  const [filter, setFilter] = useState<VoiceFilter>("all");
  const [take, setTake] = useState<TakeKind>("directed");
  const [open, setOpen] = useState<string | null>(
    findVoice(library.voices, initialOpen)?.id ?? null,
  );
  const shown = filterVoices(library.voices, filter);
  const toneName = (id: string) => library.tones.find((t) => t.id === id)?.name ?? id;
  const c = voiceCounts(library.voices);

  const openVoice = (id: string | null) => {
    setOpen(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("voice", id);
    else url.searchParams.delete("voice");
    window.history.replaceState(null, "", url);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") openVoice(null);
    };
    window.addEventListener("keydown", onKey);
    document
      .getElementById(`voice-panel-${open}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <PlayerProvider>
      <div className={styles.page}>
        <PageHeader
          title="Voices"
          stats={[
            { value: c.total, label: c.total === 1 ? "voice" : "voices" },
            { value: c.inUse, label: "in use" },
            { value: c.candidates, label: c.candidates === 1 ? "candidate" : "candidates" },
            { value: library.tones.length, label: "tones each" },
          ]}
        />
        <div className={styles.body}>
          <div className={styles.bar}>
            <div className={styles.seg} role="group" aria-label="Show">
              {VOICE_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={filter === f.value}
                  onClick={() => {
                    setFilter(f.value);
                  }}
                >
                  {f.label}
                  <span className={styles.count}>
                    {filterVoices(library.voices, f.value).length}
                  </span>
                </button>
              ))}
            </div>
            <div className={styles.seg} role="group" aria-label="Takes">
              {(["directed", "today"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={take === t}
                  onClick={() => {
                    setTake(t);
                  }}
                >
                  {TAKE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <ul className={styles.grid} aria-label="Voices">
            {shown.map((v) => (
              <Fragment key={v.id}>
                <VoiceCard
                  voice={v}
                  toneName={toneName}
                  take={take}
                  open={open === v.id}
                  onOpen={() => {
                    openVoice(open === v.id ? null : v.id);
                  }}
                />
                {open === v.id ? (
                  <VoicePanel
                    voice={v}
                    tones={library.tones}
                    take={take}
                    onTake={setTake}
                    onClose={() => {
                      openVoice(null);
                    }}
                  />
                ) : null}
              </Fragment>
            ))}
          </ul>
          <p className={styles.note}>
            Every voice reads the same sample script, “{library.script.title}”, one line per tone. A
            line’s tone comes from its role in the script (pace.json), so every film is directed the
            same way. Directed takes apply the tone (Chatterbox emotion and pacing settings, then
            the tone’s speed and pauses); today’s method is how our films sound now (Qwen3-TTS
            cloned from the voice’s reference, with the pacing cap). The library is mirrored from
            video-editor (<code>scripts/sync-voices-library.mjs</code>).
          </p>
        </div>
      </div>
    </PlayerProvider>
  );
}

function VoiceCard({
  voice,
  toneName,
  take,
  open,
  onOpen,
}: {
  voice: LibraryVoice;
  toneName: (id: string) => string;
  take: TakeKind;
  open: boolean;
  onOpen: () => void;
}) {
  const [tone, setTone] = useState("hook");
  const line = lineForTone(voice, tone) ?? voice.lines[0];
  const t = line?.takes[take] ?? null;
  const pace = averageWpm(voice, take);
  return (
    <li data-testid="voice-item" className={styles.item}>
      <div className={styles.title}>
        <button
          type="button"
          className={styles.name}
          data-testid="voice-name"
          aria-expanded={open}
          aria-controls={`voice-panel-${voice.id}`}
          onClick={onOpen}
        >
          {voice.name}
        </button>
        {voice.status === "Candidate" ? <span className={styles.cand}>Candidate</span> : null}
      </div>
      <div
        className={styles.card}
        data-testid="voice-card"
        data-open={open ? "" : undefined}
        onClick={onOpen}
      >
        <div className={styles.stage}>
          <p className={styles.line}>
            <span>{line ? toneName(line.tone) : ""}:</span> “{line?.text}”
          </p>
          <div className={styles.row}>
            <PlayButton
              src={t?.file}
              label={`${voice.name}, ${toneName(tone)}, ${TAKE_LABEL[take]}`}
              tone="light"
            />
            <Waveform src={t?.file} peaks={t?.peaks ?? []} />
          </div>
        </div>
        <div className={styles.tones} role="group" aria-label={`${voice.name} tones`}>
          {voice.lines.map((l) => (
            <button
              key={l.tone}
              type="button"
              aria-pressed={l.tone === tone}
              onClick={(e) => {
                e.stopPropagation();
                setTone(l.tone);
              }}
            >
              {toneName(l.tone)}
            </button>
          ))}
        </div>
        <dl className={styles.meta}>
          <div>
            <dt>Voice</dt>
            <dd>{voice.who}</dd>
          </div>
          <div>
            <dt>Pace</dt>
            <dd>{pace ? `${pace} wpm` : "No takes yet"}</dd>
          </div>
          <div>
            <dt>Engine</dt>
            <dd>{voice.engine}</dd>
          </div>
          <div>
            <dt>Used in</dt>
            <dd>
              {voice.usedIn.length
                ? `${voice.usedIn.length} video${voice.usedIn.length > 1 ? "s" : ""}`
                : "No videos yet"}
            </dd>
          </div>
        </dl>
      </div>
    </li>
  );
}
