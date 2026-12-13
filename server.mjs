import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';

const port = Number(process.env.PORT || 3000);
const dataDirectory = resolve(process.env.DATA_DIR || '/data');
const page = await readFile(new URL('./index.html', import.meta.url));
const progressPath = '/api/progress';
const cookieName = 'econ_sprint_backup';
const maxBodyBytes = 256 * 1024;
const saveFiles = new Map([
  ['nift-econ-practice-v2', 'practice.json'],
  ['nift-econ-mock-v1', 'original-mock.json'],
  ['nift-econ-mock-micro-macro-v1', 'balanced-mock.json'],
  ['nift-econ-flashcards-v1', 'flashcards.json'],
  ['nift-econ-sprint-appearance', 'appearance.json']
]);

await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
await access(dataDirectory, constants.R_OK | constants.W_OK);

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function getSession(request) {
  const cookies = (request.headers.cookie || '').split(';').map(cookie => cookie.trim());
  const session = cookies.find(cookie => cookie.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(session || '') ? session : null;
}

function requestScheme(request) {
  const forwarded = request.headers['x-forwarded-proto']?.split(',')[0].trim();
  return forwarded === 'https' || request.socket.encrypted ? 'https' : 'http';
}

function setSession(request, response, session) {
  const secure = requestScheme(request) === 'https' ? '; Secure' : '';
  response.setHeader('Set-Cookie', `${cookieName}=${session}; Path=${progressPath}; HttpOnly; SameSite=Strict; Max-Age=31536000${secure}`);
}

function sameOrigin(request) {
  const site = request.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  if (!request.headers.origin) return true;
  const forwardedHost = request.headers['x-forwarded-host']?.split(',')[0].trim();
  return request.headers.origin === `${requestScheme(request)}://${forwardedHost || request.headers.host}`;
}

async function readBackups(session) {
  const folder = join(dataDirectory, session);
  const values = {};
  await Promise.all([...saveFiles].map(async ([key, file]) => {
    try {
      values[key] = await readFile(join(folder, file), 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }));
  return values;
}

async function readPayload(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      request.resume();
      return { status: 413, error: 'Save is too large' };
    }
    chunks.push(chunk);
  }
  try {
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!saveFiles.has(payload?.key) || typeof payload.value !== 'string') throw new Error('Invalid save');
    return { file: saveFiles.get(payload.key), value: payload.value };
  } catch {
    return { status: 400, error: 'Invalid save' };
  }
}

async function writeBackup(session, file, value) {
  const folder = join(dataDirectory, session);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = join(folder, `${file}.${randomBytes(12).toString('hex')}.tmp`);
  try {
    await writeFile(temporary, value, { flag: 'wx', mode: 0o600, flush: true });
    await rename(temporary, join(folder, file));
  } finally {
    await unlink(temporary).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

async function handleProgress(request, response) {
  if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Same-origin requests only' });
  const session = getSession(request);
  if (request.method === 'GET') {
    const current = session || randomBytes(32).toString('hex');
    const values = session ? await readBackups(session) : {};
    setSession(request, response, current);
    return sendJson(response, 200, { version: 1, values });
  }
  if (request.method !== 'PUT') return sendJson(response, 405, { error: 'Method not allowed' });
  if (!session) return sendJson(response, 401, { error: 'Open a backup session first' });
  if (request.headers['content-type'] !== 'application/json') return sendJson(response, 415, { error: 'Expected JSON' });
  const payload = await readPayload(request);
  if (payload.error) return sendJson(response, payload.status, { error: payload.error });
  await writeBackup(session, payload.file, payload.value);
  response.writeHead(204, { 'Cache-Control': 'no-store' });
  response.end();
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === progressPath) return await handleProgress(request, response);
    if (pathname === '/health' && request.method === 'GET') return sendJson(response, 200, { status: 'ok' });
    if (['/', '/index.html'].includes(pathname) && ['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': page.length,
        'Cache-Control': 'no-cache'
      });
      return response.end(request.method === 'HEAD' ? undefined : page);
    }
    return sendJson(response, 404, { error: 'Not found' });
  } catch (error) {
    console.error('Request failed', error.code || error.name);
    if (!response.headersSent) sendJson(response, 500, { error: 'Unable to complete request' });
    else response.destroy();
  }
});

server.listen(port, '0.0.0.0');
