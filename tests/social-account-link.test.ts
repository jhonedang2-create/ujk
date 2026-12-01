import assert from 'node:assert/strict';
import test from 'node:test';
import { encode } from 'next-auth/jwt';
import { sessionSecretsFromEnvironment, verifySocialAccountLogin } from '../src/lib/social-account-link-rules';

const secret = 'isolated-social-account-test-secret-at-least-32-characters';
const incoming = { provider: 'kakao' as const, providerAccountId: 'incoming-kakao-id' };

async function sessionCookie(
  id: string,
  secure = true,
  options: { chunked?: boolean; uid?: string; maxAge?: number; signingSecret?: string } = {},
) {
  const name = `${secure ? '__Secure-' : ''}authjs.session-token`;
  const jwt = await encode({
    token: { sub: id, uid: options.uid ?? id, email: null },
    secret: options.signingSecret ?? secret, salt: name, maxAge: options.maxAge ?? 3600,
  });
  if (!options.chunked) return `${name}=${jwt}`;
  const third = Math.ceil(jwt.length / 3);
  // Browser cookie order is not guaranteed; the core must assemble by suffix.
  return [2, 0, 1].map((n) => `${name}.${n}=${jwt.slice(n * third, (n + 1) * third)}`).join('; ');
}

function lookups(memberIds: string[], owner: string | null) {
  return {
    memberExists: async (id: string) => memberIds.includes(id),
    accountOwner: async (account: { provider: 'kakao' | 'naver'; providerAccountId: string }) => {
      assert.deepEqual(account, incoming);
      return owner;
    },
  };
}

test('no session allows signup and does not mistake a Bearer header for a browser session', async () => {
  const neverLookup = {
    memberExists: async () => { throw new Error('must not query'); },
    accountOwner: async () => { throw new Error('must not query'); },
  };
  assert.equal(await verifySocialAccountLogin(new Headers(), secret, incoming, neverLookup), true);
  const cookie = await sessionCookie('existing-member', false);
  const bearer = cookie.slice(cookie.indexOf('=') + 1);
  assert.equal(await verifySocialAccountLogin(new Headers({ Authorization: `Bearer ${bearer}` }), secret, incoming, neverLookup), true);
});

test('existing secure and non-secure sessions can reauthenticate only their linked account', async () => {
  for (const secure of [true, false]) {
    const requestHeaders = new Headers({ cookie: await sessionCookie('member-1', secure) });
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1'], 'member-1')), true);
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1'], null)), false);
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1', 'member-2'], 'member-2')), false);
  }
});

test('split session cookies still prevent implicit account linking', async () => {
  for (const secure of [true, false]) {
    const requestHeaders = new Headers({ cookie: await sessionCookie('member-1', secure, { chunked: true }) });
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1'], null)), false);
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1'], 'member-1')), true);
  }
});

test('a deleted member or an invalid/expired cookie does not block a fresh signup', async () => {
  const headers = [
    new Headers({ cookie: await sessionCookie('deleted-member') }),
    new Headers({ cookie: await sessionCookie('member-1', true, { maxAge: -60 }) }),
    new Headers({ cookie: '__Secure-authjs.session-token=forged-value' }),
  ];
  for (const requestHeaders of headers) {
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1'], null)), true);
  }
});

test('conflicting valid cookie identities cannot select a different target member', async () => {
  const first = await sessionCookie('member-1', true);
  const second = await sessionCookie('member-2', false);
  const requestHeaders = new Headers({ cookie: `${first}; ${second}` });
  for (const owner of ['member-1', 'member-2', null]) {
    assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, lookups(['member-1', 'member-2'], owner)), false);
  }
  const sameMember = new Headers({ cookie: `${first}; ${await sessionCookie('member-1', false)}` });
  assert.equal(await verifySocialAccountLogin(sameMember, secret, incoming, lookups(['member-1'], 'member-1')), true);
});

test('identity mismatches and failed database reads never permit account linking', async () => {
  const wrongUid = new Headers({ cookie: await sessionCookie('member-1', true, { uid: 'member-2' }) });
  assert.equal(await verifySocialAccountLogin(wrongUid, secret, incoming, lookups(['member-1', 'member-2'], 'member-1')), false);
  const requestHeaders = new Headers({ cookie: await sessionCookie('member-1') });
  assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, {
    memberExists: async () => { throw new Error('offline'); },
    accountOwner: async () => null,
  }), false);
  assert.equal(await verifySocialAccountLogin(requestHeaders, secret, incoming, {
    memberExists: async () => true,
    accountOwner: async () => { throw new Error('offline'); },
  }), false);
  assert.equal(await verifySocialAccountLogin(requestHeaders, '', incoming, lookups(['member-1'], 'member-1')), false);
});

test('secret selection mirrors the installed NextAuth primary, legacy, and rotation rules', async () => {
  assert.equal(sessionSecretsFromEnvironment({ AUTH_SECRET: secret, AUTH_SECRET_1: 'older-key' }), secret);
  assert.equal(sessionSecretsFromEnvironment({ NEXTAUTH_SECRET: secret, AUTH_SECRET_1: 'older-key' }), secret);
  assert.deepEqual(sessionSecretsFromEnvironment({ AUTH_SECRET_1: 'key-1', AUTH_SECRET_2: 'key-2', AUTH_SECRET_3: 'key-3' }), ['key-3', 'key-2', 'key-1']);
  assert.deepEqual(sessionSecretsFromEnvironment({}), []);

  const secrets = sessionSecretsFromEnvironment({ AUTH_SECRET_1: secret, AUTH_SECRET_2: 'newer-rotation-secret' });
  const requestHeaders = new Headers({ cookie: await sessionCookie('member-1', true, { signingSecret: secret, chunked: true }) });
  assert.equal(await verifySocialAccountLogin(requestHeaders, secrets, incoming, lookups(['member-1'], null)), false);
  assert.equal(await verifySocialAccountLogin(requestHeaders, secrets, incoming, lookups(['member-1'], 'member-1')), true);
  assert.equal(await verifySocialAccountLogin(requestHeaders, [], incoming, lookups(['member-1'], 'member-1')), false);
});
