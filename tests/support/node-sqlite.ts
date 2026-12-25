/**
 * expo-sqlite's synchronous API over Node's own SQLite, so the real database
 * module (src/lib/db.ts), its SQL and its migrations can be tested.
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export class NodeDatabase {
  constructor(readonly raw = new DatabaseSync(':memory:')) {}

  execSync(sql: string) {
    this.raw.exec(sql);
  }
  runSync(sql: string, ...args: SQLInputValue[]) {
    return this.raw.prepare(sql).run(...args);
  }
  getFirstSync<T>(sql: string, ...args: SQLInputValue[]): T | null {
    const row = this.raw.prepare(sql).get(...args);
    return row ? ({ ...row } as T) : null;
  }
  getAllSync<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.raw
      .prepare(sql)
      .all(...args)
      .map((row) => ({ ...row }) as T);
  }
  withTransactionSync(task: () => void) {
    this.raw.exec('BEGIN');
    try {
      task();
      this.raw.exec('COMMIT');
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
  }
}

const shared = globalThis as { seamarkTestDb?: { db: NodeDatabase | null } };

/**
 * The database the next `openDatabaseSync` returns (a new one, unless a test
 * prepared one). Global, so it outlives `vi.resetModules()`.
 */
export const current = (shared.seamarkTestDb ??= { db: null });

export function openDatabaseSync(): NodeDatabase {
  current.db ??= new NodeDatabase();
  return current.db;
}
