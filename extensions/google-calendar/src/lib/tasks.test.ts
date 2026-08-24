import { test } from "node:test";
import assert from "node:assert/strict";
import { isTask, withoutTasks } from "./tasks";

// Verbatim from events.list for a Google Task that surfaced as an event.
const TASK = {
  id: "0nfp1q1tjk6d6oi8mv7ls1sclf",
  summary: "Performio MCP Ticket",
  description:
    "Changes made to the title, description, or attachments will not be saved. " +
    "To make edits, please go to: https://tasks.google.com/task/5OFcYnlR-kCghV3Z",
};

const MEETING = {
  id: "rc19k2p9qms8ooefc3hmet6nq2_20260825T083000Z",
  summary: "iTools - Retrospective",
  description: "Adding this in as a placeholder for after the sprint",
};

test("recognises a task by its canonical task URL", () => {
  assert.equal(isTask(TASK), true);
});

test("does not mistake a meeting for a task", () => {
  assert.equal(isTask(MEETING), false);
  assert.equal(isTask({ description: null }), false);
  assert.equal(isTask({}), false);
  assert.equal(isTask({ description: "" }), false);
});

test("is not fooled by an unrelated mention of Google Tasks", () => {
  // The marker is the task URL, not the product name, so prose about tasks is safe.
  assert.equal(isTask({ description: "Let's review our Google Tasks backlog" }), false);
  assert.equal(isTask({ description: "See https://tasks.google.com/lists/abc" }), false);
});

test("filters tasks out of a list, preserving order", () => {
  const events = [TASK, MEETING];
  assert.deepEqual(withoutTasks(events), [MEETING]);
  assert.deepEqual(withoutTasks([MEETING]), [MEETING]);
  assert.deepEqual(withoutTasks([TASK]), []);
  assert.deepEqual(withoutTasks([]), []);
});
