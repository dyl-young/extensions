import { Color, getPreferenceValues, Icon, LaunchProps, List } from "@raycast/api";
import { useEvents, withGoogleAPIs } from "./lib/google";
import { calendar_v3 } from "@googleapis/calendar";
import { formatRecurrence } from "./lib/utils";
import { truncate } from "./lib/text";
import { getGuests } from "./lib/attendees";
import { withoutTasks } from "./lib/tasks";
import { isAllDayEvent } from "./lib/events";
import { hideEvent, isEventHidden, unhideEvent, visibleEvents, type HiddenEvents } from "./lib/hidden-events";
import { getDisplayLocation, getMeetingUrl, getMeetingProvider } from "./lib/meeting-url";
import { mergeConferenceBranding, type ConferenceBranding } from "./lib/conference-branding";
import useCalendars from "./hooks/useCalendars";
import { useState, useMemo, useEffect } from "react";
import { useCachedState } from "@raycast/utils";
import EventActions from "./components/EventActions";
import CalendarSelector from "./components/CalendarSelector";

function getAccessories(
  event: calendar_v3.Schema$Event,
  showLocation: boolean,
  branding: ConferenceBranding,
  isHidden: boolean,
) {
  const accessories = new Array<List.Item.Accessory>();

  // Only reachable while "Show Hidden Events" is on, so mark why it is here.
  if (isHidden) {
    accessories.push({ icon: Icon.EyeDisabled, tooltip: "Hidden — press ⌘⇧H to unhide" });
  }

  // Conferencing add-ons can store both the join link and room name in this
  // comma-separated field. The link duplicates the meeting badge.
  const displayLocation = getDisplayLocation(event.location);
  if (showLocation && displayLocation) {
    accessories.push({
      text: truncate(displayLocation),
      icon: Icon.Pin,
      tooltip: `Location: ${displayLocation}`,
    });
  }

  if (event.recurrence || event.recurringEventId) {
    const accessory: List.Item.Accessory = {
      icon: Icon.Repeat,
      tooltip: event.recurrence ? formatRecurrence(event.recurrence) : undefined,
    };
    accessories.push(accessory);
  }

  // Booked rooms and equipment sit in `attendees` next to people; counting them
  // overstates attendance and disagrees with Google's own guest count.
  const guests = getGuests(event.attendees);
  if (guests.length) {
    const accessory: List.Item.Accessory = {
      text: `${guests.length}`,
      icon: Icon.Person,
      tooltip: guests.map((attendee) => `${attendee.email} (${attendee.responseStatus})`).join("\n"),
    };
    accessories.push(accessory);
  }

  // Last, so the join affordance sits at the row's right edge — a fixed place to
  // look for it rather than one that shifts with the other accessories.
  const meetingUrl = getMeetingUrl(event);
  if (meetingUrl) {
    const solution = event.conferenceData?.conferenceSolution;
    const provider = getMeetingProvider(meetingUrl);
    const harvested = provider ? branding[provider] : undefined;
    const name = solution?.name ?? harvested?.name;
    accessories.push({
      icon: solution?.iconUri ?? harvested?.iconUri ?? Icon.Video,
      tooltip: name ? `Conference: ${name}` : "Meeting link available",
    });
  }

  return accessories;
}

function getStatusColor(event: calendar_v3.Schema$Event) {
  const status = event.attendees?.find((attendee) => attendee.self)?.responseStatus;
  switch (status) {
    case "accepted":
      return Color.Green;
    case "tentative":
      return Color.Yellow;
    case "declined":
      return Color.Red;
    default:
      return Color.SecondaryText;
  }
}

function getStatusIcon(event: calendar_v3.Schema$Event) {
  const status = event.attendees?.find((attendee) => attendee.self)?.responseStatus;
  switch (status) {
    case "accepted":
      return Icon.CheckCircle;
    case "tentative":
      return Icon.CircleDisabled;
    case "declined":
      return Icon.XMarkCircle;
    default:
      return Icon.QuestionMarkCircle;
  }
}

function getStatusTooltip(event: calendar_v3.Schema$Event) {
  const status = event.attendees?.find((attendee) => attendee.self)?.responseStatus;
  return `Status: ${status ?? "-"}`;
}

function getIcon(event: calendar_v3.Schema$Event) {
  // All-day events get their own glyph so they are distinguishable at a glance
  // from the timed meetings around them. The tint still carries response status,
  // so nothing is lost by swapping the shape.
  const allDay = isAllDayEvent(event);
  return {
    value: {
      source: allDay ? Icon.Calendar : getStatusIcon(event),
      tintColor: getStatusColor(event),
    },
    tooltip: allDay ? `All day · ${getStatusTooltip(event)}` : getStatusTooltip(event),
  };
}

export function getEventSection(date: Date, now = new Date()) {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const startOfNextWeek = new Date(now);
  const daysUntilNextMonday = (8 - now.getDay()) % 7 || 7;
  startOfNextWeek.setDate(now.getDate() + daysUntilNextMonday);
  startOfNextWeek.setHours(0, 0, 0, 0);
  const endOfNextWeek = new Date(startOfNextWeek);
  endOfNextWeek.setDate(startOfNextWeek.getDate() + 7);

  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return "Today";
  } else if (
    date.getFullYear() === tomorrow.getFullYear() &&
    date.getMonth() === tomorrow.getMonth() &&
    date.getDate() === tomorrow.getDate()
  ) {
    return "Tomorrow";
  } else if (date >= startOfNextWeek && date < endOfNextWeek) {
    return "Next Week";
  } else if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()) {
    return `Rest of ${date.toLocaleString("default", { month: "long" })}`;
  } else if (date.getFullYear() === now.getFullYear()) {
    // Group by month name
    return date.toLocaleString("default", { month: "long" });
  } else {
    // Group by month and year
    return date.toLocaleString("default", { month: "long", year: "numeric" });
  }
}

function Command(props: LaunchProps) {
  const { calendarId } = (props.launchContext ?? {}) as { calendarId?: string };
  const { showLocation } = getPreferenceValues<Preferences.ListEvents>();
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(calendarId ?? null);
  const { data, isLoading, pagination, revalidate } = useEvents(selectedCalendarId);
  const { data: calendars, isLoading: calendarsIsLoading, revalidate: revalidateCalendars } = useCalendars();
  const [cachedBranding, setCachedBranding] = useCachedState<ConferenceBranding>("conference-branding", {});
  const [hiddenEvents, setHiddenEvents] = useCachedState<HiddenEvents>("hidden-events", {});
  const [showingHidden, setShowingHidden] = useCachedState("showing-hidden-events", false);

  // Branding is harvested from the unfiltered set: an event being hidden is no
  // reason to forget its provider's icon.
  const branding = useMemo(() => mergeConferenceBranding(cachedBranding, data ?? []), [cachedBranding, data]);
  useEffect(() => {
    if (branding !== cachedBranding) setCachedBranding(branding);
  }, [branding, cachedBranding, setCachedBranding]);

  const selectedCalendar = useMemo(() => {
    const allCalendars = [...(calendars?.selected ?? []), ...(calendars?.unselected ?? [])];
    const primaryCalendar = allCalendars.find((calendar) => calendar.primary);
    const selected =
      selectedCalendarId && selectedCalendarId !== "primary"
        ? allCalendars.find((calendar) => calendar.id === selectedCalendarId)
        : primaryCalendar;
    return selected ?? null;
  }, [calendars, selectedCalendarId]);

  const listedEvents = useMemo(() => {
    // Only non-repeating tasks reach events.list, so the ones that show up are an
    // incomplete subset of your real task list. "Show Hidden Events" does not bring
    // them back — they are noise, not something deliberately hidden.
    const all = withoutTasks(data ?? []);
    return showingHidden ? all : visibleEvents(all, hiddenEvents);
  }, [data, hiddenEvents, showingHidden]);

  const sections = listedEvents.reduce(
    (acc, event) => {
      const date = new Date(event.start?.dateTime ?? (event.start?.date ? `${event.start.date}T00:00:00` : ""));
      const now = new Date();
      const section = getEventSection(date, now);

      if (!acc[section]) {
        acc[section] = [];
      }
      acc[section].push(event);
      return acc;
    },
    {} as Record<string, calendar_v3.Schema$Event[]>,
  );

  const getSectionTime = (section: string) => {
    const firstEvent = sections[section]?.[0];
    const dateStr =
      firstEvent?.start?.dateTime ?? (firstEvent?.start?.date ? `${firstEvent.start.date}T00:00:00` : undefined);
    return dateStr ? new Date(dateStr).getTime() : 0;
  };

  // Sort sections by date
  const sectionOrder = Object.keys(sections).sort((a, b) => {
    if (a === "Today") return -1;
    if (b === "Today") return 1;
    if (a === "Tomorrow") return -1;
    if (b === "Tomorrow") return 1;
    if (a === "Next Week") return -1;
    if (b === "Next Week") return 1;

    return getSectionTime(a) - getSectionTime(b);
  });

  const formatEventTime = (event: calendar_v3.Schema$Event, section: string) => {
    const startDate = new Date(event.start?.dateTime ?? (event.start?.date ? `${event.start.date}T00:00:00` : ""));
    const endDate = new Date(event.end?.dateTime ?? (event.end?.date ? `${event.end.date}T00:00:00` : ""));

    // For Today or Tomorrow, show only time
    if (section === "Today" || section === "Tomorrow") {
      if (isAllDayEvent(event)) {
        return "All day";
      } else {
        return `${startDate.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })} - ${endDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      }
    }

    // For month sections, show weekday and date
    return startDate.toLocaleDateString(undefined, { weekday: "long", day: "numeric" });
  };

  return (
    <List
      isLoading={isLoading || calendarsIsLoading}
      pagination={pagination}
      searchBarAccessory={
        <CalendarSelector
          calendars={calendars ?? []}
          onCalendarChange={setSelectedCalendarId}
          storeValue={typeof calendarId === "undefined"}
          defaultValue={calendarId}
        />
      }
    >
      {sectionOrder.map((section) => {
        const events = sections[section];
        if (!events?.length) return null;

        return (
          <List.Section key={section} title={section}>
            {events.map((event) => (
              <List.Item
                key={event.id}
                icon={getIcon(event)}
                title={event.summary ?? "Untitled Event"}
                subtitle={formatEventTime(event, section)}
                accessories={getAccessories(event, showLocation, branding, isEventHidden(event, hiddenEvents))}
                actions={
                  <EventActions
                    event={event}
                    calendar={selectedCalendar}
                    isHidden={isEventHidden(event, hiddenEvents)}
                    showingHidden={showingHidden}
                    hiddenCount={Object.keys(hiddenEvents).length}
                    onHide={() => setHiddenEvents(hideEvent(hiddenEvents, event))}
                    onUnhide={() => setHiddenEvents(unhideEvent(hiddenEvents, event))}
                    onToggleShowHidden={() => setShowingHidden(!showingHidden)}
                    revalidate={() => {
                      revalidate();
                      revalidateCalendars();
                    }}
                  />
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

export default withGoogleAPIs(Command);
