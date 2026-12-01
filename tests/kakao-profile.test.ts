import assert from 'node:assert/strict';
import test from 'node:test';
import { Auth, skipCSRFCheck } from '@auth/core';
import {
  KAKAO_USERINFO_URL,
  kakaoAccountTokens,
  kakaoMemberProfile,
  minimizeKakaoProfile,
  requestKakaoProfile,
} from '../src/lib/kakao-profile';

const fullProfile = {
  id: 1234567890,
  connected_at: '2026-01-01T00:00:00Z',
  properties: { nickname: 'legacy nickname', profile_image: 'legacy image' },
  kakao_account: {
    profile_nickname_needs_agreement: false,
    profile: {
      nickname: '김회원',
      profile_image_url: 'https://example.invalid/private-photo.jpg',
      thumbnail_image_url: 'https://example.invalid/private-thumbnail.jpg',
    },
    email: 'member@example.invalid',
    email_needs_agreement: false,
    is_email_valid: true,
    is_email_verified: true,
    name: '실명',
    phone_number: '+82 10-1234-5678',
    gender: 'female',
    age_range: '30~39',
    birthday: '0101',
    birthyear: '1990',
    ci: 'private-ci',
    shipping_addresses: [{ address: 'private address' }],
  },
};

test('the HTTP and member profile boundaries discard unrelated personal data', async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://kapi.kakao.com');
    assert.equal(url.pathname, '/v2/user/me');
    assert.deepEqual(JSON.parse(url.searchParams.get('property_keys')!), [
      'kakao_account.profile', 'kakao_account.email',
    ]);
    assert.equal(url.searchParams.has('scope'), false);
    assert.equal(init?.method, 'GET');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-only-token');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.redirect, 'error');
    return Response.json(fullProfile);
  };

  const minimal = await requestKakaoProfile('test-only-token', fetcher);
  assert.deepEqual(minimal, {
    id: 1234567890,
    kakao_account: {
      profile: { nickname: '김회원' },
      email: 'member@example.invalid',
      email_needs_agreement: false,
      is_email_valid: true,
      is_email_verified: true,
    },
  });
  assert.deepEqual(kakaoMemberProfile(minimal), {
    id: '1234567890', name: '김회원', email: 'member@example.invalid', image: null,
  });
  assert.deepEqual(kakaoMemberProfile(fullProfile), kakaoMemberProfile(minimal));
});

test('missing, declined, invalid, and unverified optional email all preserve account login', () => {
  const cases = [
    {},
    { email: 'member@example.invalid' },
    { ...fullProfile.kakao_account, email_needs_agreement: true },
    { ...fullProfile.kakao_account, is_email_valid: false },
    { ...fullProfile.kakao_account, is_email_verified: false },
    { ...fullProfile.kakao_account, email: '' },
    { ...fullProfile.kakao_account, email: { unexpected: 'object' } },
  ];
  for (const account of cases) {
    const profile = kakaoMemberProfile({ id: fullProfile.id, kakao_account: account });
    assert.equal(profile.id, String(fullProfile.id));
    assert.equal(profile.email, null);
    assert.equal(profile.image, null);
  }
});

test('a missing or declined nickname never falls back to real name or legacy properties', () => {
  for (const account of [
    { name: '실명' },
    { ...fullProfile.kakao_account, profile_nickname_needs_agreement: true },
    { ...fullProfile.kakao_account, profile_needs_agreement: true },
    { ...fullProfile.kakao_account, profile: { nickname: '  ' } },
  ]) {
    const profile = kakaoMemberProfile({ ...fullProfile, kakao_account: account });
    assert.equal(profile.name, null);
    assert.equal(profile.id, String(fullProfile.id));
  }
});

test('a stable numeric provider ID is required and failure never exposes raw input', () => {
  for (const id of [undefined, null, '', -1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1, 'private-ci']) {
    assert.throws(
      () => minimizeKakaoProfile({ ...fullProfile, id }),
      { message: 'Kakao user information has no valid account ID.' },
    );
  }
  assert.deepEqual(kakaoMemberProfile({ id: 1234567890 }), {
    id: '1234567890', name: null, email: null, image: null,
  });
});

test('an unused ID token and arbitrary provider fields are not persisted on Account', () => {
  assert.deepEqual(kakaoAccountTokens({
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_at: 1800000000,
    token_type: 'bearer',
    scope: 'profile_nickname',
    id_token: 'test-jwt-containing-profile-image',
    private_profile: fullProfile,
  }), {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_at: 1800000000,
    token_type: 'bearer',
    scope: 'profile_nickname',
  });
});

test('provider/network/JSON failures do not forward bodies, tokens, or nested causes', async () => {
  const failures: Array<[typeof fetch, string]> = [
    [async () => new Response('private-ci provider failure', { status: 403 }),
      'Kakao user information request failed (403).'],
    [async () => { throw new Error('test-only-token private-ci'); },
      'Kakao user information request failed.'],
    [async () => new Response('private-ci malformed JSON', { status: 200 }),
      'Kakao user information response is not valid JSON.'],
  ];
  for (const [fetcher, message] of failures) {
    await assert.rejects(requestKakaoProfile('test-only-token', fetcher), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, message);
      assert.equal(error.cause, undefined);
      return true;
    });
  }
  await assert.rejects(requestKakaoProfile(undefined), { message: 'Kakao access token is missing.' });
});

test('the configured login redirect does not force an unapproved email scope', async () => {
  const previousId = process.env.AUTH_KAKAO_ID;
  const previousSecret = process.env.AUTH_KAKAO_SECRET;
  process.env.AUTH_KAKAO_ID = 'test-kakao-client-id';
  process.env.AUTH_KAKAO_SECRET = 'test-kakao-client-secret';
  try {
    const { authConfig } = await import('../src/auth.config');
    const response = await Auth(new Request('https://shop.example.invalid/api/auth/signin/kakao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ callbackUrl: 'https://shop.example.invalid/mypage' }),
    }), {
      ...authConfig,
      secret: 'test-only-auth-secret',
      basePath: '/api/auth',
      // This test exercises a server-generated sign-in request, not a browser form.
      skipCSRFCheck,
    });
    assert.equal(response.status, 302);
    const target = new URL(response.headers.get('location')!);
    assert.equal(target.origin, 'https://kauth.kakao.com');
    assert.equal(target.pathname, '/oauth/authorize');
    assert.equal(target.searchParams.get('scope') ?? '', '');
    assert.equal(target.searchParams.get('client_id'), 'test-kakao-client-id');
    assert.equal(new URL(KAKAO_USERINFO_URL).searchParams.has('scope'), false);
  } finally {
    if (previousId === undefined) delete process.env.AUTH_KAKAO_ID;
    else process.env.AUTH_KAKAO_ID = previousId;
    if (previousSecret === undefined) delete process.env.AUTH_KAKAO_SECRET;
    else process.env.AUTH_KAKAO_SECRET = previousSecret;
  }
});
