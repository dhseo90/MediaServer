// 파일 용도: 제품 아카이브의 직렬화·전송 함수로 이벤트 하나의 공개 payload를 판독한다.
import assert from 'node:assert/strict';
import {execFile, execFileSync} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url));
const [archiveArg, outputArg] = process.argv.slice(2);
assert(archiveArg && outputArg, 'usage: node event_payloads.mjs <runtime archive> <output directory>');
const archive = fs.realpathSync(archiveArg);
fs.mkdirSync(outputArg, {recursive:true});
const output = fs.mkdtempSync(path.join(fs.realpathSync(outputArg), 'payload-'));
const build = fs.mkdtempSync(path.join(output, 'build-'));
const source = path.join(build, 'producer.cpp');
const executable = path.join(build, 'producer');

// 정식 송신 함수가 쓴 SSE/WS 바이트를 별도로 보관해 수신측에서 판독한다.
const producer = String.raw`
#include "analysis/event_post_dispatcher.h"
#include "webrtc_http_server_detail.h"

namespace transport = ingress::webrtc_http_server_detail;

template <class Send>
void CaptureFrame(const char* file, Send send) {
    int sockets[2];
    if (socketpair(AF_UNIX, SOCK_STREAM, 0, sockets) != 0) throw std::runtime_error("socketpair");
    if (!send(sockets[0])) throw std::runtime_error("frame send");
    close(sockets[0]);
    std::ofstream output(file, std::ios::binary);
    output.exceptions(std::ios::badbit | std::ios::failbit);
    char bytes[4096];
    ssize_t count;
    while ((count = read(sockets[1], bytes, sizeof(bytes))) > 0) output.write(bytes, count);
    close(sockets[1]);
    if (count < 0) throw std::runtime_error("frame read");
    output.close();
}

int main(int argc, char** argv) try {
    if (argc != 2) return 2;
    analysis::AnalysisResult result;
    result.source_key = "payload-test";
    result.frame_id = 31;
    result.pts = 1250000000;
    analysis::AnalysisEvent event;
    event.event_id = "payload-event";
    event.rule_id = "9301";
    event.event_type = "Intrusion";
    event.track_id = 7;
    event.class_id = 0;
    event.label = "person";
    event.status = "emitted";
    event.post_enabled = true;
    event.post_url = argv[1];
    const std::vector<analysis::AnalysisEvent> events{event};

    analysis::DispatchEventPosts(result, events);
    analysis::StopEventPostDispatcher();
    if (analysis::GetEventPostDispatcherSnapshot().sent_count != 1) throw std::runtime_error("POST delivery");

    transport::VaMetadataStreamOptions options{100, 5000, 0, 0, 16384};
    const auto runtime = transport::BuildVaRuntimeMetadataJsonWithinBudget(result, events, "", options);
    CaptureFrame("event.sse", [&](int fd) { return transport::SendSseEvent(fd, "metadata", runtime, 1); });
    CaptureFrame("event.ws", [&](int fd) { return transport::SendWebSocketTextFrame(fd, runtime); });
    ingress::VaMetadataApplicationSyncInfo sync;
    sync.available = true;
    sync.analysis_pts_ms = 1250;
    sync.video_frame_pts_ms = 1250;
    sync.sync_status = "exact";
    std::ofstream channel("datachannel.json");
    channel.exceptions(std::ios::badbit | std::ios::failbit);
    channel << transport::WebRtcVaMetadataMessageJson(result, events, sync, {});
    channel.close();
    return 0;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
`;

function assertNoRecordedAt(value, location) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.notEqual(key, 'recordedAtMs', location);
    assertNoRecordedAt(child, location + '.' + key);
  }
}

function checkMetadata(raw, name, schema) {
  const payload = JSON.parse(raw);
  assert.equal(payload.schema, schema);
  assert.equal(payload.streamId, 'payload-test');
  assert.equal(payload.frameId, 31);
  assert.equal(payload.timestampMs, 1250);
  assert.deepEqual(payload.events.map(e => [e.eventId, e.ruleId, e.eventType, e.trackId]),
    [['payload-event', '9301', 'Intrusion', 7]]);
  assertNoRecordedAt(payload, name);
}

function decodeWebSocket(bytes) {
  assert.equal(bytes[0], 0x81, 'expected a complete text frame');
  assert.equal(bytes[1] & 0x80, 0, 'expected an unmasked server frame');
  let length = bytes[1], offset = 2;
  if (length === 126) { length = bytes.readUInt16BE(2); offset = 4; }
  else if (length === 127) { length = Number(bytes.readBigUInt64BE(2)); offset = 10; }
  assert.equal(bytes.length, offset + length);
  return bytes.subarray(offset).toString('utf8');
}

const deliveries = [];
const receiver = http.createServer((request, response) => {
  const chunks = [];
  request.on('data', chunk => chunks.push(chunk));
  request.on('end', () => {
    deliveries.push({method:request.method, path:request.url, type:request.headers['content-type'],
      body:Buffer.concat(chunks)});
    response.writeHead(204).end();
  });
});
try {
  fs.writeFileSync(source, producer);
  const env = {...process.env, CLANG_MODULE_CACHE_PATH:path.join(build, 'modules'),
    MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED:'1', NO_PROXY:'127.0.0.1', no_proxy:'127.0.0.1'};
  execFileSync('python3', ['-B', path.join(root, 'scripts/internal/recording_archive_fixture.py'),
    '-I', path.join(root, 'src/ingress'), source, archive, '-o', executable], {env, cwd:build, stdio:'inherit'});
  await new Promise((resolve, reject) => receiver.once('error', reject).listen(0, '127.0.0.1', resolve));
  await promisify(execFile)(executable, ['http://127.0.0.1:' + receiver.address().port + '/event'],
    {cwd:output, env, timeout:15000});
  assert.equal(deliveries.length, 1);
  const [{method, path:route, type, body}] = deliveries;
  fs.writeFileSync(path.join(output, 'post.json'), body);
  assert.deepEqual([method, route, type], ['POST', '/event', 'application/json']);
  const post = JSON.parse(body);
  assert.deepEqual([post.schema, post.rule.id, post.rule.type, post.object.trackId, post.source.pts],
    ['media-server.va.event.v1', '9301', 'Intrusion', 7, 1250000000]);
  assert(post.timestampMs > 0);
  assertNoRecordedAt(post, 'POST');

  const read = file => fs.readFileSync(path.join(output, file));
  const sse = /^id: 1\nevent: metadata\ndata: ([^\n]+)\n\n$/.exec(read('event.sse').toString());
  assert(sse, 'expected one complete metadata SSE event');
  checkMetadata(sse[1], 'SSE', 'media-server.va.runtime-metadata.v1');
  checkMetadata(decodeWebSocket(read('event.ws')), 'WebSocket', 'media-server.va.runtime-metadata.v1');
  checkMetadata(read('datachannel.json'), 'DataChannel', 'media-server.webrtc.va-metadata.v1');
  console.log('Event POST, SSE, WS, DataChannel payloads passed', output);
} finally {
  if (receiver.listening) await new Promise(resolve => receiver.close(resolve));
  fs.rmSync(build, {recursive:true, force:true});
}
