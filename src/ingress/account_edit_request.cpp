// 파일 요약: 계정 수정 요청의 편집 확인값 조회를 domain strict parser에 결속한다.
// 동작 요약: 확인값이 없는 요청과 읽을 수 없는 요청을 구분해 호출자에게 돌려준다.
#include "ingress/account_edit_request.h"

#include <algorithm>
#include <cctype>

#include "domain/strict_json.h"

namespace ingress {

std::optional<std::string> AccountEditExpectedVersion(const std::string& body) {
    const bool blank = std::all_of(body.begin(), body.end(), [](unsigned char ch) {
        return std::isspace(ch) != 0;
    });
    if (blank) return std::nullopt;
    StrictJsonObjectDocument doc;
    if (!ParseStrictJsonObjectDocument(body, &doc, nullptr)) return "";
    if (!doc.Find("editVersion")) return std::nullopt;
    return StrictJsonStringField(doc, "editVersion").value_or("");
}

}  // namespace ingress
