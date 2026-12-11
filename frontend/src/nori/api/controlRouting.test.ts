import { afterEach, describe, expect, it } from "vitest";
import { directBackendFor, enableControlBackend, enableDirectBackend } from "./client";

describe("control service routing (VITE_NORI_CONTROL_URL)", () => {
  afterEach(() => enableControlBackend(null));

  it("unset: every hosted request goes to the main backend, as before", () => {
    enableDirectBackend("https://main.example/");
    expect(directBackendFor("/nori/aspire/tasks")).toBe("https://main.example");
    expect(directBackendFor("/nori/aspire/tasks/abc/presence")).toBe("https://main.example");
    expect(directBackendFor("/nori/library")).toBe("https://main.example");
  });

  it("set: only the task API moves to the control service", () => {
    enableDirectBackend("https://main.example");
    enableControlBackend("https://control.example/");
    for (const p of ["/nori/aspire/tasks", "/nori/aspire/tasks/abc", "/nori/aspire/tasks/abc/events?since=3&follow=false",
                     "/nori/aspire/tasks/abc/presence", "/nori/aspire/tasks?x=1"]) {
      expect(directBackendFor(p)).toBe("https://control.example");
    }
    for (const p of ["/nori/aspire/harnesses?model=gpt", "/nori/aspire/tasksets", "/nori/library", "/nori/datasets/raw-bundles"]) {
      expect(directBackendFor(p)).toBe("https://main.example");
    }
  });
});
