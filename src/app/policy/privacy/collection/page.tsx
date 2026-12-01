import Link from 'next/link';
import PageHero from '@/components/PageHero';
import { SOCIAL_COLLECTION_REVISION } from '@/lib/privacy-collection';
import CollectionNotice from '../CollectionNotice';

export const metadata = {
  title: '소셜 회원가입·주문 개인정보 안내',
  description: '카카오·네이버 회원가입과 상품 주문에서 제공하는 개인정보 및 이용 목적을 로그인 서비스별로 안내합니다.',
  alternates: { canonical: '/policy/privacy/collection' },
};

export default function PrivacyCollectionPage() {
  return (
    <>
      <PageHero title="가입·주문 개인정보 안내" breadcrumb={[
        ['개인정보처리방침', '/policy/privacy'],
        ['가입·주문 수집 안내', '/policy/privacy/collection'],
      ]} />
      <section className="container-x max-w-4xl py-12 sm:py-16">
        <p className="mb-5 text-sm leading-7 text-gim-600">소셜 회원가입 정보는 선택한 로그인 서비스에 따라 다릅니다. 로그인 화면에 표시된 서비스의 수집항목·목적, 보유·이용 기간과 동의 거부 시 안내를 확인해 주세요. 상품 주문 시 입력하는 정보도 따로 안내합니다. 그 밖의 개인정보 처리와 이용자 권리는 <Link href="/policy/privacy" className="font-semibold text-sea-800 underline underline-offset-4">개인정보처리방침</Link>에서 확인할 수 있습니다.</p>
        <nav aria-label="개인정보 수집 안내 항목" className="mb-8 flex flex-wrap gap-3 text-sm">
          <a href="#kakao" className="btn-outline btn-sm">카카오 가입</a>
          <a href="#naver" className="btn-outline btn-sm">네이버 가입</a>
          <a href="#order" className="btn-outline btn-sm">상품 주문</a>
        </nav>
        <CollectionNotice />
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-gim-100 pt-6">
          <Link href="/policy/privacy" className="btn-outline btn-sm">개인정보처리방침 전체 보기</Link>
          <p className="text-xs text-gim-500">수집 안내 버전: {SOCIAL_COLLECTION_REVISION}</p>
        </div>
      </section>
    </>
  );
}
