import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  hasRecentWithdrawalAuthentication, isSameOriginWithdrawal, isWithdrawalBlockingOrder,
  verifyWithdrawalNonce, withdrawalAccountFingerprint, withdrawalConfirmationError,
  withdrawalJournalKey, withdrawalMemberError,
  type WithdrawalAccount, type WithdrawalMember, type WithdrawalResult,
} from './withdrawal-rules';
import { KakaoUnlinkError, unlinkKakaoForWithdrawal } from './withdrawal-kakao';

const LEASE_MS = 2 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 4;
const memberSelect = {
  id: true, role: true, permissions: true, status: true, provider: true,
  password: true, email: true, loginId: true,
  accounts: { select: { id: true, provider: true, providerAccountId: true, access_token: true, expires_at: true } },
} satisfies Prisma.UserSelect;

type Journal = {
  version: 1;
  owner: string;
  leaseUntil: number;
  windowStartedAt: number;
  attempts: number;
  confirmedFingerprint: string | null;
  confirmedAt: number | null;
};
type Lease = { key: string; raw: string; journal: Journal };

class WithdrawalFailure extends Error {
  constructor(message: string, public readonly needsLogin = false) { super(message); }
}

function parseJournal(raw: string): Journal {
  const value: Journal = JSON.parse(raw);
  if (value.version !== 1 || typeof value.owner !== 'string'
    || !Number.isSafeInteger(value.leaseUntil) || !Number.isSafeInteger(value.windowStartedAt)
    || !Number.isSafeInteger(value.attempts) || value.attempts < 0
    || (value.confirmedFingerprint !== null && !/^[a-f0-9]{64}$/.test(value.confirmedFingerprint))
    || (value.confirmedAt !== null && !Number.isSafeInteger(value.confirmedAt))) {
    throw new Error('Invalid withdrawal journal');
  }
  return value;
}

async function acquireLease(db: PrismaClient, userId: string, now: number): Promise<Lease> {
  const key = withdrawalJournalKey(userId);
  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.siteSetting.findUnique({ where: { key } });
      const previous = current ? parseJournal(current.value) : null;
      if (previous && previous.leaseUntil > now) throw new WithdrawalFailure('다른 탈퇴 요청을 처리하고 있습니다. 잠시 후 다시 확인해 주세요.');
      const sameWindow = previous && now - previous.windowStartedAt < ATTEMPT_WINDOW_MS;
      if (sameWindow && previous.attempts >= MAX_ATTEMPTS) throw new WithdrawalFailure('탈퇴 요청이 반복되었습니다. 10분 후 다시 시도해 주세요.');
      const journal: Journal = {
        version: 1, owner: randomUUID(), leaseUntil: now + LEASE_MS,
        windowStartedAt: sameWindow ? previous.windowStartedAt : now,
        attempts: sameWindow ? previous.attempts + 1 : 1,
        confirmedFingerprint: previous?.confirmedFingerprint ?? null,
        confirmedAt: previous?.confirmedAt ?? null,
      };
      const raw = JSON.stringify(journal);
      if (current) {
        const changed = await tx.siteSetting.updateMany({ where: { key, value: current.value }, data: { value: raw } });
        if (changed.count !== 1) throw new WithdrawalFailure('다른 탈퇴 요청을 처리하고 있습니다. 잠시 후 다시 확인해 주세요.');
      } else await tx.siteSetting.create({ data: { key, value: raw } });
      return { key, raw, journal };
    }, { isolationLevel: 'Serializable', maxWait: 5_000, timeout: 10_000 });
  } catch (error) {
    if (error instanceof WithdrawalFailure) throw error;
    // A competing create/update can fail with P2002/P2034/SQLite busy. No remote action has happened.
    throw new WithdrawalFailure('탈퇴 요청을 안전하게 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
}

async function confirmRemoteUnlink(db: PrismaClient, lease: Lease, fingerprint: string, now: number): Promise<Lease> {
  if (lease.journal.leaseUntil <= now) throw new Error('Withdrawal lease expired');
  const journal: Journal = { ...lease.journal, confirmedFingerprint: fingerprint, confirmedAt: now };
  const raw = JSON.stringify(journal);
  const changed = await db.siteSetting.updateMany({ where: { key: lease.key, value: lease.raw }, data: { value: raw } });
  if (changed.count !== 1) throw new Error('Withdrawal lease lost');
  return { ...lease, raw, journal };
}

async function releaseLease(db: PrismaClient, lease: Lease) {
  // Keep a token-bound confirmation for recovery after a local transaction failure.
  await db.siteSetting.updateMany({
    where: { key: lease.key, value: lease.raw },
    data: { value: JSON.stringify({ ...lease.journal, owner: '', leaseUntil: 0 }) },
  });
}

async function hasBlockingOrders(db: Prisma.TransactionClient, userId: string): Promise<boolean> {
  const orders = await db.order.findMany({
    where: { userId },
    select: { status: true, stockReserved: true, refundSettledAt: true, payment: { select: { status: true } } },
  });
  return orders.some(isWithdrawalBlockingOrder);
}

async function finishLocalWithdrawal(
  db: PrismaClient, userId: string, original: WithdrawalMember, fingerprint: string, lease: Lease, now: () => number,
) {
  await db.$transaction(async (tx) => {
    if (lease.journal.leaseUntil <= now()) throw new Error('Withdrawal lease expired');
    // Acquire the journal row lock and verify this request still owns the lease.
    const claimed = await tx.siteSetting.updateMany({ where: { key: lease.key, value: lease.raw }, data: { value: lease.raw } });
    if (claimed.count !== 1) throw new Error('Withdrawal lease lost');
    const current = await tx.user.findUnique({ where: { id: userId }, select: memberSelect });
    const memberError = withdrawalMemberError(current);
    if (memberError || !current) throw new WithdrawalFailure(memberError ?? '회원 정보를 확인하지 못했습니다.');
    if (current.password !== original.password || withdrawalAccountFingerprint(current.accounts) !== fingerprint) {
      throw new WithdrawalFailure('처리 중 로그인 정보가 변경되어 탈퇴를 완료하지 않았습니다. 다시 로그인한 뒤 요청해 주세요.', true);
    }
    // Lock the current user before checking relations and detach/delete them atomically.
    const locked = await tx.user.updateMany({
      where: { id: userId, role: 'USER', status: 'ACTIVE', permissions: current.permissions, password: current.password },
      data: { agreeMarketing: false, agreeSms: false },
    });
    if (locked.count !== 1) throw new WithdrawalFailure('계정 상태가 변경되어 탈퇴를 완료하지 않았습니다.');
    if (await hasBlockingOrders(tx, userId)) {
      throw new WithdrawalFailure('처리 중 새 주문 또는 미완료 정산이 확인되어 회원탈퇴를 완료하지 않았습니다. 주문·환불을 마친 뒤 다시 요청해 주세요.');
    }

    // Keep commerce/consultation evidence and the original financial/shipping snapshots.
    await tx.order.updateMany({ where: { userId }, data: { userId: null } });
    await tx.inquiry.updateMany({ where: { userId }, data: { userId: null } });
    const rooms = await tx.chatRoom.findMany({ where: { userId }, select: { id: true } });
    for (const room of rooms) {
      await tx.chatRoom.update({ where: { id: room.id }, data: { userId: null, visitorKey: `withdrawn_${randomUUID()}` } });
    }
    await tx.messageLog.updateMany({
      where: { userId, isAd: true, status: 'PENDING' },
      data: { status: 'BLOCKED', blockReason: '회원탈퇴' },
    });
    await tx.messageLog.updateMany({ where: { userId }, data: { userId: null } });
    await tx.optOutToken.deleteMany({ where: { userId } });
    await tx.siteSetting.deleteMany({ where: { key: `member-consent:${userId}` } });
    const identifiers = [current.email, current.loginId].filter((value): value is string => Boolean(value));
    if (identifiers.length) await tx.verificationToken.deleteMany({ where: { identifier: { in: identifiers } } });

    // FK cascades remove Account/Session, addresses, carts, wishlists, review rows, free points and access logs.
    // Review image storage is not deleted by this transaction; do not describe it as a blob purge.
    await tx.user.delete({ where: { id: userId } });
    await tx.siteSetting.delete({ where: { key: lease.key } });
  }, { isolationLevel: 'Serializable', maxWait: 5_000, timeout: 15_000 });
}

export type WithdrawalSession = { user: { id: string; authenticatedAt?: number } } | null;
export type WithdrawalOptions = {
  secret: string;
  configuredUrls?: string[];
  now?: () => number;
  unlink?: (account: WithdrawalAccount) => Promise<void>;
  comparePassword?: (plain: string, hash: string) => Promise<boolean>;
};

/** Only the server-authenticated session supplies the target user; FormData never supplies an id. */
export async function withdrawCurrentMember(
  db: PrismaClient,
  session: WithdrawalSession,
  fd: FormData,
  requestHeaders: Pick<Headers, 'get'>,
  options: WithdrawalOptions,
): Promise<WithdrawalResult> {
  const now = options.now ?? Date.now;
  const userId = session?.user.id;
  const authenticatedAt = session?.user.authenticatedAt ?? 0;
  if (!userId) return { ok: false, message: '로그인이 필요합니다.', needsLogin: true };
  if (!isSameOriginWithdrawal(requestHeaders, options.configuredUrls)) return { ok: false, message: '올바른 요청이 아닙니다. 이 사이트의 회원탈퇴 화면에서 다시 요청해 주세요.' };
  if (!hasRecentWithdrawalAuthentication(authenticatedAt, now())) return { ok: false, message: '안전한 탈퇴를 위해 15분 이내에 다시 로그인해 주세요.', needsLogin: true };
  const confirmationError = withdrawalConfirmationError(fd);
  if (confirmationError) return { ok: false, message: confirmationError };
  if (!verifyWithdrawalNonce(String(fd.get('nonce') ?? ''), userId, authenticatedAt, options.secret, now())) {
    return { ok: false, message: '탈퇴 확인 정보가 만료되거나 변경되었습니다. 페이지를 새로고침해 주세요.', needsRefresh: true };
  }

  let lease: Lease | undefined;
  let remoteConfirmed = false;
  let completed = false;
  try {
    const member = await db.user.findUnique({ where: { id: userId }, select: memberSelect });
    const memberError = withdrawalMemberError(member);
    if (memberError || !member) throw new WithdrawalFailure(memberError ?? '회원 정보를 확인하지 못했습니다.');
    lease = await acquireLease(db, userId, now());
    if (!member.accounts.length) {
      const password = fd.get('currentPassword');
      if (typeof password !== 'string' || !password || password.length > 256 || !member.password
        || !await (options.comparePassword ?? bcrypt.compare)(password, member.password)) {
        throw new WithdrawalFailure('현재 비밀번호가 올바르지 않습니다.');
      }
    }
    if (await hasBlockingOrders(db, userId)) {
      throw new WithdrawalFailure('결제·배송·취소·환불을 마치지 않은 주문이 있습니다. 주문 내역을 확인하거나 고객센터에 문의해 주세요.');
    }
    const fingerprint = withdrawalAccountFingerprint(member.accounts);
    if (member.accounts.length) {
      if (lease.journal.confirmedFingerprint === fingerprint && lease.journal.confirmedAt !== null) {
        remoteConfirmed = true;
      } else {
        await (options.unlink ?? unlinkKakaoForWithdrawal)(member.accounts[0]);
        remoteConfirmed = true;
        lease = await confirmRemoteUnlink(db, lease, fingerprint, now());
      }
    }
    await finishLocalWithdrawal(db, userId, member, fingerprint, lease, now);
    completed = true;
    return { ok: true, message: '회원탈퇴가 완료되었습니다. 회원 정보와 로그인 연결을 삭제했습니다. 안내한 거래·상담 기록은 보관됩니다.' };
  } catch (error) {
    const partial = remoteConfirmed ? '카카오 연결 해제 요청에는 성공했으나 회원탈퇴는 완료되지 않았습니다. ' : '';
    if (error instanceof KakaoUnlinkError) {
      return { ok: false, message: '카카오 연결 해제 결과를 확인하지 못해 회원 정보는 삭제하지 않았습니다. 다시 로그인한 뒤 재시도해 주세요.', needsLogin: true };
    }
    if (error instanceof WithdrawalFailure) return { ok: false, message: `${partial}${error.message}`, needsLogin: error.needsLogin };
    return { ok: false, message: `${partial}회원탈퇴 처리를 완료하지 못했습니다. 잠시 후 다시 요청하거나 고객센터에 문의해 주세요.` };
  } finally {
    if (lease && !completed) await releaseLease(db, lease).catch(() => undefined);
  }
}
