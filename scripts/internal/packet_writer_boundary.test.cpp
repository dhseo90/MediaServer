// 파일 용도: 기존 R116 MarkerCases를 동일 assertion으로 재사용한 직접 영향 검사.
#define main managed_writer_existing_main
#include "recording_managed_writer_smoke.cpp"
#undef main
#include "core/shared_stream.h"
#include <future>
namespace {
void Need(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
struct Release {
 std::shared_ptr<core::SharedStream> stream;std::mutex& mu;std::condition_variable& cv;bool& resume;
 ~Release(){ {std::lock_guard lock(mu);resume=true;}cv.notify_all();stream->StopSource();stream->StopAllSubscribers(); }
};
void MarkerCases(const std::filesystem::path& root,const std::filesystem::path& input){
 std::filesystem::create_directories(root);const auto encoded=MixedInput(root,input);
 for(unsigned mode=0;mode<2;++mode){auto packets=encoded;
  if(mode==0)packets.packets[15].recorder_video_discontinuity=true;
  else packets.packets[15].observation->discont=true;
  Store store(root/("marker-"+std::to_string(mode)));Need(Run(store,packets),"marker-writer");
  std::set<std::uint64_t> actual;for(const auto& segment:store.Segments()){auto binding=store.catalog.FindSourceBinding(segment.segment_id);Need(bool(binding),"marker-binding");for(const auto& sample:binding->samples)actual.insert(sample.ordinal);}
  std::set<std::uint64_t> expected;for(unsigned i=1;i<=120;++i)if(i<=15||i>=31)expected.insert(i);
  Need(actual==expected,"independent-marker-with-contiguous-ordinals");std::string error;Need(store.journal.Finish(&error),"marker-finish");
 }
 for(bool videoLoss:{true,false}){
  auto stream=std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File,"fixture"});
  std::mutex mu;std::condition_variable cv;bool resume=false,entered=false;unsigned videos=0,notices=0,audio=0;bool timeout=false;
  Release release{stream,mu,cv,resume};
  Need(stream->AddRecordingSubscriber("recorder",[&](const media::Packet& packet){std::unique_lock lock(mu);if(packet.kind==media::MediaKind::Video){++videos;notices+=packet.recorder_video_discontinuity;}else ++audio;
   if(!entered){entered=true;cv.notify_all();if(!cv.wait_for(lock,std::chrono::seconds(5),[&]{return resume;}))timeout=true;}}),"marker-subscriber");
  auto video=encoded.packets.front();stream->FanOut(video);
  {std::unique_lock lock(mu);Need(cv.wait_for(lock,std::chrono::seconds(5),[&]{return entered;}),"marker-entered");}
  auto sound=video;sound.kind=media::MediaKind::Audio;
  stream->FanOut(videoLoss?video:sound);
  for(unsigned i=0;i<254;++i)stream->FanOut(sound);
  stream->FanOut(video);stream->FanOut(sound);
  Need(stream->DroppedPacketCount("recorder")==1,"marker-exact-drop");
  {std::lock_guard lock(mu);resume=true;}cv.notify_all();stream->RemoveSubscriber("recorder");
  Need(!timeout&&videos==2&&audio==255&&notices==(videoLoss?1U:0U),"audio-before-video-loss-notice");
 }
 std::cout<<"[R116-markers] PASS delivery-only/source-only/video-loss/audio-loss\n";
}

}
int main(int argc,char** argv){if(argc!=2)return 2;try{gst_init(nullptr,nullptr);MarkerCases(argv[1],{});return 0;}catch(const std::exception& e){std::cerr<<"[packet-writer-failure] "<<e.what()<<'\n';return 1;}}
