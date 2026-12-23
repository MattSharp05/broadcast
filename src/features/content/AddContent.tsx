"use client";

import { TriangleExclamationPoint, Upload } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import {
  MAX_CAPTION_LENGTH,
  firstTime,
  localInputToUtc,
  utcToLocalInput,
  type ContentAccount,
} from "@/lib/domain/content";
import { duration as durationLabel, whenLabel } from "@/lib/domain/format";
import { sizeLabel } from "@/lib/media/checks";
import styles from "./content.module.css";
import { SlideList } from "./SlideList";
import { isImage, readSlides, slideIssues, type ReadSlides } from "./slides";
import { readVideo, type ReadVideo } from "./media";
import type { ActionResult, AddContentInput, AddedContent } from "./types";
import { putFile, requestSlidesTicket, requestUploadTicket } from "./upload";
import { TextArea } from "@/components/TextArea";

export interface AddContentPreset {
  accountIds: string[];
  /** Pin to this time (an open slot that isn't the account's next one). */
  pinAt?: Date;
}

export interface AddContentProps {
  open: boolean;
  onClose: () => void;
  accounts: readonly ContentAccount[];
  preset?: AddContentPreset | null;
  /** The workspace clock. */
  now: Date;
  timezone: string;
  addContent: (input: AddContentInput) => Promise<ActionResult<AddedContent>>;
  onAdded: (result: AddedContent) => void;
}

type Phase =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "uploading"; progress: number }
  | { kind: "saving" };

const HOUR_MS = 3_600_000;

/** The next whole hour, at least an hour away: a sensible default for "Pin to a time". */
function defaultPin(now: Date): Date {
  return new Date(Math.ceil((now.getTime() + HOUR_MS) / HOUR_MS) * HOUR_MS);
}

function slotLabel(account: ContentAccount, now: Date, timezone: string): string {
  if (account.paused) return "Paused";
  if (!account.nextOpenSlot) return "No slots yet";
  return `Next open slot ${whenLabel(new Date(account.nextOpenSlot), now, timezone)}`;
}

/**
 * Add content (BC-14, mockup "add content"): choose a 9:16 video, write the caption, pick the
 * accounts and the timing. The file is checked in the browser, uploaded straight to Storage with a
 * progress bar (ADR 0005), checked again on the server and queued on every chosen account.
 */
// The accounts last added to, so the next Add content starts there (this browser only).
const LAST_ACCOUNTS_KEY = "broadcast:add-content:accounts";

function lastAccounts(accounts: readonly { id: string }[]): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LAST_ACCOUNTS_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return accounts.map((a) => a.id).filter((id) => saved.includes(id));
  } catch {
    return [];
  }
}

function rememberAccounts(ids: string[]) {
  try {
    localStorage.setItem(LAST_ACCOUNTS_KEY, JSON.stringify(ids));
  } catch {
    // Private mode or storage off: the dialog just starts empty next time.
  }
}

export function AddContent(props: AddContentProps) {
  // Fresh state every time it opens.
  const [opened, setOpened] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setOpened((n) => n + 1);
  }
  if (!props.open) return null;
  return <AddContentForm key={opened} {...props} />;
}

function AddContentForm({
  onClose,
  accounts,
  preset,
  now,
  timezone,
  addContent,
  onAdded,
}: AddContentProps) {
  const ids = {
    file: useId(),
    caption: useId(),
    pin: useId(),
    hint: useId(),
  };
  const [video, setVideo] = useState<ReadVideo | null>(null);
  // An image carousel instead of a video (ADR 0014).
  const [slides, setSlides] = useState<ReadSlides | null>(null);
  const [alts, setAlts] = useState<Record<string, string>>({});
  const [caption, setCaption] = useState("");
  const [selected, setSelected] = useState<Set<string>>(
    () =>
      new Set(
        preset?.accountIds.length
          ? preset.accountIds
          : accounts.length === 1
            ? accounts.map((a) => a.id)
            : lastAccounts(accounts),
      ),
  );
  const [mode, setMode] = useState<"queue" | "pinned">(preset?.pinAt ? "pinned" : "queue");
  const [pinLocal, setPinLocal] = useState(() =>
    utcToLocalInput(preset?.pinAt ?? defaultPin(now), timezone),
  );
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const thumbUrl = video?.thumbnailUrl ?? null;

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(
    () => () => {
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    },
    [thumbUrl],
  );

  // Object URLs live as long as the dialog: slides move between lists.
  const slideUrls = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const url of slideUrls.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const busy = phase.kind !== "idle";
  const chosen = accounts.filter((a) => selected.has(a.id));
  const pinAt = mode === "pinned" ? localInputToUtc(pinLocal, timezone) : null;
  const pinProblem =
    mode !== "pinned"
      ? null
      : !pinAt
        ? "Choose a date and time."
        : pinAt <= now
          ? "That time has passed. Choose a later one."
          : null;

  const hint = useMemo(() => {
    if (chosen.length === 0) return "Choose at least one account.";
    const pausedNote = chosen.some((a) => a.paused)
      ? " Paused accounts post once they are reconnected."
      : "";
    if (mode === "pinned") {
      if (!pinAt || pinProblem) return pinProblem ?? "";
      const only = chosen.length === 1 ? chosen[0] : undefined;
      const where = only ? `@${only.handle}` : "every selected account";
      return `Posts ${whenLabel(pinAt, now, timezone)} on ${where}.${pausedNote}`;
    }
    const first = firstTime(
      chosen
        .filter((a) => !a.paused)
        .map((a) => (a.nextOpenSlot ? new Date(a.nextOpenSlot) : null)),
    );
    if (first) return `The first post goes out ${whenLabel(first, now, timezone)}.${pausedNote}`;
    if (chosen.every((a) => a.paused))
      return "Paused, so it waits until the account is reconnected.";
    return `No open slots, so it waits in the backlog.${pausedNote}`;
  }, [chosen, mode, pinAt, pinProblem, now, timezone]);

  const issues = slides ? slideIssues(slides) : (video?.issues ?? []);
  const ready =
    (slides ? issues.length === 0 : video?.issues.length === 0) &&
    chosen.length > 0 &&
    pinProblem === null &&
    caption.length <= MAX_CAPTION_LENGTH &&
    !busy;

  async function choose(files: File[]) {
    const [file] = files;
    if (!file || busy) return;
    setError(null);
    const images = files.filter(isImage);
    if (images.length > 0 && images.length < files.length) {
      setError("Choose one video, or images only.");
      return;
    }
    if (images.length === 0 && files.length > 1) {
      setError("Choose one video at a time, or several images for a carousel.");
      return;
    }
    setVideo(null);
    setPhase({ kind: "reading" });
    try {
      if (images.length === 0) {
        setSlides(null);
        setVideo(await readVideo(file));
        return;
      }
      const read = await readSlides(images);
      slideUrls.current.push(...read.slides.map((s) => s.url));
      setSlides(read);
    } finally {
      setPhase({ kind: "idle" });
    }
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    void choose([...e.dataTransfer.files]);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Uploads the file or files; what addContent needs to find them. */
  async function upload(
    signal: AbortSignal,
  ): Promise<Pick<AddContentInput, "fileName" | "videoPath" | "thumbnailPath" | "slides"> | null> {
    if (slides) {
      const list = slides.slides;
      const ticket = await requestSlidesTicket(list.map((s) => s.blob.size));
      const paths: { path: string; alt: string }[] = [];
      for (const [i, s] of list.entries()) {
        const to = ticket.slides[i];
        if (!to) throw new Error("Couldn't start the upload. Try again.");
        await putFile(
          to.uploadUrl,
          s.blob,
          "image/jpeg",
          (p) => {
            setPhase({ kind: "uploading", progress: (i + p) / list.length });
          },
          signal,
        );
        paths.push({ path: to.path, alt: alts[s.url] ?? "" });
      }
      return {
        fileName: list[0]?.name ?? "",
        videoPath: "",
        thumbnailPath: null,
        slides: paths,
      };
    }
    if (!video) return null;
    const ticket = await requestUploadTicket(video.file);
    await putFile(
      ticket.video.uploadUrl,
      video.file,
      ticket.contentType,
      (p) => {
        setPhase({ kind: "uploading", progress: p });
      },
      signal,
    );
    let thumbnailPath: string | null = null;
    if (video.thumbnail) {
      try {
        await putFile(ticket.thumbnail.uploadUrl, video.thumbnail, "image/jpeg", undefined, signal);
        thumbnailPath = ticket.thumbnail.path;
      } catch (err) {
        if (signal.aborted) throw err;
        // The card keeps its placeholder; the video itself is what matters.
      }
    }
    return { fileName: video.file.name, videoPath: ticket.video.path, thumbnailPath };
  }

  async function submit() {
    if (!ready) return;
    setError(null);
    const controller = new AbortController();
    abort.current = controller;
    try {
      setPhase({ kind: "uploading", progress: 0 });
      const uploaded = await upload(controller.signal);
      if (!uploaded) return;
      setPhase({ kind: "saving" });
      const result = await addContent({
        ...uploaded,
        caption,
        accountIds: chosen.map((a) => a.id),
        timing: mode === "pinned" ? { kind: "pinned", local: pinLocal } : { kind: "queue" },
      });
      if (!result.ok) {
        setError(result.error);
        setPhase({ kind: "idle" });
        return;
      }
      rememberAccounts(chosen.map((a) => a.id));
      onAdded(result.value);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
      setPhase({ kind: "idle" });
    }
  }

  const info = video?.info;

  return (
    <Modal
      open
      onClose={onClose}
      title="Add content"
      subtitle="It joins the back of each selected account's queue."
      data-testid="add-content"
      footer={
        <>
          <span className={styles.count}>
            {chosen.length} account{chosen.length === 1 ? "" : "s"} selected
          </span>
          <div data-grow />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ready} onClick={() => void submit()}>
            {mode === "pinned" ? "Pin post" : "Add to queue"}
          </Button>
        </>
      }
    >
      <div className={styles.form} aria-busy={busy}>
        <label
          className={styles.drop}
          data-over={dragging ? "" : undefined}
          data-bad={issues.length > 0 ? "" : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={onDrop}
          htmlFor={ids.file}
        >
          {(slides?.slides[0]?.url ?? thumbUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL
            <img className={styles.preview} src={slides?.slides[0]?.url ?? thumbUrl ?? ""} alt="" />
          ) : (
            <Upload aria-hidden="true" />
          )}
          <span className={styles.dropText}>
            <b>
              {phase.kind === "reading"
                ? "Reading…"
                : slides
                  ? `Image carousel, ${slides.slides.length} ${slides.slides.length === 1 ? "image" : "images"}`
                  : video
                    ? video.file.name
                    : "Drop a vertical video, or images for a carousel"}
            </b>
            <span className={styles.help}>
              {slides
                ? "Posted in this order. Choose again to replace them."
                : info
                  ? `${info.width} × ${info.height}, ${durationLabel(Math.round(info.durationS))}, ${sizeLabel(video.file.size)}`
                  : "MP4 or MOV in 9:16, 3 to 90 seconds, up to 50 MB. Or 2 to 20 images."}
            </span>
          </span>
          <input
            id={ids.file}
            className={styles.fileInput}
            type="file"
            multiple
            accept="video/mp4,video/quicktime,.mp4,.mov,.m4v,image/*"
            disabled={busy}
            onChange={(e) => {
              void choose([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
            data-testid="add-content-file"
          />
        </label>
        {issues.length > 0 ? (
          <div className={styles.note} data-tone="bad" role="alert" data-testid="media-issues">
            <TriangleExclamationPoint aria-hidden="true" />
            <span>
              {issues.map((i) => (
                <span key={i.message} className={styles.issue}>
                  {i.message}
                </span>
              ))}
            </span>
          </div>
        ) : null}

        {slides && slides.slides.length > 0 ? (
          <SlideList
            slides={slides.slides}
            alts={alts}
            disabled={busy}
            onAlt={(url, alt) => {
              setAlts((a) => ({ ...a, [url]: alt }));
            }}
            onMove={(from, to) => {
              const list = [...slides.slides];
              const [moved] = list.splice(from, 1);
              if (moved) list.splice(to, 0, moved);
              setSlides({ ...slides, slides: list });
            }}
            onRemove={(i) => {
              setSlides({ ...slides, slides: slides.slides.filter((_, j) => j !== i) });
            }}
          />
        ) : null}

        <div className={styles.field}>
          <label htmlFor={ids.caption}>Caption</label>
          <TextArea
            id={ids.caption}
            className={styles.input}
            rows={3}
            value={caption}
            maxLength={MAX_CAPTION_LENGTH}
            placeholder="What it is about. The first line becomes the card title."
            onChange={(e) => {
              setCaption(e.target.value);
            }}
            disabled={busy}
          />
        </div>

        <fieldset className={styles.field} disabled={busy}>
          <legend>Post to</legend>
          {accounts.length === 0 ? (
            <p className={styles.help}>No accounts yet. Add one on the Accounts tab.</p>
          ) : (
            <div className={styles.picks}>
              {accounts.map((a) => (
                <label key={a.id} className={styles.pick} data-account={a.handle}>
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => {
                      toggle(a.id);
                    }}
                  />
                  <Avatar handle={a.handle} platform={a.platform} colour={a.avatar} size={30} />
                  <span className={styles.handle}>@{a.handle}</span>
                  <span className={styles.slot} data-paused={a.paused ? "" : undefined}>
                    {slotLabel(a, now, timezone)}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className={styles.field} disabled={busy}>
          <legend>Timing</legend>
          <div className={styles.radio}>
            <label>
              <input
                type="radio"
                name="timing"
                value="queue"
                checked={mode === "queue"}
                onChange={() => {
                  setMode("queue");
                }}
              />
              Next open slot
            </label>
            <label>
              <input
                type="radio"
                name="timing"
                value="pinned"
                checked={mode === "pinned"}
                onChange={() => {
                  setMode("pinned");
                }}
              />
              Pin to a time
            </label>
          </div>
          {mode === "pinned" ? (
            <input
              id={ids.pin}
              className={styles.input}
              type="datetime-local"
              aria-label="Pinned time"
              aria-describedby={ids.hint}
              value={pinLocal}
              min={utcToLocalInput(now, timezone)}
              onChange={(e) => {
                setPinLocal(e.target.value);
              }}
            />
          ) : null}
          <span
            id={ids.hint}
            className={styles.help}
            data-tone={pinProblem ? "bad" : undefined}
            data-testid="timing-hint"
          >
            {hint}
          </span>
        </fieldset>

        {phase.kind === "uploading" || phase.kind === "saving" ? (
          <div className={styles.progress} data-testid="upload-progress">
            <span>
              {phase.kind === "uploading"
                ? `Uploading ${Math.round(phase.progress * 100)}%`
                : "Adding to queues…"}
            </span>
            <div
              className={styles.bar}
              role="progressbar"
              aria-label="Upload"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={phase.kind === "uploading" ? Math.round(phase.progress * 100) : 100}
            >
              <span
                style={{
                  width: `${phase.kind === "uploading" ? Math.round(phase.progress * 100) : 100}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <div className={styles.note} data-tone="bad" role="alert" data-testid="add-content-error">
            <TriangleExclamationPoint aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
