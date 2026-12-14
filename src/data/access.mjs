import db from './db.mjs';

// --- Users ---
export function findUserByEmail(email) {
  return db
    .prepare('SELECT id, email, password_hash, google_id FROM users WHERE email = ?')
    .get(email);
}

export function findUserById(id) {
  return db
    .prepare('SELECT id, email, password_hash, google_id FROM users WHERE id = ?')
    .get(id);
}

export function findUserByGoogleId(googleId) {
  return db
    .prepare('SELECT id, email, password_hash, google_id FROM users WHERE google_id = ?')
    .get(googleId);
}

export function createUser({ email, passwordHash = null, googleId = null }) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO users (email, password_hash, google_id) VALUES (?, ?, ?)')
    .run(email, passwordHash, googleId);
  return findUserById(Number(lastInsertRowid));
}

export function linkGoogleIdToUser(userId, googleId) {
  db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(googleId, userId);
  return findUserById(userId);
}

// --- Study Groups ---
export function createStudyGroup({ title, organizerId }) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO study_groups (title, organizer_id) VALUES (?, ?)')
    .run(title, organizerId);
  return findStudyGroupById(Number(lastInsertRowid));
}

export function findStudyGroupById(id) {
  return db
    .prepare('SELECT id, title, organizer_id FROM study_groups WHERE id = ?')
    .get(id);
}

export function listStudyGroups() {
  return db
    .prepare('SELECT id, title, organizer_id FROM study_groups ORDER BY id ASC')
    .all();
}

// --- Sessions ---
export function listAllSessionsWithCounts() {
  return db
    .prepare(`
      SELECT
        s.id,
        s.group_id,
        g.title AS group_title,
        g.organizer_id,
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

export function findSessionById(id) {
  return db
    .prepare(`
      SELECT
        s.id,
        s.group_id,
        g.title AS group_title,
        g.organizer_id,
        s.start_time,
        s.end_time,
        s.capacity,
        COUNT(r.session_id) AS registered_count
      FROM sessions s
      JOIN study_groups g ON g.id = s.group_id
      LEFT JOIN registrations r ON r.session_id = s.id
      WHERE s.id = ?
      GROUP BY s.id
    `)
    .get(id);
}

export function listSessionsByGroupId(groupId) {
  return db
    .prepare('SELECT id, group_id, start_time, end_time, capacity FROM sessions WHERE group_id = ?')
    .all(groupId);
}

export function createSessionRecord({ groupId, startTime, endTime, capacity }) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO sessions (group_id, start_time, end_time, capacity) VALUES (?, ?, ?, ?)')
    .run(groupId, startTime, endTime, capacity);
  return findSessionById(Number(lastInsertRowid));
}

export function updateSessionRecord(id, { startTime, endTime, capacity }) {
  db.prepare('UPDATE sessions SET start_time = ?, end_time = ?, capacity = ? WHERE id = ?')
    .run(startTime, endTime, capacity, id);
  return findSessionById(id);
}

export function deleteSessionById(id) {
  return db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
}

// --- Registrations ---
export function listSessionsForUser(userId) {
  return db
    .prepare(`
      SELECT
        s.id,
        s.group_id,
        g.title AS group_title,
        g.organizer_id,
        s.start_time,
        s.end_time,
        s.capacity,
        (SELECT COUNT(*) FROM registrations r2 WHERE r2.session_id = s.id) AS registered_count
      FROM registrations r
      JOIN sessions s ON s.id = r.session_id
      JOIN study_groups g ON g.id = s.group_id
      WHERE r.user_id = ?
      ORDER BY s.start_time ASC
    `)
    .all(userId);
}

export function listRegistrationsForSession(sessionId) {
  return db
    .prepare(`
      SELECT u.id, u.email
      FROM registrations r
      JOIN users u ON u.id = r.user_id
      WHERE r.session_id = ?
      ORDER BY r.id ASC
    `)
    .all(sessionId);
}

export function findRegistration(sessionId, userId) {
  return db
    .prepare('SELECT id, session_id, user_id FROM registrations WHERE session_id = ? AND user_id = ?')
    .get(sessionId, userId);
}

export function createRegistration(sessionId, userId) {
  return db
    .prepare('INSERT INTO registrations (session_id, user_id) VALUES (?, ?)')
    .run(sessionId, userId);
}

export function deleteRegistration(sessionId, userId) {
  return db
    .prepare('DELETE FROM registrations WHERE session_id = ? AND user_id = ?')
    .run(sessionId, userId);
}