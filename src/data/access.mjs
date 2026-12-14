import db from './db.mjs';

// --- Users ---
export async function findUserByEmail(email) {
  return db.get('SELECT id, email, password_hash, google_id FROM users WHERE email = ?', [email]);
}

export async function findUserById(id) {
  return db.get('SELECT id, email, password_hash, google_id FROM users WHERE id = ?', [id]);
}

export async function findUserByGoogleId(googleId) {
  return db.get('SELECT id, email, password_hash, google_id FROM users WHERE google_id = ?', [
    googleId,
  ]);
}

export async function createUser({ email, passwordHash = null, googleId = null }) {
  const row = await db.get(
    'INSERT INTO users (email, password_hash, google_id) VALUES (?, ?, ?) RETURNING id',
    [email, passwordHash, googleId]
  );
  return findUserById(Number(row.id));
}

export async function linkGoogleIdToUser(userId, googleId) {
  await db.run('UPDATE users SET google_id = ? WHERE id = ?', [googleId, userId]);
  return findUserById(userId);
}

// --- Study Groups ---
export async function createStudyGroup({ title, organizerId }) {
  const row = await db.get(
    'INSERT INTO study_groups (title, organizer_id) VALUES (?, ?) RETURNING id',
    [title, organizerId]
  );
  return findStudyGroupById(Number(row.id));
}

export async function findStudyGroupById(id) {
  return db.get('SELECT id, title, organizer_id FROM study_groups WHERE id = ?', [id]);
}

export async function listStudyGroups() {
  return db.all('SELECT id, title, organizer_id FROM study_groups ORDER BY id ASC');
}

// --- Sessions ---
export async function listAllSessionsWithCounts() {
  return db.all(`
    SELECT
      s.id,
      s.group_id,
      g.title AS group_title,
      g.organizer_id,
      s.start_time,
      s.end_time,
      s.capacity,
      CAST(COUNT(r.session_id) AS INTEGER) AS registered_count
    FROM sessions s
    JOIN study_groups g ON g.id = s.group_id
    LEFT JOIN registrations r ON r.session_id = s.id
    GROUP BY s.id, g.id
    ORDER BY s.start_time ASC
  `);
}

export async function findSessionById(id) {
  return db.get(
    `
    SELECT
      s.id,
      s.group_id,
      g.title AS group_title,
      g.organizer_id,
      s.start_time,
      s.end_time,
      s.capacity,
      CAST(COUNT(r.session_id) AS INTEGER) AS registered_count
    FROM sessions s
    JOIN study_groups g ON g.id = s.group_id
    LEFT JOIN registrations r ON r.session_id = s.id
    WHERE s.id = ?
    GROUP BY s.id, g.id
  `,
    [id]
  );
}

export async function listSessionsByGroupId(groupId) {
  return db.all(
    'SELECT id, group_id, start_time, end_time, capacity FROM sessions WHERE group_id = ?',
    [groupId]
  );
}

export async function createSessionRecord({ groupId, startTime, endTime, capacity }) {
  const row = await db.get(
    'INSERT INTO sessions (group_id, start_time, end_time, capacity) VALUES (?, ?, ?, ?) RETURNING id',
    [groupId, startTime, endTime, capacity]
  );
  return findSessionById(Number(row.id));
}

export async function updateSessionRecord(id, { startTime, endTime, capacity }) {
  await db.run('UPDATE sessions SET start_time = ?, end_time = ?, capacity = ? WHERE id = ?', [
    startTime,
    endTime,
    capacity,
    id,
  ]);
  return findSessionById(id);
}

export async function deleteSessionById(id) {
  return db.run('DELETE FROM sessions WHERE id = ?', [id]);
}

// --- Registrations ---
export async function listSessionsForUser(userId) {
  return db.all(
    `
    SELECT
      s.id,
      s.group_id,
      g.title AS group_title,
      g.organizer_id,
      s.start_time,
      s.end_time,
      s.capacity,
      CAST((SELECT COUNT(*) FROM registrations r2 WHERE r2.session_id = s.id) AS INTEGER) AS registered_count
    FROM registrations r
    JOIN sessions s ON s.id = r.session_id
    JOIN study_groups g ON g.id = s.group_id
    WHERE r.user_id = ?
    ORDER BY s.start_time ASC
  `,
    [userId]
  );
}

export async function listRegistrationsForSession(sessionId) {
  return db.all(
    `
    SELECT u.id, u.email
    FROM registrations r
    JOIN users u ON u.id = r.user_id
    WHERE r.session_id = ?
    ORDER BY r.id ASC
  `,
    [sessionId]
  );
}

export async function findRegistration(sessionId, userId) {
  return db.get(
    'SELECT id, session_id, user_id FROM registrations WHERE session_id = ? AND user_id = ?',
    [sessionId, userId]
  );
}

export async function createRegistration(sessionId, userId) {
  return db.run('INSERT INTO registrations (session_id, user_id) VALUES (?, ?)', [
    sessionId,
    userId,
  ]);
}

export async function deleteRegistration(sessionId, userId) {
  return db.run('DELETE FROM registrations WHERE session_id = ? AND user_id = ?', [
    sessionId,
    userId,
  ]);
}