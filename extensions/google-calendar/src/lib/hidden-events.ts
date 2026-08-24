/**
 * Hiding events from the list.
 *
 * A daily or weekly event that is never actionable — a standing office day, a
 * placeholder hold — occupies a row in every section and crowds out the meetings
 * you actually came to find. Hiding is local to this extension: nothing is sent
 * to Google and the event is untouched on the calendar.
 */

type HidableEvent = {
  id?: string | null;
  recurringEventId?: string | null;
  summary?: string | null;
};

/** Hidden keys mapped to the summary the event had when it was hidden. */
export type HiddenEvents = Record<string, string>;

/**
 * Keys an event by its series where it has one.
 *
 * Instances of a recurring event each have their own `id` (the series id with a
 * date suffix), so keying on `id` would hide only the occurrence in front of you
 * and none of the future ones — whose ids do not exist yet. `recurringEventId`
 * is stable across the whole series, which is what makes one action enough.
 */
export function getHideKey(event: HidableEvent): string | undefined {
  return event.recurringEventId ?? event.id ?? undefined;
}

export function isEventHidden(event: HidableEvent, hidden: HiddenEvents): boolean {
  const key = getHideKey(event);
  return key !== undefined && Object.prototype.hasOwnProperty.call(hidden, key);
}

/** Returns `hidden` unchanged when there is no usable key or nothing to add. */
export function hideEvent(hidden: HiddenEvents, event: HidableEvent): HiddenEvents {
  const key = getHideKey(event);
  if (key === undefined || isEventHidden(event, hidden)) return hidden;
  return { ...hidden, [key]: event.summary ?? "Untitled Event" };
}

/** Returns `hidden` unchanged when the event was not hidden to begin with. */
export function unhideEvent(hidden: HiddenEvents, event: HidableEvent): HiddenEvents {
  const key = getHideKey(event);
  if (key === undefined || !isEventHidden(event, hidden)) return hidden;
  const next = { ...hidden };
  delete next[key];
  return next;
}

export function visibleEvents<T extends HidableEvent>(events: T[], hidden: HiddenEvents): T[] {
  return events.filter((event) => !isEventHidden(event, hidden));
}
