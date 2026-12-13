import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcrypt';
import 'dotenv/config';

const isPostgres = process.env.DATABASE_URL?.startsWith('postgres');
let db;

if (isPostgres) {
    // Placeholder for Postgres implementation if needed later
    throw new Error('Postgres implementation not yet added to Slice 1');
} else {
    const dbPath = process.env.NODE_ENV === 'test' ? ':memory:' : 'database.db';
    db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
}

/**
 * Runs migrations from the specified folder
 */
function migrate() {
    const type = isPostgres ? 'postgres' : 'sqlite';
    const migrationsDir = path.join(process.cwd(), 'migrations', type);

    // Create migrations table if it doesn't exist
    db.exec(`
        CREATE TABLE IF NOT EXISTS migrations (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);

    const files = fs.readdirSync(migrationsDir).sort();
    for (const file of files) {
        const row = db.prepare('SELECT id FROM migrations WHERE name = ?').get(file);
        if (!row) {
            console.log(`Running migration: ${file}`);
            const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
            db.exec(sql);
            db.prepare('INSERT INTO migrations (name) VALUES (?)').run(file);
        }
    }
}

/**
 * Seeds the database with initial data for development and testing
 */
async function seed() {
    const userCount = db.prepare('SELECT count(*) as count FROM users').get().count;
    if (userCount === 0) {
        console.log('Seeding database...');
        const passwordHash = await bcrypt.hash('password123', 10);

        // Seed User
        const { lastInsertRowid: userId } = db.prepare(
            'INSERT INTO users (email, password_hash) VALUES (?, ?)'
        ).run('test@example.com', passwordHash);

        // Seed Group
        const { lastInsertRowid: groupId } = db.prepare(
            'INSERT INTO study_groups (title, organizer_id) VALUES (?, ?)'
        ).run('Node.js Enthusiasts', userId);

        // Seed Future Session (AC-1, AC-10)
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowEnd = new Date(tomorrow);
        tomorrowEnd.setHours(tomorrowEnd.getHours() + 2);

        db.prepare(`
            INSERT INTO sessions (group_id, start_time, end_time, capacity)
            VALUES (?, ?, ?, ?)
        `).run(groupId, tomorrow.toISOString(), tomorrowEnd.toISOString(), 5);

        // Seed Past Session (AC-1)
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayEnd = new Date(yesterday);
        yesterdayEnd.setHours(yesterdayEnd.getHours() + 2);

        db.prepare(`
            INSERT INTO sessions (group_id, start_time, end_time, capacity)
            VALUES (?, ?, ?, ?)
        `).run(groupId, yesterday.toISOString(), yesterdayEnd.toISOString(), 5);

        console.log('Seeding complete.');
    }
}

// Initialize
migrate();
if (['development', 'test'].includes(process.env.NODE_ENV)) {
    await seed();
}

export default db;