// 파일 용도: R07의 실제 할당과 바이트 예약 경계를 검사한다.
#define main inherited_budget_main
#include "packet_byte_budget.test.cpp"
#undef main
#include "media_types.h"
void actualZero(){Budget b(0,9);core::PacketBudgetAllocator<unsigned char> a(b);const auto old=hook::liveAllocations.load();a.deallocate(nullptr,0);check(hook::liveAllocations==old&&b.Inspect().live==0,"null zero changed ownership");auto* p=a.allocate(0);check(p&&hook::liveAllocations==old+1&&b.Inspect().live==1,"nonnull zero storage missing");check(!b.Close().drained(),"close lost zero allocation");a.deallocate(p,0);check(hook::liveAllocations==old,"nonnull zero storage leaked");empty(b);}
void packetOwners(){Budget a(64,1),b(64,2);media::PacketAllocation x{media::PacketAllocator<unsigned char>(a),{}},y{media::PacketAllocator<unsigned char>(b),{}};
 {auto p=media::MakePacket(x),q=media::MakePacket(y);q.payload.assign(8,42);p=q;check(a.Inspect().used==0&&b.Inspect().used==16,"empty copy owner migration");auto moved=std::move(p);p.payload.assign(4,7);check(b.Inspect().used==20,"move/reuse charge");auto next=media::MakePacket(x);next.payload.assign(8,1);next=std::move(moved);check(a.Inspect().used==0&&b.Inspect().used==20,"move assignment release");media::Packet disabled;disabled.payload.assign(2,4);auto z=media::MakePacket(x);z=disabled;check(!z.payload.get_allocator().enabled(),"disabled copy propagation");check(!b.Close().drained(),"close prematurely released live packets");}empty(a);empty(b);}
int main(){try{
 struct Test{const char* name;std::function<void()> run;};
 for(const auto& t:std::vector<Test>{{"null-and-nonnull-zero-close",actualZero},{"packet-copy-move-state",packetOwners},{"reservation-commit-release",reserve},{"ticket-duplicate-release",duplicate},{"allocation",[]{allocation(false,false);}},{"oom-rollback",[]{allocation(true,false);}},{"close-during-allocation",[]{allocation(false,true);}},{"reallocation",reallocation},{"destroyed-budget-wrapper",destroyedOwner},{"exception-release",exception}}){hook::owner=nullptr;hook::fail=hook::close=false;hook::allocations=hook::frees=0;hook::chargedBeforeAllocate=hook::chargedAtFree=true;t.run();check(hook::liveAllocations==0,"live allocation leak");std::printf("PASS R07 allocator %s\n",t.name);}return 0;
 }catch(const std::exception& e){hook::owner=nullptr;std::fprintf(stderr,"FAIL R07 allocator %s\n",e.what());return 1;}}
