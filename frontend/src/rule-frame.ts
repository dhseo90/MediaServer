// 파일 용도: contain으로 표시한 실제 영상과 정규화 좌표 편집 영역을 일치시킨다.
export function videoFrame(width: number, height: number, videoWidth: number, videoHeight: number) {
  const ratio = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 16 / 9;
  const w = Math.min(width, height * ratio);
  const h = w / ratio;
  return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h };
}
