// The records response describes the entire series. The day response identifies
// the source for that specific date and may omit record_source altogether.
export interface RecordSource {
  kind: string;
  label: string;
  since: number;
  own_since: string;
}

export function threadedRecord(source?: RecordSource | null) {
  if (source?.kind !== 'threaded' || typeof source.label !== 'string' || !source.label.trim()) return null;
  const label = source.label.trim() + ' record';
  const since = Number.isInteger(source.since) && source.since >= 1000 && source.since <= 9999 ? source.since : null;
  const own = typeof source.own_since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(source.own_since)
    ? source.own_since : null;
  return {
    label,
    title: since ? label + ' since ' + since : label,
    info: "Combines the area's official sites over time (NWS threaded record)." +
      (own ? ' This station since ' + own.slice(0, 4) + '.' : ''),
    start: since ? since + '-01-01' : null,
    own,
  };
}

export function dayRecordBadge(source: RecordSource | null | undefined, date: string) {
  const thread = threadedRecord(source);
  return thread && (!thread.own || date < thread.own) ? thread.label : null;
}

// Station availability may cover only the airport's own observations.
export function firstRecordDate(first: string | null, threadStart: string | null, today: string) {
  const stationStart = first && first <= today ? first : null;
  if (threadStart && threadStart <= today && (!stationStart || threadStart < stationStart)) return threadStart;
  return stationStart ?? '0001-01-01';
}
