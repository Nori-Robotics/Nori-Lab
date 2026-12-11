/**
 * How My Stuff keeps itself current (2026-12-11).
 *
 * Before: all five lists, one after another, every 5 s while anything looked in progress. "In progress" included a
 * recording whose robot never confirmed deleting its local copy and an upload session that was abandoned mid-way, so
 * most open tabs polled forever (~4,000 requests an hour each), hidden tabs included, and the backend froze under it
 * (reports/2026-12-10-backend-stall-diagnosis.md).
 *
 * Now each list refreshes on its own schedule, and only while something it shows can change:
 *   - running assembly / processing jobs: those two small lists every TICK_MS (5 s);
 *   - recordings uploading or finishing on the robot: the recordings list every 15 s (the backend answers
 *     304 Not Modified while it is unchanged);
 *   - library (datasets, policies): every 60 s while anything is in progress, and in full whenever a job finishes;
 *   - a hidden tab fetches nothing; showing it again refreshes everything once.
 * Every user action (delete, rename, assemble, upload, ...) still refreshes everything at once.
 */
import type { ProcessingJob, RobotRecordings } from "../api/client";

/** Any in-flight assembly row (the page holds ActiveAssembly; only the id matters here). */
type Assembly = { id: string };

export const TICK_MS = 5_000;
export const RECORDINGS_EVERY = 3; // ticks: 15 s
export const LIBRARY_EVERY = 12; // ticks: 60 s
/** A recording in the cloud whose robot has not yet confirmed deleting its copy is watched for this long after it
 *  finished uploading. Robots confirm within minutes; one that never does must not keep the page polling forever. */
export const FINISHING_WATCH_MS = 30 * 60_000;
/** An upload still in flight is watched for this long after it started; an abandoned session never ends. */
export const UPLOAD_WATCH_MS = 3 * 60 * 60_000;

export type Part = "library" | "recordings" | "jobs" | "sounds";
export const ALL_PARTS: readonly Part[] = ["library", "recordings", "jobs", "sounds"];

export interface Needs {
  jobs: boolean;
  recordings: boolean;
}

const RUNNING_PROCESSING = new Set(["PENDING", "RUNNING"]);
const DONE_UPLOAD = new Set(["PROMOTED", "FAILED", "PROMOTION_FAILED"]);

/** Ids of the assembly and processing jobs still running. */
export function runningJobIds(assemblies: readonly Assembly[], processing: ProcessingJob[]): string[] {
  return [
    ...assemblies.map((a) => `a:${a.id}`),
    ...processing.filter((j) => RUNNING_PROCESSING.has(j.status)).map((j) => `p:${j.id}`),
  ];
}

function age(now: number, iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? now - t : Infinity;
}

/** Whether the recordings list can still change on its own. */
export function recordingsChanging(robot: RobotRecordings | null, now: number): boolean {
  if (!robot) return false;
  if ((robot.on_robot_pending ?? 0) > 0) return true; // the robot is still holding episodes to upload
  return robot.bundles.some((b) => {
    if (b.assembling === true) return true;
    if (!DONE_UPLOAD.has(b.status)) return age(now, b.created_at) < UPLOAD_WATCH_MS; // uploading
    // In the cloud, "Finishing on robot..." until the robot confirms deleting its copy.
    return b.status === "PROMOTED" && b.local_deleted_at == null &&
      age(now, b.finalized_at ?? b.created_at) < FINISHING_WATCH_MS;
  });
}

export function needs(robot: RobotRecordings | null, assemblies: readonly Assembly[], processing: ProcessingJob[],
                      now: number): Needs {
  return { jobs: runningJobIds(assemblies, processing).length > 0, recordings: recordingsChanging(robot, now) };
}

/** What to fetch on poll tick number `tick` (1, 2, 3, ...). */
export function partsForTick(tick: number, n: Needs): Part[] {
  const parts: Part[] = [];
  if (n.jobs) parts.push("jobs");
  if (n.recordings && tick % RECORDINGS_EVERY === 0) parts.push("recordings");
  if ((n.jobs || n.recordings) && tick % LIBRARY_EVERY === 0) parts.push("library");
  return parts;
}

/** Jobs that were running before and are not now: their results (a new dataset, a cleared badge) need a full refresh. */
export function finishedJobs(before: readonly string[], after: readonly string[]): string[] {
  const now = new Set(after);
  return before.filter((id) => !now.has(id));
}
