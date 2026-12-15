const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  throw new Error('DEMO_PASSWORD environment variable is required to run tests');
}

describe('Core study group & session rules (AC-2 to AC-5)', () => {
  let server;
  let baseUrl;
  let access;
  let organizerCookie;
  let memberCookie;
  let member2Cookie;

  async function loginAs(email, password) {
    const res = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    return res.headers.get('set-cookie').split(';')[0];
  }

  before(async () => {
    const { app } = await import('../src/index.mjs');
    access = await import('../src/data/access.mjs');

    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    await access.createUser({ email: 'member1@example.com', passwordHash: hash });
    await access.createUser({ email: 'member2@example.com', passwordHash: hash });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    organizerCookie = await loginAs('test@example.com', DEMO_PASSWORD);
    memberCookie = await loginAs('member1@example.com', DEMO_PASSWORD);
    member2Cookie = await loginAs('member2@example.com', DEMO_PASSWORD);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('AC-2 joining a full session returns 409 "This session is full" and leaves registrations unchanged', async () => {
    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ title: 'Capacity Test Group' }),
    });
    const group = await groupRes.json();

    const start = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 50 * 3600 * 1000).toISOString();
    const sessRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: group.id, start_time: start, end_time: end, capacity: 1 }),
    });
    const session = await sessRes.json();

    const firstJoin = await fetch(`${baseUrl}/api/sessions/${session.id}/join`, {
      method: 'POST',
      headers: { Cookie: memberCookie },
    });
    assert.equal(firstJoin.status, 200);

    const beforeCount = (await access.listRegistrationsForSession(session.id)).length;
    assert.equal(beforeCount, 1);

    const secondJoin = await fetch(`${baseUrl}/api/sessions/${session.id}/join`, {
      method: 'POST',
      headers: { Cookie: member2Cookie },
    });
    assert.equal(secondJoin.status, 409);
    const body = await secondJoin.json();
    assert.equal(body.error, 'This session is full');
    assert.equal((await access.listRegistrationsForSession(session.id)).length, beforeCount);
  });

  it('AC-3 scheduling an overlapping session in the same group returns 409 and inserts no row', async () => {
    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ title: 'Group Clash Test' }),
    });
    const group = await groupRes.json();

    const s1Start = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const s1End = new Date(Date.now() + 74 * 3600 * 1000).toISOString();
    const okRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: group.id, start_time: s1Start, end_time: s1End, capacity: 5 }),
    });
    assert.equal(okRes.status, 201);

    const beforeCount = (await access.listSessionsByGroupId(group.id)).length;

    const s2Start = new Date(Date.now() + 73 * 3600 * 1000).toISOString();
    const s2End = new Date(Date.now() + 75 * 3600 * 1000).toISOString();
    const clashRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: group.id, start_time: s2Start, end_time: s2End, capacity: 5 }),
    });
    assert.equal(clashRes.status, 409);
    const body = await clashRes.json();
    assert.match(body.error, /overlap/i);
    assert.equal((await access.listSessionsByGroupId(group.id)).length, beforeCount);
  });

  it('AC-4 joining a session that overlaps another registered session returns 409 and leaves registrations unchanged', async () => {
    const g1 = await (await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ title: 'Member Clash Group A' }),
    })).json();
    const g2 = await (await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ title: 'Member Clash Group B' }),
    })).json();

    const startA = new Date(Date.now() + 96 * 3600 * 1000).toISOString();
    const endA = new Date(Date.now() + 98 * 3600 * 1000).toISOString();
    const sessA = await (await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: g1.id, start_time: startA, end_time: endA, capacity: 5 }),
    })).json();

    const startB = new Date(Date.now() + 97 * 3600 * 1000).toISOString();
    const endB = new Date(Date.now() + 99 * 3600 * 1000).toISOString();
    const sessB = await (await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: g2.id, start_time: startB, end_time: endB, capacity: 5 }),
    })).json();

    const joinA = await fetch(`${baseUrl}/api/sessions/${sessA.id}/join`, {
      method: 'POST',
      headers: { Cookie: memberCookie },
    });
    assert.equal(joinA.status, 200);

    const joinB = await fetch(`${baseUrl}/api/sessions/${sessB.id}/join`, {
      method: 'POST',
      headers: { Cookie: memberCookie },
    });
    assert.equal(joinB.status, 409);
    const body = await joinB.json();
    assert.match(body.error, /overlap/i);
    assert.equal((await access.listRegistrationsForSession(sessB.id)).length, 0);
  });

  it('AC-5 organizer sees registered members; regular member gets 403 on edit/cancel and sessions stay unchanged', async () => {
    const group = await (await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ title: 'Organizer Permissions Group' }),
    })).json();

    const start = new Date(Date.now() + 120 * 3600 * 1000).toISOString();
    const end = new Date(Date.now() + 122 * 3600 * 1000).toISOString();
    const session = await (await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: organizerCookie },
      body: JSON.stringify({ group_id: group.id, start_time: start, end_time: end, capacity: 5 }),
    })).json();

    await fetch(`${baseUrl}/api/sessions/${session.id}/join`, {
      method: 'POST',
      headers: { Cookie: memberCookie },
    });

    const orgDetail = await (await fetch(`${baseUrl}/api/sessions/${session.id}`, {
      headers: { Cookie: organizerCookie },
    })).json();
    assert.equal(orgDetail.is_organizer, true);
    assert.equal(orgDetail.registrations.length, 1);
    assert.equal(orgDetail.registrations[0].email, 'member1@example.com');

    const editRes = await fetch(`${baseUrl}/api/sessions/${session.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
      body: JSON.stringify({ start_time: start, end_time: end, capacity: 10 }),
    });
    assert.equal(editRes.status, 403);

    const cancelRes = await fetch(`${baseUrl}/api/sessions/${session.id}`, {
      method: 'DELETE',
      headers: { Cookie: memberCookie },
    });
    assert.equal(cancelRes.status, 403);

    const stillThere = await access.findSessionById(session.id);
    assert.ok(stillThere);
    assert.equal(stillThere.capacity, 5);
  });
});