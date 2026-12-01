import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { canAccessAdmin } from './permissions';

export const WITHDRAWAL_AUTH_MAX_AGE_MS = 15 * 60 * 1000;
export const WITHDRAWAL_NONCE_MAX_AGE_MS = 10 * 60 * 1000;
export const WITHDRAWAL_CONFIRMATION = '회원탈퇴';

export type WithdrawalResult = {
  ok: boolean;
  message: string;
  needsLogin?: boolean;
  needsRefresh?: boolean;
};

export type WithdrawalAccount = {
  id: string;
  provider: string;
  providerAccountId: string;
  access_token: string | null;
  expires_at: number | null;
};

export type WithdrawalMember = {
  id: string;
  role: string;
  permissions: string;
  status: string;
  provider: string | null;
  password: string | null;
  email: string | null;
  loginId: string | null;
  accounts: WithdrawalAccount[];
};

export function hasRecentWithdrawalAuthentication(authenticatedAt: number, now = Date.now()): boolean {
  return Number.isSafeInteger(authenticatedAt) && authenticatedAt > 0
    && authenticatedAt <= now + 5_000
    && now - authenticatedAt <= WITHDRAWAL_AUTH_MAX_AGE_MS;
}

/** A USER with a custom admin permission must not bypass the staff account safeguard. */
export function withdrawalMemberError(member: WithdrawalMember | null): string | null {
  if (!member) return '회원 정보를 확인하지 못했습니다. 다시 로그인해 주세요.';
  if (member.role !== 'USER' || canAccessAdmin(member)) {
    return '관리자·직원 계정은 이 화면에서 탈퇴할 수 없습니다. 운영 담당자에게 문의해 주세요.';
  }
  if (member.status !== 'ACTIVE') return '현재 계정 상태에서는 자동 탈퇴할 수 없습니다. 고객센터에 문의해 주세요.';
  // Do not silently leave an unsupported social provider connected.
  if (member.accounts.some((account) => account.provider !== 'kakao')
    || (!member.accounts.length && member.provider && !['credentials'].includes(member.provider))) {
    return '이 로그인 계정은 연결 해제 확인이 필요합니다. 고객센터에 회원탈퇴를 요청해 주세요.';
  }
  if (member.accounts.length > 1) return '여러 로그인 연결이 확인되어 고객센터의 탈퇴 확인이 필요합니다.';
  if (!member.accounts.length && !member.password) return '본인 확인 방법을 확인하지 못했습니다. 고객센터에 문의해 주세요.';
  return null;
}

/** The fingerprint changes on a new OAuth token, so an old unlink result cannot cover a new connection. */
export function withdrawalAccountFingerprint(accounts: WithdrawalAccount[]): string {
  const values = accounts.map((account) => [account.id, account.provider, account.providerAccountId, account.access_token])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

export function withdrawalJournalKey(userId: string): string {
  return `account.withdrawal.${createHash('sha256').update(userId).digest('hex')}`;
}

type Nonce = { purpose: 'withdrawal'; userId: string; authenticatedAt: number; issuedAt: number; random: string };

export function issueWithdrawalNonce(userId: string, authenticatedAt: number, secret: string, now = Date.now()): string {
  if (!secret || !userId || !hasRecentWithdrawalAuthentication(authenticatedAt, now)) {
    throw new Error('탈퇴 확인 정보를 발급할 수 없습니다.');
  }
  const payload: Nonce = { purpose: 'withdrawal', userId, authenticatedAt, issuedAt: now, random: randomBytes(18).toString('base64url') };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`ujk-withdrawal-v1.${encoded}`).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyWithdrawalNonce(raw: string, userId: string, authenticatedAt: number, secret: string, now = Date.now()): boolean {
  if (!secret || !raw || raw.length > 2_000 || !hasRecentWithdrawalAuthentication(authenticatedAt, now)) return false;
  const parts = raw.split('.');
  if (parts.length !== 2 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return false;
  const expected = createHmac('sha256', secret).update(`ujk-withdrawal-v1.${parts[0]}`).digest();
  const received = Buffer.from(parts[1], 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return false;
  try {
    const value: Nonce = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return value.purpose === 'withdrawal' && value.userId === userId && value.authenticatedAt === authenticatedAt
      && Number.isSafeInteger(value.issuedAt) && value.issuedAt <= now + 5_000
      && now - value.issuedAt <= WITHDRAWAL_NONCE_MAX_AGE_MS
      && typeof value.random === 'string' && value.random.length >= 20;
  } catch { return false; }
}

/** Additional origin check for the destructive Server Action; never trust a client-supplied user id. */
export function isSameOriginWithdrawal(headers: Pick<Headers, 'get'>, configuredUrls: string[] = []): boolean {
  if (headers.get('sec-fetch-site') === 'cross-site') return false;
  const raw = headers.get('origin');
  if (!raw || raw === 'null') return false;
  try {
    const origin = new URL(raw);
    if (!['https:', 'http:'].includes(origin.protocol) || origin.username || origin.password || origin.origin !== raw) return false;
    const host = headers.get('host');
    if (host && origin.host === host.toLowerCase()) return true;
    // Reverse proxies may use an internal Host. Only explicit server configuration is a fallback.
    return configuredUrls.some((url) => {
      try { return new URL(url).origin === origin.origin; } catch { return false; }
    });
  } catch { return false; }
}

export function withdrawalConfirmationError(fd: FormData): string | null {
  if (fd.get('confirmation') !== WITHDRAWAL_CONFIRMATION) return '확인란에 회원탈퇴를 정확히 입력해 주세요.';
  if (fd.get('agreeDeletion') !== 'yes' || fd.get('agreeRetention') !== 'yes') {
    return '삭제되는 정보와 보관되는 기록을 확인하고 두 항목에 체크해 주세요.';
  }
  return null;
}

export type WithdrawalOrder = {
  status: string;
  stockReserved: boolean;
  refundSettledAt: Date | null;
  payment: { status: string } | null;
};

/** Unknown or inconsistent legacy states require staff review rather than risking a pending settlement. */
export function isWithdrawalBlockingOrder(order: WithdrawalOrder): boolean {
  if (order.status === 'DELIVERED') return order.payment?.status !== 'PAID';
  if (order.status === 'CANCELLED') {
    return !order.refundSettledAt || order.stockReserved
      || !['CANCELLED', 'REFUNDED', 'FAILED'].includes(order.payment?.status ?? '');
  }
  if (order.status === 'REFUNDED') {
    return !order.refundSettledAt || order.stockReserved || order.payment?.status !== 'REFUNDED';
  }
  return true;
}
