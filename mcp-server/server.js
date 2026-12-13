const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');

const lectures = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8')
);

function textResult(id, text, isError) {
  return {
    jsonrpc: '2.0',
    id: id,
    result: { content: [{ type: 'text', text: text }], isError: isError },
  };
}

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
];

function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}

function handle(msg) {
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'lectures', version: '0.1.0' },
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
lines.on('line', (line) => {
  if (!line.trim()) return;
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
  const reply = handle(msg);
  if (reply) send(reply);
});