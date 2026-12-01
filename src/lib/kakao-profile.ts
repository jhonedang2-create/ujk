import type { TokenSet } from '@auth/core/types';

/**
 * Only documented property-key sets are requested. Kakao returns nickname and
 * image as one `profile` set when image consent already exists; strip the image
 * before the response reaches Auth.js callbacks or diagnostic logging.
 * https://developers.kakao.com/docs/ko/kakaologin/rest-api#req-user-info
 */
const KAKAO_PROPERTY_KEYS = ['kakao_account.profile', 'kakao_account.email'] as const;

export const KAKAO_USERINFO_URL =
  `https://kapi.kakao.com/v2/user/me?${new URLSearchParams({
    property_keys: JSON.stringify(KAKAO_PROPERTY_KEYS),
  })}`;

export type MinimalKakaoProfile = {
  id: number;
  kakao_account: {
    profile?: { nickname: string };
    email?: string;
    email_needs_agreement?: false;
    is_email_valid?: true;
    is_email_verified?: true;
  };
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function nonEmptyText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim() || undefined;
}

/** Keep the same provider account ID; never use an email or nickname as an ID. */
export function minimizeKakaoProfile(raw: unknown): MinimalKakaoProfile {
  const data = record(raw);
  if (typeof data.id !== 'number' || !Number.isSafeInteger(data.id) || data.id <= 0) {
    // Never attach the provider response to this error (it may contain PII).
    throw new Error('Kakao user information has no valid account ID.');
  }

  const account = record(data.kakao_account);
  const profile = record(account.profile);
  const nickname = account.profile_needs_agreement === true
    || account.profile_nickname_needs_agreement === true
    ? undefined
    : nonEmptyText(profile.nickname);

  // Email is optional. Missing permission, declined consent, or an unverified /
  // invalid email must not block a login identified by the Kakao account ID.
  const email = account.email_needs_agreement === false
    && account.is_email_valid === true
    && account.is_email_verified === true
    ? nonEmptyText(account.email)
    : undefined;

  return {
    id: data.id,
    kakao_account: {
      ...(nickname ? { profile: { nickname } } : {}),
      ...(email ? {
        email,
        email_needs_agreement: false as const,
        is_email_valid: true as const,
        is_email_verified: true as const,
      } : {}),
    },
  };
}

/** The only Kakao values that may be written to the Auth.js User model. */
export function kakaoMemberProfile(raw: unknown) {
  const profile = minimizeKakaoProfile(raw);
  return {
    id: String(profile.id),
    name: profile.kakao_account.profile?.nickname ?? null,
    email: profile.kakao_account.email ?? null,
    image: null,
  };
}

/** This OAuth integration does not use an ID token, which can contain PII. */
export function kakaoAccountTokens(tokens: TokenSet): TokenSet {
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: tokens.expires_at,
    scope: tokens.scope,
    token_type: tokens.token_type,
  };
}

/**
 * Minimize at the HTTP boundary, before Auth.js receives a raw OAuth profile.
 * No additional authorization scope is requested here. Allowed data still
 * depends on the Kakao console settings and the user's existing consent.
 */
export async function requestKakaoProfile(
  accessToken: string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<MinimalKakaoProfile> {
  if (!accessToken) throw new Error('Kakao access token is missing.');

  let response: Response;
  try {
    response = await fetcher(KAKAO_USERINFO_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      },
      cache: 'no-store',
      redirect: 'error',
    });
  } catch {
    // Do not forward a fetch error whose cause could include headers or a body.
    throw new Error('Kakao user information request failed.');
  }

  if (!response.ok) {
    // Status is sufficient for diagnostics; the response body is not logged.
    throw new Error(`Kakao user information request failed (${response.status}).`);
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error('Kakao user information response is not valid JSON.');
  }
  return minimizeKakaoProfile(raw);
}
