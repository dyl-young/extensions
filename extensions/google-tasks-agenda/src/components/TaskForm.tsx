import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { createTask, updateTask, type TaskList } from "../api/tasks";
import { hasChanges, needsMove, taskPatch, type TaskInput } from "../lib/edits";
import { parseDueDate, type Task } from "../lib/schedule";

/**
 * One form for both writing paths: with a `task` it edits, without one it
 * creates. The fields are the same either way, and keeping them in one place
 * means a field added to creation cannot go missing from editing.
 *
 * Raycast has no editable detail view — a Form is the only surface that takes
 * typing — so this is what "open the task" means.
 *
 * There is no all-day switch because Google Tasks has no other kind: `due` is a
 * calendar date and any time component is ignored, so every task is all-day.
 */
export default function TaskForm({
  lists,
  task,
  defaultListId,
  onSaved,
}: {
  lists: TaskList[];
  task?: Task;
  defaultListId?: string;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const [titleError, setTitleError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditing = task !== undefined;
  // A new task defaults to today — "something I need to do today" is the common
  // case, so it stays title-then-enter. An existing one keeps whatever it has,
  // including nothing.
  const defaultDue = isEditing ? (parseDueDate(task.due) ?? null) : new Date();

  async function submit(values: TaskInput) {
    const title = values.title.trim();
    if (!title) {
      setTitleError("A task needs a title");
      return;
    }

    // Nothing to send is not a failure; saying so beats a request that changes
    // nothing but the task's `updated` stamp.
    if (task && !hasChanges(taskPatch(task, values)) && !needsMove(task, values)) {
      await showToast({ style: Toast.Style.Success, title: "No changes" });
      pop();
      return;
    }

    setIsSubmitting(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: isEditing ? "Saving task" : "Creating task",
    });
    try {
      if (task) {
        await updateTask(task, values);
      } else {
        await createTask({
          listId: values.listId,
          title,
          notes: values.notes,
          due: values.due ?? undefined,
        });
      }
      toast.style = Toast.Style.Success;
      toast.title = isEditing ? `Saved ${title}` : `Created ${title}`;
      onSaved();
      pop();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: isEditing ? "Could not save task" : "Could not create task" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={isEditing ? "Edit Task" : "New Task"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isEditing ? "Save Task" : "Create Task"}
            icon={isEditing ? Icon.Check : Icon.Plus}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="What needs doing?"
        defaultValue={task?.title}
        error={titleError}
        onChange={() => setTitleError(undefined)}
      />
      <Form.DatePicker id="due" title="Scheduled" type={Form.DatePicker.Type.Date} defaultValue={defaultDue} />
      <Form.Dropdown id="listId" title="List" defaultValue={task?.listId ?? defaultListId ?? lists[0]?.id}>
        {lists.map((list) => (
          <Form.Dropdown.Item key={list.id} value={list.id} title={list.title} />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="notes" title="Notes" placeholder="Optional detail" defaultValue={task?.notes} />
      <Form.Description text="Google Tasks stores a date only, so tasks are always all-day. Clear the date to leave a task unscheduled." />
    </Form>
  );
}
