import 'server-only';
import { headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { sessionSecretsFromEnvironment, verifySocialAccountLogin } from './social-account-link-rules';

export async function isSocialAccountLoginAllowed(
  provider: 'kakao' | 'naver',
  providerAccountId: string,
): Promise<boolean> {
  return verifySocialAccountLogin(
    await headers(),
    sessionSecretsFromEnvironment({
      AUTH_SECRET: process.env.AUTH_SECRET,
      NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
      AUTH_SECRET_1: process.env.AUTH_SECRET_1,
      AUTH_SECRET_2: process.env.AUTH_SECRET_2,
      AUTH_SECRET_3: process.env.AUTH_SECRET_3,
    }),
    { provider, providerAccountId },
    {
      async memberExists(id) {
        return Boolean(await prisma.user.findUnique({ where: { id }, select: { id: true } }));
      },
      async accountOwner(account) {
        const existing = await prisma.account.findUnique({
          where: { provider_providerAccountId: account },
          select: { userId: true },
        });
        return existing?.userId ?? null;
      },
    },
  );
}
