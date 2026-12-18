import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, ChevronDown, Copy, Pencil, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/hooks/use-toast";
import { friendlyErrorMessage } from "@/lib/apiClient";
import { EFFORTS, MODELS, PRIMITIVES, modelSpeeds, type AgentSettings } from "./settings";
import type { AspireApi } from "./api";
import {
  HARNESSES_CHANGED, browserHarnesses, browserHarnessesMoved, harnessTitle, moveToAccount, parseHarnessFile, picked,
  pickerLines, resultsLabel, type HarnessRevision, type LibraryHarness, type PickedHarness,
} from "./harnesses";

const selectStyle = "min-w-0 max-w-full rounded border border-nori-h14131a/20 bg-transparent px-1 py-0.5";
const labelStyle = "flex min-w-0 items-center gap-1.5";
const iconButton = "rounded p-1.5 hover:bg-muted disabled:opacity-40";
const SOURCES = { task: "from a run", iteration: "iteration", import: "imported" } as const;

interface Props {
  settings: AgentSettings;
  tune: (patch: Partial<AgentSettings>) => void;
  owner?: string;
  api?: AspireApi;
  selected: PickedHarness | null;
  hostedHarness?: boolean;
  onSelect: (harness: PickedHarness | null) => void;
}

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

export function HarnessSettings({ settings, tune, owner, api, selected, onSelect, hostedHarness = false }: Props) {
  const provider = MODELS.find((m) => m.id === settings.model)!.provider;
  const models = MODELS.filter((model) => model.provider === provider);
  const speeds = modelSpeeds(settings.model);
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [lines, setLines] = useState<LibraryHarness[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // The one-time move is offered until it has fully succeeded in this browser (it is idempotent, so a repeat is harmless).
  const [move, setMove] = useState<{ offered: boolean; local: number }>({ offered: false, local: 0 });
  const pickerLabel = settings.iterateHarness ? "starting harness (optional)" : "harness";
  const emptyLabel = settings.iterateHarness ? "Start with an empty toolbox" : "Build a new harness";
  const usesLibrary = !hostedHarness && settings.harness !== "nori" && !!owner && !!api;

  const refresh = useCallback(async () => {
    if (!usesLibrary) { setLines([]); return; }
    try {
      const r = await api!.harnesses(settings.model, true);
      setLines(pickerLines(r.harnesses, settings.model, settings.harness as "authored" | "codex"));
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyErrorMessage(e));
    } finally { setLoaded(true); }
  }, [usesLibrary, api, settings.model, settings.harness]);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(HARNESSES_CHANGED, onChange);
    return () => window.removeEventListener(HARNESSES_CHANGED, onChange);
  }, [refresh]);

  // A selection that is gone, archived, or for another model is dropped once the library has loaded.
  useEffect(() => {
    if (!selected || !loaded || loadError) return;
    const line = lines.find((l) => l.id === selected.harness_id);
    if (!line || line.archived || selected.model !== settings.model || !line.revisions.some((v) => v.revision === selected.revision)) onSelect(null);
  }, [selected, lines, loaded, loadError, settings.model, onSelect]);

  useEffect(() => {
    try { setMove(owner && !browserHarnessesMoved(owner) ? { offered: true, local: browserHarnesses(owner).length } : { offered: false, local: 0 }); }
    catch { setMove({ offered: false, local: 0 }); }
  }, [owner]);

  function choose(harness: PickedHarness | null) {
    onSelect(harness);
    setOpen(false);
  }

  async function copyVersion(line: LibraryHarness, revision: number) {
    try {
      const v = await api!.harnessRevision(line.id, revision);
      const exported = { id: line.id, label: line.name, created_at: v.created_at ?? undefined, snapshot: v.snapshot };
      await navigator.clipboard.writeText(JSON.stringify(exported, null, 2));
      toast({ title: `r${revision} JSON copied to clipboard.` });
    } catch (e) {
      toast({ title: `Could not copy the harness: ${friendlyErrorMessage(e)}`, variant: "destructive" });
    }
  }

  async function change(line: LibraryHarness, body: { name?: string; archived?: boolean }) {
    try {
      await api!.updateHarness(line.id, body);
      if (body.archived && selected?.harness_id === line.id) onSelect(null);
      await refresh();
    } catch (e) {
      toast({ title: `Could not change the harness: ${friendlyErrorMessage(e)}`, variant: "destructive" });
    }
  }

  async function remove(line: LibraryHarness, revision?: HarnessRevision) {
    setDeleting(revision?.id ?? line.id);
    try {
      if (revision) {
        await api!.deleteHarnessRevision(line.id, revision.revision);
        toast({ title: `Deleted r${revision.revision} of “${line.name}”.` });
      } else {
        const r = await api!.deleteHarness(line.id);
        toast({ title: `Deleted “${line.name}” and its ${r.versions} version${r.versions === 1 ? "" : "s"}.` });
      }
      if (selected?.harness_id === line.id && (!revision || selected.revision === revision.revision)) onSelect(null);
      await refresh();
    } catch (e) {
      toast({ title: `Could not delete ${revision ? "the revision" : "the harness"}: ${friendlyErrorMessage(e)}`, variant: "destructive" });
    } finally { setDeleting(null); setConfirmDelete(null); }
  }

  function rename(line: LibraryHarness) {
    const name = window.prompt("Rename this harness", line.name)?.trim();
    if (name && name !== line.name) void change(line, { name: name.slice(0, 120) });
  }

  async function importFile(file: File) {
    try {
      const { name, created_at, snapshot } = parseHarnessFile(await file.text(), settings.model);
      const r = await api!.importHarness({ snapshot, name: name || file.name.replace(/\.json$/i, ""), ...(created_at ? { created_at } : {}) });
      await refresh();
      onSelect({ harness_id: r.harness_id, revision: r.revision, model: snapshot.model,
        interface: snapshot.interface ?? "nori-primitives-v1", name: name || file.name });
      toast({ title: r.created ? `Saved r${r.revision} to your account.` : `Already in your account as r${r.revision}.` });
    } catch (e) {
      toast({ title: e instanceof Error && !("status" in e) ? e.message : `Could not import: ${friendlyErrorMessage(e)}`, variant: "destructive" });
    }
  }

  async function moveHarnesses() {
    if (!owner || !api) return;
    setMoving("Starting…");
    try {
      const r = await moveToAccount(api, owner, setMoving);
      toast({ title: `Stored ${r.stored} versions from ${r.tasks} past runs and uploaded ${r.imported} browser harnesses`
        + (r.skipped ? ` (${r.skipped} skipped: deleted or invalid)` : "") + (r.failed ? `; ${r.failed} failed, try again.` : ".") });
      if (!r.failed) setMove({ offered: false, local: 0 });
      await refresh();
    } catch (e) {
      toast({ title: `Could not move your harnesses: ${friendlyErrorMessage(e)}`, variant: "destructive" });
    } finally { setMoving(null); }
  }

  function chooseModel(model: AgentSettings["model"], codex = false) {
    onSelect(null);
    const harness = codex ? "codex" : settings.harness === "codex" ? "nori" : settings.harness;
    const modelSpeed = modelSpeeds(model).includes(settings.modelSpeed) ? settings.modelSpeed : "standard";
    tune({ model, harness, modelSpeed, iterateHarness: settings.iterateHarness && codex });
  }

  const visible = lines.filter((line) => line.archived === showArchived);
  const archivedCount = lines.filter((line) => line.archived).length;
  const selectedTitle = selected ? harnessTitle(selected, selected.revision) : emptyLabel;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {hostedHarness ? <span>Using the hosted run’s approved harness and model.</span> : <>
        <label className={labelStyle}>provider
          <select className={selectStyle} value={provider}
            onChange={(e) => chooseModel(MODELS.find((m) => m.provider === e.target.value)!.id)}>
            <option>Anthropic</option><option>OpenAI</option>
          </select>
        </label>
        <label className={labelStyle}>model
          <select className={selectStyle} value={settings.harness === "codex" ? `codex/${settings.model}` : settings.model}
            onChange={(e) => chooseModel(e.target.value.replace(/^codex\//, "") as AgentSettings["model"], e.target.value.startsWith("codex/"))}>
            {models.filter((m) => !("codexOnly" in m && m.codexOnly)).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            {provider === "OpenAI" && models.map((m) =>
              <option key={m.id} value={`codex/${m.id}`}>{m.label} (Codex)</option>)}
          </select>
        </label>
      </>}
      <label className={labelStyle}>reasoning effort
        <select className={selectStyle} value={settings.effort}
          onChange={(e) => tune({ effort: e.target.value as AgentSettings["effort"] })}>
          {EFFORTS.map((e) => <option key={e}>{e}</option>)}
        </select>
      </label>
      <label className={labelStyle} title="Faster processing uses premium provider pricing.">
        model speed
        <select className={selectStyle} value={settings.modelSpeed} disabled={speeds.length === 1}
          onChange={(e) => tune({ modelSpeed: e.target.value as AgentSettings["modelSpeed"] })}>
          {speeds.map((speed) => <option key={speed} value={speed}>{speed[0].toUpperCase() + speed.slice(1)}</option>)}
        </select>
      </label>
      {!hostedHarness && <>
        {settings.harness !== "codex" && <label className={labelStyle}>harness
          <select className={selectStyle} value={settings.harness}
            onChange={(e) => { onSelect(null); tune({ harness: e.target.value as AgentSettings["harness"] }); }}>
            <option value="nori">Nori primitives</option>
            <option value="authored">Model-built tools</option>
          </select>
        </label>}
        {settings.harness === "nori" ? (
          <label className={labelStyle} title="Position adds target-based tools such as move_to and locate_object. Jog uses timed movements.">primitives
            <select className={selectStyle} value={settings.primitives}
              onChange={(e) => tune({ primitives: e.target.value as AgentSettings["primitives"] })}>
              {PRIMITIVES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
        ) : (
          <div className={labelStyle}>
            <span>{pickerLabel}</span>
            <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) void refresh(); }}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={`${pickerLabel}: ${selectedTitle}`}
                  className="flex max-w-72 items-center gap-1 rounded border px-2 py-1">
                  <span className="truncate">{selectedTitle}</span><ChevronDown size={14} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="max-h-96 w-[28rem] max-w-[90vw] overflow-y-auto p-1 text-xs">
                <HarnessList lines={visible} selected={selected} showArchived={showArchived} archivedCount={archivedCount}
                  loaded={loaded} loadError={loadError} emptyLabel={emptyLabel} onChoose={choose}
                  onCopy={(line, revision) => void copyVersion(line, revision)} onRename={rename}
                  onArchive={(line) => void change(line, { archived: !line.archived })} onToggleArchived={() => setShowArchived(!showArchived)}
                  confirmingDelete={confirmDelete} deleting={deleting} onAskDelete={(line, revision) => setConfirmDelete(revision?.id ?? line.id)}
                  onCancelDelete={() => setConfirmDelete(null)} onDelete={remove} />
              </PopoverContent>
            </Popover>
          </div>
        )}
        {usesLibrary && <label className={labelStyle}>Import harness JSON
          <input type="file" accept=".json,application/json" className="max-w-52" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }} />
        </label>}
        {usesLibrary && move.offered && <span className="flex items-center gap-2">
          <span>{moving ?? (move.local
            ? `${move.local} harnesses are saved only in this browser. Move them, and your past runs' harnesses, to your account.`
            : "Store the harnesses from your past runs in your account.")}</span>
          <button type="button" disabled={!!moving} className="rounded border px-2 py-0.5 hover:bg-muted disabled:opacity-50"
            onClick={() => void moveHarnesses()}>{move.local ? "Move to your account" : "Store past runs"}</button>
        </span>}
      </>}
    </div>
  );
}

interface ListProps {
  lines: LibraryHarness[];
  selected: PickedHarness | null;
  showArchived: boolean;
  archivedCount: number;
  loaded: boolean;
  loadError: string | null;
  emptyLabel: string;
  onChoose: (harness: PickedHarness | null) => void;
  onCopy: (line: LibraryHarness, revision: number) => void;
  onRename: (line: LibraryHarness) => void;
  onArchive: (line: LibraryHarness) => void;
  onToggleArchived: () => void;
  confirmingDelete?: string | null;
  deleting?: string | null;
  onAskDelete?: (line: LibraryHarness, revision?: HarnessRevision) => void;
  onCancelDelete?: () => void;
  onDelete?: (line: LibraryHarness, revision?: HarnessRevision) => void;
}

/** The picker's list: each harness with its versions, newest first. Archived harnesses can be restored, not started. */
export function HarnessList({ lines, selected, showArchived, archivedCount, loaded, loadError, emptyLabel, onChoose, onCopy, onRename,
  onArchive, onToggleArchived, confirmingDelete = null, deleting = null, onAskDelete, onCancelDelete, onDelete }: ListProps) {
  return <>
    {!showArchived && <button type="button" aria-pressed={!selected} className="w-full rounded p-1.5 text-left hover:bg-muted aria-pressed:bg-muted"
      onClick={() => onChoose(null)}>{emptyLabel}</button>}
    {loadError && <p role="alert" className="p-1.5 text-nori-h8a2f20">Could not load your harnesses: {loadError}</p>}
    {!loadError && loaded && !lines.length && <p className="p-1.5 text-muted-foreground">
      {showArchived ? "No archived harnesses." : "No saved harnesses for this model yet. Each run's harness is saved to your account."}</p>}
    {lines.map((line) => {
      const revisionToDelete = line.revisions.find((v) => v.id === confirmingDelete);
      return <div key={line.id} className="border-t py-1">
        <div className="flex items-center gap-1 px-1.5">
          <span className="min-w-0 flex-1 truncate font-medium" title={line.task || line.name}>{line.name}</span>
          {line.robot_serial && <span className="text-muted-foreground">{line.robot_serial}</span>}
          {!line.archived && <button type="button" aria-label={`Rename ${line.name}`} title="Rename" className={iconButton}
            onClick={() => onRename(line)}><Pencil size={13} /></button>}
          <button type="button" aria-label={`${line.archived ? "Restore" : "Archive"} ${line.name}`}
            title={line.archived ? "Restore" : "Archive (restore it from Archived)"} className={iconButton}
            onClick={() => onArchive(line)}>
            {line.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}</button>
          {onAskDelete && <button type="button" aria-label={`Delete ${line.name}`} title="Delete for good" className={iconButton}
            disabled={!!deleting} onClick={() => onAskDelete(line)}><Trash2 size={13} /></button>}
        </div>
        {(confirmingDelete === line.id || revisionToDelete) && <div role="alertdialog"
          aria-label={`Confirm deleting ${revisionToDelete ? `r${revisionToDelete.revision} of ` : ""}${line.name}`}
          className="mx-1.5 my-1 rounded border border-nori-hb4442e/40 bg-nori-hfbecea p-2 text-nori-h8a2f20">
          {revisionToDelete ? <p>Delete r{revisionToDelete.revision} of “{line.name}” for good?
            {line.revisions.length === 1 && " This is its last revision, so the harness will also be removed."}
            {" "}Runs that used this revision are kept.</p> : <p>Delete “{line.name}” and its {line.revisions.length} version{line.revisions.length === 1 ? "" : "s"} for good?
            Runs that used it are kept, and past runs will not bring it back. Archive instead to just hide it.</p>}
          <div className="mt-1.5 flex gap-2">
            <button type="button" disabled={!!deleting} onClick={() => onDelete?.(line, revisionToDelete)}
              className="rounded bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700 disabled:opacity-50">
              {deleting ? "Deleting…" : "Delete permanently"}</button>
            <button type="button" disabled={!!deleting} onClick={onCancelDelete} className="rounded border px-2 py-0.5 hover:bg-muted">Cancel</button>
          </div>
        </div>}
        {[...line.revisions].reverse().map((v) => {
          const isSelected = selected?.harness_id === line.id && selected.revision === v.revision;
          const results = resultsLabel(v.results);
          return <div key={v.id} className="flex items-center">
            <button type="button" aria-pressed={isSelected} disabled={line.archived} onClick={() => onChoose(picked(line, v.revision))}
              className="min-w-0 flex-1 rounded p-1.5 pl-3 text-left hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent aria-pressed:bg-muted">
              <span className="font-medium">r{v.revision}</span>
              <span className="text-muted-foreground"> · {v.tool_names.length} tools · {SOURCES[v.source]}
                {v.created_at && <> · <time dateTime={v.created_at} title={v.created_at}>{when(v.created_at)}</time></>}
                {results && <> · <span className="text-nori-h14131a">{results}</span></>}</span>
              {v.tool_names.length > 0 && <span className="block truncate text-muted-foreground">{v.tool_names.join(", ")}</span>}
            </button>
            <button type="button" aria-label={`Copy r${v.revision} of ${line.name}`} title="Copy harness JSON"
              className={iconButton} onClick={() => onCopy(line, v.revision)}><Copy size={13} /></button>
            {onAskDelete && <button type="button" aria-label={`Delete r${v.revision} of ${line.name}`}
              title={`Delete r${v.revision}`} className={iconButton} disabled={!!deleting}
              onClick={() => onAskDelete(line, v)}><Trash2 size={13} /></button>}
          </div>;
        })}
      </div>;
    })}
    {(archivedCount > 0 || showArchived) && <button type="button" className="mt-1 w-full border-t p-1.5 text-left text-muted-foreground hover:bg-muted"
      onClick={onToggleArchived}>{showArchived ? "← Back to harnesses" : `Archived (${archivedCount})`}</button>}
  </>;
}
