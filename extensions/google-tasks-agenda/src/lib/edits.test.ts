import { test } from "node:test";
import assert from "node:assert/strict";
import { hasChanges, needsMove, taskPatch, type TaskInput } from "./edits";
import type { Task } from "./schedule";

function task(partial: Partial<Task> = {}): Task {
  return { id: "T", title: "Original", status: "needsAction", listId: "L", listTitle: "My Tasks", ...partial };
}

function input(partial: Partial<TaskInput> = {}): TaskInput {
  return { title: "Original", notes: "", due: null, listId: "L", ...partial };
}

test("sends nothing when nothing changed", () => {
  const patch = taskPatch(
    task({ due: "2026-08-25T00:00:00.000Z", notes: "detail" }),
    input({ notes: "detail", due: new Date(2026, 7, 25) }),
  );
  assert.deepEqual(patch, {});
  assert.equal(hasChanges(patch), false);
});

test("sends only the fields that changed", () => {
  assert.deepEqual(taskPatch(task(), input({ title: "Renamed" })), { title: "Renamed" });
  assert.deepEqual(taskPatch(task(), input({ notes: "new detail" })), { notes: "new detail" });
});

test("trims the title and notes before comparing", () => {
  assert.deepEqual(taskPatch(task({ notes: "detail" }), input({ title: "  Original  ", notes: " detail " })), {});
  assert.deepEqual(taskPatch(task(), input({ title: "  Renamed  " })), { title: "Renamed" });
});

test("clears notes with null rather than an empty string", () => {
  assert.deepEqual(taskPatch(task({ notes: "detail" }), input({ notes: "" })), { notes: null });
  assert.deepEqual(taskPatch(task({ notes: "detail" }), input({ notes: "   " })), { notes: null });
});

test("schedules, reschedules and unschedules a task", () => {
  const undated = task();
  assert.deepEqual(taskPatch(undated, input({ due: new Date(2026, 7, 25) })), { due: "2026-08-25T00:00:00.000Z" });

  const dated = task({ due: "2026-08-25T00:00:00.000Z" });
  assert.deepEqual(taskPatch(dated, input({ due: new Date(2026, 8, 1) })), { due: "2026-09-01T00:00:00.000Z" });
  assert.deepEqual(taskPatch(dated, input({ due: null })), { due: null });
});

test("leaves the date alone when the same day arrives in another form", () => {
  // Google hands back a full timestamp; the picker hands back a local midnight.
  const dated = task({ due: "2026-08-25T12:34:56.000Z" });
  assert.deepEqual(taskPatch(dated, input({ due: new Date(2026, 7, 25) })), {});
});

test("does not try to unschedule a task that was never scheduled", () => {
  assert.deepEqual(taskPatch(task(), input({ due: null })), {});
});

test("treats a list change as a move, not a patch", () => {
  const original = task();
  assert.equal(needsMove(original, input({ listId: "L" })), false);
  assert.equal(needsMove(original, input({ listId: "OTHER" })), true);
  // The list is part of the task's address, so it never shows up in the body.
  assert.deepEqual(taskPatch(original, input({ listId: "OTHER" })), {});
});
