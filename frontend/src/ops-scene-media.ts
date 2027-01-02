// 파일 용도: 운영 화면이 정확한 이벤트 사진과 녹화 구간만 가져오도록 조회 계약과 사진 요청 수명을 관리한다.
type SnapshotKey = {channelId:string; eventId:string; updateTime:number};
type RecordRow = Partial<SnapshotKey> & {snapshotPath?:string};
type RecordResponse = {records?:{records?:RecordRow[]; hasMore?:boolean; truncated?:boolean}};
type ViewBinding = {viewId?:string; sourceId?:string; enabled?:boolean};
type RecordingChannel = {channelId?:string};
type Segment = RecordingChannel & {startTimeMs?:number|string; endTimeMs?:number|string; kind?:string; playable?:boolean};
type PhotoJob = {channel:string; owner:AbortController; url:string;
  read:(signal:AbortSignal)=>Promise<Blob|null>; show:(url:string|null)=>void};

export function createSnapshotRequests(limit:number) {
  const owned = new Set<PhotoJob>();
  const queue = new Set<PhotoJob>();
  let active = 0;
  function drain() {
    for (const job of queue) {
      if (active >= limit) break;
      queue.delete(job);
      active++;
      void Promise.resolve().then(() => {
        job.owner.signal.throwIfAborted();
        return job.read(job.owner.signal);
      }).then(blob => {
        if (!blob || job.owner.signal.aborted) return;
        job.url = URL.createObjectURL(blob);
        job.show(job.url);
      }).catch(() => {}).finally(() => {
        active--;
        drain();
      });
    }
  }
  function stop(job:PhotoJob) {
    queue.delete(job);
    const existed = owned.delete(job);
    job.owner.abort();
    if (job.url) URL.revokeObjectURL(job.url);
    if (existed) job.show(null);
  }
  return {
    observe(channel:string,read:PhotoJob['read'],show:PhotoJob['show']) {
      const job = {channel,owner:new AbortController(),url:'',read,show};
      owned.add(job);
      queue.add(job);
      drain();
      return () => stop(job);
    },
    revoke(channel?:string) {
      for (const job of owned) {
        if (channel === undefined || job.channel === channel) stop(job);
      }
    },
  };
}

// 카메라 주소가 이벤트 질의의 채널로 전달되지 않도록 파일 별칭은 단일 파일명으로 제한한다.
export function eventPhotoChannels(channelId:string,eventChannel?:string):string[] {
  const localFile=(key:string)=>/^file:[a-z0-9_-][a-z0-9_.-]*$/i.test(key);
  if (!channelId || /[\s:/?@#%\\]/u.test(channelId) && !localFile(channelId)) return [];
  return eventChannel && eventChannel!==channelId && localFile(eventChannel) ? [channelId,eventChannel] : [channelId];
}

export function eventSnapshotRecord(data:RecordResponse,channelId:string,eventId:string,updateTime?:number):SnapshotKey|null {
  const page=data.records;
  if (!Array.isArray(page?.records) || page.hasMore || page.truncated) return null;
  const matches=page.records.filter(row=>row?.channelId===channelId && row.eventId===eventId &&
    (updateTime===undefined || row.updateTime===updateTime));
  if (matches.length!==1 || !matches[0].snapshotPath || !Number.isSafeInteger(matches[0].updateTime)) return null;
  return {channelId,eventId,updateTime:matches[0].updateTime!};
}

export function recordingChannelForView(views:ViewBinding[],channels:RecordingChannel[],viewId:string):string|null {
  const matches=views.filter(view=>view.viewId===viewId && view.enabled===true);
  const id=matches.length===1 ? matches[0].sourceId : '';
  return id && channels.filter(channel=>channel.channelId===id).length===1 ? id : null;
}

export function recordingBands(items:Segment[],channelId:string,start:number,end:number) {
  const duration=end-start;
  if (duration<=0) return [];
  return items.flatMap(item=>{
    if (item.channelId!==channelId || !item.playable || !['continuous','event'].includes(item.kind ?? '')) return [];
    if (!/^\d+$/.test(String(item.startTimeMs)) || !/^\d+$/.test(String(item.endTimeMs))) return [];
    const from=Math.max(start,Number(item.startTimeMs)), to=Math.min(end,Number(item.endTimeMs));
    return to>from ? [{start:(from-start)*100/duration,width:(to-from)*100/duration,event:item.kind==='event'}] : [];
  });
}

export const opsGet=(path:string,signal:AbortSignal,headers?:HeadersInit)=>fetch(path,{
  headers,credentials:'same-origin',cache:'no-store',redirect:'error',signal,
});
export const eventMediaPath='/ops/api/events/media?';
