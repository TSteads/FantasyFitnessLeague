// Starts a throwaway PostgreSQL server for tests that need many connections at once. Nothing is installed on the computer.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const freePort = () => new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

export async function startPostgres() {
  const { initdb, postgres } = await import(`@embedded-postgres/${{ win32: 'windows' }[process.platform] ?? process.platform}-${process.arch}`);
  const dir = await mkdtemp(join(tmpdir(), 'ffl-pg-'));
  // PostgreSQL cannot open very long Windows paths, so it runs through a short link to the package.
  const short = join(dir, 'pg');
  await symlink(dirname(dirname(postgres)), short, 'junction');
  const program = (file) => join(short, 'bin', basename(file));
  const passwordFile = join(dir, 'password'), password = 'local', data = join(dir, 'data'), port = await freePort();
  await writeFile(passwordFile, password);
  const run = (file, args) => { const p = spawn(program(file), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); p.log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.log += d; }); return p; };
  const init = run(initdb, ['-D', data, '-U', 'postgres', '-A', 'scram-sha-256', `--pwfile=${passwordFile}`, '-E', 'UTF8', '--locale=C', '--no-sync']);
  const [code] = await once(init, 'close');
  if (code) throw new Error(`PostgreSQL could not be prepared: ${init.log}`);
  const server = run(postgres, ['-D', data, '-p', String(port), '-h', '127.0.0.1', '-c', 'fsync=off', '-c', 'max_connections=60', '-c', `unix_socket_directories=${process.platform === 'win32' ? '' : dir}`]);
  for (let i = 0; !server.log.includes('ready to accept connections'); i++) {
    if (server.exitCode !== null || i > 200) throw new Error(`PostgreSQL did not start: ${server.log}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    config: { host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres' },
    async stop() {
      // SIGTERM lets connections that are still closing finish. SIGINT would cut them off, which fails the test run on Linux.
      if (server.exitCode === null) { const force = setTimeout(() => server.kill('SIGINT'), 10_000); server.kill('SIGTERM'); await once(server, 'close'); clearTimeout(force); }
      await rm(short, { force: true }).catch(() => rm(short, { recursive: false, force: true }));
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
