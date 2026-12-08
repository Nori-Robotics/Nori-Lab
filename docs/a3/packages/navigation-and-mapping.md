# Navigation

Mapping a space and driving the base around it.

## Exploration and mapping {#nori_explore}

`nori_explore` — Autonomous exploration that builds a 2D map of a new space. This may be started from the voice agent.

The 2D lidar helps build this map, which thereafter the robot uses to navigate. Because the lidar is elevated around 10 inches (25cm) off the ground, obstacles and drop-offs below this are not detectable by lidar alone. If you are aware of small curbs and stairs within your space, you should use slow mode.

Two modes:

- Fast mode: only lidar is used, suitable for spaces without curbs or drop-offs
- Slow mode: lidar and overhead camera is used to detect all obstacles and drop-offs with estimated metric depth

If you have stairs in your space, mapping should be supervised to ensure the robot stops safely before any drops.

During exploration, and at any other time, the robot can be asked to save a named waypoint of its current location. It will attempt to locate itself on the map, and save the position and orientation of that particular waypoint.

## The Map

The resulting latest map will be saved (older ones overridden) and you can open and view this in the Nori Lab app (requires version 0.1.7 or higher) after connecting to the robot in a regular session.

There you will be able to see and edit all of your waypoints, including renaming, deleting, or rotating them.

Note that the robot does not appear on the map until you begin navigation with it, by selecting a point on the map and sending it there. Upon sending the drive command, the robot will start up navigation, which typically takes around 30s. Once started, navigation will stay on for the next 5 minutes, meaning that subsequent commands will happen with far less delay.

## Navigation {#nori_navigation}

To navigate to a saved waypoint, you may ask the voice agent to go to it by name. You may also drive the robot to waypoints through the app.

Common failure cases here can be saving a waypoint when too close to an obstacle, where the robot will refuse to save the waypoint for safety considerations. Otherwise, it may fail to find itself on the map, if your environment has changed drastically since the last map. This can be solved by creating a new map, or driving the robot out to a more open area where the map is more identifiable.
