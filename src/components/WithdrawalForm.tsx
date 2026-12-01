'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import { withdrawAccount } from '@/actions/withdrawal';
import type { WithdrawalResult } from '@/lib/withdrawal-rules';

const initial: WithdrawalResult = { ok: false, message: '' };

export default function WithdrawalForm({ nonce, hasPassword, hasKakao }: { nonce: string; hasPassword: boolean; hasKakao: boolean }) {
  const [state, action, pending] = useActionState(withdrawAccount, initial);
  const [confirmation, setConfirmation] = useState('');
  const [agreeDeletion, setAgreeDeletion] = useState(false);
  const [agreeRetention, setAgreeRetention] = useState(false);
  const loginHref = hasPassword ? '/staff/sign-in?callbackUrl=%2Fmypage%2Fwithdraw' : '/login?callbackUrl=%2Fmypage%2Fwithdraw';

  useEffect(() => {
    if (state.ok) {
      // Server-side account removal has already invalidated the session, even if cookie cleanup fails.
      void signOut({ redirect: false }).catch(() => undefined);
    }
  }, [state.ok]);

  if (state.ok) {
    return (
      <div className="card space-y-4 p-7" role="status">
        <h2 className="text-lg font-bold">회원탈퇴가 완료되었습니다</h2>
        <p className="text-sm leading-7 text-gim-600">{state.message}</p>
        <Link href="/" className="btn-primary inline-flex">홈으로 이동</Link>
      </div>
    );
  }

  const confirmed = confirmation === '회원탈퇴' && agreeDeletion && agreeRetention;
  return (
    <form action={action} className="card space-y-6 p-7">
      <input type="hidden" name="nonce" value={nonce} />
      <fieldset disabled={pending} className="space-y-5">
        <legend className="mb-4 font-bold">탈퇴 의사 확인</legend>
        <label className="flex items-start gap-3 text-sm leading-6 text-gim-700">
          <input type="checkbox" name="agreeDeletion" value="yes" required checked={agreeDeletion}
            onChange={(event) => setAgreeDeletion(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-sea-700" />
          <span>회원 정보, 등록 배송지, 장바구니, 찜, 구매후기, 무료 적립금과 적립 내역이 삭제되며 복구할 수 없음을 확인했습니다.</span>
        </label>
        <label className="flex items-start gap-3 text-sm leading-6 text-gim-700">
          <input type="checkbox" name="agreeRetention" value="yes" required checked={agreeRetention}
            onChange={(event) => setAgreeRetention(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-sea-700" />
          <span>주문·결제·배송·문의·상담·발송 이력은 회원 연결을 제거한 뒤 개인정보처리방침에 따라 보관됨을 확인했습니다.{hasKakao ? ' 카카오 로그인 연결도 해제됩니다.' : ''}</span>
        </label>
        {hasPassword && (
          <div>
            <label htmlFor="withdrawal-password" className="label">현재 비밀번호</label>
            <input id="withdrawal-password" type="password" name="currentPassword" autoComplete="current-password" required maxLength={256} className="input" />
          </div>
        )}
        <div>
          <label htmlFor="withdrawal-confirmation" className="label">확인을 위해 <strong>회원탈퇴</strong>를 입력해 주세요</label>
          <input id="withdrawal-confirmation" name="confirmation" value={confirmation} required maxLength={20} autoComplete="off"
            onChange={(event) => setConfirmation(event.target.value)} className="input" aria-describedby="withdrawal-submit-note" />
        </div>
      </fieldset>
      <p id="withdrawal-submit-note" className="text-xs leading-6 text-gim-500">
        버튼을 누르면 되돌릴 수 없는 삭제를 진행합니다. 진행 중인 주문이나 처리 오류가 있으면 탈퇴 완료로 표시하지 않습니다.
      </p>
      {state.message && (
        <div role="alert" className="space-y-3 rounded-lg bg-red-50 p-4 text-sm leading-6 text-red-800">
          <p>{state.message}</p>
          {state.needsLogin && <Link href={loginHref} className="inline-block font-semibold underline">다시 로그인하기</Link>}
          {state.needsRefresh && <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">페이지 새로고침</button>}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending || !confirmed}
          className="rounded-lg bg-red-700 px-6 py-3 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? '탈퇴 처리 중…' : '회원탈퇴 확정'}
        </button>
        <Link href="/mypage" className="btn-outline">돌아가기</Link>
      </div>
    </form>
  );
}
