import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasRecentWithdrawalAuthentication, issueWithdrawalNonce, verifyWithdrawalNonce,
  isSameOriginWithdrawal, isWithdrawalBlockingOrder, withdrawalAccountFingerprint, withdrawalMemberError,
  withdrawalConfirmationError, type WithdrawalMember,
} from '../src/lib/withdrawal-rules';
import { KakaoUnlinkError, unlinkKakaoForWithdrawal } from '../src/lib/withdrawal-kakao';

const now = 1_800_000_000_000;
const secret = 'isolated-withdrawal-unit-test-secret';
const account = { id: 'account-a', provider: 'kakao', providerAccountId: '12345', access_token: 'FAKE_TEST_TOKEN', expires_at: Math.floor(now / 1000) + 600 };
const member: WithdrawalMember = { id: 'member-a', role: 'USER', permissions: '', status: 'ACTIVE', provider: 'kakao', password: null, email: null, loginId: null, accounts: [account] };

test('withdrawal confirmation is bound to the authenticated member, authentication time and short lifetime', () => {
  const token = issueWithdrawalNonce('member-a', now, secret, now);
  assert.equal(verifyWithdrawalNonce(token, 'member-a', now, secret, now), true);
  assert.equal(verifyWithdrawalNonce(token, 'member-b', now, secret, now), false);
  assert.equal(verifyWithdrawalNonce(token, 'member-a', now + 1, secret, now), false);
  assert.equal(verifyWithdrawalNonce(token, 'member-a', now, 'another-secret', now), false);
  assert.equal(verifyWithdrawalNonce(`${token}x`, 'member-a', now, secret, now), false);
  assert.equal(verifyWithdrawalNonce(token, 'member-a', now, secret, now + 10 * 60 * 1000 + 1), false);
  assert.equal(hasRecentWithdrawalAuthentication(0, now), false);
  assert.equal(hasRecentWithdrawalAuthentication(now + 60_000, now), false);
  assert.equal(hasRecentWithdrawalAuthentication(now - 16 * 60_000, now), false);
});

test('cross-origin, missing-origin and forged forwarding headers are rejected', () => {
  const valid = new Headers({ origin: 'https://shop.example', host: 'shop.example', 'sec-fetch-site': 'same-origin' });
  assert.equal(isSameOriginWithdrawal(valid), true);
  assert.equal(isSameOriginWithdrawal(new Headers({ host: 'shop.example' })), false);
  assert.equal(isSameOriginWithdrawal(new Headers({ origin: 'https://evil.example', host: 'shop.example', 'x-forwarded-host': 'evil.example' })), false);
  assert.equal(isSameOriginWithdrawal(new Headers({ origin: 'https://shop.example', host: 'shop.example', 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(isSameOriginWithdrawal(new Headers({ origin: 'null', host: 'shop.example' })), false);
  assert.equal(isSameOriginWithdrawal(new Headers({ origin: 'https://shop.example', host: 'internal-proxy' }), ['https://shop.example']), true);
});

test('staff, custom privileged users, blocked users and unsupported linked providers cannot self-delete', () => {
  assert.equal(withdrawalMemberError(member), null);
  for (const role of ['ADMIN', 'MANAGER', 'STAFF']) assert.ok(withdrawalMemberError({ ...member, role }));
  assert.ok(withdrawalMemberError({ ...member, permissions: 'users' }));
  assert.ok(withdrawalMemberError({ ...member, status: 'BANNED' }));
  assert.ok(withdrawalMemberError({ ...member, accounts: [{ ...account, provider: 'naver' }] }));
  assert.ok(withdrawalMemberError({ ...member, accounts: [] }));
  assert.equal(withdrawalMemberError({ ...member, provider: 'credentials', password: 'hash', accounts: [] }), null);
});

test('all deletion acknowledgments and the exact confirmation are required', () => {
  const fd = new FormData();
  fd.set('confirmation', '회원탈퇴'); fd.set('agreeDeletion', 'yes');
  assert.ok(withdrawalConfirmationError(fd));
  fd.set('agreeRetention', 'yes'); assert.equal(withdrawalConfirmationError(fd), null);
  fd.set('confirmation', '회원 탈퇴'); assert.ok(withdrawalConfirmationError(fd));
});

test('unsettled, unknown and inconsistent order/payment states block withdrawal', () => {
  const paid = { status: 'DELIVERED', stockReserved: true, refundSettledAt: null, payment: { status: 'PAID' } };
  assert.equal(isWithdrawalBlockingOrder(paid), false);
  for (const status of ['PENDING', 'PAID', 'PREPARING', 'SHIPPING', 'REFUND_PENDING', 'UNKNOWN']) {
    assert.equal(isWithdrawalBlockingOrder({ ...paid, status }), true);
  }
  assert.equal(isWithdrawalBlockingOrder({ ...paid, payment: { status: 'READY' } }), true);
  assert.equal(isWithdrawalBlockingOrder({ ...paid, payment: null }), true);
  const refunded = { status: 'REFUNDED', stockReserved: false, refundSettledAt: new Date(now), payment: { status: 'REFUNDED' } };
  assert.equal(isWithdrawalBlockingOrder(refunded), false);
  assert.equal(isWithdrawalBlockingOrder({ ...refunded, refundSettledAt: null }), true);
  assert.equal(isWithdrawalBlockingOrder({ ...refunded, payment: { status: 'PAID' } }), true);
  assert.equal(isWithdrawalBlockingOrder({ ...refunded, stockReserved: true }), true);
});

test('a new access token or account invalidates the stored unlink proof', () => {
  const first = withdrawalAccountFingerprint([account]);
  assert.notEqual(first, withdrawalAccountFingerprint([{ ...account, access_token: 'NEW_TEST_TOKEN' }]));
  assert.notEqual(first, withdrawalAccountFingerprint([{ ...account, providerAccountId: '999' }]));
  assert.ok(!first.includes('FAKE_TEST_TOKEN'));
});

test('Kakao unlink requires the exact returned account id and fails closed on errors', async () => {
  let calls = 0;
  const request: typeof fetch = async (url, init) => {
    calls += 1;
    assert.equal(url, 'https://kapi.kakao.com/v1/user/unlink');
    assert.equal(init?.method, 'POST'); assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer FAKE_TEST_TOKEN');
    return new Response(JSON.stringify({ id: 12345 }), { status: 200 });
  };
  await unlinkKakaoForWithdrawal(account, request, now);
  assert.equal(calls, 1);
  for (const response of [
    new Response(JSON.stringify({ id: 999 }), { status: 200 }),
    new Response(JSON.stringify({ id: 9007199254740992 }), { status: 200 }),
    new Response('{}', { status: 200 }),
    new Response('{}', { status: 401 }),
    new Response('{}', { status: 500 }),
  ]) await assert.rejects(unlinkKakaoForWithdrawal(account, async () => response, now), KakaoUnlinkError);
  await assert.rejects(unlinkKakaoForWithdrawal(account, async () => { throw new Error('timeout'); }, now), KakaoUnlinkError);
  await assert.rejects(unlinkKakaoForWithdrawal({ ...account, expires_at: 1 }, request, now), KakaoUnlinkError);
  await assert.rejects(unlinkKakaoForWithdrawal({ ...account, access_token: null }, request, now), KakaoUnlinkError);
  assert.equal(calls, 1);
});
