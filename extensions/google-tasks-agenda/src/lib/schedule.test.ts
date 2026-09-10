import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFilters,
  completedLabel,
  completedSince,
  completionDate,
  formatDueDate,
  dueLabel,
  getTaskSection,
  groupTasks,
  isCompleted,
  isOverdue,
  isPastDue,
  isRecentlyCompleted,
  parseDueDate,
  relatedTo,
  sortTasks,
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

test("sections a done task by its date, like any other", () => {
  // Checking a task off must not move it, so its section cannot depend on status.
  assert.equal(getTaskSection({ status: "completed", due: "2026-07-01T00:00:00.000Z" }, NOW), "Overdue");
  assert.equal(getTaskSection({ status: "completed", due: "2026-08-24T00:00:00.000Z" }, NOW), "Today");
  assert.equal(getTaskSection({ status: "completed" }, NOW), "No Date");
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

test("keeps completed tasks for a week, then lets them go", () => {
  assert.equal(isRecentlyCompleted({ completed: "2026-08-24T09:00:00.000Z" }, NOW), true);
  assert.equal(isRecentlyCompleted({ completed: "2026-08-17T09:00:00.000Z" }, NOW), true, "7 days is still recent");
  assert.equal(isRecentlyCompleted({ completed: "2026-08-16T09:00:00.000Z" }, NOW), false);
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

test("keeps the manual Google Tasks order within a day", () => {
  const tasks = [
    task({ id: "2", title: "Alpha", due: "2026-08-25T00:00:00.000Z", position: "00000000000000000002" }),
    task({ id: "1", title: "Beta", due: "2026-08-25T00:00:00.000Z", position: "00000000000000000001" }),
  ];
  // Dragged order wins over the alphabet: the arrangement is deliberate.
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.title),
    ["Beta", "Alpha"],
  );
});

test("falls back to the alphabet when there is no manual order to keep", () => {
  const tasks = [
    task({ id: "2", title: "Beta", due: "2026-08-25T00:00:00.000Z" }),
    task({ id: "1", title: "Alpha", due: "2026-08-25T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.title),
    ["Alpha", "Beta"],
  );
});

test("sorts a task with no position after one that has it", () => {
  const tasks = [
    task({ id: "none", title: "Zulu", due: "2026-08-25T00:00:00.000Z" }),
    task({ id: "placed", title: "Alpha", due: "2026-08-25T00:00:00.000Z", position: "00000000000000000009" }),
  ];
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.id),
    ["placed", "none"],
  );
});

test("orders same-day tasks from different lists by the user's list order", () => {
  const due = "2026-08-25T00:00:00.000Z";
  const tasks = [
    task({ id: "second", title: "Alpha", due, listId: "B", listTitle: "admin", listOrder: 1, position: "0001" }),
    task({ id: "first", title: "Zulu", due, listId: "A", listTitle: "My Tasks", listOrder: 0, position: "0009" }),
  ];
  // Positions are only comparable within a list, so they must not decide here.
  assert.deepEqual(
    sortTasks(tasks).map((t) => t.id),
    ["first", "second"],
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

test("arranges a multi-day section by hand, not by date", () => {
  // September holds two days; the manual order decides which comes first.
  const sections = groupTasks(
    [
      task({ id: "later", title: "later", due: "2026-09-02T00:00:00.000Z", position: "0001" }),
      task({ id: "sooner", title: "sooner", due: "2026-09-01T00:00:00.000Z", position: "0002" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["later", "sooner"],
  );
});

test("keeps the sections themselves in date order", () => {
  // Arranging tasks by hand must not let a later day float above an earlier one.
  const sections = groupTasks(
    [
      task({ id: "sept", title: "sept", due: "2026-09-10T00:00:00.000Z", position: "0001" }),
      task({ id: "none", title: "none", position: "0002" }),
      task({ id: "today", title: "today", due: "2026-08-24T00:00:00.000Z", position: "0003" }),
      task({ id: "late", title: "late", due: "2026-08-01T00:00:00.000Z", position: "0004" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Overdue", "Today", "September", "No Date"],
  );
});

test("groups an empty list into no sections", () => {
  assert.deepEqual(groupTasks([], NOW), []);
});

test("leaves a checked task exactly where it was", () => {
  const day = "2026-08-24T00:00:00.000Z";
  const before = [
    task({ id: "first", title: "first", due: day, position: "0001" }),
    task({ id: "second", title: "second", due: day, position: "0002" }),
    task({ id: "third", title: "third", due: day, position: "0003" }),
  ];
  const order = (tasks: Task[]) => groupTasks(tasks, NOW)[0].tasks.map((t) => t.id);

  // Checking the middle one is the only difference between these two lists.
  const after = before.map((t) =>
    t.id === "second" ? { ...t, status: "completed", completed: "2026-08-24T09:00:00.000Z" } : t,
  );
  assert.deepEqual(order(after), order(before));
});

test("drops completed tasks older than a week", () => {
  const day = "2026-08-24T00:00:00.000Z";
  const sections = groupTasks(
    [
      task({ id: "open", title: "open", due: day }),
      task({ id: "recent", title: "recent", status: "completed", due: day, completed: "2026-08-20T09:00:00.000Z" }),
      task({ id: "ancient", title: "ancient", status: "completed", due: day, completed: "2026-05-01T09:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["open", "recent"],
  );
});

test("mingles done and open tasks in one order", () => {
  const day = "2026-08-24T00:00:00.000Z";
  const done = { status: "completed", completed: "2026-08-23T09:00:00.000Z" };
  const sections = groupTasks(
    [
      task({ id: "third", title: "third", due: day, position: "0003" }),
      task({ id: "first", title: "first", due: day, position: "0001", ...done }),
      task({ id: "second", title: "second", due: day, position: "0002" }),
    ],
    NOW,
  );
  assert.equal(sections.length, 1, "a checked task stays in its day rather than starting a section");
  assert.deepEqual(
    sections[0].tasks.map((t) => t.id),
    ["first", "second", "third"],
  );
});

test("says how a date reads on a row", () => {
  assert.equal(dueLabel(new Date(2026, 7, 24), NOW), "Today");
  assert.equal(dueLabel(new Date(2026, 7, 25), NOW), "Tomorrow");
  assert.equal(dueLabel(new Date(2026, 7, 23), NOW), "Yesterday");
  assert.equal(dueLabel(new Date(2026, 7, 18), NOW), "6 days ago");
  // Past the point where counting days helps, the label is just the date — how
  // Intl spells that is its business, not this test's.
  const later = new Date(2026, 8, 2);
  assert.equal(
    dueLabel(later, NOW),
    later.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
  );
});

test("says when a done task was done", () => {
  assert.equal(completedLabel({ completed: "2026-08-24T09:00:00.000Z" }, NOW), "Done today");
  assert.equal(completedLabel({ completed: "2026-08-23T09:00:00.000Z" }, NOW), "Done yesterday");
  const done = new Date("2026-08-19T09:00:00.000Z");
  const spelled = done.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  assert.equal(completedLabel({ completed: done.toISOString() }, NOW), `Done ${spelled}`);
  assert.equal(completedLabel({}, NOW), undefined);
});

test("asks the API for exactly the completions it will show", () => {
  // The cutoff the request carries has to match the one the list applies, or the
  // window would quietly differ between what is fetched and what is displayed.
  const since = completedSince(NOW);
  assert.equal(isRecentlyCompleted({ completed: since.toISOString() }, NOW), true);
  assert.equal(isRecentlyCompleted({ completed: new Date(since.getTime() - 1000).toISOString() }, NOW), false);
});

test("names whatever hangs off a task", () => {
  assert.deepEqual(relatedTo({}), [], "most tasks have nothing attached");
  assert.deepEqual(relatedTo({ links: [{ type: "email", description: "Re: invoice" }] }), ["Re: invoice"]);
  assert.deepEqual(relatedTo({ links: [{ type: "email" }] }), ["email"], "falls back to the type");
  assert.deepEqual(relatedTo({ links: [{}] }), ["Related link"], "and to something readable");
  assert.deepEqual(relatedTo({ assignmentInfo: { surfaceType: "DOCUMENT" } }), ["Assigned from a document"]);
  assert.deepEqual(relatedTo({ assignmentInfo: { surfaceType: "SPACE" } }), ["Assigned from a Chat space"]);
  assert.deepEqual(relatedTo({ assignmentInfo: { linkToTask: "https://docs.google.com/x" } }), ["Assigned task"]);
});

test("hides what the view is not looking at", () => {
  const tasks = [
    task({ id: "late", title: "late", due: "2026-08-01T00:00:00.000Z" }),
    task({ id: "today", title: "today", due: "2026-08-24T00:00:00.000Z" }),
    task({ id: "done", title: "done", status: "completed", completed: "2026-08-23T09:00:00.000Z" }),
  ];
  const ids = (filters: Parameters<typeof applyFilters>[1]) => applyFilters(tasks, filters, NOW).map((t) => t.id);

  assert.deepEqual(ids({}), ["late", "today", "done"], "no filter hides nothing");
  assert.deepEqual(ids({ hideOverdue: true }), ["today", "done"], "an undated completion has no past to be in");
  assert.deepEqual(ids({ hideCompleted: true }), ["late", "today"]);
  assert.deepEqual(ids({ hideOverdue: true, hideCompleted: true }), ["today"]);
});

test("hiding overdue tasks clears the past, checked or not", () => {
  const late = { due: "2026-08-01T00:00:00.000Z" };
  const done = task({ id: "done", title: "done", status: "completed", completed: "2026-08-23T09:00:00.000Z", ...late });
  const undatedDone = task({
    id: "undated",
    title: "undated",
    status: "completed",
    completed: "2026-08-23T09:00:00.000Z",
  });

  assert.deepEqual(applyFilters([done], { hideOverdue: true }, NOW), [], "a checked task from last week is still past");
  // Being done is not itself a date, so an undated one has no past to be in.
  assert.deepEqual(applyFilters([undatedDone], { hideOverdue: true }, NOW), [undatedDone]);
  // The row styling keeps the older meaning: done is not late, so it is not red.
  assert.equal(isOverdue(done, NOW), false);
  assert.equal(isPastDue(done, NOW), true);
});

test("recognises completed tasks", () => {
  assert.equal(isCompleted({ status: "completed" }), true);
  assert.equal(isCompleted({ status: "needsAction" }), false);
});

test("always has somewhere to open a task that is not in the calendar", () => {
  assert.equal(taskWebUrl({ webViewLink: "https://tasks.google.com/task/abc" }), "https://tasks.google.com/task/abc");
  assert.equal(taskWebUrl({}), "https://tasks.google.com");
});
