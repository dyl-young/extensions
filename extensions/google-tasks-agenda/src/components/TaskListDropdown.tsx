import { Icon, List } from "@raycast/api";
import type { TaskList } from "../api/tasks";

/** Sentinel for "don't filter"; no real list id can collide with it. */
export const ALL_LISTS = "all";

/**
 * Filters the agenda down to one task list, the way the Calendar extension
 * filters events down to one calendar. Every list is fetched either way, so the
 * choice only narrows what is on screen — switching lists costs no request.
 */
export default function TaskListDropdown({
  lists,
  onChange,
}: {
  lists: TaskList[];
  onChange: (listId: string) => void;
}) {
  return (
    <List.Dropdown tooltip="Filter by list" storeValue defaultValue={ALL_LISTS} onChange={onChange}>
      <List.Dropdown.Item title="All Lists" value={ALL_LISTS} icon={Icon.Tray} />
      <List.Dropdown.Section title="Lists">
        {lists.map((list) => (
          <List.Dropdown.Item key={list.id} value={list.id} title={list.title} icon={Icon.List} />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}
