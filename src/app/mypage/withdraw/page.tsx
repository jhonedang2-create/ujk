import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { SITE } from '@/lib/site';
import WithdrawalForm from '@/components/WithdrawalForm';
import { hasRecentWithdrawalAuthentication, issueWithdrawalNonce, withdrawalMemberError } from '@/lib/withdrawal-rules';

export const metadata = { title: '회원탈퇴' };
export const dynamic = 'force-dynamic';

export default async function WithdrawalPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/login?callbackUrl=%2Fmypage%2Fwithdraw');
  const member = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, role: true, permissions: true, status: true, provider: true,
      password: true, email: true, loginId: true, point: true,
      accounts: { select: { id: true, provider: true, providerAccountId: true, access_token: true, expires_at: true } },
    },
  });
  const memberError = withdrawalMemberError(member);
  const authenticatedAt = session.user.authenticatedAt ?? 0;
  const recent = hasRecentWithdrawalAuthentication(authenticatedAt);
  const hasPassword = Boolean(member?.password && !member.accounts.length);
  const loginHref = hasPassword ? '/staff/sign-in?callbackUrl=%2Fmypage%2Fwithdraw' : '/login?callbackUrl=%2Fmypage%2Fwithdraw';
  let nonce = '';
  if (!memberError && recent) {
    try { nonce = issueWithdrawalNonce(session.user.id, authenticatedAt, process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? ''); }
    catch { /* Missing server configuration leaves withdrawal disabled. */ }
  }

  return (
    <div className="max-w-3xl space-y-7">
      <div>
        <h1 className="text-xl font-bold">회원탈퇴</h1>
        <p className="mt-2 text-sm leading-7 text-gim-600">탈퇴 전 삭제되는 정보와 보관되는 기록을 확인해 주세요.</p>
      </div>
      <section className="card space-y-5 p-7" aria-labelledby="withdrawal-notice">
        <h2 id="withdrawal-notice" className="font-bold">탈퇴하면 이렇게 처리됩니다</h2>
        <div className="space-y-3 text-sm leading-7 text-gim-600">
          <p><strong className="text-gim-800">삭제되는 정보</strong><br />
            회원 프로필과 마케팅 수신 동의, 저장한 배송지, 장바구니, 찜, 구매후기, 무료 적립금과 적립 내역, 회원 접속 기록, 로그인 연결 정보가 삭제됩니다.
            작성한 후기는 다시 표시되지 않습니다. 별도 보관 파일이 있는 경우 파일 삭제 여부는 고객센터에서 확인할 수 있습니다.
          </p>
          <p><strong className="text-gim-800">보관되는 기록</strong><br />
            주문·결제·배송·취소·환불 기록과 주문 당시의 적립금 사용 금액, 문의·상담·메시지 발송 이력은 회원 계정과의 연결을 제거한 뒤 보관합니다.
            보관 목적과 기간은 <Link href="/policy/privacy" target="_blank" rel="noopener noreferrer" className="underline">개인정보처리방침</Link>을 확인해 주세요.
          </p>
          <p><strong className="text-gim-800">진행 중인 주문</strong><br />
            결제·배송·취소·환불이 끝나지 않았거나 상태 확인이 필요한 주문이 있으면 자동 탈퇴를 진행하지 않습니다.
            <Link href="/mypage/orders" className="ml-1 underline">주문 내역 확인</Link>
          </p>
          <p><strong className="text-gim-800">카카오 연결</strong><br />
            카카오로 가입한 계정은 카카오 연결 해제를 확인한 후 회원 정보를 삭제합니다.
            연결 해제나 삭제 처리가 확인되지 않으면 탈퇴 완료로 안내하지 않습니다.
          </p>
        </div>
        {member && <p className="rounded-lg bg-gim-50 p-4 text-sm">탈퇴 시 소멸되는 무료 적립금: <strong>{member.point.toLocaleString('ko-KR')}원</strong></p>}
      </section>
      {memberError ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-5 text-sm leading-7 text-amber-900">{memberError}</p>
      ) : !recent ? (
        <div className="card space-y-4 p-7">
          <p className="text-sm leading-7">본인 확인을 위해 다시 로그인한 뒤 15분 이내에 탈퇴를 요청해 주세요.</p>
          <Link href={loginHref} className="btn-primary inline-flex">다시 로그인하기</Link>
        </div>
      ) : nonce ? (
        <WithdrawalForm nonce={nonce} hasPassword={hasPassword} hasKakao={Boolean(member?.accounts.some((account) => account.provider === 'kakao'))} />
      ) : (
        <p role="alert" className="rounded-lg bg-amber-50 p-5 text-sm leading-7 text-amber-900">지금은 탈퇴 확인을 시작할 수 없습니다. 잠시 후 다시 시도하거나 고객센터에 문의해 주세요.</p>
      )}
      <p className="text-sm leading-7 text-gim-500">
        탈퇴·개인정보 문의: <a href={`tel:${SITE.tel}`} className="underline">{SITE.tel}</a> ·{' '}
        <a href={`mailto:${SITE.email}`} className="underline">{SITE.email}</a> · <Link href="/contact" className="underline">문의 접수</Link>
      </p>
    </div>
  );
}
