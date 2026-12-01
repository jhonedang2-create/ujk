import Link from 'next/link';
import PageHero from '@/components/PageHero';
import { SITE } from '@/lib/site';
import { getPrivacyDocuments } from '@/lib/privacy-document';
import { MEMBER_RETENTION_NOTICE } from '@/lib/privacy-collection';
import CollectionNotice from './CollectionNotice';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: '개인정보처리방침',
  description: '대천우정김의 회원가입·주문 개인정보 수집항목, 이용 목적 및 개인정보 처리 안내입니다.',
  alternates: { canonical: '/policy/privacy' },
};

export default async function PrivacyPage() {
  const { published } = await getPrivacyDocuments();

  // Keep the operator's published body and revision intact. Current collection
  // details have their own public URL and version, rather than rewriting it.
  if (published) {
    return (
      <>
        <PageHero title="개인정보처리방침" breadcrumb={[["개인정보처리방침", '/policy/privacy']]} />
        <section className="container-x max-w-4xl py-12 sm:py-16">
          <Link href="/policy/privacy/collection" className="mb-8 block rounded-xl border border-sea-200 bg-sea-50 p-5 text-sm font-semibold leading-7 text-sea-800">로그인 서비스별 회원가입·주문 수집항목 보기 →</Link>
          <p className="mb-6 text-xs text-gim-500">시행일: {published.effectiveDate}</p>
          <article className="whitespace-pre-wrap break-words text-sm leading-8 text-gim-700">{published.body}</article>
        </section>
      </>
    );
  }

  // Only confirmed implementation details are expanded here. Operator-specific
  // processors, transfer arrangements and deletion schedules remain an explicit
  // review task in the editor; no approved document is created in the database.
  return (
    <>
      <PageHero title="개인정보처리방침" breadcrumb={[["개인정보처리방침", '/policy/privacy']]} />
      <section className="container-x max-w-4xl space-y-10 py-12 sm:py-16">
        <p className="text-sm leading-7 text-gim-600">{SITE.name}(이하 회사)는 회원가입, 상품 주문 및 서비스 이용 과정에서 필요한 개인정보를 아래와 같이 처리합니다. 가입 시 제공하는 정보와 주문 시 입력하는 정보는 구분하여 안내합니다.</p>

        <CollectionNotice />

        <div className="space-y-8 text-sm leading-8 text-gim-700">
          <section aria-labelledby="other-collection-heading">
            <h2 id="other-collection-heading" className="mb-3 text-lg font-bold text-gim-900">그 밖의 개인정보 수집·이용</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>회원정보 직접 수정: 이름 또는 닉네임과 선택 입력한 휴대전화번호를 회원정보 관리 및 고객 연락에 사용합니다.</li>
              <li>관리자에 의한 별도 계정 발급: 로그인 아이디, 이름, 선택 등록한 이메일·연락처 및 비밀번호의 해시값을 계정 발급·로그인·관리에 사용합니다. 카카오 계정 비밀번호를 제공받는 것은 아닙니다.</li>
              <li>고객문의: 이름·연락처·문의 제목·내용은 필수, 이메일·회사명은 선택으로 입력받아 상담과 고객 응대에 사용합니다.</li>
              <li>보안·통계: 접속 IP, 접속 시각, 운영체제·브라우저·기기 정보, 쿠키, 서비스 이용 기록을 계정 보안과 장애 대응에 사용합니다. 유입 사이트 도메인, UTM 소스·매체·캠페인, 최초 진입 경로와 주문 배송지역은 자사몰 통계와 서비스 개선에 사용합니다.</li>
            </ul>
            <p className="mt-3">광고성 안내는 별도 선택 동의를 기준으로 운영합니다. 해당 동의를 거부해도 상품을 구매할 수 있습니다.</p>
          </section>

          <section aria-labelledby="privacy-retention-heading">
            <h2 id="privacy-retention-heading" className="mb-3 text-lg font-bold text-gim-900">회원정보 및 거래기록 보유·이용</h2>
            <p>{MEMBER_RETENTION_NOTICE}</p>
            <p className="mt-3">관계 법령에 따라 보존이 필요한 거래기록의 보관기간은 다음과 같습니다.</p>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              <li>계약·청약철회 기록: 5년</li>
              <li>대금결제 및 재화 공급 기록: 5년</li>
              <li>소비자 불만·분쟁 기록: 3년</li>
              <li>표시·광고 기록: 6개월</li>
            </ul>
            <p className="mt-3">개인정보의 열람·삭제 및 보유에 관한 문의는 아래 개인정보보호책임자에게 접수할 수 있습니다. 법령에 따라 보존이 필요한 정보는 요청 처리 시 그 사유를 안내합니다.</p>
          </section>

          <section aria-labelledby="privacy-delivery-heading">
            <h2 id="privacy-delivery-heading" className="mb-3 text-lg font-bold text-gim-900">배송·결제에 필요한 정보 처리</h2>
            <p>배송 처리에는 택배사에 필요한 수령인 정보를, 결제 처리에는 이용자가 선택한 결제 서비스에 필요한 거래정보를 전달합니다. 개인정보 처리에 관한 문의는 아래 연락처로 접수할 수 있습니다.</p>
          </section>

          <section aria-labelledby="privacy-cookies-heading">
            <h2 id="privacy-cookies-heading" className="mb-3 text-lg font-bold text-gim-900">쿠키</h2>
            <p>로그인 유지, 장바구니와 자사몰 유입통계에 쿠키를 사용합니다. 브라우저 설정에서 쿠키를 삭제하거나 차단할 수 있으며, 차단하면 로그인과 장바구니 등 일부 기능이 제한될 수 있습니다. 검색어 전문이나 다른 사이트 방문 이력 전체를 저장하지 않습니다.</p>
          </section>

          <section aria-labelledby="privacy-rights-heading">
            <h2 id="privacy-rights-heading" className="mb-3 text-lg font-bold text-gim-900">이용자의 권리와 문의</h2>
            <p>개인정보 열람·정정·삭제·처리정지, 회원 탈퇴 및 동의 철회를 요청할 수 있습니다. 마이페이지에서 제공하는 기능 또는 고객센터를 이용해 주세요.</p>
            <p className="mt-3">개인정보보호책임자: {SITE.privacyOfficer}<br />전화: <a href={`tel:${SITE.tel}`} className="underline underline-offset-4">{SITE.tel}</a><br />이메일: <a href={`mailto:${SITE.email}`} className="underline underline-offset-4">{SITE.email}</a></p>
            <Link href="/contact" className="mt-4 inline-block font-semibold text-sea-800 underline underline-offset-4">고객센터 문의 접수</Link>
          </section>
          <p className="border-t border-gim-100 pt-6 text-xs text-gim-500">개인정보 처리 안내가 변경되는 경우 웹사이트를 통해 알립니다.</p>
        </div>
      </section>
    </>
  );
}
