import { describe, expect, it } from "vitest";
import type { CameraQuality, RawBundleEntry } from "@/nori/api/client";
import {
  cameraQualityVerdict,
  shouldShowQualityChip,
  summariseSelection,
} from "./cameraQuality";

// The real shapes from job f0e20728: 53 recordings in, 41 episodes out. Of the
// 12 skipped, 10 were left_wrist stalls of 2.2-8.9s and 2 were right_wrist
// failures on a dataset that did not even include right_wrist. One of those two
// (db9d28e3) had a right_wrist that simply STOPPED after 48.7s of a 362s
// episode -- no gap at all, but it clipped the whole episode.
const GATE = { max_gap_s: 0.5, max_drop_fraction: 0.05 };
const cam = (o: Partial<CameraQuality["cameras"][string]> = {}) => ({
  fps: 30.1,
  frames: 10900,
  max_gap_s: 0.04,
  drop_ticks: 0,
  starts_late_s: 0,
  ends_early_s: 0,
  ...o,
});
const quality = (cameras: CameraQuality["cameras"]): CameraQuality => ({
  tick_hz: 30,
  ticks: 5107,
  union_drop_ticks: 0,
  cropped: true,
  gate: GATE,
  cameras,
});

const CLEAN = quality({ left_wrist: cam(), overhead: cam() });
const BAD_LW = quality({
  left_wrist: cam({ max_gap_s: 3.31, drop_ticks: 98 }),
  overhead: cam(),
});
const BAD_RW = quality({
  left_wrist: cam(),
  overhead: cam(),
  right_wrist: cam({ max_gap_s: 4.32, drop_ticks: 391 }),
});
// db9d28e3: right_wrist covered 48.7s of a 362s episode and never gapped.
const STOPPED_RW = quality({
  left_wrist: cam(),
  overhead: cam(),
  right_wrist: cam({ max_gap_s: 0.04, frames: 1341, ends_early_s: 313.3 }),
});

describe("cameraQualityVerdict", () => {
  it("calls a clean recording clean", () => {
    const v = cameraQualityVerdict(CLEAN);
    expect(v.level).toBe("clean");
    expect(v.camera).toBeNull();
  });

  it("names the camera that stalled, not just the recording", () => {
    const v = cameraQualityVerdict(BAD_LW);
    expect(v.level).toBe("stalled");
    expect(v.camera).toBe("left_wrist");
    expect(v.summary).toBe("left_wrist stalled 3.3s");
  });

  it("judges only the cameras the dataset will include", () => {
    // This is the bug e9e1705 fixed, in UI form: a right_wrist stall must not
    // condemn a recording for a left_wrist+overhead dataset.
    expect(cameraQualityVerdict(BAD_RW, ["left_wrist", "overhead"]).level).toBe("clean");
    expect(cameraQualityVerdict(BAD_RW, ["left_wrist", "overhead", "right_wrist"]).level).toBe(
      "stalled",
    );
    expect(cameraQualityVerdict(BAD_RW).camera).toBe("right_wrist");
  });

  it("reports a camera that stopped early, which the gap rule never sees", () => {
    const v = cameraQualityVerdict(STOPPED_RW);
    expect(v.level).toBe("clipped");
    expect(v.camera).toBe("right_wrist");
    expect(v.summary).toBe("right_wrist stopped 313s early");
    // and the gap rule really is quiet on it -- that is the whole point
    expect(STOPPED_RW.cameras.right_wrist.max_gap_s).toBeLessThan(GATE.max_gap_s);
  });

  it("prefers a stall over a clip when a recording has both", () => {
    const both = quality({
      left_wrist: cam({ max_gap_s: 3.31 }),
      right_wrist: cam({ ends_early_s: 40 }),
    });
    expect(cameraQualityVerdict(both).level).toBe("stalled");
  });

  it("treats a missing measurement as unknown, never as fine", () => {
    for (const q of [null, undefined, {} as CameraQuality, quality({})]) {
      const v = cameraQualityVerdict(q as CameraQuality | null);
      expect(v.level).toBe("unknown");
      expect(v.summary).toMatch(/not measured/);
    }
    // ...and a recording with none of the requested cameras is unknown too,
    // not clean: the camera gate excludes it for a different reason entirely.
    expect(cameraQualityVerdict(CLEAN, ["front"]).level).toBe("unknown");
  });

  it("takes the threshold from the payload, so a gate change needs no UI change", () => {
    const borderline = quality({ overhead: cam({ max_gap_s: 0.8 }) });
    expect(cameraQualityVerdict(borderline).level).toBe("stalled");
    const relaxed = { ...borderline, gate: { max_gap_s: 1.5, max_drop_fraction: 0.05 } };
    expect(cameraQualityVerdict(relaxed).level).toBe("clean");
  });

  it("orders the per-camera detail worst first", () => {
    const v = cameraQualityVerdict(BAD_RW);
    expect(v.cameras.map((c) => c.role)[0]).toBe("right_wrist");
    expect(v.cameras.filter((c) => c.over).map((c) => c.role)).toEqual(["right_wrist"]);
  });
});

describe("shouldShowQualityChip", () => {
  it("shows only the exceptions, so a clean fleet is not a wall of green", () => {
    expect(shouldShowQualityChip(cameraQualityVerdict(BAD_LW))).toBe(true);
    expect(shouldShowQualityChip(cameraQualityVerdict(STOPPED_RW))).toBe(true);
    expect(shouldShowQualityChip(cameraQualityVerdict(CLEAN))).toBe(false);
    expect(shouldShowQualityChip(cameraQualityVerdict(null))).toBe(false);
  });
});

describe("summariseSelection", () => {
  const bundle = (q: CameraQuality | null): RawBundleEntry =>
    ({ session_id: "s", camera_quality: q }) as RawBundleEntry;

  it("counts the levels across a selection", () => {
    expect(
      summariseSelection(
        [bundle(CLEAN), bundle(BAD_LW), bundle(BAD_RW), bundle(null)],
        ["left_wrist", "overhead"],
      ),
    ).toEqual({ clean: 2, stalled: 1, clipped: 0, unknown: 1 });
  });

  it("changes with the camera choice", () => {
    const sel = [bundle(CLEAN), bundle(BAD_RW)];
    expect(summariseSelection(sel, ["left_wrist", "overhead"]).stalled).toBe(0);
    expect(summariseSelection(sel, ["left_wrist", "overhead", "right_wrist"]).stalled).toBe(1);
  });
});
