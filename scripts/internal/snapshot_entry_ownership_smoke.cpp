// 파일 용도: Native Snapshot 검사. -fno-access-control은 비공개 값을 읽을 수 있게만 한다.
#include "recording/recording_search_snapshots.h"
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <new>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <thread>
#include <vector>
using Pool=recording::RecordingSearchSnapshots;
using Entry=Pool::Entry;
using Domain=recording::SearchModelResidency;
using Page=recording::RecordingSearchPage;
using Model=recording::RecordingSearchModel;
using namespace std::chrono_literals;
namespace {
unsigned checks=0;
void Check(bool good,const char* name){
    if(!good)throw std::runtime_error(name);
    ++checks;
}
constexpr auto Prep=unsigned(Domain::Category::Preparation);
struct Watch {
    const void* address{}; Domain* owner{}; unsigned slot{};
    std::size_t charge{},length{},at_free{}; std::uint64_t free_ns{};
};
struct Trace {
    std::array<Watch,40> rows{}; unsigned count{};
    void Add(const void* address,Domain& owner,unsigned slot,std::size_t charge,std::size_t length){
        if(count==rows.size())throw std::logic_error("watch bound");
        rows[count++]={address,&owner,slot,charge,length,0,0};
    }
    void AddEntry(const Entry& e,Domain& d,unsigned slot){
        for(const auto* s:{&e.id,&e.query_hash,&e.principal,&e.scope}){
            const auto p=reinterpret_cast<std::uintptr_t>(s->data()), b=reinterpret_cast<std::uintptr_t>(s);
            Check(s->size()>=32 && (p<b || p>=b+sizeof(*s)),"real external string buffer");
            Add(s->data(),d,slot,e.metadata.bytes(),s->size());
        }
    }
};
thread_local Trace* tracing=nullptr;
struct Tracing {
    explicit Tracing(Trace& trace){tracing=&trace;}
    ~Tracing(){tracing=nullptr;}
};
struct AllocationFailure {
    Domain* owner{}; Trace* trace{}; std::size_t principal{},scope{},charge{};
    bool first_constructed{},refused{};
};
thread_local AllocationFailure* injecting=nullptr;
thread_local unsigned* count_new=nullptr;
bool balanced(const Domain::Witness& w){return w.tickets==0&&w.acquires==1&&w.releases==1;}
std::size_t preparation(Domain& d){return d.DiagnosticSnapshot().bytes[Prep];}
void* allocate(std::size_t n){
    if(count_new)++*count_new;
    auto* f=injecting;
    if(f && f->first_constructed && n>=f->scope && n<=f->scope+64 && preparation(*f->owner)==f->charge){
        f->refused=true;injecting=nullptr;throw std::bad_alloc();
    }
    void* p=std::malloc(n?n:1);if(!p)throw std::bad_alloc();
    if(f && !f->first_constructed && n>=f->principal && n<=f->principal+64){
        auto held=preparation(*f->owner);
        if(held==f->charge){
            f->first_constructed=true;
            f->trace->Add(p,*f->owner,0,held,f->principal);
        }
    }
    return p;
}
void deallocate(void* p) noexcept {
    Watch* watched=nullptr;
    if(p && tracing)for(unsigned i=0;i<tracing->count;++i){
        auto& w=tracing->rows[i];
        if(!w.free_ns && w.address==p){watched=&w;break;}
    }
    std::free(p);
    if(watched){
        watched->free_ns=recording::memory_diagnostic::Now();
        watched->at_free=preparation(*watched->owner);
    }
}
std::uint64_t NowNs(){return recording::memory_diagnostic::Now();}
std::uint64_t last_release(Domain& d){return d.DiagnosticSnapshot().sites[unsigned(Domain::Site::Unspecified)].lastReleaseNs;}
void verify_free(const Trace& t,unsigned slot,Domain& d,unsigned expected,bool early=false){
    unsigned count=0;
    for(unsigned j=0;j<t.count;++j){
        const auto& w=t.rows[j];if(w.slot!=slot)continue;
        std::printf("SAMPLE slot=%u chars=%zu target=%zu measured=%zu freeNs=%llu\n",slot,w.length,w.charge,w.at_free,(unsigned long long)w.free_ns);
        Check(w.free_ns>0,"tracked heap buffer actually freed");
        Check(early?w.at_free==0:w.at_free==w.charge,"preparation bytes at actual free");
        const auto released=last_release(d);
        if(!early)Check(released>=w.free_ns,"site release at or after observed deallocation");
        std::printf("FREE slot=%u addr=%p chars=%zu ticket=%zu atFree=%zu freeNs=%llu siteLastReleaseNs=%llu\n",
            slot,w.address,w.length,w.charge,w.at_free,(unsigned long long)w.free_ns,(unsigned long long)released);
        ++count;
    }
    Check(count==expected,"all intended free boundaries observed");
    Check(preparation(d)==0,"metadata released after disposal");
}
void make_entry(Entry& e,Domain& d,char key){
    auto paid=d.ReserveOwned(8192,Domain::Category::Preparation);
    Check(bool(paid),"metadata admitted");e.metadata=std::move(*paid);
    e.principal.assign(1400,key);e.scope.assign(1800,key);e.id.assign(32,key);e.query_hash.assign(64,key);
    e.bytes=key;e.limit=key+1;e.expires=Pool::Clock::time_point(15s);
}
void explicit_moves(){
    Domain a,b;Trace t;Tracing observing(t);
    {
        std::optional<Entry> from(std::in_place),to(std::in_place);
        make_entry(*from,a,'a');make_entry(*to,b,'b');
        t.AddEntry(*from,a,0);t.AddEntry(*to,b,1);
        const auto* identity=from->principal.data();
        auto before=a.DiagnosticSnapshot().sites[0];
        {
            unsigned allocations=0;count_new=&allocations;
            Entry transit(std::move(*from));
            count_new=nullptr;Check(allocations==0,"no heap allocation during move construction");
            Check(transit.principal.data()==identity && transit.metadata.bytes()==8192 && from->metadata.bytes()==0,"move constructor transfers existing allocation and ticket");
            from.reset();Check(preparation(a)==8192 && !t.rows[2].free_ns,"destroy moved source while destination owns buffer");
            count_new=&allocations;*to=std::move(transit);count_new=nullptr;
            Check(allocations==0,"no heap allocation during move assignment");
            Check(to->principal.data()==identity && to->bytes=='a' && to->limit=='a'+1 && transit.metadata.bytes()==0,"move assignment transfers data and scalar identities");
            verify_free(t,1,b,4);
        }
        Entry& alias=*to;
        *to=std::move(alias);
        Check(to->principal.data()==identity && to->metadata.bytes()==8192,"self move preserves owner");
        Check(a.DiagnosticSnapshot().sites[0].acquires==before.acquires&&a.DiagnosticSnapshot().sites[0].releases==before.releases,
              "moves issue no allocation tickets or releases on the incoming domain");
        to.reset();verify_free(t,0,a,4);
    }
    for(auto* d:{&a,&b}){
        auto w=d->DiagnosticSnapshot().sites[0];
        Check(d->used()==0&&balanced(w),"single acquire and single release");
    }
}
Pool::Clock::time_point at(int seconds){return Pool::Clock::time_point(std::chrono::seconds(seconds));}
recording::RecordingSearchQuery query(){
    recording::RecordingSearchQuery q;q.channels={"camera"};q.start_time_ms=1;q.end_time_ms=8000;q.limit=1;return q;
}
struct Record {
    std::shared_ptr<Domain> d=std::make_shared<Domain>();
    std::shared_ptr<const Model> model;
    std::string principal,scope;Page page;std::size_t baseline{};
    std::uintptr_t location{};
    explicit Record(unsigned i):principal(1150+i,char('A'+i)),scope(3070+i,char('a'+i)){
        std::vector<recording::SearchDocument> docs;
        for(int k=0;k<3;++k){
            recording::SearchDocument row;row.id="segment-"+std::to_string(k);row.segment_id=row.id;row.channel_id="camera";
            row.start_ns=(k+1)*1000000000LL;row.end_ns=*row.start_ns+1;docs.push_back(std::move(row));
        }
        std::string error;
        Check(Model::Build(docs,"source",1,&model,&error,{100000,64*1024*1024,d}),"real charged model");
        baseline=d->used();
    }
    bool begin(Pool& pool,int seconds,std::string& error){
        return pool.Begin(model,query(),principal,scope,&page,&error,at(seconds));
    }
    bool resume(Pool& pool,int seconds,std::string& error){
        Page tail;return pool.Resume(page.next_cursor,query(),principal,scope,&tail,&error,at(seconds));
    }
};
Entry* find(Pool& p,const Record& r){
    for(auto& e:p.entries_)if(e.id==r.page.snapshot_id)return &e;
    return nullptr;
}
constexpr unsigned N=5;
void expire_case(const char* name,unsigned mask,bool prior){
    Trace t;std::array<std::unique_ptr<Record>,N> rows;
    Tracing observing(t);
    auto pool=std::make_unique<Pool>();std::string error;
    for(unsigned i=0;i<N;++i){
        auto& r=rows[i];r=std::make_unique<Record>(i);
        Check(r->begin(*pool,(mask&(1U<<i))?0:10,error)&&!r->page.next_cursor.empty(),"Begin real Entry");
    }
    {
        std::lock_guard lock(pool->mutex_);
        for(unsigned i=0;i<N;++i){
            auto& r=*rows[i];auto* e=find(*pool,r);Check(e!=nullptr,"inserted entry available");
            r.location=reinterpret_cast<std::uintptr_t>(e);t.AddEntry(*e,*r.d,i);
        }
        pool->Expire(at(300));
        std::size_t live=0,bytes=0;
        for(unsigned i=0;i<N;++i){
            auto& r=*rows[i];auto* e=find(*pool,r);
            if(mask&(1U<<i)){
                Check(!e,"expired id removed");verify_free(t,i,*r.d,4,prior);
            }else{
                Check(e&&e->principal==r.principal && e->scope==r.scope,"surviving pair");
                bytes+=e->bytes;++live;
                Check(e->principal.data()==t.rows[i*4+2].address && preparation(*r.d)==e->metadata.bytes(),"surviving buffer and ticket identity");
                if((mask==2 && i==0)||(mask==8 && i==4)){
                    unsigned erased=mask==2?1:3;
                    Check(reinterpret_cast<std::uintptr_t>(e)==rows[erased]->location,"actual neighbour moved into erased slot");
                    std::printf("ERASE case=%s sourceSlot=%u destinationSlot=%u\n",name,i,erased);
                }
            }
            const auto expected=r.baseline+r.page.memory.bytes()+(e?e->metadata.bytes()+e->matches.memory.bytes():0);
            Check(r.d->used()==expected,"per-domain exact surviving bytes");
        }
        Check(pool->entries_.size()==live && pool->bytes_==bytes,"pool logical count and bytes");
    }
    for(unsigned i=0;i<N;++i){
        auto& r=*rows[i];
        if(mask&(1U<<i))Check(!r.resume(*pool,300,error)&&error=="search-snapshot-expired","expired authentic cursor");
        else Check(r.resume(*pool,300,error),"surviving cursor resumes");
    }
    pool.reset();
    for(unsigned i=0;i<N;++i){
        auto& r=*rows[i];
        if(!(mask&(1U<<i)))verify_free(t,i,*r.d,4);
        Check(r.d->used()==r.baseline+r.page.memory.bytes(),"exact external owner charge after pool destruction");
        auto weak=std::weak_ptr<const Model>(r.model);r.model.reset();
        Check(!weak.expired()&&r.page.model->documents().size()==3,"external page retains actual model");
        r.page={};Check(weak.expired()&&r.d->used()==0,"last external page restores zero");
    }
}
}
void* operator new(std::size_t n){return allocate(n);}
void* operator new[](std::size_t n){return allocate(n);}
void operator delete(void* p) noexcept {deallocate(p);}
void operator delete(void* p,std::size_t) noexcept {deallocate(p);}
void operator delete[](void* p) noexcept {deallocate(p);}
void operator delete[](void* p,std::size_t) noexcept {deallocate(p);}

namespace {
struct Gate {
    std::mutex mutex;
    std::condition_variable cv;
    bool before{},inside{},resume_before{},resume_inside{},allow_begin{},allow_unlock{},timeout{};
    unsigned sequence{},begin_locked{},resume_waiting{},resume_locked{};
} gate;
thread_local unsigned role=0;
}
extern "C" void snapshot_test_lock(int stage) {
    if(!role)return;
    std::unique_lock lock(gate.mutex);
    auto wait=[&](bool& allowed){
        if(!gate.cv.wait_for(lock,5s,[&]{return allowed;}))gate.timeout=true;
    };
    if(role==1&&stage==1){gate.before=true;gate.cv.notify_all();wait(gate.allow_begin);}
    if(role==1&&stage==2){gate.inside=true;gate.begin_locked=++gate.sequence;gate.cv.notify_all();wait(gate.allow_unlock);}
    if(role==2&&stage==3){gate.resume_before=true;gate.resume_waiting=++gate.sequence;gate.cv.notify_all();}
    if(role==2&&stage==4){gate.resume_inside=true;gate.resume_locked=++gate.sequence;gate.cv.notify_all();}
}
namespace {
void concurrency(){
    Pool p;Record anchor(0),waiting(1),earlier(2);
    std::string main_error,thread_error,resume_error;
    Check(anchor.begin(p,10,main_error),"initial concurrent anchor");
    bool ok_begin=false,ok_resume=false;
    std::thread begin([&]{role=1;ok_begin=waiting.begin(p,2,thread_error);});
    auto reached=[&](bool Gate::*field){
        std::unique_lock lock(gate.mutex);
        return gate.cv.wait_for(lock,5s,[&]{return gate.*field;});
    };
    const bool prepared=reached(&Gate::before);
    const bool inserted=earlier.begin(p,0,main_error);
    {
        std::lock_guard lock(gate.mutex);gate.allow_begin=true;gate.cv.notify_all();
    }
    const bool inside=reached(&Gate::inside);
    std::thread expire([&]{role=2;ok_resume=anchor.resume(p,300,resume_error);});
    const bool attempted=reached(&Gate::resume_before);
    bool excluded=false;
    {
        std::lock_guard lock(gate.mutex);excluded=!gate.resume_inside;
        gate.allow_unlock=true;gate.cv.notify_all();
    }
    begin.join();expire.join();
    Check(prepared&&inserted&&inside&&attempted&&!gate.timeout,"both native lock barriers reached");
    Check(excluded&&ok_begin&&ok_resume&&gate.begin_locked<gate.resume_waiting&&gate.resume_waiting<gate.resume_locked,"Resume/Expire serializes behind Begin that already holds pool lock");
    Check(!find(p,earlier)&&find(p,anchor)&&find(p,waiting)&&p.entries_.size()==2,"interior expiry under concurrent Begin and Resume");
    Check(waiting.resume(p,300,main_error)&&!earlier.resume(p,300,main_error)&&main_error=="search-snapshot-expired","concurrent surviving and expired cursors");
    std::printf("LOCK beginLocked=%u resumeBefore=%u resumeLocked=%u\n",gate.begin_locked,gate.resume_waiting,gate.resume_locked);
}
void failures(){
    Pool p;Record good(0),bad(1);std::string error;
    Check(good.begin(p,10,error),"good entry before negative");
    const auto id=good.page.snapshot_id;
    {
        auto pressure=bad.d->ReserveOwned(bad.d->limit()-bad.d->used());
        const auto rejected=bad.d->rejected();
        Check(pressure&&!bad.begin(p,11,error)&&error=="search-snapshot-capacity"&&bad.d->rejected()==rejected+1,
            "metadata admission rejected before publication");
    }
    Trace t;Tracing observing(t);
    AllocationFailure injection{bad.d.get(),&t,bad.principal.size(),bad.scope.size(),
        sizeof(Entry)+2*(bad.principal.size()+bad.scope.size()+32+64+4)};
    injecting=&injection;
    const bool ok=bad.begin(p,11,error);injecting=nullptr;
    Check(injection.first_constructed&&injection.refused,"allocator failed scope after paid principal allocation");
    Check(!ok&&error=="search-snapshot-capacity"&&bad.page.positions.empty(),"partial construction failed closed");
    verify_free(t,0,*bad.d,1);
    Check(bad.d->used()==bad.baseline&&p.entries_.size()==1&&p.entries_.front().id==id&&good.resume(p,12,error),
         "unwind leaves original pool, cursor and bad domain intact");
    Domain duplicate;
    auto ticket=duplicate.ReserveOwned(1024,Domain::Category::Preparation);
    Check(bool(ticket),"isolated duplicate-release input admitted");
    const auto accounting=ticket->state_;
    ticket.reset();
    accounting->owner->Release(1024,accounting->category,accounting->site);
    const auto actual=duplicate.DiagnosticSnapshot().sites[0];
    Check(actual.acquires==1&&actual.releases==2&&!balanced(actual)&&good.resume(p,12,error),
        "single-ticket accounting oracle rejects injected second release and healthy cursor survives");
    Pool bounded;
    std::array<Page,9> pages;
    for(auto& page:pages)
        Check(bounded.Begin(good.model,query(),good.principal,good.scope,&page,&error,at(12)),
              "default pool accepts replacement within entry cap");
    Page next;
    Check(bounded.entries_.size()==8 &&
          !bounded.Resume(pages.front().next_cursor,query(),good.principal,good.scope,&next,&error,at(12)) &&
          error=="search-snapshot-expired","ninth insertion evicts oldest at real default cap");
    Check(bounded.Resume(pages[1].next_cursor,query(),good.principal,good.scope,&next,&error,at(12)),
        "second cursor retained after count eviction");
    const auto limits=recording::SearchSnapshotLimits{};
    Check(limits.max_snapshots==8&&limits.max_bytes==128ULL*1024*1024&&limits.lifetime==5min&&bad.d->limit()==640ULL*1024*1024,"unchanged default limits");
}
}
int main(int argc,char** argv)try {
    if(argc!=2)return 2;
    Check(recording::memory_diagnostic::Enabled(),"product allocation accounting enabled");
    const std::string_view name=argv[1];
#ifdef SNAPSHOT_PRIOR_CONTROL
    if(name!="prior-early")return 2;
    expire_case("prior-early",2,true);
#else
    static_assert(!std::is_copy_constructible_v<Entry> && !std::is_copy_assignable_v<Entry>);
    static_assert(std::is_nothrow_move_constructible_v<Entry> && std::is_nothrow_move_assignable_v<Entry>);
    if(name=="move")explicit_moves();
    else if(name=="front")expire_case("front",1,false);
    else if(name=="front-shift")expire_case("front-shift",2,false);
    else if(name=="back-shift")expire_case("back-shift",8,false);
    else if(name=="back")expire_case("back",16,false);
    else if(name=="consecutive")expire_case("consecutive",6,false);
    else if(name=="concurrent")concurrency();
    else if(name=="failures")failures();
    else return 2;
#endif
    std::printf("PASS case=%s checks=%u entryBytes=%zu\n",argv[1],checks,sizeof(Entry));return 0;
}catch(const std::exception& e){
    std::fprintf(stderr,"FAIL case=%s after=%u reason=%s\n",argc>1?argv[1]:"missing",checks,e.what());return 1;
}
