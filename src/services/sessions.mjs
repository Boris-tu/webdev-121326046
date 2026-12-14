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

export function getGroups() {
  return listStudyGroups();
}

export function createGroup({ title, organizerId }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new ServiceError(400, 'Group title is required');
  }
  return createStudyGroup({ title: cleanTitle, organizerId });
}

export function getUpcomingSessions(now = new Date()) {
  const rows = listAllSessionsWithCounts();
  return rows
    .filter((row) => new Date(row.start_time) > now)
    .map(formatSession);
}

export function getMyUpcomingSessions(userId, now = new Date()) {
  const rows = listSessionsForUser(userId);
  return rows
    .filter((row) => new Date(row.start_time) > now)
    .map(formatSession);
}

export function getSessionDetail(sessionId, userId) {
  const row = findSessionById(sessionId);
  if (!row) {
    throw new ServiceError(404, 'Session not found');
  }
  const formatted = formatSession(row);
  const isOrganizer = row.organizer_id === userId;
  const isRegistered = Boolean(findRegistration(sessionId, userId));

  const detail = {
    ...formatted,
    is_organizer: isOrganizer,
    is_registered: isRegistered,
  };

  if (isOrganizer) {
    detail.registrations = listRegistrationsForSession(sessionId);
  }

  return detail;
}

export function scheduleSession({ groupId, startTime, endTime, capacity, userId }) {
  const group = findStudyGroupById(groupId);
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

  const existing = listSessionsByGroupId(groupId);
  const clash = existing.find((s) => timesOverlap(startTime, endTime, s.start_time, s.end_time));
  if (clash) {
    throw new ServiceError(409, 'This session overlaps an existing session in the same study group');
  }

  const created = createSessionRecord({
    groupId,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    capacity: cap,
  });
  return formatSession(created);
}

export function joinSession(sessionId, userId) {
  const session = findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }

  if (findRegistration(sessionId, userId)) {
    throw new ServiceError(409, 'You are already registered for this session');
  }

  const freePlaces = session.capacity - session.registered_count;
  if (freePlaces <= 0) {
    throw new ServiceError(409, 'This session is full');
  }

  const mySessions = listSessionsForUser(userId);
  const clash = mySessions.find((s) =>
    timesOverlap(session.start_time, session.end_time, s.start_time, s.end_time)
  );
  if (clash) {
    throw new ServiceError(409, 'This session overlaps another session you are registered for');
  }

  createRegistration(sessionId, userId);
  return formatSession(findSessionById(sessionId));
}

export function leaveSession(sessionId, userId) {
  const session = findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }
  deleteRegistration(sessionId, userId);
  return formatSession(findSessionById(sessionId));
}

export function editSession(sessionId, { startTime, endTime, capacity }, userId) {
  const session = findSessionById(sessionId);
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

  const existing = listSessionsByGroupId(session.group_id).filter((s) => s.id !== session.id);
  const clash = existing.find((s) => timesOverlap(startTime, endTime, s.start_time, s.end_time));
  if (clash) {
    throw new ServiceError(409, 'This session overlaps an existing session in the same study group');
  }

  const updated = updateSessionRecord(sessionId, {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    capacity: cap,
  });
  return formatSession(updated);
}

export function cancelSession(sessionId, userId) {
  const session = findSessionById(sessionId);
  if (!session) {
    throw new ServiceError(404, 'Session not found');
  }
  if (session.organizer_id !== userId) {
    throw new ServiceError(403, 'Only the group organizer can cancel this session');
  }

  deleteSessionById(sessionId);
  return { cancelled: true, session_id: sessionId };
}