'use server';

import { headers } from 'next/headers';
import { signIn } from '@/auth';
import { socialEnabled } from '@/auth.config';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { getSignupPolicySnapshot, saveSignupConsent } from '@/lib/signup-consent';
import { safeReturnPath, signupConsentError } from '@/lib/signup-consent-rules';

export type SocialSignInState = { message: string };

/** Next.js Server Actions enforce same-origin POSTs; the OAuth callback also validates the signed receipt. */
export async function startSocialSignIn(_previous: SocialSignInState, fd: FormData): Promise<SocialSignInState> {
  const provider = fd.get('provider');
  if ((provider !== 'kakao' && provider !== 'naver') || !socialEnabled[provider]) {
    return { message: '현재 이용할 수 없는 로그인 방법입니다.' };
  }
  const limited = rateLimit(`social-start:${clientKey(await headers())}`, 20, 10 * 60 * 1000);
  if (!limited.ok) return { message: '로그인 요청이 많습니다. 잠시 후 다시 시도해 주세요.' };
  try {
    const current = await getSignupPolicySnapshot();
    const error = signupConsentError(fd, current);
    if (error) return { message: error };
    await saveSignupConsent(provider, current);
  } catch {
    return { message: '회원가입 안내를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  // Keep the framework redirect outside the catch block.
  await signIn(provider, { redirectTo: safeReturnPath(String(fd.get('callbackUrl') ?? '/')) });
  return { message: '' };
}
