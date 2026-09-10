import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { getCalendarClient } from "../lib/google";
import { getMeetingUrl } from "../lib/meeting-url";
import { showFailureToast } from "@raycast/utils";
import { calendar_v3 } from "@googleapis/calendar";

const preferences = getPreferenceValues();

const EventActions = ({
  event,
  revalidate,
  calendar,
  isHidden,
  showingHidden,
  hiddenCount,
  onHide,
  onUnhide,
  onToggleShowHidden,
}: {
  event: calendar_v3.Schema$Event;
  calendar: calendar_v3.Schema$CalendarListEntry | null;
  revalidate: () => void;
  isHidden: boolean;
  showingHidden: boolean;
  hiddenCount: number;
  onHide: () => void;
  onUnhide: () => void;
  onToggleShowHidden: () => void;
}) => {
  const meetingUrl = getMeetingUrl(event);
  const meetingAction = {
    title: "Open Meeting",
    url: meetingUrl,
    shortcut: { modifiers: ["cmd"], key: "m" } as Keyboard.Shortcut,
  };
  const eventAction = {
    title: "Open in Google Calendar",
    url: event.htmlLink,
    shortcut: { modifiers: ["cmd"], key: "o" } as Keyboard.Shortcut,
  };
  // Hiding keys off the series, so say so rather than implying one occurrence.
  const isRecurring = Boolean(event.recurringEventId);
  const eventName = event.summary ?? "this event";
  const openCommandJoinsMeeting = preferences.openCommandJoinsMeeting && meetingAction.url;
  const primaryAction = openCommandJoinsMeeting ? meetingAction : eventAction;
  const secondaryAction = openCommandJoinsMeeting ? eventAction : meetingAction;
  return (
    <ActionPanel>
      {primaryAction.url && <Action.OpenInBrowser title={primaryAction.title} url={primaryAction.url} />}
      {secondaryAction.url && (
        <Action.OpenInBrowser
          title={secondaryAction.title}
          url={secondaryAction.url}
          shortcut={secondaryAction.shortcut}
        />
      )}
      <ActionPanel.Section>
        {/* Not ⌘H — macOS claims that to hide the frontmost application. */}
        {isHidden ? (
          <Action
            title={isRecurring ? "Unhide This Series" : "Unhide Event"}
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
            onAction={async () => {
              onUnhide();
              await showToast({ style: Toast.Style.Success, title: `Unhid ${eventName}` });
            }}
          />
        ) : (
          <Action
            title={isRecurring ? "Hide This Series" : "Hide Event"}
            icon={Icon.EyeDisabled}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
            onAction={async () => {
              onHide();
              await showToast({
                style: Toast.Style.Success,
                title: `Hid ${eventName}`,
                message: isRecurring
                  ? "Every occurrence is hidden. Press ⌘⇧E to show hidden events."
                  : "Press ⌘⇧E to show hidden events.",
              });
            }}
          />
        )}
        {(hiddenCount > 0 || showingHidden) && (
          <Action
            title={showingHidden ? "Stop Showing Hidden Events" : `Show Hidden Events (${hiddenCount})`}
            icon={showingHidden ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
            onAction={onToggleShowHidden}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {event.id && (
          <ActionPanel.Submenu
            icon={Icon.CheckCircle}
            title="Change Response Status"
            shortcut={{ modifiers: ["cmd"], key: "r" }}
          >
            {["accepted", "tentative", "declined"].map((status) => {
              const titles = {
                accepted: "Yes",
                tentative: "Maybe",
                declined: "No",
              };
              const messages = {
                accepted: "attending",
                tentative: "maybe",
                declined: "not attending",
              };
              const icon = {
                accepted: Icon.CheckCircle,
                tentative: Icon.CircleDisabled,
                declined: Icon.XMarkCircle,
              };

              // Find current user's response status
              const currentStatus = event.attendees?.find((attendee) => attendee.self)?.responseStatus;
              const isCurrentStatus = status === currentStatus;
              const statusColor =
                isCurrentStatus && status === "accepted"
                  ? Color.Green
                  : isCurrentStatus && status === "tentative"
                    ? Color.Yellow
                    : isCurrentStatus && status === "declined"
                      ? Color.Red
                      : undefined;

              return (
                <Action
                  key={status}
                  title={titles[status as keyof typeof titles]}
                  icon={{
                    source: icon[status as keyof typeof icon],
                    tintColor: statusColor,
                  }}
                  onAction={async () => {
                    const calendarClient = getCalendarClient();
                    try {
                      await showToast({ style: Toast.Style.Animated, title: "Changing response status" });
                      await calendarClient.events.patch({
                        calendarId: calendar?.id ?? "primary",
                        eventId: event.id ?? undefined,
                        requestBody: {
                          attendees: event.attendees?.map((attendee) =>
                            attendee.self ? { ...attendee, responseStatus: status } : attendee,
                          ),
                        },
                      });
                      await showToast({
                        style: Toast.Style.Success,
                        title: `Changed response status to ${messages[status as keyof typeof messages]}`,
                      });
                      revalidate();
                    } catch (error) {
                      await showFailureToast(error, { title: "Failed changing response status" });
                    }
                  }}
                />
              );
            })}
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {event.htmlLink && (
          <Action.CopyToClipboard
            title="Copy Event Link"
            content={event.htmlLink}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        {event.summary && (
          <Action.CopyToClipboard
            title="Copy Event Title"
            content={event.summary}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        )}
        {meetingUrl && (
          <Action.CopyToClipboard
            title="Copy Meeting Link"
            content={meetingUrl}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {event.id && (
          <Action
            title="Delete Event"
            icon={Icon.Trash}
            shortcut={Keyboard.Shortcut.Common.Remove}
            style={Action.Style.Destructive}
            onAction={async () => {
              const isConfirmed = await confirmAlert({
                title: "Delete Event",
                message: "Are you sure you want to delete this event?",
                icon: Icon.Trash,
                primaryAction: {
                  title: "Delete Event",
                  style: Alert.ActionStyle.Destructive,
                },
              });
              if (!isConfirmed) {
                return;
              }

              const calendarClient = getCalendarClient();

              try {
                await showToast({ style: Toast.Style.Animated, title: "Deleting event" });
                await calendarClient.events.delete({
                  calendarId: calendar?.id ?? "primary",
                  eventId: event.id ?? undefined,
                });

                await showToast({ style: Toast.Style.Success, title: "Deleted event" });

                revalidate();
              } catch (error) {
                await showFailureToast(error, { title: "Failed to delete event" });
              }
            }}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
};

export default EventActions;
