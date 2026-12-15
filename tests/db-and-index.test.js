const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  throw new Error('DEMO_PASSWORD environment variable is required to run tests');
}

describe('100% coverage for db.mjs, index.mjs, and route branches', () => {
  it('covers all branches in src/data/db.mjs (Postgres defaults, SQLite file path, and existing-seed skip)', async () => {
    const { createDatabase, toPgSql } = await import('../src/data/db.mjs');

    assert.equal(
      toPgSql('SELECT * FROM users WHERE id = ? AND email = ?'),
      'SELECT * FROM users WHERE id = $1 AND email = $2'
    );

    const executed = [];
    class FakePool {
      constructor(opts) {
        this.opts = opts;
      }
      async query(sql, params = []) {
        executed.push({ sql, params });
        if (sql.startsWith('SELECT id FROM migrations')) {
          return { rows: [{ id: 1 }], rowCount: 1 };
        }
        if (sql.startsWith('SELECT *')) {
          return { rows: [{ id: 7 }], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      }
      async end() {
        executed.push({ ended: true });
      }
    }

    const pgDb = await createDatabase({
      databaseUrl: 'postgres://user:pass@localhost:5432/testdb',
      nodeEnv: 'production',
      seedDemo: false,
      databaseSsl: 'false',
      PoolClass: FakePool,
    });

    assert.equal(pgDb.isPostgres, true);
    assert.deepEqual(await pgDb.all('SELECT * FROM users'), [{ id: 7 }]);
    assert.deepEqual(await pgDb.all('SELECT * FROM users WHERE id = ?', [7]), [{ id: 7 }]);
    assert.deepEqual(await pgDb.get('SELECT * FROM users'), { id: 7 });
    assert.deepEqual(await pgDb.get('SELECT * FROM users WHERE id = ?', [7]), { id: 7 });
    assert.deepEqual(await pgDb.run('DELETE FROM users'), { changes: 1 });
    assert.deepEqual(await pgDb.run('DELETE FROM users WHERE id = ?', [7]), { changes: 1 });
    await pgDb.exec('SELECT 1');
    await pgDb.close();
    assert.ok(executed.some((e) => e.ended));

    const pgSslDb = await createDatabase({
      databaseUrl: 'postgresql://user:pass@localhost:5432/testdb',
      nodeEnv: 'production',
      seedDemo: false,
      PoolClass: FakePool,
    });
    await pgSslDb.close();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-groups-db-'));
    const origCwd = process.cwd();
    fs.cpSync(path.join(origCwd, 'migrations'), path.join(tmpDir, 'migrations'), { recursive: true });

    try {
      process.chdir(tmpDir);
      const firstFileDb = await createDatabase({
        databaseUrl: '',
        nodeEnv: 'development',
        seedDemo: false,
        demoPassword: '',
      });
      assert.equal((await firstFileDb.all('SELECT email FROM users')).length, 1);
      await firstFileDb.close();

      const secondFileDb = await createDatabase({
        databaseUrl: '',
        nodeEnv: 'development',
        seedDemo: false,
      });
      assert.equal((await secondFileDb.all('SELECT email FROM users')).length, 1);
      await secondFileDb.close();

      const prodSkipDb = await createDatabase({
        databaseUrl: '',
        nodeEnv: 'production',
        seedDemo: true,
        dbPath: path.join(tmpDir, 'prod.db'),
      });
      assert.equal((await prodSkipDb.all('SELECT email FROM users')).length, 0);
      await prodSkipDb.close();

      const stagingSkipDb = await createDatabase({
        databaseUrl: '',
        nodeEnv: 'staging',
        seedDemo: false,
        dbPath: path.join(tmpDir, 'staging-skip.db'),
      });
      assert.equal((await stagingSkipDb.all('SELECT email FROM users')).length, 0);
      await stagingSkipDb.close();

      const stagingSeedDb = await createDatabase({
        databaseUrl: '',
        nodeEnv: 'staging',
        seedDemo: true,
        demoPassword: 'custom-seed-pass',
        dbPath: path.join(tmpDir, 'staging-seed.db'),
      });
      assert.equal((await stagingSeedDb.all('SELECT email FROM users')).length, 1);
      await stagingSeedDb.close();
    } finally {
      process.chdir(origCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('covers all remaining branches in routes/auth.mjs and routes/sessions.mjs', async (t) => {
    const { app } = await import('../src/index.mjs');
    const db = (await import('../src/data/db.mjs')).default;

    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ email: 'test@example.com', password: DEMO_PASSWORD }),
        redirect: 'manual',
      });
      const cookie = loginRes.headers.get('set-cookie').split(';')[0];

      const badLoginRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'not-form-or-json',
      });
      assert.equal(badLoginRes.status, 500);

      process.env.GOOGLE_CLIENT_ID = 'cov-client-id';
      process.env.GOOGLE_REDIRECT_URI = 'https://example.com/auth/google/callback';
      const redirectRes = await fetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
      assert.equal(redirectRes.status, 302);
      assert.match(redirectRes.headers.get('location'), /example\.com/);
      delete process.env.GOOGLE_REDIRECT_URI;

      t.mock.method(crypto, 'randomBytes', () => {
        throw new Error('entropy failure');
      });
      const googleErrRes = await fetch(`${baseUrl}/auth/google`);
      assert.equal(googleErrRes.status, 500);
      t.mock.restoreAll();

      const grp = await (await fetch(`${baseUrl}/api/groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Route Edit & Delete Group' }),
      })).json();

      const created = await (await fetch(`${baseUrl}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          group_id: grp.id,
          start_time: '2027-08-01T10:00:00Z',
          end_time: '2027-08-01T12:00:00Z',
          capacity: 5,
        }),
      })).json();

      const put200 = await fetch(`${baseUrl}/api/sessions/${created.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          start_time: '2027-08-01T11:00:00Z',
          end_time: '2027-08-01T13:00:00Z',
          capacity: 8,
        }),
      });
      assert.equal(put200.status, 200);
      assert.equal((await put200.json()).capacity, 8);

      const del200 = await fetch(`${baseUrl}/api/sessions/${created.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
      assert.equal(del200.status, 200);
      assert.deepEqual(await del200.json(), { cancelled: true, session_id: created.id });

      const put404 = await fetch(`${baseUrl}/api/sessions/999999`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          start_time: '2027-07-01T10:00:00Z',
          end_time: '2027-07-01T12:00:00Z',
          capacity: 5,
        }),
      });
      assert.equal(put404.status, 404);

      const del404 = await fetch(`${baseUrl}/api/sessions/999999`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
      assert.equal(del404.status, 404);

      const agendaNoBody = await fetch(`${baseUrl}/api/sessions/999999/agenda`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain', Cookie: cookie },
        body: '',
      });
      assert.equal(agendaNoBody.status, 404);

      t.mock.method(db, 'all', async () => {
        throw new Error('simulated database outage');
      });

      const groups500 = await fetch(`${baseUrl}/api/groups`, {
        headers: { Cookie: cookie },
      });
      assert.equal(groups500.status, 500);
      assert.deepEqual(await groups500.json(), { error: 'Internal server error' });

      const sessions500 = await fetch(`${baseUrl}/api/sessions`, {
        headers: { Cookie: cookie },
      });
      assert.equal(sessions500.status, 500);
      assert.deepEqual(await sessions500.json(), { error: 'Internal server error' });

      t.mock.restoreAll();
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('covers /health, /, /logout, explicit startServer port, and default startServer port in src/index.mjs', async () => {
    const origPort = process.env.PORT;
    process.env.PORT = '0';

    const { startServer } = await import('../src/index.mjs');
    const server = await startServer();
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      assert.deepEqual(await healthRes.json(), { status: 'ok' });

      const rootGuest = await fetch(`${baseUrl}/`, { redirect: 'manual' });
      assert.equal(rootGuest.status, 302);
      assert.equal(rootGuest.headers.get('location'), '/login');

      const loginRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ email: 'test@example.com', password: DEMO_PASSWORD }),
        redirect: 'manual',
      });
      const cookie = loginRes.headers.get('set-cookie').split(';')[0];

      const rootAuthed = await fetch(`${baseUrl}/`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(rootAuthed.status, 302);
      assert.equal(rootAuthed.headers.get('location'), '/sessions');

      const logoutRes = await fetch(`${baseUrl}/logout`, {
        method: 'POST',
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(logoutRes.status, 302);
      assert.equal(logoutRes.headers.get('location'), '/login');

      const explicitServer = await startServer(0);
      await new Promise((resolve) => explicitServer.close(resolve));

      delete process.env.PORT;
      const defaultPortServer = await startServer();
      assert.equal(defaultPortServer.address().port, 3000);
      await new Promise((resolve) => defaultPortServer.close(resolve));
    } finally {
      if (origPort === undefined) delete process.env.PORT;
      else process.env.PORT = origPort;
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
