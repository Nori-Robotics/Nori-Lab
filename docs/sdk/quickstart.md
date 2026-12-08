# TypeScript: quick start

The fastest path uses the reference Supabase transport. Sign the `supabase` client in as the
robot's paired account first: see [Credentials and pairing](/sdk/credentials).

```ts
import { RemoteTeleop } from "@nori/sdk";
import { SupabaseSignaling } from "@nori/sdk/supabase";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
await supabase.auth.signInWithPassword({ email, password });
const video = document.querySelector("video")!;

const teleop = new RemoteTeleop({
  signaling: new SupabaseSignaling(supabase, ROOM, (...m) => console.log(...m)),
  videoEl: video,
  stun: "stun:stun.l.google.com:19302",
  forceRelay: false, // TURN is only for strict networks: see Connectivity
  arm: "right", // which arm keyboard and jog drive
  onLog: (m) => console.log(m),
  onConnState: (s) => console.log("conn:", s),
  onTelemetry: (t) => console.log("safety:", t.safety, "state:", t.state),
  onMode: (mode) => console.log("mode:", mode),
  onControlActive: (a) => console.log("control:", a),
});

await teleop.start(); // subscribes, answers the robot's offer, opens the control channel
```

Video now flows into your `<video>` element and `onTelemetry` fires about 15 times a second.

`teleop.stop()` tears the session down.

## Video only

To watch the robot without driving it, pass the same options and never send a jog. The callbacks
are required, so give the ones you do not need an empty function:

```ts
const teleop = new RemoteTeleop({
  signaling: new SupabaseSignaling(supabase, ROOM, console.log),
  videoEl: document.querySelector("video")!,
  stun: "stun:stun.l.google.com:19302",
  forceRelay: false,
  arm: "right",
  onLog: console.log,
  onConnState: console.log,
  onTelemetry: () => {},
  onMode: () => {},
  onControlActive: () => {},
});
teleop.start();
```

## Develop without a robot {#develop-without-a-robot}

`@nori/sdk/mock` ships a fake robot with no hardware, cloud or network. It runs the real SDK
path (handshake, loopback WebRTC with synthetic video, telemetry, jog), so code written against
it talks to a real robot unchanged:

```ts
import { RemoteTeleop } from "@nori/sdk";
import { createMockRobot } from "@nori/sdk/mock";

const robot = createMockRobot();
const teleop = new RemoteTeleop({
  signaling: robot.signaling /* ...options as usual... */,
});
await teleop.start();
```

Limits: no audio, no perception frames (use `injectPerception()`), and motion is plausible
rather than kinematically true. Never validate motion or train on mock trajectories.
`createMockRobot()` needs a browser (WebRTC and canvas). `MockDaemonSim` alone runs anywhere,
including Node CI.

## Next

- [Driving the robot](/sdk/driving): keyboard, programmatic jog, commands.
- [The handshake](/sdk/handshake): what the robot tells you about itself on connect.
- [The safety contract](/sdk/safety): read this before you ship.

If `start()` never reaches `connected`, it is almost certainly the network:
[Connectivity](/sdk/connectivity).
