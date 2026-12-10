// NORI: the account's harness library (Nori-Backend routes/aspire_harnesses.py, migration 063). Harnesses used to live
// only in this browser's localStorage; the backend now stores every task's toolboxes per account and a task starts from
// a stored version by reference. What remains of localStorage here is read-only, for the one-time move.

import { ApiError } from "@/lib/apiClient";

// One toolbox, exactly as the worker receives it (constraints.saved_harness).
export interface HarnessSnapshot {
  version: 1;
  interface?: "robot-sdk-v1" | "nori-primitives-v1" | "codex-toolbox-v1";
  model: string;
  revision: number;
  tools: { name: string; description: string; source: string }[];
}

/** The exported JSON shape (Copy / Import), also what older Lab builds kept in localStorage. */
export interface SavedHarness {
  id: string;
  label: string;
  created_at?: string;
  snapshot: HarnessSnapshot;
}

export interface HarnessResults { runs: number; success: number; failure: number; uncertain: number }

/** One stored version (no code; the snapshot is fetched only to start, copy or export it). */
export interface HarnessRevision {
  id: string;
  revision: number;
  tool_names: string[];
  bytes: number;
  source: "import" | "task" | "iteration";
  source_task_id: string | null;
  parent_revision_id: string | null;
  created_at: string | null;
  results: HarnessResults;
}

/** A named line of versions: r3 -> r4 -> r5. A different child of the same version starts its own line (a fork). */
export interface LibraryHarness {
  id: string;
  name: string;
  model: string;
  interface: NonNullable<HarnessSnapshot["interface"]>;
  task: string;
  robot_serial: string | null;
  archived: boolean;
  archived_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  latest_revision: number | null;
  revisions: HarnessRevision[];
}

/** The version a task starts from. The backend checks ownership and hands the worker its snapshot. */
export interface PickedHarness {
  harness_id: string;
  revision: number;
  model: string;
  interface: LibraryHarness["interface"];
  name: string;
}

export const HARNESSES_CHANGED = "nori-agent-harnesses-changed";

export function harnessKind(iface: HarnessSnapshot["interface"]): "codex" | "authored" {
  return iface === "codex-toolbox-v1" ? "codex" : "authored";
}

/** The picker's name for a version: the revision tells apart the versions of one line. */
export function harnessTitle(line: { name: string }, revision: number): string {
  return `r${revision} · ${line.name}`;
}

/** When a harness last gained a version: its newest version's creation time, i.e. when that toolbox was made. The
 * line's own timestamps are only a fallback for versions without a time, because updated_at also moves on a rename,
 * an archive or a data correction (the 2026-12-09 date fix stamped one moment on nearly every harness). */
function lastChanged(line: LibraryHarness): number {
  const made = line.revisions.map((v) => (v.created_at ? Date.parse(v.created_at) : NaN)).filter(Number.isFinite);
  if (made.length) return Math.max(...made);
  const date = line.updated_at ?? line.created_at;
  return date ? Date.parse(date) : -Infinity;
}

/** Group by robot serial, with the newest version first within each robot and unassigned harnesses last. */
export function pickerLines(lines: LibraryHarness[], model: string, harness: "authored" | "codex"): LibraryHarness[] {
  return lines
    .filter((line) => line.model === model && harnessKind(line.interface) === harness && line.revisions.length > 0)
    .sort((a, b) => {
      if (a.robot_serial && !b.robot_serial) return -1;
      if (b.robot_serial && !a.robot_serial) return 1;
      const byRobot = (a.robot_serial ?? "").localeCompare(b.robot_serial ?? "", undefined, { numeric: true });
      return byRobot || lastChanged(b) - lastChanged(a) || a.id.localeCompare(b.id);
    });
}

export function picked(line: LibraryHarness, revision: number): PickedHarness {
  return { harness_id: line.id, revision, model: line.model, interface: line.interface, name: line.name };
}

/** "4/6 verified" once a version has graded runs; "2 runs" while none is graded; "" before any run. */
export function resultsLabel(r: HarnessResults): string {
  if (!r.runs) return "";
  const graded = r.success + r.failure + r.uncertain;
  return graded ? `${r.success}/${graded} verified` : `${r.runs} run${r.runs === 1 ? "" : "s"}`;
}

/** An imported file: the exported shape ({label, created_at, snapshot}) or a bare snapshot. */
export function parseHarnessFile(text: string, model: string): { name: string; created_at?: string; snapshot: HarnessSnapshot } {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { throw new Error("This file is not harness JSON."); }
  const entry = doc as Partial<SavedHarness> & Partial<HarnessSnapshot>;
  const snapshot = (entry?.snapshot ?? entry) as HarnessSnapshot;
  if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.tools) || !Number.isInteger(snapshot.revision)) {
    throw new Error("This file is not harness JSON.");
  }
  if (snapshot.model !== model) throw new Error("Choose a harness JSON exported for the selected model.");
  const created_at = typeof entry.created_at === "string" && Number.isFinite(Date.parse(entry.created_at)) ? entry.created_at : undefined;
  return { name: typeof entry.label === "string" ? entry.label : "", ...(created_at ? { created_at } : {}), snapshot };
}

// ------------------------------------------------------------------------------------------- legacy browser storage
const legacyPrefix = (owner: string) => `nori:agent-harness:${encodeURIComponent(owner)}:`;
const movedKey = (owner: string) => `nori:agent-harness-moved:${encodeURIComponent(owner)}`;

function parseLegacy(value: string | null): SavedHarness | null {
  if (!value || value === "null") return null;     // "null" = deleted in an older build
  try {
    const entry = JSON.parse(value);
    const s = entry?.snapshot;
    if (typeof entry.id === "string" && typeof entry.label === "string" && s?.version === 1 && typeof s.model === "string"
      && Number.isInteger(s.revision) && Array.isArray(s.tools) && s.tools.length > 0
      && s.tools.every((t: HarnessSnapshot["tools"][number]) =>
        t && typeof t.name === "string" && typeof t.description === "string" && typeof t.source === "string")) {
      return entry;
    }
  } catch { /* ignore an unreadable entry */ }
  return null;
}

/** Non-empty harnesses an older Lab build saved in this browser for this account, every model. */
export function browserHarnesses(owner: string): SavedHarness[] {
  const group = legacyPrefix(owner);
  const out: SavedHarness[] = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(group)) continue;
    const entry = parseLegacy(localStorage.getItem(key));
    if (entry) out.push(entry);
  }
  return out.sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
}

export function browserHarnessesMoved(owner: string): boolean {
  try { return localStorage.getItem(movedKey(owner)) === "1"; } catch { return true; }
}

export interface HarnessMover {
  syncHarnesses: (body: { after?: string | null; limit?: number }) => Promise<{ tasks: number; stored: number; next: string | null }>;
  importHarness: (body: { snapshot: HarnessSnapshot; name?: string; created_at?: string; keep_deleted?: boolean }) => Promise<{ created: boolean }>;
}

export interface MoveResult { tasks: number; stored: number; imported: number; skipped: number; failed: number }

/** The one-time move: store every past task's toolboxes first (oldest first, so versions keep their lineage), then
 * upload what exists only in this browser. Both are idempotent: identical content is stored once per account. The
 * browser copies stay where they are; only a fully successful move is remembered. */
export async function moveToAccount(api: HarnessMover, owner: string, progress?: (text: string) => void): Promise<MoveResult> {
  const result: MoveResult = { tasks: 0, stored: 0, imported: 0, skipped: 0, failed: 0 };
  let after: string | null = null;
  do {
    const page = await api.syncHarnesses({ after, limit: 20 });
    result.tasks += page.tasks; result.stored += page.stored;
    after = page.next;
    progress?.(`Stored toolboxes from ${result.tasks} past runs…`);
  } while (after);
  const local = browserHarnesses(owner);
  for (const [i, entry] of local.entries()) {
    progress?.(`Uploading browser harnesses ${i + 1}/${local.length}…`);
    try {
      // keep_deleted: an old browser copy of a harness the owner has since deleted must not bring it back.
      const body = { snapshot: entry.snapshot, name: entry.label, keep_deleted: true, ...(entry.created_at ? { created_at: entry.created_at } : {}) };
      if ((await api.importHarness(body)).created) result.imported += 1;
    } catch (e) {
      // 422: an old, invalid toolbox; 410: one its owner deleted. Both are final; anything else may work next time.
      if (e instanceof ApiError && (e.status === 422 || e.status === 410)) result.skipped += 1; else result.failed += 1;
    }
  }
  if (!result.failed) {
    try { localStorage.setItem(movedKey(owner), "1"); } catch { /* the banner shows again; moving twice is harmless */ }
  }
  return result;
}
