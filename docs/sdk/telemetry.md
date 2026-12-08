# Telemetry

The robot streams its state about **15 times a second**. The safety block inside it updates
about 5 times a second, and both SDKs carry the last one forward for you.

::: code-group

```python [Python]
t = robot.telemetry                       # latest, or None before the first frame

async for t in robot.stream("telemetry"):
    if t.safety != "ok":
        print("robot stopped:", t.safety, t.latch_reason)
    for motor, fault in t.motor_faults.items():
        print(motor, fault)
```

```ts [TypeScript]
const teleop = new RemoteTeleop({
  /* ...options as usual... */
  onTelemetry: (t) => {
    if (t.safety !== "ok") console.warn("robot stopped:", t.safety);
    if (t.batteryPercent !== null && t.batteryPercent < 15)
      console.warn("low battery");
    for (const [motor, fault] of Object.entries(t.motorFaults))
      console.error(motor, fault);
  },
});
```

:::

In Python, `robot.on("telemetry", callback)` is the callback form. TypeScript has no polling
accessor: telemetry is a stream.

## The fields

| Python         | TypeScript       | Meaning                                                                           |
| -------------- | ---------------- | --------------------------------------------------------------------------------- |
| `state`        | `state`          | The joint and base state. See [Joint state](#joint-state).                        |
| `safety`       | `safety`         | `"ok"`, `"safe_hold"` or `"latched"`. See [the safety contract](/sdk/safety).     |
| `watchdog`     | `watchdog`       | `"ok"`, `"warn"` or `"stop"`: how your control stream is doing.                   |
| `latch_reason` | `latchReason`    | Why the robot latched or a joint stalled. See [the safety contract](/sdk/safety). |
| `motor_faults` | `motorFaults`    | Per-motor hardware faults. See [Motor faults](#motor-faults).                     |
| `currents`     | `currents`       | Per-motor current, in raw units. See [Currents](#currents).                       |
| `loop_hz`      | `loopHz`         | The robot's measured control-loop rate. About 50 on a healthy robot.              |
| `pi_temp_c`    | `tempC`          | The **robot computer's** temperature, not a motor's.                              |
| `servo_temps`  | `servoTemps`     | Per-servo temperatures, where the robot reports them.                             |
| `stalled`      |                  | Joints parked against an end stop with high effort and no motion.                 |
| `ts_ns`        |                  | The robot's timestamp for the frame.                                              |
|                | `batteryPercent` | Pack state of charge. See [Battery](#battery).                                    |
|                | `linkMode`       | The measured connection path, `"lan"` or `"wan"`. `null` until it resolves.       |
|                | `active`         | Whether the control channel is open. In Python, `robot.is_connected`.             |
|                | `videoNet`       | The adaptive-bitrate loop's verdict on the link. See [Video](/sdk/video).         |

## Joint state {#joint-state}

`state` is a flat dictionary:

- `"<motor>.pos"` for every joint. Arm joints are normalized **[-100, 100]** and grippers
  **[0, 100]**. These are **not degrees**. The handshake declares the units (`norm_mode`).
- `"x.vel"` and `"theta.vel"` for the base.
- Lift height in **millimetres**: `"left_lift.pos"` and `"right_lift.pos"` on an L2, `"lift.pos"`
  on an A3.

::: warning On an L2, lift keys are left out, not zeroed, when the height is unknown
The height tracker is relative to startup and can lose its reference. When it does, the key
**disappears**. Treat absence as "height unknown": reading it as `0` puts the lift at the top of
its travel in your model when it may be anywhere.
:::

## Currents {#currents}

`currents` is per-motor current, keyed like `"right_arm_gripper"` with no `.pos` suffix. It is
the signal behind VR haptics and the on-screen grip-force readout.

::: warning These are raw servo units, not milliamps
In TypeScript, convert with the exported helper:

```ts
import { currentMa } from "@nori/sdk";

const ma = currentMa(t.currents["right_arm_gripper"]);
```

`CURRENT_FULL_LSB` is the value that fills the grip-force bar. It is a display scale, not a
current limit or a safety threshold. The Python client has no conversion helper.
:::

The **sign is meaningful** (direction), so take the absolute value before treating a reading as
force.

## Battery {#battery}

TypeScript only. `batteryPercent` is `0` to `100`.

`null` means **unknown**: no battery monitor fitted, the monitor is down, the voltage is out of
range, or the robot does not send the field.

::: tip Show `null` as "—", never as 0%
A robot without a monitor is not a robot at 0%.
:::

Only percentage is reported. Voltage, current and time remaining are not on the wire.

## Motor faults {#motor-faults}

The map goes from motor name to what is wrong with it. **Only unhealthy motors appear**, so an
empty map is the healthy state. Two kinds of value appear:

- **A decoded hardware fault**, such as `"overload,overheat (0x24)"`. The hex is authoritative
  and the names are best-effort. Show the whole string; do not parse it.
- **The exact string `"no response"`**: the motor stopped answering. It was unplugged or lost
  power. This is a cabling fault, not a thermal one.

Diagnosing what you see: [Safety states](/guide/safety-states).

## Robot health beyond telemetry

Telemetry stops when the robot's motion stack goes down. Both clients report that separately:
`robot.daemon_status` in Python, `daemonStatus()` and `onDaemonStatus` in TypeScript. If it says
offline, your control frames are being dropped, so check it before blaming your jog values.
