// 파일 용도: VP01 검증 단계의 전환과 종료 조건을 정의한다.
#pragma once
#include <array>
#include <stdexcept>
#include <string>
namespace vp01 {
// 게이트 통과는 한 단계만 진행시킨다. 종료 실패 이후 단계는 NOT_RUN으로 남긴다.
struct PhaseGate {
 std::array<std::string,14> state;unsigned next=1;std::string first_failure;
 PhaseGate(){state.fill("NOT_RUN");}
 void Enter(unsigned phase){if(!first_failure.empty()||phase!=next||phase>14)throw std::runtime_error("phase-order");state[phase-1]="RUNNING";}
 void Pass(unsigned phase){if(!first_failure.empty()||phase!=next||state.at(phase-1)!="RUNNING")throw std::runtime_error("phase-pass-order");state[phase-1]="PASS";++next;}
 void Fail(const std::string& reason){if(first_failure.empty()){first_failure=reason;if(next<=14)state[next-1]="FAIL";}}
 bool Complete()const{return next==15&&first_failure.empty();}
};
}
