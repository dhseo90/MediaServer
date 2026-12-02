// 파일 용도: 현재 계정에 공개된 채널을 검색하고 선택한 타일에 배치하는 카메라 목록을 렌더링한다.
import { useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useEnglish } from './skip-link';
import './live-workspace.css';

type Camera = { id: string; name: string; kind: string; assigned: number; limit: number; selected: boolean; disabled: boolean };
type Site = { site: string; floors: {floor: string; items: Camera[]}[] };
type Model = { sites: Site[]; total: number };
const empty: Model = {sites: [], total: 0};

class LiveCameras extends HTMLElement {
  declare model?: Model;
  private root?: Root;
  // 모듈 다운로드 전에 인라인 제어기가 저장한 첫 상태도 복구한다.
  connectedCallback() {
    this.root ??= createRoot(this);
    this.root.render(<CameraList host={this} />);
  }
  disconnectedCallback() {
    this.root?.unmount();
    this.root = undefined;
  }
  subscribe = (notify: () => void) => {
    this.addEventListener('vms-camera-state', notify);
    return () => this.removeEventListener('vms-camera-state', notify);
  };
  snapshot = () => this.model ?? empty;
}

function CameraList({host}: {host: LiveCameras}) {
  const model = useSyncExternalStore(host.subscribe, host.snapshot);
  const english = useEnglish();
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase();
  const matches = (camera: Camera, floor: string, site: string) =>
    [camera.id, camera.name, camera.kind, floor, site].some(value => value.toLocaleLowerCase().includes(term));
  const count = model.sites.reduce((total, site) => total + site.floors.reduce((n, floor) =>
    n + floor.items.filter(camera => matches(camera, floor.floor, site.site)).length, 0), 0);
  const choose = (kind: string, id: string) => host.dispatchEvent(new CustomEvent(kind, {detail: id}));
  return <>
    <div className="live-source-dock-head"><h3>{english ? 'Cameras' : '카메라'}</h3><span className="chip">{model.total}</span></div>
    <div className="live-source-search" role="search">
      <input id="liveSourceSearch" type="search" value={search} onChange={e => setSearch(e.target.value)}
        placeholder={english ? 'Find a camera' : '카메라 검색'} aria-label={english ? 'Find a camera' : '카메라 검색'} />
    </div>
    {term && !count && <p role="status">{english ? 'No matching cameras.' : '검색한 카메라가 없습니다.'}</p>}
    <div className="live-source-tree" role="tree" aria-label={english ? 'Cameras' : '카메라'} data-tree-model="group/site/floor/source">
      {model.sites.map(site => <details className="live-source-group" data-tree-level="site" open key={site.site}>
        <summary>{site.site} <span>{site.floors.reduce((count, floor) => count + floor.items.length, 0)}</span></summary>
        {site.floors.map(floor => <details className="live-source-group live-source-floor" data-tree-level="floor" open key={floor.floor}>
          <summary>{floor.floor} <span>{floor.items.length}</span></summary>
          <div className="live-source-leaves" role="group">{floor.items.map(camera => {
            const visible = matches(camera, floor.floor, site.site);
            return <button key={camera.id} type="button" role="treeitem" draggable={!camera.disabled} hidden={!visible}
              className={'live-source-node' + (camera.selected ? ' active' : '') + (camera.assigned ? ' assigned' : '') + (camera.disabled ? ' limit-reached' : '')}
              data-source-view={camera.id} aria-selected={camera.selected} aria-disabled={camera.disabled}
              onClick={() => { if (!camera.disabled) choose('vms-camera-select', camera.id); }}
              onDragStart={event => {
                event.dataTransfer.effectAllowed = 'copy';
                event.dataTransfer.setData('text/plain', camera.id);
                event.dataTransfer.setData('application/x-media-server-view', camera.id);
                choose('vms-camera-drag', camera.id);
              }} onDragEnd={() => choose('vms-camera-drag', '')}>
              <span className="live-source-title">{camera.name}</span>
              <span className="live-source-meta"><span>{camera.kind}</span><span data-role="assigned-count">{camera.assigned}/{camera.limit}</span></span>
            </button>;
          })}</div>
        </details>)}
      </details>)}
    </div>
  </>;
}

export function mountLiveCameras() {
  customElements.define('vms-live-cameras', LiveCameras);
}
