// @nori/sdk against the nori-protocol spec, in both directions. Mirrors nori-sdk-py's
// test_conformance.py + test_spec_coverage.py; plan in nori_ws docs/protocol-conformance.md.
//
// What it catches: a frame the SDK sends that the robot's spec rejects (arm/disarm and
// policy_stream.token did, for weeks), a message type used here with no schema (play_sound
// did), a client-side bound that drifted from the spec, an inbound field the SDK drops.
// The nightly CI run against spec `main` turns a spec ADDITION into a failure here until
// the SDK mirrors it or records why not. Allowlists carry their reason and fail when stale.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as SDK from "@nori/sdk";
import { NORI_PROTOCOL_VERSION } from "../../../packages/nori-sdk/src/version";
import { SPEC_DIR, fixtures, frameErrors, schemas, specVersion, type Frame } from "./_spec";

const TELEOP_SRC = fs.readFileSync(
  path.resolve(__dirname, "../../../packages/nori-sdk/src/teleop.ts"), "utf8");

// Message types the SDK sends that the spec deliberately does not define.
const SDK_UNSPECCED: Record<string, string> = {
  client_log: "debug-only VR breadcrumb; no robot handles it (teleop.ts clientLog docs)",
};

// Spec types this SDK deliberately neither sends nor parses.
const SPEC_UNUSED: Record<string, string> = {
  hello: "daemon handshake; the bridge sends it, never a session client",
  frame: "camera stills are not exposed by this SDK (the Python SDK has snapshot())",
  camera_calibration: "gateway verb not exposed by this SDK",
};

// Schema properties an ingest function deliberately does not read, per type.
const UNREAD: Record<string, Record<string, string>> = {};

const UUID = () => crypto.randomUUID();
const SHA = "a".repeat(64);
const CLIP = "https://example.s3.amazonaws.com/sounds/c/s/clip.wav";

// The RemoteTeleop surface these tests drive, including three internals: the control
// channel (faked open), the parsed ack (set directly), and the inbound dispatcher.
type Teleop = Record<string, (...args: unknown[]) => unknown> & {
  controlCh: unknown;
  ackInfo: unknown;
};
type Harness = { teleop: Teleop; sent: Frame[]; events: Record<string, unknown[]> };
type RemoteTeleopCtor = new (options: unknown) => unknown;

/** A real RemoteTeleop on a fake open channel: every frame it would send is captured. */
function client(capabilities?: string[]): Harness {
  const sent: Frame[] = [];
  const events: Record<string, unknown[]> = {};
  const on = (name: string) => (value: unknown) => { (events[name] ??= []).push(value); };
  const Ctor = (SDK as unknown as { RemoteTeleop: RemoteTeleopCtor }).RemoteTeleop;
  const teleop = new Ctor({
    arm: "right", onTelemetry: () => {}, onLog: () => {},
    onAlert: on("alert"), onDaemonStatus: on("daemon_status"), onRecord: on("record"),
    onNavigationStatus: on("navigation_status"), onSensorStreamStatus: on("sensor_stream_status"),
    onActionStatus: on("action_status"), onCameraLayout: on("camera_layout"),
    onPolicyStream: on("policy_stream"), onMapPose: on("map_pose"), onLidarScan: on("lidar_scan"),
    onImu: on("imu"), onPerception: on("perception"), onReady: on("ready"),
    signaling: { room: "NORI-A3-0000" },
  }) as Teleop;
  teleop.controlCh = {
    readyState: "open", bufferedAmount: 0,
    send: (raw: string) => sent.push(JSON.parse(raw)),
  };
  teleop.ackInfo = SDK.parseAck({
    type: "ack", accepted: true, protocol_version: 1, model: "A3",
    capabilities: capabilities ?? [
      "task_jog", "pose_targets", "record", "named_navigation", "navigation_map",
      "navigation_goal_pose", "sensor_streams", "play_sound", "policy_stream", "call",
    ],
    descriptor: {
      joints: ["right_arm_shoulder_pan.pos", "right_arm_gripper.pos"],
      base: ["x.vel", "theta.vel"], aux: ["lift"], cameras: [],
    },
  });
  return { teleop, sent, events };
}

/** Call `fn`, swallow its promise (replies never come here), return what it sent. */
function sends(h: Harness, fn: () => unknown): Frame[] {
  const before = h.sent.length;
  const result = fn() as { catch?: (f: () => void) => void } | undefined;
  result?.catch?.(() => {});
  return h.sent.slice(before);
}

const sdescribe = SPEC_DIR ? describe : describe.skip;

sdescribe("the spec", () => {
  it("was found and is the version this SDK targets", () => {
    expect(fixtures().length).toBeGreaterThan(20);
    expect(NORI_PROTOCOL_VERSION).toBe(specVersion());
  });
});

sdescribe("every frame the SDK sends conforms", () => {
  const senders: Array<[string, (t: Teleop) => unknown]> = [
    ["sendAction", (t) => t.sendAction({ "right_arm_gripper.pos": 10 }, "a1")],
    ["sendPose", (t) => t.sendPose("right", [0.3, 0, 0.5], [0, 0, 0, 1], "a2")],
    ["playSound", (t) => t.playSound(CLIP, "s1", 0.5, { timeoutMs: 10 })],
    ["listWaypoints", (t) => t.listWaypoints({ timeoutMs: 10 })],
    ["rememberWaypoint", (t) => t.rememberWaypoint("kitchen", { timeoutMs: 10 })],
    ["deleteWaypoint", (t) => t.deleteWaypoint("kitchen", { timeoutMs: 10, expectedSavedAtUnix: 5 })],
    ["navigateToWaypoint", (t) => t.navigateToWaypoint("kitchen", { timeoutMs: 10 })],
    ["rememberWaypointAt", (t) => t.rememberWaypointAt("k", { x: 1, y: 2, yaw: 1 }, SHA, { timeoutMs: 10 })],
    ["moveWaypoint", (t) => t.moveWaypoint("k", { x: 1, y: 2, yaw: 0 }, SHA, { timeoutMs: 10 })],
    ["renameWaypoint", (t) => t.renameWaypoint("k", "j", SHA, { timeoutMs: 10 })],
    ["navigateToPose", (t) => t.navigateToPose({ x: 1, y: 2 }, SHA, { timeoutMs: 10 })],
    ["cancelNavigation", (t) => t.cancelNavigation(UUID(), { timeoutMs: 10 })],
    ["configureSensorStreams", (t) => t.configureSensorStreams(
      { lidarHz: 5, imuHz: 10, lidarMaxPoints: 360, poseHz: 2 }, { timeoutMs: 10 })],
    ["getSensorStreamStatus", (t) => t.getSensorStreamStatus({ timeoutMs: 10 })],
    ["policyStream start", (t) => t.policyStream("start", { dest: "cloud", target: "wss://x", token: "tok", timeoutMs: 10 })],
    ["policyStream status", (t) => t.policyStream("status", { timeoutMs: 10 })],
    ["setArmed true", (t) => t.setArmed(true)],
    ["setArmed false", (t) => t.setArmed(false)],
    ["estop", (t) => t.command("estop")],
    ["reset_latch", (t) => t.command("reset_latch")],
    ["video low", (t) => t.setVideoQuality("low")],
    ["video normal", (t) => t.setVideoQuality("normal")],
    ["video bitrate", (t) => t.setVideoQuality(1500.5)],
    ["recordConfirmed keep", (t) => t.recordConfirmed("episode_keep", { episodeId: "e1" }, 10)],
    ["recordConfirmed review start", (t) => t.recordConfirmed(
      "episode_start", { task: "pick", reviewRequired: true, stereo: true }, 10)],
  ];
  for (const verb of ["session_start", "episode_start", "episode_stop", "episode_discard",
    "session_end", "session_discard", "start", "stop", "discard", "discard_last", "status"]) {
    senders.push([`record ${verb}`, (t) => t.record(verb, "task",
      { stereo: true, collectionId: "c0ffee", outcome: "success" })]);
  }

  it.each(senders)("%s", (_name, fn) => {
    const h = client();
    const frames = sends(h, () => fn(h.teleop));
    expect(frames.length, "the sender sent nothing").toBeGreaterThan(0);
    for (const frame of frames) {
      if (String(frame.type) in SDK_UNSPECCED) continue;
      expect(frameErrors(frame), JSON.stringify(frame)).toEqual([]);
    }
  });

  it("clientLog is the one unspecified send, and it stays harmless", () => {
    const h = client();
    expect(sends(h, () => h.teleop.clientLog("hi"))).toEqual([{ type: "client_log", text: "hi" }]);
  });
});

sdescribe("out-of-bounds input never reaches the wire", () => {
  const all = schemas();
  const nav = all.navigation.properties as Record<string, Frame>;
  const nameMax = Number(nav.name.maxLength);
  const sensor = all.sensor_stream.properties as Record<string, Frame>;
  const tagMax = Number(((all.record.properties as Record<string, Frame>).tags.items as Frame).maxLength);

  const cases: Array<[string, (t: Teleop) => unknown]> = [
    ["playSound gain > max", (t) => t.playSound(CLIP, "s", Number(((all.play_sound.properties as Record<string, Frame>).gain).maximum) + 0.5)],
    ["playSound gain < 0", (t) => t.playSound(CLIP, "s", -0.1)],
    ["playSound http link", (t) => t.playSound("http://example.com/sounds/a.wav")],
    ["waypoint name too long", (t) => t.rememberWaypoint("x".repeat(nameMax + 1), { timeoutMs: 10 })],
    ["waypoint name empty", (t) => t.rememberWaypoint("", { timeoutMs: 10 })],
    ["rename to too long", (t) => t.renameWaypoint("k", "x".repeat(nameMax + 1), SHA, { timeoutMs: 10 })],
    ["lidar rate over max", (t) => t.configureSensorStreams({ lidarHz: Number(sensor.lidar_hz.maximum) + 1 })],
    ["imu rate over max", (t) => t.configureSensorStreams({ imuHz: Number(sensor.imu_hz.maximum) + 1 })],
    ["pose rate over max", (t) => t.configureSensorStreams({ poseHz: Number(sensor.pose_hz.maximum) + 1 })],
    ["lidar points over max", (t) => t.configureSensorStreams({ lidarMaxPoints: Number(sensor.lidar_max_points.maximum) + 1 })],
    ["collection tag over max", (t) => t.recordConfirmed("episode_start", { collectionId: "c".repeat(tagMax) }, 10)],
  ];

  it.each(cases)("%s", (_name, fn) => {
    const h = client();
    let threw = false;
    try { sends(h, () => fn(h.teleop)); } catch { threw = true; }
    expect(h.sent, threw ? "threw but still sent" : "sent an invalid frame").toEqual([]);
  });

  it("a video bitrate of zero throws", () => {
    const h = client();
    expect(() => h.teleop.setVideoQuality(0)).toThrow(RangeError);
    expect(h.sent).toEqual([]);
  });

  it("the exported bounds are the spec's", () => {
    expect(SDK.NAVIGATION_NAME_MAX_CHARS).toBe(nameMax);
    expect(Number(nav.new_name.maxLength)).toBe(nameMax);
    expect(SDK.RECORD_TAG_MAX_CHARS).toBe(tagMax);
  });

  it("the client accepts the spec's own maximum values", () => {
    const h = client();
    const sent = sends(h, () => h.teleop.configureSensorStreams({
      lidarHz: Number(sensor.lidar_hz.maximum), imuHz: Number(sensor.imu_hz.maximum),
      poseHz: Number(sensor.pose_hz.maximum), lidarMaxPoints: Number(sensor.lidar_max_points.maximum),
    }, { timeoutMs: 10 }));
    expect(sent.length).toBe(1);
    expect(frameErrors(sent[0])).toEqual([]);
  });
});

sdescribe("a robot without the capability is refused locally", () => {
  it("policyStream answers ok:false at once instead of timing out", async () => {
    const h = client(["task_jog", "record"]);
    const reply = await h.teleop.policyStream("status", { timeoutMs: 10_000 }) as
      { ok: boolean; error?: string };
    expect(reply.ok).toBe(false);
    expect(reply.error).toMatch(/policy_stream capability/);
    expect(h.sent).toEqual([]);
  });
  it("playSound rejects without sending", async () => {
    const h = client(["task_jog"]);
    await expect(h.teleop.playSound(CLIP)).rejects.toThrow(/play_sound capability/);
    expect(h.sent).toEqual([]);
  });
});

sdescribe("every golden robot frame is accepted by the SDK's parsers", () => {
  const dispatched = [...TELEOP_SRC.matchAll(/m\.type === "([a-z_]+)"/g)].map((m) => m[1]);
  const inbound = fixtures().filter(([, f]) => dispatched.includes(String(f.type)));

  it("covers the inbound types the spec has fixtures for", () => {
    expect(inbound.length).toBeGreaterThan(20);
  });

  it.each(inbound)("%s", (_name, frame) => {
    const h = client();
    expect(() => h.teleop.handleTelemetry(JSON.stringify(frame))).not.toThrow();
  });

  it("alert fields reach onAlert", () => {
    const h = client();
    h.teleop.handleTelemetry(JSON.stringify({
      type: "alert", code: "thermal_lockout", severity: "critical", active: true,
      message: "left wrist hot", latched: true, hottest_c: 61.5, joint: "left_wrist_roll", ts_ns: 7,
    }));
    expect(h.events.alert?.[0]).toMatchObject(
      { latched: true, hottest_c: 61.5, joint: "left_wrist_roll", ts_ns: 7 });
  });

  it("daemon_status arming fields reach onDaemonStatus", () => {
    const [, frame] = fixtures().find(([n]) => n.endsWith("daemon_status_arming_blocked.json")) ?? [];
    expect(frame, "fixture daemon_status_arming_blocked missing from the spec").toBeTruthy();
    const h = client();
    h.teleop.handleTelemetry(JSON.stringify(frame));
    expect(h.events.daemon_status?.[0]).toMatchObject(
      { arm_requested: true, armed: false, activation: "arming" });
  });
});

sdescribe("message types and capabilities, both ways", () => {
  const specTypes = new Set(Object.keys(schemas()));
  const sent = new Set([...TELEOP_SRC.matchAll(/type: "([a-z_]+)"/g)].map((m) => m[1]));
  const received = new Set([...TELEOP_SRC.matchAll(/m\.type === "([a-z_]+)"/g)].map((m) => m[1]));
  const used = new Set([...sent, ...received]);
  // `type:` literals in teleop.ts also name a few non-wire records; only wire frames count.
  const NOT_WIRE = new Set(["offer", "answer"]);

  it("every type the SDK sends or parses has a schema", () => {
    const unspecced = [...used].filter((t) => !specTypes.has(t) && !(t in SDK_UNSPECCED) && !NOT_WIRE.has(t));
    expect(unspecced, "specify these in Nori-Protocol first").toEqual([]);
  });

  it("every spec type is used or explained", () => {
    const unused = [...specTypes].filter((t) => !used.has(t) && !(t in SPEC_UNUSED));
    expect(unused, "mirror these, or add them to SPEC_UNUSED with the reason").toEqual([]);
  });

  it("the allowlists are still needed", () => {
    const stale = [
      ...Object.keys(SDK_UNSPECCED).filter((t) => specTypes.has(t) || !used.has(t)),
      ...Object.keys(SPEC_UNUSED).filter((t) => used.has(t) || !specTypes.has(t)),
    ];
    expect(stale).toEqual([]);
  });

  it("every capability the SDK checks is a known value in ack.json", () => {
    const documented = String(((schemas().ack.properties as Record<string, Frame>).capabilities).description);
    const checked = new Set([...TELEOP_SRC.matchAll(/supportsCapability\([^,]+,\s*"([a-z_]+)"\)/g)].map((m) => m[1]));
    for (const [, cap] of TELEOP_SRC.matchAll(/capability: "([a-z_]+)"/g)) checked.add(cap);
    const unknown = [...checked].filter((c) => !documented.includes(`"${c}"`));
    expect(checked.size).toBeGreaterThan(3);
    expect(unknown).toEqual([]);
  });
});

sdescribe("every schema field of a parsed reply is read", () => {
  // type -> the ingest function that handleTelemetry dispatches it to.
  const route = new Map(
    [...TELEOP_SRC.matchAll(/m\.type === "([a-z_]+)"\) \{\s*this\.(ingest[A-Za-z]+)\(m\)/g)]
      .map((m) => [m[1], m[2]] as const));
  const body = (fn: string): string => {
    const start = TELEOP_SRC.indexOf(`private ${fn}(`);
    if (start < 0) return "";
    const next = TELEOP_SRC.indexOf("\n  private ", start + 1);
    return TELEOP_SRC.slice(start, next < 0 ? undefined : next);
  };
  // Types whose ingest function hands the frame to a parser elsewhere: search that too.
  const NAV_MAP_SRC = fs.readFileSync(
    path.resolve(__dirname, "../../../packages/nori-sdk/src/navigation-map.ts"), "utf8");
  const exported = (fn: string): string => {
    const start = TELEOP_SRC.indexOf(`export function ${fn}(`);
    const next = TELEOP_SRC.indexOf("\n}\n", start);
    return start < 0 ? "" : TELEOP_SRC.slice(start, next);
  };
  const DELEGATES: Record<string, () => string> = {
    ack: () => exported("parseAck"),            // ingestAck -> parseAck()
    navigation_map: () => NAV_MAP_SRC,          // ingestNavigationMap -> MapChunkAssembler
  };
  const cases = [...route.entries()].filter(([type]) => type in schemas());

  it("found the ingest functions", () => {
    expect(cases.length).toBeGreaterThan(10);
  });

  it.each(cases)("%s (%s)", (type, fn) => {
    const text = body(fn) + (DELEGATES[type]?.() ?? "");
    const props = Object.keys((schemas()[type].properties as Frame) ?? {}).filter((p) => p !== "type");
    const unread = props.filter((p) =>
      !new RegExp(`\\b(?:m|frame|obj|o)\\.${p}\\b|\\[["']${p}["']\\]|["']${p}["']`).test(text)
      && !(p in (UNREAD[type] ?? {})));
    expect(unread, `${fn} never reads these ${type} fields`).toEqual([]);
  });
});
