// 파일 용도: collector와 별도 프로세스로 실행하는 제어 가능한 자원 fixture.
#define RECORDING_METRICS_NO_MAIN
#define RECORDING_METRICS_TESTING
#include "recording_process_metrics.cpp"
#include <atomic>
#include <condition_variable>
#include <fcntl.h>
#include <mutex>
#include <sys/mman.h>
#include <thread>
#include <sys/wait.h>
#ifdef __linux__
#include <sys/prctl.h>
#endif
int Parsers() {
    using namespace recording_metrics;
    int failures = 0, pid = 0;
    std::uint64_t value = 0;
    std::string identity;
    auto check = [&](bool ok, const char* name) {
        std::cout << (ok ? "[pass] " : "[fail] ") << "PM04 " << name << std::endl;
        if (!ok) ++failures;
    };
    check(FdExhaustionError(4,0)=="fd-observation-incomplete:capacity=4:closed=0", "capacity exhaustion distinct");
    check(FdExhaustionError(0,4)=="fd-observation-incomplete:capacity=0:closed=4", "descriptor race exhaustion distinct");
    check(FdExhaustionError(2,2)=="fd-observation-incomplete:capacity=2:closed=2", "mixed exhaustion distinct");
    check(ParsePid("123", pid) && pid == 123, "positive PID");
    check(!ParsePid("0", pid), "zero PID rejected");
    check(!ParsePid("-1", pid), "negative PID rejected");
    check(!ParsePid("12x", pid), "partial PID rejected");
    check(!ParsePid("2147483648", pid), "PID range rejected");
    check(!ParsePid("", pid), "missing PID rejected");
    check(ResidentBytes("100 2 3 4 5 6 7", 4096, value) && value == 8192, "resident pages converted");
    check(!ResidentBytes("100", 4096, value), "partial statm rejected");
    check(!ResidentBytes("100 18446744073709551615", 4096, value), "resident overflow rejected");
    check(!ResidentBytes("100 2", 0, value), "page size missing rejected");
    const std::string stat = "123 (space ) name) S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 999";
    check(StatStart(stat, 123, identity) && identity == "linux:999", "stat comm parentheses and start field");
    check(!StatStart(stat, 124, identity), "wrong PID stat rejected");
    check(!StatStart("123 (short) S 1", 123, identity), "partial stat rejected");
    check(CompleteFdRead(24, 64, 8), "complete FD bytes accepted");
    check(!CompleteFdRead(23, 64, 8), "partial FD bytes rejected");
    check(!CompleteFdRead(64, 64, 8), "saturated FD bytes rejected");
    check(!CompleteFdRead(-1, 64, 8), "failed FD read rejected");
    check(ClassifyError(EACCES, "stage") == "permission-denied", "EACCES classified");
    check(ClassifyError(EPERM, "stage") == "permission-denied", "EPERM classified");
    check(ClassifyError(ENOENT, "stage") == "process-exited-or-absent", "ENOENT classified");
    check(ClassifyError(ESRCH, "stage") == "process-exited-or-absent", "ESRCH classified");
    check(ClassifyError(EIO, "stage") == "stage", "unknown error preserves stage");
    check(ClassifyError(0, "stage") == "stage", "zero error preserves stage");
    return failures ? 1 : 0;
}
int Transitions() {
    using namespace recording_metrics;
    int commands[2],acks[2];if(pipe(commands)||pipe(acks))return 2;
    const auto child=fork();if(child<0)return 2;
    if(!child){
        close(commands[1]);close(acks[0]);char name[]="metrics-transition-XXXXXX";
        const int file=mkstemp(name);if(file<0||unlink(name)||dup2(file,201)!=201)return 2;close(file);
        char named[] = "metrics-named-XXXXXX";bool named_live=false;
        int rotating=-1;
        char c='r';if(write(acks[1],&c,1)!=1)return 2;
        while(read(commands[0],&c,1)==1){
            if(c=='q')break;
#ifdef __linux__
            if(c=='d'&&prctl(PR_SET_DUMPABLE,0))return 2;
            if(c=='e'&&prctl(PR_SET_DUMPABLE,1))return 2;
#endif
            if(c=='v'){if(dup2(201,200)!=200||ftruncate(201,8192))return 2;}
            if(c=='c'&&close(200))return 2;
            if(c=='b'){if(dup2(201,200)!=200||dup2(201,202)!=202||ftruncate(201,8192))return 2;}
            if(c=='x'&&close(202))return 2;
            if(c=='s'){const int temporary=dup(200);if(temporary<0||dup2(202,200)!=200||dup2(temporary,202)!=202)return 2;close(temporary);}
            if(c>='0'&&c<='3'){if(rotating>=0)close(rotating);rotating=202+c-'0';if(dup2(201,200)!=200||dup2(201,rotating)!=rotating||ftruncate(201,8192))return 2;}
            if(c=='r'){if(rotating<0||close(rotating))return 2;rotating=-1;}
            if(c=='z'){close(200);close(202);}
            if(c=='g'&&ftruncate(201,16384))return 2;
            if(c=='t'&&ftruncate(201,4096))return 2;
            if(c=='n'||c=='w'){char other[]="metrics-other-XXXXXX";const int f=mkstemp(c=='n'?other:named);if(f<0||ftruncate(f,4096)||dup2(f,200)!=200)return 2;close(f);if(c=='n'){if(unlink(other))return 2;}else named_live=true;}
            if(c=='u'){if(!named_live||unlink(named))return 2;named_live=false;}
            if(c=='p'){int f[2];if(pipe(f)||dup2(f[0],200)!=200)return 2;close(f[0]);close(f[1]);}
            if(write(acks[1],&c,1)!=1)return 2;
        }
        if(named_live&&unlink(named)){return 2;}
        if(rotating>=0)close(rotating);close(200);close(201);close(202);return 0;
    }
    close(commands[0]);close(acks[1]);char ack;if(read(acks[0],&ack,1)!=1)return 2;
    auto send=[&](char c){if(write(commands[1],&c,1)!=1||read(acks[0],&ack,1)!=1)throw std::runtime_error("transition handshake");};
    int failed=0;
    auto check=[&](bool ok,const char* name){std::cout<<(ok?"[pass] ":"[fail] ")<<"PM07 "<<name<<std::endl;if(!ok)++failed;};
    try {
        for(char transition:std::string("cp")){
            send('v');bool changed=false;before_fd_detail=[&](int fd){if(fd==200&&!changed){changed=true;send(transition);}};
            Observation d;const auto s=Collect(child,&d,true);before_fd_detail={};
            check(changed&&s.anonymousBytes==8192&&s.anonymousFiles==1,"close/type transition retains surviving anonymous inode");
#ifdef __APPLE__
            check(d.closed==1&&d.rounds==2&&d.failures[0].error==EBADF,"macOS actual listed vnode EBADF then independent complete round");
            check(d.failures[0].nextType==(transition=='c'?0:PROX_FDTYPE_PIPE),"next list classifies absence/type only, not old bytes");
#else
            check(transition=='p'||(d.closed==1&&d.rounds==2&&d.failures[0].error==ENOENT),"Linux stat target transition contract");
#endif
            std::cout<<"[transition] kind="<<transition<<" rounds="<<d.rounds<<" closed="<<d.closed<<" errno="<<d.failures[0].error<<std::endl;
        }
        send('v');bool replaced=false;before_fd_detail=[&](int fd){if(fd==200&&!replaced){replaced=true;send('n');}};
        const auto replacement=Collect(child,nullptr,true);before_fd_detail={};check(replaced&&replacement.anonymousBytes==12288&&replacement.anonymousFiles==2,"same FD new vnode counted as distinct inode, not old identity");
        send('w');check(Collect(child,nullptr,true).anonymousBytes==8192,"named file excluded before unlink");send('u');check(Collect(child,nullptr,true).anonymousBytes==12288,"same named file after unlink enters anonymous scope");
        send('v');bool grown=false;before_fd_detail=[&](int fd){if(fd==201&&!grown){grown=true;send('g');}};
        const auto grown_sample=Collect(child,nullptr,true);before_fd_detail={};check(grown_sample.anonymousFiles==1&&grown_sample.anonymousBytes==16384,"duplicate inode growth uses maximum measured bytes");
        send('t');check(Collect(child,nullptr,true).anonymousBytes==4096,"next round truncate measured, previous maximum not copied");
        before_fd_round=[&](unsigned){send('v');};before_fd_detail=[&](int fd){if(fd==200)send('c');};
        Observation d;bool rejected=false;try{(void)Collect(child,&d,true);}catch(const std::runtime_error& e){rejected=std::string(e.what())==FdExhaustionError(0,4);}
        before_fd_round={};before_fd_detail={};check(rejected&&d.closed==4&&d.rounds==4,"four actual close races remain incomplete, no partial promotion");
        // errno 주입이나 무작위 변동 대신 결정적인 OS 상태 전이를 사용한다.
        // 새 목록을 얻기 전에 두 slot을 초기화한다. 각 목록에 slot이 나열된 이후
        // detail을 읽기 직전에 번갈아 해당 slot을 제거한다.
        for(const unsigned failed_rounds:{3u,4u}){
            unsigned round=0,changes=0;
            before_fd_round=[&](unsigned attempt){round=attempt;send('b');};
            before_fd_detail=[&](int fd){
                const int victim=round%2==0?200:202;
                if(round<failed_rounds&&fd==victim){send(victim==200?'c':'x');++changes;}
            };
            Observation alternating;Sample result;bool exhausted=false;
            try{result=Collect(child,&alternating,true);}catch(const std::runtime_error& e){
                if(std::string(e.what())!=FdExhaustionError(0,4))throw;
                exhausted=true;
            }
            before_fd_round={};before_fd_detail={};
            bool exact=alternating.rounds==4&&alternating.closed==failed_rounds&&changes==failed_rounds;
            for(unsigned i=0;i<failed_rounds;++i)exact=exact&&alternating.failures[i].fd==(i%2==0?200:202);
            if(failed_rounds==3)check(exact&&!exhausted&&result.anonymousFiles==1&&result.anonymousBytes==8192,
                "alternating actual close/reuse converges only on fourth complete roster");
            else check(exact&&exhausted&&alternating.roundCompleted==0,
                "alternating four actual close/reuse rounds reject incomplete observation");
            std::cout<<"[alternating] failures="<<failed_rounds<<" rounds="<<alternating.rounds
                <<" closed="<<alternating.closed<<" detailCalls="<<alternating.detailCalls<<" exhausted="<<exhausted<<std::endl;
        }
        send('z');send('b');send('n');
        // 실제 조회 순서에 맞춰 서로 다른 inode의 부분 계상을 먼저 만든다.
        std::vector<int> slot_order;
        before_fd_detail=[&](int fd){if(fd==200||fd==202)slot_order.push_back(fd);};
        (void)Collect(child,nullptr,true);before_fd_detail={};
        if(slot_order.size()!=2)throw std::runtime_error("two test slots required");
        if(slot_order.front()==202)send('s');
        const int earlier=slot_order.front(),later=slot_order.back();
        bool old_inode_read=false,retired=false;
        before_fd_detail=[&](int fd){
            if(fd==earlier)old_inode_read=true;
            if(fd==later&&!retired){retired=true;send('z');}
        };
        Observation discarded;const auto clean_round=Collect(child,&discarded,true);before_fd_detail={};
        check(old_inode_read&&retired&&discarded.closed==1&&discarded.rounds==2&&
            clean_round.anonymousFiles==1&&clean_round.anonymousBytes==8192,
            "failed round distinct inode discarded; fresh roster has only surviving inode");
#ifdef __APPLE__
        // 이전 실패 slot은 다음 목록에 없고, 새 높은 slot이 낮은 slot 조회 때 닫힌다.
        before_fd_round=[&](unsigned attempt){send(static_cast<char>('0'+attempt));};
        before_fd_detail=[&](int fd){if(fd==200)send('r');};
        Observation ordered;Sample ordered_sample;bool ordered_exhausted=false;
        try{ordered_sample=Collect(child,&ordered,true);}catch(const std::runtime_error& e){
            if(std::string(e.what())!=FdExhaustionError(0,4))throw;
            ordered_exhausted=true;
        }
        before_fd_round={};before_fd_detail={};
        std::cout<<"[ordered-lifetime] exhausted="<<ordered_exhausted<<" rounds="<<ordered.rounds
            <<" closed="<<ordered.closed<<" anonymousBytes="<<ordered_sample.anonymousBytes<<std::endl;
        check(!ordered_exhausted&&ordered.rounds==1&&ordered_sample.anonymousFiles==1&&ordered_sample.anonymousBytes==8192, "earlier detail obtains complete sequential roster before late slot closes");
#endif
        unsigned identity_calls=0;
        identity_result_override=[&](std::string& identity){if(++identity_calls==2)identity+="-injected-change";};
        Observation identity_diagnostic;bool identity_rejected=false;
        try{(void)Collect(child,&identity_diagnostic,true);}catch(const std::runtime_error& e){identity_rejected=std::string(e.what())=="process-identity-changed";}
        identity_result_override={};
        check(identity_rejected&&identity_calls==2&&identity_diagnostic.roundCompleted==0,
            "injected final PID start identity change rejects otherwise complete real observation");
#ifdef __APPLE__
        send('v');bool first_closed=false;int first_detail=-1;
        before_fd_round=[&](unsigned attempt){if(attempt==1)send('n');};
        after_fd_list=[&](unsigned attempt){if(attempt==1)first_detail=-2;};
        before_fd_detail=[&](int fd){if(first_detail==-2)first_detail=fd;if(fd==200&&!first_closed){first_closed=true;send('c');}};
        Observation priority;const auto priority_sample=Collect(child,&priority,true);before_fd_round={};after_fd_list={};before_fd_detail={};
        check(first_detail==200&&priority.rounds==2&&priority_sample.anonymousBytes==12288,"raced slot prioritized on new full roster; replacement vnode measured");
#endif
        for(const auto error_code:{EACCES,EPERM}){
            detail_result_override=[&](int& returned,int& error){returned=-1;error=error_code;};
            Observation hard;bool denied=false;try{(void)Collect(child,&hard,true);}catch(const std::runtime_error& e){denied=std::string(e.what())=="permission-denied";}
            detail_result_override={};check(denied&&hard.rounds==1&&hard.closed==0,"injected syscall permission failure never churn");
        }
#ifdef __APPLE__
        detail_result_override=[](int& returned,int& error){returned=1;error=EBADF;};
        Observation short_read;bool incomplete=false;try{(void)Collect(child,&short_read,true);}catch(const std::runtime_error& e){incomplete=std::string(e.what())=="anonymous-fd-read-incomplete";}
        detail_result_override={};check(incomplete&&short_read.rounds==1&&short_read.closed==0,"injected positive short vnode structure never close race");
#else
        send('d');bool denied=false;try{(void)Collect(child,nullptr,true);}catch(const std::runtime_error& e){denied=std::string(e.what())=="permission-denied";}send('e');check(denied,"actual Linux nondumpable child denies proc FD observation");
#endif
        Sample aggregate;std::vector<ObservedFile> seen;AddObserved(aggregate,seen,1,2,8,1,4);AddObserved(aggregate,seen,1,2,16,2,4);AddObserved(aggregate,seen,1,2,4,1,4);
        check(aggregate.anonymousFiles==1&&aggregate.anonymousBytes==16&&aggregate.anonymousAllocated==1024,"duplicate maxima same round only");
        bool overflow=false;try{AddObserved(aggregate,seen,1,3,UINT64_MAX,1,4);}catch(const std::runtime_error&){overflow=true;}check(overflow,"maxima sum overflow rejects");
    }catch(const std::exception& e){++failed;std::cout<<"[fail] PM07 "<<e.what()<<std::endl;}
    before_fd_round={};after_fd_list={};before_fd_detail={};detail_result_override={};identity_result_override={};const char quit='q';write(commands[1],&quit,1);close(commands[1]);close(acks[0]);int status=0;waitpid(child,&status,0);check(WIFEXITED(status)&&WEXITSTATUS(status)==0,"transition child normal exit");
    return failed?1:0;
}
int Forensic() {
    using namespace recording_metrics;int failed=0;std::vector<int> owned;
    auto check=[&](bool ok,const char* name){std::cout<<(ok?"[pass] ":"[fail] ")<<"AFD01 "<<name<<std::endl;if(!ok)++failed;};
    const auto create=[&](){char name[]="metrics-forensic-XXXXXX";const int fd=mkstemp(name);if(fd<0||unlink(name))throw std::runtime_error("fixture create");owned.push_back(fd);return fd;};
    try {
        const int first=create();std::array<char,8192> bytes{};if(write(first,bytes.data(),bytes.size())!=static_cast<ssize_t>(bytes.size()))throw std::runtime_error("fixture write");
        const int duplicate=dup(first);if(duplicate<0)throw std::runtime_error("fixture dup");owned.push_back(duplicate);
        for(int i=0;i<12;++i){const int fd=create();if(ftruncate(fd,1024*1024))throw std::runtime_error("fixture sparse");}
        const auto old=Collect(getpid());const auto detail=Collect(getpid(),nullptr,true);
        check(detail.detailCount==14&&detail.anonymousFiles==13,"13 actual inodes with duplicate FD");
        check(detail.anonymousBytes==old.anonymousBytes&&detail.anonymousAllocated==old.anonymousAllocated,"detail and original aggregates exact");
        std::size_t duplicate_rows=0;for(std::size_t i=0;i<detail.detailCount;++i)if(detail.detail[i].fd==first||detail.detail[i].fd==duplicate)++duplicate_rows;
        check(duplicate_rows==2,"both duplicate descriptors preserved");
        check(detail.anonymousBytes>detail.anonymousAllocated,"actual sparse logical and allocation differ");
        std::ostringstream out;PrintAnonymousDetail(out,detail,true,false);check(out.str().size()<12000,"actual detail within unchanged 16KiB transport");
        Sample maximum;for(unsigned i=0;i<32;++i)AddAnonymousDetail(maximum,i,UINT64_MAX,UINT64_MAX-i,UINT64_MAX,999999999,9007199254740991ULL,17592186044415ULL,S_IFREG,0);
        std::ostringstream worst;PrintAnonymousDetail(worst,maximum,true,false);check(worst.str().size()+2048<16384,"worst-case numeric detail plus existing receipt fits transport");
        bool cap=false;try{AddAnonymousDetail(maximum,33,1,2,0,0,0,0,S_IFREG,0);}catch(const std::runtime_error& e){cap=std::string(e.what())=="anonymous-detail-capacity";}
        check(cap&&maximum.detailCount==32,"fixed detail saturation fails, no truncated success");
        while(owned.size()<33)create();bool actual_cap=false;try{(void)Collect(getpid(),nullptr,true);}catch(const std::runtime_error& e){actual_cap=std::string(e.what())=="anonymous-detail-capacity";}
        check(actual_cap,"actual 33 anonymous descriptors fail closed");
        unsigned calls=0;identity_result_override=[&](std::string& value){if(++calls==2)value+="1";};bool changed=false;try{(void)Collect(getpid());}catch(const std::runtime_error& e){changed=std::string(e.what())=="process-identity-changed";}identity_result_override={};
        check(changed,"PID identity change rejected");
    }catch(const std::exception& e){identity_result_override={};++failed;std::cout<<"[fail] AFD01 "<<e.what()<<std::endl;}
    for(int fd:owned)close(fd);
    try{const auto end=Collect(getpid(),nullptr,true);check(end.anonymousFiles==0&&end.detailCount==0,"all actual descriptors returned");}catch(...){++failed;}
    return failed?1:0;
}

int main(int argc, char** argv) {
    if (argc == 2 && std::string(argv[1]) == "--forensic") return Forensic();
    if (argc == 2 && std::string(argv[1]) == "--transitions") return Transitions();
    if (argc == 2 && std::string(argv[1]) == "--parsers") return Parsers();
    std::vector<int> fds;
    std::vector<std::thread> threads;
    std::mutex mutex;
    std::condition_variable condition;
    bool release = false;
    std::atomic<int> ready{0};
    void* memory = MAP_FAILED;
    constexpr std::size_t size = 64 * 1024 * 1024;
    auto clear = [&] {
        { std::lock_guard<std::mutex> lock(mutex); release = true; }
        condition.notify_all();
        for (auto& thread : threads) thread.join();
        threads.clear();
        for (int fd : fds) close(fd);
        fds.clear();
        if (memory != MAP_FAILED) { munmap(memory, size); memory = MAP_FAILED; }
    };
    std::cout << "ready " << getpid() << std::endl;
    std::string command;
    while (std::getline(std::cin, command)) {
        if (command == "quit") break;
        if (command == "grow") {
            for (int i = 0; i < 16; ++i) {
                const int fd = open("/dev/null", O_RDONLY);
                if (fd < 0) { clear(); return 2; }
                fds.push_back(fd);
            }
            for (int i = 0; i < 3; ++i) threads.emplace_back([&] {
                std::unique_lock<std::mutex> lock(mutex);
                ++ready;
                condition.wait(lock, [&] { return release; });
            });
            memory = mmap(nullptr, size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON, -1, 0);
            if (memory == MAP_FAILED) { clear(); return 2; }
            auto* bytes = static_cast<volatile unsigned char*>(memory);
            for (std::size_t i = 0; i < size; i += 4096) bytes[i] = static_cast<unsigned char>((i / 4096) % 251 + 1);
            while (ready.load() != 3) std::this_thread::yield();
            std::cout << "grown" << std::endl;
        } else if (command == "anonymous") {
            char name[]="metrics-anonymous-XXXXXX";const int fd=mkstemp(name);
            if(fd<0){clear();return 2;}fds.push_back(fd);
            const std::string payload(8192,'x');
            if(unlink(name)!=0||write(fd,payload.data(),payload.size())!=static_cast<ssize_t>(payload.size())){clear();return 2;}
            for(int i=0;i<2;++i){const int copy=dup(fd);if(copy<0){clear();return 2;}fds.push_back(copy);}
            std::cout<<"anonymous"<<std::endl;
        } else if (command == "release") {
            clear();
            std::cout << "released" << std::endl;
        } else { clear(); return 2; }
    }
    clear();
}
