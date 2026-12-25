// The app's database. One account, one SQLite file, encrypted as a whole with the account's key.
import Database from 'better-sqlite3-multiple-ciphers'

export type Db = Database.Database

export function openDb(file: string, key?: Buffer): Db {
  const db = new Database(file)
  try {
    if (key) {
      db.pragma("cipher='sqlcipher'")
      db.pragma(`key="x'${key.toString('hex')}'"`)
    }
    db.prepare('select count(*) from sqlite_master').get() // fails here if the key is wrong
    db.pragma('journal_mode = WAL')
  } catch (e) {
    db.close()
    throw e
  }
  return db
}

export function createSchema(db: Db): void {
  db.exec(`
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists limits (kind text primary key, utilization real not null, resets_at integer);
    create table if not exists workspaces (
      id text primary key, name text not null, voice_id text not null, accent text not null,
      project_limit integer not null, memory_limit integer not null, framework text not null);
    create table if not exists agents (
      ws_id text not null, id text not null, position integer not null, name text not null, icon text not null,
      prefix text not null, role text not null, kind text not null, parent text, primary key (ws_id, id));
    create table if not exists agent_files (ws_id text not null, path text not null, text text not null, primary key (ws_id, path));
    create table if not exists projects (
      ws_id text not null, id text not null, name text not null, created_at text not null, has_plan integer not null,
      type text, agent_order text, side text, primary key (ws_id, id));
    create table if not exists steps (
      ws_id text not null, project_id text not null, agent_id text not null, position integer not null, id text not null,
      title text not null, required integer not null, state text not null, note text, skip_reason text, done_at text,
      primary key (ws_id, project_id, agent_id, position));
    create table if not exists events (
      seq integer primary key autoincrement, ws_id text not null, project_id text not null,
      ts text not null, type text not null, step_id text, text text not null);
    create index if not exists events_project on events (ws_id, project_id);
    create table if not exists sessions (
      id text primary key, ws_id text not null, agent_id text not null, project_id text, title text not null,
      created_at text not null, updated_at text not null, sdk_session_id text, handoff_note text,
      tokens_input integer not null, tokens_output integer not null, memory_pct integer not null, mission text, skill text);
    create index if not exists sessions_ws on sessions (ws_id, project_id);
    create table if not exists messages (
      session_id text not null, position integer not null, id text not null, role text not null, text text not null, ts text not null,
      chip text, plan text, plan_state text, actions text, actions_state text, files text, files_state text, skills text,
      primary key (session_id, position));
    create table if not exists documents (
      ws_id text not null, project_id text not null, path text not null, text text not null,
      created_at text not null, updated_at text not null, primary key (ws_id, project_id, path));
    create table if not exists usage (ws_id text not null, day text not null, tokens integer not null, primary key (ws_id, day));
    create table if not exists undo (message_id text primary key, changes text not null);
    create table if not exists history (
      ws_id text not null, ref text not null, project_id text, agent_id text not null, title text not null, started text not null,
      you_s real not null, ai_s real not null, messages integer not null, tools integer not null, tokens real not null, cost real not null,
      primary key (ws_id, ref));
  `)
  // Columns added after the first database version.
  for (const [table, column] of [['sessions', 'skill'], ['messages', 'skills']]) {
    if (!(db.pragma(`table_info(${table})`) as { name: string }[]).some((c) => c.name === column)) db.exec(`alter table ${table} add column ${column} text`)
  }
  db.pragma('user_version = 2')
}
