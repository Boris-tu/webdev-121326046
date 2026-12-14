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

  it('covers sessions.mjs validation, organizer, edit, leave, and cancel branches', () => {
    const organizer = access.findUserByEmail('test@example.com');
    const otherUser = access.createUser({
      email: 'other-cov@example.com',
      passwordHash: null,
      googleId: 'cov-sub-1',
    });

    assert.ok(sessions.getGroups().length > 0);
    assert.ok(Array.isArray(sessions.getUpcomingSessions(new Date())));
    assert.ok(Array.isArray(sessions.getMyUpcomingSessions(organizer.id, new Date())));

    // createGroup validation + success
    assert.throws(() => sessions.createGroup({ title: '   ', organizerId: organizer.id }), { status: 400 });
    assert.throws(() => sessions.createGroup({ organizerId: organizer.id }), { status: 400 });
    const group = sessions.createGroup({ title: 'Coverage Group', organizerId: organizer.id });

    // getSessionDetail 404
    assert.throws(() => sessions.getSessionDetail(999999, organizer.id), { status: 404 });

    // scheduleSession 404, 403, 400 (bad start, bad end, end<=start, non-int cap, <=0 cap)
    assert.throws(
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
    assert.throws(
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
    assert.throws(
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
    assert.throws(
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
    assert.throws(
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
    assert.throws(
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
    assert.throws(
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

    // Schedule two non-overlapping sessions (covers both sides of timesOverlap)
    const s1 = sessions.scheduleSession({
      groupId: group.id,
      startTime: '2027-06-01T10:00:00Z',
      endTime: '2027-06-01T12:00:00Z',
      capacity: 5,
      userId: organizer.id,
    });
    const s2 = sessions.scheduleSession({
      groupId: group.id,
      startTime: '2027-06-01T13:00:00Z',
      endTime: '2027-06-01T15:00:00Z',
      capacity: 5,
      userId: organizer.id,
    });

    // joinSession 404 + leaveSession 404 & success
    assert.throws(() => sessions.joinSession(999999, organizer.id), { status: 404 });
    assert.throws(() => sessions.leaveSession(999999, organizer.id), { status: 404 });
    sessions.joinSession(s1.id, otherUser.id);
    const afterLeave = sessions.leaveSession(s1.id, otherUser.id);
    assert.equal(afterLeave.free_places, 5);

    // editSession 404, 403, 400s, 409 clash, and success
    assert.throws(
      () =>
        sessions.editSession(
          999999,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 404 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          otherUser.id
        ),
      { status: 403 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: 'bad', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: 'bad', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T18:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 400 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 1.5 },
          organizer.id
        ),
      { status: 400 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 0 },
          organizer.id
        ),
      { status: 400 }
    );
    assert.throws(
      () =>
        sessions.editSession(
          s2.id,
          { startTime: '2027-06-01T11:00:00Z', endTime: '2027-06-01T12:30:00Z', capacity: 4 },
          organizer.id
        ),
      { status: 409 }
    );
    const edited = sessions.editSession(
      s2.id,
      { startTime: '2027-06-01T16:00:00Z', endTime: '2027-06-01T17:00:00Z', capacity: 8 },
      organizer.id
    );
    assert.equal(edited.capacity, 8);

    // cancelSession 404, 403, and success
    assert.throws(() => sessions.cancelSession(999999, organizer.id), { status: 404 });
    assert.throws(() => sessions.cancelSession(s2.id, otherUser.id), { status: 403 });
    const cancelled = sessions.cancelSession(s2.id, organizer.id);
    assert.deepEqual(cancelled, { cancelled: true, session_id: s2.id });
  });

  it('covers auth.mjs local and Google OAuth edge branches', async () => {
    // authenticateLocal edge cases
    assert.equal(await auth.authenticateLocal('', 'pass'), null);
    assert.equal(await auth.authenticateLocal('test@example.com', ''), null);
    assert.equal(await auth.authenticateLocal('missing@example.com', 'pass'), null);
    assert.equal(await auth.authenticateLocal('test@example.com', 'wrong-password'), null);

    // getGoogleAuthUrl missing, placeholder, and valid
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

    // exchangeGoogleCode missing creds (also exercises default fetchImpl parameter)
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

    // exchangeGoogleCode HTTP errors on token & userinfo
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

    // authenticateGoogleProfile incomplete profile & returning existing google_id
    assert.throws(
      () => auth.authenticateGoogleProfile({ googleId: '', email: 'a@b.com', emailVerified: true }),
      { status: 400 }
    );
    assert.throws(
      () => auth.authenticateGoogleProfile({ googleId: 'g1', email: '', emailVerified: true }),
      { status: 400 }
    );
    const first = auth.authenticateGoogleProfile({
      googleId: 'returning-google-sub',
      email: 'returning@example.com',
      emailVerified: true,
    });
    const second = auth.authenticateGoogleProfile({
      googleId: 'returning-google-sub',
      email: 'returning@example.com',
      emailVerified: true,
    });
    assert.equal(second.id, first.id);
  });

  it('covers agenda.mjs edge branches (404, placeholder key, HTTP error, array & empty payloads)', async () => {
    const upcoming = sessions.getUpcomingSessions();
    const sessionId = upcoming[0].id;

    // 404 session
    await assert.rejects(() => agenda.generateSessionAgenda(999999), { status: 404 });

    // Default options object (no second arg) + placeholder key
    delete process.env.GEMINI_API_KEY;
    const noArgs = await agenda.generateSessionAgenda(sessionId);
    assert.equal(noArgs.source, 'fallback');

    const placeholderKey = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'your_gemini_key',
      timeoutMs: 1000,
    });
    assert.equal(placeholderKey.source, 'fallback');

    // Non-OK HTTP status -> fallback
    const httpErr = await agenda.generateSessionAgenda(sessionId, {
      apiKey: 'fake-key',
      fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    assert.equal(httpErr.source, 'fallback');

    // Empty / missing text response -> fallback (covers empty rawText & empty items)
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

    // Raw JSON array with missing title/description fields + no goalNotes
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