import { TERMINAL, type TaskRecord } from "./api";

// Each task owns a local copy. Editing a reloaded harness in another task preserves the original.
export interface HarnessSnapshot {
  version: 1;
  interface?: "robot-sdk-v1" | "nori-primitives-v1" | "codex-toolbox-v1";
  model: string;
  revision: number;
  tools: { name: string; description: string; source: string }[];
}

export interface SavedHarness {
  id: string;
  label: string;
  created_at?: string; // ISO timestamp; older exports may omit it.
  snapshot: HarnessSnapshot;
}

/** The picker's name for a saved harness. Lab archives each run's harness under its goal text, so the revision is
 * what tells apart the versions of one task. */
export function harnessTitle(entry: SavedHarness): string {
  return `r${entry.snapshot.revision} · ${entry.label}`;
}

export const HARNESSES_CHANGED = "nori-agent-harnesses-changed";
// A late task-status poll may still try to archive a harness after the user deletes it.
const DELETED = "null";

function prefix(owner: string, model: string) {
  return `nori:agent-harness:${encodeURIComponent(owner)}:${model}:`;
}

function parse(value: string | null, model: string): SavedHarness | null {
  if (!value || value === DELETED) return null;
  try {
    const entry = JSON.parse(value);
    const s = entry?.snapshot;
    if (typeof entry.id === "string" && typeof entry.label === "string" && s?.version === 1 && s.model === model
      && Number.isInteger(s.revision) && Array.isArray(s.tools) && (s.tools.length > 0 || s.interface === "codex-toolbox-v1")
      && s.tools.every((t: HarnessSnapshot["tools"][number]) =>
        t && typeof t.name === "string" && typeof t.description === "string" && typeof t.source === "string")) {
      if (typeof entry.created_at !== "string" || !Number.isFinite(Date.parse(entry.created_at))) delete entry.created_at;
      return entry;
    }
  } catch { /* ignore an unreadable entry */ }
  return null;
}

export function saveHarness(owner: string, id: string, label: string, snapshot: HarnessSnapshot, createdAt?: string | null) {
  const key = prefix(owner, snapshot.model) + id;
  const stored = localStorage.getItem(key);
  if (stored === DELETED) return;
  const prior = parse(stored, snapshot.model);
  // A legacy entry can gain a known timestamp, including from a late task poll.
  // Only a newly authored harness gets the local clock as a fallback.
  let created_at = prior?.created_at ?? createdAt ?? undefined;
  if (!prior && createdAt === undefined) created_at = new Date().toISOString();
  const entry = prior && prior.snapshot.revision >= snapshot.revision ? prior : { id, label, snapshot };
  if (prior && entry === prior && created_at === prior.created_at) return;
  localStorage.setItem(key, JSON.stringify({ ...entry, created_at }));
  window.dispatchEvent(new Event(HARNESSES_CHANGED));
}

export function importCodexHarness(owner: string, model: string, json: string): string {
  const entry = parse(json, model);
  if (entry?.snapshot.interface !== "codex-toolbox-v1") throw new Error("Choose a Codex harness JSON exported for the selected model.");
  const id = crypto.randomUUID();
  saveHarness(owner, id, entry.label, entry.snapshot, entry.created_at ?? null);
  return id;
}

export async function copyHarness(owner: string, model: string, id: string) {
  const entry = parse(localStorage.getItem(prefix(owner, model) + id), model);
  if (!entry) throw new Error("Harness is unavailable.");
  await navigator.clipboard.writeText(JSON.stringify(entry, null, 2));
}

export function deleteHarness(owner: string, model: string, id: string) {
  localStorage.setItem(prefix(owner, model) + id, DELETED);
  window.dispatchEvent(new Event(HARNESSES_CHANGED));
}

export function listHarnesses(owner: string, model: string, harness: "authored" | "codex" = "authored"): SavedHarness[] {
  const group = prefix(owner, model);
  const entries: SavedHarness[] = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(group)) continue;
    const entry = parse(localStorage.getItem(key), model);
    if (entry && (entry.snapshot.tools.length > 0 || harness === "codex") && (entry.snapshot.interface === "codex-toolbox-v1") === (harness === "codex")) entries.push(entry);
  }
  return entries.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}

const pendingPrefix = (owner: string) => `nori:pending-harness:${encodeURIComponent(owner)}:`;

export function rememberHarnessTask(owner: string, id: string) {
  localStorage.setItem(pendingPrefix(owner) + id, id);
}

export function pendingHarnessTasks(owner: string): string[] {
  const prefix = pendingPrefix(owner);
  return Object.keys(localStorage).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
}

export function archiveTaskHarness(owner: string, record: TaskRecord) {
  if (record.authored_harness) {
    const createdAt = record.created == null ? undefined : new Date(record.created * 1000).toISOString();
    saveHarness(owner, record.task_id, record.instruction, record.authored_harness, createdAt);
  }
  if (TERMINAL.has(record.status)) localStorage.removeItem(pendingPrefix(owner) + record.task_id);
}
