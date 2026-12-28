import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it,vi } from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("../app/fixed-actions",()=>({fixedSetupAction:vi.fn(),loadFixedSeriesAction:vi.fn(),loadFixedCustomersAction:vi.fn(),loadFixedCustomerApprovalAction:vi.fn(),materializeFixedAction:vi.fn(),prepareFixedSetupAction:vi.fn(),previewFixedExceptionAction:vi.fn()}));
import { FixedSetupPanel,DatedFixedEditor } from "../app/components/fixed-setup-panel";
import { CustomerBookingShell } from "../app/components/customer-booking-shell";
import { WeeklyPatternOverview } from "../app/components/weekly-pattern-overview";
const series={id:"series",revision:1,latest:{className:"Reformer",weekday:2,startTime:"18:00",endTime:"19:00",trainerName:"Trainer",status:"active",startsOn:"2026-11-26"},reviews:[]};
describe("Slice 2 fixed setup panels",()=>{
 it("keeps customer controls separate from Staff approval and existing Bookings",()=>{
   const data={series:[series],schedules:[{id:"customer",revision:1,status:"active",startsOn:"2026-11-26",selections:[{seriesId:"series"}],current:{startsOn:"2026-11-26",selections:[{seriesId:"series"}]},latest:null,requests:[],nextRequests:null}],nextSeries:null,nextSchedules:null};
   const html=renderToStaticMarkup(<FixedSetupPanel staff={false} data={data} today="2026-11-25" timezone="Asia/Kolkata"/>);
   expect(html).toContain("Send request to Staff");expect(html).toContain("Pause weekly schedule");expect(html).toContain("Existing flexible bookings remain available");expect(html).toContain("not guaranteed seats");expect(html).not.toContain("Create missing sessions");expect(html).not.toContain("Confirm exception");
 });
 it("provides Staff approval, bounded explicit materialization and exception review",()=>{
   const html=renderToStaticMarkup(<FixedSetupPanel staff data={{series:[series],schedules:[],nextSeries:null,nextSchedules:null}} options={{classes:[{id:"class",name:"Reformer"}],trainers:[{id:"trainer",name:"Trainer"}]}} today="2026-11-25" timezone="Asia/Kolkata"/>);
   expect(html).toContain("Create missing sessions within 28 days");expect(html).toContain("Review affected sessions");expect(html).toContain("Renewal never rebinds automatically");expect(html).toContain("Load customer choices");expect(html).not.toContain("name=\"confirmed\"");
 });
 it("requires explicit confirmation for dated changes and identifies booked-change restriction",()=>{
   const html=renderToStaticMarkup(<DatedFixedEditor slot={{id:"slot",fingerprint:"proof",className:"Reformer",localDate:"2026-11-26",startTime:"18:00",endTime:"19:00",trainerUid:"trainer",capacity:8,confirmedBookingCount:1}} trainers={[{id:"trainer",name:"Trainer"}]}/>);
   expect(html).toContain("name=\"confirmed\"");expect(html).toContain("required=\"\"");expect(html).toContain("Booked or elapsed changes remain blocked");expect(html).toContain("Confirm dated change");
 });
 it("guides Staff to create a weekly class instead of offering an invalid empty approval",()=>{
   const html=renderToStaticMarkup(<FixedSetupPanel staff data={{series:[],schedules:[],nextSeries:null,nextSchedules:null}} options={{classes:[],trainers:[]}} today="2026-11-26" timezone="Asia/Kolkata"/>);expect(html).toContain("Create a weekly class first");expect(html).toContain('href="#create-weekly-class"');expect(html).not.toContain("Approve customer schedule");expect(html).not.toContain("Ask studio staff to add");
 });
 it("shows a full multi-day approved pattern, dates and trainer, distinct from bookings",()=>{
   const details=[{seriesId:"tuesday",className:"Reformer",weekday:2,startTime:"18:00",endTime:"19:00",trainerName:"Mira"},{seriesId:"friday",className:"Mat Pilates",weekday:5,startTime:"07:00",endTime:"08:00",trainerName:"Arun"}],schedule={id:"customer",status:"paused",revision:2,current:{startsOn:"2026-11-26",revision:1},currentDetails:details,latest:null,requests:[{id:"request",status:"pending",startsOn:"2026-12-01"}]};
   const html=renderToStaticMarkup(<FixedSetupPanel staff={false} data={{series:[series],schedules:[schedule],nextSeries:null,nextSchedules:null}} today="2026-11-26" timezone="Asia/Kolkata"/>);for(const text of["Tuesday","Friday","6:00 PM","7:00 AM","Mira","Arun","26 Nov 2026","Schedule paused","Resume weekly schedule","Change request awaiting Staff review","not confirmed bookings"])expect(html).toContain(text);expect(html).not.toContain("Pause weekly schedule");expect(html).toContain('aria-label="Friday: 1 weekly preference"');
 });
 it("makes My weekly schedule a dedicated, active customer navigation item",()=>{const html=renderToStaticMarkup(<CustomerBookingShell title="My weekly schedule" subtitle="Preferences" active="weekly"><p>Test</p></CustomerBookingShell>);expect(html).toMatch(/aria-current="page"[^>]*href="\/customer\/fixed-schedule"|href="\/customer\/fixed-schedule"[^>]*aria-current="page"/);expect(html).toContain('aria-label="My weekly schedule"');for(const route of["/customer/bookings","/customer/entitlements","/customer/profile"])expect(html).toContain(`href="${route}"`);});
 it("keeps future approvals separate from the current weekly pattern",()=>{const html=renderToStaticMarkup(<WeeklyPatternOverview title="Next approved pattern" items={[{seriesId:"one",weekday:5,startTime:"18:30",endTime:"19:30",className:"Reformer",trainerName:"Mira"}]} startsOn="2026-12-01" endsOn="2026-12-31"/>);expect(html).toContain("Next approved pattern");expect(html).toContain("1 Dec 2026");expect(html).toContain("31 Dec 2026");expect(html).toContain("6:30 PM");expect(html).toContain("Preference");});
 it("preloads Staff customer options and explains effective-date and membership requirements",()=>{const html=renderToStaticMarkup(<FixedSetupPanel staff data={{series:[series],schedules:[],nextSeries:null,nextSchedules:null,customers:[{customerUid:"customer",customerName:"Asha"}],nextCustomers:null}} options={{classes:[{id:"class",name:"Reformer"}],trainers:[]}} today="2026-11-26" timezone="Asia/Kolkata"/>);expect(html).toContain("Asha");expect(html).not.toContain("Load customer choices");expect(html).not.toContain("Approve customer schedule");expect(html).toContain("Select a customer to load");});
 it("prevents a customer request without any configured weekly classes",()=>{const html=renderToStaticMarkup(<FixedSetupPanel staff={false} data={{series:[],schedules:[],nextSeries:null,nextSchedules:null}} today="2026-11-26" timezone="Asia/Kolkata"/>);expect(html).toContain("Ask studio staff to create a weekly class first");expect(html).not.toContain("Send request to Staff");expect(html).toContain("Saving a preference does not book a place");});
});
