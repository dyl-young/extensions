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
  /** The list this task came from; the API returns tasks per list. */
  listId: string;
  listTitle: string;
};

export type TaskSection = {
  name: string;
  tasks: Task[];
};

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
 * Section heading for a task. Undated tasks are labelled rather than dropped —
 * a task with no date is still a task.
 */
export function getTaskSection(due: Date | undefined, now = new Date()): string {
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
 * Chronological, undated last, alphabetical within a day so the order is stable
 * between refreshes rather than following the API's `position` field.
 */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const dueA = parseDueDate(a.due);
    const dueB = parseDueDate(b.due);

    if (dueA && dueB && dueA.getTime() !== dueB.getTime()) return dueA.getTime() - dueB.getTime();
    if (dueA && !dueB) return -1;
    if (!dueA && dueB) return 1;

    return a.title.localeCompare(b.title);
  });
}

/**
 * Groups tasks into sections. Because the input is sorted chronologically, first
 * appearance already puts the sections in the right order — Overdue first, No
 * Date last — with no separate section-ordering pass to keep in sync.
 */
export function groupTasks(tasks: Task[], now = new Date()): TaskSection[] {
  const sections: TaskSection[] = [];
  const byName = new Map<string, TaskSection>();

  for (const task of sortTasks(tasks)) {
    const name = getTaskSection(parseDueDate(task.due), now);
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
