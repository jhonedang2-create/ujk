import {
  KAKAO_COLLECTION_ITEMS,
  KAKAO_COLLECTION_NOTES,
  MEMBER_RETENTION_NOTICE,
  NAVER_COLLECTION_NOTES,
  ORDER_COLLECTION_ITEMS,
  ORDER_COLLECTION_NOTES,
  SOCIAL_REQUIRED_CONSENT_NOTICE,
  type PrivacyCollectionItem,
} from '@/lib/privacy-collection';

function CollectionTable({ items, caption }: { items: readonly PrivacyCollectionItem[]; caption: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-gim-200">
      <table className="w-full table-fixed text-left text-sm leading-6">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-gim-50 text-xs text-gim-600">
          <tr>
            <th scope="col" className="w-14 px-2 py-3 sm:w-20 sm:px-4">구분</th>
            <th scope="col" className="w-2/5 px-2 py-3 sm:px-4">수집 항목</th>
            <th scope="col" className="px-2 py-3 sm:px-4">이용 목적</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gim-100">
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="px-2 py-4 font-semibold text-sea-800 sm:px-4">{item.requirement}</td>
              <th scope="row" className="break-words px-2 py-4 font-medium text-gim-900 sm:px-4">{item.items}</th>
              <td className="break-words px-2 py-4 text-gim-600 sm:px-4">{item.purpose}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SocialCollectionTerms() {
  return (
    <dl className="mt-4 space-y-4 rounded-xl border border-gim-200 p-5 text-sm leading-7">
      <div>
        <dt className="font-semibold text-gim-900">보유·이용 기간</dt>
        <dd className="mt-1 text-gim-600">{MEMBER_RETENTION_NOTICE}</dd>
      </div>
      <div>
        <dt className="font-semibold text-gim-900">동의 거부권 및 거부 시 안내</dt>
        <dd className="mt-1 text-gim-600">{SOCIAL_REQUIRED_CONSENT_NOTICE}</dd>
      </div>
    </dl>
  );
}

/** Server-rendered disclosure, also available without a member session. */
export default function CollectionNotice() {
  return (
    <div className="space-y-10">
      <section id="kakao" aria-labelledby="kakao-collection-heading" className="scroll-mt-24">
        <div className="mb-5">
          <h2 id="kakao-collection-heading" className="text-lg font-bold text-gim-900">카카오 회원가입·로그인</h2>
          <p className="mt-2 text-sm leading-7 text-gim-600">카카오 동의화면에서 제공에 동의한 정보만 전달받습니다. 주문에 필요한 연락처와 주소는 가입 시 요구하지 않습니다.</p>
        </div>
        <CollectionTable items={KAKAO_COLLECTION_ITEMS} caption="카카오 회원가입·로그인 수집항목 및 이용 목적" />
        <SocialCollectionTerms />
        <ul className="mt-4 space-y-2 rounded-xl bg-sea-50 p-5 text-sm leading-7 text-gim-700">
          {KAKAO_COLLECTION_NOTES.map((note) => <li key={note}>{note}</li>)}
        </ul>
      </section>

      <section id="naver" aria-labelledby="naver-collection-heading" className="scroll-mt-24">
        <h2 id="naver-collection-heading" className="text-lg font-bold text-gim-900">네이버 회원가입·로그인</h2>
        <div className="mt-4 space-y-3 rounded-xl border border-gim-200 p-5 text-sm leading-7 text-gim-600">
          {NAVER_COLLECTION_NOTES.map((note) => <p key={note}>{note}</p>)}
        </div>
        <SocialCollectionTerms />
      </section>

      <section id="order" aria-labelledby="order-collection-heading" className="scroll-mt-24">
        <div className="mb-5">
          <h2 id="order-collection-heading" className="text-lg font-bold text-gim-900">상품 주문·배송</h2>
          <p className="mt-2 text-sm leading-7 text-gim-600">회원과 비회원 모두 주문서에서 필요한 정보를 입력합니다. 회원은 기존에 저장한 정보를 확인하여 사용할 수 있습니다.</p>
        </div>
        <CollectionTable items={ORDER_COLLECTION_ITEMS} caption="회원·비회원 주문 수집항목 및 이용 목적" />
        <ul className="mt-4 space-y-2 text-sm leading-7 text-gim-600">
          {ORDER_COLLECTION_NOTES.map((note) => <li key={note}>{note}</li>)}
        </ul>
      </section>
    </div>
  );
}
