/**
 * Resolving a joinable meeting URL for an event.
 *
 * Google only populates `conferenceData` when a conferencing add-on creates the
 * meeting through the Calendar API. Tools that paste a join link into the event
 * text instead — notably the Zoom browser extension's "Make it a Zoom Meeting"
 * button — leave `conferenceData` unset, so those events have no join link at
 * all as far as the API is concerned. This module recovers one.
 *
 * It also fixes the extension's own round-trip: create-event.tsx writes custom
 * conferencing provider links into `location`, which nothing ever read back.
 */

/** Structural shape of the parts of an event we need, so this stays decoupled
 * from the exact googleapis type. `calendar_v3.Schema$Event` satisfies it. */
type MeetingEvent = {
  conferenceData?: {
    entryPoints?: ({ entryPointType?: string | null; uri?: string | null } | null)[] | null;
  } | null;
  hangoutLink?: string | null;
  location?: string | null;
  description?: string | null;
};

const PROVIDER_PATTERNS = [
  "zoom\\.us/(?:j|my|w|s)/[^\\s<>\"']+",
  "meet\\.google\\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}[^\\s<>\"']*",
  "teams\\.microsoft\\.com/l/meetup-join/[^\\s<>\"']+",
  "teams\\.live\\.com/meet/[^\\s<>\"']+",
  "webex\\.com/[^\\s<>\"']+",
  "chime\\.aws/[^\\s<>\"']+",
  "meet\\.jit\\.si/[^\\s<>\"']+",
  "whereby\\.com/[^\\s<>\"']+",
];

const MEETING_URL_PATTERN = new RegExp(`https?://(?:[\\w-]+\\.)*(?:${PROVIDER_PATTERNS.join("|")})`, "i");

const NAMED_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
};

/**
 * `description` comes back as HTML: tags to strip, and `&` encoded as `&amp;`.
 * Left encoded, a matched URL would carry `&amp;` through its query string and
 * pick up a trailing `<br>`.
 */
function toPlainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/gi, (entity) => NAMED_ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function findMeetingUrlInText(value?: string | null): string | undefined {
  if (!value) return undefined;
  const match = MEETING_URL_PATTERN.exec(toPlainText(value));
  // Trim trailing sentence punctuation the greedy character class may have taken.
  return match?.[0].replace(/[.,;:!?)\]}]+$/, "");
}

export function getMeetingUrl(event: MeetingEvent): string | undefined {
  const entryPoints = (event.conferenceData?.entryPoints ?? []).filter(
    (entry): entry is { entryPointType?: string | null; uri?: string | null } => entry != null,
  );

  // Prefer the video entry point explicitly. Google also returns `phone`, `sip`
  // and `more` entries, so taking entryPoints[0] blind can yield a tel: URI.
  const video = entryPoints.find((entry) => entry.entryPointType === "video")?.uri;
  if (video) return video;

  if (event.hangoutLink) return event.hangoutLink;

  // `location` is plain text and is where pasted join links land, so it beats
  // the HTML description.
  return (
    findMeetingUrlInText(event.location) ??
    findMeetingUrlInText(event.description) ??
    entryPoints.find((entry) => entry.uri?.startsWith("http"))?.uri ??
    undefined
  );
}

const PROVIDER_HOSTS: [provider: string, host: RegExp][] = [
  ["zoom", /(^|\.)zoom\.us$/i],
  ["meet", /(^|\.)meet\.google\.com$/i],
  ["teams", /(^|\.)teams\.(?:microsoft|live)\.com$/i],
  ["webex", /(^|\.)webex\.com$/i],
  ["chime", /(^|\.)chime\.aws$/i],
  ["jitsi", /(^|\.)meet\.jit\.si$/i],
  ["whereby", /(^|\.)whereby\.com$/i],
];

/** Stable key for the conferencing provider behind a join URL, so branding
 * harvested from one event can be reused on another. */
export function getMeetingProvider(url?: string | null): string | undefined {
  if (!url) return undefined;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return undefined;
  }
  return PROVIDER_HOSTS.find(([, pattern]) => pattern.test(host))?.[0];
}

/**
 * True when a location field carries nothing but a meeting link.
 *
 * The Zoom browser extension writes the bare join URL into `location`, which as
 * a list accessory is both redundant with the meeting badge and long enough to
 * push other accessories out of the row. A location that merely *contains* a
 * link alongside real detail ("Room B, https://…") is still worth showing.
 */
export function isMeetingUrlOnly(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed === findMeetingUrlInText(trimmed);
}

/** Provider names Google Calendar writes into `location` that duplicate the meeting badge. */
const GENERIC_MEETING_LABELS = new Set([
  "google meet",
  "zoom",
  "zoom meeting",
  "microsoft teams",
  "microsoft teams meeting",
  "webex",
  "webex meeting",
]);

function isGenericMeetingLabel(value: string): boolean {
  return GENERIC_MEETING_LABELS.has(value.trim().toLowerCase());
}

/**
 * Removes standalone meeting links from a comma-separated Calendar location.
 * Conferencing add-ons commonly store "https://…, Room Name" in this field.
 */
export function getDisplayLocation(value?: string | null): string | undefined {
  if (!value) return undefined;
  const locations = value
    .split(",")
    .map((location) => location.trim())
    .filter((location) => location && !isMeetingUrlOnly(location) && !isGenericMeetingLabel(location));
  return locations.length ? locations.join(", ") : undefined;
}
