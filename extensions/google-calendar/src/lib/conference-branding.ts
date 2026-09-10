import { getMeetingProvider } from "./meeting-url";

/**
 * Provider icon/name harvested from events that *do* carry conferenceData.
 *
 * Google only supplies `conferenceSolution.iconUri` for meetings created through
 * a conferencing add-on. Events whose join link was merely pasted into the text
 * have no branding at all, so they would fall back to a generic camera glyph and
 * look inconsistent next to native rows. Since a typical calendar mixes both
 * kinds, we can lift the real icon off the add-on events and reuse it.
 */
export type ConferenceBranding = Record<string, { iconUri?: string; name?: string }>;

type BrandedEvent = {
  conferenceData?: {
    conferenceSolution?: { iconUri?: string | null; name?: string | null } | null;
    entryPoints?: ({ entryPointType?: string | null; uri?: string | null } | null)[] | null;
  } | null;
};

/**
 * Returns `cached` unchanged (same reference) when the events add nothing new,
 * so callers can persist the result without re-render loops.
 */
export function mergeConferenceBranding(cached: ConferenceBranding, events: BrandedEvent[]): ConferenceBranding {
  let merged = cached;

  for (const event of events) {
    const solution = event.conferenceData?.conferenceSolution;
    if (!solution?.iconUri) continue;

    const videoUri = event.conferenceData?.entryPoints?.find((entry) => entry?.entryPointType === "video")?.uri;
    const provider = getMeetingProvider(videoUri);
    if (!provider || merged[provider]?.iconUri) continue;

    if (merged === cached) merged = { ...cached };
    merged[provider] = { iconUri: solution.iconUri, name: solution.name ?? undefined };
  }

  return merged;
}
