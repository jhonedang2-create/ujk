import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { PrismaAdapter } from '@auth/prisma-adapter';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Adapter, AdapterUser } from 'next-auth/adapters';

import { prisma } from '@/lib/prisma';
import { authConfig } from '@/auth.config';
import {
  canAccessAdmin,
  can,
  PERMISSION_LABEL,
  type Permission,
} from '@/lib/permissions';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { readSignupConsent, clearSignupConsent } from '@/lib/signup-consent';
import { refreshMemberSession } from '@/lib/member-session';
import { isSocialAccountLoginAllowed } from '@/lib/social-account-link';

const credentialsSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(8),
});

const consentAdapter: Adapter = {
  ...PrismaAdapter(prisma),
  async createUser(profile) {
    const receipt = await readSignupConsent();
    if (!receipt) throw new Error('회원가입 동의 정보를 확인해 주세요.');
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: profile.name ?? null, email: profile.email ?? null,
          emailVerified: profile.emailVerified ?? null,
          image: receipt.provider === 'kakao' ? null : profile.image ?? null,
          provider: receipt.provider, point: 3000,
          termsAgreedAt: new Date(receipt.acceptedAt), privacyAgreedAt: new Date(receipt.acceptedAt),
          termsVersion: receipt.termsVersion, privacyVersion: receipt.privacyVersion,
        },
      });
      await tx.pointLog.create({ data: { userId: user.id, amount: 3000, balance: 3000, reason: '신규 가입 축하 적립금' } });
      return user as AdapterUser;
    });
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: consentAdapter,
  providers: [
    ...authConfig.providers,
    Credentials({
      name: '직원·관리자 로그인',
      credentials: {
        identifier: { label: '아이디 또는 이메일', type: 'text' },
        password: { label: '비밀번호', type: 'password' },
      },
      async authorize(raw, request) {
        const limited = rateLimit(`login:${clientKey(request.headers)}`, 10, 15 * 60 * 1000);
        if (!limited.ok) return null;
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await prisma.user.findFirst({
          where: {
            OR: [
              { loginId: parsed.data.identifier },
              { email: parsed.data.identifier.toLowerCase() },
            ],
          },
        });
        if (!user?.password) return null;
        if (user.status === 'BANNED') return null;

        const ok = await bcrypt.compare(parsed.data.password, user.password);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,

    async signIn({ user, account }) {
      if (account?.provider === 'kakao' || account?.provider === 'naver') {
        if (!await readSignupConsent(account.provider)) return '/login?error=ConsentRequired';
        if (!await isSocialAccountLoginAllowed(account.provider, account.providerAccountId)) return '/login?error=AccountMismatch';
      }
      if (user.id) {
        const existing = await prisma.user.findUnique({ where: { id: user.id }, select: { status: true } });
        if (existing && !['ACTIVE', 'DORMANT'].includes(existing.status)) return false;
      }
      return true;
    },

    async jwt({ token, user, account }) {
      if (user?.id) {
        const social = account?.provider === 'kakao' || account?.provider === 'naver' ? account.provider : undefined;
        const receipt = social ? await readSignupConsent(social) : null;
        if (social && !receipt) throw new Error('회원가입 동의 정보를 확인해 주세요.');
        // Auth.js signIn events swallow errors and run after JWT encoding.
        // Required writes therefore finish here, before a session can be issued.
        await prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: user.id },
            data: {
              lastLoginAt: new Date(),
              ...(social ? { provider: social } : {}),
              ...(social === 'kakao' ? { image: null } : {}),
              ...(receipt ? {
                termsAgreedAt: new Date(receipt.acceptedAt), privacyAgreedAt: new Date(receipt.acceptedAt),
                termsVersion: receipt.termsVersion, privacyVersion: receipt.privacyVersion,
              } : {}),
            },
          });
          if (social && account) {
            // PrismaAdapter only inserts tokens on the first account link.
            const updated = await tx.account.updateMany({
              where: { userId: user.id, provider: social, providerAccountId: account.providerAccountId },
              data: {
                access_token: account.access_token, refresh_token: account.refresh_token,
                expires_at: account.expires_at, scope: account.scope, token_type: account.token_type,
                ...(social === 'kakao' ? { id_token: null } : {}),
              },
            });
            if (updated.count !== 1) throw new Error('로그인 연결 정보를 확인하지 못했습니다.');
          }
          if (receipt) await tx.siteSetting.upsert({
            where: { key: `member-consent:${user.id}` },
            create: { key: `member-consent:${user.id}`, value: JSON.stringify(receipt) },
            update: { value: JSON.stringify(receipt) },
          });
        });
        if (social) await clearSignupConsent();
        token.uid = user.id;
        token.authenticatedAt = Date.now();
      }
      const current = await refreshMemberSession(token, (id) => prisma.user.findUnique({
        where: { id },
        select: { role: true, name: true, email: true, image: true, status: true, point: true, grade: true, permissions: true, provider: true },
      }));
      if (current && account?.provider === 'kakao') current.picture = null;
      return current;
    },

    // session 콜백은 auth.config.ts 에 정의되어 있습니다.
    // (미들웨어에서도 role 이 필요하므로 공용 설정에 둡니다)
  },
  events: {
    /** Only best-effort work belongs in Auth.js events, whose errors are swallowed. */
    async signIn({ user }) {
      if (user?.id) {
        const { mergeGuestCart } = await import('@/actions/cart');
        await mergeGuestCart(user.id).catch(() => null);
      }
    },

  },
});

/**
 * 서버 컴포넌트/액션에서 관리자 여부 확인.
 * 기존 호출부 호환을 위해 이름은 그대로 두되, 실제로는 '관리자 페이지 접근 가능'을 뜻합니다.
 */
export async function requireAdmin() {
  const session = await auth();
  if (!session?.user || !canAccessAdmin(session.user)) {
    throw new Error('관리자 권한이 필요합니다.');
  }
  return session;
}

/** 특정 기능 권한이 있는지 확인 (없으면 예외) */
export async function requirePermission(perm: Permission) {
  const session = await auth();
  if (!session?.user || !can(session.user, perm)) {
    throw new Error(`이 작업에는 '${PERMISSION_LABEL[perm]}' 권한이 필요합니다.`);
  }
  return session;
}

/** 최고관리자 전용 (직원 계정·API 키 등) */
export async function requireOwner() {
  const session = await auth();
  if (!session?.user || session.user.role !== 'ADMIN') {
    throw new Error('최고관리자만 할 수 있는 작업입니다.');
  }
  return session;
}

export async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error('로그인이 필요합니다.');
  return session;
}
