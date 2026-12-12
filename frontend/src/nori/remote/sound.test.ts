import { describe, expect, it } from "vitest";
import { RemoteTeleop, parseAck } from "@nori/sdk";
import type { SoundStatus } from "@nori/sdk";

type Raw = {
  ackInfo: unknown;
  dcSend: (frame: Record<string, unknown>) => boolean;
  handleTelemetry: (data: string) => void;
};

function harness(capabilities = ["play_sound"]) {
  const link = { open: true };
  const teleop = new RemoteTeleop({
    arm: "right",
    signaling: { sendBye: () => {}, close: async () => {} },
    onTelemetry: () => {},
    onControlActive: () => {},
    onConnState: () => {},
    onNavigationStatus: () => {},
  } as never);
  const raw = teleop as unknown as Raw;
  raw.ackInfo = parseAck({
    type: "ack", accepted: true, protocol_version: 1, capabilities,
  });
  const sent: Record<string, unknown>[] = [];
  raw.dcSend = (frame) => { sent.push(frame); return link.open; };
  return { teleop, raw, sent, link };
}

const URL = "https://bucket.s3.amazonaws.com/sounds/abc/clip.wav?sig=x";

describe("playSound", () => {
  it("sends a correlated play_sound frame and resolves on its matching reply", async () => {
    const { teleop, raw, sent } = harness();
    const promise = teleop.playSound(URL, "abc", 0.8);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "play_sound", url: URL, sound_id: "abc", gain: 0.8,
    });
    expect(String(sent[0].request_id)).toMatch(/^[0-9a-f-]{36}$/);

    raw.handleTelemetry(JSON.stringify({
      type: "sound_status",
      request_id: sent[0].request_id,
      ok: true,
      error: "",
      duration_s: 1.5,
    }));
    await expect(promise).resolves.toMatchObject({
      ok: true, durationS: 1.5,
    });
  });

  it("ignores a reply for a different request_id", async () => {
    const { teleop, raw, sent } = harness();
    const promise = teleop.playSound(URL, "abc", 1, { timeoutMs: 50 });
    raw.handleTelemetry(JSON.stringify({
      type: "sound_status", request_id: "other", ok: true, duration_s: 9,
    }));
    // Not resolved by the mismatched reply; the short timeout resolves it unreachable.
    await expect(promise).resolves.toMatchObject({ ok: false, durationS: 0 });
  });

  it("surfaces a robot refusal as ok:false with the reason", async () => {
    const { teleop, raw, sent } = harness();
    const promise = teleop.playSound(URL, "abc");
    raw.handleTelemetry(JSON.stringify({
      type: "sound_status",
      request_id: sent[0].request_id,
      ok: false,
      error: "no speaker is listening (ReSpeaker playback not running)",
      duration_s: 0,
    }));
    const result: SoundStatus = await promise;
    expect(result.ok).toBe(false);
    expect(result.error).toContain("no speaker is listening");
  });

  it("rejects when the robot does not advertise play_sound", async () => {
    const { teleop } = harness([]);  // explicitly no capabilities
    await expect(teleop.playSound(URL, "abc")).rejects.toThrow(/play_sound/);
  });

  it("resolves ok:false when the control channel is closed", async () => {
    const { teleop, link } = harness();
    link.open = false;
    await expect(teleop.playSound(URL, "abc")).resolves.toMatchObject({
      ok: false, durationS: 0,
    });
  });
});
