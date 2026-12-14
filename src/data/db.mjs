import Database from 'better-sqlite3';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcrypt';
import 'dotenv/config';

const { Pool } = pg;
const isPostgres = Boolean(process.env.DATABASE_URL?.startsWith('postgres'));

function toPgSql(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

let db;

if (isPostgres) {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  });

  db = {
    isPostgres: true,
    async all(sql, params = []) {
      const res = await pool.query(toPgSql(sql), params);
      return res.rows;
    },
    async get(sql, params = []) {
      const res = await pool.query(toPgSql(sql), params);
      return res.rows[0];
    },
    async run(sql, params = []) {
      const res = await pool.query(toPgSql(sql), params);
      return { changes: res.rowCount };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    },
  };
} else {
  const dbPath = process.env.NODE_ENV === 'test' ? ':memory:' : 'database.db';
  const sqlite = new Database(dbPath);
  sqlite.pragma('foreign_keys = ON');

  db = {
    isPostgres: false,
    async all(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },
    async get(sql, params = []) {
      return sqlite.prepare(sql).get(...params);
    },
    async run(sql, params = []) {
      const info = sqlite.prepare(sql).run(...params);
      return { changes: info.changes, lastInsertRowid: info.lastInsertRowid };
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
    async close() {
      sqlite.close();
    },
  };
}

async function migrate() {
  const type = isPostgres ? 'postgres' : 'sqlite';
  const migrationsDir = path.join(process.cwd(), 'migrations', type);

  const idColumn = isPostgres
    ? 'INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY'
    : 'INTEGER PRIMARY KEY';

  await db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id ${idColumn},
      name TEXT NOT NULL UNIQUE,
      executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const files = fs.readdirSync(migrationsDir).sort();
  for (const file of files) {
    const row = await db.get('SELECT id FROM migrations WHERE name = ?', [file]);
    if (!row) {
      console.log(`Running migration: ${file}`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await db.exec(sql);
      await db.run('INSERT INTO migrations (name) VALUES (?)', [file]);
    }
  }
}

async function seed() {
  const row = await db.get('SELECT COUNT(*) AS count FROM users');
  if (Number(row.count) === 0) {
    console.log('Seeding database...');
    const passwordHash = await bcrypt.hash('password123', 10);

    const user = await db.get(
      'INSERT INTO users (email, password_hash) VALUES (?, ?) RETURNING id',
      ['test@example.com', passwordHash]
    );

    const group = await db.get(
      'INSERT INTO study_groups (title, organizer_id) VALUES (?, ?) RETURNING id',
      ['Node.js Enthusiasts', user.id]
    );

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowEnd = new Date(tomorrow);
    tomorrowEnd.setHours(tomorrowEnd.getHours() + 2);

    await db.run(
      'INSERT INTO sessions (group_id, start_time, end_time, capacity) VALUES (?, ?, ?, ?)',
      [group.id, tomorrow.toISOString(), tomorrowEnd.toISOString(), 5]
    );

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayEnd = new Date(yesterday);
    yesterdayEnd.setHours(yesterdayEnd.getHours() + 2);

    await db.run(
      'INSERT INTO sessions (group_id, start_time, end_time, capacity) VALUES (?, ?, ?, ?)',
      [group.id, yesterday.toISOString(), yesterdayEnd.toISOString(), 5]
    );

    console.log('Seeding complete.');
  }
}

await migrate();
if (['development', 'test'].includes(process.env.NODE_ENV) || process.env.SEED_DEMO === 'true') {
  await seed();
}

export default db;