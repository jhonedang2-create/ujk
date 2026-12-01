import assert from 'node:assert/strict';
import test from 'node:test';
import { issueSignupConsent, verifySignupConsent, signupConsentError, safeReturnPath, SIGNUP_CONSENT_MAX_AGE } from '../src/lib/signup-consent-rules';

const snapshot = { termsVersion: 'terms:shipping-v1', privacyVersion: 'privacy-v1:collection-v1' };
const secret = 'isolated-consent-test-secret-at-least-32-characters';
const acceptedForm = () => {
  const fd = new FormData();
  for (const [key, value] of Object.entries({ ...snapshot, agreeTerms: 'yes', agreePrivacy: 'yes' })) fd.set(key, value);
  return fd;
};

test('both explicit agreements and the currently displayed versions are required', () => {
  assert.equal(signupConsentError(acceptedForm(), snapshot), null);
  for (const key of ['agreeTerms', 'agreePrivacy', 'termsVersion', 'privacyVersion']) {
    const fd = acceptedForm(); fd.delete(key); assert.ok(signupConsentError(fd, snapshot));
  }
  assert.ok(signupConsentError(acceptedForm(), { ...snapshot, privacyVersion: 'updated' }));
});

test('a genuine consent receipt is bound to provider and published versions', async () => {
  const raw = await issueSignupConsent('kakao', snapshot, secret);
  assert.equal((await verifySignupConsent(raw, 'kakao', snapshot, secret))?.provider, 'kakao');
  assert.equal(await verifySignupConsent(raw, 'naver', snapshot, secret), null);
  assert.equal(await verifySignupConsent(raw, 'kakao', { ...snapshot, termsVersion: 'new' }, secret), null);
  assert.equal(await verifySignupConsent(raw, 'kakao', { ...snapshot, privacyVersion: 'new' }, secret), null);
});

test('missing, forged, tampered and wrongly encrypted proofs fail closed', async () => {
  const raw = await issueSignupConsent('kakao', snapshot, secret);
  for (const value of [undefined, 'not-a-proof', JSON.stringify(snapshot), raw.slice(0, -20) + 'changed', 'x'.repeat(4001)]) {
    assert.equal(await verifySignupConsent(value, 'kakao', snapshot, secret), null);
  }
  assert.equal(await verifySignupConsent(raw, 'kakao', snapshot, 'different-secret'), null);
});

test('expired or future-dated consent cannot authorize signup', async () => {
  const now = Date.now();
  const old = await issueSignupConsent('kakao', snapshot, secret, now - (SIGNUP_CONSENT_MAX_AGE + 1) * 1000);
  const future = await issueSignupConsent('kakao', snapshot, secret, now + 60_000);
  assert.equal(await verifySignupConsent(old, 'kakao', snapshot, secret, now), null);
  assert.equal(await verifySignupConsent(future, 'kakao', snapshot, secret, now), null);
});

test('external and browser-normalized return URLs cannot escape this site', () => {
  assert.equal(safeReturnPath('/mypage/withdraw?step=confirm'), '/mypage/withdraw?step=confirm');
  for (const value of ['https://example.invalid', '//example.invalid', '/\\example.invalid', '/\n/example.invalid', 'javascript:alert(1)']) assert.equal(safeReturnPath(value), '/');
});
