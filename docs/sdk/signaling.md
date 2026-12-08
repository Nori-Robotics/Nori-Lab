# Bring your own signaling

Signaling is the small out-of-band channel that carries the connection setup before the WebRTC
link exists. `SupabaseSignaling` is one implementation of the `SignalingTransport` contract. To
run without Supabase (your own WebSocket, an MQTT topic, even manual copy and paste), implement
the interface. Everything else in the SDK is transport-agnostic.

The operator is always the **answerer**: the robot offers, the client answers.

::: code-group

```python [Python]
from nori_sdk.signaling import SignalingHandlers, SignalingTransport

class MySignaling(SignalingTransport):
    async def connect(self, handlers: SignalingHandlers) -> None:
        # wire your transport to handlers.on_sdp, on_ice, on_robot_here, on_open
        ...

    def send_ready(self, turn=None, grant=None) -> None: ...   # announce 'ready'
    def send_sdp(self, payload) -> None: ...                   # our SDP answer
    def send_ice(self, payload) -> None: ...                   # a local ICE candidate
    def send_bye(self, session=None) -> None: ...              # best-effort; never raise
    async def close(self) -> None: ...                         # tear down; idempotent
```

```ts [TypeScript]
import type { SignalingTransport, SignalingHandlers } from "@nori/sdk";

class MySignaling implements SignalingTransport {
  async connect(h: SignalingHandlers) {
    // wire your transport to: h.onSdp, h.onIce, h.onRobotHere, h.onOpen
  }
  sendReady(p: { mac?: string }) {} // announce 'ready'
  sendSdp(p) {} // our SDP answer
  sendIce(p) {} // a local ICE candidate
  sendBye() {} // best-effort; never throw
  async close() {} // tear down; idempotent
}
```

:::

## The contract

The robot side exchanges the same named events:

| Event        | Direction      | Carries                                     |
| ------------ | -------------- | ------------------------------------------- |
| `ready`      | client → robot | The operator is present and wants an offer. |
| `robot_here` | robot → client | The robot joined or rejoined the room.      |
| `sdp`        | both           | The offer and the answer.                   |
| `ice`        | both           | ICE candidates.                             |
| `bye`        | client → robot | The operator is leaving.                    |

The payload shapes are exported by both SDKs (`SdpPayload`, `IcePayload`, and in TypeScript
`RobotHerePayload`).

Rules worth honouring:

- `connect()` returns once the handlers are wired, not once the room is open. Signal readiness
  through `on_open` / `onOpen`.
- `send_bye()` / `sendBye()` is best-effort and must **never raise**.
- `close()` must be **idempotent**.
- The Python client sends its ICE candidates inside the answer, so `send_ice()` is not called on
  the way out. Inbound candidates from the robot still arrive through `on_ice`.

The robot must be configured to use the same transport. That is a robot-side change:
[talk to us](/guide/getting-help) first.
