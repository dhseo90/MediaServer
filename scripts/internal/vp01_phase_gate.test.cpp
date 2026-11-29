// 파일 용도: 게이트 성공·실패에 따른 VP01 단계 전환을 검사한다.
#include "vp01_phase_gate.h"
#include <iostream>
int main(){vp01::PhaseGate g;for(unsigned i=1;i<15;++i){g.Enter(i);g.Pass(i);}if(!g.Complete())return 1;vp01::PhaseGate bad;bad.Enter(1);bad.Fail("first");bad.Fail("second");if(bad.first_failure!="first"||bad.state[1]!="NOT_RUN")return 2;bool caught=false;try{bad.Pass(1);}catch(...){caught=true;}if(!caught)return 3;vp01::PhaseGate order;caught=false;try{order.Enter(2);}catch(...){caught=true;}if(!caught)return 4;std::cout<<"PASS phase order, first failure, terminal NOT_RUN, completion\n";}
