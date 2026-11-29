#pragma once
// 파일 용도: 파싱 이후의 실제 용량과 단조 시각의 도착을 사용한다. 인코더 목표치는 증거에 포함하지 않는다.
#include "core/shared_stream.h"
#include "vp01_native_peer.h"
#include <fstream>
#include <limits>
#include <cmath>
#include <set>
namespace vp01 {
struct Envelope {
 struct Row{std::uint64_t mono,capacity,size;std::int64_t pts,dts;bool idr;std::uint64_t ordinal;};
 std::vector<Row> rows;std::string first_failure,caps,generation;unsigned nal_width=0;
 std::uint64_t total=0,peak_au=0,peak_config=0,peak_gop=0,gop=0,idrs=0,configs=0,last_key_index=0,max_key_interval=0;
 std::uint64_t missing_original_pts=0,missing_original_dts=0,last_ordinal=0;
 long double min_candidate=std::numeric_limits<long double>::infinity(),peak_burst=0;
 void Fail(const std::string& why){if(first_failure.empty())first_failure=why;}
 void Descriptor(const core::SharedStream& stream){
  auto descriptor=stream.descriptor();if(!descriptor){Fail("descriptor-missing");return;}
  for(const auto& track:descriptor->tracks)if(track.kind==media::MediaKind::Video){caps=track.caps_string;auto* c=gst_caps_from_string(caps.c_str());if(!c){Fail("caps-invalid");return;}auto* st=gst_caps_get_structure(c,0);int w=0,h=0,num=0,den=0,depth=0;const char* profile=gst_structure_get_string(st,"profile");
   if(!gst_structure_has_name(st,"video/x-h264")||!gst_structure_get_int(st,"width",&w)||w!=1280||!gst_structure_get_int(st,"height",&h)||h!=720)Fail("codec-resolution");
   if(!profile||(std::string(profile)!="baseline"&&std::string(profile)!="constrained-baseline"))Fail("baseline-profile");
   if(!gst_structure_get_fraction(st,"framerate",&num,&den)||den<=0||num!=15*den)Fail("fps");
   if(gst_structure_get_int(st,"bit-depth-luma",&depth)&&depth!=8)Fail("bit-depth");
   const auto* v=gst_structure_get_value(st,"codec_data");if(v&&GST_VALUE_HOLDS_BUFFER(v)){auto* b=gst_value_get_buffer(v);guint8 first[5];if(gst_buffer_extract(b,0,first,5)==5&&first[0]==1)nal_width=(first[4]&3)+1;}
   gst_caps_unref(c);return;
  }Fail("video-track-missing");
 }
 void Add(const core::SharedStream& stream,const media::Packet& p){
  if(caps.empty())Descriptor(stream);if(p.kind!=media::MediaKind::Video){Fail("unexpected-nonvideo");return;}
  const auto now=Mono();bool vcl=false,idr=false;std::size_t pos=0;const auto& data=p.payload;
  if(nal_width){while(pos+nal_width<=data.size()){std::size_t n=0;for(unsigned j=0;j<nal_width;++j)n=(n<<8)|data[pos++];if(!n||n>data.size()-pos){Fail("avc-framing");break;}const auto type=data[pos]&31;vcl|=type==1||type==5;idr|=type==5;pos+=n;}}
  else {for(std::size_t i=0;i+3<data.size();++i)if(data[i]==0&&data[i+1]==0&&data[i+2]==1){const auto type=data[i+3]&31;vcl|=type==1||type==5;idr|=type==5;}}
  if(idr!=p.is_key_frame)Fail("idr-flag-mismatch");
  const auto cap=p.payload.capacity();if(vcl){peak_au=std::max<std::uint64_t>(peak_au,cap);if(cap>262144)Fail("AU-capacity");}else{++configs;peak_config=std::max<std::uint64_t>(peak_config,cap);if(cap>16384)Fail("config-capacity");}
  if(!rows.empty()&&vcl&&(p.pts<=rows.back().pts||p.dts<=rows.back().dts))Fail("PTS-DTS-discontinuity");if(p.pts<0||p.dts<0||p.pts!=p.dts)Fail("B-frame-or-invalid-timestamp");
  if(!p.observation||!p.observation->pts_ns)++missing_original_pts;
  if(!p.observation||!p.observation->dts_ns)++missing_original_dts;
  if(p.observation){if(vcl&&last_ordinal&&p.observation->ordinal!=last_ordinal+1)Fail("AU-ordinal-gap-or-duplicate");last_ordinal=p.observation->ordinal;if(generation.empty())generation=p.observation->source_generation;else if(generation!=p.observation->source_generation)Fail("unrequested-source-generation");}
  else Fail("sample-observation-missing");
  if(idr){if(idrs){const auto frames=rows.size()-last_key_index;max_key_interval=std::max<std::uint64_t>(max_key_interval,frames);if(frames>15)Fail("IDR-frame-interval");if(p.pts-rows[last_key_index].pts>1000000000LL)Fail("IDR-duration");}++idrs;last_key_index=rows.size();gop=0;}
  gop+=cap;peak_gop=std::max(peak_gop,gop);if(gop>1048576)Fail("GOP-capacity");if(idrs&&!idr&&last_key_index<rows.size()&&p.pts-rows[last_key_index].pts>1000000000LL)Fail("GOP-duration");
  const long double rate_time=524288.L*static_cast<long double>(now)/1000000000.L;min_candidate=std::min(min_candidate,static_cast<long double>(total)-rate_time);total+=cap;peak_burst=std::max(peak_burst,static_cast<long double>(total)-rate_time-min_candidate);if(peak_burst>262144.L+0.0001L)Fail("arrival-envelope");
  if(vcl)rows.push_back({now,cap,p.payload.size(),p.pts,p.dts,idr,p.observation?p.observation->ordinal:0});
 }
 void Write(const std::string& file)const{std::ofstream out(file);out<<"mono_ns,capacity,size,pts,dts,idr,ordinal\n";for(const auto& r:rows)out<<r.mono<<','<<r.capacity<<','<<r.size<<','<<r.pts<<','<<r.dts<<','<<r.idr<<','<<r.ordinal<<'\n';}
};
}
