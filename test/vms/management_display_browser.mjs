// 파일 용도: 운영 화면의 실제 배치와 SVG 표시 크기, 손잡이 선택과 저장 위치를 대조한다.
import assert from 'node:assert/strict';
import {consoleAppearance} from './ui_observation.mjs';

const settle=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const size=async(page,width)=>{
  await page.setViewportSize({width,height:width<500?844:900});
  await settle(page);
};

export async function channelNotice(page,view){
  const failures=[];
  for(const width of [390,1440]){
    await size(page,width);
    const result=await page.evaluate(view=>{
      const node=document.querySelector('#status');
      const original=node.textContent,classes=node.className;
      const main=document.querySelector('main.management,#vms-main-content');
      const target=document.querySelector(view==='diagnostic'?'#camera-diagnostic-picker':
        view==='audit'?'.ops-channels-audit-panel h3':view==='edit'&&innerWidth<901?'#channel-close':'#camera-search');
      const expected=target.getBoundingClientRect().left;
      const read=()=>{
        const r=document.createRange();
        r.selectNodeContents(node);
        const text=r.getBoundingClientRect(), box=node.getBoundingClientRect();
        return [Math.round(text.left-expected),Math.round(text.top-box.top),Math.round(box.bottom-text.bottom)];
      };
      const saved=read();
      node.classList.add('error');
      node.textContent='채널 저장 실패';
      const error=read();
      node.textContent='';
      const empty=node.getBoundingClientRect().height;
      node.className=classes;node.textContent=original;
      return {saved,error,empty,confirmed:/채널 저장 완료|Channel saved/i.test(original)&&main.contains(node)};
    },view);
    console.log('channel status',view,width,JSON.stringify(result));
    if(!result.confirmed||result.empty||[result.saved,result.error].some(([x,t,b])=>Math.abs(x)>1||Math.min(t,b)<5))
      failures.push(width);
  }
  assert.deepEqual(failures,[]);
}

export async function metricPairs(page,channel){
  const picker=page.locator('#camera-diagnostic-picker');
  const choices=channel?await picker.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)):['rules'];
  const original=channel?await picker.inputValue():null;
  const failures=[];
  let count=0;
  try{
    for(const width of [390,1440]){
      await size(page,width);
      for(const choice of choices){
        if(channel)await picker.selectOption(choice);
        const result=await page.evaluate(selector=>{
          const cards=Array.from(document.querySelectorAll(selector)).filter(c=>c.getClientRects().length);
          const bad=card=>{
            const box=card.getBoundingClientRect(),label=card.querySelector('.badge-row,span').getBoundingClientRect();
            const value=card.querySelector('strong').getBoundingClientRect();
            const gap=value.top-label.bottom;
            return Math.abs(label.left-value.left)>1||gap<0||gap>7||box.bottom-value.bottom-parseFloat(getComputedStyle(card).paddingBottom)>6||
              box.right>innerWidth+1||card.scrollWidth>card.clientWidth+1||value.height>40;
          };
          const invalid=cards.filter(bad).length;
          if(!cards.length)return {invalid,count:0};
          const extra=cards[0].cloneNode(true);
          extra.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
          extra.querySelector('span').textContent='장시간 현장 입력 복구 상태를 확인하는 아주 긴 진단 이름';
          extra.querySelector('strong').textContent='1234567';
          cards[0].parentNode.append(extra);
          const stress=bad(extra);
          extra.remove();
          return {invalid,count:cards.length,stress};
        },channel?'#camera-technical .metric-card':'.rule-tools .metric-card,.rule-tools .rules-prereq-card');
        count+=result.count;
        if(result.invalid||result.stress)failures.push([width,choice,result.invalid,result.stress]);
      }
    }
  }finally{if(channel)await picker.selectOption(original);}
  console.log('metrics',choices.length,'panels',count,'pairs',JSON.stringify(failures));
  assert(count>0);
  assert.equal(failures.length,0);
}

const overlay='#opsVaRuleGeometryPreview';
export async function measureGeometry(page,kind,direction='any'){
  const svg=page.locator(overlay);
  const sizes=[];
  for(const theme of ['light','dark']){
    await consoleAppearance(page,'ko',theme);
    for(const width of [320,390,760,1180,1440]){
      await size(page,width);
      for(const edge of width===1440?[null,479,480,481]:[null]){
        if(edge){
          await svg.evaluate((node,w)=>{node.style.width=w+'px';node.style.height=(w*9/16)+'px';},edge);
          await settle(page);
        }
        const sample=await svg.evaluate(node=>{
          const box=node.getBoundingClientRect();
          const points=JSON.parse(document.querySelector('#opsVaRuleGeometryPointsInput').dataset.points);
          const marks=[...node.querySelectorAll('.ops-geometry-point')].map((g,i)=>{
            const c=g.querySelector('circle:not(.ops-geometry-touch-target)').getBoundingClientRect();
            const touch=g.querySelector('.ops-geometry-touch-target').getBoundingClientRect();
            const text=g.querySelector('text'),m=text.getScreenCTM();
            const error=Math.hypot(c.left+c.width/2-box.left-points[i].x*box.width,c.top+c.height/2-box.top-points[i].y*box.height);
            return [c.width,c.height,parseFloat(getComputedStyle(text).fontSize)*Math.hypot(m.c,m.d),
              Math.min(touch.width,touch.height),error].map(n=>+n.toFixed(2));
          });
          const arrows=[...node.querySelectorAll('.ops-geometry-direction')].map(line=>{
            const m=line.getScreenCTM();
            const from=line.getPointAtLength(0).matrixTransform(m);
            const to=line.getPointAtLength(line.getTotalLength()).matrixTransform(m);
            const dx=(points[1].x-points[0].x)*box.width,dy=(points[1].y-points[0].y)*box.height;
            const distance=Math.hypot(to.x-from.x,to.y-from.y);
            const cosine=((to.x-from.x)*dx+(to.y-from.y)*dy)/distance/Math.hypot(dx,dy);
            return [+distance.toFixed(2),+cosine.toFixed(3),Math.sign(dx*(to.y-from.y)-dy*(to.x-from.x))];
          });
          return {video:+box.width.toFixed(2),marks,arrows};
        });
        console.log('geometry',kind,theme,width,JSON.stringify(sample),direction);
        sizes.push(sample);
      }
      if(width===1440)await svg.evaluate(node=>{node.style.removeProperty('width');node.style.removeProperty('height');});
    }
  }
  await size(page,390);
  await size(page,1440);
  for(const {video,marks,arrows} of sizes){
    assert.equal(marks.length,kind==='line'?2:4);
    for(const [w,h,font,touch,error] of marks){
      assert(Math.abs(w-14)<.4&&Math.abs(h-14)<.4&&Math.abs(font-10)<.4,'point size '+video);
      assert(touch>=Math.max(32,video*.056)-.1&&error<.6,'target or center '+video);
    }
    if(kind==='line'){
      assert.deepEqual(arrows.map(a=>a[2]),direction==='any'?[1,-1]:[direction==='forward'?1:-1]);
      for(const [length,cos] of arrows)assert(length>=24&&length<=44&&Math.abs(cos)<.01,'arrow '+video);
    }
  }
  if(kind==='line'){
    const lengths=sizes.flatMap(s=>s.arrows.map(([length])=>length));
    assert(Math.max(...lengths)-Math.min(...lengths)<1);
  }
}

export async function dragPoint(page,from,to){
  await size(page,390);
  const svg=page.locator(overlay);
  await svg.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
  const rect=await svg.boundingBox();
  const move=([x,y])=>page.mouse.move(rect.x+rect.width*x,rect.y+rect.height*y,{steps:5});
  await move(from);await page.mouse.down();await move(to);await page.mouse.up();
  return JSON.parse(await page.locator('#opsVaRuleGeometryPointsInput').getAttribute('data-points'));
}

export async function closeHandles(page){
  const points=page.locator('#opsVaRuleGeometryPointsInput');
  const original=await points.inputValue();
  const set=value=>points.evaluate((el,value)=>{
    el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  try{
    await size(page,390);
    const width=(await page.locator(overlay).boundingBox()).width;
    const outer=await dragPoint(page,[.3-13/width,.46],[.26,.45]);
    assert.deepEqual(outer[0],{x:.26,y:.45});
    await set('0.30,0.46\n0.32,0.46\n0.93,0.89\n0.17,0.91');
    const saved=await dragPoint(page,[.302,.46],[.25,.41]);
    assert.deepEqual(saved.slice(0,2),[{x:.25,y:.41},{x:.32,y:.46}]);
  }finally{await set(original);}
}

// 접힌 표에서 헤더 없이 표시되는 값은 눈으로 읽을 수 있는 이름이 필요하다.
export async function compactCells(page,rows,labels){
  await size(page,390);
  try{
    const observed=await page.locator(rows+' tr').first().evaluate(row=>Array.from(row.cells,cell=>{
      const before=getComputedStyle(cell,'::before');
      return before.display==='none'?'':before.content.replaceAll('"','');
    }));
    const empty=await page.locator(rows).evaluate(body=>{
      const tr=body.insertRow();
      try{
        const cell=tr.insertCell();
        cell.colSpan=body.rows[0].cells.length;
        return ['빈 목록','조회 실패'].every(message=>{
          cell.textContent=message;
          return getComputedStyle(cell,'::before').content==='none';
        });
      }finally{tr.remove();}
    });
    assert(empty,'unexpected label on an empty or failed list');
    console.log(rows,observed);
    return labels.every((text,i)=>!text||observed[i]===text);
  }finally{await size(page,1440);}
}
