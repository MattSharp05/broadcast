"use client";

import { Pause, Play } from "lucide-react";
import { usePlayer } from "./player";
import styles from "./voices.module.css";

interface PlayButtonProps {
  src: string | null | undefined;
  /** What plays, for the accessible name ("Play the hook, directed"). */
  label: string;
  size?: "sm" | "md" | "lg";
  /** "light" sits on the deep-teal blocks. */
  tone?: "accent" | "soft" | "light";
}

/** Plays or pauses one file through the tab's single audio element. */
export function PlayButton({ src, label, size = "md", tone = "accent" }: PlayButtonProps) {
  const player = usePlayer();
  const on = Boolean(src) && player.src === src && player.playing;
  return (
    <button
      type="button"
      className={styles.play}
      data-size={size}
      data-tone={tone}
      aria-label={`${on ? "Pause" : "Play"} ${label}`}
      aria-pressed={on}
      disabled={!src}
      title={src ? undefined : "Not generated yet"}
      onClick={(e) => {
        e.stopPropagation();
        if (src) player.toggle(src);
      }}
    >
      {on ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
    </button>
  );
}
