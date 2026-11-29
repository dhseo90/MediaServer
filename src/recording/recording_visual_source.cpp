#include "recording/recording_frame_proof.h"
#include "recording/recording_operation_trace.h"
// 파일 용도: file evidence 기반 주기 sample 선택과 현재 원본에서의 실제 임베딩.
#include "recording/recording_visual_source.h"
#include "recording/visual_frame_decoder.h"
#include <algorithm>
#include <array>
#include <cstdio>
#include <new>
#if MEDIA_SERVER_USE_SIGLIP2
#include <glib.h>
#endif
#include <cmath>
#include <cstdio>
#include <limits>
#include <set>
#include <tuple>
namespace recording {
namespace {
bool Fail(std::string* error,const char* reason){if(error)*error=reason;return false;}
std::optional<std::int64_t> Utc(const RecordingSegmentV2& segment,std::int64_t ns){
    std::optional<std::int64_t> result;
    unsigned matches=0;
    for(const auto& m:segment.mappings){
        if(!m.end_pts)continue;
        const __int128 tick=static_cast<__int128>(ns)*segment.time_base_den;
        const __int128 start=static_cast<__int128>(m.start_pts)*segment.time_base_num*1000000000;
        const __int128 end=static_cast<__int128>(*m.end_pts)*segment.time_base_num*1000000000;
        if(tick<start||tick>=end)continue;
        ++matches;
        if(m.provenance=="unknown"||!m.utc_start_ns||!m.utc_end_ns||(tick-start)%segment.time_base_den)continue;
        const auto value=static_cast<__int128>(*m.utc_start_ns)+(tick-start)/segment.time_base_den;
        if(value<0||value<*m.utc_start_ns||value>=*m.utc_end_ns||value>=std::numeric_limits<std::int64_t>::max())continue;
        result=static_cast<std::int64_t>(value);
    }
    return matches==1?result:std::nullopt;
}
}
std::optional<std::int64_t> RecordingVisualSource::SampleUtc(const RecordingSegmentV2& segment,std::int64_t ns){return Utc(segment,ns);}
template<class Evidence>
static bool AppendProofSamples(const Evidence& evidence,const RecordingSegmentV2& segment,unsigned period,
    std::vector<VisualSearchDocument>& docs,VisualRowAdmission& admission,std::string* error,
    std::optional<std::int64_t> previous) {
    using Sample = typename std::decay_t<decltype(evidence.samples)>::value_type;
    if(evidence.samples.size()>SIZE_MAX/sizeof(const Sample*))return Fail(error,"visual-index-capacity");
    auto order_memory=admission.work().Scratch(evidence.samples.size()*sizeof(const Sample*));
    std::vector<const Sample*> ordered;
    ordered.reserve(evidence.samples.size());
    for(const auto& sample:evidence.samples)if(sample.original_pts_ns>=0&&sample.native_pts>=evidence.edit_media_time)ordered.push_back(&sample);
    std::sort(ordered.begin(),ordered.end(),[](const auto* a,const auto* b){return a->original_pts_ns<b->original_pts_ns;});
    for(std::size_t i=1;i<ordered.size();++i)if(ordered[i-1]->original_pts_ns==ordered[i]->original_pts_ns)return Fail(error,"visual-ambiguous-source-frame");
    if(ordered.empty())return Fail(error,"visual-unsupported-source");
    for(const auto* sample:ordered){
        if(previous&&static_cast<__int128>(sample->original_pts_ns)-*previous<static_cast<__int128>(period)*1000000000)continue;
        if(docs.size()>=20000)return Fail(error,"visual-index-capacity");
        const auto staging_bytes=sizeof(VisualSearchDocument)+512+
            4*(2*segment.segment_id.size()+segment.channel_id.size()+segment.checksum_sha256.size()+sample->sample_sha256.size());
        auto staging=admission.work().Scratch(staging_bytes);
        VisualSearchDocument doc;
        doc.id="frame:"+std::to_string(segment.segment_id.size())+":"+segment.segment_id+":"+std::to_string(sample->original_pts_ns);
        doc.channel_id=segment.channel_id;doc.segment_id=segment.segment_id;doc.media_sha256=segment.checksum_sha256;
        // frame_sha256은 저장된 압축 AU의 hash다. RGB hash나 frame 고유성 주장으로 바꾸지 않는다.
        doc.frame_sha256=sample->sample_sha256;doc.media_pts=sample->original_pts_ns;
        doc.utc_ns=Utc(segment,doc.media_pts);if(!admission.Append(docs,std::move(doc)))return Fail(error,"visual-index-capacity");
        previous=sample->original_pts_ns;
    }
    if(error)error->clear();return true;
}
static bool AppendSamples(const RecordingSegmentV2& segment,const RecordingSourceBindingV1& binding,
    unsigned period,std::vector<VisualSearchDocument>& docs,VisualRowAdmission& admission,
    std::string* error,std::optional<std::int64_t> previous){
    if(period<1||period>3600)return Fail(error,"visual-invalid-sample-period");
    if(segment.container!="mp4"||segment.video_codecs!=std::vector<std::string>{"h264"}||
        segment.size_bytes>512ULL*1024*1024||!HasFrameProof(binding)||
        !ValidateRecordingSourceBindingForSegment(binding,segment,error))return Fail(error,"visual-unsupported-source");
    return VisitFrameProof(binding,[&](const auto& evidence) {
        return AppendProofSamples(evidence,segment,period,docs,admission,error,previous);
    });
}
bool RecordingVisualSource::SelectSamples(const RecordingSegmentV2& segment,const RecordingSourceBindingV1& binding,
    unsigned period,std::vector<VisualSearchDocument>* output,std::string* error,std::optional<std::int64_t> previous){
    if(!output)return Fail(error,"visual-invalid-sample-period");
    VisualBuildReservation work({});
    VisualRowAdmission admission(work);
    std::vector<VisualSearchDocument> docs;
    if(!AppendSamples(segment,binding,period,docs,admission,error,previous))return false;
    *output=std::move(docs);return true;
}
bool RecordingVisualSource::Collect(const std::vector<std::string>& channels,unsigned period,
    std::vector<VisualSearchDocument>* output,std::map<std::string,VisualSourceCoverage>* coverage,
    std::string* error,const std::function<bool()>& cancelled,VisualBuildReservation* supplied)const{
    if(!output||!coverage||channels.empty()||channels.size()>8||period<1||period>3600)return Fail(error,"visual-invalid-source-scope");
    std::optional<VisualBuildReservation> local;
    if(!supplied)supplied=&local.emplace(VisualIndexLimits{},catalog_.SearchResidency());
    VisualRowAdmission admission(*supplied);
    std::size_t channel_bytes=0;
    for(const auto& channel:channels) {
        if(!ValidateRecordingReferenceId(channel,nullptr))return Fail(error,"visual-invalid-source-scope");
        channel_bytes+=sizeof(VisualSourceCoverage)+256+4*channel.size();
    }
    auto channel_memory=supplied->Scratch(channel_bytes);
    std::set<std::string> allowed(channels.begin(),channels.end());
    RecordingCatalogStatusSnapshot status;if(!catalog_.SnapshotStatusImpl(&status,error,false))return false;
    std::map<std::string,VisualSourceCoverage> counts;for(const auto& c:allowed)counts[c]={};
    std::vector<VisualSearchDocument> docs;
    std::vector<RecordingCatalog::VisualSourceKey> ordered;std::map<std::string,std::size_t> legacy;
    std::uint64_t instance=0;
    if(!catalog_.CaptureVisualSourceKeys(allowed,&ordered,&legacy,error,true,&instance))return false;
    if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
    for(const auto& [channel,count]:legacy){counts[channel].examined_segments+=count;counts[channel].unsupported_segments+=count;}
    std::sort(ordered.begin(),ordered.end(),[](const auto& a,const auto& b){
        return std::tie(a.channel,a.epoch,a.start,a.id)<std::tie(b.channel,b.epoch,b.start,b.id);
    });
    const RecordingCatalog::VisualSourceKey* last_key=nullptr;
    std::optional<std::int64_t> last_pts;
    for(const auto& key:ordered){
        if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
        RecordingSegmentV2 segment;RecordingCatalog::SourceBindingHandle binding;bool finalized=false,retired=false;
        if(!catalog_.ReadVisualSource(key,instance,&segment,&binding,&finalized,&retired,error)){
            // 원본 식별자를 기록하지 않고 Catalog lock 밖에서 실패 지점만 남긴다.
            if(latency::SubcostEnabled()&&error&&*error=="visual-source-changed")
                std::fprintf(stderr,"[visual-collection-invalidated] site=source-key sequence=%lld\n",static_cast<long long>(key.order));
            return false;
        }
        if(retired&&latency::SubcostEnabled())
            std::fprintf(stderr,"[visual-retired-order] sequence=%lld\n",static_cast<long long>(key.order));
        auto& count=counts[segment.channel_id];++count.examined_segments;
        if(!finalized)continue;
        const auto before=docs.size();
        const auto previous=last_key && last_key->channel==key.channel && last_key->epoch==key.epoch?last_pts:std::nullopt;
        std::string reason;
        if(!binding||!AppendSamples(segment,*binding,period,docs,admission,&reason,previous)){
            if(reason=="visual-index-capacity")return Fail(error,"visual-index-capacity");
            ++count.unsupported_segments;continue;
        }
        for(auto i=before;i<docs.size();++i){
            docs[i].collection_instance=instance;
            docs[i].collection_order=key.order;
        }
        if(docs.size()>before){last_key=&key;last_pts=docs.back().media_pts;}
        count.representative_frames+=docs.size()-before;
    }
    if(!catalog_.ValidateStatusSnapshot(status)){
        if(latency::SubcostEnabled())
            std::fputs("[visual-collection-invalidated] site=checkpoint-token\n",stderr);
        return Fail(error,"visual-source-changed");
    }
    *output=std::move(docs);*coverage=std::move(counts);if(error)error->clear();return true;
}
bool RecordingVisualSource::IsRetiringSource(const VisualSearchDocument& doc) const {
    std::lock_guard lock(catalog_.mu_);
    if(!doc.event_id.empty() || !doc.collection_instance || doc.collection_order<=0 || !catalog_.opened_ ||
       catalog_.search_instance_!=doc.collection_instance || !catalog_.CanReadLocked(nullptr))return false;
    const auto row=catalog_.segments_v2_.find(doc.segment_id);
    return row!=catalog_.segments_v2_.end() && row->second.segment_id==doc.segment_id &&
        row->second.channel_id==doc.channel_id && row->second.order_sequence==doc.collection_order &&
        row->second.checksum_sha256==doc.media_sha256 &&
        catalog_.EffectiveLifecycleV2Locked(doc.segment_id,true)==RecordingLifecycle::DeletionPending;
}
bool RecordingVisualSource::ConfirmRetiredSource(const VisualSearchDocument& doc) const {
    if(!doc.event_id.empty())return false;
    std::lock_guard lock(catalog_.mu_);
    if(!catalog_.opened_ || !doc.collection_instance || doc.collection_order<=0 ||
       catalog_.search_instance_!=doc.collection_instance || !catalog_.CanReadLocked(nullptr) ||
       catalog_.segments_v2_.count(doc.segment_id))return false;
    // Availability/encoder 오류만으로 대상을 제외하지 않는다. 삭제 mutation에서
    // 가져온 원래 미디어의 channel, ID, SHA가 이 문서와 일치해야 한다.
    RecordingTombstoneV2 tomb;
    std::string error;
    try{
        if(!catalog_.RetiredLocked(doc.segment_id) || !catalog_.AcquireRetiredV2Locked(doc.segment_id,&tomb,&error))return false;
    }catch(const std::exception&){return false;}
    return tomb.segment.segment_id==doc.segment_id&&tomb.segment.channel_id==doc.channel_id&&
        tomb.segment.order_sequence==doc.collection_order && tomb.segment.checksum_sha256==doc.media_sha256;
}
bool RecordingVisualSource::Resolve(const VisualSearchDocument& doc,SearchSeekTarget* seek,
    std::unique_ptr<ResolvedRecordingMedia>* output,std::string* error,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline)const{
    const auto expired=[&]{return std::chrono::steady_clock::now()>=deadline||(cancelled&&cancelled());};
    if(expired())return Fail(error,"visual-cancelled");
    if(!seek||!output||doc.time_base_num!=1||doc.time_base_den!=1000000000)return Fail(error,"visual-invalid-frame-reference");
    if(!CurrentDocument(doc,error))return false;
    MediaInspectionOptions options;options.deadline=deadline;options.cancelled=cancelled;
    auto media=reader_.ResolveMedia(doc.channel_id,doc.segment_id,std::move(options));if(!media)return Fail(error,expired()?"visual-cancelled":"visual-source-unavailable");
    SearchSeekTarget target;RecordingSearchReader search(catalog_,reader_);
    if(!search.SourceSeek(doc.channel_id,doc.segment_id,doc.media_pts,1,1000000000,&target,error,media.get(),cancelled,deadline))return false;
    if(expired())return Fail(error,"visual-cancelled");
    *seek=std::move(target);*output=std::move(media);if(error)error->clear();return true;
}
bool RecordingVisualSource::CurrentDocument(const VisualSearchDocument& doc,std::string* error) const {
    if(!doc.event_id.empty()){
        VisualSearchDocument current;
        if(!SnapshotDocument(doc.event_id,doc.channel_id,&current,error)||current.id!=doc.id||current.segment_id!=doc.segment_id||
            current.media_sha256!=doc.media_sha256||current.frame_sha256!=doc.frame_sha256||current.media_pts!=doc.media_pts)
            return Fail(error,"visual-snapshot-changed");
    }
    const auto segment=catalog_.FindSegmentV2ById(doc.segment_id);
    if(!segment||segment->channel_id!=doc.channel_id||segment->checksum_sha256!=doc.media_sha256)return Fail(error,"visual-source-unavailable");
    const auto binding=catalog_.FindSourceBinding(doc.segment_id);
    if(!binding||!HasFrameProof(*binding)||!MatchesFrameProof(*binding,doc.media_pts,doc.frame_sha256))
        return Fail(error,"visual-source-unavailable");
    return true;
}
std::unique_ptr<RecordingVisualSource::PreparedSource> RecordingVisualSource::Prepare(const VisualSearchDocument& doc,
    std::string* error,const std::function<bool()>& cancelled,std::chrono::steady_clock::time_point deadline,bool index_build) const {
    RecordingSearchReader search(catalog_,reader_);
    bool missing=false;
    auto source=search.PrepareSource(doc.channel_id,doc.segment_id,error,cancelled,deadline,index_build?&missing:nullptr);
    if(!source && missing && error && !(cancelled&&cancelled()) && ConfirmRetiredSource(doc))
        *error="visual-source-retired";
    return source;
}
std::unique_ptr<RecordingVisualSource::PreparedSource> RecordingVisualSource::PrepareResolved(
    const VisualSearchDocument& doc,SearchSeekTarget* target,std::string* error,
    const std::function<bool()>& cancelled,std::chrono::steady_clock::time_point deadline) const {
    if(!doc.event_id.empty()||!target||doc.time_base_num!=1||doc.time_base_den!=1000000000){
        Fail(error,"visual-invalid-frame-reference");return {};
    }
    RecordingSearchReader search(catalog_,reader_);
    return search.PrepareSourceAndSeek(doc.channel_id,doc.segment_id,doc.media_sha256,doc.media_pts,
        doc.frame_sha256,target,error,cancelled,deadline);
}
bool RecordingVisualSource::ResolvePrepared(const VisualSearchDocument& doc,const PreparedSource& prepared,
    SearchSeekTarget* seek,std::string* error,const std::function<bool()>& cancelled,std::chrono::steady_clock::time_point deadline) const {
    if(std::chrono::steady_clock::now()>=deadline||(cancelled&&cancelled()))return Fail(error,"visual-cancelled");
    if(!seek||doc.time_base_num!=1||doc.time_base_den!=1000000000||!prepared.Matches(doc.channel_id,doc.segment_id,doc.media_sha256))
        return Fail(error,"visual-invalid-frame-reference");
    if(!prepared.MatchesFrame(doc.media_pts,doc.frame_sha256)||(!doc.event_id.empty()&&!CurrentDocument(doc,error)))return Fail(error,"visual-source-unavailable");
    RecordingSearchReader search(catalog_,reader_);
    return search.SourceSeekPrepared(prepared,doc.media_pts,1,1000000000,seek,error,cancelled,deadline);
}
struct RecordingVisualSource::IndexBuild::Table {
    struct Entry {
        std::array<unsigned char,32> digest{};
        int width=0,height=0;
        std::array<float,analysis::Siglip2Encoder::kEmbeddingDimension> embedding{};
    };
    // 충돌은 재추론으로 처리한다. GPU/ORT 세션, 파일, RGB 또는 다른 세대의 참조는 보관하지 않는다.
    std::array<Entry,512> entries;
};
RecordingVisualSource::IndexBuild::IndexBuild(SearchModelResidency& residency,const analysis::Siglip2Encoder& encoder)
    :encoder_(encoder) {
#if MEDIA_SERVER_USE_SIGLIP2
    auto ticket=residency.ReserveOwned(sizeof(Table),SearchModelResidency::Category::Preparation);
    if(ticket){
        table_.reset(new(std::nothrow) Table);
        if(table_)table_memory_=std::move(*ticket);
    }
#else
    (void)residency;
#endif
}
RecordingVisualSource::IndexBuild::~IndexBuild(){
    if(latency::SubcostEnabled())std::fprintf(stderr,"[visual-build-inference] reused=%zu computed=%zu\n",reused_,computed_);
}
std::unique_ptr<RecordingVisualSource::PreparedImage> RecordingVisualSource::PrepareIndexImage(
    const VisualSearchDocument& doc,IndexBuild& build,std::string* error,const std::function<bool()>& cancelled) const {
    if(!doc.event_id.empty())return PrepareImage(doc,error,cancelled);
    if(doc.time_base_num!=1 || doc.time_base_den!=1000000000 || (cancelled && cancelled())){
        Fail(error,doc.time_base_num!=1 || doc.time_base_den!=1000000000 ? "visual-invalid-frame-reference":"visual-cancelled");
        return {};
    }
    if(build.last_ && build.last_->Matches(doc.channel_id,doc.segment_id,doc.media_sha256))
        return PrepareImage(doc,error,cancelled,build.last_.get());
    build.last_.reset();
    SearchSeekTarget seek;
    bool missing=false;
    RecordingSearchReader search(catalog_,reader_);
    // 인증된 fd·파일 proof·현재 binding과 최초 seek를 같은 준비 호출에서 얻는다.
    build.last_=search.PrepareSourceAndSeek(doc.channel_id,doc.segment_id,doc.media_sha256,doc.media_pts,
        doc.frame_sha256,&seek,error,cancelled,std::chrono::steady_clock::time_point::max(),&missing);
    if(!build.last_){
        if(missing && !(cancelled && cancelled())){
            if(IsRetiringSource(doc))Fail(error,"visual-source-retiring");
            else if(ConfirmRetiredSource(doc))Fail(error,"visual-source-retired");
        }
        return {};
    }
    return PrepareImageImpl(doc,error,cancelled,build.last_.get(),&seek);
}
std::unique_ptr<RecordingVisualSource::PreparedImage> RecordingVisualSource::PrepareImage(
    const VisualSearchDocument& doc,std::string* error,const std::function<bool()>& cancelled,const PreparedSource* prepared)const{
    return PrepareImageImpl(doc,error,cancelled,prepared,nullptr);
}
std::unique_ptr<RecordingVisualSource::PreparedImage> RecordingVisualSource::PrepareImageImpl(
    const VisualSearchDocument& doc,std::string* error,const std::function<bool()>& cancelled,
    const PreparedSource* prepared,const SearchSeekTarget* initial)const{
    if(cancelled&&cancelled()){Fail(error,"visual-cancelled");return {};}
    const auto owner=catalog_.SearchResidency();
    // Identity는 embedding 없이 복사한다. 기존 문서 문자열 상한을 인계에도 적용한다.
    std::size_t bytes=sizeof(PreparedImage);
    for(const auto* s:{&doc.id,&doc.channel_id,&doc.segment_id,&doc.event_id,&doc.media_sha256,&doc.frame_sha256}){
        if(s->size()>1024){Fail(error,"visual-invalid-frame-reference");return {};}bytes+=4*(s->size()+1);}
    auto reserved=owner->ReserveOwned(bytes,SearchModelResidency::Category::Preparation);
    if(!reserved){Fail(error,"recording-resource-unavailable");return {};}
    auto result=std::unique_ptr<PreparedImage>(new PreparedImage);
    result->metadata_memory_=std::move(*reserved);result->source_=this;
    auto& identity=result->identity_;
    identity.id=doc.id;identity.channel_id=doc.channel_id;identity.segment_id=doc.segment_id;identity.event_id=doc.event_id;
    identity.media_sha256=doc.media_sha256;identity.frame_sha256=doc.frame_sha256;identity.media_pts=doc.media_pts;
    identity.time_base_num=doc.time_base_num;identity.time_base_den=doc.time_base_den;identity.utc_ns=doc.utc_ns;
    if(!doc.event_id.empty()){
        if(!PrepareSnapshotImage(doc,result.get(),error,cancelled))return {};
    }else{
        SearchSeekTarget seek;std::unique_ptr<ResolvedRecordingMedia> media;
        if(prepared){
            if(initial)seek=*initial;
            else if(!ResolvePrepared(doc,*prepared,&seek,error,cancelled,std::chrono::steady_clock::time_point::max()))return {};
            result->hold_=prepared->Hold();
        }else{
            if(!Resolve(doc,&seek,&media,error,cancelled))return {};
            result->hold_=std::move(media);
        }
        const long double ns=static_cast<long double>(seek.seconds)*1000000000;
        if(!std::isfinite(ns)||ns<0||ns>=std::ldexp(1.0L,63)){Fail(error,"visual-invalid-frame-reference");return {};}
        latency::VisualPhase decode("image-decode");
        if(!DecodeVisualFrame(result->hold_->fd(),result->hold_->size_bytes(),std::llround(ns),&result->frame_,error,
            cancelled,5000,StoredVisualIndexDecodePolicy(),owner,&result->rgb_memory_))return {};
    }
    if(cancelled&&cancelled()){Fail(error,"visual-cancelled");return {};}
    if(error)error->clear();return result;
}
bool RecordingVisualSource::EncodePreparedImage(VisualSearchDocument* doc,std::unique_ptr<PreparedImage> input,
    analysis::Siglip2Encoder& encoder,std::string* error,const std::function<bool()>& cancelled,const VisualBuildReservation* candidate,IndexBuild* build)const{
    if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
    if(!doc||!input||input->source_!=this)return Fail(error,"visual-invalid-frame-reference");
    const auto& id=input->identity_;
    if(doc->id!=id.id||doc->channel_id!=id.channel_id||doc->segment_id!=id.segment_id||doc->event_id!=id.event_id||
       doc->media_sha256!=id.media_sha256||doc->frame_sha256!=id.frame_sha256||doc->media_pts!=id.media_pts||
       doc->time_base_num!=id.time_base_num||doc->time_base_den!=id.time_base_den||doc->utc_ns!=id.utc_ns)
        return Fail(error,"visual-invalid-frame-reference");
    // 기존 resize RGB + FP32 입력 + 결과 vector. ORT 내부 arena는 기존 RSS 관측과 별개다.
    constexpr std::size_t pixels=3*analysis::Siglip2Encoder::kImageSize*analysis::Siglip2Encoder::kImageSize;
    auto tensor=catalog_.SearchResidency()->ReserveOwned(pixels*(sizeof(float)+1)+(candidate?0:768*sizeof(float)),SearchModelResidency::Category::Preparation);
    if(!tensor)return Fail(error,"recording-resource-unavailable");
    const auto& frame=input->frame_;
#if MEDIA_SERVER_USE_SIGLIP2
    IndexBuild::Table::Entry* slot=nullptr;
    std::array<unsigned char,32> digest{};
    // 디코드와 원본 재검증 뒤의 RGB 전체에만 적용한다. 압축 AU의 동일성만으로 재사용하지 않는다.
    if(build && build->table_ && &build->encoder_==&encoder && doc->event_id.empty()){
        std::unique_ptr<GChecksum,decltype(&g_checksum_free)> hash(g_checksum_new(G_CHECKSUM_SHA256),g_checksum_free);
        if(hash){
            g_checksum_update(hash.get(),frame.rgb.data(),frame.rgb.size());
            gsize size=digest.size();
            g_checksum_get_digest(hash.get(),digest.data(),&size);
            auto& entries=build->table_->entries;
            slot=&entries[(std::size_t(digest[0])*256+digest[1])%entries.size()];
            if(slot->width==frame.width && slot->height==frame.height && slot->digest==digest){
                if(cancelled && cancelled())return Fail(error,"visual-cancelled");
                doc->embedding.assign(slot->embedding.begin(),slot->embedding.end());
                ++build->reused_;
                if(error)error->clear();
                return true;
            }
        }
    }
#else
    (void)build;
#endif
    if(build)++build->computed_;
    auto embedding=encoder.EncodeRgb(frame.rgb.data(),frame.width,frame.height,std::size_t(frame.width)*3);
    if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
#if MEDIA_SERVER_USE_SIGLIP2
    if(slot && embedding.size()==slot->embedding.size()){
        std::copy(embedding.begin(),embedding.end(),slot->embedding.begin());
        slot->width=frame.width;slot->height=frame.height;slot->digest=digest;
    }
#endif
    doc->embedding=std::move(embedding);
    if(error)error->clear();return true;
}
bool RecordingVisualSource::Encode(VisualSearchDocument* doc,analysis::Siglip2Encoder& encoder,
    std::string* error,const std::function<bool()>& cancelled,const PreparedSource* prepared)const{
    if(!doc)return Fail(error,"visual-invalid-frame-reference");
    auto image=PrepareImage(*doc,error,cancelled,prepared);if(!image)return false;
    return EncodePreparedImage(doc,std::move(image),encoder,error,cancelled);
}
} // namespace recording
