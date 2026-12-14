const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');

// Keep stdout strictly for JSON-RPC messages; send any library logs (e.g. db migrations) to stderr.
console.log = (...args) => console.error(...args);

const lectures = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8')
);

let servicesPromise = null;
function loadServices() {
  if (!servicesPromise) {
    servicesPromise = Promise.all([
      import('../src/services/auth.mjs'),
      import('../src/services/sessions.mjs'),
    ]).then(([authService, sessionsService]) => ({ authService, sessionsService }));
  }
  return servicesPromise;
}

function textResult(id, text, isError) {
  return {
    jsonrpc: '2.0',
    id: id,
    result: { content: [{ type: 'text', text: text }], isError: isError },
  };
}

const authProperties = {
  email: {
    type: 'string',
    description: 'Caller account email (optional if MCP_USER_EMAIL is set)',
  },
  password: {
    type: 'string',
    description: 'Caller account password (optional if MCP_USER_PASSWORD is set)',
  },
};

const tools = [
  {
    name: 'find_lecture',
    description:
      'Return the title and topics of one course lecture by its number, 1 to 10. Use it when asked what a specific lecture covers.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: 'Lecture number, 1 to 10' },
      },
      required: ['number'],
    },
  },
  {
    name: 'search_lectures',
    description:
      'Search all course lectures by keyword in their title or topics. Use it when asked which lecture covers a specific concept.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keyword to search in lecture titles and topics',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'upcoming_sessions',
    description:
      'List upcoming study sessions with group title, start/end times, and free places. Requires an authenticated user.',
    inputSchema: {
      type: 'object',
      properties: { ...authProperties },
    },
  },
  {
    name: 'my_sessions',
    description:
      'List upcoming study sessions the authenticated caller is registered for.',
    inputSchema: {
      type: 'object',
      properties: { ...authProperties },
    },
  },
  {
    name: 'join_session',
    description:
      'Register the authenticated caller for a study session, enforcing capacity and time-overlap rules.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'integer', description: 'ID of the session to join' },
        ...authProperties,
      },
      required: ['session_id'],
    },
  },
  {
    name: 'cancel_session',
    description:
      'Cancel a study session by ID. Only the group organizer may cancel their session.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'integer', description: 'ID of the session to cancel' },
        ...authProperties,
      },
      required: ['session_id'],
    },
  },
];

function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}

async function authenticateCaller(args) {
  const { authService } = await loadServices();
  const email = args.email || process.env.MCP_USER_EMAIL;
  const password = args.password || process.env.MCP_USER_PASSWORD;
  const user = await authService.authenticateLocal(email, password);
  if (!user) {
    return null;
  }
  return user;
}

async function handle(msg) {
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'study-groups', version: '0.2.0' },
      },
    };
  }

  if (msg.method === 'notifications/initialized') {
    return null;
  }

  if (msg.method === 'tools/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { tools: tools } };
  }

  if (msg.method === 'tools/call') {
    const name = msg.params.name;
    const args = msg.params.arguments || {};

    if (name === 'find_lecture') {
      const lecture = lectures.find((l) => l.number === args.number);
      if (!lecture) {
        return textResult(
          msg.id,
          'No lecture with number ' + args.number + '. Valid numbers are 1 to 10.',
          true
        );
      }
      return textResult(
        msg.id,
        'Lecture ' + lecture.number + ': ' + lecture.title + '. Topics: ' + lecture.topics,
        false
      );
    }

    if (name === 'search_lectures') {
      const q = String(args.query || '').trim().toLowerCase();
      if (!q) {
        return textResult(msg.id, 'Please provide a non-empty search keyword.', true);
      }
      const matches = lectures.filter(
        (l) => l.title.toLowerCase().includes(q) || l.topics.toLowerCase().includes(q)
      );
      if (matches.length === 0) {
        return textResult(msg.id, 'No lectures match "' + args.query + '".', true);
      }
      const text = matches
        .map((l) => 'Lecture ' + l.number + ': ' + l.title + ' — ' + l.topics)
        .join('\n');
      return textResult(msg.id, text, false);
    }

    if (
      name === 'upcoming_sessions' ||
      name === 'my_sessions' ||
      name === 'join_session' ||
      name === 'cancel_session'
    ) {
      const user = await authenticateCaller(args);
      if (!user) {
        return textResult(
          msg.id,
          'Authentication required: provide valid email and password.',
          true
        );
      }

      const { sessionsService } = await loadServices();

      try {
        if (name === 'upcoming_sessions') {
          const list = await sessionsService.getUpcomingSessions();
          return textResult(msg.id, JSON.stringify(list), false);
        }

        if (name === 'my_sessions') {
          const list = await sessionsService.getMyUpcomingSessions(user.id);
          return textResult(msg.id, JSON.stringify(list), false);
        }

        if (name === 'join_session') {
          const updated = await sessionsService.joinSession(Number(args.session_id), user.id);
          return textResult(msg.id, JSON.stringify(updated), false);
        }

        if (name === 'cancel_session') {
          const result = await sessionsService.cancelSession(Number(args.session_id), user.id);
          return textResult(msg.id, JSON.stringify(result), false);
        }
      } catch (err) {
        return textResult(msg.id, err.message || 'Tool execution failed', true);
      }
    }

    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32602, message: 'Unknown tool: ' + name },
    };
  }

  if (msg.id !== undefined) {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32601, message: 'Unknown method: ' + msg.method },
    };
  }

  return null;
}

const lines = readline.createInterface({ input: process.stdin });
let queue = Promise.resolve();

lines.on('line', (line) => {
  if (!line.trim()) return;
  queue = queue.then(async () => {
    console.error('got: ' + line);
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
      return;
    }
    const reply = await handle(msg);
    if (reply) send(reply);
  });
});