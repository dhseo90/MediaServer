// 파일 용도: 녹화 Writer의 GStreamer 객체 해제를 확인한다.

#include <array>
#include <atomic>
#include <condition_variable>
#include <future>
#include <iostream>
#include <memory>
#include <mutex>
#include <new>
#include <thread>
#include <vector>
#include <cstdlib>
#include <cstring>
#include <gst/gst.h>
#include <gst/app/gstappsrc.h>
#include <gst/app/gstappsink.h>
struct Life { GstElement* p{}; std::atomic<bool> dead{false}; };
std::array<Life,128> lives; unsigned made=0,calls=0,failAt=0;
GstElement* Track(GstElement* p){if(p){if(made==lives.size())std::abort();auto& x=lives[made++];x.p=p;g_object_weak_ref(G_OBJECT(p),+[](gpointer d,GObject*){static_cast<Life*>(d)->dead=true;},&x);}return p;}
GstElement* TestMake(const char* factory,const char* name){if(++calls==failAt)return nullptr;return Track(gst_element_factory_make(factory,name));}
GstElement* TestPipeline(const char* name){if(++calls==failAt)return nullptr;return Track(gst_pipeline_new(name));}
unsigned Alive(){unsigned n=0;for(unsigned i=0;i<made;i++)n+=!lives[i].dead;return n;}
void ReclaimObserved(){for(unsigned i=0;i<made;i++)if(!lives[i].dead&&GST_OBJECT_PARENT(lives[i].p)==nullptr)gst_object_unref(lives[i].p);}
void Need(bool b,const char* reason){if(!b)throw std::runtime_error(reason);}
#include "recording/shutdown_diagnostic.h"
#include "recording/recording_state_trace.h"
#include "recording/recording_latency_trace.h"
#include "recording/gstreamer_segment_writer.h"
#include "recording/retention_coordinator.h"
#include "recording/recording_finalize_recovery.h"
#include "recording/recording_catalog.h"
#include "recording/recording_writer_time_state.h"
#include "recording/recording_write_boundaries.h"
#include "recording/recording_file_evidence.h"
#include <iostream>
#include <chrono>
#include <atomic>
#include <algorithm>
#include <cctype>
#include <fstream>
#include <iomanip>
#include <limits>
#include <mutex>
#include <sstream>
#include <fcntl.h>
#include <gst/app/gstappsrc.h>
#include <gst/gst.h>
#include <glib.h>
#include <sys/stat.h>
#include <unistd.h>

bool failBuffer=false;unsigned buffers=0,bufferFinals=0;
GstBuffer* TestBuffer(GstAllocator* a,gsize n,GstAllocationParams* p){if(failBuffer)return nullptr;auto* b=gst_buffer_new_allocate(a,n,p);if(b){++buffers;gst_mini_object_weak_ref(GST_MINI_OBJECT(b),+[](gpointer,GstMiniObject*){++bufferFinals;},nullptr);}return b;}
#define gst_element_factory_make TestMake
#define gst_pipeline_new TestPipeline
#define gst_buffer_new_allocate TestBuffer
#include PRODUCT_SOURCE
#undef gst_element_factory_make
#undef gst_pipeline_new
#undef gst_buffer_new_allocate
int main(int argc,char** argv){gst_init(nullptr,nullptr);if(argc<3)return 2;failAt=std::stoul(argv[1]);bool ok=true;std::string reason;
 try{recording::GStreamerSegmentWriter::Options opts{argv[2],1000};recording::GStreamerSegmentWriter w(opts);media::TrackInfo t;t.kind=media::MediaKind::Video;t.codec=media::CodecId::H264;t.track_id="v";media::StreamDescriptor d;d.tracks.push_back(t);std::string error;Need(w.Start("fixture","epoch",d,{},&error),"writer-start");media::Packet p;p.kind=t.kind;p.codec=t.codec;p.track_id="v";p.is_key_frame=true;p.payload={0,0,0,1,0x65,0x88,0x84};if(argc>3)failBuffer=true;auto result=w.PushObserved(p,1000);auto stopped=w.StopObserved();
 Need(stopped.accepted==0,"failure-must-not-accept");Need(stopped.outcome==recording::StopOutcome::Failed,"failure-must-not-pass-stop");Need(Alive()==0,"writer-partial-element-retained");Need(buffers==bufferFinals,"writer-buffer-retained");w.Stop();
 }catch(const std::exception& e){ok=false;reason=e.what();}
 auto retained=Alive();ReclaimObserved();std::cout<<(ok?"PASS":"FAIL")<<" created="<<made<<" retained="<<retained<<" buffers="<<buffers<<" bufferFinals="<<bufferFinals<<" reason="<<reason<<'\n';return ok?0:1;}
