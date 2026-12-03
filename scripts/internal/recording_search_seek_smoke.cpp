// 파일 용도: V420-P01/P03 실제 MP4 source evidence와 디코딩 frame seek 대조.
#include "recording_media_test_fixture.h"
#include "recording/recording_search_reader.h"
#include "ingress/recording_application_service.h"
#include "domain/strict_json.h"
#include <cmath>
#include <fstream>
#include <iostream>
namespace {
struct Frame {std::int64_t pts;std::string hash;};
std::vector<Frame> Decode(const std::filesystem::path& path,std::optional<double> seek={}){
    gchar* escaped=g_strescape(path.c_str(),nullptr);
    const std::string launch="filesrc location=\""+std::string(escaped)+"\" ! qtdemux ! h264parse ! avdec_h264 ! videoconvert ! video/x-raw,format=I420 ! appsink name=frames sync=false";
    g_free(escaped);GError* error=nullptr;GstElement* pipeline=gst_parse_launch(launch.c_str(),&error);
    if(error){std::string message=error->message;g_error_free(error);if(pipeline)gst_object_unref(pipeline);throw std::runtime_error(message);}
    GstElement* sink=gst_bin_get_by_name(GST_BIN(pipeline),"frames");std::vector<Frame> result;
    const auto cleanup=[&]{gst_element_set_state(pipeline,GST_STATE_NULL);gst_object_unref(sink);gst_object_unref(pipeline);};
    try{
        gst_element_set_state(pipeline,GST_STATE_PAUSED);
        if(gst_element_get_state(pipeline,nullptr,nullptr,5*GST_SECOND)==GST_STATE_CHANGE_FAILURE)throw std::runtime_error("decode-preroll");
        if(seek&&!gst_element_seek_simple(pipeline,GST_FORMAT_TIME,static_cast<GstSeekFlags>(GST_SEEK_FLAG_FLUSH|GST_SEEK_FLAG_ACCURATE),static_cast<gint64>(*seek*GST_SECOND)))throw std::runtime_error("decode-seek");
        gst_element_set_state(pipeline,GST_STATE_PLAYING);
        for(int i=0;i<128;++i){GstSample* sample=gst_app_sink_try_pull_sample(GST_APP_SINK(sink),5*GST_SECOND);
            if(!sample){if(!gst_app_sink_is_eos(GST_APP_SINK(sink)))throw std::runtime_error("decode-timeout");break;}
            GstBuffer* buffer=gst_sample_get_buffer(sample);GstMapInfo map{};
            if(!gst_buffer_map(buffer,&map,GST_MAP_READ)){gst_sample_unref(sample);throw std::runtime_error("decode-map");}
            gchar* hash=g_compute_checksum_for_data(G_CHECKSUM_SHA256,map.data,map.size);
            result.push_back({static_cast<std::int64_t>(GST_BUFFER_PTS(buffer)),hash});g_free(hash);
            gst_buffer_unmap(buffer,&map);gst_sample_unref(sample);if(seek)break;
        }
        cleanup();return result;
    }catch(...){cleanup();throw;}
}
}
int main(int argc,char**argv){
    if(argc!=2)return 2;
    gst_init(nullptr,nullptr);int pass=0,fail=0;
    const auto check=[&](bool ok,const char* name){std::cout<<(ok?"[pass] ":"[fail] ")<<name<<'\n';ok?++pass:++fail;};
    try{
        Store store(std::filesystem::weakly_canonical(argv[1])/"source");auto input=Encode(12,false,false,160,90,30,250);Shift(input,7000000000ULL);
        recording::GStreamerSegmentWriter::Options options(store.root,10000);options.managed_journal=&store.journal;options.managed_catalog=&store.catalog;options.managed_store_id="probe-store";
        recording::GStreamerSegmentWriter writer(options);std::string error;
        if(!writer.Start("probe-channel","unused",input.descriptor,[](auto,auto,auto*){return false;},&error))throw std::runtime_error(error);
        for(const auto& packet:input.packets)writer.Push(packet,0);
        writer.Stop();
        const auto segments=store.Segments();if(segments.size()!=1)throw std::runtime_error("source-count");const auto& segment=segments.front();
        const auto binding=store.catalog.FindSourceBinding(segment.segment_id);
        check(binding&&binding->file_evidence.has_value(),"30fps source has native file proof");if(!binding||!binding->file_evidence)return 1;
        recording::RecordingReadService read(store.catalog);recording::RecordingSearchReader search(store.catalog,read);recording::SearchSeekTarget target;
        const auto pts=input.packets[5].pts;
        check(search.SourceSeek("probe-channel",segment.segment_id,pts,1,1000000000,&target,&error)&&
            target.sample_ordinal==input.packets[5].observation->ordinal&&std::abs(target.seconds-5.0/30)<1.0/30,
            "source PTS maps to file frame not UTC delta");
        const auto location=store.catalog.FindSegmentMediaLocation(segment.segment_id);if(!location)throw std::runtime_error("location");
        const auto file=location->first/location->second;const auto frames=Decode(file);const auto sought=Decode(file,target.seconds);
        check(frames.size()==12&&sought.size()==1&&sought[0].hash==frames[5].hash&&
            std::abs(sought[0].pts/1e9-target.seconds)<=target.frame_duration_seconds,"actual seek returns independently decoded target frame");
        const auto holds = [&]() -> std::uint64_t {
            for (const auto& row : store.catalog.RetentionSnapshot().candidates)
                if (row.Id() == segment.segment_id) return row.hold_count;
            throw std::runtime_error("missing retention candidate");
        };
        const auto initial_holds = holds();
        // 30fps의 일곱 번째 프레임은 200ms에 시작한다. 관측 UTC는 Shift 이전 축이다.
        constexpr std::int64_t boundary = 1789200000200000000LL;
        constexpr std::int64_t inside = boundary + 16000000;
        recording::TimelineSeekTarget timeline;
        if (!search.TimelineSeek("probe-channel", inside, &timeline, &error))
            throw std::runtime_error("timeline seek: " + error);
        const auto decoded = Decode(file, timeline.target.seconds);
        check(timeline.media && timeline.media->fd() >= 0 && holds() == initial_holds + 1 &&
              timeline.location.segment_id == segment.segment_id && timeline.location.media_pts == 7216000000LL &&
              timeline.location.mapping && timeline.location.mapping->provenance == "estimated" &&
              timeline.location.mapping->uncertainty_ns == 2001000 &&
              timeline.checksum_sha256 == segment.checksum_sha256 && timeline.source_id == segment.source_id &&
              timeline.target.sample_ordinal == 7 && std::abs(timeline.target.seconds - 0.2) < 1e-9 &&
              std::abs(timeline.target.frame_duration_seconds - 1.0 / 30) < 1e-9 &&
              frames.size() == 12 && decoded.size() == 1 && decoded.front().hash == frames[6].hash,
              "timeline UTC interior returns held file and independently decoded frame");
        check(!search.TimelineSeek("probe-channel", boundary, &timeline, &error) &&
              error == "timeline-uncertain" && !timeline.media && holds() == initial_holds,
              "timeline uncertainty crosses frame boundary and releases prior hold");
        check(!search.TimelineSeek("probe-channel", inside, &timeline, &error, [] { return true; }) &&
              error == "seek-cancelled" && !timeline.media && holds() == initial_holds,
              "cancelled timeline selection has no media hold");
        // 위치 조회와 실제 전송 사이에 채널 권한과 파일 상태가 변할 수 있다.
        ingress::RecordingApplicationService app(read,store.catalog,true,{});
        bool permitted = true;
        const auto authorize = [&](const std::string& channel) { return permitted && channel == "probe-channel"; };
        std::unordered_map<std::string,std::string> query{{"channelId","probe-channel"},{"utcNs",std::to_string(inside)}};
        const auto answer = app.TimelineSeek(query,authorize,{});
        ingress::StrictJsonObjectDocument json;
        if (answer.status != 200 || !ingress::ParseStrictJsonObjectDocument(answer.body,&json,&error) ||
            !json.Find("binding") || json.Find("binding")->string_value.size()!=64)
            throw std::runtime_error("missing timeline binding");
        query["binding"] = json.Find("binding")->string_value;
        std::shared_ptr<const recording::ResolvedRecordingMedia> opened;
        const auto transfer = [&] { return app.TimelineSeek(query,authorize,{},&opened).status; };
        check(transfer()==200 && opened && holds()==initial_holds+1,"transfer holds the verified original");
        permitted = false;
        check(transfer()==403 && !opened && holds()==initial_holds,"revoked channel cannot retain or acquire media");
        permitted = true;
        query["utcNs"] = std::to_string(inside+1);
        check(transfer()==410 && !opened && holds()==initial_holds,"binding cannot move even inside the same frame");
        query["utcNs"] = "9223372036854775808";
        check(transfer()==400 && !opened,"out-of-range UTC rejected");
        query["utcNs"] = std::to_string(inside);
        check(search.SourceSeek("probe-channel",segment.segment_id,pts+1,1,1000000000,&target,&error)&&
            target.sample_ordinal==input.packets[5].observation->ordinal,"between-sample time uses exact native interval");
        const auto held=target;
        check(!search.SourceSeek("other",segment.segment_id,pts,1,1000000000,&target,&error)&&target.seconds==held.seconds,"foreign channel rejected without output change");
        check(!search.SourceSeek("probe-channel",segment.segment_id,pts,1,3,&target,&error),"unrepresentable source time unavailable");
        check(!search.SourceSeek("probe-channel",segment.segment_id,99000000000LL,1,1000000000,&target,&error),"outside source unavailable");
        std::filesystem::rename(file,file.string()+".held");const bool missing=!search.SourceSeek("probe-channel",segment.segment_id,pts,1,1000000000,&target,&error);
        check(transfer()==410 && !opened && holds()==initial_holds,"missing file cannot satisfy an earlier transfer");
        std::filesystem::rename(file.string()+".held",file);check(missing,"missing file has no seek proof");
        std::filesystem::rename(file, file.string() + ".original");
        {
            std::ofstream replacement(file, std::ios::binary);
            replacement << std::string(segment.size_bytes, 'x');
            replacement.close();
            if (!replacement || std::filesystem::file_size(file) != segment.size_bytes)
                throw std::runtime_error("replacement fixture");
        }
        check(transfer()==410 && !opened && holds()==initial_holds,"replacement cannot satisfy an earlier transfer");
        const bool replaced = !search.TimelineSeek("probe-channel", inside, &timeline, &error);
        std::filesystem::rename(file.string() + ".original", file);
        check(replaced && !timeline.media && holds() == initial_holds,
              "same-size replacement rejected and failed acquisition releases hold");
        Store unsupported(std::filesystem::weakly_canonical(argv[1])/"ten-fps");auto ten=Encode(12,false,false);Shift(ten,7000000000ULL);
        recording::GStreamerSegmentWriter::Options ten_options(unsupported.root,10000);
        ten_options.managed_journal=&unsupported.journal;ten_options.managed_catalog=&unsupported.catalog;ten_options.managed_store_id="probe-store";
        recording::GStreamerSegmentWriter ten_writer(ten_options);
        if(!ten_writer.Start("probe-channel","unused",ten.descriptor,[](auto,auto,auto*){return false;},&error))throw std::runtime_error(error);
        for(const auto& packet:ten.packets)ten_writer.Push(packet,0);
        ten_writer.Stop();
        const auto ten_segments=unsupported.Segments();if(ten_segments.size()!=1)throw std::runtime_error("ten-fps-source-count");
        recording::RecordingReadService ten_read(unsupported.catalog);recording::RecordingSearchReader ten_search(unsupported.catalog,ten_read);
        check(!ten_search.SourceSeek("probe-channel",ten_segments.front().segment_id,ten.packets[5].pts,1,1000000000,&target,&error)&&
            error=="seek-unavailable-file-evidence","unsupported default mux profile gives explicit unavailable");
        check(!ten_search.TimelineSeek("probe-channel", inside, &timeline, &error) &&
              error == "timeline-frame-unavailable" && !timeline.media,
              "timeline without supported file evidence has no seek target");

    }catch(const std::exception& ex){std::cerr<<ex.what()<<'\n';return 1;}
    std::cout<<"[search-seek] pass="<<pass<<" fail="<<fail<<'\n';return fail?1:0;
}
