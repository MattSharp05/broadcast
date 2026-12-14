"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { TextArea } from "@/components/TextArea";
import { AudioPlayButton } from "@/features/factory/AudioPlayButton";
import type { BrandEdit, BrandSaveResult } from "@/app/(app)/accounts/brands/[id]/actions";
import type { BrandRecord } from "@/lib/db/brands";
import {
  BRAND_PART_LABELS,
  COLOR_ROLES,
  COLOR_ROLE_JOBS,
  GRAPHIC_ROLES,
  MIN_GRAPHIC_CONTRAST,
  MIN_TEXT_CONTRAST,
  TREATMENTS,
  TREATMENT_LABELS,
  TYPEFACES,
  brandReadiness,
  contrastRatio,
  formatRatio,
  type BrandKit,
  type BrandPart,
  type ColorRole,
  type KitIssue,
} from "@/lib/domain/brand-kit";
import styles from "./brands.module.css";

export interface VoiceOption {
  key: string;
  label: string;
  description: string;
  sample_url: string | null;
}

interface BrandViewProps {
  brand: BrandRecord;
  voices: readonly VoiceOption[];
  accounts: readonly { id: string; handle: string; platform: string }[];
  hasLogo: boolean;
  onSave: (brandId: string, edit: BrandEdit) => Promise<BrandSaveResult>;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * A brand's page (ADR 0011, BC-48): every part of its kit, each saved on its own. The guided
 * set-up (BC-50) fills the same parts; everything stays editable here.
 */
export function BrandView({ brand, voices, accounts, hasLogo, onSave }: BrandViewProps) {
  const [saved, setSaved] = useState(brand);
  const readiness = brandReadiness({
    name: saved.name,
    promise: saved.promise,
    kit: saved.kit,
    voiceKey: saved.voiceKey,
    hasLogo,
    hasProfiles: false,
  });

  /** Saves one part; on success the page's copy of the brand is updated. */
  const save = async (edit: BrandEdit): Promise<BrandSaveResult> => {
    const res = await onSave(brand.id, edit);
    if (res.ok) {
      setSaved((b) => ({
        ...b,
        ...(edit.name !== undefined ? { name: edit.name.trim() } : {}),
        ...(edit.idea !== undefined ? { idea: edit.idea.trim() } : {}),
        ...(edit.promise !== undefined ? { promise: edit.promise.trim() } : {}),
        ...(edit.kit !== undefined ? { kit: edit.kit } : {}),
        ...(edit.voiceKey !== undefined ? { voiceKey: edit.voiceKey } : {}),
        kitVersion: res.kitVersion,
      }));
    }
    return res;
  };
  const saveKit = (kit: BrandKit) => save({ kit: { ...saved.kit, ...kit } });

  return (
    <div className={styles.page}>
      <PageHeader
        title={saved.name}
        stats={[
          { value: `${readiness.done.length} of 7`, label: "parts done" },
          { value: `v${saved.kitVersion}`, label: "Kit", labelFirst: true },
          {
            value: accounts.length,
            label: accounts.length === 1 ? "account" : "accounts",
          },
        ]}
        actions={
          <Link className={styles.back} href="/accounts">
            All accounts
          </Link>
        }
      />
      <div className={styles.body}>
        <PartList done={readiness.done} />

        <NamePart brand={saved} onSave={save} />
        <PalettePart kit={saved.kit} onSave={saveKit} />
        <TypePart kit={saved.kit} onSave={saveKit} />
        <Section part="logo" done={hasLogo}>
          <p className={styles.help}>
            The guided set-up draws logo options and makes the profile pictures from the one you
            pick.
          </p>
        </Section>
        <VoicePart voiceKey={saved.voiceKey} voices={voices} onSave={save} />
        <RulesPart kit={saved.kit} onSave={saveKit} />
        <Section part="profiles" done={false}>
          <p className={styles.help}>
            Handles, bios and pictures for Instagram, TikTok and YouTube come from the guided
            set-up&apos;s last step.
          </p>
        </Section>
      </div>
    </div>
  );
}

function PartList({ done }: { done: readonly BrandPart[] }) {
  return (
    <ul className={styles.parts} aria-label="Brand parts">
      {(Object.keys(BRAND_PART_LABELS) as BrandPart[]).map((p) => (
        <li key={p} data-done={done.includes(p)}>
          <span className={styles.partDot} aria-hidden="true" />
          {BRAND_PART_LABELS[p]}
          <span className={styles.srOnly}>{done.includes(p) ? ", done" : ", to do"}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({
  part,
  done,
  children,
}: {
  part: BrandPart;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-labelledby={`part-${part}`} data-part={part}>
      <header className={styles.sectionHead}>
        <h2 id={`part-${part}`}>{BRAND_PART_LABELS[part]}</h2>
        <span className={styles.state} data-done={done}>
          {done ? "Done" : "To do"}
        </span>
      </header>
      {children}
    </section>
  );
}

/** Save button + the result line for one part. */
function useSaver() {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [issues, setIssues] = useState<readonly KitIssue[]>([]);
  const run = (work: () => Promise<BrandSaveResult>) => {
    setMessage(null);
    start(async () => {
      const res = await work();
      if (res.ok) {
        setIssues([]);
        setMessage("Saved.");
      } else {
        setIssues(res.issues ?? []);
        setMessage(res.error);
      }
    });
  };
  const issueFor = (field: string) => issues.find((i) => i.field === field)?.message ?? null;
  return { pending, message, issues, run, issueFor };
}

function SaveRow({
  label,
  pending,
  message,
  onClick,
}: {
  label: string;
  pending: boolean;
  message: string | null;
  onClick: () => void;
}) {
  return (
    <div className={styles.saveRow}>
      <Button variant="primary" disabled={pending} onClick={onClick}>
        {pending ? "Saving…" : label}
      </Button>
      <span role="status" className={styles.saveMsg}>
        {message}
      </span>
    </div>
  );
}

function NamePart({
  brand,
  onSave,
}: {
  brand: BrandRecord;
  onSave: (e: BrandEdit) => Promise<BrandSaveResult>;
}) {
  const [name, setName] = useState(brand.name);
  const [promise, setPromise] = useState(brand.promise);
  const [idea, setIdea] = useState(brand.idea);
  const s = useSaver();
  return (
    <Section part="name" done={Boolean(brand.name.trim() && brand.promise.trim())}>
      <label className={styles.field}>
        <span>Name</span>
        <input
          value={name}
          maxLength={60}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </label>
      <label className={styles.field}>
        <span>Promise</span>
        <input
          value={promise}
          maxLength={200}
          placeholder="What a viewer gets, in one line"
          onChange={(e) => {
            setPromise(e.target.value);
          }}
        />
      </label>
      <label className={styles.field}>
        <span>Idea</span>
        <TextArea
          value={idea}
          rows={3}
          maxRows={8}
          maxLength={2000}
          placeholder="What the brand is about and who it's for"
          onChange={(e) => {
            setIdea(e.target.value);
          }}
        />
      </label>
      <SaveRow
        label="Save name and promise"
        pending={s.pending}
        message={s.message}
        onClick={() => {
          s.run(() => onSave({ name, promise, idea }));
        }}
      />
    </Section>
  );
}

function PalettePart({
  kit,
  onSave,
}: {
  kit: BrandKit;
  onSave: (k: BrandKit) => Promise<BrandSaveResult>;
}) {
  const [palette, setPalette] = useState<Partial<Record<ColorRole, string>>>(kit.palette ?? {});
  const s = useSaver();
  const ink = palette.ink && HEX.test(palette.ink) ? palette.ink : null;
  return (
    <Section part="palette" done={COLOR_ROLES.every((r) => Boolean(kit.palette?.[r]))}>
      <p className={styles.help}>
        Each colour has one job. Text colours need {MIN_TEXT_CONTRAST}:1 on ink, shapes{" "}
        {MIN_GRAPHIC_CONTRAST}:1.
      </p>
      <div className={styles.swatches}>
        {COLOR_ROLES.map((role) => {
          const value = palette[role] ?? "";
          const valid = HEX.test(value);
          const ratio = ink && valid && role !== "ink" ? contrastRatio(value, ink) : null;
          const min = GRAPHIC_ROLES.includes(role) ? MIN_GRAPHIC_CONTRAST : MIN_TEXT_CONTRAST;
          const issue = s.issueFor(`palette.${role}`);
          return (
            <div key={role} className={styles.swatchRow} data-role={role}>
              <span
                className={styles.swatch}
                // Brand colours are data, shown only inside the swatch.
                style={valid ? { background: value } : undefined}
                aria-hidden="true"
              />
              <label className={styles.swatchLabel}>
                <b>{role.charAt(0).toUpperCase() + role.slice(1)}</b>
                <span className={styles.job}>{COLOR_ROLE_JOBS[role]}</span>
                <input
                  value={value}
                  placeholder="Hex code"
                  maxLength={7}
                  aria-invalid={Boolean(issue)}
                  aria-label={`${role} colour`}
                  onChange={(e) => {
                    setPalette((p) => ({ ...p, [role]: e.target.value.trim() }));
                  }}
                />
              </label>
              <span className={styles.ratio} data-ok={ratio === null ? undefined : ratio >= min}>
                {ratio === null ? "" : `${formatRatio(ratio)} on ink`}
              </span>
              {issue ? <p className={styles.issue}>{issue}</p> : null}
            </div>
          );
        })}
      </div>
      <SaveRow
        label="Save palette"
        pending={s.pending}
        message={s.message}
        onClick={() => {
          s.run(() =>
            onSave({
              palette: Object.fromEntries(Object.entries(palette).filter(([, v]) => Boolean(v))),
            }),
          );
        }}
      />
    </Section>
  );
}

function TypePart({
  kit,
  onSave,
}: {
  kit: BrandKit;
  onSave: (k: BrandKit) => Promise<BrandSaveResult>;
}) {
  const [headline, setHeadline] = useState(kit.typefaces?.headline ?? "");
  const [body, setBody] = useState(kit.typefaces?.body ?? "");
  const s = useSaver();
  const select = (label: string, value: string, set: (v: string) => void, field: string) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => {
          set(e.target.value);
        }}
        aria-invalid={Boolean(s.issueFor(field))}
      >
        <option value="">Not chosen</option>
        {TYPEFACES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      {s.issueFor(field) ? <p className={styles.issue}>{s.issueFor(field)}</p> : null}
    </label>
  );
  return (
    <Section part="type" done={Boolean(kit.typefaces?.headline && kit.typefaces.body)}>
      <div className={styles.twoCol}>
        {select("Headlines and numbers", headline, setHeadline, "typefaces.headline")}
        {select("Captions and labels", body, setBody, "typefaces.body")}
      </div>
      <SaveRow
        label="Save typefaces"
        pending={s.pending}
        message={s.message}
        onClick={() => {
          s.run(() =>
            onSave({
              typefaces: {
                ...(headline ? { headline } : {}),
                ...(body ? { body } : {}),
              },
            }),
          );
        }}
      />
    </Section>
  );
}

function VoicePart({
  voiceKey,
  voices,
  onSave,
}: {
  voiceKey: string | null;
  voices: readonly VoiceOption[];
  onSave: (e: BrandEdit) => Promise<BrandSaveResult>;
}) {
  const [picked, setPicked] = useState(voiceKey ?? "");
  const s = useSaver();
  return (
    <Section part="voice" done={Boolean(voiceKey)}>
      <p className={styles.help}>
        New videos for this brand&apos;s accounts start with this voice.
      </p>
      <div className={styles.voices} role="radiogroup" aria-label="Voiceover">
        {voices.map((v) => (
          <label key={v.key} className={styles.voice} data-picked={picked === v.key}>
            <input
              type="radio"
              name="brand-voice"
              value={v.key}
              checked={picked === v.key}
              onChange={() => {
                setPicked(v.key);
              }}
            />
            <span className={styles.voiceText}>
              <b>{v.label}</b>
              <span>{v.description}</span>
            </span>
            <AudioPlayButton src={v.sample_url} label={`Play ${v.label}`} />
          </label>
        ))}
      </div>
      <SaveRow
        label="Save voice"
        pending={s.pending}
        message={s.message}
        onClick={() => {
          s.run(() => onSave({ voiceKey: picked || null }));
        }}
      />
    </Section>
  );
}

function RulesPart({
  kit,
  onSave,
}: {
  kit: BrandKit;
  onSave: (k: BrandKit) => Promise<BrandSaveResult>;
}) {
  const [treatments, setTreatments] = useState<Partial<Record<string, string>>>(
    kit.treatments ?? {},
  );
  const [signature, setSignature] = useState(kit.signature ?? "");
  const [never, setNever] = useState((kit.never ?? []).join("\n"));
  const s = useSaver();
  const done =
    TREATMENTS.every((t) => Boolean(kit.treatments?.[t])) &&
    Boolean(kit.signature) &&
    (kit.never?.length ?? 0) > 0;
  return (
    <Section part="rules" done={done}>
      <div className={styles.rules}>
        {TREATMENTS.map((t) => (
          <label key={t} className={styles.field}>
            <span>{TREATMENT_LABELS[t]}</span>
            <TextArea
              rows={2}
              maxRows={5}
              value={treatments[t] ?? ""}
              aria-invalid={Boolean(s.issueFor(`treatments.${t}`))}
              onChange={(e) => {
                setTreatments((x) => ({ ...x, [t]: e.target.value }));
              }}
            />
            {s.issueFor(`treatments.${t}`) ? (
              <p className={styles.issue}>{s.issueFor(`treatments.${t}`)}</p>
            ) : null}
          </label>
        ))}
      </div>
      <label className={styles.field}>
        <span>Signature</span>
        <TextArea
          rows={2}
          maxRows={4}
          value={signature}
          placeholder="The brand's recognisable move"
          onChange={(e) => {
            setSignature(e.target.value);
          }}
        />
        {s.issueFor("signature") ? <p className={styles.issue}>{s.issueFor("signature")}</p> : null}
      </label>
      <label className={styles.field}>
        <span>Never (one per line)</span>
        <TextArea
          rows={3}
          maxRows={12}
          value={never}
          onChange={(e) => {
            setNever(e.target.value);
          }}
        />
        {s.issues
          .filter((i) => i.field === "never" || i.field.startsWith("never."))
          .map((i) => (
            <p key={i.field} className={styles.issue}>
              {i.message}
            </p>
          ))}
      </label>
      <SaveRow
        label="Save video rules"
        pending={s.pending}
        message={s.message}
        onClick={() => {
          s.run(() =>
            onSave({
              treatments: Object.fromEntries(
                Object.entries(treatments).filter(([, v]) => Boolean(v?.trim())),
              ),
              signature: signature.trim() || undefined,
              never: never
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean),
            }),
          );
        }}
      />
    </Section>
  );
}
