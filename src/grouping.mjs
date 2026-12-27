const order = {
  status: [
    "in_progress",
    "open",
    "blocked",
    "waiting",
    "resolved",
    "cancelled",
  ],
  priority: ["critical", "high", "normal", "low"],
};
// Keep the server's update order within each group on the current page.
export function groups(issues, field) {
  if (field === "none") return [["", issues]];
  const result = new Map(order[field].map((value) => [value, []]));
  for (const issue of issues) {
    const value = issue[field];
    if (!result.has(value)) result.set(value, []);
    result.get(value).push(issue);
  }
  return Array.from(result).filter(([, items]) => items.length);
}
