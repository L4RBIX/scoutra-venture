import { JobView } from "@/components/analysis/JobView";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobView id={decodeURIComponent(id)} />;
}
