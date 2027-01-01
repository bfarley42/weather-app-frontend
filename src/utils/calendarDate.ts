// A calendar day has no UTC offset. Parse it in the same zone used to display it.
export function calendarDate(day: string) {
  return new Date(day + 'T12:00:00');
}

export function localDay(date = new Date()) {
  const two = (value: number) => String(value).padStart(2, '0');
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
}
