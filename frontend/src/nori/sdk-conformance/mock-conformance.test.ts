// Every frame the SDK's mock robot (MockDaemonSim) emits conforms to the spec.
//
// The mock is what apps and these tests rehearse against, and it claims to mirror the A3
// gateway. A frame it emits that no robot could send (telemetry link "mock", once) teaches
// a client the wrong thing and hides real bugs, so its output meets the same schemas.
import { describe, expect, it } from "vitest";
import { MockDaemonSim } from "@nori/sdk/mock";
import { SPEC_DIR, frameErrors, type Frame } from "./_spec";

const sdescribe = SPEC_DIR ? describe : describe.skip;
const UUID = () => crypto.randomUUID();

const CONFIGURATIONS: Record<string, ConstructorParameters<typeof MockDaemonSim>[0]> = {
  default: {},
  no_capabilities: { capabilities: [] },
  slow_navigation: { navigationPrepareS: 1 },
  no_map: { hasMap: false },
};

/** Every verb the mock answers, then a few seconds of ticks; returns all it emitted. */
function drive(sim: MockDaemonSim): Frame[] {
  const out: Frame[] = [sim.ackFrame(), sim.daemonStatusFrame("online"),
    sim.daemonStatusFrame("offline")];
  const layout = sim.cameraLayoutFrame();
  if (layout) out.push(layout);
  const goal = UUID();
  const inbound: Frame[] = [
    { type: "control", seq: 0, action: { "right_arm_gripper.pos": 10 }, action_id: "a1" },
    { type: "control", seq: 1, pose: { right_arm: { frame: "base_footprint", position_m: [0.3, 0, 0.5] } }, action_id: "p1" },
    { type: "command", arm: true }, { type: "command", estop: true },
    { type: "command", reset_latch: true }, { type: "command", disarm: true },
    { type: "record", action: "session_start", task: "t" },
    { type: "record", action: "episode_start", request_id: "r1", review_required: true },
    { type: "record", action: "episode_stop", request_id: "r2" },
    { type: "record", action: "review_status", request_id: "r3" },
    { type: "record", action: "status" },
    { type: "navigation", request_id: UUID(), action: "remember_waypoint", name: "k" },
    { type: "navigation", request_id: UUID(), action: "list_waypoints" },
    { type: "navigation", request_id: UUID(), action: "get_map" },
    { type: "navigation", request_id: UUID(), action: "start", name: "k", goal_id: goal },
    { type: "navigation", request_id: UUID(), action: "status" },
    { type: "sensor_stream", request_id: UUID(), action: "configure", lidar_hz: 5, imu_hz: 10, pose_hz: 2 },
    { type: "sensor_stream", request_id: UUID(), action: "status" },
    { type: "play_sound", request_id: UUID(), url: "https://example.s3.amazonaws.com/sounds/a/b.wav" },
  ];
  let now = 0;
  for (const frame of inbound) out.push(...sim.handleFrame(frame, now));
  for (let i = 0; i < 300; i++) {
    now += 20;
    out.push(...sim.tick(now));
  }
  return out;
}

sdescribe("every frame the mock emits conforms", () => {
  it.each(Object.keys(CONFIGURATIONS))("%s", (name) => {
    const frames = drive(new MockDaemonSim(CONFIGURATIONS[name]));
    expect(frames.length).toBeGreaterThan(50);
    const problems = new Set<string>();
    for (const frame of frames) {
      for (const error of frameErrors(frame)) problems.add(`${String(frame.type)} ${error}`);
    }
    expect([...problems], `${name}: frames the spec rejects`).toEqual([]);
  });

  it("covers most of what a robot sends", () => {
    const types = new Set(drive(new MockDaemonSim()).map((f) => String(f.type)));
    for (const t of ["ack", "daemon_status", "telemetry", "action_status", "record_status",
      "navigation_status", "navigation_map", "sensor_stream_status", "sound_status"]) {
      expect(types, `the script never made the mock emit ${t}`).toContain(t);
    }
  });
});

sdescribe("the mock behaves like the gateway", () => {
  it("answers arm and disarm with the truthful armed state", () => {
    const sim = new MockDaemonSim();
    expect(sim.handleFrame({ type: "command", arm: true }, 0)).toEqual(
      [{ type: "daemon_status", state: "online", arm_requested: true, armed: true }]);
    expect(sim.handleFrame({ type: "command", disarm: true }, 0)[0]).toMatchObject(
      { arm_requested: false, armed: false });
  });

  it("refuses play_sound when the capability is off, like a gateway whose player is down", () => {
    const sim = new MockDaemonSim({ capabilities: ["task_jog"] });
    const [reply] = sim.handleFrame({ type: "play_sound", request_id: UUID(), url: "https://x/sounds/a.wav" }, 0);
    expect(reply).toMatchObject({ ok: false, error: "sound playback is unavailable" });
    expect(sim.soundsPlayed).toEqual([]);
  });

  it("drops a play_sound whose request_id is not a UUID", () => {
    expect(new MockDaemonSim().handleFrame({ type: "play_sound", request_id: "x", url: "https://x/a" }, 0))
      .toEqual([]);
  });

  it("replays a retried play_sound instead of playing it twice", () => {
    const sim = new MockDaemonSim();
    const frame = { type: "play_sound", request_id: UUID(), url: "https://x/sounds/a.wav" };
    const first = sim.handleFrame(frame, 0);
    expect(sim.handleFrame(frame, 0)).toEqual(first);
    expect(sim.soundsPlayed).toHaveLength(1);
  });
});
