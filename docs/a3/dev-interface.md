# Direct control interface

::: warning In progress page
Information below is subject to change. If you have questions, [get in touch](/guide/getting-help).
:::

The A3 runs ROS 2 Jazzy. When its ROS 2 graph is open to your network, a computer on the same
network can read every sensor topic and command the arms, grippers, lift and base directly, with
no SDK, no Nori account and no internet connection.

This page is the reference for that interface: how to reach the graph, the topics and services,
their rates and QoS, how arming works, and which safety checks stay in place.

Read [Safety envelope](#safety) before commanding motion. The interface is a **ladder**: each rung
down trades a safety net for latency and control. You choose the rung, and the responsibility
moves with you.

## What needs developer mode, and what does not {#access}

There are two ways to reach this interface, and they do not give you the same thing.

- **LAN access open, on a standard robot.** A setting on the face, reversible in one tap. Your
  computer joins the robot's ROS 2 graph over the network. You keep the Nori app, the SDK, remote
  teleoperation and software updates. You get no shell on the robot.
- **[Developer mode](/a3/developer-mode).** A one-way conversion of the unit. You get everything
  LAN access gives you, plus SSH, root and the on-robot source. You lose the Nori app, the SDK
  connection, remote teleoperation and updates.

Sections of this page are marked <Badge type="tip" text="Works with LAN access open" /> or <Badge type="warning" text="Developer mode only" />.

### Works on any robot with LAN access open {#without-dev-mode}

No conversion needed. From your own computer you can:

- **Read every sensor topic**: joint states, IMU, battery, lidar and servo temperatures
  ([Sensors and telemetry](#sensors)).
- **Receive each camera's own video** at full capture resolution ([Cameras](#cameras)).
- **Jog the arms and move the grippers through the arbiter** ([rung A](#rung-a)), claiming as one
  of the client ids the robot already accepts.
- **Drive the base** by publishing to a velocity input ([Base, lift and gripper](#base-lift-gripper)).
- **Move the lift** by publishing a trajectory to its controller.
- **Switch camera exposure** between auto and manual, from the face.

### Needs developer mode {#dev-mode-only}

These all need a shell on the robot, which only a developer unit has:

- **Commanding MoveIt Servo directly** ([rung B](#rung-b)) **or sending trajectories straight to
  the arm controllers** ([rung C](#rung-c)). On a standard robot the arbiter owns Servo and keeps
  the arms torque-free unless a client holds a claim, and you cannot stop or reconfigure it.
- **Raw serial control of the servos**, with no ROS in the loop ([rung D](#rung-d)).
- **Starting, stopping or relaunching the motion stack** yourself.
- **Adding your own arbiter client id** or your own base velocity input.
- **Changing camera resolution, frame rate or V4L2 controls**, or opening a camera device from
  your own code.
- **Reading, changing and rebuilding the on-robot software** ([Building against the platform](#building)).

### At a glance {#at-a-glance}

|                                                      | LAN access open              | Developer mode            |
| ---------------------------------------------------- | ---------------------------- | ------------------------- |
| How you get it                                       | A setting on the face        | A one-way conversion      |
| Reversible                                           | Yes, one tap and a restart   | No                        |
| Read sensors and cameras                             | Yes                          | Yes                       |
| Arms and grippers through the arbiter (rung A)       | Yes, as `leader` or `policy` | Yes, under any id you add |
| Base and lift                                        | Yes                          | Yes                       |
| Direct Servo or arm controller commands (rungs B, C) | No                           | Yes                       |
| Raw serial (rung D)                                  | No                           | Yes                       |
| SSH, root and the on-robot source                    | No                           | Yes                       |
| Nori app, SDK and remote teleoperation               | Keep working                 | Off                       |
| Software updates from Nori                           | Yes                          | No                        |

## Opening LAN access {#lan-access}

<Badge type="tip" text="Works with LAN access open" />

By default the robot's ROS 2 traffic stays on the robot itself. To open it:

1. On the face, open **Settings** and find the **LAN access** line in the Wi-Fi section.
2. Tap **Open to LAN**. A confirmation page lists what becomes reachable; confirm with
   **Yes, open to LAN**.
3. **Restart the robot.** The robot's ROS 2 processes read this setting when they start.

A **LAN OPEN** warning badge stays on the face for as long as the mode is open. To switch back,
tap **Local only** in the same place, then restart.

The mode can only be changed at the robot. Nothing in the app, the SDK or the network can open it
remotely.

::: warning Verification status
Direct ROS 2 control with LAN access open is exercised on developer units. On a standard robot the
same motion stack runs, but the Nori gateway is also running and claims the arms during app and SDK
sessions. Treat arm control on a standard robot as less tested than on a developer unit, and keep
the physical E-stop within reach.
:::

## What your computer needs {#client}

- **ROS 2 Jazzy** with the default Fast DDS middleware (`rmw_fastrtps_cpp`). The robot uses UDP
  only, with no shared-memory transport.
- **The robot's `ROS_DOMAIN_ID`.** Each robot is assigned its own. Find it in the face settings,
  on the **LAN access** line, or [search for it](#find-domain) from 1 to 101. Export the same
  value on your computer before running any `ros2` command.
- **The `nori_interfaces` message package**, if you use the arbiter (rung A). See
  [Arbiter message definitions](#arbiter-types).

```bash
export ROS_DOMAIN_ID=<the robot's domain id>
ros2 topic list            # the robot's topics should appear within a few seconds
ros2 topic hz /joint_states
```

### Searching for the domain id {#find-domain}

If the face does not show it, try each id until the robot's topics appear. With LAN access open
and the robot restarted:

```bash
for id in $(seq 1 101); do
  if ROS_DOMAIN_ID=$id ros2 topic list --no-daemon 2>/dev/null | grep -q /joint_states; then
    echo "robot is on ROS_DOMAIN_ID=$id"; break
  fi
done
```

Each id takes a few seconds, so a full sweep can take several minutes.

## What the network needs {#network}

ROS 2 traffic goes directly between your computer and the robot. There is no server in between, so
the network has to let the two devices reach each other:

- **Same subnet.** A computer on a different VLAN, or behind a second router, will not discover
  the robot.
- **Multicast UDP allowed.** Discovery uses it. If your network blocks multicast but allows direct
  traffic, set `ROS_STATIC_PEERS=<robot ip>` on your computer to discover the robot directly.
- **Device-to-device traffic allowed.** Guest and venue Wi-Fi often turns on client isolation,
  which blocks all traffic between devices. Nothing on the ROS 2 side works around that.

For a demo or a venue, bring your own router and put the robot and your computer on it. That also
removes any dependence on the venue's internet connection.

## Trust boundary {#trust}

**The open graph is unauthenticated.** Any device on the same network with the same
`ROS_DOMAIN_ID` can read every topic, including cameras and the microphone, and publish every
command, including arm and base motion. Only open it on a network you control.

## The control ladder {#ladder}

| Rung         | Path                                 | You bypass                                  | Available with                     |
| ------------ | ------------------------------------ | ------------------------------------------- | ---------------------------------- |
| [A](#rung-a) | Arbiter → MoveIt Servo (joint jog)   | nothing                                     | LAN access open, or developer mode |
| [B](#rung-b) | Direct to MoveIt Servo               | the arbiter                                 | developer mode only                |
| [C](#rung-c) | Direct trajectory to the controllers | Servo (IK, collision, singularity handling) | developer mode only for the arms   |
| [D](#rung-d) | Raw serial                           | `ros2_control` entirely                     | developer mode only                |

Rung A is the default: several clients, one owner at a time. Rung B suits Cartesian or joint
teleoperation with a single owner. Rung C is for your own planner or IK. Rung D is for a
maximum-rate custom loop with no ROS.

Timing is the same across rungs A to C. The controller manager runs at **50 Hz (20 ms)**. MoveIt
Servo streams at 50 Hz with a **0.10 s incoming-command timeout**: a command stream that goes
stale for 100 ms stops motion.

## Activation and arming {#arming}

The motion stack starts at boot, but nothing holds torque until something asks for it.

- The arm and base buses come up **inactive and torque-free**. Activation is guarded: it refuses
  while any joint is outside its calibrated range, and retries until every joint is back in
  bounds.
- **Claiming an arm through the arbiter, or publishing nonzero base motion, runs the guarded
  activation** and arms that hardware.
- When no client owns an arm and no fresh nonzero base command is arriving, a
  **15 second grace period** starts. After it, the arm and base buses return to torque-free. The
  next claim or base command activates them again.

In practice: with the arbiter running, commands sent straight to Servo or to the controllers
(rungs B and C) have no effect on arms that are inactive. On a standard robot, go through the
arbiter.

### Bringing the stack up yourself {#own-bringup}

<Badge type="warning" text="Developer mode only" />

To use rungs B and C on the arms, launch the full arm, base and lift stack for direct control:

```bash
ros2 launch nori_moveit_config arms_moveit.launch.py \
  full_robot:=true managed_activation:=true use_servo:=true
```

`nori_bringup robot.launch.py` is not the one to use for arm control. It brings the arms up
passive (torque off) for driving the base.

You can also stop the stack entirely, for example to free the serial buses for rung D:

```bash
sudo systemctl disable --now nori-motion nori-cameras nori-arbiter nori-supervisor
# start again on demand: sudo systemctl start nori-motion nori-cameras
```

## Rung A: arbiter and Servo {#rung-a}

<Badge type="tip" text="Works with LAN access open" />

The arbiter grants one owner per resource and forwards only the owner's command stream.

```
service  /arbiter/claim      nori_interfaces/srv/Claim
service  /arbiter/release    nori_interfaces/srv/Release
topic    /arbiter/ownership  nori_interfaces/msg/Ownership    (latched)

input    /arbiter/<resource>/jog/<client_id>      control_msgs/msg/JointJog
input    /arbiter/<resource>/gripper/<client_id>  trajectory_msgs/msg/JointTrajectory
```

Resources are `left_arm` and `right_arm`. Owning an arm means the whole arm: its jog stream and
its gripper. There is no separate gripper resource.

**`<client_id>` must be one the arbiter already knows.** The arbiter only creates input topics for
a fixed list of client ids, and refuses a claim from any other. The shipped list is:

| Client id | Normally used by                                                                  |
| --------- | --------------------------------------------------------------------------------- |
| `leader`  | a leader-arm teleoperation station on the LAN                                     |
| `gateway` | the Nori gateway (app and SDK sessions). Do not use this one on a standard robot. |
| `policy`  | the on-robot policy bridge                                                        |

On a standard robot, claim as `leader` or `policy`, whichever is not in use on your robot. A
refused claim returns `granted: false` with a `reason` naming the accepted ids.

**Developer mode only:** add your own id to the `clients` parameter in `nori-arbiter.service` and
restart that service.

1. Call `/arbiter/claim` with the resource, your client id and a priority. A claim is granted if
   the resource is unowned, or if your priority is strictly higher than the current owner's. It is
   refused, with a `reason`, while a servo is over temperature, while the motion stack is
   recovering from a fault, or after a failed activation.
2. On a grant, the arbiter activates the arm, puts Servo into joint-jog mode and unpauses it.
3. Publish `JointJog` messages to your input topic. Start within **5 seconds** of the grant, then
   keep the stream alive: the arbiter drops an owner whose jog stream is silent for **1 second**.
   Gripper messages do not count towards this.
4. Call `/arbiter/release` when you are done. The arbiter pauses Servo and starts the idle grace
   period.

Watch `/arbiter/ownership` and claim again if another client preempts you.

Two details that commonly cause a silent failure:

- **The arbiter's inputs are best-effort.** Your publisher's QoS must be best-effort too, or it
  will not connect.
- **Claims are not authenticated.** Any device on the network can claim any priority and preempt
  you. On a standard robot, the Nori gateway also claims through the arbiter, as `gateway`, during
  app and SDK sessions.

### Arbiter message definitions {#arbiter-types}

Your computer needs the `nori_interfaces` package to call the arbiter. Create a package named
`nori_interfaces` containing these four definitions. The package name, file names, field names and
field types must match exactly. On a developer unit you can instead copy
`~/nori_ws/src/nori_interfaces` to your computer and build it in your own workspace.

`srv/Claim.srv`

```
string resource
string client_id
int32 priority
---
bool granted
string reason        # if denied: the current owner and its priority; otherwise ""
```

`srv/Release.srv` (releasing a resource you do not own succeeds and does nothing)

```
string resource
string client_id
---
bool released
string reason
```

`msg/Ownership.msg`

```
builtin_interfaces/Time stamp
Grant[] grants
```

`msg/Grant.msg`

```
string resource      # "left_arm" or "right_arm"
string owner         # the owning client_id, "" if unowned
int32 priority       # the owner's priority, -1 if unowned
```

## Rung B: direct to MoveIt Servo {#rung-b}

<Badge type="warning" text="Developer mode only" />

This rung needs the stack [brought up for direct control](#own-bringup), without the arbiter
owning Servo.

Each arm has its own Servo node (`<side>` is `left` or `right`) with three command inputs:

```
/<side>_servo/delta_joint_cmds   control_msgs/msg/JointJog        joint space
/<side>_servo/delta_twist_cmds   geometry_msgs/msg/TwistStamped   Cartesian
/<side>_servo/pose_target_cmds   pose target

services: /<side>_servo/switch_command_type, /<side>_servo/pause_servo
```

Commands are in `speed_units`. Publish at about 50 Hz and keep the stream fresh (0.10 s timeout).
Servo's output is a `JointTrajectory` to `/<side>_arm_controller/joint_trajectory`.

You keep IK, collision checking and singularity deceleration. Servo also runs an
acceleration-limited smoothing filter on its output, at this rung and at rung A. You lose
arbitration, so you own
`switch_command_type` and `pause_servo`, and you must not publish alongside another client.

Servo controls the **7 rotary arm joints only**. The gripper is separate
([below](#base-lift-gripper)) and IK cannot open or close it.

## Rung C: direct trajectory to the controllers {#rung-c}

<Badge type="warning" text="Developer mode only" />

For the arms and grippers this rung needs the stack [brought up for direct control](#own-bringup).
The lift controller is the exception: it accepts trajectories on a standard robot too
([below](#base-lift-gripper)).

Publish `trajectory_msgs/msg/JointTrajectory` straight to a controller:

```
/<side>_arm_controller/joint_trajectory
/<side>_gripper_controller/joint_trajectory
/central_lift_controller/joint_trajectory
```

These are `JointTrajectoryController`s running at 50 Hz.

- **Position only.** The arm and gripper controllers accept position commands. A trajectory point
  that carries velocities is rejected.
- **No collision or singularity checking.** Those are yours to own at this rung.
- **Calibrated soft limits still apply.** The driver clamps every command to the joint's
  calibrated range.

This is the rung for streaming your own smoothed joint targets, because Servo's smoothing filter
is not in the path. Two things still shape the motion. The trajectory controller interpolates
between the points you send. And the driver sends every position command with a per-joint speed
limit and acceleration setting, which the servo applies itself.

## Rung D: raw serial, no ROS {#rung-d}

<Badge type="warning" text="Developer mode only" />

The workspace includes a complete client for the servo bus
(`tools/pilot/nori_pilot/sts.py`) and for the lift microcontroller
(`src/nori_pico/scripts/nori_pico_protocol.py`).

The servo bus runs at 1 Mbaud. The serial port is opened exclusively, so this rung **cannot run
while the motion stack is up**. Stop it first (see [Activation and arming](#arming)).

This is the lowest-latency path and the one with the fewest guarantees. It bypasses the arbiter,
Servo, the soft-limit clamp, the thermal monitor and the supervisor.

## Base, lift and gripper {#base-lift-gripper}

<Badge type="tip" text="Works with LAN access open" />

**Base.** Publish `geometry_msgs/msg/TwistStamped` to one of the prioritized velocity inputs. The
highest-priority input with fresh messages drives the base. An input goes stale after 0.25 s
(0.5 s for navigation).

| Input                 | Priority                          |
| --------------------- | --------------------------------- |
| `/cmd_vel/joy`        | 100                               |
| `/cmd_vel/keyboard`   | 90                                |
| `/cmd_vel/gateway`    | 80 (used by the Nori app and SDK) |
| `/cmd_vel/retrace`    | 60                                |
| `/cmd_vel/navigation` | 50                                |
| `/cmd_vel/policy`     | 20                                |

The software E-stop locks out every input. On a standard robot, publish to an input that nothing
else on your robot is using.

**Developer mode only:** add your own input in `config/twist_mux.yaml`.

**Lift.** Publish a `JointTrajectory` to `/central_lift_controller/joint_trajectory` for the joint
`lift_extension_joint`. The commandable range is 0 to 0.70 m, which stops 2 cm short of the top of the 0.72 m stroke. The controller needs fresh lift feedback on
`/joint_states`.

**Grippers.** Each gripper is a one-joint group. On a standard robot, publish a `JointTrajectory`
to `/arbiter/<side>_arm/gripper/<client_id>` while you own that arm through the arbiter.

**Developer mode only:** publish straight to `/<side>_gripper_controller/joint_trajectory`.

## Sensors and telemetry {#sensors}

<Badge type="tip" text="Works with LAN access open" />

| Topic                                 | Type                                  | Notes                                                                      |
| ------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------- |
| `/joint_states`                       | `sensor_msgs/msg/JointState`          | 50 Hz                                                                      |
| `/imu/data`                           | `sensor_msgs/msg/Imu`                 | frame `imu_link`, best-effort QoS                                          |
| `/battery_state`                      | `sensor_msgs/msg/BatteryState`        | voltage and an estimated percentage; no current reading. Best-effort QoS   |
| `/diagnostics`                        | `diagnostic_msgs/msg/DiagnosticArray` | servo temperatures, about 1 Hz per bus                                     |
| `/scan`                               | `sensor_msgs/msg/LaserScan`           | 2D lidar with the rear sector, where the robot's own body is, filtered out |
| `/camera/<role>/image_raw/compressed` | `sensor_msgs/msg/CompressedImage`     | native MJPEG                                                               |
| `/camera/<role>/camera_info`          | `sensor_msgs/msg/CameraInfo`          |                                                                            |

`<role>` is `front`, `overhead`, `left_wrist` or `right_wrist`.

### Cameras {#cameras}

Camera QoS is best-effort, keep-last, depth 1. Subscribe to the **compressed** topics and decode
on your computer. Decoded raw images are about 83 MB/s per camera at 720p30, which is too much for
a wireless network.

Unlike the app's video feed, which is [one low-resolution composite](/a3/packages/sensors#video-quality),
these topics carry each camera's own frames at its capture resolution.

On any robot, the camera settings on the face switch exposure between auto and manual for all
cameras.

**Developer mode only:** the full camera settings live in `~/.config/nori/cameras.yaml`: device,
resolution, frame rate, calibration file and `v4l2_controls`. `v4l2_controls` takes the camera's
own V4L2 control names, so it is where exposure, and white balance on cameras that expose it, can
be fixed. A camera device can only be opened by one program, so either the camera node publishes
the topics or your own code opens `/dev/video*`. Stop `nori-cameras` to take the device yourself.

### Servo temperatures in `/diagnostics` {#diagnostics}

Every key that does **not** start with `_` is a joint name, and its value is that servo's
temperature in whole °C. Keys starting with `_` are metadata (for example `_stale` and
`_thermal_lockout`). Filter on the `_` prefix rather than on a fixed list of names.

## Timing and QoS summary {#timing}

- Control period: **50 Hz / 20 ms**.
- Servo: publishes at 50 Hz and stops on a command stream stale for **0.10 s**.
- Base: input timeout **0.25 s**.
- Arbiter: first message within **5 s** of a grant, then no gap longer than **1 s**.
- Idle disarm: **15 s** with no owner and no base motion.
- Arbiter and Servo command inputs are **best-effort**. Match it or your publisher will not
  connect.
- Arm and gripper controllers accept **position only**.

## Safety envelope {#safety}

These are enforced inside the `ros2_control` driver. They cannot be bypassed from ROS, and they
protect rungs A, B and C:

- **Thermal.** A warning at 58 °C. Two consecutive readings of 60 °C on the same joint cut torque
  to the **whole bus**, ramping the torque limit down over about 400 ms first. Re-arming needs
  every servo on that bus at or below 53 °C and a deactivate and activate cycle.
- **Calibrated soft limits.** Commands are clamped to each joint's calibrated range, and
  activation is refused while a joint is outside it.
- **Command watchdogs.** Servo 0.10 s, base 0.25 s.

**Rung D removes all of the above** except one: each servo's own 60 °C over-temperature limit,
which is stored in the servo and holds under raw serial control. At rung D the motor still
protects itself from overheating, and nothing else protects it for you.

A physical E-stop is the backstop for every rung. Keep it within reach whenever your own code is
commanding motion.

## Building against the platform {#building}

<Badge type="warning" text="Developer mode only" />

The whole stack is in `~/nori_ws`, built in place: hardware drivers, robot
description, interfaces, safety, the arbiter and the services above. Change it, or build your own
workspace on top of it:

```bash
source ~/nori_ws/install/setup.bash
# then build and source your own workspace on top
```

To rebuild `~/nori_ws` itself, follow **Building** in its `README.md`. Nothing updates this
workspace for you, and your changes are never overwritten.
