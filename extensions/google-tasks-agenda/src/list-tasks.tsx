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
import { withGoogleTasks } from "./api/oauth";
import { deleteTask, fetchAgenda, toggleTask, type TaskList } from "./api/tasks";
import { groupTasks, isCompleted, parseDueDate, taskCalendarUrl, type Task } from "./lib/schedule";
import TaskDetail from "./components/TaskDetail";
import CreateTaskForm from "./components/CreateTaskForm";

const EMPTY = { lists: [] as TaskList[], tasks: [] as Task[] };

function taskIcon(task: Task) {
  return isCompleted(task)
    ? { source: Icon.CheckCircle, tintColor: Color.Green }
    : { source: Icon.Circle, tintColor: Color.SecondaryText };
}

function accessories(task: Task, listCount: number): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];

  if (task.notes?.trim()) {
    items.push({ icon: Icon.Text, tooltip: task.notes.trim() });
  }
  // The list name is only informative when there is more than one list.
  if (listCount > 1) {
    items.push({ tag: task.listTitle });
  }
  return items;
}

function Command() {
  const { showCompleted } = getPreferenceValues<Preferences>();

  const { data, isLoading, revalidate, mutate } = useCachedPromise(
    // withGoogleTasks guarantees a token before this renders, so there is no
    // authorize() call to make here.
    (withCompleted: boolean) => fetchAgenda(withCompleted),
    [showCompleted],
    { initialData: EMPTY, failureToastOptions: { title: "Could not load tasks" } },
  );

  const sections = groupTasks(data.tasks);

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
        <Action
          title={done ? "Mark as Not Done" : "Mark as Done"}
          icon={done ? Icon.Circle : Icon.CheckCircle}
          onAction={() => onToggle(task)}
        />
        {calendarUrl && (
          <Action.OpenInBrowser
            title="Open in Google Calendar"
            icon={Icon.Calendar}
            url={calendarUrl}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        {showDetails && (
          <Action.Push
            title="Show Details"
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            target={<TaskDetail task={task} actions={actionsFor(task, false)} />}
          />
        )}
        <ActionPanel.Section>
          <Action.Push
            title="New Task"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<CreateTaskForm lists={data.lists} onCreated={revalidate} />}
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
    <List isLoading={isLoading} searchBarPlaceholder="Search tasks">
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={isLoading ? "Loading tasks" : "Nothing scheduled"}
        description={isLoading ? undefined : "Press ⌘N to add a task."}
        actions={
          <ActionPanel>
            <Action.Push
              title="New Task"
              icon={Icon.Plus}
              target={<CreateTaskForm lists={data.lists} onCreated={revalidate} />}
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
              accessories={accessories(task, data.lists.length)}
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
 * Sections already carry the date for Today/Tomorrow/Overdue, so only spell the
 * day out where the heading is a whole month.
 */
function subtitleFor(task: Task, sectionName: string): string | undefined {
  if (sectionName === "No Date") return undefined;
  const due = parseDueDate(task.due);
  if (!due) return undefined;
  if (sectionName === "Today" || sectionName === "Tomorrow") return undefined;
  return due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
