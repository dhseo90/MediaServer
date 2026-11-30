// 파일 용도: 네이티브 RTSP 세션의 생성·준비·해제 동작을 관측한다.
#include <gst/app/gstappsrc.h>
#include <gst/rtsp-server/rtsp-server.h>
#include <cstdio>
int main(int argc,char** argv){
 gst_init(&argc,&argv);auto* server=gst_rtsp_server_new();auto* client=gst_rtsp_client_new();g_signal_emit_by_name(server,"client-connected",client);
 auto* element=gst_parse_launch("appsrc name=video_src is-live=true format=time ! fakesink sync=false async=false",nullptr);
 auto* media=gst_rtsp_media_new(element);GstRTSPContext ctx{};ctx.client=client;ctx.media=media;gst_rtsp_context_push_current(&ctx);
 auto* observed=gst_rtsp_media_get_element(media);auto* app=gst_bin_get_by_name_recurse_up(GST_BIN(observed),"video_src");
 auto state=gst_element_set_state(observed,GST_STATE_PLAYING);if(state==GST_STATE_CHANGE_FAILURE)return 2;gst_element_get_state(observed,nullptr,nullptr,GST_SECOND);
 auto* b=gst_buffer_new_allocate(nullptr,16,nullptr);GST_BUFFER_PTS(b)=0;GST_BUFFER_DTS(b)=0;auto ok=gst_app_src_push_buffer(GST_APP_SRC(app),b);
 gst_element_set_state(observed,GST_STATE_NULL);b=gst_buffer_new_allocate(nullptr,16,nullptr);GST_BUFFER_PTS(b)=1;GST_BUFFER_DTS(b)=1;auto flushing=gst_app_src_push_buffer(GST_APP_SRC(app),b);
 if(argc>1){for(int i=0;i<30000;++i){auto* extra=gst_buffer_new_allocate(nullptr,1,nullptr);gst_app_src_push_buffer(GST_APP_SRC(app),extra);}}
 gst_rtsp_context_pop_current(&ctx);gst_object_unref(app);gst_object_unref(observed);g_object_unref(media);g_object_unref(client);g_object_unref(server);
 printf("{\"status\":\"%s\",\"pass\":2,\"ok\":%d,\"flushing\":%d}\n",ok==GST_FLOW_OK&&flushing==GST_FLOW_FLUSHING?"PASS":"FAIL",ok,flushing);return ok==GST_FLOW_OK&&flushing==GST_FLOW_FLUSHING?0:3;
}
