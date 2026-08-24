import fetch from "node-fetch";
import { getAccessToken } from "@raycast/utils";
import { hasChanges, needsMove, taskPatch, type TaskInput } from "../lib/edits";
import { completedSince, formatDueDate, isCompleted, type Task } from "../lib/schedule";

const API = "https://tasks.googleapis.com/tasks/v1";

export type TaskList = { id: string; title: string };

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T | undefined> {
  const { token } = getAccessToken();
  const response = await fetch(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (!response.ok) {
    const detail = await response.text();
    console.error(`${init?.method ?? "GET"} ${path} failed:`, detail);
    throw new Error(`Google Tasks: ${response.status} ${response.statusText}`);
  }

  // DELETE and some PATCH responses have no body.
  if (response.status === 204) return undefined;
  return (await response.json()) as T;
}

export async function fetchLists(): Promise<TaskList[]> {
  const json = await request<{ items?: TaskList[] }>("/users/@me/lists");
  return (json?.items ?? []).map(({ id, title }) => ({ id, title }));
}

type ApiTask = Omit<Task, "listId" | "listTitle">;

async function fetchTasks(list: TaskList, params: URLSearchParams): Promise<ApiTask[]> {
  const json = await request<{ items?: ApiTask[] }>(`/lists/${list.id}/tasks?${params}`);
  return json?.items ?? [];
}

/**
 * Every task from every list, flattened, plus the lists themselves — the view
 * needs both and they come from the same round of requests.
 *
 * The API is per-list, so this fans out across lists and tags each task with
 * where it came from; without that the list name would be unavailable for display
 * and, more importantly, for addressing the task on later writes.
 *
 * Open and completed tasks are asked for separately, because `completedMin` is a
 * filter on the completion timestamp and an open task has none — combining them
 * in one request returns nothing but history. Two requests also stop a long tail
 * of done tasks from eating a list's 100-row budget.
 */
export async function fetchAgenda(showCompleted: boolean): Promise<{ lists: TaskList[]; tasks: Task[] }> {
  const lists = await fetchLists();

  const perList = await Promise.all(
    lists.map(async (list, listOrder) => {
      const open = fetchTasks(list, new URLSearchParams({ maxResults: "100", showCompleted: "false" }));

      // A completed task is marked hidden once its list has been cleared, so the
      // history request has to ask for hidden tasks to see any of it.
      const done = showCompleted
        ? fetchTasks(
            list,
            new URLSearchParams({
              maxResults: "100",
              showCompleted: "true",
              showHidden: "true",
              completedMin: completedSince().toISOString(),
            }),
          )
        : Promise.resolve([]);

      const items = (await Promise.all([open, done])).flat();
      return items.map((item) => ({ ...item, listId: list.id, listTitle: list.title, listOrder }));
    }),
  );

  return { lists, tasks: perList.flat() };
}

/** Flips a task between done and not done, returning it to its previous state. */
export async function toggleTask(task: Task): Promise<void> {
  await request(`/lists/${task.listId}/tasks/${task.id}`, {
    method: "PATCH",
    // Clearing `completed` matters: leaving a stale timestamp on a re-opened task
    // makes it look done to anything reading that field.
    body: isCompleted(task)
      ? { status: "needsAction", completed: null }
      : { status: "completed", completed: new Date().toISOString() },
  });
}

export async function createTask(input: { listId: string; title: string; notes?: string; due?: Date }): Promise<void> {
  await request(`/lists/${input.listId}/tasks`, {
    method: "POST",
    body: {
      title: input.title,
      notes: input.notes || undefined,
      due: input.due ? formatDueDate(input.due) : undefined,
    },
  });
}

/**
 * Saves an edited task. A list change is a move, not a field: `tasklist` is part
 * of the task's address rather than its body, so it takes its own request — and
 * the patch goes first, while the task is still where we know it to be.
 */
export async function updateTask(task: Task, input: TaskInput): Promise<void> {
  const patch = taskPatch(task, input);
  if (hasChanges(patch)) {
    await request(`/lists/${task.listId}/tasks/${task.id}`, { method: "PATCH", body: patch });
  }
  if (needsMove(task, input)) {
    const params = new URLSearchParams({ destinationTasklist: input.listId });
    await request(`/lists/${task.listId}/tasks/${task.id}/move?${params}`, { method: "POST" });
  }
}

export async function deleteTask(task: Task): Promise<void> {
  await request(`/lists/${task.listId}/tasks/${task.id}`, { method: "DELETE" });
}
