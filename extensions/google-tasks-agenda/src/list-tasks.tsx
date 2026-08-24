import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { withGoogleTasks } from "./api/oauth";
import { deleteTask, fetchAgenda, toggleTask, type TaskList } from "./api/tasks";
import {
  COMPLETED_SECTION,
  TASKS_IN_CALENDAR_URL,
  completedLabel,
  dueLabel,
  groupTasks,
  isCompleted,
  isOverdue,
  parseDueDate,
  taskCalendarUrl,
  taskWebUrl,
  type Task,
} from "./lib/schedule";
import TaskDetail from "./components/TaskDetail";
import TaskForm from "./components/TaskForm";
import TaskListDropdown, { ALL_LISTS } from "./components/TaskListDropdown";

const EMPTY = { lists: [] as TaskList[], tasks: [] as Task[] };

function taskIcon(task: Task) {
  if (isCompleted(task)) return { source: Icon.CheckCircle, tintColor: Color.Green };
  // Overdue reads as red throughout — icon and date alike.
  return { source: Icon.Circle, tintColor: isOverdue(task) ? Color.Red : Color.SecondaryText };
}

/** Google labels its own links "Related link" when they carry no description. */
function linksTooltip(links: NonNullable<Task["links"]>): string {
  return links.map((link) => link.description?.trim() || link.type || "Related link").join("\n");
}

function accessories(task: Task, sectionName: string, showListName: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  const due = parseDueDate(task.due);

  // The heading already says Today, Tomorrow and Completed; anywhere else the
  // date earns its place on the row, in red when the task is late.
  if (due && sectionName !== "Today" && sectionName !== "Tomorrow" && sectionName !== COMPLETED_SECTION) {
    items.push({
      text: { value: dueLabel(due), color: isOverdue(task) ? Color.Red : Color.SecondaryText },
      tooltip: `Scheduled ${due.toLocaleDateString(undefined, { dateStyle: "full" })}`,
    });
  }
  if (task.notes?.trim()) {
    items.push({ icon: Icon.Text, tooltip: task.notes.trim() });
  }
  // The API exposes no attachments, but a task made from mail or a doc carries
  // links — the nearest thing to "there is something attached to this".
  if (task.links?.length) {
    items.push({ icon: Icon.Link, tooltip: linksTooltip(task.links) });
  }
  if (showListName) {
    items.push({ tag: task.listTitle });
  }
  return items;
}

function Command() {
  const { showCompleted } = getPreferenceValues<Preferences>();
  const [listId, setListId] = useState<string>(ALL_LISTS);

  const { data, isLoading, revalidate, mutate } = useCachedPromise(
    // withGoogleTasks guarantees a token before this renders, so there is no
    // authorize() call to make here.
    (withCompleted: boolean) => fetchAgenda(withCompleted),
    [showCompleted],
    { initialData: EMPTY, failureToastOptions: { title: "Could not load tasks" } },
  );

  const visible = listId === ALL_LISTS ? data.tasks : data.tasks.filter((task) => task.listId === listId);
  const sections = groupTasks(visible);
  // The list name only informs when the view is actually mixing lists.
  const showListName = listId === ALL_LISTS && data.lists.length > 1;
  // A filtered view is a statement of intent: new tasks belong in that list.
  const selectedListId = listId === ALL_LISTS ? undefined : listId;

  async function onToggle(task: Task) {
    const done = isCompleted(task);
    try {
      await mutate(toggleTask(task), {
        // Ticking a task should feel instant; the request confirms it afterwards.
        optimisticUpdate(current) {
          return {
            ...current,
            tasks: current.tasks.map((candidate) =>
              candidate.id === task.id ? { ...candidate, status: done ? "needsAction" : "completed" } : candidate,
            ),
          };
        },
        shouldRevalidateAfter: true,
      });
      await showToast({
        style: Toast.Style.Success,
        title: done ? `Reopened ${task.title}` : `Completed ${task.title}`,
      });
    } catch (error) {
      await showFailureToast(error, { title: done ? "Could not reopen task" : "Could not complete task" });
    }
  }

  async function onDelete(task: Task) {
    const confirmed = await confirmAlert({
      title: `Delete "${task.title}"?`,
      message: "This removes the task from Google Tasks and cannot be undone.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    try {
      await mutate(deleteTask(task), {
        optimisticUpdate(current) {
          return { ...current, tasks: current.tasks.filter((candidate) => candidate.id !== task.id) };
        },
        shouldRevalidateAfter: true,
      });
      await showToast({ style: Toast.Style.Success, title: `Deleted ${task.title}` });
    } catch (error) {
      await showFailureToast(error, { title: "Could not delete task" });
    }
  }

  // `showDetails` is false when building the panel for the detail view itself —
  // otherwise the target would recurse into another detail view forever.
  function actionsFor(task: Task, showDetails = true) {
    const calendarUrl = taskCalendarUrl(task);
    const done = isCompleted(task);

    return (
      <ActionPanel>
        <Action.OpenInBrowser title="Open Tasks in Google Calendar" icon={Icon.Calendar} url={TASKS_IN_CALENDAR_URL} />
        <Action
          title={done ? "Mark as Not Done" : "Mark as Done"}
          icon={done ? Icon.Circle : Icon.CheckCircle}
          shortcut={{ modifiers: ["cmd"], key: "return" }}
          onAction={() => onToggle(task)}
        />
        <Action.Push
          title="Edit Task"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<TaskForm lists={data.lists} task={task} onSaved={revalidate} />}
        />
        {showDetails && (
          <Action.Push
            title="Show Details"
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            target={<TaskDetail task={task} actions={actionsFor(task, false)} />}
          />
        )}
        <Action.OpenInBrowser
          title="Open Task in Google Tasks"
          icon={Icon.Link}
          url={taskWebUrl(task)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        {calendarUrl && (
          <Action.OpenInBrowser
            title="Open Day in Google Calendar"
            icon={Icon.Calendar}
            url={calendarUrl}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
          />
        )}
        <ActionPanel.Section>
          <Action.Push
            title="New Task"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<TaskForm lists={data.lists} defaultListId={selectedListId} onSaved={revalidate} />}
          />
          <Action.CopyToClipboard
            title="Copy Title"
            content={task.title}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action
            title="Delete Task"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => onDelete(task)}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search tasks"
      searchBarAccessory={<TaskListDropdown lists={data.lists} onChange={setListId} />}
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={isLoading ? "Loading tasks" : "Nothing scheduled"}
        description={isLoading ? undefined : "Press ⌘N to add a task."}
        actions={
          <ActionPanel>
            <Action.Push
              title="New Task"
              icon={Icon.Plus}
              target={<TaskForm lists={data.lists} defaultListId={selectedListId} onSaved={revalidate} />}
            />
          </ActionPanel>
        }
      />
      {sections.map((section) => (
        <List.Section key={section.name} title={section.name} subtitle={`${section.tasks.length}`}>
          {section.tasks.map((task) => (
            <List.Item
              key={`${task.listId}:${task.id}`}
              icon={taskIcon(task)}
              title={task.title}
              subtitle={subtitleFor(task, section.name)}
              accessories={accessories(task, section.name, showListName)}
              actions={actionsFor(task)}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export default withGoogleTasks(Command);

/**
 * Dates live on the right of the row now, so the subtitle is left to the one
 * thing the accessories cannot say: when a done task was actually done.
 */
function subtitleFor(task: Task, sectionName: string): string | undefined {
  return sectionName === COMPLETED_SECTION ? completedLabel(task) : undefined;
}
