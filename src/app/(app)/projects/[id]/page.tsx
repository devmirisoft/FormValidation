import { redirect } from "next/navigation";

// The request form is the project's first (and for now only) stage.
export default async function Page(props: PageProps<"/projects/[id]">) {
  const { id } = await props.params;
  redirect(`/projects/${id}/request`);
}
