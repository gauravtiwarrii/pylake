import { formatDate, plural } from "@/lib/format";
import s from "./arena.module.css";

/** Twelve weeks of attempts, one column per week with Monday on top. */
export function Activity({ days }: { days: { date: string; attempts: number }[] }) {
  if (!days.length) return null;
  const total = days.reduce((sum, day) => sum + day.attempts, 0);
  const active = days.filter((day) => day.attempts > 0).length;
  const lead = (new Date(days[0].date + "T00:00:00Z").getUTCDay() + 6) % 7;
  const level = (count: number) => count === 0 ? 0 : count === 1 ? 1 : count < 4 ? 2 : 3;
  return <figure className={s.activity}>
    <div role="img" aria-label={`Attempts over the last 12 weeks: ${total} on ${plural(active, "day")}`}>
      {Array.from({ length: lead }, (_, index) => <span key={"lead" + index} data-empty />)}
      {days.map((day) => <span key={day.date} data-level={level(day.attempts)} title={`${formatDate(day.date + "T12:00:00Z")}: ${plural(day.attempts, "attempt")}`} />)}
    </div>
    <figcaption>{total ? `${plural(total, "attempt")} on ${plural(active, "day")} in the last 12 weeks` : "No attempts in the last 12 weeks"}</figcaption>
  </figure>;
}
