import type { RawBundleEntry, RecordingTag } from "@/nori/api/client";

/**
 * Recording tags: the presentation half.
 *
 * A tag's colour is stored as one of these SLUGS, never a hex value. The app
 * follows the system theme, and a colour picked against a light background is
 * regularly unreadable against a dark one — there is no safe way to correct an
 * arbitrary hex for both. So the palette is fixed and each slug carries a
 * hand-tuned light AND dark rendering here, which also means the palette can be
 * retuned later without rewriting anyone's stored tags.
 *
 * This list must stay in lockstep with TAG_COLORS in
 * src/datasets/recording_tags.py and the CHECK constraint in migration
 * 067_recording_tags.sql. The backend test parses the .sql to keep those two
 * honest; this file is the third copy, and `isTagColor` below is what stops a
 * slug the UI doesn't know about rendering as an invisible chip.
 *
 * Mirrors the shape of recordingPresentation.ts, which does exactly this job
 * for the outcome filter.
 */
export const TAG_COLORS = [
  "rose",
  "amber",
  "lime",
  "emerald",
  "teal",
  "sky",
  "indigo",
  "violet",
  "fuchsia",
  "slate",
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

export const DEFAULT_TAG_COLOR: TagColor = "sky";

/** Tailwind classes per slug: background, text and border, for light and dark.
 *  Written out in full rather than composed from the slug, because Tailwind
 *  only emits classes it can see as literals — `bg-${slug}-100` would compile
 *  to nothing and every chip would be transparent. */
const CHIP: Record<TagColor, string> = {
  rose: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-800",
  amber:
    "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800",
  lime: "bg-lime-100 text-lime-900 border-lime-200 dark:bg-lime-950 dark:text-lime-200 dark:border-lime-800",
  emerald:
    "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800",
  teal: "bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-800",
  sky: "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800",
  indigo:
    "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-200 dark:border-indigo-800",
  violet:
    "bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-800",
  fuchsia:
    "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-950 dark:text-fuchsia-200 dark:border-fuchsia-800",
  slate:
    "bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
};

/** The solid swatch shown in the colour picker. Same literal-class reason. */
const SWATCH: Record<TagColor, string> = {
  rose: "bg-rose-500",
  amber: "bg-amber-500",
  lime: "bg-lime-500",
  emerald: "bg-emerald-500",
  teal: "bg-teal-500",
  sky: "bg-sky-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  fuchsia: "bg-fuchsia-500",
  slate: "bg-slate-500",
};

export function isTagColor(value: string): value is TagColor {
  return (TAG_COLORS as readonly string[]).includes(value);
}

/** Chip classes for a stored colour. An UNKNOWN slug (a tag created by a newer
 *  client, or a palette entry retired later) falls back to the default rather
 *  than rendering an unstyled, invisible chip. */
export function tagChipClass(color: string): string {
  return CHIP[isTagColor(color) ? color : DEFAULT_TAG_COLOR];
}

export function tagSwatchClass(color: string): string {
  return SWATCH[isTagColor(color) ? color : DEFAULT_TAG_COLOR];
}

/** Does this recording carry the tag? `null` means "no tag filter" and matches
 *  everything, mirroring the "all" case of the outcome filter. */
export function matchesTag(b: RawBundleEntry, tagId: string | null): boolean {
  if (!tagId) return true;
  return (b.tag_ids ?? []).includes(tagId);
}

/** The tags on one recording, resolved to definitions and ordered the way the
 *  filter row orders them, so a recording's chips never reshuffle between
 *  renders. Ids with no matching definition are dropped — that happens for a
 *  beat after a tag is deleted, before the next poll lands. */
export function tagsOf(b: RawBundleEntry, all: RecordingTag[]): RecordingTag[] {
  const ids = new Set(b.tag_ids ?? []);
  return all.filter((t) => ids.has(t.id));
}

/** How many of these recordings carry the tag. Used for the filter chip counts,
 *  which must reflect what is actually on screen rather than the account-wide
 *  `recording_count` the backend sends. */
export function countWithTag(bundles: RawBundleEntry[], tagId: string): number {
  return bundles.reduce((n, b) => n + ((b.tag_ids ?? []).includes(tagId) ? 1 : 0), 0);
}

/** Tri-state of a tag across the selected recordings, for the checkbox in the
 *  tag menu: every one has it, none has it, or some do. */
export function selectionState(
  bundles: RawBundleEntry[],
  sessionIds: Set<string>,
  tagId: string
): "all" | "none" | "some" {
  const picked = bundles.filter((b) => sessionIds.has(b.session_id));
  if (!picked.length) return "none";
  const n = picked.reduce((acc, b) => acc + ((b.tag_ids ?? []).includes(tagId) ? 1 : 0), 0);
  if (n === 0) return "none";
  return n === picked.length ? "all" : "some";
}
