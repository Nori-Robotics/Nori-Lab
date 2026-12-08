# Python: install and quick start

`nori-sdk` is the Python client. It is asyncio-native and built for what a browser cannot serve:
headless scripts, policy and agent drivers, dataset tooling and CI.

## Install

```bash
pip install "nori-sdk[all]"   # live session + Supabase signaling
pip install nori-sdk          # protocol, types, motion helpers, mock: zero dependencies
```

The core has no runtime dependencies. `aiortc` (WebRTC) and `websocket-client` (signaling) sit
behind extras and are imported only when a live session starts.

## Start with the mock {#start-with-the-mock}

`mock_session()` drives a `MockRobot` through a real session, with no hardware and no
credentials.

```python
import asyncio
from nori_sdk.mock import mock_session
from nori_sdk.motion import JogBuilder

async def main():
    async with mock_session() as robot:
        info = await robot.wait_ready()
        jog = JogBuilder(info.descriptor).base(linear=0.4).build()
        await robot.jog(jog, duration=1.5)
        print(robot.telemetry.state)

asyncio.run(main())
```

Every line runs unchanged against a real robot. One line differs:

```python
async with mock_session() as robot:                          # development
async with RemoteTeleop(SupabaseSignaling(...)) as robot:    # hardware
```

Pass a configured robot to rehearse failures hardware will not produce on demand:
`MockRobot(online=False)`, `accepted=False`, `descriptor=None`, `cameras=False`,
`action_outcome="clamped"`.

The mock **enforces the watchdog**: control-frame silence past `t_stop_ms` stops motion and
reports `safe_hold`. A passing mock run proves your logic, not your network. ICE, TURN, video and
real timing are out of scope.

## Quick start against a robot

You need [credentials and a paired account](/sdk/credentials).

```python
import asyncio
from nori_sdk import RemoteTeleop, SupabaseSignaling, UserAuth
from nori_sdk.motion import JogBuilder

async def main():
    auth = UserAuth(SUPABASE_URL, ANON_KEY, "me@example.com", "password")
    signaling = SupabaseSignaling(
        SUPABASE_URL, ANON_KEY, room="NORI-A3-0001", token_provider=auth.token
    )

    async with RemoteTeleop(signaling) as robot:
        info = await robot.wait_ready()
        print(info.descriptor.joints)          # never hard-code a joint list

        jog = JogBuilder(info.descriptor).base(linear=0.4).build()
        await robot.jog(jog, duration=1.5)     # streams at 20 Hz, then stops cleanly

        await robot.action({"left_arm_gripper.pos": 30}, wait=True)

        async for telemetry in robot.stream("telemetry"):
            print(telemetry.state)
            break

asyncio.run(main())
```

**Jog is a stream, and silence is a stop command.** `jog(payload, duration=...)` repeats the
frame for you. If you drive the stream yourself, resend inside
`info.watchdog_profile.t_warn_ms`. See [Driving the robot](/sdk/driving).

## Reading state and events

| What               | How                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| Latest values      | Properties: `robot.info`, `robot.telemetry`, `robot.daemon_status`, `robot.camera_layout`, `robot.status` |
| Callback per frame | `unsubscribe = robot.on("telemetry", callback)`                                                           |
| Async iteration    | `async for t in robot.stream("telemetry")`                                                                |

`on()` and `stream()` take a frame kind: `telemetry`, `daemon_status`, `action_status`,
`navigation_status`, `lidar_scan`, `imu`, `map_pose`, `perception`, `alert`, `error` and others.
A slow `stream()` consumer drops the oldest frames, not the newest.

## Where Python is stricter than TypeScript

A failure that could be mistaken for success is worse than an exception, so:

- **`estop()` raises `TeleopError`** when the control channel is known to be dead.
  `estop_confirmed(timeout=...)` goes further and waits for the robot to _report_ the latch.
  Unattended scripts should use the confirmed form.
- **A request the robot never answers raises `RobotUnreachable`**, where TypeScript returns a
  status flagged `unreachable`. The exception carries the last real snapshot on `.last_known`. A
  refusal (`ok=False`) is still returned, not raised.
- **`RemoteTeleop(signaling, strict=True)`** makes motion calls raise when the session is
  disconnected or the robot's motion stack is offline, instead of silently sending nothing. Use
  it for policies and test harnesses.

Connection failures are named. `robot.status.failure` is one of `signaling_unreachable`,
`robot_absent`, `session_rejected`, `negotiation_failed` or `ice_failed`.

## Modules

| Module                                   | Needs              | What it is                                                       |
| ---------------------------------------- | ------------------ | ---------------------------------------------------------------- |
| `nori_sdk.protocol`, `.types`, `.motion` | nothing            | Build and parse every frame; descriptor-driven helpers           |
| `nori_sdk.signaling`                     | nothing            | The transport contract, for [your own signaling](/sdk/signaling) |
| `nori_sdk.teleop`                        | `aiortc`           | The live session, `RemoteTeleop`                                 |
| `nori_sdk.signaling_supabase`            | `websocket-client` | The reference Supabase transport                                 |
| `nori_sdk.mock`                          | nothing            | `mock_session()`, `MockRobot`                                    |

## Reference

The package [`README.md`](https://github.com/Nori-Robotics/nori-sdk-py#readme) is the full
reference: every `RemoteTeleop` method, and what is and is not verified on hardware. The public
API is pinned by a test, so it cannot drift by accident.
