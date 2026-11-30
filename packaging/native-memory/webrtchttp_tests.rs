// SPDX-License-Identifier: MPL-2.0
// Run with an isolated 1 MiB native allocator. The listener accepts only loopback requests.
use crate::native_body::{status_error, NativeBody};
use crate::remote::Remote;
use crate::utils::{wait_async, WaitError};
use std::future::{poll_fn, Future};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;

unsafe extern "C" {
    fn ms_native_used_v1() -> u64;
    fn ms_native_remote_wait_v1(remaining_ms: u32) -> i32;
}

fn read_request(stream: &mut TcpStream, expected_upload: &[u8]) -> String {
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let mut data = Vec::new();
    let mut buf = [0u8; 512];
    while !data.windows(4).any(|v| v == b"\r\n\r\n") {
        let len = stream.read(&mut buf).unwrap();
        assert!(len > 0 && data.len() < 4096);
        data.extend_from_slice(&buf[..len]);
    }
    let end = data.windows(4).position(|v| v == b"\r\n\r\n").unwrap() + 4;
    let request = String::from_utf8(data[..end].to_vec()).unwrap();
    if !expected_upload.is_empty() {
        let length = request
            .lines()
            .find_map(|line| {
                let (name, value) = line.split_once(':')?;
                name.eq_ignore_ascii_case("Content-Length")
                    .then(|| value.trim().parse::<usize>().unwrap())
            })
            .unwrap();
        assert_eq!(length, expected_upload.len());
        while data.len() - end < length {
            let n = stream.read(&mut buf).unwrap();
            assert!(n > 0);
            data.extend_from_slice(&buf[..n]);
        }
        assert_eq!(&data[end..], expected_upload);
    }
    request
}

fn reply(
    listener: &TcpListener,
    status: &str,
    extra: &str,
    body: &[u8],
    expected_upload: &[u8],
) -> String {
    let (mut stream, _) = listener.accept().unwrap();
    let request = read_request(&mut stream, expected_upload);
    write!(
        stream,
        "HTTP/1.1 {status}\r\n{extra}Connection: close\r\n\r\n"
    )
    .unwrap();
    stream.write_all(body).unwrap();
    request
}

fn accept(listener: &TcpListener, status: &str, extra: &str, body: &[u8]) -> String {
    reply(listener, status, extra, body, &[])
}

#[test]
#[ignore = "requires the isolated 1 MiB SDK fixture and loopback"]
fn native_exchange_contract() {
    gst::init().unwrap();
    let used = || unsafe { ms_native_used_v1() };
    let settled = |ms| unsafe { ms_native_remote_wait_v1(ms) != 0 };
    assert_eq!(used(), 0);
    // Exercise the real GStreamer promise both before and after retirement.
    {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        let callbacks = Arc::new(AtomicUsize::new(0));
        let owner = Remote::default();
        assert!(owner.activate());
        for retire_first in [false, true] {
            let called = callbacks.clone();
            let pending = owner.epoch().offer_promise(move |_, _| {
                called.fetch_add(1, Ordering::SeqCst);
            }).unwrap();
            if retire_first {
                owner.retire();
                assert!(!owner.activate() && !settled(0));
                pending.interrupt();
            } else {
                pending.reply(None);
            }
            assert_eq!(callbacks.load(Ordering::SeqCst), 1);
        }
        assert!(settled(3000) && owner.activate());
        owner.retire();
        assert!(settled(3000));
    }
    let origin =
        gst_sdp::SDPMessage::parse_buffer(b"v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n")
            .unwrap();
    let unrelated =
        gst_sdp::SDPMessage::parse_buffer(b"v=0\r\no=- 1 3 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n")
            .unwrap();
    let rt = tokio::runtime::Runtime::new().unwrap();
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .timeout(Duration::from_secs(3))
        .build()
        .unwrap();
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let url = format!("http://{}/redirected/offer", listener.local_addr().unwrap());
    let (delete_tx, delete_rx) = std::sync::mpsc::channel();
    let (release_tx, release_rx) = std::sync::mpsc::channel();
    let server = std::thread::spawn(move || {
        let a = reply(
            &listener,
            "201 Created",
            "Location: resource\r\nContent-Length: 3\r\n",
            b"bad",
            b"offer",
        );
        let b = accept(&listener, "204 No Content", "", b"");
        delete_tx.send(()).unwrap();
        let c = accept(
            &listener,
            "400 Bad Request",
            "Content-Length: 300\r\n",
            &[b'x'; 300],
        );
        let d = accept(&listener, "200 OK", "Content-Length: 10\r\n", b"cut");
        let (mut partial, _) = listener.accept().unwrap();
        assert!(read_request(&mut partial, b"").starts_with("POST "));
        partial.write_all(b"HTTP/1.1 201 Created\r\nLocation: cancel\r\nContent-Length: 8\r\nConnection: close\r\n\r\nx").unwrap();
        assert!(
            accept(&listener, "204 No Content", "", b"").starts_with("DELETE /redirected/cancel ")
        );
        drop(partial);
        let mut negatives = Vec::new();
        for status in ["202 Accepted", "500 Failed"] {
            let create = accept(
                &listener,
                "201 Created",
                "Location: other\r\nContent-Length: 0\r\n",
                b"",
            );
            let delete = accept(&listener, status, "Content-Length: 0\r\n", b"");
            negatives.push((create, delete));
        }
        let timed = accept(
            &listener,
            "201 Created",
            "Location: slow\r\nContent-Length: 0\r\n",
            b"",
        );
        let (mut slow, _) = listener.accept().unwrap();
        slow.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        let mut first = std::io::BufReader::new(&mut slow);
        let mut request = String::new();
        std::io::BufRead::read_line(&mut first, &mut request).unwrap();
        assert!(request.starts_with("DELETE /redirected/slow "));
        // Keep the connection open until the client has reported retirement.
        release_rx.recv_timeout(Duration::from_secs(6)).unwrap();
        ([a, b, c, d], negatives, timed)
    });
    let remote = Remote::default();
    assert!(remote.activate());
    let epoch = remote.epoch();
    assert!(epoch.negotiate() && !epoch.negotiate());
    assert!(epoch.remember_offer(origin.origin()));
    assert!(epoch.begin(unrelated.origin()).is_none());
    let callback = epoch.callback().unwrap();
    let (post, _) = epoch.begin(origin.origin()).unwrap();
    assert!(epoch.begin(origin.origin()).is_none() && post.sending());
    let outgoing = NativeBody::request(b"offer", post.upload().unwrap()).unwrap();
    let held = outgoing.clone();
    let charged = used();
    assert!(charged >= 5);
    assert!(NativeBody::request(&vec![0u8; 1024 * 1024], post.upload().unwrap()).is_err());
    assert_eq!(used(), charged);
    remote.retire(); // POST may have reached the server; its eventual 201 must be collected.
    let response = rt
        .block_on(async { client.post(&url).body(outgoing).send().await })
        .unwrap();
    post.headers();
    post.created(
        &response,
        &client,
        Some("Bearer local-fixture".parse().unwrap()),
        3,
    )
    .unwrap();
    let bytes = rt.block_on(NativeBody::response(response)).unwrap();
    assert_eq!(bytes.as_ref(), b"bad");
    assert!(used() >= charged + 3);
    drop(bytes);
    post.fail();
    drop(post);
    assert!(epoch.callback().is_none() && !remote.activate() && !settled(0));
    drop(callback);
    delete_rx.recv_timeout(Duration::from_secs(3)).unwrap();
    assert_eq!(used(), charged);
    assert!(!settled(0) && !remote.activate());
    drop(held);
    assert!(settled(3000) && remote.activate() && !epoch.open());
    remote.retire();
    assert!(settled(100));
    let msg = rt.block_on(async { status_error(client.get(&url).send().await.unwrap()).await });
    assert!(msg.contains("400") && msg.ends_with("[body truncated]") && msg.len() < 400);
    let cut =
        rt.block_on(async { NativeBody::response(client.get(&url).send().await.unwrap()).await });
    assert!(cut.is_err() && used() == 0);
    // Retirement must abort the real pending response reader. The peer holds its socket
    // open until DELETE arrives, so EOF cannot produce an apparent cancellation.
    let active = Remote::default();
    assert!(active.activate());
    let epoch = active.epoch();
    assert!(epoch.negotiate() && epoch.remember_offer(origin.origin()));
    let (post, registration) = epoch.begin(origin.origin()).unwrap();
    let (ready_tx, ready_rx) = std::sync::mpsc::channel();
    let operation_client = client.clone();
    let operation_url = url.clone();
    let task = rt.spawn(async move {
        let result = wait_async(
            registration,
            async {
                // The only native allocation in this exchange is the incomplete response.
                assert!(post.sending() && used() == 0);
                let response = operation_client.post(&operation_url).send().await.unwrap();
                post.headers();
                post.created(&response, &operation_client, None, 3).unwrap();
                let mut read = std::pin::pin!(NativeBody::response(response));
                let mut ready = Some(ready_tx);
                let _ = poll_fn(|cx| {
                    let progress = read.as_mut().poll(cx);
                    if progress.is_pending() && used() > 0 {
                        if let Some(signal) = ready.take() {
                            signal.send(()).unwrap();
                        }
                    }
                    progress
                })
                .await;
            },
            3,
        )
        .await;
        matches!(result, Err(WaitError::FutureAborted))
    });
    ready_rx.recv_timeout(Duration::from_secs(3)).unwrap();
    assert!(used() > 0);
    active.retire();
    assert!(rt.block_on(task).unwrap());
    assert!(settled(3000) && used() == 0 && active.activate());
    active.retire();
    // Accepted-but-pending, failed, and timed-out deletions are different from confirmed removal.
    for case in 0..3 {
        let owner = Remote::default();
        assert!(owner.activate());
        let epoch = owner.epoch();
        assert!(epoch.negotiate() && epoch.remember_offer(origin.origin()));
        let (post, _) = epoch.begin(origin.origin()).unwrap();
        assert!(post.sending());
        let resp = rt
            .block_on(async { client.post(&url).send().await })
            .unwrap();
        post.headers();
        post.created(&resp, &client, None, 1).unwrap();
        drop(resp);
        owner.retire();
        owner.retire();
        let start = std::time::Instant::now();
        drop(post);
        assert!(!settled(2500));
        assert!(epoch.retired_unconfirmed() && !owner.activate() && used() == 0);
        if case == 2 {
            assert!(start.elapsed() >= Duration::from_secs(1));
            release_tx.send(()).unwrap();
        }
    }
    let ([a, b, c, d], negatives, timed) = server.join().unwrap();
    assert!(
        a.starts_with("POST /redirected/offer ") && b.starts_with("DELETE /redirected/resource ")
    );
    assert!(b
        .to_ascii_lowercase()
        .contains("authorization: bearer local-fixture"));
    assert!(c.starts_with("GET ") && d.starts_with("GET ") && timed.starts_with("POST "));
    assert!(negatives
        .iter()
        .all(|(p, d)| p.starts_with("POST ") && d.starts_with("DELETE /redirected/other ")));
    let lost = Remote::default();
    assert!(lost.activate());
    let epoch = lost.epoch();
    assert!(epoch.negotiate() && epoch.remember_offer(origin.origin()));
    let (post, _) = epoch.begin(origin.origin()).unwrap();
    assert!(post.sending());
    lost.retire();
    drop(post);
    assert!(!lost.activate() && !settled(0) && used() == 0);
}
