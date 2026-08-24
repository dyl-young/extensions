/**
 * Resolving a joinable meeting URL for an event.
 */

/** Structural shape of the parts of an event we need, so this stays decoupled
 * from the exact googleapis type. `calendar_v3.Schema$Event` satisfies it. */
type MeetingEvent = {
  conferenceData?: {
    entryPoints?: ({ entryPointType?: string | null; uri?: string | null } | null)[] | null;
  } | null;
  hangoutLink?: string | null;
};

export function getMeetingUrl(event: MeetingEvent): string | undefined {
  const entryPoints = (event.conferenceData?.entryPoints ?? []).filter(
    (entry): entry is { entryPointType?: string | null; uri?: string | null } => entry != null,
  );

  // Prefer the video entry point explicitly. Google also returns `phone`, `sip`
  // and `more` entries, so taking entryPoints[0] blind can yield a tel: URI.
  const video = entryPoints.find((entry) => entry.entryPointType === "video")?.uri;
  if (video) return video;

  if (event.hangoutLink) return event.hangoutLink;

  return entryPoints.find((entry) => entry.uri?.startsWith("http"))?.uri ?? undefined;
}
