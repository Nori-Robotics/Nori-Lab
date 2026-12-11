import { describe, expect, it } from "vitest";
import type { AssemblyJob, ProcessingJob, RawBundleEntry, RobotRecordings } from "../api/client";
import {
  FINISHING_WATCH_MS,
  LIBRARY_EVERY,
  RECORDINGS_EVERY,
  UPLOAD_WATCH_MS,
  finishedJobs,
  needs,
  partsForTick,
  recordingsChanging,
  runningJobIds,
} from "./myStuffPolling";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function bundle(over: Partial<RawBundleEntry>): RawBundleEntry {
  return {
    session_id: "s", label: "take", status: "PROMOTED", hf_path_prefix: null, episode_count: 1, frame_count: 10,
    created_at: ago(3_600_000), finalized_at: ago(3_500_000), failure_reason: null, assembling: false,
    local_deleted_at: ago(3_400_000), last_assembly_error: null, locked: false, ...over,
  } as RawBundleEntry;
}
const recordings = (bundles: RawBundleEntry[], pending: number | null = 0): RobotRecordings =>
  ({ bundles, on_robot_pending: pending });
const assembly = (id: string) => ({ id, status: "ASSEMBLING" }) as AssemblyJob;
const processing = (id: string, status: string) => ({ id, status }) as ProcessingJob;

describe("what can still change on its own", () => {
  it("nothing in progress: no polling at all", () => {
    expect(needs(recordings([bundle({})]), [], [processing("p", "FAILED")], NOW)).toEqual({ jobs: false, recordings: false });
    expect(needs(null, [], [], NOW)).toEqual({ jobs: false, recordings: false });
  });

  it("running jobs poll the job lists", () => {
    expect(needs(null, [assembly("a")], [], NOW).jobs).toBe(true);
    expect(needs(null, [], [processing("p", "RUNNING")], NOW).jobs).toBe(true);
    expect(needs(null, [], [processing("p", "PENDING")], NOW).jobs).toBe(true);
  });

  it("recordings: pending on the robot, uploading, assembling, or just finished on the robot", () => {
    expect(recordingsChanging(recordings([], 2), NOW)).toBe(true);
    expect(recordingsChanging(recordings([bundle({ status: "FINALIZING", created_at: ago(60_000) })]), NOW)).toBe(true);
    expect(recordingsChanging(recordings([bundle({ assembling: true })]), NOW)).toBe(true);
    expect(recordingsChanging(recordings([bundle({ local_deleted_at: null, finalized_at: ago(60_000) })]), NOW)).toBe(true);
  });

  it("a robot that never confirms, or an abandoned upload, stops being watched", () => {
    // these kept every open My Stuff tab polling all five lists every 5 s, forever
    const unconfirmed = bundle({ local_deleted_at: null, finalized_at: ago(FINISHING_WATCH_MS + 1) });
    const abandoned = bundle({ status: "PENDING_UPLOAD", created_at: ago(UPLOAD_WATCH_MS + 1), finalized_at: null });
    expect(recordingsChanging(recordings([unconfirmed, abandoned]), NOW)).toBe(false);
    expect(recordingsChanging(recordings([bundle({ status: "PROMOTION_FAILED" })]), NOW)).toBe(false);
  });
});

describe("the schedule", () => {
  const ticks = (n: { jobs: boolean; recordings: boolean }, count: number) =>
    Array.from({ length: count }, (_, i) => partsForTick(i + 1, n));
  const count = (all: string[][], part: string) => all.filter((p) => p.includes(part)).length;

  it("jobs every tick, recordings every 3rd, library every 12th, sounds never", () => {
    const minute = ticks({ jobs: true, recordings: true }, LIBRARY_EVERY);
    expect(count(minute, "jobs")).toBe(12);
    expect(count(minute, "recordings")).toBe(LIBRARY_EVERY / RECORDINGS_EVERY);
    expect(count(minute, "library")).toBe(1);
    expect(count(minute, "sounds")).toBe(0);
  });

  it("only recordings changing: recordings every 15 s, nothing between", () => {
    const minute = ticks({ jobs: false, recordings: true }, LIBRARY_EVERY);
    expect(minute.map((p) => p.length)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 2]);
  });

  it("an hour of an open tab with recordings changing: ~300 requests, not ~4,000", () => {
    const hour = ticks({ jobs: false, recordings: true }, 720);
    expect(hour.flat().length).toBe(240 + 60);
  });

  it("nothing changing: nothing fetched", () => {
    expect(ticks({ jobs: false, recordings: false }, 24).flat()).toEqual([]);
  });
});

describe("finished jobs", () => {
  it("are the running jobs that disappeared", () => {
    const before = runningJobIds([assembly("a1")], [processing("p1", "RUNNING"), processing("p2", "FAILED")]);
    expect(before).toEqual(["a:a1", "p:p1"]);
    const after = runningJobIds([], [processing("p1", "RUNNING")]);
    expect(finishedJobs(before, after)).toEqual(["a:a1"]);
    expect(finishedJobs(after, after)).toEqual([]);
    expect(finishedJobs([], before)).toEqual([]);   // jobs appearing is not a finish
  });
});
