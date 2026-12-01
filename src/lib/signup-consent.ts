import 'server-only';
import { cookies } from 'next/headers';
import { getPrivacyDocuments } from '@/lib/privacy-document';
import { getMerchantPolicy } from '@/lib/merchant-policy';
import { CHECKOUT_TERMS_VERSION } from '@/lib/merchant-policy-rules';
import { BASE_PRIVACY_DOCUMENT_REVISION } from '@/lib/privacy-document-rules';
import { SOCIAL_COLLECTION_REVISION } from '@/lib/privacy-collection';
import {
  issueSignupConsent, verifySignupConsent, SIGNUP_CONSENT_COOKIE,
  SIGNUP_CONSENT_MAX_AGE, type SignupPolicySnapshot, type SocialProvider,
} from './signup-consent-rules';

export async function getSignupPolicySnapshot(): Promise<SignupPolicySnapshot> {
  const [{ published }, merchant] = await Promise.all([getPrivacyDocuments(), getMerchantPolicy()]);
  return {
    termsVersion: `${CHECKOUT_TERMS_VERSION}:${merchant.revision}`,
    privacyVersion: `${published?.revision ?? BASE_PRIVACY_DOCUMENT_REVISION}:${SOCIAL_COLLECTION_REVISION}`,
  };
}

export async function saveSignupConsent(provider: SocialProvider, snapshot: SignupPolicySnapshot) {
  const receipt = await issueSignupConsent(provider, snapshot, process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? '');
  (await cookies()).set(SIGNUP_CONSENT_COOKIE, receipt, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/', maxAge: SIGNUP_CONSENT_MAX_AGE,
  });
}

export async function readSignupConsent(provider?: SocialProvider) {
  const [jar, snapshot] = await Promise.all([cookies(), getSignupPolicySnapshot()]);
  return verifySignupConsent(
    jar.get(SIGNUP_CONSENT_COOKIE)?.value, provider, snapshot,
    process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? '',
  );
}

export async function clearSignupConsent() {
  (await cookies()).set(SIGNUP_CONSENT_COOKIE, '', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0,
  });
}
