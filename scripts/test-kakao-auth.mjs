import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

// Full HTTP/Server Action/Auth.js/Prisma verification with no real Kakao or production database.
const root = fileURLToPath(new URL('../', import.meta.url));
const generated = await readFile(path.join(root, 'node_modules/.prisma/client/schema.prisma'), 'utf8');
assert.match(generated, /provider\s*=\s*"sqlite"/, 'Generate the SQLite client before this test.');
const scratch = await mkdtemp(path.join(tmpdir(), 'ujk-auth-http-'));
const dbUrl = `file:${path.join(scratch, 'auth.db')}`;
const socket = createServer();
await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const base = `http://127.0.0.1:${port}`;
const env = {
  ...process.env, DATABASE_URL: dbUrl, DIRECT_URL: '', UJK_CLOUDFLARE: 'false',
  AUTH_URL: base, NEXTAUTH_URL: base, NEXT_PUBLIC_SITE_URL: base, AUTH_TRUST_HOST: 'true',
  AUTH_SECRET: randomBytes(48).toString('base64url'), AUTH_KAKAO_ID: 'isolated-test-client',
  AUTH_KAKAO_SECRET: 'isolated-test-secret', AUTH_NAVER_ID: '', AUTH_NAVER_SECRET: '',
  UJK_AUTH_HTTP_TEST: 'isolated', NEXT_TELEMETRY_DISABLED: '1',
  NODE_OPTIONS: `--import=${path.join(root, 'tests/fixtures/kakao-fetch.mjs')}`,
};
const db = new PrismaClient({ datasources: { db: { url: dbUrl } } });
let server;
let serverOutput = '';
let checks = 0;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Browser {
  cookies = new Map();
  async request(route, init = {}) {
    const url = new URL(route, base);
    assert.equal(url.origin, base, 'Never follow a test redirect to a real service.');
    const headers = new Headers(init.headers);
    headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    const response = await fetch(url, { ...init, headers, redirect: 'manual' });
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(';', 1)[0];
      const equal = pair.indexOf('=');
      const name = pair.slice(0, equal), content = pair.slice(equal + 1);
      if (!content || /max-age=0/i.test(value)) this.cookies.delete(name);
      else this.cookies.set(name, content);
    }
    return response;
  }
}

function decodeHtml(value) {
  return value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
async function signupForm(browser) {
  const response = await browser.request('/register');
  assert.equal(response.status, 200);
  const html = await response.text();
  const form = new FormData();
  for (const input of html.matchAll(/<input\b[^>]*>/g)) {
    const attributes = Object.fromEntries([...input[0].matchAll(/([\w:$-]+)="([^"]*)"/g)].map((m) => [m[1], decodeHtml(m[2])]));
    if (attributes.type === 'hidden' && attributes.name) form.append(attributes.name, attributes.value ?? '');
  }
  assert.ok([...form.keys()].some((key) => key.startsWith('$ACTION')), 'Rendered form must include a real Server Action reference.');
  assert.ok(form.get('termsVersion') && form.get('privacyVersion'));
  form.set('provider', 'kakao');
  return form;
}
async function submit(browser, form) {
  return browser.request('/register', { method: 'POST', headers: { origin: base, 'sec-fetch-site': 'same-origin' }, body: form });
}
async function consentStart(browser) {
  const form = await signupForm(browser);
  form.set('agreeTerms', 'yes'); form.set('agreePrivacy', 'yes');
  const response = await submit(browser, form);
  assert.equal(response.status, 303);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith('ujk.signup-consent='));
  assert.match(cookie || '', /HttpOnly/i); assert.match(cookie || '', /SameSite=lax/i);
  return new URL(response.headers.get('location'));
}
async function callback(browser, authorization, code) {
  assert.equal(authorization.origin, 'https://kauth.kakao.com');
  const state = authorization.searchParams.get('state');
  const url = new URL('/api/auth/callback/kakao', base);
  url.searchParams.set('code', code);
  if (state) url.searchParams.set('state', state);
  return browser.request(url);
}
function pass(label) { checks++; console.log(`PASS ${label}`); }

try {
  const schema = path.join(scratch, 'schema.prisma');
  await writeFile(schema, await readFile(path.join(root, 'prisma/schema.prisma')));
  execFileSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'db', 'push', '--schema', schema, '--skip-generate'], {
    env: { ...env, NODE_OPTIONS: '' }, stdio: 'pipe', timeout: 30_000,
  });
  server = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { serverOutput = `${serverOutput}${chunk}`.slice(-30_000); });
  const deadline = Date.now() + 90_000;
  while (true) {
    try { const r = await fetch(`${base}/api/auth/providers`); if (r.ok) break; } catch {}
    if (server.exitCode !== null || Date.now() > deadline) throw new Error('Isolated auth server did not become ready.');
    await delay(250);
  }
  const guest = new Browser();
  let form = await signupForm(guest);
  let response = await submit(guest, form);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /각각 동의해 주세요/);
  assert.equal(guest.cookies.has('ujk.signup-consent'), false);
  form = await signupForm(guest);
  form.set('agreeTerms', 'yes'); form.set('agreePrivacy', 'yes'); form.set('privacyVersion', 'stale-version');
  response = await submit(guest, form);
  assert.equal(response.status, 200); assert.match(await response.text(), /안내 내용이 변경/);
  assert.equal(await db.user.count(), 0);
  pass('Server Action rejects unchecked and outdated consent before starting OAuth');

  // Bypass the UI using Auth.js directly: the callback must still reject absent consent.
  const attacker = new Browser();
  const csrf = await (await attacker.request('/api/auth/csrf')).json();
  const direct = await attacker.request('/api/auth/signin/kakao', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
    body: new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: base }),
  });
  response = await callback(attacker, new URL(direct.headers.get('location')), 'bypass');
  assert.match(response.headers.get('location') || '', /ConsentRequired/);
  assert.equal(await db.user.count(), 0);
  pass('Direct OAuth callback cannot create a member without the consent proof');

  response = await callback(guest, await consentStart(guest), 'first-login');
  assert.equal(response.status, 302);
  const session = await (await guest.request('/api/auth/session')).json();
  assert.ok(session?.user?.id, 'New signup returns an authenticated session.');
  assert.ok(session.user.authenticatedAt > 0);
  const member = await db.user.findUniqueOrThrow({ where: { id: session.user.id }, include: { accounts: true, points: true } });
  assert.equal(member.email, null); assert.equal(member.image, null); assert.equal(member.name, '모의 카카오 회원');
  assert.equal(member.phone, null); assert.equal(member.point, 3000); assert.equal(member.points.length, 1);
  assert.match(member.privacyVersion, /social-collection-2026-12-02/);
  assert.ok(member.privacyAgreedAt && member.termsAgreedAt);
  assert.equal(member.accounts[0].access_token, 'MOCK_ONLY_first-login');
  assert.equal(guest.cookies.has('ujk.signup-consent'), false, 'Consumed proof must be cleared in the actual callback response.');
  assert.ok(await db.siteSetting.findUnique({ where: { key: `member-consent:${member.id}` } }));
  pass('Email-declined signup persists exact consent, grants points once and removes the proof cookie');

  await db.user.update({ where: { id: member.id }, data: { image: 'https://example.invalid/legacy-photo.jpg' } });
  await db.account.update({ where: { id: member.accounts[0].id }, data: { id_token: 'MOCK_ONLY_LEGACY_ID_TOKEN' } });
  await callback(guest, await consentStart(guest), 'second-login');
  const again = await db.user.findUniqueOrThrow({ where: { id: member.id }, include: { accounts: true, points: true } });
  assert.equal(await db.user.count(), 1); assert.equal(again.points.length, 1);
  assert.equal(again.accounts[0].access_token, 'MOCK_ONLY_second-login');
  assert.equal(again.accounts[0].id_token, null); assert.equal(again.image, null);
  pass('Existing-member login refreshes the token, clears legacy photo/ID token and does not duplicate points');

  // A persistence failure must happen before JWT issuance, not in a best-effort Auth.js event.
  const failedLogin = new Browser();
  await db.$executeRawUnsafe("CREATE TRIGGER fail_consent_update BEFORE UPDATE ON SiteSetting WHEN NEW.key LIKE 'member-consent:%' BEGIN SELECT RAISE(ABORT, 'ISOLATED_TEST_CONSENT_WRITE_FAILURE'); END");
  try {
    response = await callback(failedLogin, await consentStart(failedLogin), 'failed-consent-write');
    assert.match(response.headers.get('location') || '', /error=/);
    assert.equal(await (await failedLogin.request('/api/auth/session')).json(), null);
    const unchangedAccount = await db.account.findUniqueOrThrow({ where: { id: member.accounts[0].id } });
    assert.equal(unchangedAccount.access_token, 'MOCK_ONLY_second-login');
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER fail_consent_update');
  }
  pass('A failed consent write rolls back the token update and cannot issue a login session');

  response = await callback(guest, await consentStart(guest), 'other-account');
  assert.match(response.headers.get('location') || '', /AccountMismatch/);
  assert.equal(await db.account.count(), 1);
  pass('A different Kakao account cannot attach to an existing session or satisfy reauthentication');

  const withdrawalPage = await guest.request('/mypage/withdraw');
  assert.equal(withdrawalPage.status, 200);
  assert.match(await withdrawalPage.text(), /name="nonce"/);
  await db.user.delete({ where: { id: member.id } });
  assert.equal(await (await guest.request('/api/auth/session')).json(), null);
  pass('Fresh-login withdrawal is available and a deleted member immediately loses the existing JWT session');
  console.log(`Authentication HTTP integration: ${checks}/${checks} passed (mock Kakao, disposable SQLite).`);
} catch (error) {
  console.error(serverOutput);
  throw error;
} finally {
  if (server && server.exitCode === null) {
    const closed = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await Promise.race([closed, delay(5_000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  await db.$disconnect();
  await rm(scratch, { recursive: true, force: true });
}
