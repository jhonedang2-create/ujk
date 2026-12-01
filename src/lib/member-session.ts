import type { JWT } from 'next-auth/jwt';

export type SessionMember = {
  role: string; name: string | null; email: string | null; image: string | null;
  status: string; point: number; grade: string; permissions: string; provider: string | null;
};

/** Every server-side session check revalidates the member. Deleted accounts cannot reuse a cached JWT. */
export async function refreshMemberSession(
  token: JWT,
  loadMember: (id: string) => Promise<SessionMember | null>,
): Promise<JWT | null> {
  if (typeof token.uid !== 'string' || !token.uid) return null;
  try {
    const member = await loadMember(token.uid);
    if (!member || !['ACTIVE', 'DORMANT'].includes(member.status)) return null;
    return {
      ...token,
      role: member.role, name: member.name, email: member.email,
      picture: member.provider === 'kakao' ? null : member.image,
      point: member.point, grade: member.grade, permissions: member.permissions,
      status: member.status, checkedAt: Date.now(),
    };
  } catch {
    // A database failure must not revive a deleted/banned account or retain stale privileges.
    return null;
  }
}
