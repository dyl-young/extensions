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
| `⏎` | Open Tasks in Google Calendar |
| `⌘⏎` | Mark as done / not done |
| `⌘D` | Show details (notes, list, timestamps) |
| `⌘E` | Edit task (title, date, list, notes) |
| `⌘N` | New task, scheduled today |
| `⌘O` | Open the task in Google Tasks |
| `⌘⇧O` | Open the task's day in Google Calendar |
| `⌘R` | Refresh |
| `⌃X` | Delete task (confirms first) |

Tasks are grouped **Overdue → Today → Tomorrow → Rest of month → later months → No
Date → Completed**, chronological throughout. Within a day, tasks keep the manual
order you dragged them into in Google Tasks. The dropdown in the search bar narrows
the agenda to a single task list; new tasks then default to that list.

## Notes

- **Tasks have no time of day.** The API stores `due` as a calendar date and ignores
  any time component, so every task is effectively all-day. There is no all-day
  toggle because there is nothing to toggle.
- **Rows carry what the API gives us.** Due date (red once late, relative while that
  reads naturally), a marker for notes, and a marker for links — the references
  Google attaches to a task made from mail or a doc.
- **Starred tasks cannot be shown.** The Tasks API has no `starred` field, and no
  attachment list either; `links[]` is the closest thing it exposes.
- **Completed tasks sink to the bottom.** A task that is done is not overdue, so it
  leaves its day and joins the *Completed* section — still in date order, so the
  whole list reads chronologically top to bottom. Only the last week is kept, enough
  to un-tick a mistake without the list filling up with history. Turn the section off
  entirely with the *Show completed tasks* preference.
- **Editing happens in a form.** Raycast's detail view is read-only, so `⌘E` opens
  the same form used to create a task, pre-filled. Clearing the date unschedules
  the task; changing the list moves it there.
- **Overdue tasks are red**, icon and date alike, so how late something is reads at
  a glance rather than from the section heading.
