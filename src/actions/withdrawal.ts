'use server';

import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/rate-limit';
import { withdrawCurrentMember } from '@/lib/withdrawal-service';
import type { WithdrawalResult } from '@/lib/withdrawal-rules';

export async function withdrawAccount(_previous: WithdrawalResult, fd: FormData): Promise<WithdrawalResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, message: '로그인이 필요합니다.', needsLogin: true };
  const limited = rateLimit(`withdrawal:${session.user.id}`, 8, 10 * 60 * 1000);
  if (!limited.ok) return { ok: false, message: '탈퇴 요청이 반복되었습니다. 잠시 후 다시 시도해 주세요.' };
  const result = await withdrawCurrentMember(prisma, session, fd, await headers(), {
    secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? '',
    configuredUrls: [process.env.AUTH_URL, process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_SITE_URL]
      .filter((value): value is string => Boolean(value)),
  });
  if (result.ok) {
    // The server auth callback rejects this deleted user on every subsequent request.
    // Clear the local chat bearer cookie; all linked room keys were rotated in the transaction.
    try {
      (await cookies()).set('ujgim_chat', '', { path: '/', maxAge: 0, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    } catch { /* The completed database deletion must not be reported as a failed withdrawal. */ }
  }
  return result;
}
