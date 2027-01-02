// 파일 요약: 계정 수정 요청이 보낸 편집 확인값을 읽는 경계를 선언한다.
// 동작 요약: 계정 저장소가 domain strict JSON 구현을 직접 참조하지 않도록 결과 문자열만 전달한다.
#pragma once

#include <optional>
#include <string>

namespace ingress {

// 본문이 비었거나 확인값을 보내지 않으면 nullopt를 반환한다.
// 잘못된 JSON이나 문자열이 아닌 확인값은 어떤 저장 버전과도 맞지 않는 빈 문자열로 반환한다.
std::optional<std::string> AccountEditExpectedVersion(const std::string& body);

}  // namespace ingress
