import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HarnessList, HarnessSettings } from "./HarnessSettings";
import { DEFAULT_SETTINGS, iterationSettings, loadGoal, loadSettings, modelSpeeds, parseTableZ, saveGoal, taskFields } from "./settings";

describe("agent settings", () => {
  it("submits 600 model calls and reports invalid call budgets before starting a task", () => {
    expect(taskFields({ ...DEFAULT_SETTINGS, llmCalls: 600 }).budget?.llm_calls).toBe(600);
    for (const llmCalls of [0, 80.5, 601]) {
      expect(() => taskFields({ ...DEFAULT_SETTINGS, llmCalls })).toThrow("between 10 and 600");
    }
  });
  it("sends the tunables as constraints and a budget a pick can finish in", () => {
    const f = taskFields(DEFAULT_SETTINGS);
    expect(f.budget).toEqual({ seconds: 900, llm_calls: 80 });
    expect(f.constraints).toEqual({ model: "claude-opus-5-5", reasoning_effort: "medium", model_speed: "standard", harness: "nori", operator_presence: true, home: true, allow_base: false, allow_named_navigation: false, record_episode: true, use_facts: true, use_learned_entries: true, learn: true, speed_factor: 0.3, depth_model: "unidepth_v2_vits", world_session: false, show_thinking: true, primitives: "position" });
  });
  it("only sends navigation when base driving is allowed", () => {
    // allow_named_navigation is `allowBase && allowNamedNavigation` (settings.ts):
    // driving to a saved waypoint IS base motion, so the nav toggle alone must
    // never send it. Pinned because the constraint was added to settings.ts
    // without the assertion above, which went stale silently.
    expect(taskFields({ ...DEFAULT_SETTINGS, allowNamedNavigation: true }).constraints)
      .toMatchObject({ allow_base: false, allow_named_navigation: false });
    expect(taskFields({ ...DEFAULT_SETTINGS, allowBase: true, allowNamedNavigation: true }).constraints)
      .toMatchObject({ allow_base: true, allow_named_navigation: true });
  });
  it("keeps referencing previous entries independent of writing new ones", () => {
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ learn: false }) });
    try {
      expect(taskFields(loadSettings()).constraints).toMatchObject({ use_learned_entries: true, learn: false });
      expect(taskFields({ ...DEFAULT_SETTINGS, useLearnedEntries: false }).constraints)
        .toMatchObject({ use_learned_entries: false, learn: true });
    } finally { vi.unstubAllGlobals(); }
  });
  it("inherits the old memory preference until facts are set independently", () => {
    for (const [saved, expected] of [
      [{ useLearnedEntries: false }, false],
      [{ useLearnedEntries: false, useFacts: true }, true],
      [{ useLearnedEntries: true, useFacts: false }, false],
    ] as const) {
      vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved) });
      try {
        expect(taskFields(loadSettings()).constraints).toMatchObject({ use_facts: expected, use_learned_entries: saved.useLearnedEntries });
      } finally { vi.unstubAllGlobals(); }
    }
  });
  it("disables the voxel map for RGB-only tasks and preserves the saved map preference", () => {
    const settings = { ...DEFAULT_SETTINGS, worldMap: true };
    const { constraints } = taskFields({ ...settings, depthModel: "none" });
    expect(constraints).toMatchObject({ depth: "none", world_session: false });
    expect(constraints).not.toHaveProperty("depth_model");
    expect(taskFields(settings).constraints.world_session).toBe(true);
  });
  it("sends the primitive set and falls back to the new one on an unknown saved value", () => {
    expect(taskFields(DEFAULT_SETTINGS).constraints.primitives).toBe("position");
    expect(taskFields({ ...DEFAULT_SETTINGS, primitives: "jog" }).constraints.primitives).toBe("jog");
    const store: Record<string, string> = { nori_agent_settings: JSON.stringify({ primitives: "planned" }) };
    vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
    expect(loadSettings().primitives).toBe("position");
    vi.unstubAllGlobals();
  });
  it("offers only the model's processing speeds and keeps effort independent", () => {
    expect(modelSpeeds("claude-sonnet-5-5")).toEqual(["standard"]);
    expect(modelSpeeds("claude-fable-5-2")).toEqual(["standard", "fast"]);
    expect(modelSpeeds("gpt-6.2-sol")).toEqual(["standard", "fast", "ultrafast"]);
    expect(taskFields({ ...DEFAULT_SETTINGS, model: "gpt-6.2-sol", modelSpeed: "ultrafast" }).constraints)
      .toMatchObject({ model_speed: "ultrafast", reasoning_effort: "medium" });
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ model: "claude-sonnet-5-5", modelSpeed: "fast" }) });
    try { expect(loadSettings().modelSpeed).toBe("standard"); } finally { vi.unstubAllGlobals(); }
  });
  it("allows full speed and keeps speed under the worker's 1.0 limit", () => {
    expect(taskFields({ ...DEFAULT_SETTINGS, speed: 1 }).constraints.speed_factor).toBe(1);
    expect(taskFields({ ...DEFAULT_SETTINGS, speed: 1.5 }).constraints.speed_factor).toBe(1);
  });
  it("sends a table height only when one was typed", () => {
    expect(taskFields({ ...DEFAULT_SETTINGS, tableZ: "0.76" }).constraints.table_z).toBe(0.76);
    expect(taskFields(DEFAULT_SETTINGS).constraints).not.toHaveProperty("table_z");
    expect(taskFields(DEFAULT_SETTINGS).constraints).not.toHaveProperty("continue_s");     // off unless asked
    expect(taskFields({ ...DEFAULT_SETTINGS, continueS: 90 }).constraints.continue_s).toBe(90);
    expect(taskFields({ ...DEFAULT_SETTINGS, continueS: 999 }).constraints.continue_s).toBe(300);
  });
  it("submits one hosted iteration task with a per-attempt budget", () => {
    const settings = { ...DEFAULT_SETTINGS, ...iterationSettings(DEFAULT_SETTINGS), continueS: 90, resetTask: " Restore box. " };
    const fields = taskFields(settings);
    expect(fields.constraints).toMatchObject({ harness: "codex-iteration-loop", primitives: "codex-iteration-loop", model: "gpt-6.2-astra",
      reasoning_effort: "high", model_speed: "ultrafast", harness_iteration: { attempts: 6, reset_task: "Restore box." },
      home: true, learn: false, use_learned_entries: false });
    expect(fields.constraints).not.toHaveProperty("continue_s");
    expect(fields.constraints).not.toHaveProperty("training_loop");
    expect(fields.budget).toEqual(taskFields(DEFAULT_SETTINGS).budget);
    expect(() => taskFields({ ...settings, iterationAttempts: 0 })).toThrow();
  });
  it("requests review of an existing hosted task or phase", () => {
    const settings = { ...DEFAULT_SETTINGS, ...iterationSettings(DEFAULT_SETTINGS), iterationAttempts: 1 };
    const id = "a12a20d4-8608-4ee6-94ac-df295615782b";
    for (const ref of [id, id + "/1"]) {
      expect(taskFields(settings, undefined, ref).constraints.harness_iteration).toEqual({ attempts: 1, resume_from: ref });
    }
    expect(() => taskFields(settings, undefined, id + "/0")).toThrow();
    expect(() => taskFields(DEFAULT_SETTINGS, undefined, id)).toThrow();
  });
  it("calls a bad table height invalid instead of guessing", () => {
    expect(parseTableZ("")).toBeNull();
    expect(parseTableZ("76")).toBe("invalid");
    expect(parseTableZ("abc")).toBe("invalid");
  });

  it("keeps the goal being typed for this tab, and forgets an empty one", () => {
    const store: Record<string, string> = {};
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
    });
    saveGoal("pick up the box");
    expect(loadGoal()).toBe("pick up the box");
    saveGoal("");
    expect(loadGoal()).toBe("");
    vi.unstubAllGlobals();
    expect(loadGoal()).toBe("");                          // no storage at all: still works, just forgets
  });
});

describe("the account's harness library", () => {
  const line = (over: Record<string, unknown> = {}) => ({
    id: "11111111-2222-3333-4444-555555555555", name: "BOX BEST", model: "gpt-6.2-astra", interface: "codex-toolbox-v1" as const,
    task: "box to tray", robot_serial: "NORI-A3-1009", archived: false, archived_at: null, created_at: null, updated_at: null,
    latest_revision: 4, revisions: [3, 4].map((revision) => ({ id: `v${revision}`, revision, tool_names: ["grasp"], bytes: 10,
      source: "task" as const, source_task_id: null, parent_revision_id: null, created_at: null,
      results: { runs: 0, success: 0, failure: 0, uncertain: 0 } })), ...over });

  it("starts a task from a stored version by reference, for its own model and kind only", async () => {
    const { picked } = await import("./harnesses");
    const settings = { ...DEFAULT_SETTINGS, model: "gpt-6.2-astra", harness: "codex" } as const;
    const ref = picked(line(), 4);
    const { constraints } = taskFields(settings, ref);
    expect(constraints.saved_harness_ref).toEqual({ harness_id: line().id, revision: 4 });
    expect(constraints).not.toHaveProperty("saved_harness");
    expect(() => taskFields({ ...settings, harness: "authored" }, ref)).toThrow("Choose a harness for this model.");
    expect(() => taskFields({ ...settings, model: "gpt-6.2-sol" }, ref)).toThrow("Choose a harness for this model.");
    const authored = picked(line({ interface: "robot-sdk-v1" }), 3);
    expect(taskFields({ ...settings, harness: "authored" }, authored).constraints).toMatchObject({
      harness: "authored", primitives: "authored", saved_harness_ref: { revision: 3 } });
    expect(taskFields(settings, null).constraints).not.toHaveProperty("saved_harness_ref");
  });

  it("offers only this model's lines of the chosen kind and labels versions by revision and results", async () => {
    const { harnessTitle, pickerLines, resultsLabel } = await import("./harnesses");
    const lines = [line(), line({ id: "sol", model: "gpt-6.2-sol" }), line({ id: "sdk", interface: "robot-sdk-v1" }),
      line({ id: "empty", revisions: [] })];
    expect(pickerLines(lines, "gpt-6.2-astra", "codex").map((l) => l.id)).toEqual([line().id]);
    expect(pickerLines(lines, "gpt-6.2-astra", "authored").map((l) => l.id)).toEqual(["sdk"]);
    const goal = "Using your left arm, pick up the white box and put it in the white tray.";
    expect(harnessTitle({ name: goal }, 7)).toBe(`r7 · ${goal}`);
    expect(resultsLabel({ runs: 0, success: 0, failure: 0, uncertain: 0 })).toBe("");
    expect(resultsLabel({ runs: 2, success: 0, failure: 0, uncertain: 0 })).toBe("2 runs");
    expect(resultsLabel({ runs: 6, success: 4, failure: 1, uncertain: 1 })).toBe("4/6 verified");
  });

  it("sorts by robot serial, then newest change, with unassigned harnesses last", async () => {
    const { pickerLines } = await import("./harnesses");
    const lines = [
      line({ id: "unassigned", robot_serial: null, updated_at: "2026-12-09T12:00:00Z" }),
      line({ id: "undated" }),
      line({ id: "older", created_at: "2026-12-05T12:00:00Z" }),
      line({ id: "other-robot", robot_serial: "NORI-A3-1005" }),
      line({ id: "newer", created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-08T12:00:00Z" }),
    ];
    expect(pickerLines(lines, "gpt-6.2-astra", "codex").map((l) => l.id))
      .toEqual(["other-robot", "newer", "older", "undated", "unassigned"]);
  });

  it("orders a robot's harnesses by their newest version, not by when the line was last touched", async () => {
    const { pickerLines } = await import("./harnesses");
    const made = (...dates: string[]) => dates.map((created_at, i) => ({ ...line().revisions[0], id: `v${i}`, revision: i + 1, created_at }));
    const touched = "2026-12-09T17:20:00Z";               // a rename, archive or the date fix moved every updated_at here
    const lines = [
      line({ id: "dec3", updated_at: touched, revisions: made("2026-12-01T10:00:00Z", "2026-12-03T10:00:00Z") }),
      line({ id: "dec5", updated_at: "2026-12-05T11:00:00Z", revisions: made("2026-12-05T10:00:00Z") }),
      line({ id: "dec4", updated_at: touched, revisions: made("2026-12-04T10:00:00Z") }),
    ];
    expect(pickerLines(lines, "gpt-6.2-astra", "codex").map((l) => l.id)).toEqual(["dec5", "dec4", "dec3"]);
  });

  it("imports an exported file or a bare snapshot for the selected model only", async () => {
    const { parseHarnessFile } = await import("./harnesses");
    const snapshot = { version: 1, interface: "codex-toolbox-v1", model: "gpt-6.2-astra", revision: 6, tools: [] };
    expect(parseHarnessFile(JSON.stringify({ id: "x", label: "BOX r6", snapshot }), "gpt-6.2-astra")).toEqual({ name: "BOX r6", snapshot });
    const dated = { id: "x", label: "BOX r6", created_at: "2026-12-04T19:12:00.000Z", snapshot };
    expect(parseHarnessFile(JSON.stringify(dated), "gpt-6.2-astra").created_at).toBe("2026-12-04T19:12:00.000Z");
    expect(parseHarnessFile(JSON.stringify({ ...dated, created_at: "not a date" }), "gpt-6.2-astra")).not.toHaveProperty("created_at");
    expect(parseHarnessFile(JSON.stringify(snapshot), "gpt-6.2-astra")).toEqual({ name: "", snapshot });
    expect(() => parseHarnessFile(JSON.stringify(snapshot), "gpt-6.2-sol")).toThrow("selected model");
    expect(() => parseHarnessFile("{not json", "gpt-6.2-astra")).toThrow("not harness JSON");
    expect(() => parseHarnessFile(JSON.stringify({ ...snapshot, revision: "6" }), "gpt-6.2-astra")).toThrow("not harness JSON");
  });

  it("lists each harness's versions newest first with results, and lets archived ones be restored but not started", () => {
    const results = { runs: 6, success: 4, failure: 1, uncertain: 1 };
    const live = line({ revisions: line().revisions.map((v) => v.revision === 4 ? { ...v, results, tool_names: ["grasp", "place"] } : v) });
    const props = { selected: { harness_id: live.id, revision: 3, model: live.model, interface: live.interface, name: live.name },
      showArchived: false, archivedCount: 2, loaded: true, loadError: null, emptyLabel: "Start with an empty toolbox",
      onChoose: vi.fn(), onCopy: vi.fn(), onRename: vi.fn(), onArchive: vi.fn(), onToggleArchived: vi.fn() };
    const html = renderToStaticMarkup(createElement(HarnessList, { ...props, lines: [live] }));
    expect(html.indexOf(">r4<")).toBeLessThan(html.indexOf(">r3<"));
    expect(html).toContain("2 tools · from a run");
    expect(html).toContain("4/6 verified");
    expect(html).toContain("grasp, place");
    expect(html).toMatch(/aria-pressed="true"[^>]*><span class="font-medium">r3</);
    expect(html).toContain("Archive BOX BEST");
    expect(html).toContain("Archived (2)");
    const archived = renderToStaticMarkup(createElement(HarnessList, { ...props, showArchived: true, lines: [{ ...live, archived: true }] }));
    expect(archived).toContain("Restore BOX BEST");
    expect(archived).not.toContain("Rename BOX BEST");
    expect(archived).not.toContain("Start with an empty toolbox");
    expect((archived.match(/disabled=""/g) ?? []).length).toBe(2);              // both versions can't be started
    expect(archived).toContain("Back to harnesses");
    const empty = renderToStaticMarkup(createElement(HarnessList, { ...props, lines: [], archivedCount: 0 }));
    expect(empty).toContain("No saved harnesses for this model yet");
    expect(empty).not.toContain("Archived (");
    const failed = renderToStaticMarkup(createElement(HarnessList, { ...props, lines: [], loadError: "harness library not set up: apply migration 063" }));
    expect(failed).toContain("Could not load your harnesses: harness library not set up");
  });

  it("offers delete on every harness, live or archived, and asks in the page before deleting", () => {
    const base = { selected: null, showArchived: false, archivedCount: 0, loaded: true, loadError: null, emptyLabel: "x",
      onChoose: vi.fn(), onCopy: vi.fn(), onRename: vi.fn(), onArchive: vi.fn(), onToggleArchived: vi.fn(),
      onAskDelete: vi.fn(), onCancelDelete: vi.fn(), onDelete: vi.fn() };
    const listed = renderToStaticMarkup(createElement(HarnessList, { ...base, lines: [line()] }));
    expect(listed).toContain('aria-label="Delete BOX BEST"');
    expect(listed).not.toContain("alertdialog");
    const archived = renderToStaticMarkup(createElement(HarnessList, { ...base, showArchived: true, lines: [line({ archived: true })] }));
    expect(archived).toContain('aria-label="Delete BOX BEST"');
    const asking = renderToStaticMarkup(createElement(HarnessList, { ...base, confirmingDelete: line().id, lines: [line()] }));
    expect(asking).toContain('role="alertdialog"');
    expect(asking).toContain("Delete “BOX BEST” and its 2 versions for good?");
    expect(asking).toContain(">Delete permanently</button>");
    expect(asking).toContain(">Cancel</button>");
    const busy = renderToStaticMarkup(createElement(HarnessList, { ...base, confirmingDelete: line().id, deleting: line().id, lines: [line()] }));
    expect(busy).toContain("Deleting…");
    expect(busy).not.toContain(">Delete permanently</button>");
    const revision = line().revisions[0];
    expect(listed).toContain(`aria-label="Delete r${revision.revision} of BOX BEST"`);
    const deletingRevision = renderToStaticMarkup(createElement(HarnessList, {
      ...base, confirmingDelete: revision.id, lines: [line()],
    }));
    expect(deletingRevision).toContain(`Confirm deleting r${revision.revision} of BOX BEST`);
    expect(deletingRevision).not.toContain("and its 2 versions");
    const noDelete = renderToStaticMarkup(createElement(HarnessList, { ...base, onAskDelete: undefined, lines: [line()] }));
    expect(noDelete).not.toContain("Delete BOX BEST");
  });

  it("moves past runs first, then this browser's harnesses, and remembers only a fully successful move", async () => {
    const { ApiError } = await import("@/lib/apiClient");
    const { browserHarnesses, browserHarnessesMoved, moveToAccount } = await import("./harnesses");
    const storage: Record<string, string> = {};
    vi.stubGlobal("localStorage", Object.assign(Object.create({
      getItem(this: Record<string, string>, key: string) { return this[key] ?? null; },
      setItem(this: Record<string, string>, key: string, value: string) { this[key] = value; },
    }), storage));
    try {
      const tool = { name: "grasp", description: "d", source: "def run():\n    pass\n" };
      const entry = (id: string, revision: number, tools = [tool]) => JSON.stringify({ id, label: `run ${id}`,
        created_at: `2026-12-0${revision}T00:00:00.000Z`, snapshot: { version: 1, interface: "codex-toolbox-v1", model: "gpt-6.2-astra", revision, tools } });
      localStorage.setItem("nori:agent-harness:alice:gpt-6.2-astra:a", entry("a", 3));
      localStorage.setItem("nori:agent-harness:alice:gpt-6.2-sol:b", entry("b", 4));
      localStorage.setItem("nori:agent-harness:alice:gpt-6.2-astra:empty", entry("empty", 1, []));   // r0-style: nothing to move
      localStorage.setItem("nori:agent-harness:alice:gpt-6.2-astra:gone", "null");                   // deleted in an older build
      localStorage.setItem("nori:agent-harness:bob:gpt-6.2-astra:c", entry("c", 5));
      expect(browserHarnesses("alice").map((h) => h.id)).toEqual(["a", "b"]);
      const calls: string[] = [];
      let fail = true;
      const api = {
        syncHarnesses: vi.fn(async ({ after }: { after?: string | null }) => {
          calls.push(`sync ${after ?? "start"}`);
          return after ? { tasks: 1, stored: 0, next: null } : { tasks: 20, stored: 7, next: "2026-12-02" };
        }),
        importHarness: vi.fn(async ({ name, created_at, keep_deleted }: { name?: string; created_at?: string; keep_deleted?: boolean }) => {
          calls.push(`import ${name}`);
          expect(keep_deleted).toBe(true);                                     // never revives a deleted harness
          expect(created_at).toMatch(/^2026-12-0[34]T00:00:00\.000Z$/);        // each copy keeps when it was made
          if (name === "run b" && fail) throw new Error("network");
          return { created: name === "run a" };
        }),
      };
      expect(await moveToAccount(api, "alice")).toEqual({ tasks: 21, stored: 7, imported: 1, skipped: 0, failed: 1 });
      expect(calls).toEqual(["sync start", "sync 2026-12-02", "import run a", "import run b"]);
      expect(browserHarnessesMoved("alice")).toBe(false);
      fail = false;
      api.importHarness.mockImplementationOnce(async () => { throw new ApiError("invalid", 422, null); });
      api.importHarness.mockImplementationOnce(async () => { throw new ApiError("deleted by its owner", 410, null); });
      expect(await moveToAccount(api, "alice")).toMatchObject({ imported: 0, skipped: 2, failed: 0 });
      expect(browserHarnessesMoved("alice")).toBe(true);
      expect(browserHarnessesMoved("bob")).toBe(false);
      expect(localStorage.getItem("nori:agent-harness:alice:gpt-6.2-astra:a")).not.toBeNull();     // browser copies stay
    } finally { vi.unstubAllGlobals(); }
  });
});

it("keeps the Codex runtime separate from its billable model and preserves the task budget", () => {
  const settings = { ...DEFAULT_SETTINGS, model: "gpt-6.2-astra", harness: "codex", llmCalls: 17 } as const;
  const html = renderToStaticMarkup(createElement(HarnessSettings, { settings, selected: null, tune: vi.fn(), onSelect: vi.fn() }));
  expect(html).toMatch(/<option value="codex\/gpt-6.2-astra" selected="">GPT-6.2 Astra \(Codex\)<\/option>/);
  expect(html).toContain("GPT-6.2 Sol (Codex)");
  expect(html).toContain('<option value="codex/gpt-6.3-astra">GPT-6.3 Astra (Codex)</option>');
  expect(html).not.toContain('<option value="gpt-6.3-astra">');
  expect(taskFields(settings)).toMatchObject({
    budget: { llm_calls: 17 },
    constraints: { model: "gpt-6.2-astra", harness: "codex", primitives: "codex" },
  });
});

it("uses the hosted harness on resume and only offers a starting toolbox for a fresh iteration", () => {
  const settings = { ...DEFAULT_SETTINGS, ...iterationSettings(DEFAULT_SETTINGS) };
  const props = { settings, owner: "user", selected: null, tune: vi.fn(), onSelect: vi.fn() };
  const fresh = renderToStaticMarkup(createElement(HarnessSettings, props));
  expect(fresh).toContain("starting harness (optional)");
  expect(fresh).toContain("Start with an empty toolbox");
  const resumed = renderToStaticMarkup(createElement(HarnessSettings, { ...props, hostedHarness: true }));
  expect(resumed).toContain("approved harness and model");
  expect(resumed).not.toContain("Build a new harness");
  expect(resumed).not.toContain("starting harness");
  expect(resumed).not.toContain("Import harness JSON");
  expect(resumed).toContain("reasoning effort");
  const id = "a12a20d4-8608-4ee6-94ac-df295615782b/1";
  const stored = { harness_id: "h", revision: 1, model: "different-model", interface: "codex-toolbox-v1" as const, name: "x" };
  const { constraints } = taskFields(settings, stored, id);
  expect(constraints.harness_iteration).toMatchObject({ resume_from: id });
  expect(constraints).not.toHaveProperty("saved_harness");
  expect(constraints).not.toHaveProperty("saved_harness_ref");
});
