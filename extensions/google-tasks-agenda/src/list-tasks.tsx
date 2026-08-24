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

function formatDay(due: Date): string {
  return due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function accessories(task: Task, showListName: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  const due = parseDueDate(task.due);

  // How late a task is, is the thing worth seeing first, so it is spelled out in
  // red rather than left to the section heading.
  if (due && isOverdue(task)) {
    items.push({ text: { value: formatDay(due), color: Color.Red }, tooltip: "Overdue" });
  }
  if (task.notes?.trim()) {
    items.push({ icon: Icon.Text, tooltip: task.notes.trim() });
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
        {/* Opening is the primary action, so ⏎ always opens something: the day
            the task sits on, or — for a task with no day — the task itself. */}
        {calendarUrl ? (
          <Action.OpenInBrowser title="Open in Google Calendar" icon={Icon.Calendar} url={calendarUrl} />
        ) : (
          <Action.OpenInBrowser title="Open in Google Tasks" icon={Icon.Link} url={taskWebUrl(task)} />
        )}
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
              accessories={accessories(task, showListName)}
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
 * Sections already carry the date for Today and Tomorrow, and an overdue task
 * carries its own in red, so only spell the day out where the heading covers a
 * range — a whole month, or the completed pile.
 */
function subtitleFor(task: Task, sectionName: string): string | undefined {
  if (sectionName === "No Date" || sectionName === "Today" || sectionName === "Tomorrow") return undefined;
  if (isOverdue(task)) return undefined;
  const due = parseDueDate(task.due);
  if (!due) return undefined;
  if (sectionName === COMPLETED_SECTION) return `Was due ${formatDay(due)}`;
  return formatDay(due);
}
