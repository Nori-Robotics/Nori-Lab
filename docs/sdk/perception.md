# Perception

Structured detections from the robot, separate from the video track: a list of labelled objects
a running program can react to.

::: warning Not available on hardware yet
Both SDKs implement this, but the robot-side detector does not exist yet. **On a real robot today
there is never a frame.** In TypeScript, `injectPerception()` feeds synthetic frames through the
same path so you can build against the real shape now.
:::

::: code-group

```python [Python]
world = robot.perceive()                 # Perception | None (None = no frame yet)
age = robot.perception_age               # seconds since the last frame, or None
if world and age is not None and age < 0.5:
    cup = next((o for o in world.objects if o.get("label") == "cup"), None)   # objects are dicts
```

```ts [TypeScript]
const world = teleop.perceive(); // PerceptionView | null (null = no frame yet)
const cup = world?.objects.find((o) => o.label === "cup");
if (cup?.xyz && (teleop.perceptionAgeMs() ?? Infinity) < 500) {
  // cup.xyz is [x, y, z] in robot-base metres; cup.bbox is normalized [x, y, w, h].
}
```

:::

Subscribe instead of polling with `robot.on("perception", cb)` or the `onPerception` option.

Position (`xyz`) and bounding box (`bbox`) are both optional: what is present depends on the
detector.

## Two kinds of "nothing"

- **An empty object list** is an explicit "nothing seen". The detector ran and found nothing.
- **No frame at all** (`None` / `null`) means the detector has not reported.

Always check the **age**. A dead detector leaves its last frame in the cache, and a stale frame
looks exactly like a fresh one.
