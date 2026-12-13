import { listAllSessionsWithCounts } from '../data/access.mjs';

export function getUpcomingSessions(now = new Date()) {
  const rows = listAllSessionsWithCounts();
  return rows
    .filter((row) => new Date(row.start_time) > now)
    .map((row) => ({
      id: row.id,
      group_id: row.group_id,
      group_title: row.group_title,
      start_time: row.start_time,
      end_time: row.end_time,
      capacity: row.capacity,
      free_places: Math.max(0, row.capacity - row.registered_count),
    }));
}