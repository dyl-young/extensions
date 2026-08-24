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

/**
 * Every task from every list, flattened, plus the lists themselves — the view
 * needs both and they come from the same round of requests.
 *
 * The API is per-list, so this fans out across lists and tags each task with
 * where it came from; without that the list name would be unavailable for display
 * and, more importantly, for addressing the task on later writes.
 */
export async function fetchAgenda(showCompleted: boolean): Promise<{ lists: TaskList[]; tasks: Task[] }> {
  const lists = await fetchLists();

  const perList = await Promise.all(
    lists.map(async (list, listOrder) => {
      const params = new URLSearchParams({
        maxResults: "100",
        showHidden: "true",
        showCompleted: String(showCompleted),
      });
      // Ask only for the completed tasks that will actually be shown: the 100-row
      // budget is better spent on open tasks than on history we would discard.
      if (showCompleted) params.set("completedMin", completedSince().toISOString());

      const json = await request<{ items?: ApiTask[] }>(`/lists/${list.id}/tasks?${params}`);
      return (json?.items ?? []).map((item) => ({ ...item, listId: list.id, listTitle: list.title, listOrder }));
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
