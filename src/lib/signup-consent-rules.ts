import { decode, encode } from 'next-auth/jwt';
import { z } from 'zod';

export const SIGNUP_CONSENT_COOKIE = 'ujk.signup-consent';
export const SIGNUP_CONSENT_MAX_AGE = 10 * 60;
const CONSENT_SALT = 'ujk-signup-consent-v1';

export type SocialProvider = 'kakao' | 'naver';
export type SignupPolicySnapshot = { termsVersion: string; privacyVersion: string };

const receiptSchema = z.object({
  purpose: z.literal('signup-consent'),
  version: z.literal(1),
  provider: z.enum(['kakao', 'naver']),
  termsVersion: z.string().min(1).max(256),
  privacyVersion: z.string().min(1).max(256),
  acceptedAt: z.number().int().positive(),
});
export type SignupConsentReceipt = z.infer<typeof receiptSchema>;

/** Only an explicit agreement to the version actually shown can start OAuth. */
export function signupConsentError(fd: FormData, current: SignupPolicySnapshot): string | null {
  if (fd.get('agreeTerms') !== 'yes' || fd.get('agreePrivacy') !== 'yes') {
    return '이용약관과 개인정보 수집·이용 안내를 확인하고 각각 동의해 주세요.';
  }
  if (fd.get('termsVersion') !== current.termsVersion || fd.get('privacyVersion') !== current.privacyVersion) {
    return '안내 내용이 변경되었습니다. 페이지를 새로고침하고 다시 확인해 주세요.';
  }
  return null;
}

/** Keep return destinations on this site, including protocol-relative and backslash cases. */
export function safeReturnPath(raw: string): string {
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(raw)) return '/';
  try {
    const url = new URL(raw, 'https://return.invalid');
    return url.origin === 'https://return.invalid' ? `${url.pathname}${url.search}` : '/';
  } catch { return '/'; }
}

export async function issueSignupConsent(
  provider: SocialProvider,
  snapshot: SignupPolicySnapshot,
  secret: string,
  acceptedAt = Date.now(),
): Promise<string> {
  if (!secret) throw new Error('회원가입 동의 암호화 설정이 필요합니다.');
  const receipt = receiptSchema.parse({ purpose: 'signup-consent', version: 1, provider, ...snapshot, acceptedAt });
  return encode({ token: receipt, secret, salt: CONSENT_SALT, maxAge: SIGNUP_CONSENT_MAX_AGE });
}

export async function verifySignupConsent(
  raw: string | undefined,
  provider: SocialProvider | undefined,
  current: SignupPolicySnapshot,
  secret: string,
  now = Date.now(),
): Promise<SignupConsentReceipt | null> {
  if (!raw || raw.length > 4000 || !secret) return null;
  try {
    const parsed = receiptSchema.safeParse(await decode({ token: raw, secret, salt: CONSENT_SALT }));
    if (!parsed.success) return null;
    const value = parsed.data;
    if ((provider && value.provider !== provider)
      || value.termsVersion !== current.termsVersion
      || value.privacyVersion !== current.privacyVersion
      || value.acceptedAt > now + 5_000
      || now - value.acceptedAt > SIGNUP_CONSENT_MAX_AGE * 1000) return null;
    return value;
  } catch { return null; }
}
