// 파일 용도: 운영 화면의 이벤트 표시 시각과 근거를 선택한다. 원본 키나 재생 좌표를 변경하지 않는다.
export type EventClock = {
  timeBasis?:string; updateTime?:number; timeAnchorUtcMs?:number; timeAnchorPtsMs?:number; recordedAtMs?:number;
};

function valid(value:unknown):value is number {
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0 && value<=8640000000000000;
}

export function eventTime(record:EventClock) {
  const {timeBasis,updateTime,timeAnchorUtcMs:utc,timeAnchorPtsMs:pts=0,recordedAtMs}=record;
  if(valid(updateTime)){
    if(timeBasis==='utc-ms')return {ms:updateTime,stored:false};
    if(timeBasis==='media-pts-ms' && valid(utc) && utc>0 && valid(pts)){
      const ms=utc+(updateTime-pts);
      if(valid(ms))return {ms,stored:false};
    }
  }
  if(valid(recordedAtMs) && recordedAtMs>0)return {ms:recordedAtMs,stored:true};
}
