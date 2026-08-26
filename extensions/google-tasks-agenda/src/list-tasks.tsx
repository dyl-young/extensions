import { Action, ActionPanel, Alert, Color, Icon, Keyboard, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast, useCachedPromise, useLocalStorage } from "@raycast/utils";
import { useState } from "react";
import { withGoogleTasks } from "./api/oauth";
import { deleteTask, fetchAgenda, toggleTask, type TaskList } from "./api/tasks";
import {
  applyFilters,
  completedLabel,
  dueLabel,
  groupTasks,
  isCompleted,
  isOverdue,
  parseDueDate,
  relatedTo,
  taskWebUrl,
  type Task,
} from "./lib/schedule";
import TaskDetail from "./components/TaskDetail";
import TaskForm from "./components/TaskForm";
import TaskListDropdown, { ALL_LISTS } from "./components/TaskListDropdown";

const EMPTY = { lists: [] as TaskList[], tasks: [] as Task[] };

const HIDE_OVERDUE = "hide-overdue";
const HIDE_COMPLETED = "hide-completed";

function taskIcon(task: Task) {
  if (isCompleted(task)) return { source: Icon.Checkmark, tintColor: Color.Green };
  // Overdue reads as red throughout — icon and date alike.
  return { source: Icon.Circle, tintColor: isOverdue(task) ? Color.Red : Color.SecondaryText };
}

function formatDay(due: Date): string {
  return due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function accessories(task: Task, sectionName: string, showListName: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  const due = parseDueDate(task.due);

  if (task.notes?.trim()) {
    items.push({ icon: Icon.Text, tooltip: task.notes.trim() });
  }
  if (showListName) {
    items.push({ tag: task.listTitle });
  }
  // Every dated task says when, in red when it is late. Under a heading that
  // already says the word — Today, Tomorrow — the row spells the day out
  // instead, so it adds something rather than repeating the heading back.
  if (due) {
    const repeatsHeading = sectionName === "Today" || sectionName === "Tomorrow";
    items.push({
      text: {
        value: repeatsHeading ? formatDay(due) : dueLabel(due),
        color: isOverdue(task) ? Color.Red : Color.SecondaryText,
      },
      tooltip: `Scheduled ${due.toLocaleDateString(undefined, { dateStyle: "full" })}`,
    });
  }
  const related = relatedTo(task);
  if (related.length) {
    items.push({ icon: Icon.Link, tooltip: related.join("\n") });
  }
  return items;
}

function Command() {
  const [listId, setListId] = useState<string>(ALL_LISTS);
  // Hiding is remembered between runs: it is a way of working, not a one-off.
  const {
    value: hideOverdue,
    setValue: setHideOverdue,
    isLoading: loadingOverdue,
  } = useLocalStorage(HIDE_OVERDUE, false);
  const {
    value: hideCompleted,
    setValue: setHideCompleted,
    isLoading: loadingCompleted,
  } = useLocalStorage(HIDE_COMPLETED, false);

  // Until the stored preferences arrive, both flags read as false. Rendering on
  // that assumption shows the very rows the user asked to hide, then yanks them
  // away a frame later — so nothing is fetched or drawn until they land.
  const loadingPreferences = loadingOverdue || loadingCompleted;

  const {
    data,
    isLoading: loadingTasks,
    revalidate,
    mutate,
  } = useCachedPromise(
    // withGoogleTasks guarantees a token before this renders, so there is no
    // authorize() call to make here. Hidden completions are not fetched at all —
    // the cheapest request is the one that is never made.
    (withCompleted: boolean) => fetchAgenda(withCompleted),
    [!hideCompleted],
    {
      execute: !loadingPreferences,
      initialData: EMPTY,
      failureToastOptions: { title: "Could not load tasks" },
    },
  );

  const isLoading = loadingTasks || loadingPreferences;
  const ofList = listId === ALL_LISTS ? data.tasks : data.tasks.filter((task) => task.listId === listId);
  const sections = loadingPreferences ? [] : groupTasks(applyFilters(ofList, { hideOverdue, hideCompleted }));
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
    const done = isCompleted(task);

    return (
      <ActionPanel>
        {/* The task's own page, which opens with it selected — the closest thing
            to "show me this one", and why opening is the primary action. */}
        <Action.OpenInBrowser title="Open Task in Google Tasks" icon={Icon.Link} url={taskWebUrl(task)} />
        <Action
          title={done ? "Mark as Not Done" : "Mark as Done"}
          icon={done ? Icon.Circle : Icon.Checkmark}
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
        <ActionPanel.Section title="View">
          <Action
            title={hideOverdue ? "Show Overdue Tasks" : "Hide Overdue Tasks"}
            icon={hideOverdue ? Icon.Eye : Icon.EyeDisabled}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onAction={() => setHideOverdue(!hideOverdue)}
          />
          <Action
            title={hideCompleted ? "Show Completed Tasks" : "Hide Completed Tasks"}
            icon={hideCompleted ? Icon.Eye : Icon.EyeDisabled}
            shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
            onAction={() => setHideCompleted(!hideCompleted)}
          />
        </ActionPanel.Section>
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
              subtitle={subtitleFor(task)}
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
 * Dates live on the right of the row, so the subtitle is left to the one thing
 * the accessories cannot say: that a task is done, and when. Sitting where it
 * always sat, a checked task needs to say so itself.
 */
function subtitleFor(task: Task): string | undefined {
  return isCompleted(task) ? completedLabel(task) : undefined;
}
