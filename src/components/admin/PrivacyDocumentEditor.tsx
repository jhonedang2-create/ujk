'use client';
import { useActionState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { savePrivacyDocument } from '@/actions/privacy-document';
import { PRIVACY_REVIEW_DRAFT, type PrivacyDocument } from '@/lib/privacy-document-rules';
import { COLLECTION_NOTICE_TEXT, SOCIAL_COLLECTION_REVISION } from '@/lib/privacy-collection';
export default function PrivacyDocumentEditor({ draft, published }: { draft: PrivacyDocument | null; published: PrivacyDocument | null }) {
  const [state, action, pending] = useActionState(savePrivacyDocument, { ok: false, message: '' });
  const router = useRouter();
  useEffect(() => { if (state.ok) router.refresh(); }, [state, router]);
  return <form action={action} className="card space-y-5 p-6">
    <input type="hidden" name="expectedRevision" value={draft?.revision ?? 'none'} />
    <header><h2 className="text-lg font-bold">개인정보처리방침 검토·게시</h2><p className="mt-2 text-sm leading-6 text-gim-500">수탁업체·결제사·국외 처리·보유기간은 실제 계약과 설정을 확인해야 합니다. 초안의 [확인 필요] 표시가 남으면 공개할 수 없습니다. 텍스트만 허용하며 HTML은 실행하지 않습니다.</p></header>
    <p className="text-xs text-gim-500">{published ? `운영자 게시본: ${published.effectiveDate}. 아래 편집은 저장·공개하기 전까지 기존 게시본에 영향을 주지 않습니다.` : '아직 이 편집기에서 확정·게시한 방침이 없습니다. 고객 화면의 수집 안내만으로 전체 방침 검토가 완료되는 것은 아닙니다.'}</p>
    <aside className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-7 text-amber-900" aria-label="운영자 확인사항">
      <h3 className="font-bold">게시 전에 확인할 운영 정보</h3>
      <ul className="mt-2 list-disc space-y-2 pl-5">
        <li>카카오 동의화면의 닉네임 필수·이메일 선택·프로필 사진 미사용 설정을 실제 콘솔과 대조하세요. 서버에서 사진 저장을 막는 것과 콘솔의 정보 제공 설정은 별개입니다.</li>
        <li>회원정보·접속 상세기록·최초·최근 접속정보의 보유 및 파기 범위를 각각 확인하세요. 회원 접속 시 일부 오래된 기록을 정리하는 동작을 전체 정보의 90일 자동 삭제로 기재하지 않습니다.</li>
        <li>실제 수탁업체 법인명·업무, 결제사와의 관계, 국외 처리 및 보유기간을 계약·설정과 대조하세요. 탈퇴 요청 이후의 처리도 실제 동작에 맞게 기재합니다.</li>
      </ul>
    </aside>
    <details className="rounded-xl border border-gim-200 p-5">
      <summary className="cursor-pointer text-sm font-semibold">로그인 서비스별 가입·주문 수집항목 보완문안 보기</summary>
      <p className="mt-3 text-xs leading-6 text-gim-500">수집 안내 버전: {SOCIAL_COLLECTION_REVISION}. 기존 초안과 게시본은 자동으로 덮어쓰지 않습니다. 아래 문안을 참고하여 해당 항목을 수정하고, 전체 방침의 보유·위탁·국외 처리 내용을 함께 확인하세요.</p>
      <label className="mt-3 block text-sm font-semibold">수집항목 참고 문안<textarea readOnly rows={12} value={COLLECTION_NOTICE_TEXT} className="input mt-2 font-normal leading-7" /></label>
    </details>
    <label className="block text-sm font-semibold">시행일<input type="date" required name="effectiveDate" className="input mt-2 max-w-xs" defaultValue={draft?.effectiveDate ?? published?.effectiveDate ?? '2026-12-02'} /></label>
    <label className="block text-sm font-semibold">처리방침 본문<textarea name="body" minLength={800} maxLength={30000} rows={20} required defaultValue={draft?.body ?? published?.body ?? PRIVACY_REVIEW_DRAFT} className="input mt-3 font-normal leading-7" /></label>
    <div className="space-y-3 text-sm"><label className="flex items-start gap-3"><input type="checkbox" name="publish" className="mt-1" /><span>저장한 본문을 고객용 개인정보처리방침으로 공개합니다. 체크하지 않으면 내부 초안만 저장합니다.</span></label><label className="flex items-start gap-3"><input type="checkbox" name="acknowledge" className="mt-1" /><span>실제 수집·제공·위탁·국외 처리 내역과 보유기간을 확인했고 필요한 고지·동의 절차를 검토했습니다.</span></label></div>
    {state.message && <p role="status" className={'rounded-lg p-4 text-sm ' + (state.ok ? 'bg-sea-50 text-sea-800' : 'bg-red-50 text-red-800')}>{state.message}</p>}
    <button disabled={pending} className="btn-primary btn-sm">{pending ? '저장 중…' : '방침 저장'}</button>
  </form>;
}
