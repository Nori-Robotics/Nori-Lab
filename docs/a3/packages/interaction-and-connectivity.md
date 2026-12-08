# Interaction

## Voice agent {#nori_agent}

The voice agent is always woken by wake word "Hey Nori" in English, after which a chime will play to indicate it has begun listening.

It will remember all context within one conversation, but if no response is given within 20s, the current conversation will end, and your latest context will be lost. For durable memories, tell the agent to remember something explicitly, like your name or the language you prefer.

The voice agent can perform navigation tasks to saved waypoints, start mapping, and also perform small simple base movements (eg "go forward 2 meters") which are fast, blind movements.

When asked to complete a more complex task, the voice agent will start a larger task loop, reporting its failure or success afterwards. Please note that currently available tasks show best success on simple pick and place tasks. Longer horizon tasks are still being developed.

The voice agent may also check for the general status and health of the robot and its on-board services.

## Face display {#nori_face_lvgl}

Nori comes with 4 skins, selectable at the bottom of Settings, each of which has unique expressions and interactions.

Custom skins may be supported in the future.

## Face settings

Central page for all robot related settings. The voice agent has access to these tools too.

<!--
## Gateway {#nori_gateway}
-->
