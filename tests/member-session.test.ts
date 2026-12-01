import assert from 'node:assert/strict';
import test from 'node:test';
import { refreshMemberSession, type SessionMember } from '../src/lib/member-session';

const active: SessionMember = { role: 'USER', name: '검수회원', email: null, image: null, status: 'ACTIVE', point: 3000, grade: 'BASIC', permissions: '', provider: 'kakao' };
const old = { uid: 'test-user', role: 'ADMIN', permissions: '*', status: 'ACTIVE', checkedAt: Date.now(), picture: 'old-private-image' };

test('a deleted or disabled member cannot reuse even a freshly cached session', async () => {
  assert.equal(await refreshMemberSession(old, async () => null), null);
  for (const status of ['BANNED', 'WITHDRAWN', 'WITHDRAWAL_PENDING', 'UNKNOWN']) assert.equal(await refreshMemberSession(old, async () => ({ ...active, status })), null);
});

test('database failure does not retain old administrative permissions', async () => {
  assert.equal(await refreshMemberSession(old, async () => { throw new Error('offline'); }), null);
});

test('current member permissions replace JWT claims and Kakao photos are not exposed', async () => {
  let calls = 0;
  const token = await refreshMemberSession(old, async () => { calls += 1; return { ...active, image: 'legacy-kakao-photo' }; });
  assert.equal(calls, 1); assert.equal(token?.role, 'USER'); assert.equal(token?.permissions, ''); assert.equal(token?.picture, null);
});

test('an absent member id never queries or authenticates a user', async () => {
  assert.equal(await refreshMemberSession({}, async () => { throw new Error('must not query'); }), null);
});
