# Navigation

The robot can save places on its map, drive to them, and report progress. The robot owns
localization, map matching, motion safety and the one active goal.

| Capability             | Adds                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `named_navigation`     | Save the current position as a named waypoint and drive to it. |
| `navigation_map`       | Fetch the saved map, and place or move waypoints on it.        |
| `navigation_goal_pose` | Drive to a point on the map.                                   |

A saved map must exist and the robot must be localized on it.

::: danger Navigation causes autonomous motion
Keep the robot in sight and its area clear. The software E-stop blocks new goals and cancels the
active one, and ending the session cancels the goal that session owns. Do not use a lost
connection as a stop: use the physical E-stop when delivery cannot be confirmed.
:::

## Named waypoints

::: code-group

```python [Python]
saved = await robot.remember_waypoint("charging station")
if not saved.ok:
    raise RuntimeError(saved.error)

started = await robot.navigate_to_waypoint("charging station")   # MOVES THE ROBOT
if not started.ok or not started.goal_id:
    raise RuntimeError(started.error)

result = await robot.await_navigation(started.goal_id, timeout=120.0)
print(result.state, result.distance_remaining_m, result.error)
```

```ts [TypeScript]
const saved = await teleop.rememberWaypoint("charging station");
if (!saved.ok) throw new Error(saved.error ?? "could not save waypoint");

const started = await teleop.navigateToWaypoint("charging station"); // MOVES THE ROBOT
if (!started.ok || !started.goalId) {
  throw new Error(started.error ?? "navigation was refused");
}

const result = await teleop.awaitNavigation(started.goalId, {
  timeoutMs: 120_000,
});
if (result.unreachable) {
  console.warn("lost contact while navigating:", result.error);
} else {
  console.log(result.state, result.distanceRemainingM, result.error);
}
```

:::

| Python                                | TypeScript                          | Meaning                                                      |
| ------------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| `list_waypoints()`                    | `listWaypoints()`                   | List the places on the active map.                           |
| `remember_waypoint(name)`             | `rememberWaypoint(name)`            | Save the current localized pose. Reusing a name replaces it. |
| `delete_waypoint(name)`               | `deleteWaypoint(name)`              | Delete a place. Refused while a goal is active.              |
| `navigate_to_waypoint(name)`          | `navigateToWaypoint(name)`          | Start one goal and return its goal id.                       |
| `cancel_navigation(goal_id=None)`     | `cancelNavigation(goalId?)`         | Cancel this session's active goal.                           |
| `get_navigation_status()`             | `getNavigationStatus()`             | Ask the robot for its current state.                         |
| `robot.navigation_status`             | `latestNavigationStatus()`          | The latest status already received.                          |
| `await_navigation(goal_id, timeout=)` | `awaitNavigation(goalId, options?)` | Wait for the goal to finish, without polling.                |

A start returns as soon as the robot **acknowledges** it, as `starting` or `preparing`. A robot
whose navigation was not running can spend one to three minutes in `preparing` before it moves.

Terminal states are `succeeded`, `canceled`, `aborted`, `failed` and `unavailable`. Always show
`error` for anything but success. Progress is in the distance-remaining, time-remaining and
recovery-count fields; subscribe with `robot.on("navigation_status", cb)` or the
`onNavigationStatus` option.

## The map and driving to a point

::: code-group

```python [Python]
status = await robot.get_navigation_status()
room = await robot.get_navigation_map(map_sha256=status.map_sha256)   # a NavigationMap

for place in (await robot.list_waypoints()).waypoints or ():
    print(place.name, place.pose, place.source, place.verified)

started = await robot.navigate_to_pose(1.0, 0.5, room.map_sha256)     # MOVES THE ROBOT
print((await robot.await_navigation(started.goal_id)).state)
```

```ts [TypeScript]
const fetched = await teleop.getNavigationMap();
if (!fetched.ok || !fetched.map) throw new Error(fetched.error ?? "no map");

const started = await teleop.navigateToPose(
  { x: 1.0, y: 0.5 },
  fetched.map.mapSha256,
); // MOVES THE ROBOT
if (started.goalId)
  console.log((await teleop.awaitNavigation(started.goalId)).state);
```

:::

Both clients also have `remember_waypoint_at` / `rememberWaypointAt`, `move_waypoint` /
`moveWaypoint` and `rename_waypoint` / `renameWaypoint` for editing places on the map.

- **Poses** are metres and radians in the map's frame: x to the right and y up on the image, yaw
  counter-clockwise from +x. In Python, `NavigationMap.to_pixel()` and `to_map()` convert for
  drawing.
- **The robot checks every pose against its map.** It keeps it, moves it up to 0.30 m to stay
  clear of obstacles, or refuses it.
- **`map_sha256` names the map a pose was placed on.** The robot refuses a pose placed on a map
  that is no longer active, so old coordinates are never applied to a different space.
- **A new start replaces your own running trip.** Another session's trip is never replaced.
- **The robot's pose on the map** is an opt-in stream: `configure_sensor_streams(pose_hz=2)` or
  `configureSensorStreams({ poseHz: 2 })`. It arrives only while the robot is localized.

## When the robot does not answer {#unreachable-the-robot-did-not-answer}

A lost reply is not a lost command. A start that gets no answer may be driving right now.

### Python {#python}

The call **raises `RobotUnreachable`** (a `TeleopError`). The exception carries the robot's last
real snapshot on `.last_known`, which is stale by definition.

```python
from nori_sdk import RobotUnreachable

try:
    result = await robot.await_navigation(started.goal_id, timeout=120.0)
except RobotUnreachable as lost:
    print("lost contact; last seen:", lost.last_known)
```

A refusal (`ok=False`) is still returned, not raised.

### TypeScript

Every method can resolve with **`unreachable: true`**. The client made that status up: the reply
never arrived, the channel closed, or the session ended. On it, `state` and `active` are the last
values the robot reported, or `unavailable` / `false` if it never reported any.

::: warning
Never read `active: false` on an unreachable status as proof that the robot has stopped. Branch
on `unreachable` first. If you need the robot stopped and cannot confirm delivery, use the
physical E-stop.
:::

## Delivery and ownership

- Navigation commands are one-shot messages. The SDK retries with the same request id until it
  gets a reply, and the robot remembers that id, so a lost packet cannot start a goal twice.
- The robot accepts navigation only from an authenticated private-room session.
- Goals belong to the session that started them. One client cannot cancel another's goal.

## Develop against the mock

Both mocks implement save, list, start, progress, completion, cancel and request de-duplication.
That validates your state handling without moving a robot. It does not validate localization,
obstacles or network timing.

::: warning Verification status
Navigation is validated against the protocol specification and the mocks. Through the Python
client, no goal has yet been driven on a real robot. Keep a physical E-stop within reach.
:::
