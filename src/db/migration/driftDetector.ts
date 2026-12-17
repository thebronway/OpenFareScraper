import Database from 'better-sqlite3';
import { SCHEMA_SQL } from '../schema';
import type { SchemaDriftItem, SchemaDriftReport } from './types';

interface SqliteMasterRow {
  type: 'table' | 'index';
  name: string;
  sql: string;
}

export function normalizeSqlDdl(rawSql: string): string {
  return rawSql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\bCREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i, 'CREATE TABLE')
    .replace(/\bCREATE\s+(UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\b/i, 'CREATE $1INDEX')
    .replace(/\s*\(\s*/g, '(')
    .replace(/\s*\)\s*/g, ')')
    .replace(/\s*,\s*/g, ', ')
    .replace(/;+\s*$/g, '')
    .trim();
}

function readSchemaObjects(
  database: Database.Database
): { tables: Map<string, string>; indexes: Map<string, string> } {
  const rows = database
    .prepare(
      `SELECT type, name, sql
       FROM sqlite_master
       WHERE type IN ('table', 'index')
         AND sql IS NOT NULL
         AND name NOT LIKE 'sqlite_%'
       ORDER BY type ASC, name ASC`
    )
    .all() as SqliteMasterRow[];

  const tables = new Map<string, string>();
  const indexes = new Map<string, string>();

  for (const row of rows) {
    const normalized = normalizeSqlDdl(row.sql);
    if (row.type === 'table') {
      tables.set(row.name, normalized);
    } else if (row.type === 'index') {
      indexes.set(row.name, normalized);
    }
  }

  return { tables, indexes };
}

/**
 * Compares a live SQLite database against an ephemeral :memory: reference database
 * built from targetSchemaSql to detect missing/extra/altered tables, columns,
 * CHECK constraints, foreign keys, and indexes.
 */
export function detectSchemaDrift(
  liveDb: Database.Database,
  targetSchemaSql: string = SCHEMA_SQL
): SchemaDriftReport {
  const referenceDb = new Database(':memory:');
  try {
    referenceDb.exec(targetSchemaSql);

    const expected = readSchemaObjects(referenceDb);
    const actual = readSchemaObjects(liveDb);
    const items: SchemaDriftItem[] = [];

    for (const [tableName, expectedSql] of expected.tables) {
      const actualSql = actual.tables.get(tableName);
      if (!actualSql) {
        items.push({
          kind: 'missing_table',
          name: tableName,
          detail: `Target table "${tableName}" does not exist in live database.`,
        });
      } else if (actualSql !== expectedSql) {
        items.push({
          kind: 'table_ddl_mismatch',
          name: tableName,
          detail: `Table "${tableName}" schema (columns, defaults, or constraints) differs from target schema.`,
        });
      }
    }

    for (const tableName of actual.tables.keys()) {
      if (!expected.tables.has(tableName)) {
        items.push({
          kind: 'extra_table',
          name: tableName,
          detail: `Live database contains unexpected table "${tableName}".`,
        });
      }
    }

    for (const [indexName, expectedSql] of expected.indexes) {
      const actualSql = actual.indexes.get(indexName);
      if (!actualSql) {
        items.push({
          kind: 'missing_index',
          name: indexName,
          detail: `Target index "${indexName}" does not exist in live database.`,
        });
      } else if (actualSql !== expectedSql) {
        items.push({
          kind: 'index_ddl_mismatch',
          name: indexName,
          detail: `Index "${indexName}" definition differs from target schema.`,
        });
      }
    }

    for (const indexName of actual.indexes.keys()) {
      if (!expected.indexes.has(indexName)) {
        items.push({
          kind: 'extra_index',
          name: indexName,
          detail: `Live database contains unexpected index "${indexName}".`,
        });
      }
    }

    return {
      hasDrift: items.length > 0,
      items,
    };
  } finally {
    referenceDb.close();
  }
}