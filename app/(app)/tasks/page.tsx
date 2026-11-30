import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { TasksView } from "@/components/modules/tasks/TasksView";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tasks" sub="From meetings, conversations & you" />
      <TasksView />
    </>
  );
}
