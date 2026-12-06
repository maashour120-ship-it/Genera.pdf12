import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export interface User {
  id: string;
  name: string;
  email: string;
  picture: string;
}

export interface FileHistoryRecord {
  id: number;
  uid: string;
  fileName: string;
  toolName: string;
  timestamp: string;
}

interface MemoryHistoryEntry {
  id: number;
  uid: string;
  file_name: string;
  tool_name: string;
  timestamp: string;
}

let db: any = null;
const memoryUsers = new Map<string, User>();
const memoryHistory: MemoryHistoryEntry[] = [];

try {
  const Database = require('better-sqlite3');
  const dbPath = process.env.VERCEL
    ? '/tmp/database.sqlite'
    : path.join(process.cwd(), 'database.sqlite');
  db = new Database(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT UNIQUE,
      picture TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS file_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL,
      file_name TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
} catch (error) {
  console.error('Failed to initialize SQLite, falling back to memory database:', error);
}

export function saveFileHistory(uid: string, fileName: string, toolName: string): void {
  if (db) {
    const stmt = db.prepare(`
      INSERT INTO file_history (uid, file_name, tool_name)
      VALUES (?, ?, ?)
    `);
    stmt.run(uid, fileName, toolName);
    return;
  }

  memoryHistory.push({
    id: memoryHistory.length + 1,
    uid,
    file_name: fileName,
    tool_name: toolName,
    timestamp: new Date().toISOString(),
  });
}

export function getFileHistory(uid: string): FileHistoryRecord[] {
  if (db) {
    const stmt = db.prepare(`
      SELECT id, uid, file_name as fileName, tool_name as toolName, timestamp
      FROM file_history
      WHERE uid = ?
      ORDER BY timestamp DESC
      LIMIT 50
    `);
    return stmt.all(uid) as FileHistoryRecord[];
  }

  return memoryHistory
    .filter((entry) => entry.uid === uid)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50)
    .map((entry) => ({
      id: entry.id,
      uid: entry.uid,
      fileName: entry.file_name,
      toolName: entry.tool_name,
      timestamp: entry.timestamp,
    }));
}

export function upsertUser(user: User): void {
  if (db) {
    try {
      const existing = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(user.email) as { id: string } | undefined;

      if (existing && existing.id !== user.id) {
        db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
      }
    } catch (error) {
      console.error('Error checking/clearing unique email constraint in SQLite:', error);
    }

    const stmt = db.prepare(`
      INSERT INTO users (id, name, email, picture, last_login)
      VALUES (@id, @name, @email, @picture, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        picture = excluded.picture,
        last_login = CURRENT_TIMESTAMP
    `);
    stmt.run(user);
    return;
  }

  for (const [id, existingUser] of memoryUsers.entries()) {
    if (existingUser.email === user.email && id !== user.id) {
      memoryUsers.delete(id);
    }
  }
  memoryUsers.set(user.id, user);
}

export function getUserById(id: string): User | undefined {
  if (db) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
  }
  return memoryUsers.get(id);
}
