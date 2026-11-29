/** Short date + time for admin lists (registration, notes, etc.). */
export function formatDateTimeParts(dateStr) {
  if (!dateStr) return { date: "—", time: "", full: "—" };
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return { date: "—", time: "", full: "—" };
  const date = d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
  const time = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const full = d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return { date, time, full };
}

export function formatRegisteredAt(dateStr) {
  return formatDateTimeParts(dateStr);
}
