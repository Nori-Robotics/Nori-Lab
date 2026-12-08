# Driving the robot

All input paths ride the same wire, and the robot's jog, IK, clamp and motor path is identical
whatever the source.

## Jog

A jog is a set of normalized rates in `[-1, 1]` per degree of freedom.

::: code-group

```python [Python]
from nori_sdk.motion import JogBuilder

jog = (
    JogBuilder(info.descriptor)
    .arm("right", "shoulder_pan", 0.5)
    .arm("right", "elbow_flex", -0.3)
    .lift("right", 0.2)
    .build()
)

await robot.jog(jog, duration=1.5)   # streams at 20 Hz for 1.5 s, then stops cleanly

robot.set_jog(jog)                   # or: stream until you clear it
await robot.stop_jog()
```

```ts [TypeScript]
teleop.setExternalJog({
  right_arm: { shoulder_pan: 0.5, elbow_flex: -0.3 },
  right_lift: 0.2,
});
teleop.setExternalJog(null); // stop
```

:::

`JogBuilder` takes the descriptor from the handshake and raises on a degree of freedom the robot
does not have, instead of letting the robot silently drop it. On an A3 the single lift is
`.central_lift(rate)`.

::: warning Keep the frames coming
Jog is a _stream_, not a one-shot command. If your control frames go silent past the watchdog
thresholds, the robot slows and then stops on its own. See [the safety contract](/sdk/safety).
:::

In Python, who resends the frame depends on the call:

| Call                         | Who resends                               | Use for             |
| ---------------------------- | ----------------------------------------- | ------------------- |
| `jog(payload, duration=...)` | The SDK, for a fixed time, then it zeroes | Scripts             |
| `set_jog(payload)`           | The SDK, until you clear it               | Interactive drivers |
| `protocol.control_jog(...)`  | **You**, inside `t_warn_ms`               | Your own transport  |

## Base {#base}

The base rides the same jog stream under the `base` group. **`+linear` drives forward and
`+angular` turns left** (counter-clockwise).

::: code-group

```python [Python]
jog = JogBuilder(info.descriptor).base(linear=0.4, angular=-0.2).build()  # forward, turning right
await robot.jog(jog, duration=2.0)
```

```ts [TypeScript]
teleop.setExternalJog({ base: { linear: 0.4, angular: -0.2 } }); // forward, turning right
```

:::

Leaving the `base` group out of a jog means **stop**, never "hold the last velocity".

::: tip The L2 exception in TypeScript
The L2 fleet's firmware turns the opposite way on `angular`. The TypeScript SDK flips that one
sign on the wire for a robot it positively identifies as an L2, so your code stays the same. For
an L2 in a room the detection cannot classify, pass `baseSigns: "l2-legacy"` to `RemoteTeleop`.
:::

## Keyboard (TypeScript)

Hand key events to the client. Render `keybindLegend(mode)` for the live key map: it changes
with the control mode.

```ts
window.addEventListener("keydown", (e) => {
  if (teleop.onKeyDown(e)) e.preventDefault();
});
window.addEventListener("keyup", (e) => teleop.onKeyUp(e));

teleop.setArm("left"); // switch which arm is driven
teleop.toggleMode(); // task-space <-> per-joint
```

Robots that advertise `descriptor.jog_scale.task` get a Cartesian key map: x/y/z translation,
pitch, `yaw`, wrist roll and gripper. Robots without it keep the legacy key map.

## Commands

| Effect                                | Python                                             | TypeScript                      |
| ------------------------------------- | -------------------------------------------------- | ------------------------------- |
| Software E-STOP                       | `robot.estop()` or `await robot.estop_confirmed()` | `teleop.command("estop")`       |
| Clear every latch                     | `robot.reset_latch()`                              | `teleop.command("reset_latch")` |
| Clear one arm's stall or target       | `robot.reset_arm("left_arm")`                      |                                 |
| Return the arms to their neutral pose |                                                    | `teleop.command("reset")`       |

What each one does on the robot: [the safety contract](/sdk/safety#commands).

## Absolute moves

To command a joint to a _position_ and find out whether it got there, see
[Action completion](/sdk/actions).

## Teardown

::: code-group

```python [Python]
await robot.stop()   # or leave the `async with RemoteTeleop(...)` block
```

```ts [TypeScript]
await teleop.stop(); // tells the robot to restart cleanly, tears down the peer
```

:::
