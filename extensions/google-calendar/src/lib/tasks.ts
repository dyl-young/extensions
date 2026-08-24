/**
 * Recognising Google Tasks that surface in the events feed.
 *
 * Tasks are not part of the Calendar API, but non-repeating ones come back from
 * events.list anyway, shaped like ordinary events. Repeating tasks never do:
 * Google does not expand task recurrence into instances the way it does for
 * events, so there is nothing for the feed to return. The result is a feed that
 * shows some of your tasks and silently omits the rest, which is worse than
 * showing none — a list you cannot trust to be complete invites you to trust it.
 *
 * The tell is the description Google injects, pointing at the task's canonical
 * home: "Changes made to the title, description, or attachments will not be
 * saved. To make edits, please go to: https://tasks.google.com/task/<id>".
 * The prose is localised, so match on the URL rather than the sentence.
 */

type DescribedEvent = {
  description?: string | null;
};

const TASK_URL_PREFIX = "https://tasks.google.com/task/";

export function isTask(event: DescribedEvent): boolean {
  return (event.description ?? "").includes(TASK_URL_PREFIX);
}

export function withoutTasks<T extends DescribedEvent>(events: T[]): T[] {
  return events.filter((event) => !isTask(event));
}
