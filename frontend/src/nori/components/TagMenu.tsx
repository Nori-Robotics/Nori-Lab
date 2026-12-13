import { useState } from "react";
import { Check, Loader2, Minus, Pencil, Plus, Tag as TagIcon, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/hooks/use-toast";
import { friendlyErrorMessage, type Fetcher } from "@/lib/apiClient";
import {
  createRecordingTag,
  deleteRecordingTag,
  tagRecordings,
  updateRecordingTag,
  type RawBundleEntry,
  type RecordingTag,
} from "@/nori/api/client";
import {
  DEFAULT_TAG_COLOR,
  TAG_COLORS,
  selectionState,
  tagSwatchClass,
  type TagColor,
} from "@/nori/remote/recordingTags";

/**
 * Apply tags to the selected recordings, and manage the tag list itself.
 *
 * Lives in the selection bar: with recordings picked, this is how a set gets
 * named once so it can be re-selected later instead of hand-picking checkboxes
 * every time.
 *
 * Every mutation calls `onChanged()` rather than patching local state. The
 * recordings listing is polled and ETag'd, and the tag definitions ride in that
 * same response body, so one refetch is already the cheapest correct way to
 * repaint — and it keeps this component from holding a second, divergent copy
 * of the truth.
 */
export function TagMenu({
  bundles,
  tags,
  sessionIds,
  baseUrl,
  fetchWithHeaders,
  onChanged,
}: {
  bundles: RawBundleEntry[];
  tags: RecordingTag[];
  /** The picked recordings a toggle applies to. */
  sessionIds: Set<string>;
  baseUrl: string;
  fetchWithHeaders: Fetcher;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<TagColor>(DEFAULT_TAG_COLOR);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const ids = [...sessionIds];

  /** Returns whether it worked, so callers only close an editor or clear a
   *  confirmation on SUCCESS — a failed rename must leave the input open with
   *  what was typed still in it, not silently discard it. */
  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      onChanged();
      if (done) toast({ title: done });
      return true;
    } catch (err) {
      // Surface the backend's own message: it is written to be read by a user
      // ("You already have a tag called “cup stacking”.", "Tag names are at
      // most 40 characters").
      toast({ title: friendlyErrorMessage(err), variant: "destructive" });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const rename = async (tag: RecordingTag) => {
    const name = editName.trim();
    if (!name || name === tag.name) {
      setEditing(null);
      return;
    }
    const ok = await run(`edit:${tag.id}`, () =>
      updateRecordingTag(baseUrl, fetchWithHeaders, tag.id, { name })
    );
    if (ok) setEditing(null);
  };

  const remove = async (tag: RecordingTag) => {
    const ok = await run(
      `edit:${tag.id}`,
      () => deleteRecordingTag(baseUrl, fetchWithHeaders, tag.id),
      `“${tag.name}” deleted`
    );
    if (ok) {
      setConfirmDelete(null);
      setEditing(null);
    }
  };

  const toggle = (tag: RecordingTag) => {
    const state = selectionState(bundles, sessionIds, tag.id);
    // "some" means a partial selection — the useful action there is to finish
    // applying it, not to clear it.
    const op = state === "all" ? "remove" : "add";
    void run(
      `toggle:${tag.id}`,
      () => tagRecordings(baseUrl, fetchWithHeaders, tag.id, ids, op),
      op === "add"
        ? `Tagged ${ids.length} recording${ids.length === 1 ? "" : "s"}`
        : `Removed from ${ids.length} recording${ids.length === 1 ? "" : "s"}`
    );
  };

  const create = () => {
    const name = newName.trim();
    if (!name) return;
    void run(
      "create",
      async () => {
        const tag = await createRecordingTag(baseUrl, fetchWithHeaders, name, newColor);
        // A new tag is created in order to be applied — doing both in one go
        // saves a second trip through this menu.
        if (ids.length) {
          await tagRecordings(baseUrl, fetchWithHeaders, tag.id, ids, "add");
        }
        setNewName("");
        setNewColor(DEFAULT_TAG_COLOR);
      },
      ids.length ? `“${name}” created and applied` : `“${name}” created`
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm">
          <TagIcon className="mr-1 h-3.5 w-3.5" />
          Tag
        </Button>
      </PopoverTrigger>
      {/* max-h + overflow: a long tag list must scroll inside the popover
          rather than run off the screen with no way to reach the rest. */}
      <PopoverContent
        align="end"
        className="max-h-[min(28rem,70vh)] w-80 max-w-[92vw] overflow-y-auto p-2"
      >
        <p className="px-1 pb-1.5 text-xs text-muted-foreground">
          {ids.length} recording{ids.length === 1 ? "" : "s"} selected
        </p>

        <div className="space-y-0.5">
          {tags.map((tag) => {
            const state = selectionState(bundles, sessionIds, tag.id);
            const working = busy === `toggle:${tag.id}` || busy === `edit:${tag.id}`;
            if (editing === tag.id) {
              return (
                <div key={tag.id} className="rounded-lg border border-border p-2">
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void rename(tag);
                      if (e.key === "Escape") setEditing(null);
                    }}
                    aria-label="Tag name"
                    className="w-full rounded border border-border bg-background px-2 py-1 text-sm outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {TAG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Colour ${c}`}
                        onClick={() =>
                          void run(`edit:${tag.id}`, () =>
                            updateRecordingTag(baseUrl, fetchWithHeaders, tag.id, { color: c })
                          )
                        }
                        className={`h-5 w-5 rounded-full ${tagSwatchClass(c)} ${
                          tag.color === c ? "ring-2 ring-nori-h14131a ring-offset-1" : ""
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between gap-2">
                    {confirmDelete === tag.id ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => void remove(tag)}
                      >
                        Delete “{tag.name}”?
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setConfirmDelete(tag.id)}
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        disabled={!editName.trim() || working}
                        onClick={() => void rename(tag)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                  {/* Deleting a tag removes the grouping only. Said plainly,
                      because "delete" next to a list of recordings reasonably
                      reads as though it might delete them. */}
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Deleting a tag keeps every recording — only the grouping goes.
                  </p>
                </div>
              );
            }
            return (
              <div key={tag.id} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!ids.length || working}
                  onClick={() => toggle(tag)}
                  aria-pressed={state === "all"}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-accent disabled:opacity-50"
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      state === "none" ? "border-border" : "border-nori-h14131a bg-nori-h14131a/10"
                    }`}
                  >
                    {working ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : state === "all" ? (
                      <Check className="h-3 w-3 text-nori-h14131a" />
                    ) : state === "some" ? (
                      <Minus className="h-3 w-3 text-nori-h14131a" />
                    ) : null}
                  </span>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tagSwatchClass(tag.color)}`} />
                  <span className="truncate text-sm">{tag.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {tag.recording_count}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Edit tag ${tag.name}`}
                  onClick={() => {
                    setEditing(tag.id);
                    setEditName(tag.name);
                    setConfirmDelete(null);
                  }}
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-nori-h14131a"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
          {!tags.length && (
            <p className="px-1.5 py-2 text-sm text-muted-foreground">
              No tags yet. Name this set below and it becomes one click next time.
            </p>
          )}
        </div>

        <div className="mt-2 border-t border-border pt-2">
          <div className="flex gap-1.5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") create();
              }}
              placeholder="New tag name"
              maxLength={40}
              aria-label="New tag name"
              className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm outline-none placeholder:text-muted-foreground focus:border-nori-h14131a"
            />
            <Button size="sm" disabled={!newName.trim() || busy === "create"} onClick={create}>
              {busy === "create" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                aria-pressed={newColor === c}
                onClick={() => setNewColor(c)}
                className={`h-5 w-5 rounded-full ${tagSwatchClass(c)} ${
                  newColor === c ? "ring-2 ring-nori-h14131a ring-offset-1" : ""
                }`}
              />
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
