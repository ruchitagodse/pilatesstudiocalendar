import type { DocumentData } from "firebase-admin/firestore";
import styles from "./fixed-setup.module.css";
export const weeklyDays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
export function weeklyDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)?new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(`${value}T12:00:00Z`)):value;}
export function weeklyTime(value:string){const [h,m]=String(value).split(":").map(Number);return Number.isFinite(h)&&Number.isFinite(m)?`${h%12||12}:${String(m).padStart(2,"0")} ${h<12?"AM":"PM"}`:value;}
export function WeeklyPatternOverview({items,title,startsOn,endsOn,showTitle=true}:{items:DocumentData[];title:string;startsOn?:string;endsOn?:string|null;showTitle?:boolean}){
 const sorted=[...items].sort((a,b)=>((a.weekday+6)%7)-((b.weekday+6)%7)||String(a.startTime).localeCompare(String(b.startTime)));
 return <section className={styles.overview} aria-label={title}>{showTitle&&<h3>{title}</h3>}{startsOn&&<p>Effective from <strong>{weeklyDate(startsOn)}</strong>{endsOn?` through ${weeklyDate(endsOn)} (inclusive)`:""}.</p>}
  <ol className={styles.weekStrip} aria-label="Approved days of the week">{[1,2,3,4,5,6,0].map(day=>{const count=items.filter(i=>i.weekday===day).length;return <li key={day} data-selected={count>0} className={count?styles.selectedDay:""} aria-label={`${weeklyDays[day]}: ${count?`${count} weekly preference${count>1?"s":""}`:"no weekly preference"}`}><span>{weeklyDays[day].slice(0,3)}</span><strong aria-hidden="true">{count||"–"}</strong></li>;})}</ol>
  {!items.length?<p>No approved weekly pattern is effective yet.</p>:<ul className={styles.patternList}>{sorted.map((item,n)=><li key={item.seriesId??n}><span className={styles.dayLabel}>{item.unavailable?"Review needed":weeklyDays[item.weekday]}</span><div><strong>{item.className}</strong>{!item.unavailable&&<><span>{weeklyTime(item.startTime)}–{weeklyTime(item.endTime)}</span><small>Trainer: {item.trainerName}</small></>}</div><span className={styles.preferenceTag}>Preference</span></li>)}</ul>}
 </section>;
}
