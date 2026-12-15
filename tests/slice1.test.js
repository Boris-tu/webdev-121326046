const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  throw new Error('DEMO_PASSWORD environment variable is required to run tests');
}

describe('Slice 1: Sign-in and upcoming sessions list', () => {
  let server;
  let baseUrl;
  let deleteSessionById;
  let sessionCookie;

  before(async () => {
    const { app } = await import('../src/index.mjs');
    const access = await import('../src/data/access.mjs');
    deleteSessionById = access.deleteSessionById;

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('AC-9 visitor opening /sessions without signing in is redirected to /login', async () => {
    const res = await fetch(`${baseUrl}/sessions`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/login');
  });

  it('AC-10 signed-in member sees seeded upcoming sessions with group title, time window, and free places', async () => {
    const loginRes = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.com', password: DEMO_PASSWORD }),
      redirect: 'manual',
    });
    assert.equal(loginRes.status, 302);
    assert.equal(loginRes.headers.get('location'), '/sessions');

    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie, 'Expected a session cookie');
    assert.match(setCookie, /HttpOnly/i);
    sessionCookie = setCookie.split(';')[0];

    const pageRes = await fetch(`${baseUrl}/sessions`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(pageRes.status, 200);

    const apiRes = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(apiRes.status, 200);
    const sessions = await apiRes.json();

    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].group_title, 'Node.js Enthusiasts');
    assert.ok(sessions[0].start_time);
    assert.ok(sessions[0].end_time);
    assert.equal(sessions[0].free_places, 5);
  });

  it('AC-1 /sessions returns only upcoming sessions whose start time is in the future', async () => {
    const apiRes = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(apiRes.status, 200);
    const sessions = await apiRes.json();

    const now = new Date();
    assert.ok(sessions.length > 0);
    for (const s of sessions) {
      assert.ok(new Date(s.start_time) > now, `Expected ${s.start_time} to be in the future`);
    }
  });

  it('AC-11 deleting a session row in the database removes it from /api/sessions', async () => {
    const beforeRes = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: sessionCookie },
    });
    const beforeSessions = await beforeRes.json();
    assert.equal(beforeSessions.length, 1);

    await deleteSessionById(beforeSessions[0].id);

    const afterRes = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Cookie: sessionCookie },
    });
    const afterSessions = await afterRes.json();
    assert.equal(afterSessions.length, 0);
  });
});