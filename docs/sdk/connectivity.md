# Connectivity: LAN, STUN, TURN

How the connection is established, and what each situation needs. This applies to both clients.

| Situation             | What happens                                                                                                                      | What you configure |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Same LAN as the robot | Peers connect directly over local addresses.                                                                                      | Nothing            |
| Over the internet     | The default public STUN server lets both peers find each other and connect **directly**. No traffic passes through a third party. | Nothing            |
| Strict network        | A direct connection is impossible, so traffic needs a **TURN relay**.                                                             | TURN credentials   |

Strict networks include corporate and university firewalls, hotel or co-working Wi-Fi, CGNAT
mobile carriers and VPNs. The symptom is a session **stuck at `connecting` that never reaches
`connected`**. Nothing is wrong with your code.

Setting up a session needs the internet even on the same LAN: with the reference Supabase
transport, both the robot and your client must reach the signaling service. To run with no internet at all on an A3, use
the [direct control interface](/a3/dev-interface).

## VPNs and overlay networks on your machine

If your machine runs a VPN or overlay network (Tailscale, WireGuard, a corporate VPN),
**disable it, or exclude its interface, while driving robots.** The connection can pick the
tunnel path even when you and the robot share a LAN, and the tunnel's small MTU silently drops
the protocol's larger messages.

The symptom is easy to misread as an SDK bug: the session **connects and shows video, but the
handshake never completes**. No robot descriptor arrives, telemetry is absent or sparse, and
commands appear ignored.

Neither SDK reports a tunnel path as `lan`, so the robot keeps the more forgiving WAN watchdog
profile. They cannot re-route the connection for you.

## TURN credentials are minted per session

The Nori backend mints short-lived relay credentials for a signed-in operator:

```
GET /api/v1/turn/credentials     (Authorization: Bearer <your Supabase JWT>)
  -> { urls, username, credential, ttl }
```

Fetch them at session start and pass them through:

::: code-group

```python [Python]
robot = RemoteTeleop(
    signaling,
    turn_urls=creds["urls"],
    turn_user=creds["username"],
    turn_credential=creds["credential"],
)
```

```ts [TypeScript]
const teleop = new RemoteTeleop({
  /* ...options as usual... */
  turnUrls: creds.urls,
  turnUser: creds.username,
  turnCred: creds.credential,
  forceRelay: false, // true forces ALL traffic through the relay
});
```

:::

The Nori app does this for you on every connect. The endpoint needs a provisioned-customer JWT
and returns 401 anonymously, so an anonymous session in an open dev room stays on STUN.

`forceRelay: true` (TypeScript only) is for _verifying_ that the TURN path works. Do not leave it
on.

::: warning A hand-typed static TURN credential will be rejected
Credentials are time-bound and derived from a shared secret. A fixed username and password will
not authenticate. Fetch them per session.
:::

::: tip Privacy
A relay never sees your media in the clear. WebRTC is encrypted end to end; a TURN server only
observes IP addresses and traffic volume.
:::

## Camera frames as data

- **Python:** `frames()` yields decoded frames and `snapshot_raw()` returns a full-resolution
  JPEG from one camera. See [Video](/sdk/video).
- **A3 on your LAN:** each camera is its own ROS 2 topic. See the
  [direct control interface](/a3/dev-interface#cameras).
- **L2 on your LAN:** multi-camera robots publish raw per-camera MJPEG frames over ZeroMQ.
  [Ask us](/guide/getting-help) for the port scheme and a short reference client.

## Debugging a connection

Symptom-first checklist: [Connection troubleshooting](/guide/remote#connection-trouble).
