import { describe, expect, it } from "vitest";
import { defaultCameras, partialCameras } from "./assembleCameras";

// The real shape that prompted this: the 'left arm pick and place' tag held 53
// episodes, 36 with [left_wrist, overhead, right_wrist] and 17 with
// [left_wrist, overhead]. Assembling it would have fixed the schema at three
// cameras from the first-ticked recording and then died on the first
// two-camera episode.
const TAG = { left_wrist: 53, overhead: 53, right_wrist: 36 };

describe("defaultCameras", () => {
  it("picks the cameras every episode has", () => {
    expect(defaultCameras(TAG, 53)).toEqual(["left_wrist", "overhead"]);
  });

  it("picks all of them when the selection is uniform", () => {
    expect(defaultCameras({ left_wrist: 36, overhead: 36, right_wrist: 36 }, 36)).toEqual([
      "left_wrist",
      "overhead",
      "right_wrist",
    ]);
  });

  it("returns nothing when no camera is shared by every episode", () => {
    // One recording with only a wrist view, another with only the overhead:
    // there is no schema that excludes nothing, so nothing is prefilled and the
    // modal makes the user choose rather than guessing.
    expect(defaultCameras({ left_wrist: 1, overhead: 1 }, 2)).toEqual([]);
  });

  it("is sorted, so it never depends on key order", () => {
    expect(defaultCameras({ overhead: 2, left_wrist: 2 }, 2)).toEqual([
      "left_wrist",
      "overhead",
    ]);
  });

  it("is empty with no episodes — an older backend sends no counts at all", () => {
    expect(defaultCameras({}, 0)).toEqual([]);
    expect(defaultCameras(TAG, 0)).toEqual([]);
  });

  it("tolerates a count above the total rather than dropping the camera", () => {
    // Defensive: counts and totals come from two fields of one response, and a
    // camera in every episode must never fall out of the prefill over a
    // discrepancy.
    expect(defaultCameras({ overhead: 54 }, 53)).toEqual(["overhead"]);
  });
});

describe("partialCameras", () => {
  it("names the cameras that would cost episodes", () => {
    expect(partialCameras(TAG, 53)).toEqual(["right_wrist"]);
  });

  it("is empty for a uniform selection", () => {
    expect(partialCameras({ overhead: 5 }, 5)).toEqual([]);
  });
});
