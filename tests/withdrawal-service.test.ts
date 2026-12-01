import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { issueWithdrawalNonce, withdrawalJournalKey } from '../src/lib/withdrawal-rules';
import { KakaoUnlinkError } from '../src/lib/withdrawal-kakao';
import { withdrawCurrentMember, type WithdrawalOptions } from '../src/lib/withdrawal-service';

// Every mutation below is confined to a newly created SQLite file. Never use the runtime DB URL.
const root = path.resolve(import.meta.dirname, '..');
const now = 1_800_000_000_000;
const secret = 'isolated-withdrawal-integration-test-secret';
const headers = new Headers({ host: 'withdrawal.test', origin: 'https://withdrawal.test', 'sec-fetch-site': 'same-origin' });
let scratch = '';
let db: PrismaClient;

before(async () => {
  const generated = await readFile(path.join(root, 'node_modules/.prisma/client/schema.prisma'), 'utf8');
  assert.match(generated, /provider\s*=\s*"sqlite"/, 'Withdrawal integration tests require the SQLite Prisma client; no remote fallback is permitted.');
  scratch = await mkdtemp(path.join(tmpdir(), 'ujk-withdrawal-tests-'));
  const url = `file:${path.join(scratch, 'withdrawal-test.db')}`;
  const schemaPath = path.join(scratch, 'schema.prisma');
  const schema = await readFile(path.join(root, 'prisma/schema.prisma'), 'utf8');
  assert.match(schema, /provider\s*=\s*"sqlite"/);
  await writeFile(schemaPath, schema);
  execFileSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'db', 'push', '--schema', schemaPath, '--skip-generate'], {
    env: { ...process.env, DATABASE_URL: url, UJK_CLOUDFLARE: 'false', PRISMA_HIDE_UPDATE_MESSAGE: 'true' },
    stdio: 'pipe', timeout: 30_000,
  });
  db = new PrismaClient({ datasources: { db: { url } } });
});

after(async () => {
  if (db) await db.$disconnect();
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

function form(userId: string, authenticatedAt = now) {
  const fd = new FormData();
  fd.set('nonce', issueWithdrawalNonce(userId, authenticatedAt, secret, now));
  fd.set('confirmation', '회원탈퇴'); fd.set('agreeDeletion', 'yes'); fd.set('agreeRetention', 'yes');
  return fd;
}

function session(userId: string, authenticatedAt = now) { return { user: { id: userId, authenticatedAt } }; }
function options(unlink: WithdrawalOptions['unlink'] = async () => undefined): WithdrawalOptions { return { secret, now: () => now, unlink }; }

async function member(overrides: { role?: string; provider?: string; permissions?: string } = {}) {
  const suffix = randomUUID();
  const row = await db.user.create({ data: {
    email: `${suffix}@withdrawal.invalid`, name: '격리 테스트 회원', phone: '01000000000', phoneNorm: '01000000000',
    agreeMarketing: true, agreeSms: true, point: 3000, provider: overrides.provider ?? 'kakao',
    role: overrides.role ?? 'USER', permissions: overrides.permissions ?? '',
  } });
  const account = await db.account.create({ data: {
    userId: row.id, type: 'oauth', provider: overrides.provider ?? 'kakao', providerAccountId: suffix,
    access_token: `FAKE_TEST_TOKEN_${suffix}`, refresh_token: 'FAKE_TEST_REFRESH', expires_at: Math.floor(now / 1000) + 600,
  } });
  return { row, account };
}

async function order(userId: string, status = 'DELIVERED', paymentStatus = 'PAID') {
  return db.order.create({ data: {
    userId, orderNo: `WITHDRAWAL_TEST_${randomUUID()}`, status,
    ordererName: '보존할 주문자', ordererPhone: '01000000000', ordererEmail: 'order@withdrawal.invalid',
    receiver: '보존할 수령인', recvPhone: '01000000000', zipcode: '00000', address1: '격리된 테스트 주소',
    itemTotal: 15000, pointUsed: 1000, rewardPoint: 140, totalAmount: 14000,
    payment: { create: { method: 'BANK', status: paymentStatus, amount: 14000, rawPayload: 'TEST_PAYMENT_SNAPSHOT' } },
  }, include: { payment: true } });
}

test('successful withdrawal removes membership but preserves transaction and consultation snapshots', async () => {
  const { row } = await member();
  const other = await member();
  const purchase = await order(row.id);
  const category = await db.category.create({ data: { name: '테스트', slug: randomUUID() } });
  const product = await db.product.create({ data: { categoryId: category.id, name: '테스트 상품', slug: randomUUID(), price: 15000 } });
  const item = await db.orderItem.create({ data: { orderId: purchase.id, productId: product.id, productName: '구매 당시 이름', price: 15000, quantity: 1 } });
  await db.address.create({ data: { userId: row.id, receiver: '테스트', phone: '01000000000', zipcode: '00000', address1: '테스트' } });
  await db.cartItem.create({ data: { userId: row.id, productId: product.id } });
  await db.wishlist.create({ data: { userId: row.id, productId: product.id } });
  await db.review.create({ data: { userId: row.id, productId: product.id, orderItemId: item.id, content: '삭제할 후기' } });
  await db.pointLog.create({ data: { userId: row.id, amount: 3000, balance: 3000, reason: '무료 가입 적립금' } });
  await db.userAccessLog.create({ data: { userId: row.id, ip: '127.0.0.1' } });
  await db.session.create({ data: { userId: row.id, sessionToken: randomUUID(), expires: new Date(now + 60_000) } });
  await db.verificationToken.create({ data: { identifier: row.email!, token: randomUUID(), expires: new Date(now + 60_000) } });
  await db.optOutToken.create({ data: { userId: row.id, phone: '01000000000', token: randomUUID() } });
  const inquiry = await db.inquiry.create({ data: { userId: row.id, name: '보존할 문의자', phone: '01000000000', title: '보존', content: '상담 기록' } });
  const room = await db.chatRoom.create({ data: { userId: row.id, visitorKey: randomUUID(), name: '상담자' } });
  const message = await db.messageLog.create({ data: { userId: row.id, to: '01000000000', body: '보존할 발송 기록', status: 'SENT' } });
  const pendingAd = await db.messageLog.create({ data: { userId: row.id, to: '01000000000', body: '발송 대기', status: 'PENDING', isAd: true } });
  await db.siteSetting.create({ data: { key: `member-consent:${row.id}`, value: 'MEMBER_CONSENT' } });
  await db.siteSetting.create({ data: { key: `checkout.consent.${purchase.id}`, value: 'CHECKOUT_SNAPSHOT' } });
  let unlinkCalls = 0;
  const fd = form(row.id);
  fd.set('userId', other.row.id); // Malicious client-controlled ids are ignored.
  const result = await withdrawCurrentMember(db, session(row.id), fd, headers, options(async () => { unlinkCalls += 1; }));
  assert.equal(result.ok, true); assert.equal(unlinkCalls, 1);
  assert.equal(await db.user.findUnique({ where: { id: row.id } }), null);
  assert.ok(await db.user.findUnique({ where: { id: other.row.id } }));
  for (const model of [db.account, db.session, db.address, db.cartItem, db.wishlist, db.review, db.pointLog, db.userAccessLog, db.optOutToken]) {
    assert.equal(await (model as typeof db.account).count({ where: { userId: row.id } }), 0);
  }
  assert.equal(await db.verificationToken.count({ where: { identifier: row.email! } }), 0);
  assert.equal(await db.siteSetting.findUnique({ where: { key: `member-consent:${row.id}` } }), null);
  assert.equal(await db.siteSetting.findUnique({ where: { key: withdrawalJournalKey(row.id) } }), null);
  const saved = await db.order.findUniqueOrThrow({ where: { id: purchase.id }, include: { payment: true, items: true } });
  assert.equal(saved.userId, null); assert.equal(saved.totalAmount, purchase.totalAmount);
  assert.equal(saved.pointUsed, 1000); assert.equal(saved.rewardPoint, 140);
  assert.equal(saved.ordererName, '보존할 주문자'); assert.equal(saved.address1, '격리된 테스트 주소');
  assert.equal(saved.payment?.rawPayload, 'TEST_PAYMENT_SNAPSHOT'); assert.equal(saved.items[0].productName, '구매 당시 이름');
  assert.equal((await db.siteSetting.findUniqueOrThrow({ where: { key: `checkout.consent.${purchase.id}` } })).value, 'CHECKOUT_SNAPSHOT');
  assert.equal((await db.inquiry.findUniqueOrThrow({ where: { id: inquiry.id } })).content, '상담 기록');
  assert.equal((await db.inquiry.findUniqueOrThrow({ where: { id: inquiry.id } })).userId, null);
  const savedRoom = await db.chatRoom.findUniqueOrThrow({ where: { id: room.id } });
  assert.equal(savedRoom.userId, null); assert.notEqual(savedRoom.visitorKey, room.visitorKey);
  assert.equal((await db.messageLog.findUniqueOrThrow({ where: { id: message.id } })).body, '보존할 발송 기록');
  assert.equal((await db.messageLog.findUniqueOrThrow({ where: { id: pendingAd.id } })).status, 'BLOCKED');
});

test('invalid origin, stale auth, foreign nonce, privileged and Naver accounts have no destructive side effects', async () => {
  const regular = await member();
  const privileged = await member({ permissions: 'users' });
  const admin = await member({ role: 'ADMIN' });
  const naver = await member({ provider: 'naver' });
  let calls = 0;
  const opts = options(async () => { calls += 1; });
  const requests = [
    withdrawCurrentMember(db, session(regular.row.id), form(regular.row.id), new Headers({ origin: 'https://attacker.invalid', host: 'withdrawal.test' }), opts),
    withdrawCurrentMember(db, session(regular.row.id, now - 16 * 60_000), form(regular.row.id), headers, opts),
    withdrawCurrentMember(db, session(regular.row.id), form(admin.row.id), headers, opts),
    ...[privileged, admin, naver].map(({ row }) => withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts)),
  ];
  for (const result of await Promise.all(requests)) assert.equal(result.ok, false);
  assert.equal(calls, 0);
  for (const { row } of [regular, privileged, admin, naver]) assert.ok(await db.user.findUnique({ where: { id: row.id } }));
});

test('a pending order or unsettled refund prevents any Kakao call or membership deletion', async () => {
  let calls = 0;
  for (const [status, payment] of [['PENDING', 'READY'], ['SHIPPING', 'PAID'], ['REFUNDED', 'PAID']]) {
    const { row } = await member(); await order(row.id, status, payment);
    const result = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, options(async () => { calls += 1; }));
    assert.equal(result.ok, false); assert.ok(await db.user.findUnique({ where: { id: row.id } }));
  }
  assert.equal(calls, 0);
});

test('unconfirmed remote unlink preserves all member data and never reports success', async () => {
  const { row, account } = await member();
  const result = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, options(async () => { throw new KakaoUnlinkError(); }));
  assert.equal(result.ok, false); assert.equal(result.needsLogin, true);
  assert.ok(await db.user.findUnique({ where: { id: row.id } }));
  assert.equal((await db.account.findUniqueOrThrow({ where: { id: account.id } })).access_token, account.access_token);
  const journal = await db.siteSetting.findUniqueOrThrow({ where: { key: withdrawalJournalKey(row.id) } });
  assert.equal(JSON.parse(journal.value).confirmedFingerprint, null);
  assert.equal(journal.value.includes(account.access_token!), false);
});

function failFinalTransactionOnce() {
  let calls = 0;
  return new Proxy(db, { get(target, key) {
    if (key === '$transaction') return (...args: unknown[]) => {
      calls += 1;
      if (calls === 2) throw new Error('SIMULATED_LOCAL_DB_FAILURE');
      return Reflect.apply(target.$transaction, target, args);
    };
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
}

test('confirmed unlink survives a DB failure, and retry finishes without reusing the revoked token', async () => {
  const { row, account } = await member(); let calls = 0;
  const opts = options(async () => { calls += 1; });
  const first = await withdrawCurrentMember(failFinalTransactionOnce(), session(row.id), form(row.id), headers, opts);
  assert.equal(first.ok, false); assert.match(first.message, /카카오 연결 해제 요청에는 성공/);
  assert.ok(await db.user.findUnique({ where: { id: row.id } }));
  const journal = await db.siteSetting.findUniqueOrThrow({ where: { key: withdrawalJournalKey(row.id) } });
  assert.equal(journal.value.includes(account.access_token!), false); assert.ok(JSON.parse(journal.value).confirmedFingerprint);
  const second = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts);
  assert.equal(second.ok, true); assert.equal(calls, 1);
});

test('a new login token requires a new unlink even when an older unlink succeeded', async () => {
  const { row, account } = await member(); let calls = 0;
  const opts = options(async () => { calls += 1; });
  assert.equal((await withdrawCurrentMember(failFinalTransactionOnce(), session(row.id), form(row.id), headers, opts)).ok, false);
  await db.account.update({ where: { id: account.id }, data: { access_token: 'NEW_LOGIN_TEST_TOKEN' } });
  const result = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts);
  assert.equal(result.ok, true); assert.equal(calls, 2);
});

test('a new order during remote unlink keeps the account and reports the partial outcome', async () => {
  const { row } = await member();
  const result = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, options(async () => { await order(row.id, 'PENDING', 'READY'); }));
  assert.equal(result.ok, false); assert.match(result.message, /새 주문 또는 미완료 정산/); assert.match(result.message, /카카오 연결 해제 요청에는 성공/);
  assert.ok(await db.user.findUnique({ where: { id: row.id } }));
  assert.equal(await db.order.count({ where: { userId: row.id } }), 1);
});

test('a changed account token during remote unlink prevents local deletion', async () => {
  const { row, account } = await member();
  const result = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, options(async () => {
    await db.account.update({ where: { id: account.id }, data: { access_token: 'CONCURRENT_NEW_LOGIN_TOKEN' } });
  }));
  assert.equal(result.ok, false); assert.equal(result.needsLogin, true);
  assert.ok(await db.user.findUnique({ where: { id: row.id } }));
});

test('the database lease prevents concurrent remote unlink and duplicate deletion', async () => {
  const { row } = await member();
  let release!: () => void; let entered!: () => void; let calls = 0;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const opts = options(async () => { calls += 1; entered(); await waiting; });
  const first = withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts);
  await started;
  const second = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts);
  assert.equal(second.ok, false); assert.match(second.message, /다른 탈퇴 요청/);
  release(); assert.equal((await first).ok, true); assert.equal(calls, 1);
  const replay = await withdrawCurrentMember(db, session(row.id), form(row.id), headers, opts);
  assert.equal(replay.ok, false); assert.equal(calls, 1);
});

test('credential accounts require a valid password and persisted attempts cap repeated requests', async () => {
  const { row } = await member();
  await db.account.deleteMany({ where: { userId: row.id } });
  await db.user.update({ where: { id: row.id }, data: { provider: 'credentials', password: 'FAKE_HASH' } });
  let compares = 0;
  const opts = { ...options(), comparePassword: async () => { compares += 1; return false; } };
  const fd = form(row.id); fd.set('currentPassword', 'wrong-test-password');
  for (let i = 0; i < 5; i += 1) assert.equal((await withdrawCurrentMember(db, session(row.id), fd, headers, opts)).ok, false);
  assert.equal(compares, 4); assert.ok(await db.user.findUnique({ where: { id: row.id } }));
});
