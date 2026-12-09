// Local-calendar dates as 'YYYY-MM-DD' (never UTC: after midnight in
// Catalonia toISOString() would still give yesterday).
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayIso() {
  return isoDate(new Date());
}
