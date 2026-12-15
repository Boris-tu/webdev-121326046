const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

function runMcpRequests(requests) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'mcp-server', 'server.js')], {
      env: { ...process.env, NODE_ENV: 'test' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = [];
    let buffer = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const parts = buffer.split('\n');
      buffer = parts.pop();
      for (const line of parts) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`MCP server exited with ${code}: ${stderr}`));
      }
      resolve(responses);
    });

    for (const req of requests) {
      child.stdin.write(JSON.stringify(req) + '\n');
    }
    child.stdin.end();
  });
}

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD) {
  throw new Error('DEMO_PASSWORD environment variable is required to run tests');
}

describe('MCP project tools (AC-8)', () => {
  it('AC-8 lists project tools and enforces auth + service-layer rules over stdio', async () => {
    const replies = await runMcpRequests([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'upcoming_sessions', arguments: {} },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'upcoming_sessions',
          arguments: { email: 'test@example.com', password: DEMO_PASSWORD },
        },
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'join_session',
          arguments: {
            session_id: 1,
            email: 'test@example.com',
            password: DEMO_PASSWORD,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'my_sessions',
          arguments: { email: 'test@example.com', password: DEMO_PASSWORD },
        },
      },
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'join_session',
          arguments: {
            session_id: 1,
            email: 'test@example.com',
            password: DEMO_PASSWORD,
          },
        },
      },
    ]);

    const byId = new Map(replies.map((r) => [r.id, r]));

    const toolNames = byId.get(2).result.tools.map((t) => t.name);
    assert.ok(toolNames.includes('upcoming_sessions'));
    assert.ok(toolNames.includes('my_sessions'));
    assert.ok(toolNames.includes('join_session'));
    assert.ok(toolNames.includes('cancel_session'));

    // Unauthenticated call is rejected
    assert.equal(byId.get(3).result.isError, true);
    assert.match(byId.get(3).result.content[0].text, /authentication required/i);

    // Authenticated upcoming_sessions returns seeded upcoming sessions
    assert.equal(byId.get(4).result.isError, false);
    const upcoming = JSON.parse(byId.get(4).result.content[0].text);
    assert.ok(upcoming.length > 0);

    // join_session succeeds once, then my_sessions includes it
    assert.equal(byId.get(5).result.isError, false);
    const mine = JSON.parse(byId.get(6).result.content[0].text);
    assert.ok(mine.some((s) => s.id === 1));

    // Joining the same session again hits the shared service-layer rule
    assert.equal(byId.get(7).result.isError, true);
    assert.match(byId.get(7).result.content[0].text, /already registered/i);
  });
});