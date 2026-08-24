import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarDayUrl,
  completionDate,
  formatDueDate,
  getTaskSection,
  groupTasks,
  isCompleted,
  isOverdue,
  isRecentlyCompleted,
  parseDueDate,
  sortTasks,
  taskCalendarUrl,
  taskWebUrl,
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

function due(date: string) {
  return { status: "needsAction", due: `${date}T00:00:00.000Z` };
}

test("names sections relative to today", () => {
  assert.equal(getTaskSection(due("2026-08-23"), NOW), "Overdue");
  assert.equal(getTaskSection(due("2026-07-01"), NOW), "Overdue");
  assert.equal(getTaskSection(due("2026-08-24"), NOW), "Today");
  assert.equal(getTaskSection(due("2026-08-25"), NOW), "Tomorrow");
  assert.equal(getTaskSection(due("2026-08-31"), NOW), "Rest of August");
  assert.equal(getTaskSection(due("2026-09-02"), NOW), "September");
  assert.equal(getTaskSection(due("2027-01-05"), NOW), "January 2027");
  assert.equal(getTaskSection({ status: "needsAction" }, NOW), "No Date");
});

test("distinguishes a future year from the same month this year", () => {
  // Without the year suffix, Aug 2027 would collide with "Rest of August".
  assert.equal(getTaskSection(due("2027-08-24"), NOW), "August 2027");
});

test("sections a done task as completed, whatever its due date", () => {
  assert.equal(getTaskSection({ status: "completed", due: "2026-07-01T00:00:00.000Z" }, NOW), "Completed");
  assert.equal(getTaskSection({ status: "completed" }, NOW), "Completed");
});

test("a task that is done is not overdue", () => {
  const late = "2026-07-01T00:00:00.000Z";
  assert.equal(isOverdue({ status: "needsAction", due: late }, NOW), true);
  assert.equal(isOverdue({ status: "completed", due: late }, NOW), false);
  assert.equal(isOverdue({ status: "needsAction", due: "2026-08-24T00:00:00.000Z" }, NOW), false, "today is not late");
  assert.equal(isOverdue({ status: "needsAction" }, NOW), false, "undated is never late");
});

test("dates a completion, falling back to the last update", () => {
  assert.deepEqual(completionDate({ completed: "2026-08-20T09:00:00.000Z" }), new Date("2026-08-20T09:00:00.000Z"));
  assert.deepEqual(completionDate({ updated: "2026-08-20T09:00:00.000Z" }), new Date("2026-08-20T09:00:00.000Z"));
  assert.equal(completionDate({}), undefined);
  assert.equal(completionDate({ completed: "nonsense" }), undefined);
});

test("keeps completed tasks for a month, then lets them go", () => {
  assert.equal(isRecentlyCompleted({ completed: "2026-08-24T09:00:00.000Z" }, NOW), true);
  assert.equal(isRecentlyCompleted({ completed: "2026-07-25T09:00:00.000Z" }, NOW), true, "30 days is still recent");
  assert.equal(isRecentlyCompleted({ completed: "2026-07-24T09:00:00.000Z" }, NOW), false);
  assert.equal(isRecentlyCompleted({}, NOW), true, "undateable completions are kept rather than hidden");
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

test("puts done tasks in their own section at the bottom, not in Overdue", () => {
  const sections = groupTasks(
    [
      task({
        id: "done",
        title: "done but late",
        status: "completed",
        due: "2026-08-01T00:00:00.000Z",
        completed: "2026-08-20T09:00:00.000Z",
      }),
      task({ id: "late", title: "still late", due: "2026-08-01T00:00:00.000Z" }),
      task({ id: "today", title: "today", due: "2026-08-24T00:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Overdue", "Today", "Completed"],
  );
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["late"],
  );
});

test("drops completed tasks older than a month", () => {
  const sections = groupTasks(
    [
      task({ id: "recent", title: "recent", status: "completed", completed: "2026-08-20T09:00:00.000Z" }),
      task({ id: "ancient", title: "ancient", status: "completed", completed: "2026-05-01T09:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Completed"],
  );
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["recent"],
  );
});

test("orders the completed section most recently done first", () => {
  const sections = groupTasks(
    [
      task({ id: "older", title: "older", status: "completed", completed: "2026-08-10T09:00:00.000Z" }),
      task({ id: "newest", title: "newest", status: "completed", completed: "2026-08-23T09:00:00.000Z" }),
      task({ id: "middle", title: "middle", status: "completed", completed: "2026-08-18T09:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["newest", "middle", "older"],
  );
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

test("always has somewhere to open a task that is not in the calendar", () => {
  assert.equal(taskWebUrl({ webViewLink: "https://tasks.google.com/task/abc" }), "https://tasks.google.com/task/abc");
  assert.equal(taskWebUrl({}), "https://tasks.google.com");
});
