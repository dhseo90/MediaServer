// 파일 용도: State45의 기존 완전 FD 표본을 고정 크기 비공개 원장에 결속한다.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {completeFdObservation} from './recording_foundation_observer.mjs';
const need=(ok,code)=>{if(!ok)throw Error('anonymous-forensic-'+code);};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const u64=s=>typeof s==='string'&&/^(0|[1-9]\d{0,19})$/.test(s)&&BigInt(s)<=0xffffffffffffffffn;
export const ANONYMOUS_FORENSIC=Object.freeze({version:1,files:32,samples:576,header:4096,record:2208,bytes:1275904});
export function validateAnonymousDetail(m){
 const d=m?.anonymousDetail;
 need(m?.valid===true&&m.error===null&&completeFdObservation(m),'incomplete');
 need(integer(m.pid)&&m.pid>0&&m.pid<=2147483647&&typeof m.startIdentity==='string'&&Buffer.byteLength(m.startIdentity)<64,'identity');
 need(d?.schema===1&&d.complete===true&&d.saturated===false&&Array.isArray(d.files)&&d.files.length<=32,'detail-capacity');
 need([m.sampledAt,m.anonymousFileBytes,m.anonymousAllocatedBytes,m.anonymousFiles].every(integer),'aggregate');
 const fds=new Set(),inodes=new Map();
 for(const row of d.files){
  need(Array.isArray(row)&&row.length===10,'row');
  const [fd,dev,ino,birth,nsec,logical,allocated,mode,nlink,at]=row;
  need(integer(fd)&&fd<=2147483647&&!fds.has(fd)&&u64(dev)&&u64(ino)&&u64(birth)&&integer(nsec)&&nsec<1e9&&[logical,allocated,at].every(integer)&&allocated%512===0&&mode===32768&&nlink===0,'vnode');
  need(at>=m.fdObservation.roundStartedAt&&at<=m.fdObservation.roundCompletedAt&&at<=m.sampledAt,'clock');fds.add(fd);
  const key=dev+':'+ino,old=inodes.get(key);
  // 기존 집계와 같은 dev/inode별 최댓값이다. birth 시각 불일치는 결속 실패로 남긴다.
  need(!old||(old.birth===birth&&old.nsec===nsec),'inode-replaced-within-round');
  inodes.set(key,{birth,nsec,logical:Math.max(old?.logical??0,logical),allocated:Math.max(old?.allocated??0,allocated)});
 }
 need(inodes.size===m.anonymousFiles&&[...inodes.values()].reduce((s,r)=>s+r.logical,0)===m.anonymousFileBytes&&[...inodes.values()].reduce((s,r)=>s+r.allocated,0)===m.anonymousAllocatedBytes,'aggregate-mismatch');
 return d.files;
}
export function encodeAnonymousRecord(m,index){
 const rows=validateAnonymousDetail(m);need(integer(index)&&index>=1&&index<=576,'sample-cap');
 const b=Buffer.alloc(2208);b.write('AFDREC01',0);b.writeUInt32LE(index,8);b.writeUInt32LE(m.pid,12);b.writeUInt32LE(rows.length,16);b.writeUInt32LE(1,20);
 b.writeDoubleLE(m.sampledAt,24);b.writeDoubleLE(m.fdObservation.roundStartedAt,32);b.writeDoubleLE(m.fdObservation.roundCompletedAt,40);b.write(m.startIdentity,48,64);
 b.writeBigUInt64LE(BigInt(m.anonymousFileBytes),112);b.writeBigUInt64LE(BigInt(m.anonymousAllocatedBytes),120);
 rows.forEach((r,i)=>{const o=160+i*64;b.writeUInt32LE(r[0],o);b.writeBigUInt64LE(BigInt(r[1]),o+4);b.writeBigUInt64LE(BigInt(r[2]),o+12);b.writeBigUInt64LE(BigInt(r[3]),o+20);b.writeUInt32LE(r[4],o+28);b.writeBigUInt64LE(BigInt(r[5]),o+32);b.writeBigUInt64LE(BigInt(r[6]),o+40);b.writeUInt32LE(r[7],o+48);b.writeUInt32LE(r[8],o+52);b.writeBigUInt64LE(BigInt(r[9]),o+56);});
 crypto.createHash('sha256').update(b).digest().copy(b,128);return b;
}
export function decodeAnonymousRecord(data){
 need(Buffer.isBuffer(data)&&data.length===2208&&data.subarray(0,8).toString()==='AFDREC01','record-truncated');
 const b=Buffer.from(data),digest=Buffer.from(b.subarray(128,160));b.fill(0,128,160);need(crypto.createHash('sha256').update(b).digest().equals(digest),'record-hash');
 const count=b.readUInt32LE(16),index=b.readUInt32LE(8);need(count<=32&&index>=1&&index<=576&&b.readUInt32LE(20)===1,'record-header');
 const sample={index,pid:b.readUInt32LE(12),startIdentity:b.subarray(48,112).toString().replace(/\0.*$/s,''),sampledAt:b.readDoubleLE(24),roundStartedAt:b.readDoubleLE(32),roundCompletedAt:b.readDoubleLE(40),logical:Number(b.readBigUInt64LE(112)),allocated:Number(b.readBigUInt64LE(120)),files:[]};
 for(let i=0;i<count;i++){const o=160+i*64;sample.files.push([b.readUInt32LE(o),String(b.readBigUInt64LE(o+4)),String(b.readBigUInt64LE(o+12)),String(b.readBigUInt64LE(o+20)),b.readUInt32LE(o+28),Number(b.readBigUInt64LE(o+32)),Number(b.readBigUInt64LE(o+40)),b.readUInt32LE(o+48),b.readUInt32LE(o+52),Number(b.readBigUInt64LE(o+56))]);}
 return sample;
}
// 표본 사이 연속 보유·실제 생성/close는 보장하지 않는다. 재등장은 새 관측 epoch다.
export function anonymousTransitions(previous,current){
 need(!previous||(previous.pid===current.pid&&previous.startIdentity===current.startIdentity),'process-changed');
 const group=s=>{const map=new Map();for(const r of s?.files??[]){const key=r.slice(1,5).join(':');const old=map.get(key)??{key,logical:0,allocated:0,fds:[]};old.logical=Math.max(old.logical,r[5]);old.allocated=Math.max(old.allocated,r[6]);old.fds.push(r[0]);map.set(key,old);}return map;};
 const before=group(previous),after=group(current);
 return {newlyObserved:[...after.values()].filter(r=>!before.has(r.key)),disappeared:[...before.values()].filter(r=>!after.has(r.key)),changed:[...after.values()].filter(r=>before.has(r.key)).map(r=>({...r,logicalDelta:r.logical-before.get(r.key).logical,allocatedDelta:r.allocated-before.get(r.key).allocated})),continuity:'UNPROVEN between sequential observations; absence and birth distinguish observed epochs, not universal inode uniqueness'};
}
export class AnonymousForensicWriter {
 constructor(file){this.file=file;this.count=0;this.identity=null;this.failed=false;this.closed=false;this.maxWriteMs=0;this.totalWriteMs=0;this.fd=fs.openSync(file,'wx+',0o600);try{const b=Buffer.alloc(ANONYMOUS_FORENSIC.bytes);need(fs.writeSync(this.fd,b)===b.length,'preallocation');this.header();}catch(e){this.failed=true;fs.closeSync(this.fd);this.fd=null;throw e;}}
 header(){const b=Buffer.alloc(4096),raw=Buffer.from(JSON.stringify({schema:'anonymous-fd-fixed-v1',...ANONYMOUS_FORENSIC,records:this.count,identity:this.identity,closed:this.closed,failed:this.failed}));need(raw.length<4092,'header-cap');b.writeUInt32LE(raw.length);raw.copy(b,4);need(fs.writeSync(this.fd,b,0,b.length,0)===b.length,'header-write');}
 append(m,index){const start=performance.now();try{need(!this.closed&&!this.failed&&index===this.count+1,'sequence');need(!this.identity||(this.identity.pid===m.pid&&this.identity.startIdentity===m.startIdentity),'process-changed');const b=encodeAnonymousRecord(m,index);need(fs.writeSync(this.fd,b,0,b.length,4096+(index-1)*2208)===b.length,'short-write');this.identity??={pid:m.pid,startIdentity:m.startIdentity};this.count=index;this.header();}catch(e){this.failed=true;throw e;}finally{const elapsed=performance.now()-start;this.totalWriteMs+=elapsed;this.maxWriteMs=Math.max(this.maxWriteMs,elapsed);}}
 close(){if(this.fd===null)return this.summary;try{this.closed=true;this.header();fs.fsyncSync(this.fd);}finally{fs.closeSync(this.fd);this.fd=null;}this.summary={schema:'anonymous-fd-fixed-v1',file:'anonymous-fd-observations.bin',bytes:ANONYMOUS_FORENSIC.bytes,records:this.count,failed:this.failed,closed:true,maxWriteMs:this.maxWriteMs,totalWriteMs:this.totalWriteMs,sha256:crypto.createHash('sha256').update(fs.readFileSync(this.file)).digest('hex')};need(!this.failed,'recording-failed');return this.summary;}
}
