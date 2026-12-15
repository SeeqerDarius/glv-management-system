import { redirect } from "next/navigation";

export default function LegacySmsBroadcastRoute() {
  redirect("/notifications?tab=broadcast");
}
