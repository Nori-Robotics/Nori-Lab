# Video

## What to expect from the feed

Read this before filing a video issue.

- **One H.264 track carries every camera**, tiled into a grid: typically 320×240 per tile at
  15 fps. There are no per-camera tracks. Both SDKs crop a tile out by camera **role**
  (`front`, `overhead`, `left_wrist`, `right_wrist`).
- **The ceiling is robot power, not the protocol.** The robot encodes in software, so resolution
  and frame rate are tuned to its power budget. Resolution cannot be changed live.
- **The robot announces the grid layout** after connect. Single-camera robots send no layout:
  the whole frame is the one camera.

## Python

Frames arrive as `av.VideoFrame` objects (the `webrtc` extra installs `av`).

```python
async for frame in robot.frames():
    image = frame.to_ndarray(format="rgb24")
    break

wrist = await robot.snapshot(role="left_wrist")    # one tile, as an RGB array
png = await robot.snapshot_png(role="overhead")    # PNG file bytes
jpeg = await robot.snapshot_raw("overhead")        # full-resolution JPEG from that camera
```

| Call                      | Returns                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frames()`                | An async iterator of decoded composite frames.                                                                                                                      |
| `snapshot(role=None)`     | One frame. With a role, that camera's tile as an RGB array.                                                                                                         |
| `snapshot_png(role=None)` | The same, as PNG bytes.                                                                                                                                             |
| `snapshot_raw(camera)`    | The camera's own newest JPEG at **full resolution**, sent over the control channel, not cropped from the composite. `snapshot_raw_frame()` adds capture timestamps. |
| `robot.camera_layout`     | The grid: `cols`, `rows`, `tiles`. `None` on a single-camera robot or before it arrives.                                                                            |
| `set_video_paused(True)`  | Stop the robot's encoder to save power. `False` resumes.                                                                                                            |
| `set_video_bitrate(kbps)` | Set the encoder bitrate. There is no adaptive loop in Python: quality stays where you put it.                                                                       |

`frames()` and `snapshot()` raise `TeleopError` when no video track arrives in time, and
`snapshot(role=...)` raises for a role the robot does not have. A session is healthy with video
down, so an unattended script gets an error instead of a hang.

::: warning Verification status
`frames(track_timeout=...)` has not been verified on hardware.
:::

## TypeScript

### Attach a sink

Attach the stream to a `<video>` element at construction (`videoEl`), or re-point it at any time:

```ts
teleop.setVideoEl(myVideoEl); // null to detach
teleop.setAudioEl(myAudioEl); // same for the robot's inbound audio
```

### Pause the encoder to save robot power

Detaching stops _rendering_, but the robot keeps encoding. Pause the encoder itself:

```ts
teleop.pauseVideo(); // the robot's encoder goes idle
teleop.resumeVideo(); // the robot forces a keyframe so video reappears at once
```

Both are safe to call before the channel is open; the state is applied on open. Pausing video
never affects jog or telemetry.

`setVideoQuality("low" | "normal")` changes **bitrate only**, and the adaptive loop overrides it
every second. `pauseVideo()` is the control that saves robot power.

### Still frames

```ts
const blob = await teleop.captureFrame(); // JPEG Blob, or null if no video is arriving
const still = await teleop.snapshot(); // resumes a paused encoder, grabs, pauses again

const wrist = await teleop.snapshot(500, "left_wrist"); // one tile, or null
const over = await teleop.captureFrame("image/jpeg", 0.7, "overhead");
```

::: warning Unknown role → `null`, never the full composite
If your caller labelled the frame, for example by telling a vision model "this is left_wrist", a
silent fallback would hand it a mislabelled image. On `null`, report the valid roles from
`cameraLayoutInfo()?.tiles`. Single-camera robots send no layout, so use the bare calls there.
:::

### Streams and per-camera views

```ts
const stream = teleop.videoStream(); // MediaStream | null until the track arrives
// Do NOT stop() its tracks: they belong to the peer connection.

teleop.cameraLayoutInfo(); // { cols, rows, tiles } | null (also: onCameraLayout)
const view = teleop.cameraView("left_wrist"); // CameraViewHandle | null
if (view) {
  myVideoEl.srcObject = view.stream;
  view.stop(); // later: ends the crop loop
}
```

`cameraView` returns `null` until both the track and the layout have arrived, or if the role is
not in the layout. Each live view runs a draw loop, so stop the views you are not showing.
`cameraTileRect(layout, role, w, h)` exposes the same crop maths.

### Adaptive bitrate

The SDK measures loss, round-trip time and delivered frame rate once a second and sends a bitrate
target to the robot. On a congested link the picture softens instead of freezing. Frame rate is
held at 15 fps; on a very constrained link the robot also halves the encode resolution and steps
back up as the link recovers. The current verdict is `TelemetryView.videoNet`.

::: warning Verification status
`setVideoEl` / `setAudioEl`, `pauseVideo` / `resumeVideo`, `captureFrame` / `snapshot` and
`videoStream` / `cameraView` are implemented but not verified against a real robot. The inbound
video feed itself is stable.
:::
