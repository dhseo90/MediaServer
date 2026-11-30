#pragma once
// 파일 용도: V2 전용: 실제 H.264 HRD picture-timing이 명시한 zero output delay만 지원.
// Baseline/SPS/PTS만으로 원본 DTS를 추정하지 않는다.
#include <cstdint>
#include <string>
#include <vector>
#include <stdexcept>
namespace recording::dts_v2 {
inline constexpr const char* kSdkProfile="gst-qtmux-h264timestamper-1.28.1-hrd-v2";
inline constexpr const char* kSdkMethod="gst-h264timestamper-1.28.1;hrd-zero-output-delay-v1";
inline void Need(bool ok){if(!ok)throw std::runtime_error("v2-dts-evidence-unknown");}
inline std::string Hex(const std::vector<unsigned char>& bytes){static const char* h="0123456789abcdef";std::string s;for(auto b:bytes){s+=h[b>>4];s+=h[b&15];}return s;}
inline std::vector<unsigned char> Unhex(const std::string& s){Need(s.size()%2==0&&s.size()<=2048);std::vector<unsigned char> b;auto v=[](char c)->int{return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;};for(std::size_t i=0;i<s.size();i+=2){auto a=v(s[i]),z=v(s[i+1]);Need(a>=0&&z>=0);b.push_back((a<<4)|z);}return b;}
inline std::vector<unsigned char> Rbsp(const std::vector<unsigned char>& nal){Need(nal.size()>1);std::vector<unsigned char> b;unsigned zero=0;for(std::size_t i=1;i<nal.size();++i){auto v=nal[i];if(zero>=2&&v==3){Need(i+1<nal.size()&&nal[i+1]<=3);zero=0;continue;}b.push_back(v);zero=v==0?zero+1:0;}return b;}
struct Bits {const std::vector<unsigned char>& b;std::size_t p=0;std::uint32_t Read(unsigned n){Need(n<=32&&p+n<=b.size()*8);std::uint32_t x=0;while(n--){x=(x<<1)|((b[p/8]>>(7-p%8))&1);++p;}return x;}std::uint32_t Ue(){unsigned z=0;while(!Read(1)){Need(++z<31);}return ((1U<<z)-1)+Read(z);}};
struct Sps {std::uint32_t id=0,units=0,scale=0,width=0,height=0;unsigned cpb_bits=0,dpb_bits=0,initial_bits=0,cpb_count=0;bool fixed=false;};
inline Sps ParseSps(const std::vector<unsigned char>& nal){
 Need(nal.size()>1&&(nal[0]&31)==7);auto rb=Rbsp(nal);Bits b{rb};Need(b.Read(8)==66);b.Read(8);b.Read(8);Sps s;s.id=b.Ue();Need(s.id<32);Need(b.Ue()<=12);auto poc=b.Ue();Need(poc==0||poc==2);if(poc==0)Need(b.Ue()<=12);
 Need(b.Ue()<=16);b.Read(1);auto w=b.Ue(),h=b.Ue();Need(w<65535&&h<65535);s.width=(w+1)*16;s.height=(h+1)*16;Need(b.Read(1)==1);b.Read(1);if(b.Read(1)){auto l=b.Ue(),r=b.Ue(),t=b.Ue(),u=b.Ue();Need((uint64_t(l)+r)*2<s.width&&(uint64_t(t)+u)*2<s.height);s.width-=(l+r)*2;s.height-=(t+u)*2;}Need(b.Read(1)==1);
 if(b.Read(1)){auto aspect=b.Read(8);if(aspect==255){b.Read(16);b.Read(16);}}if(b.Read(1))b.Read(1);if(b.Read(1)){b.Read(3);b.Read(1);if(b.Read(1)){b.Read(8);b.Read(8);b.Read(8);}}if(b.Read(1)){b.Ue();b.Ue();}
 Need(b.Read(1)==1);s.units=b.Read(32);s.scale=b.Read(32);s.fixed=b.Read(1);Need(s.units&&s.scale&&s.fixed);
 Need(b.Read(1)==1);auto cpbs=b.Ue();Need(cpbs<=31);s.cpb_count=cpbs+1;b.Read(4);b.Read(4);for(unsigned i=0;i<=cpbs;++i){b.Ue();b.Ue();b.Read(1);}s.initial_bits=b.Read(5)+1;s.cpb_bits=b.Read(5)+1;s.dpb_bits=b.Read(5)+1;b.Read(5);
 Need(b.Read(1)==0);b.Read(1);Need(b.Read(1)==0); // no second HRD or pic_struct extension
 if(b.Read(1)){b.Read(1);b.Ue();b.Ue();b.Ue();b.Ue();Need(b.Ue()==0);b.Ue();}
 return s;
}
struct Timing {std::uint32_t cpb=0,dpb=0;std::string payload_hex,buffering_period_hex;};
inline Timing ParseTiming(const Sps& s,const std::string& payload){auto rb=Unhex(payload);Need(!rb.empty());Bits b{rb};Timing t;t.cpb=b.Read(s.cpb_bits);t.dpb=b.Read(s.dpb_bits);t.payload_hex=payload;Need(t.dpb==0);return t;}
inline void BufferingPeriod(const Sps& s,const std::string& payload){auto rb=Unhex(payload);Need(!rb.empty());Bits b{rb};Need(b.Ue()==s.id);for(unsigned i=0;i<s.cpb_count;++i){b.Read(s.initial_bits);b.Read(s.initial_bits);}}
inline std::vector<std::vector<unsigned char>> Nals(const unsigned char* data,std::size_t bytes,unsigned width){
 Need(width>=1&&width<=4);std::vector<std::vector<unsigned char>> out;std::size_t p=0;while(p<bytes){Need(width<=bytes-p);std::size_t n=0;for(unsigned i=0;i<width;++i)n=(n<<8)|data[p++];Need(n&&n<=bytes-p);out.emplace_back(data+p,data+p+n);p+=n;}return out;
}
inline Timing AuTiming(const Sps& s,const std::vector<std::vector<unsigned char>>& nals){
 Timing found;bool timing=false,vcl=false;std::string bp;for(const auto& nal:nals){Need(!nal.empty());const auto type=nal[0]&31;
  if(type==1||type==5){auto rb=Rbsp(nal);Bits b{rb};b.Ue();const auto slice=b.Ue()%5;Need(slice==0||slice==2);vcl=true;}
  if (type != 6) {
      continue;
  }
  auto rb=Rbsp(nal);std::size_t p=0;while(p<rb.size()&&rb[p]!=0x80){std::size_t kind=0,n=0;while(p<rb.size()&&rb[p]==255){kind+=255;++p;}Need(p<rb.size());kind+=rb[p++];while(p<rb.size()&&rb[p]==255){n+=255;++p;}Need(p<rb.size());n+=rb[p++];Need(n<=rb.size()-p);if(kind==0){Need(bp.empty()&&n<=512);bp=Hex(std::vector<unsigned char>(rb.begin()+p,rb.begin()+p+n));BufferingPeriod(s,bp);}if(kind==1){Need(!timing&&n<=128);std::vector<unsigned char> payload(rb.begin()+p,rb.begin()+p+n);found=ParseTiming(s,Hex(payload));timing=true;}p+=n;}
 }Need(timing&&vcl);found.buffering_period_hex=bp;return found;
}
inline unsigned ValidatePps(const Sps& s,const std::vector<unsigned char>& pps){
 Need(pps.size()>1&&(pps[0]&31)==8);auto rb=Rbsp(pps);Bits b{rb};auto id=b.Ue();Need(id<256&&b.Ue()==s.id);return id;
}
inline void ValidateSdkAu(const std::vector<unsigned char>& sps,const std::vector<unsigned char>& pps,const std::vector<std::vector<unsigned char>>& nals){
 const auto s=ParseSps(sps);Need(s.width==1280&&s.height==720&&uint64_t(s.units)*30==s.scale);const auto id=ValidatePps(s,pps);bool vcl=false;
 for(const auto& nal:nals){Need(!nal.empty());auto type=nal[0]&31;
  if (type == 7) {
      Need(nal == sps);
  }
  if (type == 8) {
      Need(nal == pps);
  }
  if(type==1||type==5){auto rb=Rbsp(nal);Bits b{rb};b.Ue();auto slice=b.Ue()%5;Need((slice==0||slice==2)&&b.Ue()==id);vcl=true;}
 }Need(vcl);
}
} // namespace recording::dts_v2
