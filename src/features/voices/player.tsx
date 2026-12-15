"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

interface PlayerState {
  /** The file playing or paused mid-way; null when nothing is loaded. */
  src: string | null;
  playing: boolean;
  /** 0-1 through the current file. */
  progress: number;
  toggle: (src: string) => void;
  stop: () => void;
}

const PlayerContext = createContext<PlayerState | null>(null);

/** One audio element for the whole tab, so starting a take stops the one before. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const el = useCallback(() => {
    if (!audio.current) {
      const a = new Audio();
      a.preload = "auto";
      a.addEventListener("timeupdate", () => {
        setProgress(a.duration ? a.currentTime / a.duration : 0);
      });
      a.addEventListener("ended", () => {
        setPlaying(false);
        setProgress(1);
      });
      a.addEventListener("pause", () => {
        setPlaying(false);
      });
      a.addEventListener("play", () => {
        setPlaying(true);
      });
      audio.current = a;
    }
    return audio.current;
  }, []);

  const toggle = useCallback(
    (next: string) => {
      const a = el();
      if (src === next && !a.ended) {
        if (a.paused) void a.play().catch(() => undefined);
        else a.pause();
        return;
      }
      a.src = next;
      setSrc(next);
      setProgress(0);
      // Headless browsers and autoplay rules can refuse; the button still shows what was asked.
      setPlaying(true);
      void a.play().catch(() => undefined);
    },
    [el, src],
  );

  const stop = useCallback(() => {
    audio.current?.pause();
    setSrc(null);
    setProgress(0);
  }, []);

  useEffect(() => () => audio.current?.pause(), []);

  const value = useMemo(
    () => ({ src, playing, progress, toggle, stop }),
    [src, playing, progress, toggle, stop],
  );
  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerState {
  const p = useContext(PlayerContext);
  if (!p) throw new Error("usePlayer needs a PlayerProvider");
  return p;
}
