/**
 * The dataset's camera schema: the pure part.
 *
 * Every episode of a LeRobot dataset declares the SAME cameras, so a selection
 * spanning more than one camera set has to resolve to one of them. The backend
 * used to resolve it by looking at the first recording in the list — which is
 * tick order, so a three-camera recording first aborted the job on the first
 * episode that lacked a camera, and a two-camera recording first dropped the
 * extra camera from the whole dataset with no warning. The choice is now
 * explicit, and this is the rule for what it starts as.
 */

/**
 * The cameras to tick by default: the ones EVERY selected episode has.
 *
 * That is the largest schema which excludes nothing, which is almost always
 * what someone wants from a set of recordings they deliberately grouped — and
 * when it is not (they want the wrist view and will accept losing the episodes
 * without it), ticking one more is a single click, whereas recovering silently
 * dropped footage means reassembling the whole dataset.
 *
 * `counts` is camera role -> how many of the selection's episodes have it, and
 * `total` is the number of episodes. A camera present in all of them has
 * count === total. Returns sorted, so the prefill never depends on key order.
 */
export function defaultCameras(counts: Record<string, number>, total: number): string[] {
  if (total <= 0) return [];
  return Object.entries(counts)
    .filter(([, n]) => n >= total)
    .map(([role]) => role)
    .sort();
}

/**
 * Which selected cameras no episode set has in common — i.e. the ones that cost
 * episodes. Used to explain the count beside each chip.
 */
export function partialCameras(counts: Record<string, number>, total: number): string[] {
  if (total <= 0) return [];
  return Object.entries(counts)
    .filter(([, n]) => n < total)
    .map(([role]) => role)
    .sort();
}
