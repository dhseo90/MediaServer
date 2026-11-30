#pragma once
// 파일 용도: VP01 전용 weak notification: 소유권을 연장하거나 SDK 상태를 변경하지 않는다.
#include <atomic>
#include <cstdio>
#include <gst/gst.h>
namespace ingress::webrtc_validation {
struct Count {std::atomic<unsigned> created{0},destroyed{0};};
inline Count owners[2][4]; // product/peer: pipeline, webrtcbin, ICE, NiceAgent
inline std::atomic<unsigned> errors{0};
inline void WatchOne(GObject* object,Count& count) {
    if(!object){++errors;return;}
    ++count.created;g_object_weak_ref(object,+[](gpointer data,GObject*){++static_cast<Count*>(data)->destroyed;},&count);
}
inline void Watch(GstElement* pipeline,GstElement* rtc,unsigned role) {
    WatchOne(G_OBJECT(pipeline),owners[role][0]);WatchOne(G_OBJECT(rtc),owners[role][1]);
    GObject* ice=nullptr;GObject* agent=nullptr;
    if(rtc&&g_object_class_find_property(G_OBJECT_GET_CLASS(rtc),"ice-agent"))g_object_get(rtc,"ice-agent",&ice,nullptr);
    WatchOne(ice,owners[role][2]);
    if(ice&&g_object_class_find_property(G_OBJECT_GET_CLASS(ice),"agent"))g_object_get(ice,"agent",&agent,nullptr);
    WatchOne(agent,owners[role][3]);if(agent)g_object_unref(agent);if(ice)g_object_unref(ice);
}
inline bool Drained(){if(errors)return false;for(auto& role:owners)for(auto& count:role)if(count.created!=count.destroyed)return false;return true;}
inline void Report(){for(unsigned r=0;r<2;++r)for(unsigned k=0;k<4;++k)std::fprintf(stderr,"[vp01-webrtc-owner] role=%u kind=%u created=%u destroyed=%u\n",r,k,owners[r][k].created.load(),owners[r][k].destroyed.load());}
}
