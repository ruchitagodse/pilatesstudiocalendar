import { connection } from "next/server";
import { requireWorkspace } from "@/lib/auth/server";
import { readDocument } from "@/lib/firebase/reads";
import { WhatsAppInbox } from "./whatsapp-inbox";

export default async function WhatsAppPage() {
  await connection();
  const principal = await requireWorkspace("/studio");
  const studio = await readDocument(`studios/${principal.studioId}`);
  return <WhatsAppInbox timezone={studio.data()?.timezone || "Asia/Kolkata"} />;
}
