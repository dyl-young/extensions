/**
 * Separating real guests from booked resources.
 *
 * Rooms, equipment and other bookable resources appear in an event's `attendees`
 * array alongside people. Google's own UI excludes them from its guest count, so
 * counting the raw array overstates attendance — a 1:1 in a meeting room reads as
 * three guests rather than two.
 */

type Attendee = {
  email?: string | null;
  resource?: boolean | null;
};

/** Calendar resources are provisioned on this domain. */
const RESOURCE_EMAIL_SUFFIX = "@resource.calendar.google.com";

function isResource(attendee: Attendee): boolean {
  // Google sets `resource` on room/equipment attendees, but fall back to the
  // provisioning domain in case the flag is absent from a response.
  if (attendee.resource === true) return true;
  return (attendee.email ?? "").toLowerCase().endsWith(RESOURCE_EMAIL_SUFFIX);
}

/** The human attendees of an event, in their original order. */
export function getGuests<T extends Attendee>(attendees?: T[] | null): T[] {
  return (attendees ?? []).filter((attendee) => attendee != null && !isResource(attendee));
}
