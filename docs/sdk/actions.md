# Action completion

An absolute move sends a joint to a _position_. Tag it with an action id and the robot reports
what actually happened, so a script does not have to guess from telemetry.

The lifecycle is `accepted` → `active` → `done` | `clamped` | `blocked` | `timeout`. Only the
last four are terminal.

::: code-group

```python [Python]
status = await robot.action({"right_arm_shoulder_pan.pos": 30}, wait=True, timeout=10.0)
if not status.succeeded:
    print(status.state, status.reason)

await robot.action({"right_arm_gripper.pos": 80})   # wait=False: send and move on
```

```ts [TypeScript]
const id = teleop.nextActionId();
teleop.sendAction({ "right_arm_shoulder_pan.pos": 30 }, id);
const status = await teleop.awaitAction(id, { timeoutMs: 5000 });
// status.state, plus status.reason for blocked and timeout
```

:::

Targets are in the units the handshake declares (`norm_mode`), normally `[-100, 100]` for arm
joints and `[0, 100]` for grippers.

## Reading the result

| State     | Meaning                                                                          |
| --------- | -------------------------------------------------------------------------------- |
| `done`    | It got there.                                                                    |
| `clamped` | It moved, but to the edge of `descriptor.ranges`, not where you asked.           |
| `blocked` | Something stopped it. Read `reason`, for example `"stall:right_arm_elbow_flex"`. |
| `timeout` | The robot's own deadline for the move expired.                                   |

Finished is not the same as succeeded. In Python, `status.done` is true for every terminal state;
check `status.succeeded`.

## When no verdict arrives

- **Python** raises `TeleopError`. The `timeout` argument is the client's patience: an exception
  means no reply arrived at all, from a dead channel or an offline motion stack, not a slow move.
- **TypeScript** resolves with a synthetic `timeout` status (`reason: "client-fallback"`), so
  `awaitAction` never hangs.

While `action(wait=True)` waits, the Python client keeps the watchdog fed for you.

## The TypeScript surface

| Call                      | What it does                                     |
| ------------------------- | ------------------------------------------------ |
| `nextActionId()`          | Mint an id.                                      |
| `sendAction(targets, id)` | Send an absolute move, tagged.                   |
| `awaitAction(id, opts)`   | Resolve when the robot reports a terminal state. |
| `actionStatus(id)`        | The latest status seen, in any state.            |
| `onActionStatus`          | Every transition, useful for logging.            |

In Python, `robot.action_status(action_id)` and `robot.on("action_status", cb)` give the same
access.

## Cartesian pose targets

Robots that advertise the `pose_targets` capability also accept an absolute gripper pose and
solve the IK on board. Metres in the robot's `base_footprint` frame, with an optional quaternion.

::: code-group

```python [Python]
if robot.info.supports("pose_targets"):
    status = await robot.pose("right", [0.42, -0.18, 0.95], wait=True)
    print(status.state, status.reason)   # e.g. "blocked" "no_ik_solution"
```

```ts [TypeScript]
const id = teleop.nextActionId();
teleop.sendPose("right", [0.42, -0.18, 0.95], undefined, id);
const status = await teleop.awaitAction(id);
```

:::

A pose the robot cannot reach ends `blocked` with a reason such as `no_ik_solution`,
`ik_timeout`, `config_jump` or `limit:<joint>`. The set is open: show unknown reasons rather than
failing on them. One arm per call; the gripper stays on `action`; the lift never moves
implicitly.
