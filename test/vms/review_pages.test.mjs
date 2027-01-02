// 파일 용도: 실제 검토 페이지와 전송 원장 근거의 독립 판독 반례를 검증한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import * as review from './review_supplement_browser.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const original = value => {
  const bytes = Buffer.from(JSON.stringify(value));
  return {bodyBase64:bytes.toString('base64'),sha256:sha(bytes)};
};
const rows = Array.from({length:30},(_,index)=>({eventId:'event-'+(index+1),metadata:{ruleId:index<25?'old':'9761'}}));
const reviews = '/ops/api/events/reviews';
const pageSize = 25;
function fixture(offset,selected=26) {
  const items = rows.slice(offset,offset+pageSize);
  const more = offset+pageSize<rows.length;
  const eventId = 'event-'+selected;
  const newest=[...rows].reverse().slice(offset,offset+pageSize);
  const status = {records:{records:newest,offset,limit:pageSize,hasMore:more,nextOffset:more?offset+pageSize:offset}};
  const inbox = {records:items.map(event=>({event,review:{eventId:event.eventId}})),
    operatorFeatureCorrection:{items:items.slice(0,12).map(item=>({eventId:item.eventId}))}};
  const ids = items.map(item=>item.eventId);
  const correctionIds = ids.slice(0,12);
  const query = '?limit=25&offset='+offset;
  return {offset,eventId,action:offset?'next':'enter',route:'/ops/events',puts:[],
    exchanges:[{route:'/ops/api/events/status'+query+'&order=newest',method:'GET',status:200,terminal:'finished',requestOrder:1,responseOrder:2,...original(status)},
      {route:reviews+query,method:'GET',status:200,terminal:'finished',requestOrder:3,responseOrder:4,...original(inbox)}],
    dom:{documentId:'document-a',generation:1+offset/pageSize,state:'ready',offset,more,reviewError:false,
      eventIds:newest.map(x=>x.eventId),reviewIds:ids,recordDomIds:newest.map(x=>x.eventId),reviewDomIds:ids,correctionIds,
      nextDisabled:!more,nextOffset:more?offset+pageSize:offset,summaryAtLoading:''}};
}

test('ready page and ordered ledger rows distinguish 12/13 and 25/26',()=>{
  assert.equal(typeof review.verifyReviewPage,'function');
  for (const [offset,selected,displayed] of [[0,12,true],[0,13,false],[0,25,false],[25,26,true],[0,26,false]]) {
    const data = fixture(offset,selected);
    const result = review.verifyReviewPage(data,rows);
    assert.equal(result.correctionIds.includes(data.eventId),displayed);
  }
});

test('response identity, ready generation DOM, filter and Next pagination are required',()=>{
  assert.equal(typeof review.verifyReviewPage,'function');
  for (const mutate of [
    data=>{data.exchanges[0].route=data.exchanges[0].route.replace('&order=newest','');},
    data=>{data.exchanges[0].route=data.exchanges[0].route.replace('newest','oldest');},
    data=>{data.exchanges[1].route+='&order=newest';},
    data=>{const body=from(data.exchanges[0]);body.records.records.reverse();Object.assign(data.exchanges[0],original(body));},
    data=>{const body=from(data.exchanges[1]);body.records[0].event.metadata.ruleId='other';Object.assign(data.exchanges[1],original(body));},
    data=>data.exchanges.pop(),data=>data.exchanges.push(data.exchanges[1]),data=>data.exchanges.reverse(),
    data=>{data.exchanges[0].route+='&eventId=other';},data=>{data.exchanges[1].terminal='failed';},
    data=>{data.exchanges[1].sha256='0'.repeat(64);},data=>{data.dom.state='loading';},
    data=>{data.dom.reviewError=true;},data=>data.dom.reviewDomIds.reverse(),
    data=>{data.dom.correctionIds=[data.eventId];},data=>{data.dom.more=false;},
    data=>{data.dom.nextDisabled=true;},data=>{data.dom.nextOffset=250;},
  ]) {
    const data = structuredClone(fixture(0));
    mutate(data);
    assert.throws(()=>review.verifyReviewPage(data,rows));
  }
});

test('dispatch ledger retains prefix, exact append order and unique owned target',()=>{
  assert.equal(typeof review.verifyReviewLedger,'function');
  const buffer = events => Buffer.from(events.map(event=>JSON.stringify(event)+'\n').join(''));
  const raw = bytes=>({bodyBase64:bytes.toString('base64'),sha256:sha(bytes)});
  const input = {before:raw(buffer(rows.slice(0,25))),after:raw(buffer(rows)),
    target:{eventId:'event-26',ordinal:26},orderedIds:rows.map(row=>row.eventId),
    addedIds:rows.slice(25).map(row=>row.eventId)};
  assert.deepEqual(review.verifyReviewLedger(input),rows);
  for (const mutate of [
    data=>{data.target.ordinal--;},data=>{data.target.eventId='event-27';},
    data=>{data.orderedIds.reverse();},data=>{data.addedIds[0]='event-1';},
    data=>{data.after=raw(buffer(rows.toReversed()));},
    data=>{data.after=raw(buffer([...rows,rows.at(-1)]));},data=>{data.before.sha256=data.after.sha256;},
  ]) {
    const changed = structuredClone(input);
    mutate(changed);
    assert.throws(()=>review.verifyReviewLedger(changed));
  }
});

const correction = {correctedFeatureLabel:'local-correction',featureAliases:['local-one','local-two'],
  reanalysisRequested:true,reanalysisReason:'local-reanalysis'};
const model = {schema:'media-server.ops.operator-feature-correction.v1',itemCount:1,correctionCount:1,aliasCount:2,
  reanalysisRequestCount:1,opsOnly:true,persistent:true,separateFromEventRecords:true,separateFromEventPostPayload:true,
  modelProviderDependency:false,runtimeProviderCallPerformed:false,featureRevisionWritePerformed:false,automaticRuleApplied:false,
  viewerClientExposureAdded:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,
  wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false};
const saved = {incidentId:'review-post-only-incident',incidentStatus:'in-progress',actionTarget:'review-post-only-action',
  note:'review-post-only-note',...correction,featureCorrection:correction};
const form = {...saved,featureAliases:'local-one, local-two'};
delete form.featureCorrection;
const card = 'local-correction feature correction set aliases 2 local-one, local-two reanalysis request yes local-reanalysis';
const from = response=>JSON.parse(Buffer.from(response.bodyBase64,'base64'));
function journey(ordinal) {
  const event = rows[ordinal-1];
  const eventId = event.eventId;
  const offset = Math.floor((ordinal-1)/25)*25;
  const selected = {event,review:{eventId,...saved}};
  const viewModel = {eventId,...correction};
  const prior = fixture(offset,ordinal);
  const updated = structuredClone(prior);
  const initialBody = from(prior.exchanges[1]);
  const index = initialBody.records.findIndex(item=>item.event.eventId===eventId);
  initialBody.records[index].review.reanalysisRequested = false;
  Object.assign(prior.exchanges[1],original(initialBody));
  const inbox = from(updated.exchanges[1]);
  inbox.records[index] = selected;
  if (index<12) inbox.operatorFeatureCorrection.items[index] = viewModel;
  Object.assign(updated.exchanges[1],original(inbox));
  const route = reviews+'/'+eventId;
  const independent = {route:reviews+'?eventId='+eventId+'&limit=25&offset=0',status:200,
    ...original({records:[selected],operatorFeatureCorrection:{...model,items:[viewModel]}})};
  const auto = structuredClone(updated);
  auto.action = 'automatic';
  auto.puts.push({route,method:'PUT',status:200,terminal:'finished',requestOrder:1,responseOrder:2});
  for (const exchange of auto.exchanges) {
    exchange.requestOrder += 2;
    exchange.responseOrder += 2;
  }
  auto.dom.generation++;
  auto.dom.summaryAtLoading = eventId+' review 저장됨';
  const entry = offset?[fixture(0,ordinal),prior]:[prior];
  const reentry = offset?[fixture(0,ordinal),updated]:[updated];
  for (const page of reentry) page.dom.documentId = 'document-b';
  const payload = {...saved};
  const rawRequest = original(payload);
  const rawResponse = original({review:selected.review});
  const visual = {form,card:index<12?eventId+' '+card:null};
  return {eventId,entry,automatic:auto,reentry,input:form,automaticForm:visual,reentryForm:visual,
    mutation:{path:route,method:'PUT',status:200,payload,saved:selected.review,requestBase64:rawRequest.bodyBase64,
      requestSha256:rawRequest.sha256,responseBase64:rawResponse.bodyBase64,responseSha256:rawResponse.sha256},
    independent,viewModel,readbackSha256:independent.sha256};
}

test('owned review requires a separate automatic refresh and independent reentry at each display boundary',()=>{
  for (const ordinal of [12,13,25,26]) {
    const data = journey(ordinal);
    const target = {eventId:data.eventId,ordinal};
    review.verifyReviewJourney(data,rows,target);
    for (const mutate of [
      item=>{item.automatic.dom.generation--;},item=>{item.automatic.dom.summaryAtLoading='review pending';},
      item=>{item.automatic.puts[0].route=reviews+'/other';},item=>{item.automatic.puts[0].responseOrder=5;},
      item=>{for(const page of item.reentry) page.dom.documentId=item.entry[0].dom.documentId;},
      item=>{item.reentry.at(-1).dom.reviewDomIds.reverse();},item=>{item.automaticForm.card='arbitrary text';},
      item=>{item.independent.route=reviews+'?eventId=other&limit=25&offset=0';},
      item=>{item.mutation.responseSha256='0'.repeat(64);},
      item=>{const data=from(item.independent); data.operatorFeatureCorrection.items[0].eventId='substituted';
        Object.assign(item.independent,original(data)); item.readbackSha256=item.independent.sha256;},
    ]) {
      const modified = structuredClone(data);
      mutate(modified);
      assert.throws(()=>review.verifyReviewJourney(modified,rows,target));
    }
    if (ordinal===26) {
      data.entry.shift();
      assert.throws(()=>review.verifyReviewJourney(data,rows,target));
    }
  }
});
