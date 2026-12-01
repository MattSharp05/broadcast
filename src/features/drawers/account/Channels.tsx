"use client";

import { CircleAlert, ExternalLink, Link2, LoaderCircle, RefreshCw, Unlink } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { PlatformGlyph, platformName } from "@/components/PlatformGlyph";
import { StatusDot, type StatusTone } from "@/components/StatusDot";
import {
  CONNECT_CHANNEL,
  CONNECT_WINDOW_NAME,
  isConnectMessage,
  type ConnectMessage,
} from "@/features/accounts/connect-message";
import { STATUS_LABELS } from "@/lib/domain/accounts";
import { platformLabel } from "@/lib/domain/channels";
import type { AccountState } from "@/lib/domain/canvas";
import { CONNECT_ERRORS, isConnectErrorCode } from "@/lib/domain/connect";
import { compactCount } from "@/lib/domain/format";
import type { AccountDetail, ChannelSummary } from "@/lib/domain/details";
import type { UnlinkChannel } from "../edit-types";
import styles from "../drawers.module.css";
import { Refresh } from "./Reconnect";
import own from "./reconnect.module.css";

const POPUP_FEATURES = "popup,width=520,height=760";
const PLATFORMS = ["tiktok", "youtube"] as const;
type ChannelPlatform = (typeof PLATFORMS)[number];

function isChannelPlatform(p: string): p is ChannelPlatform {
  return (PLATFORMS as readonly string[]).includes(p);
}

const TONES: Record<AccountState, StatusTone> = {
  ready: "good",
  needs_attention: "warn",
  not_connected: "neutral",
};

type State =
  | { kind: "idle" }
  | { kind: "waiting"; platform: ChannelPlatform }
  | { kind: "error"; message: string };

/**
 * The account drawer's "Also posts to" section (ADR 0010): the account's linked TikTok and
 * YouTube channels, each with its status and numbers, and Link / Reconnect / Unlink. Linking runs
 * the platform's OAuth flow in a pop-up (the same done page and message as Instagram), then
 * refreshes the page. Every video the account posts goes to its ready channels too.
 */
export function Channels({
  account: a,
  unlink: unlinkChannel,
}: {
  account: AccountDetail;
  /** The server action; without it there is no Unlink button. */
  unlink?: UnlinkChannel;
}) {
  // Refreshing the page data is mounted only when needed (static tests have no app router).
  const [refreshes, setRefreshes] = useState(0);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [pending, setPending] = useState<string | null>(null);
  const popup = useRef<Window | null>(null);

  const onMessage = useCallback((msg: ConnectMessage) => {
    popup.current?.close();
    popup.current = null;
    if (!msg.accountId) {
      const code = isConnectErrorCode(msg.error) ? msg.error : "failed";
      setState({ kind: "error", message: CONNECT_ERRORS[code] });
      return;
    }
    setState({ kind: "idle" });
    setRefreshes((n) => n + 1);
  }, []);

  const waiting = state.kind === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const onWindowMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !isConnectMessage(e.data)) return;
      if (popup.current && e.source !== popup.current) return;
      onMessage(e.data);
    };
    window.addEventListener("message", onWindowMessage);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CONNECT_CHANNEL);
      channel.onmessage = (e: MessageEvent) => {
        if (isConnectMessage(e.data)) onMessage(e.data);
      };
    } catch {
      // No BroadcastChannel: the opener message still arrives.
    }
    const poll = window.setInterval(() => {
      if (popup.current?.closed) setState({ kind: "idle" });
    }, 700);
    return () => {
      window.removeEventListener("message", onWindowMessage);
      channel?.close();
      window.clearInterval(poll);
    };
  }, [waiting, onMessage]);

  useEffect(
    () => () => {
      popup.current?.close();
    },
    [],
  );

  const open = (platform: ChannelPlatform, query: string) => {
    const url = `/api/connect/${platform}/start?${query}`;
    setState({ kind: "waiting", platform });
    popup.current?.close();
    const win = window.open(url, CONNECT_WINDOW_NAME, POPUP_FEATURES);
    if (win) {
      popup.current = win;
      win.focus();
      return;
    }
    // Pop-up blocked: connect in this tab; the done page comes back to Accounts.
    window.location.assign(url);
  };

  const unlink = async (c: ChannelSummary) => {
    if (!unlinkChannel) return;
    const name = `${platformLabel(c.platform)} @${c.handle}`;
    if (
      !window.confirm(
        `Unlink ${name}? Broadcast stops posting there and forgets its post history. Videos already on ${platformLabel(c.platform)} stay there.`,
      )
    ) {
      return;
    }
    setPending(c.id);
    const res = await unlinkChannel(c.id);
    setPending(null);
    if (!res.ok) setState({ kind: "error", message: res.error });
    else setRefreshes((n) => n + 1);
  };

  // Channels link to the account that owns the slots; a channel has none of its own.
  if (a.parentAccountId) return null;
  // TikTok and YouTube (linked or not), then any other channel (the Sandbox's fake ones).
  const rows: { platform: string; channel: ChannelSummary | undefined }[] = [
    ...PLATFORMS.map((p) => ({ platform: p, channel: a.channels.find((c) => c.platform === p) })),
    ...a.channels
      .filter((c) => !isChannelPlatform(c.platform))
      .map((c) => ({ platform: c.platform, channel: c })),
  ];
  const sandbox = a.platform === "fake";

  return (
    <section
      className={styles.section}
      data-section="channels"
      aria-labelledby={`channels-${a.id}`}
    >
      <h3 id={`channels-${a.id}`}>Also posts to</h3>
      <p className={styles.muted}>
        Every video @{a.handle} posts also goes to its linked TikTok and YouTube Shorts channels, at
        the same time.
      </p>
      {state.kind === "error" ? (
        <div className={styles.note} data-tone="bad">
          <CircleAlert aria-hidden="true" />
          <span role="alert">{state.message}</span>
        </div>
      ) : null}
      <dl className={styles.dl}>
        {rows.map(({ platform, channel: c }) => {
          const linkable = isChannelPlatform(platform) ? platform : null;
          const busy = state.kind === "waiting" && state.platform === platform;
          return (
            <div key={c?.id ?? platform} data-channel={platform}>
              <dt>
                <span className={own.channelName}>
                  <PlatformGlyph platform={platform} />
                  {platformLabel(platform)}
                </span>
              </dt>
              <dd>
                {c ? (
                  <div className={own.channel}>
                    <a href={c.profileUrl} target="_blank" rel="noopener noreferrer">
                      @{c.handle}
                      <ExternalLink aria-hidden="true" className={styles.inlineIcon} />
                    </a>
                    <StatusDot tone={TONES[c.status]}>{STATUS_LABELS[c.status]}</StatusDot>
                    <span className={styles.muted}>
                      {compactCount(c.followers ?? 0)} followers · {c.posts7d} posts and{" "}
                      {compactCount(c.views7d)} views in 7 days
                    </span>
                    {c.status !== "ready" && c.statusReason ? (
                      <span className={styles.help}>{c.statusReason}</span>
                    ) : null}
                    <span className={own.channelActions}>
                      {c.status !== "ready" && linkable ? (
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => {
                            open(linkable, `account=${encodeURIComponent(c.id)}`);
                          }}
                        >
                          {busy ? (
                            <LoaderCircle aria-hidden="true" className={own.spin} />
                          ) : (
                            <RefreshCw aria-hidden="true" />
                          )}
                          Reconnect
                        </Button>
                      ) : null}
                      {unlinkChannel ? (
                        <Button
                          variant="ghost"
                          disabled={pending === c.id}
                          onClick={() => void unlink(c)}
                        >
                          <Unlink aria-hidden="true" />
                          Unlink
                        </Button>
                      ) : null}
                    </span>
                  </div>
                ) : sandbox || !linkable ? (
                  <span className={styles.muted}>
                    Not linked (link channels in the Live workspace)
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      open(linkable, `parent=${encodeURIComponent(a.id)}`);
                    }}
                  >
                    {busy ? (
                      <LoaderCircle aria-hidden="true" className={own.spin} />
                    ) : (
                      <Link2 aria-hidden="true" />
                    )}
                    {busy
                      ? `Waiting for ${platformName(platform)}`
                      : `Link ${platformName(platform)}`}
                  </Button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {refreshes > 0 ? <Refresh token={refreshes} /> : null}
    </section>
  );
}
