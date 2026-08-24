# Google Tasks Agenda

Every Google Task from every list, in date order, with one keystroke to tick it off.

## Why this exists

The Google Calendar extension cannot show tasks. Tasks are not part of the Calendar
API — a handful leak into `events.list` as pseudo-events, but only the non-repeating
ones, so any task list built from that source is silently incomplete. This extension
talks to the Tasks API directly instead.

## Setup

The Tasks API needs an OAuth client of your own; the shared Raycast Google app does
not carry the `tasks` scope.

1. Open [Google Cloud Console → Credentials](https://console.developers.google.com/apis/credentials).
2. Enable the **Google Tasks API** for the project.
3. **Create credentials → OAuth client ID**.
   - Application type: **iOS** (required for PKCE)
   - Bundle ID: `com.raycast`
4. Copy the client ID and paste it into the extension's **OAuth Client ID** preference
   the first time you run the command.

## Commands

### List Tasks

| Key | Action |
| --- | --- |
| `⏎` | Mark as done / not done |
| `⌘O` | Open the task's day in Google Calendar |
| `⌘I` | Show details (notes, list, timestamps) |
| `⌘N` | New task, scheduled today |
| `⌘R` | Refresh |
| `⌃X` | Delete task (confirms first) |

Tasks are grouped **Overdue → Today → Tomorrow → Rest of month → later months → No
Date**, chronological throughout.

## Notes

- **Tasks have no time of day.** The API stores `due` as a calendar date and ignores
  any time component, so every task is effectively all-day. There is no all-day
  toggle because there is nothing to toggle.
- **`⌘O` opens the day, not the task.** Google Calendar has no deep link to an
  individual task, so the action opens the day view the task appears on. Undated
  tasks appear nowhere in the calendar, so the action is hidden for them.
- **Completed tasks stay listed** (see the *Show completed tasks* preference) so
  `⏎` can un-tick them.
