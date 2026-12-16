<script setup>
import CalibrationPreview from "./CalibrationPreview.vue";
</script>

# Calibration

## Cameras

Calibrate the A3’s **front** or **overhead** camera with a [phone checkerboard](#option-1-use-a-phone) or a [printed checkerboard](#option-2-print-a-checkerboard). Both use the same touchscreen workflow. The target preparation, dimensions, and how you hold it differ. Have a millimetre ruler ready.

### Prepare your target

#### Phone {#option-1-use-a-phone}

1. Open the [mobile checkerboard](https://lab.norirobotics.com/nori/calibration-target), or choose **Calibration Tools** in the Nori Lab mobile menu.
2. Turn the phone to landscape and keep browser zoom at its normal setting. Adjust the horizontal ruler line to **40 mm**, then verify the vertical line also measures **40 mm**.
3. Choose **Front** or **Overhead**, pick a square size, and tap **Show checkerboard**. Note the exact values for that display. Keep the same pattern, orientation, and zoom throughout capture. If the dimensions change, start a new run with the new values.

Glare and small hand movements can make a phone target difficult to capture. It can take several attempts to pass the robot’s checks. For interruptions and saving the target details, see the [mobile target reference](/mobile-camera-target).

#### Printed sheet {#option-2-print-a-checkerboard}

1. [Download the printable checkerboard (PDF)](/calibration/nori-camera-calibration-printable-target.pdf). Print one page per sheet on **matte US Letter paper**, at **Actual size (100%)**. Turn off **Fit to page** and **Shrink to fit**.
2. Measure the printed grid. It must be **130 mm wide × 60 mm tall**. If either dimension is off, check the print settings and reprint.
3. Tape or paste the whole sheet onto a flat, rigid backing. Smooth out wrinkles and leave at least **10 mm of clear white margin** around the grid.

Matte paper reduces glare and can make the checkerboard corners easier for the camera to detect, especially in bright lighting.

### Select the camera and enter the target values

On Nori’s touchscreen, open **Settings → Calibration → Cameras** and choose **Front camera** or **Overhead camera**. Select a screen illustration to enlarge it on this page. The dimensions shown in the phone illustrations are examples.

<div class="calibration-previews">
<CalibrationPreview src="/calibration/screen-settings.webp" alt="Settings screen with the Cameras button in the Calibration row.">In Settings, scroll to the Calibration row and tap <strong>Cameras</strong>.</CalibrationPreview>
<CalibrationPreview src="/calibration/screen-choose.webp" alt="Choose a camera screen with Front camera and Overhead camera options.">Tap <strong>Front camera</strong> or <strong>Overhead camera</strong> to start calibration for that camera.</CalibrationPreview>
</div>

Enter the inner-corner columns, then rows, then the square edge in metres.

| Field                                    | Phone checkerboard                                       | Printed PDF target                                                                             |
| ---------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Inner-corner columns and rows (`--size`) | First and second numbers from the displayed `--size`     | **12** columns, then **5** rows                                                                |
| Square edge (`--square`)                 | Exact displayed `--square` value in metres               | **`0.010`** metres                                                                             |
| Ruler confirmation                       | Confirm after checking both **40 mm** lines on the phone | The touchscreen may mention a phone. Confirm after measuring the **130 × 60 mm** printed grid. |

Tap **Review values**, compare them with your target, then tap **Use this target**.

<div class="calibration-previews">
<CalibrationPreview src="/calibration/screen-entry.webp" alt="Target setup screen with the numeric keypad and the inner-corner columns field.">Use the keypad to enter columns first, then rows, then the square edge in metres.</CalibrationPreview>
<CalibrationPreview src="/calibration/screen-confirm.webp" alt="Target review screen showing the entered dimensions and the Use this target button.">Check all three values against your target. Tap <strong>Use this target</strong> when they match.</CalibrationPreview>
</div>

### Capture in Live view {#capture-on-the-robot-touchscreen}

1. Turn on **Live view** to see the mirrored camera preview.
2. Face the pattern toward the selected lens. For the **front camera**, hold it in front of the lens. For the **overhead camera**, angle it upward. Keep the full checkerboard and white margin in view. With a **phone**, keep the screen awake and adjust your angle or lighting to avoid glare. With a **printed target**, keep the sheet flat and your fingers clear of the grid and margin.

   <div class="calibration-previews">
   <CalibrationPreview src="/calibration/screen-live-phone.webp" alt="Mirrored Live view showing a phone with the full checkerboard visible."><strong>Phone.</strong> Keep the screen awake and tilt it to reduce glare. Check that every corner and the white border are visible.</CalibrationPreview>
   <CalibrationPreview src="/calibration/screen-live-print.webp" alt="Mirrored Live view showing the full printed checkerboard sheet with 12 by 5 inner corners."><strong>Printed target.</strong> Hold the sheet flat and keep your fingers outside the checkerboard and its white margin.</CalibrationPreview>
   </div>

#### Follow the capture prompts

Read the large instruction on the left of the touchscreen first. The preview on the right is mirrored, so use the directions as they appear on that screen. Keep Nori stationary and move only the checkerboard.

| Prompt                                      | What to do                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Move LEFT / RIGHT / UP / DOWN**           | Slide the whole target in the direction shown. The **yellow dot** marks the center of the board as the camera sees it. The arrow points toward the **green box**, which suggests a useful position for the next view. If **Hold still** appears before the dot reaches the box, stop there. |
| **LEFT / RIGHT / TOP / BOTTOM side closer** | Find the named edge in the mirrored preview. Tilt that edge slightly toward the lens while keeping the whole grid and white margin visible. For **TOP side closer**, tip the edge you see at the top toward the camera. With Live view off, the diagram highlights the edge in green.       |
| **Move CLOSER / FARTHER away**              | Move the whole target slowly toward or away from the lens. Move closer if the squares look too small to resolve. Move farther back if the board or its white margin gets cut off.                                                                                                           |
| **Hold still**                              | Stop moving and wait for the blue **Preparing next view** bar to fill. Nori takes the image automatically. **View saved** confirms the capture. **Overall capture** tracks the full session.                                                                                                |

<div class="calibration-previews">
<CalibrationPreview src="/calibration/guidance-position.png" alt="Position diagram with a yellow dot and a left-pointing arrow toward a green box."><strong>Position.</strong> Move the yellow dot toward the green box, then hold still as soon as prompted.</CalibrationPreview>
<CalibrationPreview src="/calibration/guidance-tilt.png" alt="Tilt diagram with the left edge of the checkerboard highlighted in green."><strong>Tilt.</strong> With Live view off, the green edge shows which side of the board to bring closer to the lens.</CalibrationPreview>
</div>

#### Tips for a smoother capture

- Move in small increments and follow one prompt at a time. The green box may disappear during tilt, distance, or hold-still prompts. Follow the instruction on the left.
- If the dot disappears or Nori asks for the whole checkerboard, bring the target near the center of the preview, face it toward the lens, and make sure the entire white border is visible. Reduce reflections or shadows if the camera still can’t see the corners.
- Hold the target with both hands at the edges and brace your elbows if you can. If the blue bar resets, steady the target and let it fill again.
- If **Overall capture** stalls, wait for the next prompt or make a small change in position, angle, or distance. Nori looks for distinct views, so repeating the same pose may leave the count unchanged.

### Check and apply

#### Read the results

After capture, Nori saves a calibration for review. On **Calibration results**, check all three error values and **Image geometry** before applying it.

The three error values show how far the model’s predicted checkerboard corners are from the detected corners, in pixels. They use root mean square (RMS), which gives larger errors more weight. Lower is better.

| Result               | What it measures                                                                       | Default passing value |
| -------------------- | -------------------------------------------------------------------------------------- | --------------------- |
| **Fitting error**    | Error across the images used to fit the correction                                     | **0.80 px or less**   |
| **Check error**      | Error across separate images that were held back from fitting                          | **1.20 px or less**   |
| **Worst saved view** | The highest RMS error in any one fitting or check image                                | **2.00 px or less**   |
| **Image geometry**   | Whether the correction behaves consistently across the frame, including near the edges | **Passed**            |

All three numerical limits must pass. Green **Good** means the value is below 75% of its limit. Yellow **Near limit** still passes, including a value exactly at the limit. Red **Redo** means the value is over the limit. Use the touchscreen verdict if your robot uses different limits.

<div class="calibration-previews">
<CalibrationPreview src="/calibration/review-passing.png" alt="Results showing 0.31 px fitting error, 0.42 px check error, 0.65 px worst saved view, and passing image geometry."><strong>Passing example.</strong> All three errors are within their limits and image geometry passes.</CalibrationPreview>
<CalibrationPreview src="/calibration/review-retry.png" alt="Results showing Retry recommended with a red 1.40 px check error."><strong>Retry example.</strong> The check error is 1.40 px, above the 1.20 px default limit.</CalibrationPreview>
</div>

#### Compare the saved images

1. Tap **Review correction**. The left image is the saved original and the right shows the proposed correction for that same view. Use **Previous view** and **Next view** to inspect several pairs, including check views.
2. Look at straight features such as door frames or shelf edges, especially near the edges of the image. They should look straighter in the corrected image. Black borders are normal in the wide view. Wavy or badly stretched edges are a reason to retry.
3. Tap **Summary** to return to the results. If Nori recommends a retry or image geometry shows **Needs redo**, choose **Redo calibration** for that camera. Try clearer views with more variety in position, tilt, and distance, including views near the frame edges. Nori keeps the earlier capture for review.

<div class="calibration-previews">
<CalibrationPreview src="/calibration/review-comparison-blue-shirt.webp" alt="Review Correction example with the blue-shirted person holding a phone checkerboard in both the original and corrected wide views."><strong>Review correction.</strong> This illustration shows how to compare straight edges in the original on the left and the corrected image on the right.</CalibrationPreview>
</div>

#### Verify at working distances

1. When the numerical and geometry checks pass and the saved images look good, tap **Check &amp; apply**. Keep the robot parked and tap **NORI is still**.
2. Hold an ordinary object with fine text or straight edges at the **near**, **middle**, and **far** distances where the camera will actually work. Use **Detail view** to check small text and **Wide view** to see the whole scene. At each distance, tap **Looks clear** only if the detail is readable and edges look natural. If the image is blurry or distorted, tap **Not clear** and review the result before applying it.
3. After all three live checks pass, tap **Apply calibration** on the **Ready to apply calibration** screen. Camera streams may pause briefly while the camera service restarts. Wait for **Calibration applied and verified**.

<style scoped>
.calibration-previews {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: 16px;
  margin: 16px 0;
}

</style>
