import { redirect } from "next/navigation";

type LegacyHistoryPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LegacySmsHistoryRoute({ searchParams }: LegacyHistoryPageProps) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (key === "tab" || value === undefined) continue;
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else params.set(key, value);
  }
  params.set("tab", "history");
  redirect(`/notifications?${params.toString()}`);
}
