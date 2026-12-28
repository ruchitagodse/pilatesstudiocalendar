import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth/server";
import { readDocument } from "@/lib/firebase/reads";
import { getFixedSetupPage } from "@/lib/fixed-setup";
import { studioDate } from "@/lib/fixed-setup-time";
import { CustomerWeeklyDashboard } from "@/app/components/customer-weekly-dashboard";
import { getCustomerBookingsPage } from "@/lib/bookings";
import { CustomerBookingShell } from "@/app/components/customer-booking-shell";
import { getFixedOccurrencePage } from "@/lib/fixed-alternatives";
import { FixedAlternativesPanel } from "@/app/components/fixed-alternatives-panel";

export default async function MyFixedSchedulePage({searchParams}:{searchParams:Promise<{requestAfter?:string;section?:string}>}) {
  await connection();let p;try{p=await requireWorkspace("/customer");}catch{redirect("/");}
  const q=await searchParams,[data,studio]=await Promise.all([getFixedSetupPage(p,undefined,undefined,q.requestAfter,p.uid),readDocument(`studios/${p.studioId}`)]),timezone=String(studio.data()?.timezone??"Asia/Kolkata");
  const [occurrences,bookings]=await Promise.all([getFixedOccurrencePage(p),getCustomerBookingsPage(p,"upcoming")]);
  return <CustomerBookingShell active="weekly" title="My Weekly Schedule" subtitle="Manage your recurring classes and preferences." compactHeader><CustomerWeeklyDashboard data={data} today={studioDate(new Date(),timezone)} timezone={timezone} bookings={bookings.items} moreBookings={Boolean(bookings.nextCursor)} initialSection={q.section??(q.requestAfter?"requests":"overview")}><FixedAlternativesPanel key={JSON.stringify(occurrences)} initial={occurrences}/></CustomerWeeklyDashboard></CustomerBookingShell>;
}
