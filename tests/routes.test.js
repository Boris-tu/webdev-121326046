const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  throw new Error('DEMO_PASSWORD environment variable is required to run tests');
}

describe('HTTP routes coverage (auth & sessions)', () => {
  let server;
  let baseUrl;

  before(async () => {
    const mod = await import('../src/index.mjs');
    const app = mod.default || mod.app;
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  async function loginCookie() {
    const res = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'test@example.com', password: DEMO_PASSWORD }),
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    return res.headers.get('set-cookie').split(';')[0];
  }

  it('covers /login and /auth/google routes including callback success and error paths', async () => {
    // GET /login
    const loginPage = await fetch(`${baseUrl}/login`);
    assert.equal(loginPage.status, 200);

    // POST /login with invalid password -> 401
    const badLogin = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'test@example.com', password: 'wrong' }),
      redirect: 'manual',
    });
    assert.equal(badLogin.status, 401);

    // GET /auth/google when not configured -> 503
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    const unconfigured = await fetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
    assert.equal(unconfigured.status, 503);

    // Helper to start Google OAuth and capture session cookie + CSRF state
    process.env.GOOGLE_CLIENT_ID = 'route-test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'route-test-client-secret';

    async function startGoogleFlow() {
      const res = await fetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
      assert.equal(res.status, 302);
      const location = new URL(res.headers.get('location'));
      const state = location.searchParams.get('state');
      const cookie = res.headers.get('set-cookie').split(';')[0];
      return { state, cookie };
    }

    // Invalid state -> 400
    const badCb = await fetch(`${baseUrl}/auth/google/callback?code=abc&state=wrong`, {
      redirect: 'manual',
    });
    assert.equal(badCb.status, 400);

    const realFetch = globalThis.fetch;
    try {
      // Callback ServiceError (502 when token exchange returns non-OK)
      const flow1 = await startGoogleFlow();
      globalThis.fetch = async (url, opts) => {
        if (String(url).includes('oauth2.googleapis.com/token')) {
          return { ok: false, status: 400 };
        }
        return realFetch(url, opts);
      };
      const cb502 = await realFetch(
        `${baseUrl}/auth/google/callback?code=c1&state=${flow1.state}`,
        { headers: { Cookie: flow1.cookie }, redirect: 'manual' }
      );
      assert.equal(cb502.status, 502);

      // Callback unexpected error -> 500
      const flow2 = await startGoogleFlow();
      globalThis.fetch = async (url, opts) => {
        if (String(url).includes('oauth2.googleapis.com/token')) {
          throw new Error('Network failure');
        }
        return realFetch(url, opts);
      };
      const cb500 = await realFetch(
        `${baseUrl}/auth/google/callback?code=c2&state=${flow2.state}`,
        { headers: { Cookie: flow2.cookie }, redirect: 'manual' }
      );
      assert.equal(cb500.status, 500);

      // Callback success -> 302 to /sessions
      const flow3 = await startGoogleFlow();
      globalThis.fetch = async (url, opts) => {
        const u = String(url);
        if (u.includes('oauth2.googleapis.com/token')) {
          return { ok: true, json: async () => ({ access_token: 'tok-route' }) };
        }
        if (u.includes('googleapis.com/oauth2/v3/userinfo')) {
          return {
            ok: true,
            json: async () => ({
              sub: 'route-google-sub',
              email: 'test@example.com',
              email_verified: true,
            }),
          };
        }
        return realFetch(url, opts);
      };
      const cbOk = await realFetch(
        `${baseUrl}/auth/google/callback?code=c3&state=${flow3.state}`,
        { headers: { Cookie: flow3.cookie }, redirect: 'manual' }
      );
      assert.equal(cbOk.status, 302);
      assert.equal(cbOk.headers.get('location'), '/sessions');
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('covers /sessions pages, groups, leave, agenda, and API auth/error routes', async () => {
    // Unauthenticated API call -> 401
    const unauth = await fetch(`${baseUrl}/api/sessions`);
    assert.equal(unauth.status, 401);

    const cookie = await loginCookie();
    const headers = { Cookie: cookie, 'Content-Type': 'application/json' };

    // HTML pages
    const detailPage = await fetch(`${baseUrl}/sessions/1`, { headers: { Cookie: cookie } });
    assert.equal(detailPage.status, 200);
    const createPage = await fetch(`${baseUrl}/create`, { headers: { Cookie: cookie } });
    assert.equal(createPage.status, 200);

    // Groups GET + POST error path
    const groupsRes = await fetch(`${baseUrl}/api/groups`, { headers: { Cookie: cookie } });
    assert.equal(groupsRes.status, 200);
    assert.ok((await groupsRes.json()).length > 0);

    const badGroup = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(badGroup.status, 400);

    // Session detail 404
    const missingDetail = await fetch(`${baseUrl}/api/sessions/999999`, {
      headers: { Cookie: cookie },
    });
    assert.equal(missingDetail.status, 404);

    // Leave session success & 404
    const leaveOk = await fetch(`${baseUrl}/api/sessions/1/leave`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(leaveOk.status, 200);

    const leave404 = await fetch(`${baseUrl}/api/sessions/999999/leave`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(leave404.status, 404);

    // Agenda endpoint fallback & 404 (no real network call)
    delete process.env.GEMINI_API_KEY;
    const agendaOk = await fetch(`${baseUrl}/api/sessions/1/agenda`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ goal_notes: 'Review promises' }),
    });
    assert.equal(agendaOk.status, 200);
    const agendaBody = await agendaOk.json();
    assert.equal(agendaBody.source, 'fallback');

    const agenda404 = await fetch(`${baseUrl}/api/sessions/999999/agenda`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ goal_notes: '' }),
    });
    assert.equal(agenda404.status, 404);
  });
});