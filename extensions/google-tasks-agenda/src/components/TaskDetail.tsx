import { Color, Detail, Icon } from "@raycast/api";
import { isCompleted, parseDueDate, type Task } from "../lib/schedule";

function formatDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// Borrowing Detail's own prop type rather than naming React.ReactNode: the API
// package ships its own copy of the React types, and the two do not line up.
export default function TaskDetail({ task, actions }: { task: Task; actions?: Detail.Props["actions"] }) {
  const due = parseDueDate(task.due);
  const done = isCompleted(task);

  // Notes are the only free text a task has, so give them the body and push
  // everything structured into the metadata panel.
  const markdown = [`# ${task.title}`, task.notes?.trim() ? task.notes : "_No notes_"].join("\n\n");

  return (
    <Detail
      markdown={markdown}
      navigationTitle={task.title}
      actions={actions}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={done ? "Completed" : "Not done"}
              color={done ? Color.Green : Color.SecondaryText}
              icon={done ? Icon.Checkmark : Icon.Circle}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Scheduled"
            icon={due ? Icon.Calendar : undefined}
            text={due ? formatDay(due) : "No date"}
          />
          {task.completed && (
            <Detail.Metadata.Label title="Completed" text={new Date(task.completed).toLocaleString()} />
          )}
          <Detail.Metadata.Label title="List" icon={Icon.List} text={task.listTitle} />
          {task.assignmentInfo?.linkToTask && (
            <Detail.Metadata.Link
              title="Assigned from"
              target={task.assignmentInfo.linkToTask}
              text={task.assignmentInfo.surfaceType === "SPACE" ? "Chat space" : "Document"}
            />
          )}
          {task.links?.map((link, index) => (
            <Detail.Metadata.Link
              key={link.link ?? index}
              title={index === 0 ? "Links" : ""}
              target={link.link ?? ""}
              text={link.description?.trim() || link.type || "Related link"}
            />
          ))}
          {task.parent && <Detail.Metadata.Label title="Subtask of" text={task.parent} />}
          {task.updated && (
            <Detail.Metadata.Label title="Last updated" text={new Date(task.updated).toLocaleString()} />
          )}
          <Detail.Metadata.Separator />
          {task.webViewLink ? (
            <Detail.Metadata.Link title="Open in Google Tasks" target={task.webViewLink} text="tasks.google.com" />
          ) : (
            <Detail.Metadata.Label title="Task ID" text={task.id} />
          )}
        </Detail.Metadata>
      }
    />
  );
}
