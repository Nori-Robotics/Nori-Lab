# The handshake

Shortly after the control channel opens, the robot sends its **ack**: a description of the robot
you just connected to.

::: code-group

```python [Python]
info = await robot.wait_ready()          # also available later as robot.info
if not info.accepted:
    raise SystemExit(f"robot refused session: {info.error}")

print("protocol v", info.protocol_version, "units:", info.norm_mode)
print("joints:", info.descriptor.joints)
print("cameras:", info.descriptor.cameras)
print("gripper range:", info.descriptor.ranges.get("right_arm_gripper.pos"))
if info.supports("pose_targets"):
    ...
```

```ts [TypeScript]
const teleop = new RemoteTeleop({
  /* ...options as usual... */
  onReady: (info) => {
    if (!info.accepted) {
      console.error("robot refused session:", info.error);
      return;
    }
    console.log("protocol v" + info.protocolVersion, "units:", info.normMode);
    console.log("joints:", info.descriptor?.joints);
    console.log("cameras:", info.descriptor?.cameras);
    console.log(
      "gripper range:",
      info.descriptor?.ranges?.["right_arm_gripper.pos"],
    );
  },
});
// later: teleop.robotInfo() (null until the ack arrives)
```

:::

## What is in a `RobotInfo`

Field names are shown as Python / TypeScript where they differ.

| Field                                  | Meaning                                                                                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accepted`                             | `false` means the robot refused the session, and `error` says why. The connection stays up so you can see logs and telemetry, but control frames are ignored.  |
| `protocol_version` / `protocolVersion` | The robot's nori-protocol major version.                                                                                                                       |
| `norm_mode` / `normMode`               | Units of every `.pos` value: `"range_m100_100"` (normalized) or `"degrees"`.                                                                                   |
| `watchdog_profile` / `watchdogProfile` | `t_warn_ms` and `t_stop_ms`: control-frame silence beyond these slows, then stops, the robot. The robot picks it from the measured link. You cannot change it. |
| `descriptor`                           | What the robot is. See below.                                                                                                                                  |
| `initial_state` / `initialState`       | The joint pose at session start.                                                                                                                               |
| `version_mismatch` / `versionMismatch` | Advisory. The SDK warns and proceeds: unknown frame types are ignored by both sides, so a mismatch means missing vocabulary, never unsafe behaviour.           |
| `model`                                | An advisory label (`"L2"`, `"A3"`) for logs and dataset provenance. Do not branch on it. Older L2 robots never send it.                                        |
| `capabilities`                         | Optional verbs this robot supports (`"task_jog"`, `"pose_targets"`, `"record"`, …). **Three-valued**: see below.                                               |

### The descriptor

| Field       | Meaning                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `joints`    | Every drivable `<motor>.pos` key. Never hard-code a joint list.                                                                                              |
| `base`      | Base degrees of freedom.                                                                                                                                     |
| `aux`       | Extra actuators, such as lifts.                                                                                                                              |
| `cameras`   | Camera roles, matching the composite video tiles.                                                                                                            |
| `ranges`    | The authoritative `[min, max]` per key. Out-of-range values are **clamped on the robot, never rejected**, so use this to scale inputs, not to validate them. |
| `jog_scale` | Optional. The nominal full-deflection jog scale per namespace.                                                                                               |
| `ranges_si` | Optional. Calibrated SI bounds per normalized key. They may be inverted: interpolate as written, never sort.                                                 |

### Capabilities are three-valued

Check a capability with `info.supports(cap)` in Python or `supportsCapability(info, cap)` in
TypeScript.

- `True` / `true`: declared.
- `False` / `false`: the robot declared its capabilities and this is not one of them.
- `None` / `undefined`: the ack predates the field. That means _unknown_, not _no_.

Older robots may send a bare ack, so every field except `accepted` can be missing. The ack is
re-sent whenever the robot's control software reconnects, so a restart mid-session refreshes it.

## One rejection worth knowing by name

`accepted: false` with `error: "unauthorized"` means the robot's **internal** token, used between
its own components, is missing or stale. That is a provisioning problem on the robot.

It is **not** about room access: an account that is not paired to the robot never joins the room
at all.

If you see `unauthorized`, nothing on your end fixes it. [Report it to us](/guide/getting-help).
