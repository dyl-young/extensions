import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarDayUrl,
  formatDueDate,
  getTaskSection,
  groupTasks,
  isCompleted,
  parseDueDate,
  sortTasks,
  taskCalendarUrl,
  type Task,
} from "./schedule";

const NOW = new Date(2026, 7, 24); // Mon 24 Aug 2026, local

function task(partial: Partial<Task> & { id: string; title: string }): Task {
  return { status: "needsAction", listId: "L", listTitle: "My Tasks", ...partial };
}

test("parses the due date as a calendar date, not an instant", () => {
  // Google always serialises midnight UTC; reading local parts off that instant
  // would land on the 24th for anyone behind UTC.
  const due = parseDueDate("2026-08-25T00:00:00.000Z");
  assert.equal(due?.getFullYear(), 2026);
  assert.equal(due?.getMonth(), 7);
  assert.equal(due?.getDate(), 25, "must stay the 25th regardless of local offset");
});

test("round-trips a due date through the API format", () => {
  assert.equal(formatDueDate(new Date(2026, 7, 25)), "2026-08-25T00:00:00.000Z");
  assert.deepEqual(parseDueDate(formatDueDate(new Date(2026, 0, 1))), new Date(2026, 0, 1));
});

test("treats a missing or malformed due date as undated", () => {
  assert.equal(parseDueDate(undefined), undefined);
  assert.equal(parseDueDate(null), undefined);
  assert.equal(parseDueDate(""), undefined);
  assert.equal(parseDueDate("not a date"), undefined);
});

test("names sections relative to today", () => {
  assert.equal(getTaskSection(new Date(2026, 7, 23), NOW), "Overdue");
  assert.equal(getTaskSection(new Date(2026, 6, 1), NOW), "Overdue");
  assert.equal(getTaskSection(new Date(2026, 7, 24), NOW), "Today");
  assert.equal(getTaskSection(new Date(2026, 7, 25), NOW), "Tomorrow");
  assert.equal(getTaskSection(new Date(2026, 7, 31), NOW), "Rest of August");
  assert.equal(getTaskSection(new Date(2026, 8, 2), NOW), "September");
  assert.equal(getTaskSection(new Date(2027, 0, 5), NOW), "January 2027");
  assert.equal(getTaskSection(undefined, NOW), "No Date");
});

test("distinguishes a future year from the same month this year", () => {
  // Without the year suffix, Aug 2027 would collide with "Rest of August".
  assert.equal(getTaskSection(new Date(2027, 7, 24), NOW), "August 2027");
});

test("sorts chronologically with undated tasks last", () => {
  const tasks = [
    task({ id: "c", title: "no date" }),
    task({ id: "b", title: "later", due: "2026-09-01T00:00:00.000Z" }),
    task({ id: "a", title: "sooner", due: "2026-08-25T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.id),
    ["a", "b", "c"],
  );
});

test("breaks same-day ties alphabetically so order is stable across refreshes", () => {
  const tasks = [
    task({ id: "2", title: "Beta", due: "2026-08-25T00:00:00.000Z" }),
    task({ id: "1", title: "Alpha", due: "2026-08-25T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.title),
    ["Alpha", "Beta"],
  );
});

test("does not mutate the input array", () => {
  const tasks = [
    task({ id: "b", title: "b", due: "2026-09-01T00:00:00.000Z" }),
    task({ id: "a", title: "a", due: "2026-08-25T00:00:00.000Z" }),
  ];
  const order = tasks.map((t) => t.id);
  sortTasks(tasks);
  assert.deepEqual(
    tasks.map((t) => t.id),
    order,
  );
});

test("groups into sections in chronological order, undated last", () => {
  const sections = groupTasks(
    [
      task({ id: "none", title: "someday" }),
      task({ id: "sept", title: "september", due: "2026-09-10T00:00:00.000Z" }),
      task({ id: "late", title: "overdue", due: "2026-08-01T00:00:00.000Z" }),
      task({ id: "today", title: "today", due: "2026-08-24T00:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Overdue", "Today", "September", "No Date"],
  );
  assert.deepEqual(
    sections.map((section) => section.tasks.length),
    [1, 1, 1, 1],
  );
});

test("keeps multiple tasks of the same day in one section", () => {
  const sections = groupTasks(
    [
      task({ id: "1", title: "Alpha", due: "2026-08-24T00:00:00.000Z" }),
      task({ id: "2", title: "Beta", due: "2026-08-24T00:00:00.000Z" }),
    ],
    NOW,
  );
  assert.equal(sections.length, 1);
  assert.deepEqual(
    sections[0].tasks.map((t) => t.title),
    ["Alpha", "Beta"],
  );
});

test("groups an empty list into no sections", () => {
  assert.deepEqual(groupTasks([], NOW), []);
});

test("recognises completed tasks", () => {
  assert.equal(isCompleted({ status: "completed" }), true);
  assert.equal(isCompleted({ status: "needsAction" }), false);
});

test("builds a calendar day URL without zero-padding, as Google expects", () => {
  assert.equal(calendarDayUrl(new Date(2026, 7, 5)), "https://calendar.google.com/calendar/u/0/r/day/2026/8/5");
});

test("has no calendar day to open for an undated task", () => {
  assert.equal(taskCalendarUrl({ due: "2026-08-25T00:00:00.000Z" }) !== undefined, true);
  assert.equal(taskCalendarUrl({}), undefined);
});
