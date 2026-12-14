import type { CameraQuality, CameraStat, RawBundleEntry } from "@/nori/api/client";

/** Presenting the per-camera recording quality the backend measures at upload.
 *
 *  WHERE THE LOGIC LIVES. The backend owns every *decision*:
 *  `datasets/camera_quality.py`'s `verdict_for` is the reference fold, and
 *  `/datasets/assemble/estimate` returns the predicted skip counts for a camera
 *  selection. This module deliberately does NOT reimplement that fold — a second
 *  copy of the rules in another language is a drift bug waiting to happen, and
 *  the drop-fraction rule in particular is a BOUND whose edge cases need the
 *  union count the server holds.
 *
 *  What is here is presentation only, and it takes its threshold from
 *  `quality.gate` in the payload rather than restating 0.5 — so if the assembly
 *  gate ever moves, these badges move with it on the next poll, with no
 *  frontend change at all.
 *
 *  ABSENT QUALITY MEANS UNMEASURED, NEVER FINE. Everything promoted before the
 *  measurement shipped has none until a backfill runs, so "unknown" is a real,
 *  common state and must render differently from "clean". */

/** Fallback only for a payload whose `gate` is missing (an older backend).
 *  Matches `assemble_episode(max_gap_s=0.5)` at the time of writing; the live
 *  value arrives with every measured recording. */
const FALLBACK_MAX_GAP_S = 0.5;

export type QualityLevel = "clean" | "stalled" | "clipped" | "unknown";

export type CameraVerdict = {
  level: QualityLevel;
  /** The camera driving the verdict — the one with the largest gap, or the one
   *  that stopped earliest. Null when there is nothing to report. */
  camera: string | null;
  /** One short line for a chip: "left_wrist stalled 3.3s". */
  summary: string;
  /** Per-camera detail, worst first, for a tooltip or the expanded card. */
  cameras: Array<{ role: string; stat: CameraStat; over: boolean }>;
};

const maxGapOf = (q: CameraQuality) => q.gate?.max_gap_s ?? FALLBACK_MAX_GAP_S;

/** How many seconds of its own episode a camera missed from the end. A camera
 *  that simply stops clips the whole episode to the shortest stream through the
 *  assembler's `_overlap_window`, with no gap at all — so this is reported
 *  separately from a stall rather than folded into it. */
const CLIP_WARN_S = 1.0;

/** Describe one recording's cameras. `roles` narrows to a dataset's camera
 *  choice; omitted, every camera the recording has is considered. */
export function cameraQualityVerdict(
  quality: CameraQuality | null | undefined,
  roles?: readonly string[],
): CameraVerdict {
  if (!quality?.cameras || !quality.ticks) {
    return { level: "unknown", camera: null, summary: "Camera quality not measured", cameras: [] };
  }
  const want = roles?.length ? roles.filter((r) => r in quality.cameras) : Object.keys(quality.cameras);
  if (!want.length) {
    return { level: "unknown", camera: null, summary: "Camera quality not measured", cameras: [] };
  }
  const limit = maxGapOf(quality);
  const cameras = want
    .map((role) => ({ role, stat: quality.cameras[role], over: (quality.cameras[role]?.max_gap_s ?? 0) > limit }))
    .sort((a, b) => (b.stat?.max_gap_s ?? 0) - (a.stat?.max_gap_s ?? 0));

  const worst = cameras[0];
  if (worst?.over) {
    return {
      level: "stalled",
      camera: worst.role,
      summary: `${worst.role} stalled ${worst.stat.max_gap_s.toFixed(1)}s`,
      cameras,
    };
  }
  // No stall — but a camera that ended early still costs the whole episode.
  const clipped = [...cameras].sort((a, b) => (b.stat?.ends_early_s ?? 0) - (a.stat?.ends_early_s ?? 0))[0];
  if ((clipped?.stat?.ends_early_s ?? 0) >= CLIP_WARN_S) {
    return {
      level: "clipped",
      camera: clipped.role,
      summary: `${clipped.role} stopped ${Math.round(clipped.stat.ends_early_s ?? 0)}s early`,
      cameras,
    };
  }
  return { level: "clean", camera: null, summary: "Cameras clean", cameras };
}

/** Chip classes per level, written out as literals: Tailwind only emits classes
 *  it can SEE, so a computed `bg-${x}-100` compiles to nothing and the chip
 *  renders transparent (the same trap recordingTags.ts documents). Light and
 *  dark are both given because the app follows the system theme. */
export const QUALITY_CHIP_CLASS: Record<QualityLevel, string> = {
  clean: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  stalled: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  clipped: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  unknown: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

/** Whether a chip is worth showing at all. A clean recording is the common case
 *  and a green chip on every card is noise — only the exceptions earn space. */
export function shouldShowQualityChip(v: CameraVerdict): boolean {
  return v.level === "stalled" || v.level === "clipped";
}

/** Count the levels across a selection, for the assemble modal's summary line
 *  when the backend's own prediction is unavailable (older deploy). The
 *  server's `predicted_*` counts are authoritative whenever present. */
export function summariseSelection(
  bundles: readonly RawBundleEntry[],
  roles?: readonly string[],
): Record<QualityLevel, number> {
  const out: Record<QualityLevel, number> = { clean: 0, stalled: 0, clipped: 0, unknown: 0 };
  for (const b of bundles) out[cameraQualityVerdict(b.camera_quality, roles).level] += 1;
  return out;
}
