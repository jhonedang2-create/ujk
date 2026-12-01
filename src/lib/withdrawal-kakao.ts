import type { WithdrawalAccount } from './withdrawal-rules';

export class KakaoUnlinkError extends Error {
  constructor(public readonly needsLogin = false) {
    super('카카오 연결 해제 결과를 확인하지 못했습니다.');
  }
}

/**
 * https://developers.kakao.com/docs/ko/kakaologin/rest-api#unlink
 * A 401, timeout, or an ambiguous response is never treated as confirmed unlink.
 * Fresh login updates Account.access_token; secrets and provider error bodies are never logged.
 */
export async function unlinkKakaoForWithdrawal(
  account: WithdrawalAccount,
  request: typeof fetch = fetch,
  now = Date.now(),
): Promise<void> {
  if (account.provider !== 'kakao' || !account.access_token
    || (account.expires_at !== null && account.expires_at * 1000 <= now + 5_000)) {
    throw new KakaoUnlinkError(true);
  }
  try {
    const response = await request('https://kapi.kakao.com/v1/user/unlink', {
      method: 'POST',
      headers: { Authorization: `Bearer ${account.access_token}`, 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new KakaoUnlinkError(response.status === 401);
    const value: unknown = await response.json();
    if (!value || typeof value !== 'object' || !('id' in value)) throw new KakaoUnlinkError();
    const id = value.id;
    // Avoid rounding a 64-bit response id into a different account number.
    if ((typeof id !== 'string' && (typeof id !== 'number' || !Number.isSafeInteger(id)))
      || String(id) !== account.providerAccountId) throw new KakaoUnlinkError();
  } catch (error) {
    if (error instanceof KakaoUnlinkError) throw error;
    throw new KakaoUnlinkError();
  }
}
