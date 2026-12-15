export const pool: import("pg").Pool;
export function query(text: string, params?: unknown[]): Promise<import("pg").QueryResult>;
export function initDb(): Promise<void>;
export function closeDb(): Promise<void>;
export function getDbPoolStats () : Promisse <void>
