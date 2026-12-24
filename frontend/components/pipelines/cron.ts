const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const two = (value: number) => String(value).padStart(2, "0");

export type Frequency = "hourly" | "daily" | "weekdays" | "weekly" | "monthly" | "custom";
export type ScheduleDraft = { frequency: Frequency; time: string; day: number; cron: string };

export function toCron({ frequency, time, day, cron }: ScheduleDraft) {
  const [hour, minute] = time.split(":").map(Number);
  switch (frequency) {
    case "hourly": return `${minute} * * * *`;
    case "daily": return `${minute} ${hour} * * *`;
    case "weekdays": return `${minute} ${hour} * * 1-5`;
    case "weekly": return `${minute} ${hour} * * ${day}`;
    case "monthly": return `${minute} ${hour} ${day} * *`;
    case "custom": return cron.trim();
  }
}

/** Plain words for the common shapes. Anything else is shown as written rather than guessed at. */
export function describeCron(cron: string) {
  const match = cron.trim().match(/^(\d{1,2}) (\d{1,2}|\*) (\d{1,2}|\*) \* (\d|1-5|\*)$/);
  if (!match) return cron;
  const [, minute, hour, date, weekday] = match;
  if (hour === "*") return date === "*" && weekday === "*" ? `Every hour at :${two(Number(minute))}` : cron;
  const at = `at ${two(Number(hour))}:${two(Number(minute))}`;
  if (date !== "*") return weekday === "*" ? `Monthly on day ${date} ${at}` : cron;
  return weekday === "*" ? `Every day ${at}` : weekday === "1-5" ? `Weekdays ${at}` : days[Number(weekday) % 7] ? `Every ${days[Number(weekday) % 7]} ${at}` : cron;
}

/** Schedule times are stored as wall-clock time in the schedule's own zone, not as UTC. */
export function wallClock(value: string | null | undefined) {
  if (!value) return "Not scheduled";
  const date = new Date(value.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") + "Z");
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}
export const weekdays = days;
