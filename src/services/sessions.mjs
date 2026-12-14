import {
  createRegistration,
  createSessionRecord,
  createStudyGroup,
  deleteRegistration,
  deleteSessionById,
  findRegistration,
  findSessionById,
  findStudyGroupById,
  listAllSessionsWithCounts,
  listRegistrationsForSession,
  listSessionsByGroupId,
  listSessionsForUser,
  listStudyGroups,
  updateSessionRecord,
} from '../data/access.mjs';

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function formatSession(row) {
  return {
    id: row.id,
    group_id: row.group_id,
    group_title: row.group_title,
    organizer_id: row.organizer_id,
    start_time: row.start_time,
    end_time: row.end_time,
    capacity: row.capacity,
    free_places: Math.max(0, row.capacity - row.registered_count),
  };
}

function timesOverlap(startA, endA, startB, endB) {
  return new Date(startA) < new Date(endB) && new Date(startB) < new Date(endA);
}

export async function getGroups() {
  return listStudyGroups();
}

export async function createGroup({ title, organizerId }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new ServiceError(400, 'Group title is required');
  }
  return createStudyGroup({ title: cleanTitle, organizerId });
}

export async function getUpcomingSessions(now = new Date()) {
  const rows = await listAllSessionsWithCounts();
  return rows.filter((row) => new Date(row.start_time) > now).map(formatSession);
}

export async function getMyUpcomingSessions(userId, now = new Date()) {
  const rows = await listSessionsForUser(userId);
  return rows.filter((row) => new Date(row.start_time) > now).map(formatSession);
}

export async function getSessionDetail(sessionId, userId) {
  const row = await findSessionById(sessionId);
  if (!row) {
    throw new ServiceError(404, 'Session not found');
  }
  const formatted = formatSession(row);
  const isOrganizer = row.organizer_id === userId;
  const isRegistered = Boolean(await findRegistration(sessionId, userId));

  const detail = {
    ...formatted,
    is_organizer: isOrganizer,
    is_registered: isRegistered,
  };

  if (isOrganizer) {
    detail.registrations = await listRegistrationsForSession(sessionId);
  }

  return detail;
}

export async function scheduleSession({ groupId, startTime, endTime, capacity, userId }) {
  const group = await findStudyGroupById(groupId);
  if (!group) {
    throw new ServiceError(404, 'Study group not found');
  }
  if (group.organizer_id !== userId) {
    throw new ServiceError(403, 'Only the group organizer can schedule sessions');
  }

  const start = new Date(startTime);
  const end = new Date(endTime);
  const cap = Number(capacity);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new ServiceError(400, 'End time must be after start time');
  }
  if (!Number.isInteger(cap) || cap <= 0) {
    throw new ServiceError(400, 'Capacity must be a positive whole number');
  }

  const existing = await listSessionsByGroupId(groupId);
  const clash = existing.find((s) => timesOverlap(startTime, endTime, s.start_time, s.end_time));
  if (clash) {
    throw new ServiceError(409, 'This session overlaps an existing session in the same study group');
  }

  const created = await createSessionRecord({
    groupId,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    capacity: cap,
  });
  return formatSession(created);
}

export async function joinSession(sessionId, userId) {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }

  if (await findRegistration(sessionId, userId)) {
    throw new ServiceError(409, 'You are already registered for this session');
  }

  const freePlaces = session.capacity - session.registered_count;
  if (freePlaces <= 0) {
    throw new ServiceError(409, 'This session is full');
  }

  const mySessions = await listSessionsForUser(userId);
  const clash = mySessions.find((s) =>
    timesOverlap(session.start_time, session.end_time, s.start_time, s.end_time)
  );
  if (clash) {
    throw new ServiceError(409, 'This session overlaps another session you are registered for');
  }

  await createRegistration(sessionId, userId);
  return formatSession(await findSessionById(sessionId));
}

export async function leaveSession(sessionId, userId) {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }
  await deleteRegistration(sessionId, userId);
  return formatSession(await findSessionById(sessionId));
}

export async function editSession(sessionId, { startTime, endTime, capacity }, userId) {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }
  if (session.organizer_id !== userId) {
    throw new ServiceError(403, 'Only the group organizer can edit this session');
  }

  const start = new Date(startTime);
  const end = new Date(endTime);
  const cap = Number(capacity);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new ServiceError(400, 'End time must be after start time');
  }
  if (!Number.isInteger(cap) || cap <= 0) {
    throw new ServiceError(400, 'Capacity must be a positive whole number');
  }

  const existing = (await listSessionsByGroupId(session.group_id)).filter(
    (s) => s.id !== session.id
  );
  const clash = existing.find((s) => timesOverlap(startTime, endTime, s.start_time, s.end_time));
  if (clash) {
    throw new ServiceError(409, 'This session overlaps an existing session in the same study group');
  }

  const updated = await updateSessionRecord(sessionId, {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    capacity: cap,
  });
  return formatSession(updated);
}

export async function cancelSession(sessionId, userId) {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }
  if (session.organizer_id !== userId) {
    throw new ServiceError(403, 'Only the group organizer can cancel this session');
  }

  await deleteSessionById(sessionId);
  return { cancelled: true, session_id: sessionId };
}