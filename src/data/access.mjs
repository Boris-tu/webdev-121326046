import db from './db.mjs';

export function findUserByEmail(email) {
  return db
    .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
    .get(email);
}

export function listAllSessionsWithCounts() {
  return db
    .prepare(`
      SELECT
        s.id,
        s.group_id,
        g.title AS group_title,
        s.start_time,
        s.end_time,
        s.capacity,
        COUNT(r.session_id) AS registered_count
      FROM sessions s
      JOIN study_groups g ON g.id = s.group_id
      LEFT JOIN registrations r ON r.session_id = s.id
      GROUP BY s.id
      ORDER BY s.start_time ASC
    `)
    .all();
}

export function deleteSessionById(id) {
  return db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
}