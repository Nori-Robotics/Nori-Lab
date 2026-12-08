# LiDAR and IMU

Robots that advertise the `sensor_streams` capability can deliver the filtered 2D LiDAR scan and
the body IMU. Both feeds are **off until you ask for them**.

::: code-group

```python [Python]
status = await robot.configure_sensor_streams(lidar_hz=5, imu_hz=20, lidar_max_points=360)
print(status.lidar_available, status.imu_available)

async for scan in robot.stream("lidar_scan"):
    print(scan.frame_id, scan.ranges_m)
```

```ts [TypeScript]
const teleop = new RemoteTeleop({
  /* ...options as usual... */
  onLidarScan: (scan) => console.log(scan.frameId, scan.rangesM),
  onImu: (imu) => console.log(imu.orientationXyzw, imu.angularVelocityRadS),
});

const status = await teleop.configureSensorStreams({
  lidarHz: 5,
  imuHz: 20,
  lidarMaxPoints: 360,
});
console.log(status.lidarAvailable, status.imuAvailable);
```

:::

|                  | Python                                 | TypeScript                               |
| ---------------- | -------------------------------------- | ---------------------------------------- |
| IMU samples      | `robot.stream("imu")`                  | `onImu`                                  |
| Latest values    | `robot.lidar_scan`, `robot.imu_sample` | `latestLidarScan()`, `latestImuSample()` |
| Current settings | `get_sensor_stream_status()`           | `getSensorStreamStatus()`                |

Set a rate to `0` to stop that feed. Settings you leave out keep their current value. The angle
of reading `i` is the scan's minimum angle plus `i` times its angle increment.

## Limits

| Setting      |    Range | Meaning                                               |
| ------------ | -------: | ----------------------------------------------------- |
| LiDAR rate   |  0–10 Hz | Upper bound; the sensor may publish more slowly.      |
| IMU rate     |  0–50 Hz | Upper bound; the sensor may publish more slowly.      |
| LiDAR points | 16–1,440 | Maximum readings in each delivered scan. Default 360. |

When a scan has more readings than the maximum, the robot takes every Nth one. The delivered
angle and time increments already account for that, and the scan records the original count.

A `null` / `None` range, intensity, IMU component or covariance stands for a non-finite reading.
It means unknown, never zero.

## When the robot does not answer

- **Python:** out-of-range rates raise `ValueError` before anything is sent. An unanswered
  request raises `RobotUnreachable`.
- **TypeScript:** the status resolves with `unreachable: true`, and every other field is the last
  value the robot reported. Check `unreachable` before trusting `lidarAvailable` or
  `imuAvailable`.

The same rule as [navigation](/sdk/navigation#unreachable-the-robot-did-not-answer).

::: warning For observation, not safety
These feeds share the data channel with control and telemetry. Keep rates and point counts only
as high as you need. They are for remote observation and application logic, not a replacement
for the robot's own collision and safety path. A fresh sample is the real liveness signal; the
`available` flags are a point-in-time check.
:::

## Develop without hardware

Both mocks advertise `sensor_streams` and produce deterministic synthetic scans and stationary
IMU samples at the rates you ask for.

::: warning Verification status
Through the Python client, the LiDAR and IMU streams have not yet been verified on hardware.
:::
