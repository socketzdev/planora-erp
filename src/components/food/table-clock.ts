// A single millisecond timestamp is shared with the existing Food snapshot and offline queue.
// Return a clock-style elapsed duration rather than a wall-clock time.
export function formatFoodTableTime(openedAt:number|null|undefined, now:number):string{
  if(openedAt==null||!Number.isFinite(openedAt)||!Number.isFinite(now))return "Horário indisponível"
  const totalMinutes=Math.max(0,Math.floor((now-openedAt)/60000))
  const hours=Math.floor(totalMinutes/60)
  const minutes=String(totalMinutes%60).padStart(2,"0")
  return String(hours).padStart(2,"0")+":"+minutes
}
