import { redirect } from "next/navigation";

/** The list lives on the customer's Agreements tab; this URL just points there. */
export default async function Page(props: PageProps<"/dealers/[id]/agreements">) {
  const { id } = await props.params;
  redirect(`/dealers/${id}?tab=agreements`);
}
