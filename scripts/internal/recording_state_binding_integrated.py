#!/usr/bin/env python3
"""파일 용도: 43cc358 제품 바이트의 새 Build·Writer·두 Smoke를 공식 v2에 결속한다."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid
from recording_state_requalification import (artifact, bound, read, sha, identity, need,
    git, GATES, _validate_current, validate_fixed_lineage_artifacts)
from recording_state_binding_v2 import _bind_current, json_lines

BASE='43cc3580321b17cae9d35861047af6571a49111f'
BASE_TREE='b46f6fbc4aacfa0d1d12ba83269089fd1557bc2a'
CONTRACT='v2-search-integrated-1'
SCHEMA='media-server.state45-search-integrated.v1'
TOOLS={'scripts/internal/recording_state_binding_integrated.py',
       'scripts/internal/recording_state_input_profile.mjs',
       'scripts/internal/run_v450_recording_a_mixed.py'}
DIAGNOSTIC_REVIEW='356c304a975464aaa04e010f136112bd9924b1ccdc7511e17b141464b0d0c5fc'

def source_lineage(repo,b,source_head="HEAD"):
    if 'checkpointCut' in b:
        return checkpoint_cut_lineage(repo,b,source_head)
    if 'retentionPeak' in b:
        return retention_peak_lineage(repo,b)
    # 이 후속 경로는 제품 알고리즘 변경을 수용하지 않는다. 새 최적화 Build는 새 실측을 요구한다.
    need(git(repo,'rev-parse',BASE+'^{tree}')==BASE_TREE,'integrated-base-tree')
    changed=set(git(repo,'diff','--name-only',BASE,source_head).splitlines())
    need(changed==TOOLS,'integrated-source-scope')
    need(not git(repo,'diff',BASE,source_head,'--','CMakeLists.txt','src','include'),'integrated-product-delta')
    need(b['diagnosticReview']['sha256']==DIAGNOSTIC_REVIEW,'integrated-diagnostic-anchor')
    read(b['diagnosticReview'])
    validate_fixed_lineage_artifacts(b)
    native=read(b['currentNative'])
    need(native['sourceBase']==BASE and native['product']==b['binary'] and native['runtime']==b['runtime'],'integrated-native-build')
    for entry in native['artifacts']:bound(entry)
    run=read(native['retryExecution']);text=bound(native['retryOutput']).read_text()
    need(run['exit']==0 and run['reaped'] and not run['signals'],'integrated-native-exit')
    need('[search-retry] pass=1250 fail=0' in text and not any(x.startswith('[fail] ') for x in text.splitlines()),'integrated-native-results')
    for row in native['comparisons']:
        run=read(row['execution']);text=bound(row['output']).read_text()
        pairs=json_lines(text,'[retained-pair] ')
        need(run['exit']==0 and run['reaped'] and not run['signals'] and len(pairs)==4 and
             all(x['statuses']==[200,200] for x in pairs) and '[retained-cleanup] PASS' in text,'integrated-accumulated-comparison')
    need(len(native['comparisons'])==4,'integrated-comparison-coverage')
    general_smoke(b,read(b['source']))

def general_smoke(b,source):
    material=read(b['generalSmoke']);execution=read(material['execution']);report=read(material['report'])
    files=read(material['raw'])['files']
    for entry in files:bound(entry)
    need({material['execution']['path'],material['report']['path']} <= {x['path'] for x in files},'integrated-general-raw')
    need(execution['status']=='PASS' and execution['exit']==0 and execution['childExit']==0 and
         execution['timedOut'] is False and execution['processGroupAbsent'] and execution['registeredGroupsAbsent'] and
         not execution.get('cleanupErrors') and execution['observationSeconds']==30,'integrated-general-execution')
    begin=execution['source']
    rows=[[p,h] for p,h in sorted(source['sources'].items()) if not p.startswith('docs/release-artifacts/')]
    need(begin==execution['sourceEnd'] and begin['head']==source['head'] and
         begin['sourceSha256']==hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest() and
         begin['binarySha256']==b['binary']['sha256'],'integrated-general-source')
    need(report['mode']=='v450-startup-preparation-v2' and report['failed']==0 and report['passed']>0 and
         report['verifiedDurationMs']>=30000 and report['startupPreparationPass'] is True and
         report['processCount']==3 and report['processesClosed'] and report['udpClosed'] and
         report['workspaceFailure']['status']=='no-workspace-failure','integrated-general-observation')
    logs=[bound(x) for x in files if Path(x['path']).name=='run.log']
    need(len(logs)==1,'integrated-general-log');text=logs[0].read_text()
    need(not any(x.startswith('[fail] ') for x in text.splitlines()),'integrated-general-log-failure')
    stops=json_lines(text,'[process-cleanup] ')
    need(len(stops)==3 and all(x['exitCode']==0 and x['normalShutdownPass'] and x['normalExitPass'] and
         x['forcedTermination']=='not-used' and x['archiveSafe'] and all(p['closed'] for p in x['ports']) for x in stops),'integrated-general-cleanup')
    # 요청 원장을 그대로 읽으며 정상/기대 오류를 검색 GET과 혼합하지 않는다.
    requests=json_lines(text,'[mixed-http-timing] ')
    for route in ['/ops/api/recordings/search','/ops/api/recordings/visual-search']:
        selected=[x for x in requests if x.get('method')=='GET' and x.get('routeKind','')==route]
        need(len(selected)>=6 and all(x.get('status')==200 and x.get('outcome')=='ok' for x in selected),'integrated-general-search:'+route)
    servers=[bound(x) for x in files if Path(x['path']).name.startswith('server-') and Path(x['path']).name.endswith('.private.log')]
    need(len(servers)==3,'integrated-general-server-coverage')
    for log in servers:
        owners=json_lines(log.read_text(),'[recording-resource] ')
        need(owners and [x['seq'] for x in owners]==list(range(len(owners))),'integrated-general-owner-sequence')
        last=owners[-1]
        need(last['phase']=='after-storage-destruction' and last['readerCleanupHealthy'] and
             all(last[k]==0 for k in ['ram','scratchRam','scratchDisk','scratchFd','preservedDisk','preservedFd']),'integrated-general-resource-return')
    return report

def qualify(repo,file,digest):
    return _validate_current(repo,file,digest,source_lineage)

def claim_check(b,file):
    run=b['runId'];need(str(uuid.UUID(run))==run,'integrated-run-id')
    claim=Path(file).parent/('state45-'+run+'.started.json')
    if claim.exists():
        c=json.loads(claim.read_text())
        need(c.get('nonce') and c['nonce']==os.environ.get('MEDIA_SERVER_STATE_CLAIM_NONCE') and
             c['directory']==os.environ.get('MEDIA_SERVER_STATE_ACTIVE_RUN') and c['runId']==run and
             c['contractVersion']==CONTRACT and c['source']==b['sourceBinding'],'integrated-run-consumed')
        os.kill(c['supervisorPid'],0)
    else:
        need(not os.environ.get('MEDIA_SERVER_STATE_CLAIM_NONCE') and not os.environ.get('MEDIA_SERVER_STATE_ACTIVE_RUN'),'integrated-unclaimed-context')

def bind(repo,file,digest):
    need(sha(file)==digest,'integrated-bundle-sha');b=json.loads(Path(file).read_text())
    need(b['schema']==SCHEMA and b['contractVersion']==CONTRACT and b['gates']==GATES,'integrated-schema-gates')
    claim_check(b,file)
    if 'rootCollectionSuccessor' in b:return bind_root_collection_successor(repo,file,digest,b)
    if 'fdSuccessor' in b:return bind_fd_successor(repo,file,digest,b)
    result=_bind_current(repo,file,digest,SCHEMA,CONTRACT,qualify)
    need(result['sourceBinding']==b['sourceBinding'],'integrated-source-binding')
    result['runtimePass']=False
    return result


# 기존 제품 바이트와 실측의 c9c566 계보를 유지하는 FD Helper 전용 후속 경로.
FD_PARENT='c9c566e624973c62490dcbcc5f939e8d980ca874'
FD_PARENT_TREE='025bd7b1ec705926ae68d3072c53af1e3508cd09'
FD_ORIGIN_BUNDLE='b8cd875d030388ecde0e685b49b4c89d4b4da2bf80ed8a0d9294a374a2b0321d'
FD_ORIGIN_SOURCE='79d4fc843f8b64f4458ac121e41a5a1440e08e33147a3602d375c86c31c39cf0'
FD_FILES={'scripts/internal/'+name for name in ['recording_process_metrics.cpp',
    'recording_process_metrics_fixture.cpp','recording_state_binding_integrated.py',
    'recording_state_binding_v2.py','recording_state_requalification.py']}

FORENSIC_PARENT='7ba173ba0095d69324dff486230d2e4d809b1e4e'
FORENSIC_TREE='0e6bfdfb78aa5a40a586122ccf58b21b13fd753e'
FORENSIC_FILES={'scripts/internal/'+name for name in ['recording_process_metrics.cpp',
    'recording_process_metrics_fixture.cpp','recording_process_metrics.test.mjs',
    'recording_foundation_observer.mjs','v450_recording_a_mixed.mjs',
    'recording_anonymous_forensic.mjs','recording_anonymous_forensic.test.mjs',
    'recording_state_input_profile.test.mjs',
    'recording_state_binding_integrated.py']}
FORENSIC_LIMITS=dict(version=1,files=32,samples=576,header=4096,record=2208,bytes=1275904)

def bind_fd_successor(repo,file,digest,b):
    successor=b['fdSuccessor']
    need(successor['historicalBundle']['sha256']==FD_ORIGIN_BUNDLE,'fd-origin-bundle')
    original=read(successor['historicalBundle'])
    for key in ['qualification','helperReceipt','dependencies','modelDirectory','writerRunId','smokeRunId']:
        need(b[key]==original[key],'fd-origin-field:'+key)
    inner=read(b['qualification'])
    need(inner['source']['sha256']==FD_ORIGIN_SOURCE,'fd-origin-source')
    historical=read(inner['source'])
    need(historical['head']==FD_PARENT and git(repo,'rev-parse',FD_PARENT+'^{tree}')==FD_PARENT_TREE,'fd-origin-tree')
    current=identity(repo)
    forensic=successor.get('anonymousForensic')
    if forensic is not None:
        need(forensic['limits']==FORENSIC_LIMITS and forensic['variableWorkspaceIncluded'] is True,'forensic-budget')
        need(git(repo,'rev-parse','HEAD^')==FORENSIC_PARENT and
             git(repo,'rev-parse',FORENSIC_PARENT+'^{tree}')==FORENSIC_TREE,'forensic-parent')
        need(set(git(repo,'diff','--name-only',FORENSIC_PARENT,'HEAD').splitlines())==FORENSIC_FILES,'forensic-source-scope')
    else:
        need(git(repo,'rev-parse','HEAD^')==FD_PARENT,'fd-parent')
    need(current==read(successor['currentSource']) and git(repo,'rev-parse','HEAD^{tree}')==successor['currentTree'],'fd-current-source')
    changed=set(git(repo,'diff','--name-only',FD_PARENT,'HEAD').splitlines())
    actual={name for name in current['sources'].keys()|historical['sources'].keys()
            if current['sources'].get(name)!=historical['sources'].get(name)}
    need(changed==actual==(FD_FILES|FORENSIC_FILES if forensic is not None else FD_FILES),'fd-source-scope')
    need(not git(repo,'diff',FD_PARENT,'HEAD','--','CMakeLists.txt','src','include'),'fd-product-delta')
    need(b['sourceBinding']==dict(head=current['head'],manifestSha256=successor['currentSource']['sha256']),'fd-source-binding')
    helper=successor['helper'];bound(helper)
    compilation=read(successor['compilation'])
    source=artifact(Path(repo)/'scripts/internal/recording_process_metrics.cpp')
    need(compilation['exit']==0 and compilation['source']==source and compilation['helper']==helper and
         compilation['command']==['c++','-std=c++17','-Wall','-Wextra','-Werror','-pthread',source['path'],'-o',helper['path']], 'fd-helper-compilation')
    focused=read(successor['focused'])
    need(focused['status']=='PASS' and focused['collectorSha256']==source['sha256'] and
         focused['helper']==helper and focused['preservedFailClosed'] is True,'fd-focused')
    for entry in focused['artifacts']:bound(entry)
    if forensic is not None:
        need(focused.get('forensicLimits')==FORENSIC_LIMITS and focused.get('variableWorkspaceIncluded') is True,'forensic-focused-budget')
        code=focused.get('sourceFiles',{})
        need(set(code)==FORENSIC_FILES-{'scripts/internal/recording_state_binding_integrated.py'} and
             all(current['sources'][name]==value for name,value in code.items()),'forensic-focused-source')
        runs=focused.get('executions',[])
        need(len(runs)==3,'forensic-focused-coverage')
        for entry in runs:
            result=read(entry)
            need(result['exit']==0 and result['reaped'] and not result['signals'],'forensic-focused-exit')
    def historical_qualifier(root,path,expected):
        result=_validate_current(root,path,expected,
            lambda r,q:source_lineage(r,q,FD_PARENT),historical_source=historical)
        need(result['validatedCurrentSource']==current,'fd-current-during-qualification')
        return result
    result=_bind_current(repo,file,digest,SCHEMA,CONTRACT,historical_qualifier)
    need(identity(repo)==current,'fd-postflight-source')
    result['historicalSourceBinding']=result['sourceBinding']
    result['sourceBinding']=b['sourceBinding']
    result['helpers']={**result['helpers'],'process-metrics':helper}
    result['matched']=len(current['sources'])
    result['runtimePass']=False
    result['helperSuccession']='bounded anonymous FD collector and direct consumers; prior Writer/Smoke retain original source' if forensic is not None else 'process-metrics-only; prior Writer/Smoke retain original source'
    if forensic is not None:result['anonymousForensic']=forensic
    return result

# Retention Peak 제품 변경은 같은 HEAD의 새 Build/Writer/두 Smoke를 필수로 소비한다.
# FD-only 과거 실측 승계와 분리하며 기존 source_lineage의 제품 불변 분기는 유지한다.
PEAK_PARENT='d9807fd6449aeba5376e735181634f865280a139'
PEAK_TREE='2259696e52319f57802f4fd09508bd83b4cc8e68'
PEAK_FILES={
 'include/recording/recording_scratch_reservation.h','include/recording/recording_resource_trace.h',
 'include/recording/recording_catalog.h','include/recording/retention_coordinator.h',
 'src/recording/recording_catalog.cpp','src/recording/recording_catalog_history.h',
 'src/recording/retention_coordinator.cpp','scripts/internal/recording_resource_trace.mjs',
 'scripts/internal/recording_resource_trace.test.mjs','scripts/internal/recording_generation_request_proof_smoke.cpp',
 'docs/project-feature-test-inventory.md','scripts/internal/recording_state_binding_integrated.py'}

def retention_peak_lineage(repo,b):
    need(git(repo,'rev-parse','HEAD^')==PEAK_PARENT and git(repo,'rev-parse',PEAK_PARENT+'^{tree}')==PEAK_TREE,'peak-parent')
    need(set(git(repo,'diff','--name-only',PEAK_PARENT,'HEAD').splitlines())==PEAK_FILES,'peak-source-scope')
    validate_fixed_lineage_artifacts(b)
    proof=read(b['retentionPeak']);source=read(b['source'])
    need(proof['product']==b['binary'] and proof['runtime']==b['runtime'],'peak-product-binding')
    need(set(proof['sourceFiles'])==PEAK_FILES and all(source['sources'].get(n)==h for n,h in proof['sourceFiles'].items()),'peak-native-source')
    for entry in proof['artifacts']:bound(entry)
    for name in ['comparison','progress','matrix','retry','resourceParser']:
        material=proof[name];execution=read(material['execution']);text=bound(material['output']).read_text()
        need(execution['exit']==0 and execution['reaped'] and not execution['signals'],'peak-native-exit:'+name)
        if name=='comparison':
            rows=[json.loads(line) for line in text.splitlines() if line.startswith('{')]
            match=[x for x in rows if x.get('event')=='comparison'];last=rows[-1]
            need(len(match)==1 and match[0]['candidates']==3569 and match[0]['oracleEqual'] and
                 last['event']=='result' and last['created']==last['closed'] and last['live']==0 and not last['loss'],'peak-comparison')
            prior=read(proof['baseline']['execution']);old=bound(proof['baseline']['output']).read_text()
            baseline=[json.loads(l) for l in old.splitlines() if l.startswith('{') and json.loads(l).get('event')=='comparison']
            need(prior['exit']==0 and len(baseline)==1 and baseline[0]['candidates']==match[0]['candidates'] and
                 match[0]['peakAnonymousAllocated']<baseline[0]['peakAnonymousAllocated'],'peak-reduction')
        elif name=='progress':
            rows=[json.loads(l) for l in text.splitlines() if l.startswith('{') and json.loads(l).get('event')=='concurrent-progress']
            need(len(rows)==1,'peak-progress-coverage');r=rows[0]
            need(r['writerPass']==1 and r['visualPass']==1 and r['searchPass']==1 and r['writerMs']<3000 and
                 r['visualMs']<5000 and r['searchMs']<5000 and r['peak']<=2 and
                 r['active']==r['rejected']==r['starved']==0,'peak-progress')
        elif name=='matrix':
            need(text.count('[config] ')==4 and text.count('STATE45-RETENTION-PEAK-01 PASS ')==12 and
                 ' FAIL ' not in text and '[cleanup]' in text,'peak-matrix')
        elif name=='retry':need('[search-retry] pass=1250 fail=0' in text,'peak-search-regression')
        else:need('PASS Retention measured peak' in text,'peak-resource-parser')
    general_smoke(b,source)



# Checkpoint 전용 변경은 과거 Binary의 Smoke를 승계하지 않고 새 제품의 실측을 요구한다.
CHECKPOINT_PARENT='b3ae4ef9257e454b4ad4d33fb393aea21705b08b'
CHECKPOINT_TREE='319d8725eddd9ba7e60d69cc4a6401d0f33a6f70'
CHECKPOINT_FILES={
 'src/recording/recording_history_index.h','src/recording/recording_catalog_history.h',
 'src/recording/recording_catalog_snapshot_export.cpp','include/recording/recording_catalog.h',
 'scripts/internal/recording_checkpoint_cut_smoke.cpp','scripts/internal/recording_state_binding_integrated.py',
 'docs/project-feature-test-inventory.md','docs/v450-execution-performance-plan.md'}

def checkpoint_cut_lineage(repo,b,source_head="HEAD"):
    need(git(repo,'rev-parse',source_head+'^')=='dbea27d8eff86351ed408f6b3e1cb95d56db4dff' and
         git(repo,'rev-parse',source_head+'^^')==CHECKPOINT_PARENT and
         git(repo,'rev-parse',CHECKPOINT_PARENT+'^{tree}')==CHECKPOINT_TREE,'checkpoint-parent')
    need(set(git(repo,'diff','--name-only',CHECKPOINT_PARENT,source_head).splitlines())==CHECKPOINT_FILES,'checkpoint-source-scope')
    validate_fixed_lineage_artifacts(b)
    proof=read(b['checkpointCut']);source=read(b['source'])
    need(proof['product']==b['binary'] and proof['runtime']==b['runtime'],'checkpoint-product-binding')
    need(set(proof['sourceFiles'])==CHECKPOINT_FILES and
         all(source['sources'].get(n)==h for n,h in proof['sourceFiles'].items()),'checkpoint-native-source')
    for entry in proof['artifacts']:bound(entry)
    expected={'page','all','concurrency','history-index','history-product','lazy-reason','comparison'}
    need(set(proof['executions'])==expected,'checkpoint-native-coverage')
    for name,material in proof['executions'].items():
        execution=read(material['execution']);text=bound(material['output']).read_text()
        need(execution['exit']==0 and execution['reaped'] and not execution['signals'],'checkpoint-native-exit:'+name)
        need(' FAIL ' not in text,'checkpoint-native-failure:'+name)
        if name in {'page','comparison'}:
            rows=[json.loads(l) for l in text.splitlines() if l.startswith('{')]
            need(rows[-1].get('pass') is True,'checkpoint-native-result:'+name)
            if name=='comparison':
                rounds=[x for x in rows if x.get('event')=='round']
                need(len(rounds)==3 and all(x['candidates']>=3569 and x['writerMs']<3000 and
                     x['searchMs']<5000 and x['visualMs']<5000 and x['rejected']==x['starved']==0 for x in rounds),'checkpoint-progress')
                samples=[x for x in rows if x.get('event')=='sample']
                need(samples[-1]['phase']=='all-returned' and samples[-1]['anonymousAllocated']==samples[-1]['anonymousLogical']==0,'checkpoint-return')
                previous=read(proof['baseline']['execution']);old=bound(proof['baseline']['output']).read_text()
                old_samples=[json.loads(l) for l in old.splitlines() if l.startswith('{') and json.loads(l).get('event')=='sample']
                need(previous['exit']==0 and previous['reaped'] and not previous['signals'] and
                     max(x['workspaceGross'] for x in samples)<max(x['workspaceGross'] for x in old_samples),'checkpoint-peak-reduction')
        else:need(' PASS ' in text,'checkpoint-native-assertions:'+name)
    general_smoke(b,source)

# ce31139의 제품·Writer·Smoke 원본을 바꾸지 않는 Root 수집 전용 후속 결속.
ROOT_PARENT='ce31139b6e79d15308637c3acc676fefb51d493a'
ROOT_TREE='f1b67bbbdd7ebb8f1593f73b81875b291fd6d0ad'
ROOT_BUNDLE='4ad8dd94ef76d5fb2d26fadce1b3bcdf41d9cfdc84b352a665d1414c07b071b3'
ROOT_FILES={'docs/project-feature-test-inventory.md'}|{'scripts/internal/'+n for n in [
 'recording_current_observer.mjs','recording_current_app_helpers.mjs','v450_recording_a_load.mjs',
 'v450_recording_a_mixed.mjs','run_v450_recording_a_mixed.py','recording_root_collection.test.mjs',
 'recording_state_binding_integrated.py','recording_current_http_diagnostics.test.mjs',
 'recording_accumulated_cost.test.mjs']}

def bind_root_collection_successor(repo,file,digest,b):
    successor=b['rootCollectionSuccessor']
    need(successor['historicalBundle']['sha256']==ROOT_BUNDLE,'root-origin-bundle')
    original=read(successor['historicalBundle'])
    for key in ['qualification','helperReceipt','dependencies','modelDirectory','writerRunId','smokeRunId']:
        need(b[key]==original[key],'root-origin-field:'+key)
    historical=read(read(b['qualification'])['source']);current=identity(repo)
    need(historical['head']==ROOT_PARENT and git(repo,'rev-parse',ROOT_PARENT+'^{tree}')==ROOT_TREE and
         git(repo,'rev-parse','HEAD^')==ROOT_PARENT,'root-source-parent')
    need(current==read(successor['currentSource']) and git(repo,'rev-parse','HEAD^{tree}')==successor['currentTree'],'root-current-source')
    actual={p for p in historical['sources'].keys()|current['sources'].keys() if historical['sources'].get(p)!=current['sources'].get(p)}
    need(actual==ROOT_FILES==set(git(repo,'diff','--name-only',ROOT_PARENT,'HEAD').splitlines()),'root-test-only-scope')
    need(b['sourceBinding']==dict(head=current['head'],manifestSha256=successor['currentSource']['sha256']),'root-source-binding')
    focused=read(successor['focused'])
    need(focused['status']=='PASS' and focused['productSpawns']==0 and focused['retryLimits']==dict(missing=2,generation=31,publication=31)
         and focused['failureSlotBytes']==32768 and focused['sampleGapMs']==15000,'root-focused-contract')
    need(set(focused['sourceFiles'])==ROOT_FILES and all(current['sources'].get(p)==h for p,h in focused['sourceFiles'].items()),'root-focused-source')
    for entry in focused['artifacts']:bound(entry)
    for row in focused['executions']:
        result=read(row);need(result['exit']==0 and result['reaped'] and not result['signals'],'root-focused-execution')
    need(len(focused['executions'])>=4 and focused['normalTransitions'] and focused['independentOsProcess'] and
         focused['negativeFailClosed'] and focused['officialReceiptPropagation'],'root-focused-coverage')
    def historical_qualifier(root,path,expected):
        return _validate_current(root,path,expected,lambda r,q:source_lineage(r,q,ROOT_PARENT),historical_source=historical)
    result=_bind_current(repo,file,digest,SCHEMA,CONTRACT,historical_qualifier)
    need(identity(repo)==current,'root-postflight-source')
    result['historicalSourceBinding']=result['sourceBinding'];result['sourceBinding']=b['sourceBinding']
    result['matched']=len(current['sources']);result['runtimePass']=False
    result['harnessSuccession']='Root collection and first-failure propagation only; original product/Writer/Smoke receipts preserved'
    return result

if __name__=='__main__':
    if len(sys.argv)!=5 or sys.argv[1]!='--binding':raise SystemExit('usage: --binding REPO BUNDLE SHA')
    print(json.dumps(bind(*sys.argv[2:])))
