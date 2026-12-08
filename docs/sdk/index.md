# Nori SDKs

Two clients connect to a Nori robot over WebRTC, receive its video and telemetry, and drive it.
They speak the same wire protocol and work with both the **Nori A3** and the **Nori L2**.

|            | [Python: `nori-sdk`](/sdk/python)                                          | [TypeScript: `@nori/sdk`](/sdk/install)                             |
| ---------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Use it for | Headless scripts, policy and agent drivers, dataset tooling, CI            | Browser apps, operator UIs, VR                                      |
| Install    | `pip install "nori-sdk[all]"` ([PyPI](https://pypi.org/project/nori-sdk/)) | Release tarball (not on npm yet)                                    |
| Runs in    | Python with asyncio                                                        | The browser                                                         |
| Source     | [Nori-Robotics/nori-sdk-py](https://github.com/Nori-Robotics/nori-sdk-py)  | [Nori-Robotics/Nori-SDK](https://github.com/Nori-Robotics/Nori-SDK) |
| Only here  | Full-resolution camera stills, raising on lost replies                     | Keyboard driving, VR, audio to the robot speaker, adaptive bitrate  |

The protocol both implement is specified in
[Nori-Robotics/Nori-Protocol](https://github.com/Nori-Robotics/Nori-Protocol): JSON Schemas plus
validated fixtures for every message.

```
┌ your code ┐       ┌ Nori SDK  ┐   WebRTC    ┌── robot ──┐
│ script or │ ◄───► │RemoteTeleop│ ◄────────► │ control   │
│ web app   │       └───────────┘  data chan  │ safety    │
└───────────┘        signaling ▲              │ cameras   │
                     (Supabase or your own)   └───────────┘
```

::: danger Safety
The robot defends itself: clamping, the watchdog, E-STOP, rate limits and the motor torque
lifecycle all run on the robot. **No message either SDK can send makes the robot unsafe.** Read
[the safety contract](/sdk/safety) before you ship.
:::

## Where to start

**Python**

1. [Install and quick start](/sdk/python): a mock robot with no hardware, then a real one.
2. [Credentials and pairing](/sdk/credentials): what you need to reach a real robot.

**TypeScript**

1. [Install](/sdk/install), then the [quick start](/sdk/quickstart).
2. [Credentials and pairing](/sdk/credentials).

**Both**

The pages under "Both clients" in the sidebar explain each concept once and show the code for
both languages, Python first. Start with [driving](/sdk/driving),
[telemetry](/sdk/telemetry) and [the safety contract](/sdk/safety).

## Not using an SDK

On an A3 you can skip the SDK and command the robot directly over ROS 2 on your own network, with
no Nori account and no internet connection. Some of that works on a standard robot and some needs
[developer mode](/a3/developer-mode): see the [direct control interface](/a3/dev-interface).

## Status

Both clients target **nori-protocol v1**. A robot on a different major version rejects the
connection.

- **Python:** stable, v1 on PyPI. Its `README.md` lists what is and is not verified on hardware.
- **TypeScript:** the core teleoperation and VR surface is stable. The two-way call API
  (`joinCall` / `leaveCall`) is experimental and may change.

Where a feature exists in an SDK but not yet on the robot, the page says so in a callout.

## License

Apache-2.0. The TypeScript SDK was developed within Nori's fork of
[huggingface/leLab](https://github.com/huggingface/lelab) (Apache-2.0); the SDK package files are
Nori-original additions.
