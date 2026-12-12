import { describe, expect, it } from "vitest";
import { isAbandoned } from "./recordingStatus";

describe("isAbandoned", () => {
  it("is a FAILED row the backend closed for inactivity", () => {
    expect(isAbandoned({ status: "FAILED", failure_reason: "Abandoned: no upload activity for 24 h, so …" })).toBe(true);
  });
  it("is not an ordinary failed attempt, nor anything else", () => {
    expect(isAbandoned({ status: "FAILED", failure_reason: "HF 429 quota" })).toBe(false);
    expect(isAbandoned({ status: "FAILED", failure_reason: null })).toBe(false);
    expect(isAbandoned({ status: "PROMOTION_FAILED", failure_reason: "Abandoned: …" })).toBe(false);
    expect(isAbandoned({ status: "PENDING_UPLOAD", failure_reason: null })).toBe(false);
  });
});
