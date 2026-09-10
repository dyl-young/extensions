/**
 * Ordering and grouping tasks by the date they are scheduled for.
 */

export type Task = {
  id: string;
  title: string;
  /** "needsAction" | "completed" */
  status: string;
  /** RFC3339, but date-only in meaning — see parseDueDate. */
  due?: string;
  completed?: string;
  notes?: string;
  parent?: string;
  updated?: string;
  webViewLink?: string;
  /** Lexicographic, per list: the manual order set by dragging in Google Tasks. */
  position?: string;
  /** Read-only references Google attaches, e.g. the mail a task was made from. */
  links?: { type?: string; description?: string; link?: string }[];
  /** Present when the task was assigned from a Doc or a Chat space. */
  assignmentInfo?: {
    linkToTask?: string;
    surfaceType?: string;
    driveResourceInfo?: { driveFileId?: string; resourceKey?: string };
    spaceInfo?: { space?: string };
  };
  /** The list this task came from; the API returns tasks per list. */
  listId: string;
  listTitle: string;
  /** Where the list sits in the user's own ordering of their lists. */
  listOrder?: number;
};

export type TaskSection = {
  name: string;
  tasks: Task[];
};

/** Completed tasks older than this drop out of the list rather than piling up. */
const COMPLETED_WINDOW_DAYS = 7;

export function isCompleted(task: Pick<Task, "status">): boolean {
  return task.status === "completed";
}

/**
 * Google Tasks has no concept of a time of day: `due` is a calendar date, always
 * serialised as midnight UTC ("2026-08-25T00:00:00.000Z"). Handing that string
 * to `new Date()` and reading local parts moves the task to the previous day for
 * anyone behind UTC, so take the date parts verbatim and build a local date.
 */
export function parseDueDate(due?: string | null): Date | undefined {
  if (!due) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(due);
  if (!match) return undefined;
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

/** Serialises a local date back into the date-only form the API expects. */
export function formatDueDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}T00:00:00.000Z`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysBetween(from: Date, to: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY);
}

/**
 * When a task was ticked off. Google only sets `completed` on tasks completed
 * through the API or the app; `updated` is the nearest stand-in for anything
 * that arrives without it.
 */
export function completionDate(task: Pick<Task, "completed" | "updated">): Date | undefined {
  const stamp = task.completed ?? task.updated;
  if (!stamp) return undefined;
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * The oldest completion still worth fetching — the same cutoff the list applies,
 * so the API can drop the rest before it ever reaches us.
 */
export function completedSince(now = new Date()): Date {
  return new Date(startOfDay(now).getTime() - COMPLETED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * A done task is only worth showing for about a week — long enough to un-tick a
 * mistake or see what the week held, short enough that the list stays small. One
 * that cannot be dated at all is kept — better a stale row than a task that
 * silently vanishes.
 */
export function isRecentlyCompleted(task: Pick<Task, "completed" | "updated">, now = new Date()): boolean {
  const completed = completionDate(task);
  if (!completed) return true;
  return daysBetween(completed, now) <= COMPLETED_WINDOW_DAYS;
}

/** Simply that the day has passed, whether or not the task was done. */
export function isPastDue(task: Pick<Task, "due">, now = new Date()): boolean {
  const due = parseDueDate(task.due);
  return due !== undefined && daysBetween(now, due) < 0;
}

/**
 * Done is done: a completed task is never late, however old its due date. This
 * is the one that decides whether a row reads as a problem — hiding uses
 * isPastDue instead, because a checked task from last week is still last week's
 * business.
 */
export function isOverdue(task: Pick<Task, "status" | "due">, now = new Date()): boolean {
  return !isCompleted(task) && isPastDue(task, now);
}

/**
 * Section heading for a task. Undated tasks are labelled rather than dropped —
 * a task with no date is still a task.
 */
export function getTaskSection(task: Pick<Task, "status" | "due">, now = new Date()): string {
  const due = parseDueDate(task.due);
  if (!due) return "No Date";

  const offset = daysBetween(now, due);
  if (offset < 0) return "Overdue";
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";

  if (due.getFullYear() === now.getFullYear() && due.getMonth() === now.getMonth()) {
    return `Rest of ${due.toLocaleString("default", { month: "long" })}`;
  }
  if (due.getFullYear() === now.getFullYear()) {
    return due.toLocaleString("default", { month: "long" });
  }
  return `${due.toLocaleString("default", { month: "long" })} ${due.getFullYear()}`;
}

/**
 * `position` is a lexicographic string, and only comparable between siblings of
 * the same list. A task without one sorts last rather than winning by accident.
 */
function comparePosition(a?: string, b?: string): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : 1;
}

/**
 * The manual order from the Google Tasks UI, which is what the user actually
 * arranged. Across lists there is no shared order to honour — positions are only
 * comparable between siblings — so the user's own ordering of their lists
 * decides, and the date is left to settle whatever Google gave no position.
 */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.listId !== b.listId) {
      const byList = (a.listOrder ?? 0) - (b.listOrder ?? 0);
      return byList !== 0 ? byList : a.listTitle.localeCompare(b.listTitle);
    }

    const byPosition = comparePosition(a.position, b.position);
    if (byPosition !== 0) return byPosition;

    const dueA = parseDueDate(a.due);
    const dueB = parseDueDate(b.due);
    if (dueA && dueB && dueA.getTime() !== dueB.getTime()) return dueA.getTime() - dueB.getTime();
    if (dueA && !dueB) return -1;
    if (!dueA && dueB) return 1;

    return a.title.localeCompare(b.title);
  });
}

/** A section sits where its earliest task does; an undated one sits last. */
function earliestDue(section: TaskSection): number {
  return section.tasks.reduce((earliest, task) => {
    const due = parseDueDate(task.due);
    return due ? Math.min(earliest, due.getTime()) : earliest;
  }, Infinity);
}

/** What the view is currently choosing not to look at. */
export type Filters = { hideOverdue?: boolean; hideCompleted?: boolean };

/**
 * Hiding is a view concern, not a grouping one, so it happens before grouping
 * and leaves the sections to fall out of whatever survives. Hiding overdue tasks
 * clears the whole of the past — checked or not — because what is being asked
 * for is a list that starts today.
 */
export function applyFilters(tasks: Task[], filters: Filters, now = new Date()): Task[] {
  return tasks.filter((task) => {
    if (filters.hideCompleted && isCompleted(task)) return false;
    if (filters.hideOverdue && isPastDue(task, now)) return false;
    return true;
  });
}

/**
 * Groups tasks into sections. The manual order arranges tasks inside a section;
 * it does not get to decide which section comes first, so the sections are put
 * back in date order afterwards — Overdue first, No Date last.
 *
 * Ticking a task off does not move it: it keeps the place its date and its
 * manual order earned it, so the list a moment after checking something looks
 * like the list a moment before. Only age removes it.
 */
export function groupTasks(tasks: Task[], now = new Date()): TaskSection[] {
  const visible = tasks.filter((task) => !isCompleted(task) || isRecentlyCompleted(task, now));

  const sections: TaskSection[] = [];
  const byName = new Map<string, TaskSection>();

  for (const task of sortTasks(visible)) {
    const name = getTaskSection(task, now);
    let section = byName.get(name);
    if (!section) {
      section = { name, tasks: [] };
      byName.set(name, section);
      sections.push(section);
    }
    section.tasks.push(task);
  }

  return sections.sort((a, b) => earliestDue(a) - earliestDue(b));
}

/**
 * Everything hanging off a task that came from somewhere else: the links Google
 * attaches to a task made from mail, and the document or space an assigned task
 * was assigned from. The Tasks API exposes no attachments, so this is as close
 * as the row can get to "there is something else here".
 */
export function relatedTo(task: Pick<Task, "links" | "assignmentInfo">): string[] {
  const related = (task.links ?? []).map((link) => link.description?.trim() || link.type || "Related link");

  const { surfaceType } = task.assignmentInfo ?? {};
  if (surfaceType === "DOCUMENT") related.push("Assigned from a document");
  else if (surfaceType === "SPACE") related.push("Assigned from a Chat space");
  else if (task.assignmentInfo) related.push("Assigned task");

  return related;
}

/**
 * How a date reads on a row, next to a heading that already says roughly when:
 * relative while that is the natural way to say it, absolute once counting days
 * stops being useful.
 */
export function dueLabel(due: Date, now = new Date()): string {
  const offset = daysBetween(now, due);
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  if (offset === -1) return "Yesterday";
  if (offset < -1) return `${-offset} days ago`;
  return due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** What a done row says in place of its due date. */
export function completedLabel(task: Pick<Task, "completed" | "updated">, now = new Date()): string | undefined {
  const done = completionDate(task);
  if (!done) return undefined;
  const offset = daysBetween(done, now);
  if (offset === 0) return "Done today";
  if (offset === 1) return "Done yesterday";
  return `Done ${done.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}

/**
 * The task itself in Google Tasks. `webViewLink` is the task's own page; without
 * it there is still the app, which beats an action that does nothing.
 */
export function taskWebUrl(task: Pick<Task, "webViewLink">): string {
  return task.webViewLink ?? "https://tasks.google.com";
}
