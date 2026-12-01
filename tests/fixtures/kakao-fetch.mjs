// Loaded only by the disposable HTTP integration server, never by the application.
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';

assert.equal(process.env.UJK_AUTH_HTTP_TEST, 'isolated');
assert.ok(process.env.DATABASE_URL?.startsWith(`file:${path.join(tmpdir(), 'ujk-auth-http-')}`));
assert.match(process.env.AUTH_URL || '', /^http:\/\/127\.0\.0\.1:\d+$/);
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin === 'https://kauth.kakao.com' && url.pathname === '/oauth/token') {
    const body = new URLSearchParams(await request.text());
    return Response.json({
      access_token: `MOCK_ONLY_${body.get('code')}`, refresh_token: 'MOCK_ONLY_REFRESH',
      token_type: 'bearer', expires_in: 3600, scope: 'profile_nickname',
    });
  }
  if (url.origin === 'https://kapi.kakao.com' && url.pathname === '/v2/user/me') {
    assert.deepEqual(JSON.parse(url.searchParams.get('property_keys')), ['kakao_account.profile', 'kakao_account.email']);
    const other = request.headers.get('authorization')?.includes('other-account');
    return Response.json({
      id: other ? 900002 : 900001,
      kakao_account: {
        profile: { nickname: '모의 카카오 회원', profile_image_url: 'https://example.invalid/private-photo.jpg' },
        email: 'declined@example.invalid', email_needs_agreement: true,
        is_email_valid: true, is_email_verified: true,
        name: '수집하지 않을 실명', gender: 'female', phone_number: '+82 10-0000-0000', ci: 'MOCK_ONLY_CI',
      },
    });
  }
  // Tests may contact the loopback Next.js server, but never a real external service.
  if (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    return originalFetch(input, init);
  }
  throw new Error(`Unexpected outbound request in isolated authentication test: ${url.origin}${url.pathname}`);
};
