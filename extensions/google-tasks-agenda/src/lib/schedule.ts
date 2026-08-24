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

export const COMPLETED_SECTION = "Completed";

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
 * A done task is only worth showing for about a week — long enough to un-tick a
 * mistake or see what the week held, short enough that the section stays small.
 * One that cannot be dated at all is kept — better a stale row than a task that
 * silently vanishes.
 */
/**
 * The oldest completion still worth fetching — the same cutoff the list applies,
 * so the API can drop the rest before it ever reaches us.
 */
export function completedSince(now = new Date()): Date {
  return new Date(startOfDay(now).getTime() - COMPLETED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

export function isRecentlyCompleted(task: Pick<Task, "completed" | "updated">, now = new Date()): boolean {
  const completed = completionDate(task);
  if (!completed) return true;
  return daysBetween(completed, now) <= COMPLETED_WINDOW_DAYS;
}

/** Done is done: a completed task is never late, however old its due date. */
export function isOverdue(task: Pick<Task, "status" | "due">, now = new Date()): boolean {
  if (isCompleted(task)) return false;
  const due = parseDueDate(task.due);
  return due !== undefined && daysBetween(now, due) < 0;
}

/**
 * Section heading for a task. Undated tasks are labelled rather than dropped —
 * a task with no date is still a task.
 */
export function getTaskSection(task: Pick<Task, "status" | "due">, now = new Date()): string {
  if (isCompleted(task)) return COMPLETED_SECTION;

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
 * Chronological, undated last. Within a single day the manual order from the
 * Google Tasks UI is kept — that arrangement is deliberate, and reproducing it
 * here means the two views agree. Across lists there is no shared order to
 * honour, so the user's own ordering of their lists decides.
 */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const dueA = parseDueDate(a.due);
    const dueB = parseDueDate(b.due);

    if (dueA && dueB && dueA.getTime() !== dueB.getTime()) return dueA.getTime() - dueB.getTime();
    if (dueA && !dueB) return -1;
    if (!dueA && dueB) return 1;

    if (a.listId !== b.listId) {
      const byList = (a.listOrder ?? 0) - (b.listOrder ?? 0);
      return byList !== 0 ? byList : a.listTitle.localeCompare(b.listTitle);
    }

    const byPosition = comparePosition(a.position, b.position);
    return byPosition !== 0 ? byPosition : a.title.localeCompare(b.title);
  });
}

/**
 * Groups tasks into sections. Because the input is ordered — open tasks
 * chronologically, then everything already done — first appearance already puts
 * the sections in the right order, Overdue first and Completed last, with no
 * separate section-ordering pass to keep in sync.
 *
 * Done tasks are pulled out of their day: a task that has been ticked off is not
 * overdue, and is no longer part of the agenda.
 */
export function groupTasks(tasks: Task[], now = new Date()): TaskSection[] {
  const open = sortTasks(tasks.filter((task) => !isCompleted(task)));
  // Sorted the same way as everything above it: the list reads chronologically
  // from top to bottom, done or not.
  const done = sortTasks(tasks.filter((task) => isCompleted(task) && isRecentlyCompleted(task, now)));

  const sections: TaskSection[] = [];
  const byName = new Map<string, TaskSection>();

  for (const task of [...open, ...done]) {
    const name = getTaskSection(task, now);
    let section = byName.get(name);
    if (!section) {
      section = { name, tasks: [] };
      byName.set(name, section);
      sections.push(section);
    }
    section.tasks.push(task);
  }

  return sections;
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
 * Google Calendar has no deep link to an individual task, so open the day the
 * task sits on — the closest thing to "show me this in my calendar".
 */
export function calendarDayUrl(due: Date): string {
  return `https://calendar.google.com/calendar/u/0/r/day/${due.getFullYear()}/${due.getMonth() + 1}/${due.getDate()}`;
}

/** Undated tasks appear nowhere in the calendar, so there is no day to open. */
export function taskCalendarUrl(task: Pick<Task, "due">): string | undefined {
  const due = parseDueDate(task.due);
  return due ? calendarDayUrl(due) : undefined;
}

/** Calendar's own Tasks view: every task, in the same order Google shows them. */
export const TASKS_IN_CALENDAR_URL = "https://calendar.google.com/calendar/u/0/r/tasks";

/**
 * The task itself in Google Tasks. `webViewLink` is the task's own page; without
 * it there is still the app, which beats an action that does nothing.
 */
export function taskWebUrl(task: Pick<Task, "webViewLink">): string {
  return task.webViewLink ?? "https://tasks.google.com";
}
