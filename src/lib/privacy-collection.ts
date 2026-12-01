/**
 * The customer-facing Kakao notice and the editable operator draft share these
 * facts. Change the revision whenever the social collection notice changes.
 * This notice does not certify operator contracts or replace a published policy.
 */
export const SOCIAL_COLLECTION_REVISION = 'social-collection-2026-12-02-v2';

export const MEMBER_RETENTION_NOTICE = '회원가입·로그인에 필요한 회원정보는 회원탈퇴 시까지 보유·이용하며, 탈퇴가 완료되면 삭제합니다. 다만 거래·상담 등 관계 법령에 따라 보존이 필요한 기록은 회원정보와 구분하여 해당 법정 보관기간 동안 보관합니다.';

export const SOCIAL_REQUIRED_CONSENT_NOTICE = '회원가입·로그인을 위한 필수 개인정보 수집·이용에 동의하지 않을 권리가 있습니다. 동의하지 않으면 해당 소셜 서비스를 통한 회원가입·로그인을 진행할 수 없습니다.';

export type PrivacyCollectionItem = {
  id: string;
  requirement: '필수' | '선택';
  items: string;
  purpose: string;
};

export const KAKAO_COLLECTION_ITEMS: readonly PrivacyCollectionItem[] = [
  {
    id: 'kakao-member',
    requirement: '필수',
    items: '카카오 회원번호(앱별 계정 식별정보), 닉네임',
    purpose: '회원 식별, 카카오 계정과 쇼핑몰 회원계정 연결, 회원가입·로그인 처리, 회원명 표시 및 계정 관리',
  },
  {
    id: 'kakao-email',
    requirement: '선택',
    items: '이메일 주소',
    purpose: '회원 계정 정보 표시·관리, 주문서 이메일 자동입력 및 주문 시 결제 처리',
  },
];

export const ORDER_COLLECTION_ITEMS: readonly PrivacyCollectionItem[] = [
  {
    id: 'order-contact',
    requirement: '필수',
    items: '주문자 이름·연락처, 수령인 이름·연락처',
    purpose: '구매자·수령인 확인, 주문 처리, 주문·배송 관련 연락 및 고객 응대',
  },
  {
    id: 'order-address',
    requirement: '필수',
    items: '배송지 우편번호·기본주소',
    purpose: '상품 배송 및 배송지역 확인',
  },
  {
    id: 'order-email',
    requirement: '선택',
    items: '주문자 이메일 주소',
    purpose: '주문 관련 고객 응대 및 해당 주문의 결제 처리',
  },
  {
    id: 'order-delivery-detail',
    requirement: '선택',
    items: '배송지 상세주소, 배송메모',
    purpose: '정확한 배송 및 이용자가 요청한 배송사항 확인',
  },
  {
    id: 'order-bank-name',
    requirement: '선택',
    items: '입금자명(무통장입금 주문 시)',
    purpose: '주문과 입금내역 대조 및 입금 확인',
  },
];

export const KAKAO_COLLECTION_NOTES = [
  '카카오 이메일 주소는 선택항목입니다. 제공에 동의하지 않아도 카카오 회원가입·로그인과 상품 구매를 정상적으로 이용할 수 있습니다.',
  '카카오 계정 비밀번호는 쇼핑몰에 제공되거나 저장되지 않습니다. 카카오 프로필 사진을 회원정보로 새로 저장하거나 로그인에 이용하지 않습니다.',
  '실명·전화번호·성별·연령대·생일·출생연도·연계정보(CI)·배송지 항목은 카카오에 요청하지 않습니다.',
  '주문에 필요한 이름·연락처·배송지는 카카오 로그인 동의항목과 구분하여 주문서에서 직접 받습니다.',
] as const;

// Naver uses Auth.js's default mapping: response.id / nickname / email /
// profile_image. Its console consent settings are separate from Kakao's.
export const NAVER_COLLECTION_NOTES = [
  '네이버로 가입·로그인하는 경우 네이버 회원번호로 계정을 식별하고, 동의화면에서 제공을 허용한 닉네임·이메일·프로필 이미지가 회원정보에 반영됩니다.',
  '닉네임은 회원명 표시와 계정 관리에, 이메일은 회원 계정 정보 표시·관리 및 주문서 자동입력과 결제 처리에 사용합니다. 프로필 이미지는 네이버가 제공한 경우 회원정보에 저장합니다.',
  '항목별 제공 범위와 필수·선택 구분은 네이버 동의화면에서 확인할 수 있습니다. 해당 화면에서 안내하는 내용을 확인한 뒤 동의 여부를 선택해 주세요.',
  '네이버 계정 비밀번호는 쇼핑몰에 제공되거나 저장되지 않습니다. 주문에 필요한 연락처와 배송지는 주문서에서 직접 입력합니다.',
] as const;

export const ORDER_COLLECTION_NOTES = [
  '회원과 비회원에게 같은 주문 필수항목을 적용합니다. 필수항목을 제공하지 않으면 주문을 접수할 수 없으며, 선택항목을 입력하지 않아도 주문할 수 있습니다.',
  '회원 연락처가 비어 있으면 주문이 정상 접수된 후 주문자 연락처를 회원정보에도 저장합니다. 이후 주문서 입력 편의와 주문·배송 관련 연락에 사용합니다. 비회원 주문으로 회원계정을 생성하지 않습니다.',
  '무통장입금 주문에서 입금자명을 입력하지 않으면 주문자 이름을 입금자명으로 사용합니다.',
] as const;

function collectionLines(items: readonly PrivacyCollectionItem[]) {
  return items.map((item) => `- ${item.requirement}: ${item.items}\n  목적: ${item.purpose}`).join('\n');
}

export const KAKAO_COLLECTION_NOTICE_TEXT = [
  '카카오 회원가입·로그인 시 수집·이용',
  collectionLines(KAKAO_COLLECTION_ITEMS),
  `보유·이용 기간: ${MEMBER_RETENTION_NOTICE}`,
  `동의 거부권 및 거부 시 안내: ${SOCIAL_REQUIRED_CONSENT_NOTICE}`,
  ...KAKAO_COLLECTION_NOTES,
].join('\n');

export const NAVER_COLLECTION_NOTICE_TEXT = [
  '네이버 회원가입·로그인 시 수집·이용',
  ...NAVER_COLLECTION_NOTES,
  `보유·이용 기간: ${MEMBER_RETENTION_NOTICE}`,
  `동의 거부권 및 거부 시 안내: ${SOCIAL_REQUIRED_CONSENT_NOTICE}`,
].join('\n');

export const SOCIAL_COLLECTION_NOTICE_TEXT = `${KAKAO_COLLECTION_NOTICE_TEXT}\n\n${NAVER_COLLECTION_NOTICE_TEXT}`;

export const ORDER_COLLECTION_NOTICE_TEXT = [
  '상품 주문 시 수집·이용',
  collectionLines(ORDER_COLLECTION_ITEMS),
  ...ORDER_COLLECTION_NOTES,
].join('\n');

export const COLLECTION_NOTICE_TEXT = `${SOCIAL_COLLECTION_NOTICE_TEXT}\n\n${ORDER_COLLECTION_NOTICE_TEXT}`;
