// 파일 용도: 네이티브 전송 경계는 소켓 쌍으로 확인하며 리스너와 서버를 시작하지 않는다.
#include "visual_request_media_cache_under_test.cpp"
#include "webrtc_http_server_detail.h"
#include <future>
#include <poll.h>
#include <iostream>
namespace http=ingress::webrtc_http_server_detail;
using Domain=recording::SearchModelResidency;
static int checks=0;
void Check(bool good,const char* message) {
    ++checks;if(!good)throw std::runtime_error(message);
}
void Exercise(bool abort) {
    Domain domain(64*1024*1024);
    const std::string text(512*1024,'x');
    ingress::ApplicationServiceResult result;
    {
        ingress::VisualResponseSize size;
        size.Quoted(text);
        auto work=size.Reserve(domain);
        result=ingress::VisualBody(ingress::Quote(text),work);
    }
    const auto payload=result.memory.bytes();
    Check(payload>=result.body.size()&&domain.used()==payload,"only body after serialization");
    auto response=http::ApplicationHttpResponse(std::move(result));
    const auto body=response.memory.bytes();
    Check(body>payload&&result.memory.bytes()==0&&response.admit_visual_wire&&domain.used()==body,"real HTTP body ownership transfer");
    {
        auto copy=response;
        Check(domain.used()==2*body&&copy.body.data()!=response.body.data(),"deep HTTP copy has independent storage and ticket");
    }
    Domain::Reservation wire;
    Check(http::AdmitVisualWire(response,nullptr,wire)&&wire.bytes()>response.body.size(),"actual wire admission");
    {
        const auto encoded=http::BuildHttpResponse(response);
        int fds[2];Check(!::socketpair(AF_UNIX,SOCK_STREAM,0,fds),"socket pair");
        int cap=4096;::setsockopt(fds[0],SOL_SOCKET,SO_SNDBUF,&cap,sizeof(cap));http::SuppressSocketSigPipe(fds[0]);
        auto sending=std::async(std::launch::async,[&]{return http::SendAllObserved(fds[0],encoded,nullptr);});
        pollfd poller{fds[1],POLLIN,0};
        const bool waiting=::poll(&poller,1,2000)==1&&sending.wait_for(std::chrono::milliseconds(0))==std::future_status::timeout;
        const bool charged=(domain.used()==wire.bytes()+body);
        std::string received;char buffer[16384];
        if(!abort&&waiting)while(received.size()<encoded.size()){
            auto n=::read(fds[1],buffer,sizeof(buffer));if(n<=0)break;
            received.append(buffer,size_t(n));
        }
        ::close(fds[1]);const bool sent=sending.get();::close(fds[0]);
        Check(waiting&&charged,"unconsumed slow socket retains body and distinct wire storage");
        Check(abort?!sent:(sent&&received==encoded),"observed send exit and exact wire");
    }
    wire={};
    http::HttpRequest headers;
    headers.headers["OrIgIn"]=std::string(30000,'o');
    Check(http::AdmitVisualWire(response,&headers,wire)&&wire.bytes()>=8*30000+2*response.body.size(),
          "case-insensitive CORS field bound before wire construction");
    wire={};Check(domain.used()==body,"wire released before body");
    response={};Check(domain.used()==0,"no remaining response reservation");
}
int main()try {
    Exercise(false);Exercise(true);
    Domain domain(8192);auto response=http::ApplicationHttpResponse(ingress::FixedVisualBody("body",domain));
    auto pressure=domain.ReserveOwned(domain.limit()-domain.used());
    Domain::Reservation wire;
    Check(!http::AdmitVisualWire(response,nullptr,wire)&&response.status==503&&!wire.bytes()&&
        response.body.find("visual-search-unavailable")!=std::string::npos,"wire refusal replaces unsent success");
    pressure.reset();Check(domain.used()==0,"failed response leaves no body/wire charge");
    std::cout<<"PASS visual wire checks="<<checks<<"\n";return 0;
}catch(const std::exception& x){std::cerr<<"FAIL "<<x.what()<<" checks="<<checks<<"\n";return 1;}
