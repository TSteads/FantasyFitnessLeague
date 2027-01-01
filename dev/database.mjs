// An in-process PostgreSQL (PGlite) set up to look like a Supabase project, with every migration applied.
// Used by the tests and by `npm run dev:local`. Production always uses a real Supabase project.
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const MIGRATIONS = join(import.meta.dirname, '..', 'supabase', 'migrations');

const SUPABASE_SHIM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text,
    raw_user_meta_data jsonb not null default '{}', created_at timestamptz not null default now());
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
    owner_id text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
`;

// Applies the stand-in schema and every migration. `exec` runs a whole SQL file on any PostgreSQL.
export async function applyMigrations(exec) {
  await exec(SUPABASE_SHIM);
  for (const file of (await readdir(MIGRATIONS)).sort()) {
    try {
      await exec(await readFile(join(MIGRATIONS, file), 'utf8'));
    } catch (error) {
      throw new Error(`${file}: ${error.message}${error.position ? ` (at character ${error.position})` : ''}${error.where ? `\n${error.where}` : ''}`);
    }
  }
}

export async function createDatabase(dataDir) {
  const db = new PGlite(dataDir);
  const { rows } = await db.query(`select to_regclass('auth.users') is not null as ready`);
  if (!rows[0].ready) await applyMigrations((sql) => db.exec(sql));
  return db;
}

// Runs queries the way the Supabase API does: as a limited role, with the caller's token claims.
// `now` replays the engine at another time; only direct database access can do that.
export function asUser(db, userId, run, { now, role = 'authenticated' } = {}) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('ffl.now', $2, true)`, [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
      now ? new Date(now).toISOString() : '',
    ]);
    await tx.exec(`set local role ${role}`);
    return run(tx);
  });
}
