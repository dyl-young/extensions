/**
 * Turning what a form holds into what the API should be told.
 */

import { formatDueDate, parseDueDate, type Task } from "./schedule";

/** The editable shape of a task, as the form holds it. */
export type TaskInput = {
  title: string;
  notes: string;
  /** null means "no date" — the picker was cleared. */
  due: Date | null;
  listId: string;
};

/** Null clears a field; an absent key leaves it alone. */
export type TaskPatch = {
  title?: string;
  notes?: string | null;
  due?: string | null;
};

/**
 * Only the fields that actually changed. Sending the whole task back would
 * bump `updated` on every save, which is what the Completed section sorts by
 * when Google has not stamped `completed` — so an untouched save would shuffle
 * the list for no reason.
 */
export function taskPatch(task: Task, input: TaskInput): TaskPatch {
  const patch: TaskPatch = {};

  const title = input.title.trim();
  if (title !== task.title) patch.title = title;

  const notes = input.notes.trim();
  if (notes !== (task.notes?.trim() ?? "")) patch.notes = notes === "" ? null : notes;

  // Compare the dates themselves: the same day can arrive in more than one
  // string form, and rewriting it would be a change that isn't one.
  const wasDue = parseDueDate(task.due);
  if (input.due) {
    const due = formatDueDate(input.due);
    if (!wasDue || due !== formatDueDate(wasDue)) patch.due = due;
  } else if (wasDue) {
    patch.due = null;
  }

  return patch;
}

export function hasChanges(patch: TaskPatch): boolean {
  return Object.keys(patch).length > 0;
}

/** Lists are not a field on the task; changing one is a move, not a patch. */
export function needsMove(task: Pick<Task, "listId">, input: Pick<TaskInput, "listId">): boolean {
  return input.listId !== task.listId;
}
