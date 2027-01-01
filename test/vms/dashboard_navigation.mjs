// 파일 용도: 운영 진단의 실제 단추와 영역 선택기로 기존 판독 대상에 접근하고 기술 정보의 초기 비노출을 검사한다.
import assert from 'node:assert/strict';

export async function diagnosticView(page,id='summary',technical=false){
  const toggle=page.locator('#opsOpenDiagnostics');
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
  const menu=page.locator('#opsDiagnosticSection');
  assert.deepEqual(await menu.selectOption(id),[id]);
  if(!technical)return;
  const pane='[data-ops-diagnostic-section="'+id+'"]';
  const details=page.locator(pane+' [data-ops-diagnostic-technical]').first();
  if(await details.getAttribute('open')===null){
    assert.doesNotMatch(await page.locator(pane).innerText(),/longrun evidence|sample \d+\/12|media-server\.|=false|\bcid\b/i);
    await details.locator('summary').first().click();
  }
  assert.notEqual(await details.getAttribute('open'),null);
}

// 사용자 동작으로 필요한 영역을 먼저 선택한다. 동적으로 생기는 행은 정적 소유 영역부터 찾는다.
export async function dashboardTarget(page,selector){
  if(!selector || !/(?:#dash[A-Z]|#ops-(?:root-cause|incident-timeline)|\.ops-workspace-diagnostic-grid|\[data-root-cause-)/.test(selector))return;
  if(new URL(page.url()).pathname!=='/ops/dashboard')return;
  const toggle=page.locator('#opsOpenDiagnostics');
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
  const menu=page.locator('#opsDiagnosticSection');
  await menu.waitFor({state:'visible'});
  const anchor=selector.match(/#dash\w+/)?.[0]??(selector.includes('incident-timeline')?'#ops-incident-timeline':'#ops-root-cause');
  const id=await page.locator(anchor).first().evaluate(node=>node.closest('[data-ops-diagnostic-section]')?.dataset.opsDiagnosticSection??'summary');
  if(await menu.inputValue()!==id)assert.deepEqual(await menu.selectOption(id),[id]);
  if(id==='summary')return;
  const section=page.locator('[data-ops-diagnostic-section="'+id+'"]');
  await section.locator('> [data-ops-diagnostic-content]').waitFor({state:'visible'});
  const technical=section.locator('details[data-ops-diagnostic-technical]:not([open]) > summary');
  const count=await technical.count();
  if(count){
    const closed=await section.innerText();
    assert.doesNotMatch(closed,/longrun evidence|sample \d+\/12|media-server\.|=false|\bcid\b/i);
    for(let i=0;i<count;i++)await technical.first().click();
    assert.equal(await technical.count(),0);
  }
}
