import { expect, it, vi } from "vitest";
import { assembleDataset, settleBackendRouting } from "./client";

vi.mock("@/nori/auth/session", () => ({ getAccessToken: async () => null }));

it("keeps left-arm splicing independent of idle cropping", async () => {
  settleBackendRouting();
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({}));
  await assembleDataset("", fetcher, { sources: ["take"], mode: "new" });
  await assembleDataset("", fetcher, {
    sources: ["take"], mode: "append", targetDatasetSessionId: "base",
    leftArmSplice: true, idleCrop: false, repairStaleCommands: true,
  });
  await assembleDataset("", fetcher, { sources: ["take"], mode: "new", repairStaleCommands: true });
  const bodies = fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(bodies[0]).toMatchObject({ left_arm_splice: false, idle_crop: true, repair_stale_commands: false });
  expect(bodies[1]).toMatchObject({ left_arm_splice: true, idle_crop: false, repair_stale_commands: true });
  expect(bodies[2]).toMatchObject({ left_arm_splice: false, idle_crop: true, repair_stale_commands: true });
});
