import { USE_POSTGRES, DATABASE_URL } from '../config/env.js';
import { createPostgresDb } from './postgresDriver.js';
import { createSqliteDb } from './sqliteDriver.js';

export const db = USE_POSTGRES ? createPostgresDb(DATABASE_URL) : createSqliteDb();
