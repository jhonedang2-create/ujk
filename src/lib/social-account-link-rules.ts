import { getToken } from 'next-auth/jwt';

type SocialAccount = { provider: 'kakao' | 'naver'; providerAccountId: string };
type AccountLookups = {
  memberExists: (id: string) => Promise<boolean>;
  accountOwner: (account: SocialAccount) => Promise<string | null>;
};

type AuthSecretEnvironment = {
  AUTH_SECRET?: string; NEXTAUTH_SECRET?: string;
  AUTH_SECRET_1?: string; AUTH_SECRET_2?: string; AUTH_SECRET_3?: string;
};

/** Match next-auth/lib/env.js, then @auth/core/lib/utils/env.js (installed v5). */
export function sessionSecretsFromEnvironment(env: AuthSecretEnvironment): string | string[] {
  const primary = env.AUTH_SECRET ?? env.NEXTAUTH_SECRET;
  // NextAuth sets the legacy-compatible primary before core considers rotation.
  if (primary?.length) return primary;
  return [env.AUTH_SECRET_3, env.AUTH_SECRET_2, env.AUTH_SECRET_1, env.AUTH_SECRET]
    .filter((value): value is string => Boolean(value));
}

/**
 * Auth.js links an unrecognized OAuth account to the user in its session cookie.
 * This service has no account-linking flow: an existing member may authenticate
 * only with an account that is already linked to that same member.
 *
 * getToken uses the installed Auth.js cookie names, decryption salt and chunk
 * assembly. Check both standard secure/non-secure variants so a second valid
 * cookie cannot hide an existing member; conflicting members are rejected.
 */
export async function verifySocialAccountLogin(
  requestHeaders: Pick<Headers, 'get'>,
  secret: string | string[],
  account: SocialAccount,
  lookups: AccountLookups,
): Promise<boolean> {
  if (!secret.length || !account.providerAccountId) return false;
  try {
    // The OAuth callback reads session cookies, not Bearer authentication.
    // Strip Authorization so getToken's optional Bearer fallback cannot change
    // which member this check sees compared with Auth.js handleLoginOrRegister.
    const cookieHeaders = new Headers({ cookie: requestHeaders.get('cookie') ?? '' });
    const tokens = await Promise.all([
      getToken({ req: { headers: cookieHeaders }, secret, secureCookie: true }),
      getToken({ req: { headers: cookieHeaders }, secret, secureCookie: false }),
    ]);
    const ids = new Set<string>();
    for (const token of tokens) {
      // Auth.js handleLoginOrRegister calls adapter.getUser(session.sub).
      if (!token || typeof token.sub !== 'string' || !token.sub) continue;
      if (typeof token.uid === 'string' && token.uid !== token.sub) return false;
      ids.add(token.sub);
    }
    if (ids.size === 0) return true;

    const existingIds: string[] = [];
    for (const id of ids) {
      if (await lookups.memberExists(id)) existingIds.push(id);
    }
    // A deleted member's old JWT cannot cause an implicit account link.
    if (existingIds.length === 0) return true;

    const owner = await lookups.accountOwner(account);
    return owner !== null && existingIds.every((id) => id === owner);
  } catch {
    // A failed lookup must never silently permit linking to another account.
    return false;
  }
}
