// @vitest-environment happy-dom
import { act,createElement,type ReactNode } from "react";
import { createRoot,type Root } from "react-dom/client";
import { beforeEach,afterEach,describe,it,expect,vi } from "vitest";
const state=vi.hoisted(()=>({refresh:vi.fn(),customer:vi.fn(),issue:vi.fn(),save:vi.fn(),more:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:state.refresh})}));
vi.mock("next/link",()=>({default:({href,children}:{href:string;children:ReactNode})=>createElement("a",{href},children)}));
vi.mock("../app/fixed-actions",()=>({fixedSetupAction:state.save,prepareFixedSetupAction:state.issue,loadFixedCustomerApprovalAction:state.customer,loadFixedSeriesAction:state.more,loadFixedCustomersAction:vi.fn(),materializeFixedAction:vi.fn(),previewFixedExceptionAction:vi.fn()}));
import { FixedSetupPanel } from "../app/components/fixed-setup-panel";
const tuesday={id:"tuesday",latest:{className:"Reformer",weekday:2,startTime:"18:00",endTime:"19:00",trainerName:"Mira",status:"active",startsOn:"2026-11-26"}},friday={id:"friday",latest:{...tuesday.latest,className:"Friday Flow",weekday:5}};
const options={classes:[{id:"class",name:"Reformer"}],trainers:[{id:"trainer",name:"Mira"}]};
const base={series:[tuesday],schedules:[],nextSeries:null,nextSchedules:null,customers:[{customerUid:"asha",customerName:"Asha"},{customerUid:"mira",customerName:"Mira"}],nextCustomers:null};
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
function customer(uid:string,revision=3){return {customer:{customerUid:uid,customerName:uid,subscriptionId:"membership",subscriptionName:"8 Session Pack",revision,hasApproval:revision>0,seriesIds:["tuesday"],selectedSeries:[]}};}
describe("weekly setup customer selection and refresh interactions",()=>{
 let host:HTMLDivElement,root:Root;
 beforeEach(()=>{vi.resetAllMocks();(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement("div");document.body.append(host);root=createRoot(host);state.issue.mockResolvedValue({operationId:"issued"});state.save.mockResolvedValue({success:"Saved preferences; confirmed bookings unchanged."});});
 afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
 async function render(data=base,staff=true){await act(async()=>root.render(<FixedSetupPanel staff={staff} data={data} options={options} today="2026-11-26" timezone="Asia/Kolkata"/>));}
 async function choose(uid:string){await act(async()=>{host.querySelector<HTMLInputElement>(`input[type="radio"][value="${uid}"]`)!.click();});}
 function approval(){return [...host.querySelectorAll("form")].find(f=>f.querySelector('input[name="customerUid"]')?.getAttribute("value")&&[...f.querySelectorAll("button")].some(b=>b.textContent==="Approve customer schedule"))!;}
 it("ignores a slower previous-customer response and retains the selected customer's revision",async()=>{const a=deferred<ReturnType<typeof customer>>(),b=deferred<ReturnType<typeof customer>>();state.customer.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);await render();await choose("asha");expect(host.textContent).toContain("Loading the customer");await choose("mira");await act(async()=>b.resolve(customer("mira",7)));expect(approval().querySelector<HTMLInputElement>('[name="customerUid"]')!.value).toBe("mira");expect(approval().querySelector<HTMLInputElement>('[name="expectedRevision"]')!.value).toBe("7");await act(async()=>a.resolve(customer("asha",3)));expect(approval().querySelector<HTMLInputElement>('[name="customerUid"]')!.value).toBe("mira");expect(host.textContent).not.toContain("Unable to save");});
 it("uses refreshed weekly choices immediately while preserving the customer's checked pattern",async()=>{await render(base,false);const checkbox=host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;await act(async()=>checkbox.click());expect(host.querySelector<HTMLInputElement>('[name="seriesIds"]')!.value).toBe("tuesday");await render({...base,series:[tuesday,friday]},false);expect(host.textContent).toContain("Friday Flow");expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);expect(host.querySelectorAll('[name="seriesIds"]')).toHaveLength(1);});
 it("loads initial customers without an extra button and exposes fresh revision and date guidance",async()=>{state.customer.mockResolvedValue(customer("asha",5));await render();expect(host.textContent).not.toContain("Load customer choices");await choose("asha");const f=approval();expect(f.querySelector<HTMLInputElement>('[name="expectedRevision"]')!.value).toBe("5");expect(f.querySelector<HTMLInputElement>('[name="effectiveFrom"]')!.min).toBe("2026-11-27");expect(f.textContent).toContain("Choose tomorrow or a later date");expect(f.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);});
 it("shows recoverable lookup failure and blocks approval when membership is ineligible",async()=>{state.customer.mockRejectedValueOnce(new Error("offline"));await render();await choose("asha");expect(host.textContent).toContain("Retry customer details");expect(approval()).toBeUndefined();state.customer.mockResolvedValue({customer:{...customer("asha").customer,subscriptionId:null}});await act(async()=>[...host.querySelectorAll("button")].find(b=>b.textContent==="Retry customer details")!.click());expect(host.textContent).toContain("no eligible active membership");expect(approval()).toBeUndefined();});
 it("shows selected approved classes outside the directory page",async()=>{state.customer.mockResolvedValue({customer:{...customer("asha").customer,seriesIds:["friday"],selectedSeries:[friday]}});await render();await choose("asha");expect(approval().textContent).toContain("Friday Flow");const inputs=[...approval().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];expect(inputs).toHaveLength(2);expect(inputs[1].checked).toBe(true);expect(approval().querySelector<HTMLInputElement>('[name="seriesIds"]')!.value).toBe("friday");});
 it("submits all selections with the loaded revision and preserves the success message after refresh",async()=>{state.customer.mockResolvedValue(customer("asha",5));await render({...base,series:[tuesday,friday]});await choose("asha");const f=approval();await act(async()=>{f.querySelector<HTMLSelectElement>('[name="boundSubscriptionId"]')!.value="membership";f.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();});await act(async()=>{f.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));});expect(state.issue).toHaveBeenCalledTimes(1);const payload=state.issue.mock.calls[0][1] as FormData;expect(payload.get("expectedRevision")).toBe("5");expect(payload.getAll("seriesIds")).toEqual(["tuesday","friday"]);expect(state.save).toHaveBeenCalledTimes(1);expect(state.refresh).toHaveBeenCalledTimes(1);expect(host.textContent).toContain("Saved preferences; confirmed bookings unchanged.");expect(approval()).toBeUndefined();});
 it("shows one staff workflow at a time and preserves the selection across section changes",async()=>{
   state.customer.mockResolvedValue(customer("asha"));await render();
   const tabs=host.querySelector('nav[aria-label="Weekly setup sections"]')!;
   const buttons=[...tabs.querySelectorAll("button")];
   expect(buttons.map(b=>b.textContent)).toEqual(["Weekly classes","Customer patterns","Reservations","Exceptions"]);
   expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
   await act(async()=>buttons[1].click());await choose("asha");
   expect(approval().closest("[hidden]")).toBeNull();
   await act(async()=>buttons[3].click());expect(approval().closest("[hidden]")).not.toBeNull();
   await act(async()=>buttons[1].click());expect(approval().querySelector<HTMLInputElement>('[name="customerUid"]')!.value).toBe("asha");
 });
 it("offers customer names immediately without starting a membership lookup before selection",async()=>{
   await render();await act(async()=>[...host.querySelectorAll<HTMLButtonElement>("nav button")][1].click());
   const picker=host.querySelector("details:has(input[type=radio])")!;
   expect(picker.textContent).toContain("Asha");expect(picker.textContent).toContain("Mira");expect(state.customer).not.toHaveBeenCalled();
   state.customer.mockResolvedValue(customer("mira"));await choose("mira");expect(state.customer).toHaveBeenCalledWith("mira");
 });

});
