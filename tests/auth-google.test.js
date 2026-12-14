const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Google OAuth & account linking (AC-6)', () => {
  let auth;
  let access;
  let db;

  before(async () => {
    auth = await import('../src/services/auth.mjs');
    access = await import('../src/data/access.mjs');
    db = (await import('../src/data/db.mjs')).default;
  });

  it('AC-6 verified Google email matching an existing password account signs into the same account with no second row in users', async () => {
    const existing = await access.findUserByEmail('test@example.com');
    assert.ok(existing);
    const countBefore = Number((await db.get('SELECT COUNT(*) AS c FROM users')).c);

    const user = await auth.authenticateGoogleProfile({
      googleId: 'google-sub-12345',
      email: 'test@example.com',
      emailVerified: true,
    });

    const countAfter = Number((await db.get('SELECT COUNT(*) AS c FROM users')).c);
    assert.equal(user.id, existing.id);
    assert.equal(countAfter, countBefore);
    assert.equal((await access.findUserById(existing.id)).google_id, 'google-sub-12345');
  });

  it('refuses to link an unverified Google email to an existing local account', async () => {
    await assert.rejects(
      () =>
        auth.authenticateGoogleProfile({
          googleId: 'google-unverified-999',
          email: 'test@example.com',
          emailVerified: false,
        }),
      { status: 403 }
    );
  });

  it('creates a Google-only user with null password_hash who cannot sign in with a local password', async () => {
    const created = await auth.authenticateGoogleProfile({
      googleId: 'google-only-sub-777',
      email: 'googleonly@example.com',
      emailVerified: true,
    });

    const row = await access.findUserById(created.id);
    assert.equal(row.password_hash, null);
    assert.equal(await auth.authenticateLocal('googleonly@example.com', 'anything'), null);
  });

  it('exchanges an authorization code using a fake HTTP client without network access', async () => {
    process.env.GOOGLE_CLIENT_ID = 'fake-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'fake-client-secret';

    const fakeFetch = async (url) => {
      if (url.includes('/token')) {
        return { ok: true, json: async () => ({ access_token: 'fake-access-token' }) };
      }
      if (url.includes('/userinfo')) {
        return {
          ok: true,
          json: async () => ({
            sub: 'fake-sub-1',
            email: 'fake@example.com',
            email_verified: true,
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const profile = await auth.exchangeGoogleCode({
      code: 'fake-code',
      redirectUri: 'http://localhost:3000/auth/google/callback',
      fetchImpl: fakeFetch,
    });

    assert.deepEqual(profile, {
      googleId: 'fake-sub-1',
      email: 'fake@example.com',
      emailVerified: true,
    });
  });
});