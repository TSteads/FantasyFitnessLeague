// A small stand-in for the Supabase HTTP API, so the app can run and be tested without an account or Docker.
// It covers what this app uses: password auth, table reads, function calls and private storage.
// For development only. It listens on this computer alone and keeps its data in .local-db.
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { asUser, createDatabase } from './database.mjs';

const PORT = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321);
const ROOT = join(import.meta.dirname, '..', '.local-db');
const memory = process.argv.includes('--memory');
if (process.argv.includes('--reset')) await rm(ROOT, { recursive: true, force: true });
if (!memory) await mkdir(ROOT, { recursive: true });
const FILES = memory ? null : join(ROOT, 'storage');
const blobs = new Map();
const secret = 'local-development-only';
let db;
async function prepare() {
  db = await createDatabase(memory ? undefined : join(ROOT, 'postgres'));
  await db.exec(`create schema if not exists local;
  create table if not exists local.refresh (token text primary key, user_id uuid, created_at timestamptz default now());
  create table if not exists local.links (token text primary key, user_id uuid, challenge text, redirect_to text);`);
}
await prepare();
let now; // tests can move the clock through /local/now

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const sign = (claims) => { const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`; };
const verify = (token) => {
  const [h, p, s] = (token ?? '').split('.');
  if (!s || createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url'));
  return claims.exp > Date.now() / 1000 ? claims : null;
};
const hash = (password, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
const matches = (password, stored) => timingSafeEqual(Buffer.from(hash(password, stored.split(':')[0])), Buffer.from(stored));
const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: u.raw_user_meta_data, app_metadata: { provider: 'email' }, created_at: u.created_at, identities: [] });
async function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const refresh = randomBytes(12).toString('hex');
  await db.query('insert into local.refresh (token, user_id) values ($1, $2)', [refresh, u.id]);
  return { access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, session_id: randomUUID(), iat: exp - 3600, exp }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user: publicUser(u) };
}
class Fail extends Error { constructor(status, body) { super(body.message ?? body.msg); this.status = status; this.body = body; } }
const authFail = (status, code, msg) => new Fail(status, { code: status, error_code: code, msg });
const first = async (sql, args) => (await db.query(sql, args)).rows[0];

async function auth(path, url, body, claims) {
  const me = claims?.sub ? await first('select * from auth.users where id = $1', [claims.sub]) : null;
  if (path === 'signup') {
    if (await first('select 1 from auth.users where email = lower($1)', [body.email])) throw authFail(422, 'user_already_exists', 'User already registered');
    if ((body.password ?? '').length < 6) throw authFail(422, 'weak_password', 'Weak password');
    // Supabase hides what a database trigger says and reports every refusal this way.
    const u = await first('insert into auth.users (email, encrypted_password, raw_user_meta_data) values (lower($1), $2, $3) returning *', [body.email, hash(body.password), JSON.stringify(body.data ?? {})]).catch(() => { throw authFail(500, 'unexpected_failure', 'Database error saving new user'); });
    return session(u);
  }
  if (path === 'token') {
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const u = await first('select * from auth.users where email = lower($1)', [body.email]);
      if (!u || !matches(body.password, u.encrypted_password)) throw authFail(400, 'invalid_credentials', 'Invalid login credentials');
      return session(u);
    }
    if (grant === 'refresh_token') {
      const t = await first('delete from local.refresh where token = $1 returning user_id', [body.refresh_token]);
      const u = t && (await first('select * from auth.users where id = $1', [t.user_id]));
      if (!u) throw authFail(400, 'refresh_token_not_found', 'Invalid Refresh Token');
      return session(u);
    }
    const link = await first('delete from local.links where token = $1 returning *', [body.auth_code]);
    if (!link || createHash('sha256').update(body.code_verifier).digest('base64url') !== link.challenge) throw authFail(403, 'bad_code_verifier', 'Invalid code');
    return session(await first('select * from auth.users where id = $1', [link.user_id]));
  }
  if (path === 'recover') {
    const u = await first('select * from auth.users where email = lower($1)', [body.email]);
    if (u) {
      const token = randomUUID();
      const to = new URL(url.searchParams.get('redirect_to'));
      to.searchParams.set('code', token);
      await db.query('insert into local.links values ($1, $2, $3, $4)', [token, u.id, body.code_challenge, to.href]);
      console.log(`\n  Password reset for ${u.email}:\n  ${to.href}\n`);
      lastLink = to.href;
    }
    return {};
  }
  if (path === 'logout') return null;
  if (path === 'user') {
    if (!me) throw authFail(403, 'user_not_found', 'User not found');
    if (body?.password) await db.query('update auth.users set encrypted_password = $2 where id = $1', [me.id, hash(body.password)]);
    return publicUser(me);
  }
  throw new Fail(404, { message: `auth/${path} is not available locally` });
}
let lastLink = null;

const ident = (name) => { if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Fail(400, { message: `Bad name ${name}` }); return `"${name}"`; };
const as = (claims, run) => asUser(db, claims?.sub, run, { now, role: claims ? 'authenticated' : 'anon' });

async function table(name, url, claims) {
  const where = [], args = [];
  const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
  let columns = '*', order = '', limit = '';
  for (const [key, value] of url.searchParams) {
    if (key === 'select') columns = value === '*' ? '*' : value.split(',').map(ident).join(', ');
    else if (key === 'order') order = ` order by ${value.split(',').map((o) => { const [c, d] = o.split('.'); return `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(', ')}`;
    else if (key === 'limit') limit += ` limit ${Number(value)}`;
    else if (key === 'offset') limit += ` offset ${Number(value)}`;
    else {
      let [, not, op, v] = value.match(/^(not\.)?([a-z]+)\.(.*)$/s) ?? [];
      const n = not ? 'not ' : '';
      if (op === 'is') where.push(`${n}(${ident(key)} is ${{ null: 'null', true: 'true', false: 'false' }[v]})`);
      else if (op === 'in') { const list = v.slice(1, -1).split(',').filter(Boolean).map((x) => x.replace(/^"|"$/g, '')); args.push(list); where.push(`${n}(${ident(key)}::text = any($${args.length}::text[]))`); }
      else if (OPS[op]) { args.push(v); where.push(`${n}(${ident(key)}::text ${OPS[op]} $${args.length})`); }
      else throw new Fail(400, { message: `Filter ${value} is not available locally` });
    }
  }
  const sql = `select coalesce(json_agg(t), '[]')::text as j from (select ${columns} from public.${ident(name)}${where.length ? ` where ${where.join(' and ')}` : ''}${order}${limit}) t`;
  return as(claims, async (tx) => JSON.parse((await tx.query(sql, args)).rows[0].j));
}

async function rpc(name, body, claims) {
  const fn = await first(`select proretset, prorettype::regtype::text as type, coalesce((select json_object_agg(n, format_type(t, null)) from unnest(proargnames[1:pronargs], proargtypes::oid[]) x (n, t)), '{}') as args
    from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`, [name]);
  if (!fn) throw new Fail(404, { code: 'PGRST202', message: `Function ${name} not found` });
  const keys = Object.keys(body ?? {});
  const values = keys.map((k) => (fn.args[k] === 'jsonb' ? JSON.stringify(body[k]) : body[k]));
  const list = keys.map((k, i) => `${ident(k)} => $${i + 1}::${fn.args[k] === undefined ? (() => { throw new Fail(404, { message: `Unknown argument ${k}` }); })() : fn.args[k]}`).join(', ');
  return as(claims, async (tx) => {
    const { rows } = await tx.query(fn.proretset ? `select coalesce(json_agg(t), '[]')::text as j from public.${ident(name)}(${list}) t` : `select to_json(public.${ident(name)}(${list}))::text as j`, values);
    return rows[0].j === null || fn.type === 'void' ? null : JSON.parse(rows[0].j);
  });
}

async function storage(path, req, raw, claims) {
  const [bucket, ...rest] = path.replace(/^object\/(authenticated\/)?/, '').split('/').map(decodeURIComponent);
  const name = rest.join('/');
  const limits = await first('select * from storage.buckets where id = $1', [bucket]);
  if (!limits) throw new Fail(404, { message: 'Bucket not found' });
  const key = `${bucket}/${name}`;
  if (req.method === 'POST') {
    let type = req.headers['content-type'] ?? '', data = raw;
    if (type.startsWith('multipart/')) { const form = await new Response(raw, { headers: { 'content-type': type } }).formData(); const file = [...form.values()].find((v) => typeof v !== 'string'); type = file.type; data = Buffer.from(await file.arrayBuffer()); }
    if (!limits.allowed_mime_types.includes(type)) throw new Fail(415, { message: 'mime type not supported' });
    if (data.length > limits.file_size_limit) throw new Fail(413, { message: 'The object exceeded the maximum allowed size' });
    await as(claims, (tx) => tx.query('insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)', [bucket, name, JSON.stringify({ mimetype: type })]));
    if (FILES) { await mkdir(dirname(join(FILES, key)), { recursive: true }); await writeFile(join(FILES, key), data); } else blobs.set(key, data);
    return { Key: key };
  }
  if (req.method === 'DELETE') {
    const { prefixes } = JSON.parse(raw);
    return as(claims, async (tx) => (await tx.query('delete from storage.objects where bucket_id = $1 and name = any($2) returning name', [bucket, prefixes])).rows);
  }
  const { rows } = await as(claims, (tx) => tx.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucket, name]));
  if (!rows[0]) throw new Fail(404, { message: 'Object not found' });
  return { file: FILES ? await readFile(join(FILES, key)) : blobs.get(key), type: rows[0].metadata.mimetype };
}

createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url, 'http://localhost');
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const claims = verify(req.headers.authorization?.replace(/^Bearer /i, ''));
    const json = () => (raw.length ? JSON.parse(raw) : {});
    let m, out;
    if ((m = url.pathname.match(/^\/auth\/v1\/(\w+)$/))) out = await auth(m[1], url, json(), claims);
    else if ((m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/))) out = await rpc(m[1], json(), claims);
    else if ((m = url.pathname.match(/^\/rest\/v1\/(\w+)$/)) && req.method === 'GET') out = await table(m[1], url, claims);
    else if ((m = url.pathname.match(/^\/storage\/v1\/(.+)$/))) out = await storage(m[1], req, raw, claims);
    else if (url.pathname === '/local/now') { now = json().now ?? undefined; out = { now }; }
    else if (url.pathname === '/local/reset' && memory) { now = undefined; blobs.clear(); await prepare(); out = {}; } // each test file starts from an empty database
    else if (url.pathname === '/local/last-link') out = { href: lastLink };
    else throw new Fail(404, { message: `${req.method} ${url.pathname} is not available locally` });
    if (out?.file) return res.writeHead(200, { 'Content-Type': out.type }).end(out.file);
    res.writeHead(out === null ? (url.pathname.includes('/rpc/') ? 200 : 204) : 200, { 'Content-Type': 'application/json' }).end(out === null ? (url.pathname.includes('/rpc/') ? 'null' : '') : JSON.stringify(out));
  } catch (e) {
    const status = e instanceof Fail ? e.status : e.code === '42501' ? 403 : 400;
    if (!(e instanceof Fail) && e.code !== 'P0001') console.error(`${req.method} ${url.pathname}:`, e.message);
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(e instanceof Fail ? e.body : { code: e.code ?? 'XX000', message: e.message, details: null, hint: null }));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Local Supabase stand-in ready on http://localhost:${PORT}`));
