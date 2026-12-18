# Known issues

Internal. Not part of the published docs site (`docs/` is the VitePress site on
Vercel); keep robot serials and log evidence here, not there.

Each entry: what breaks, the evidence, where in the code, and the suggested fix.

---

## 1. Remote teleop retries forever with an expired session grant

**Status:** open, found 2026-12-10.
**Affects:** `lab.norirobotics.com/nori/remote` (and any client of
`RemoteTeleop` from `frontend/packages/nori-sdk`, synced to NoriSDK v1.2.0).

**Symptom.** The operator clicks Connect, the page sits on "waiting" / "robot
answered — opening the video link", then shows a connection error. No video, no
control. On the robot the gateway logs, every ~2 s:

```
ready refused (session grant): invalid grant: ExpiredSignatureError — no session started
```

**Evidence.** nori-a3-1018 on 2026-12-10 (robot clock NTP-synced, within 1 s of a
reference clock): 134 refusals 10:22:59–10:29:33 PST and 443 more 11:03–11:40, 0
grants accepted in those windows. The same robot on 2026-12-04 refused 151 in a
row (18:02:06–18:07:03) and then accepted a fresh grant 6 s later, so the robot's
verification is fine; the client was sending a stale token. Other robots accepted
grants normally the same day (1005: 6, 0003: 7).

**Cause.** Three things combine:

1. **The grant lives 120 s.** `Nori-Backend/src/routes/turn.py:37`
   `ROBOT_GRANT_TTL_S` (default 120; TURN credentials live 3600 s,
   `src/turn/credentials.py:31`). The page mints TURN credentials and the grant
   once per Connect click (`frontend/src/nori/TeleopSessionContext.tsx:303`
   `connect()`, fetch at `:355`).
2. **The SDK never refreshes it.** `sendReady()`
   (`frontend/packages/nori-sdk/src/teleop.ts:2669`) always re-sends the grant
   given at construction; its own comment (`:2684`) notes the refresh transport
   is "not built here yet". The retry loop re-sends `ready` every 2 s
   (`:2570`) with no limit, so about two minutes after Connect every retry is
   dead.
3. **The SDK ignores the robot's refusal.** `onNack` (`:2527`) treats any
   `unauthorized` nack as noise ("room-token auth retired … a stray or forged
   artifact", `:2552`) and keeps retrying. Since the grant check was added, the
   gateway uses exactly that reason for a rejected grant:
   `nack {reason: "unauthorized", detail: "invalid grant: ExpiredSignatureError"}`.
   So the operator is never told, and the robot logs a refusal every 2 s.

**Suggested fix.**

- In `onNack`, when `reason === "unauthorized"` and `detail` names the grant
  (`invalid grant…`, `ExpiredSignatureError`, `no session grant presented`),
  stop the retry loop and report a specific phase (e.g. `grant_expired`).
- Refresh the grant before it expires: have the page re-run `connect()` (or give
  `RemoteTeleop` a callback that re-mints from `/api/v1/turn/credentials`) when
  retrying more than ~100 s after the mint, or on a grant refusal. The DTLS cert
  can stay the same, so the new grant still binds to it.

---

## 2. After an ICE failure the SDK keeps retrying behind the error screen

**Status:** open, found 2026-12-10.

**Symptom.** The page shows "Couldn't open a video connection — Your robot
answered, but no network path could be opened between you…"
(`frontend/src/nori/remote/TeleopStatus.tsx:313`), but the SDK keeps asking the
robot for new sessions every 2 s.

**Evidence.** nori-a3-1018, 2026-12-10 10:44–11:40 PST: 31 sessions started, 0
connected, 30 ended `connection-state: failed`; the gateway restarted 31 times
(it exits after every session by design). The robot gathered host, srflx **and
relay** candidates each time (our TURN at 16.58.79.84 was reachable from it), so
the failing leg was the operator side. The retries also outlived the 120 s
grant and turned into issue 1's refusals.

**Cause.** On `pc.connectionState === "failed"`, `onconnectionstatechange` sets
phase `failed/ice_failed` (`teleop.ts:2780`) and then re-arms the 2 s retry loop
anyway (`:2787`), so each retry makes the robot start a fresh session and restart
its gateway (~20 s per cycle), adding load on the robot.

**Suggested fix.** After `ice_failed`, stop or back off the retry loop and let the
operator retry (ideally with Force relay, see 3), instead of looping behind an
error screen.

---

## 3. The ICE-failure message doesn't mention Force relay

**Status:** open, found 2026-12-10.

The error copy suggests another network or a phone hotspot. The page already has a
**Force relay** setting (`settings.forceRelay` → `iceTransportPolicy: "relay"`,
`TeleopSessionContext.tsx:390`), which is the first thing to try when the robot is
on a cellular or CGNAT network (as 1018 was on T-Mobile) or the operator's network
blocks direct paths. Suggest adding it to the `ice_failed` message, or retrying
once with relay forced automatically.

**Workaround for operators today:** turn on Force relay, click Connect once, and if
it hasn't connected within about a minute reload the page and click again (rather
than leaving it to retry with an expiring grant).
