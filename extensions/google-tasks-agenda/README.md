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
| `⏎` | Open the task in Google Tasks |
| `⌘⏎` | Mark as done / not done |
| `⌘D` | Show details (notes, list, timestamps) |
| `⌘E` | Edit task (title, date, list, notes) |
| `⌘N` | New task, scheduled today |
| `⌘⇧L` | Hide / show overdue tasks |
| `⌘⇧K` | Hide / show completed tasks |
| `⌘R` | Refresh |
| `⌃X` | Delete task (confirms first) |

Tasks are grouped **Overdue → Today → Tomorrow → Rest of month → later months → No
Date**. The sections run in date order; inside a section, tasks keep the manual
order you dragged them into in Google Tasks, so a month's worth reads the way you
arranged it rather than by date. The dropdown in the search bar narrows
the agenda to a single task list; new tasks then default to that list.

## Notes

- **Tasks have no time of day.** The API stores `due` as a calendar date and ignores
  any time component, so every task is effectively all-day. There is no all-day
  toggle because there is nothing to toggle.
- **Rows carry what the API gives us.** The scheduled date on every dated task (red
  once late, relative while that reads naturally, spelled out under a heading that
  already says the word), a marker for notes, and a marker for anything hanging off
  the task — its `links[]`, or the document or Chat space an assigned task came from.
- **The separate *deadline* cannot be shown.** Google Tasks now keeps a deadline
  alongside the scheduled date — the second chip in its own UI — but the API exposes
  only `due`, "the day that the task should be done, or that the task is visible on
  the calendar grid". Times are gone the same way: "It isn't possible to read or
  write the time that a task is scheduled for using the API."
- **Attachments and stars cannot be shown.** The Tasks API has no `starred` field and
  no attachment list, so a file attached in the Tasks UI is invisible here. Only
  `links[]` and `assignmentInfo` are exposed, and neither covers attachments.
- **Ticking a task off does not move it.** A checked task keeps its place among the
  unchecked ones, marked with a green check and the day it was done, so the list
  looks the same either side of pressing `⌘⏎`. It drops out once it is more than a
  week old, or immediately with `⌘⇧K`.
- **Hiding is remembered between runs.** `⌘⇧L` and `⌘⇧K` persist to local storage, so
  a list you narrowed stays narrowed. Hiding completions also stops fetching them.
  Hiding overdue tasks clears the whole of the past, checked rows included — what
  is left starts today. A completed task with no date has no past to be in, so it
  stays.
- **Editing happens in a form.** Raycast's detail view is read-only, so `⌘E` opens
  the same form used to create a task, pre-filled. Clearing the date unschedules
  the task; changing the list moves it there.
- **Overdue tasks are red**, icon and date alike, so how late something is reads at
  a glance rather than from the section heading.
