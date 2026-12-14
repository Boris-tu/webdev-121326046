const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('AI study agenda generator (AC-7)', () => {
  let generateSessionAgenda;
  let getUpcomingSessions;
  let sessionId;

  before(async () => {
    ({ generateSessionAgenda } = await import('../src/services/agenda.mjs'));
    ({ getUpcomingSessions } = await import('../src/services/sessions.mjs'));
    const upcoming = await getUpcomingSessions();
    assert.ok(upcoming.length > 0, 'Expected at least one seeded upcoming session');
    sessionId = upcoming[0].id;
  });

  it('AC-7 returns parsed AI agenda items using a fake client without calling the real model', async () => {
    let calledUrl = null;
    const fakeFetch = async (url, options) => {
      calledUrl = url;
      assert.ok(options.signal, 'Expected AbortSignal timeout on model request');
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        { title: 'Recap', minutes: 15, description: 'Review last week' },
                        { title: 'Async Lab', minutes: 90, description: 'Build promises' },
                        { title: 'Q&A', minutes: 15, description: 'Wrap up' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    };

    const result = await generateSessionAgenda(sessionId, {
      goalNotes: 'Practice async/await',
      apiKey: 'fake-test-key',
      fetchImpl: fakeFetch,
    });

    assert.match(calledUrl, /generativelanguage\.googleapis\.com/);
    assert.equal(result.source, 'gemini');
    assert.equal(result.notice, null);
    assert.equal(result.items.length, 3);
    assert.equal(result.items[1].title, 'Async Lab');
  });

  it('AC-7 falls back to deterministic agenda when the model times out or fails', async () => {
    const failingFakeFetch = async () => {
      throw new Error('Request timed out');
    };

    const result = await generateSessionAgenda(sessionId, {
      goalNotes: 'Error handling',
      apiKey: 'fake-test-key',
      fetchImpl: failingFakeFetch,
    });

    assert.equal(result.source, 'fallback');
    assert.match(result.notice, /fallback/i);
    assert.equal(result.items.length, 3);
    const totalMinutes = result.items.reduce((sum, item) => sum + item.minutes, 0);
    assert.equal(totalMinutes, 120);
  });

  it('AC-7 falls back cleanly when GEMINI_API_KEY is missing', async () => {
    const result = await generateSessionAgenda(sessionId, {
      apiKey: '',
    });

    assert.equal(result.source, 'fallback');
    assert.equal(result.items.length, 3);
  });
});