// NORI: Additive file. Soundboard Phase 2 UI — play one of the operator's
// uploaded clips (My Stuff > Sounds) out of the CONNECTED robot's speaker.
//
// Deliberately lives only on the remote page, where a live RemoteTeleop session
// exists: My Stuff is the library (upload/organise/preview), this is "play it on
// the robot I'm driving". Talks to the robot only through RemoteTeleop.playSound
// (capability "play_sound"), so it renders nothing against a robot that does not
// advertise it, or while disconnected.
//
// The clip bytes never pass through the browser here: playSound hands the robot
// the clip's presigned download URL and the robot fetches it (unlike the old
// audioClip.ts path, which streamed a WebRTC audio track to the NoriTelop robot
// — a path the A3 gateway does not terminate).

import { useCallback, useEffect, useState } from "react";
import { Loader2, Music, Play } from "lucide-react";
import { supportsCapability, type RemoteTeleop } from "@nori/sdk";
import { useApi } from "@/contexts/ApiContext";
import { getSoundUrl, listSounds, type SoundClip } from "@/nori/api/client";
import { cn } from "@/lib/utils";

const EYEBROW = "font-mono text-[11px] uppercase tracking-[0.18em] text-nori-hb06a1c";
const CARD = "rounded-md border border-nori-h14131a/10 bg-nori-hfffdf7 p-3";
const ROW =
  "flex items-center justify-between gap-2 rounded-md border border-nori-h14131a/10 " +
  "bg-nori-hfffdf7 px-2.5 py-1.5";
const PLAY_BTN =
  "flex items-center gap-1 rounded-md border border-nori-hb06a1c bg-nori-hb06a1c px-2.5 py-1 " +
  "font-mono text-[11px] text-nori-hfffdf7 hover:opacity-90 disabled:cursor-not-allowed " +
  "disabled:opacity-40";

interface RobotSoundPickerProps {
  teleop: RemoteTeleop | null;
  connected: boolean;
  className?: string;
  // Render as a section WITHIN another card (the remote page's audio card)
  // rather than a standalone card: drops the card chrome and leads with a top
  // divider so it reads as the audio card's lower half. The whole thing still
  // self-gates (returns null when not capable), so the divider only ever shows
  // when there's actually a picker under it.
  inline?: boolean;
}

const clipLength = (ms: number | null) => {
  if (ms == null) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function RobotSoundPicker({ teleop, connected, className, inline = false }: RobotSoundPickerProps) {
  const { baseUrl, fetchWithHeaders } = useApi();
  const [sounds, setSounds] = useState<SoundClip[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  // supportsCapability is three-valued: hide only when the robot EXPLICITLY
  // lacks it (false); an older ack without the field (undefined) still shows,
  // matching how the navigation views gate.
  const capable =
    connected && teleop != null &&
    supportsCapability(teleop.robotInfo(), "play_sound") !== false;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await listSounds(baseUrl, fetchWithHeaders);
      setSounds(resp.sounds.filter((s) => s.status === "READY"));
    } catch {
      // A backend without /sounds, or an auth blip: show the empty state, never
      // an error banner — the picker is a convenience, not a control surface.
      setSounds([]);
    } finally {
      setLoading(false);
    }
  }, [baseUrl, fetchWithHeaders]);

  useEffect(() => {
    if (capable) void load();
    else setSounds([]);
  }, [capable, load]);

  const play = useCallback(async (clip: SoundClip) => {
    if (!teleop) return;
    setBusyId(clip.id);
    setNotice(null);
    try {
      const { url } = await getSoundUrl(baseUrl, fetchWithHeaders, clip.id);
      const result = await teleop.playSound(url, clip.id);
      if (result.ok) {
        setNotice({ kind: "info", text: `Played "${clip.name}" on the robot.` });
      } else {
        setNotice({
          kind: "error",
          text: result.error
            ? `Couldn't play "${clip.name}": ${result.error}`
            : `Couldn't play "${clip.name}".`,
        });
      }
    } catch (error) {
      setNotice({
        kind: "error",
        text: `Couldn't play "${clip.name}": ${error instanceof Error ? error.message : "failed"}`,
      });
    } finally {
      setBusyId(null);
    }
  }, [teleop, baseUrl, fetchWithHeaders]);

  if (!capable) return null;

  return (
    <div
      className={cn(
        inline ? "mt-3 border-t border-nori-h14131a/10 pt-3" : CARD,
        className,
      )}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <Music className="h-3.5 w-3.5 text-nori-hb06a1c" />
        <span className={EYEBROW}>Play a sound</span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-[12px] text-nori-h14131a/60">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your sounds…
        </div>
      ) : sounds.length === 0 ? (
        <p className="py-1 text-[12px] text-nori-h14131a/60">
          No sounds yet. Upload clips in My Stuff › Sounds, then play them here.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {sounds.map((clip) => (
            <li key={clip.id} className={ROW}>
              <span className="min-w-0 flex-1 truncate text-[13px] text-nori-h14131a" title={clip.name}>
                {clip.name}
                {clip.duration_ms != null && (
                  <span className="ml-2 text-[11px] tabular-nums text-nori-h14131a/50">
                    {clipLength(clip.duration_ms)}
                  </span>
                )}
              </span>
              <button
                type="button"
                className={PLAY_BTN}
                disabled={busyId != null}
                onClick={() => void play(clip)}
              >
                {busyId === clip.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
                Play
              </button>
            </li>
          ))}
        </ul>
      )}

      {notice && (
        <p
          className={cn(
            "mt-2 text-[12px]",
            notice.kind === "error" ? "text-nori-ha3271c" : "text-nori-h14131a/70",
          )}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}

export default RobotSoundPicker;
