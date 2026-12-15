import { redirect } from "next/navigation";

export default function LegacySmsSettingsRoute() {
  redirect("/notifications?tab=channels");
}
