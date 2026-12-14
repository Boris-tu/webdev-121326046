const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Service layer branch coverage (sessions, auth, agenda)', () => {
  let sessions;
  let auth;
  let agenda;
  let access;

  before(async () => {
    sessions = await import('../src/services/sessions.mjs');
    auth = await import('../src/services/auth.mjs');
    agenda = await import('../src/services/agenda.mjs');
    access = await import('../src/data/access.mjs');
  });

  it('covers sessions.mjs validation, organizer, edit, leave, and cancel branches', async () => {
    const organizer = await access.findUserByEmail('test@example.com');
    const otherUser = await access.createUser({
      email: 'other-cov@example.com',
      passwordHash: null,
      googleId: 'cov-sub-1',
    });

    assert.ok((await sessions.getGroups()).length > 0);
    assert.ok(Array.isArray(await sessions.getUpcomingSessions(new Date())));
    assert.ok(Array.isArray(await sessions.getMyUpcomingSessions(organizer.id, new Date())));

    // createGroup validation + success
    await assert.rejects(() => sessions.createGroup({ title: '   ', organizerId: organizer.id }), {
      status: 400,
    });
    await assert.rejects(() => sessions.createGroup({ organizerId: organizer.id }), { status: 400 });
    const group = await sessions.createGroup({ title: 'Coverage Group', organizerId: organizer.id });

    // getSessionDetail 404
    await assert.rejects(() => sessions.getSessionDetail(999999, organizer.id), { status: 404 });

    // scheduleSession 404, 403, 400s
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: 999999,
          startTime: '2027-06-01T10:00:00Z',
          endTime: '2027-06-01T12:00:00Z',
          capacity: 5,
          userId: organizer.id,
        }),
      { status: 404 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: '2027-06-01T10:00:00Z',
          endTime: '2027-06-01T12:00:00Z',
          capacity: 5,
          userId: otherUser.id,
        }),
      { status: 403 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: 'not-a-date',
          endTime: '2027-06-01T12:00:00Z',
          capacity: 5,
          userId: organizer.id,
        }),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: '2027-06-01T10:00:00Z',
          endTime: 'not-a-date',
          capacity: 5,
          userId: organizer.id,
        }),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: '2027-06-01T12:00:00Z',
          endTime: '2027-06-01T10:00:00Z',
          capacity: 5,
          userId: organizer.id,
        }),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: '2027-06-01T10:00:00Z',
          endTime: '2027-06-01T12:00:00Z',
          capacity: 2.5,
          userId: organizer.id,
        }),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.scheduleSession({
          groupId: group.id,
          startTime: '2027-06-01T10:00:00Z',
          endTime: '2027-06-01T12:00:00Z',
          capacity: 0,
          userId: organizer.id,
        }),
      { status: 400 }
    );

    // Schedule two non-overlapping sessions
    const s1 = await sessions.scheduleSession({
      groupId: group.id,
      startTime: '2027-06-01T10:00:00Z',
      endTime: '2027-06-01T12:00:00Z',
      capacity: 5,
      userId: organizer.id,
    });
    const s2 = await sessions.scheduleSession({
      groupId: group.id,
      startTime: '2027-06-01T13:00:00Z',
      endTime: '2027-06-01T15:00:00Z',
      capacity: 5,
      userId: organizer.id,
    });

    // joinSession 404 + leaveSession 404 & success
    await assert.rejects(() => sessions.joinSession(999999, organizer.id), { status: 404 });
    await assert.rejects(() => sessions.leaveSession(999999, organizer.id), { status: 404 });
    await sessions.joinSession(s1.id, otherUser.id);
    const afterLeave = await sessions.leaveSession(s1.id, otherUser.id);
    assert.equal(afterLeave.free_places, 5);

    // editSession 404, 403, 400s, 409 clash, and success
    await assert.rejects(
      () =>
        sessions.editSession(
          999999,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 404 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          otherUser.id
        ),
      { status: 403 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: 'bad', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: 'bad', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T18:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 1.5 },
          organizer.id
        ),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 0 },
          organizer.id
        ),
      { status: 400 }
    );
    await assert.rejects(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T11:00:00Z', endTime: '2027-06-01T12:30:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 409 }
    );
    const edited = await sessions.editSession(
      s2.id,
      { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 8 },
      organizer.id
    );
    assert.equal(edited.capacity, 8);

    // cancelSession 404, 403, and success
    await assert.rejects(() => sessions.cancelSession(999999, organizer.id), { status: 404 });
    await assert.rejects(() => sessions.cancelSession(s2.id, otherUser.id), { status: 403 });
    const cancelled = await sessions.cancelSession(s2.id, organizer.id);
    assert.deepEqual(cancelled, { cancelled: true, session_id: s2.id });
  });

  it('covers auth.mjs local and Google OAuth edge branches', async () => {
    assert.equal(await auth.authenticateLocal('', 'pass'), null);
    assert.equal(await auth.authenticateLocal('test@example.com', ''), null);
    assert.equal(await auth.authenticateLocal('missing@example.com', 'pass'), null);
    assert.equal(await auth.authenticateLocal('test@example.com', 'wrong-password'), null);

    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    assert.throws(
      () => auth.getGoogleAuthUrl({ state: 's1', redirectUri: 'http://localhost/cb' }),
      { status: 503 }
    );
    process.env.GOOGLE_CLIENT_ID = 'your_google_client_id';
    assert.throws(
      () => auth.getGoogleAuthUrl({ state: 's1', redirectUri: 'http://localhost/cb' }),
      { status: 503 }
    );
    process.env.GOOGLE_CLIENT_ID = 'real-id';
    const url = auth.getGoogleAuthUrl({ state: 's1', redirectUri: 'http://localhost/cb' });
    assert.match(url, /accounts\.google\.com/);

    delete process.env.GOOGLE_CLIENT_ID;
    await assert.rejects(
      () => auth.exchangeGoogleCode({ code: 'c1', redirectUri: 'http://localhost/cb' }),
      { status: 503 }
    );
    process.env.GOOGLE_CLIENT_ID = 'real-id';
    delete process.env.GOOGLE_CLIENT_SECRET;
    await assert.rejects(
      () => auth.exchangeGoogleCode({ code: 'c1', redirectUri: 'http://localhost/cb' }),
      { status: 503 }
    );

    process.env.GOOGLE_CLIENT_SECRET = 'real-secret';
    await assert.rejects(
      () =>
        auth.exchangeGoogleCode({
          code: 'c1',
          redirectUri: 'http://localhost/cb',
          fetchImpl: async () => ({ ok: false, status: 400 }),
        }),
      { status: 502 }
    );
    await assert.rejects(
      () =>
        auth.exchangeGoogleCode({
          code: 'c1',
          redirectUri: 'http://localhost/cb',
          fetchImpl: async (u) =>
            u.includes('/token')
              ? { ok: true, json: async () => ({ access_token: 'tok' }) }
              : { ok: false, status: 401 },
        }),
      { status: 502 }
    );

    await assert.rejects(
      () => auth.authenticateGoogleProfile({ googleId: '', email: 'a@b.com', emailVerified: true }),
      { status: 400 }
    );
    await assert.rejects(
      () => auth.authenticateGoogleProfile({ googleId: 'g1', email: '', emailVerified: true }),
      { status: 400 }
    );
    const first = await auth.authenticateGoogleProfile({
      googleId: 'returning-google-sub',
      email: 'returning@example.com',
      emailVerified: true,
    });
    const second = await auth.authenticateGoogleProfile({
      googleId: 'returning-google-sub',
      email: 'returning@example.com',
      emailVerified: true,
    });
    assert.equal(second.id, first.id);
  });

  it('covers agenda.mjs edge branches (404, placeholder key, HTTP error, array & empty payloads)', async () => {
    const upcoming = await sessions.getUpcomingSessions();
    const sessionId = upcoming[0].id;

    await assert.rejects(() => agenda.generateSessionAgenda(999999), { status: 404 });

    delete process.env.GEMINI_API_KEY;
    const noArgs = await agenda.generateSessionAgenda(sessionId);
    assert.equal(noArgs.source, 'fallback');

    const placeholderKey = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'your_gemini_key',
      timeoutMs: 1000,
    });
    assert.equal(placeholderKey.source, 'fallback');

    const httpErr = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'fake-key',
      fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    assert.equal(httpErr.source, 'fallback');

    const emptyPayload = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'fake-key',
      fetchImpl: async () => ({ ok: true, json: async () => ({}) }),
    });
    assert.equal(emptyPayload.source, 'fallback');

    const emptyItems = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'fake-key',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [] }) }] } }],
        }),
      }),
    });
    assert.equal(emptyItems.source, 'fallback');

    const rawArray = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'fake-key',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify([{ minutes: 30 }]) }],
              },
            },
          ],
        }),
      }),
    });
    assert.equal(rawArray.source, 'gemini');
    assert.equal(rawArray.items[0].title, '');
    assert.equal(rawArray.items[0].description, '');
  });
});