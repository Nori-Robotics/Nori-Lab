import type { RawBundleEntry } from "../api/client";

/** The backend closes an upload session nobody finished after a day, as FAILED with a reason starting "Abandoned:"
 *  (nori-backend datasets/sessions.expire_abandoned_sessions, 2026-12-11). Unlike an ordinary failed attempt, the robot
 *  no longer holds that session: nothing will retry it, so it is settled, not "retrying" or "waiting". If the robot
 *  still has the recording, it uploads it again under a new session, which shows on its own. */
export function isAbandoned(b: Pick<RawBundleEntry, "status" | "failure_reason">): boolean {
  return b.status === "FAILED" && (b.failure_reason ?? "").startsWith("Abandoned:");
}
