'use client';

import Link from 'next/link';
import { useId } from 'react';
import type { SignupPolicySnapshot } from '@/lib/signup-consent-rules';

export default function SocialConsentFields({
  snapshot, kakao, naver, terms, privacy, onTermsChange, onPrivacyChange,
}: {
  snapshot: SignupPolicySnapshot; kakao: boolean; naver: boolean; terms: boolean; privacy: boolean;
  onTermsChange: (checked: boolean) => void; onPrivacyChange: (checked: boolean) => void;
}) {
  const id = useId();
  const collectionHref = kakao && naver
    ? '/policy/privacy/collection'
    : kakao ? '/policy/privacy/collection#kakao' : '/policy/privacy/collection#naver';
  return (
    <div className="mb-6 space-y-4">
      <input type="hidden" name="termsVersion" value={snapshot.termsVersion} />
      <input type="hidden" name="privacyVersion" value={snapshot.privacyVersion} />
      {kakao && (
        <div className="rounded-xl border border-gim-200 p-4 text-xs leading-6 text-gim-600">
          <p className="font-semibold text-gim-800">카카오 회원가입 정보</p>
          <p>필수: 카카오 회원번호·닉네임 · 선택: 이메일</p>
          <p>이름·연락처·배송지는 상품을 주문할 때 직접 입력합니다.</p>
          <Link href="/policy/privacy/collection#kakao" target="_blank" rel="noopener noreferrer" className="font-medium text-sea-700 underline">카카오 수집 항목과 이용 목적 보기<span className="sr-only"> (새 창)</span></Link>
        </div>
      )}
      {naver && (
        <div className="rounded-xl border border-gim-200 p-4 text-xs leading-6 text-gim-600">
          <p className="font-semibold text-gim-800">네이버 회원가입 정보</p>
          <p>네이버 회원번호와 제공에 동의한 닉네임·이메일·프로필 이미지가 회원정보에 반영됩니다.</p>
          <p>항목별 필수·선택 및 제공 범위는 네이버 동의화면에서 확인해 주세요.</p>
          <Link href="/policy/privacy/collection#naver" target="_blank" rel="noopener noreferrer" className="font-medium text-sea-700 underline">네이버 수집 항목과 이용 목적 보기<span className="sr-only"> (새 창)</span></Link>
        </div>
      )}
      <fieldset className="space-y-3 rounded-xl bg-gim-50 p-4 text-xs leading-6 text-gim-700">
        <legend className="sr-only">회원가입 필수 동의</legend>
        <div className="flex items-start gap-3">
          <input id={`${id}-terms`} type="checkbox" name="agreeTerms" value="yes" checked={terms} required onChange={(e) => onTermsChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-sea-700" />
          <div className="min-w-0">
            <label htmlFor={`${id}-terms`} className="cursor-pointer">(필수) 이용약관에 동의합니다.</label>
            <p><Link href="/policy/terms" target="_blank" rel="noopener noreferrer" className="underline">이용약관 보기<span className="sr-only"> (새 창)</span></Link></p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <input id={`${id}-privacy`} type="checkbox" name="agreePrivacy" value="yes" checked={privacy} required onChange={(e) => onPrivacyChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-sea-700" />
          <div className="min-w-0">
            <label htmlFor={`${id}-privacy`} className="cursor-pointer">(필수) 선택한 로그인 서비스의 회원가입 개인정보 수집·이용 안내에 동의합니다.</label>
            <p><Link href={collectionHref} target="_blank" rel="noopener noreferrer" className="underline">회원가입 개인정보 수집·이용 안내 보기<span className="sr-only"> (새 창)</span></Link></p>
          </div>
        </div>
        <p className="text-[11px] text-gim-500">마케팅 수신은 마이페이지에서 별도로 선택합니다. <Link href="/policy/privacy" target="_blank" rel="noopener noreferrer" className="underline">개인정보처리방침 전체 보기</Link></p>
      </fieldset>
    </div>
  );
}
