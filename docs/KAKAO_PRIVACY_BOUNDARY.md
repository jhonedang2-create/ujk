# 카카오 로그인 개인정보 범위

## 코드의 기본 동작

- 회원 식별에는 기존과 동일한 카카오 회원번호를 사용한다. 닉네임은 회원 표시 이름으로만 매핑하며, 카카오계정의 실명으로 대체하지 않는다.
- 선택 이메일은 카카오 응답에서 `email_needs_agreement=false`, `is_email_valid=true`, `is_email_verified=true`가 모두 확인된 경우에만 매핑한다. 이메일이 없거나 조건을 충족하지 않아도 회원번호로 가입·로그인을 진행할 수 있다.
- 프로필 사진은 `User.image`에 새로 저장하지 않는다. 실명, 전화번호, 성별, 연령대, 생일, 출생 연도, CI, 배송정보와 레거시 `properties`는 회원 프로필로 전달하지 않는다.
- 사용자정보 API에는 문서화된 `property_keys=["kakao_account.profile","kakao_account.email"]`만 지정한다. HTTP 응답은 즉시 허용 필드로 축소한 뒤 Auth.js에 전달하고, 회원 프로필 변환 단계에서도 다시 허용 필드만 선택한다.
- API 원문·토큰·응답 본문을 오류 메시지나 오류 원인(`cause`)으로 전달하지 않는다. 사용자정보 응답은 캐시하지 않고 리다이렉트를 따라가지 않는다.
- 이 연동은 OAuth 방식이며 ID 토큰을 회원 식별에 사용하지 않는다. 콘솔의 OpenID Connect 설정으로 `id_token`이 추가 반환되더라도 신규 Account 저장에서는 제외한다. 연결 관리에 필요한 접근·갱신 토큰, 만료 시각, 권한 범위, 토큰 종류만 유지한다.

## 권한·환경설정

기존 `AUTH_KAKAO_ID`, `AUTH_KAKAO_SECRET`을 그대로 사용한다. 이번 변경에 새 환경변수는 없다. 인가 요청의 `scope`를 추가하거나 이메일 추가 동의를 강제하지 않는다. 실제 카카오 콘솔의 승인 여부를 코드가 알 수 없으므로, 승인되지 않은 `account_email`을 요청해 기존 로그인이 중단되는 일을 피하기 위한 설정이다.

`property_keys`는 사용자정보의 조회 범위를 제한하는 파라미터이며, 콘솔의 동의항목 설정을 변경하거나 새로운 동의를 얻는 기능은 아니다. 콘솔에서 과도한 동의항목을 켜 두었다면 코드 변경 후에도 동의 화면에는 그 항목이 나타날 수 있다.

공식 문서는 `kakao_account.profile`을 닉네임과 이미지가 함께 반환될 수 있는 묶음으로 정의한다. `kakao_account.profile.nickname`만 조회하는 경로는 공식 지원을 확인하지 못해 사용하지 않는다. 따라서 기존 사진 동의가 남아 있으면 사진 URL이 서버의 API 응답까지 도착할 수 있지만, Auth.js·회원 저장에 전달하기 전에 제거한다. 수집 자체를 닉네임으로 제한하려면 카카오 콘솔에서 별도 닉네임 항목을 사용하고 사진 항목을 미사용으로 설정해야 한다. 구형 통합 프로필 권한을 쓰는 앱은 분리 권한 전환 가능 여부도 확인한다.

재심사 신청과 공개 개인정보처리방침도 이 범위에 맞춰야 한다. 실제 콘솔 변경, 심사 제출 및 과거에 저장된 데이터의 운영 정리는 이 helper가 수행하지 않는다.

## 검증

```sh
node --import tsx --test tests/kakao-profile.test.ts
```

검증 범위는 API 요청 키 제한, 응답의 불필요 필드 제거, 미동의·미제공·유효하지 않은 이메일로 인한 로그인 차단 방지, 실명 및 레거시 값으로의 대체 방지, 회원번호 검증, 불필요한 ID 토큰 저장 방지, 오류 본문 유출 방지, 실제 Auth.js 인가 URL에 이메일 권한을 새로 넣지 않는 동작이다. 실제 카카오 계정 로그인과 운영 콘솔 권한 상태는 자동 테스트로 확인하지 않는다.

## 공식 근거

- [카카오 사용자정보 가져오기 및 PropertyKeys](https://developers.kakao.com/docs/ko/kakaologin/rest-api#req-user-info)
- [카카오 로그인 활용: 동의항목](https://developers.kakao.com/docs/ko/kakaologin/utilize)
- [Auth.js Kakao provider](https://github.com/nextauthjs/next-auth/blob/%40auth%2Fcore%400.41.3/packages/core/src/providers/kakao.ts)
