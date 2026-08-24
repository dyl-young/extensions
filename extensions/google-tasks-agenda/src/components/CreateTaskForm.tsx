import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { createTask, type TaskList } from "../api/tasks";

/**
 * Creating a task from the list view. Defaults to today so the common case —
 * "something I need to do today" — is title-then-enter.
 *
 * There is no all-day switch because Google Tasks has no other kind: `due` is a
 * calendar date and any time component is ignored, so every task is all-day.
 */
export default function CreateTaskForm({
  lists,
  defaultListId,
  onCreated,
}: {
  lists: TaskList[];
  defaultListId?: string;
  onCreated: () => void;
}) {
  const { pop } = useNavigation();
  const [titleError, setTitleError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(values: { title: string; notes: string; due: Date | null; listId: string }) {
    if (!values.title.trim()) {
      setTitleError("A task needs a title");
      return;
    }

    setIsSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating task" });
    try {
      await createTask({
        listId: values.listId,
        title: values.title.trim(),
        notes: values.notes,
        due: values.due ?? undefined,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Created ${values.title.trim()}`;
      onCreated();
      pop();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Could not create task" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="New Task"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Task" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="What needs doing?"
        error={titleError}
        onChange={() => setTitleError(undefined)}
      />
      <Form.DatePicker id="due" title="Scheduled" type={Form.DatePicker.Type.Date} defaultValue={new Date()} />
      <Form.Dropdown id="listId" title="List" defaultValue={defaultListId ?? lists[0]?.id}>
        {lists.map((list) => (
          <Form.Dropdown.Item key={list.id} value={list.id} title={list.title} />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="notes" title="Notes" placeholder="Optional detail" />
      <Form.Description text="Google Tasks stores a date only, so tasks are always all-day." />
    </Form>
  );
}
