// SPDX-License-Identifier: MPL-2.0
// One transaction owns each POST and its remote receipt from headers through DELETE.
use crate::utils::RUNTIME;
use futures::future::{AbortHandle, AbortRegistration};
use reqwest::{header::HeaderValue, Client, Url};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

static CAT: LazyLock<gst::DebugCategory> = LazyLock::new(|| {
    gst::DebugCategory::new("webrtchttp-retirement", gst::DebugColorFlags::empty(), None)
});

#[link(name = "ms_native_memory")]
unsafe extern "C" {
    fn ms_native_remote_begin_v1();
    fn ms_native_remote_end_v1(confirmed: i32);
}

pub struct OfferOptions {
    pub authorization: Option<HeaderValue>,
    pub timeout: u32,
    pub use_link_headers: bool,
}

impl OfferOptions {
    pub fn snapshot(
        endpoint: Option<&str>,
        token: Option<&str>,
        timeout: u32,
        use_link_headers: bool,
    ) -> Result<(Url, Self), &'static str> {
        let url = Url::parse(endpoint.ok_or("Missing HTTP endpoint")?)
            .map_err(|_| "Invalid HTTP endpoint")?;
        let authorization = token
            .map(|value| HeaderValue::from_str(&format!("Bearer {value}")))
            .transpose()
            .map_err(|_| "Invalid HTTP authorization header")?;
        Ok((
            url,
            Self {
                authorization,
                timeout,
                use_link_headers,
            },
        ))
    }
}

struct Receipt {
    url: Url,
    authorization: Option<HeaderValue>,
    client: Client,
    timeout: u32,
}

#[derive(Default)]
struct State {
    open: bool,
    tracked: bool,
    negotiating: bool,
    offer_origin: Option<(String, String)>,
    attempted: bool,
    posting: bool,
    callbacks: usize,
    outbound_bodies: usize,
    cancel: Option<AbortHandle>,
    sent_without_headers: bool,
    uncertain: bool,
    deleting: bool,
    receipt: Option<Receipt>,
}

#[derive(Default)]
pub struct Epoch {
    state: Mutex<State>,
}

#[derive(Default)]
pub struct Remote {
    current: Mutex<Arc<Epoch>>,
}

impl Remote {
    pub fn activate(&self) -> bool {
        let mut slot = self.current.lock().unwrap();
        let previous = slot.state.lock().unwrap();
        if previous.open
            || previous.posting
            || previous.callbacks != 0
            || previous.outbound_bodies != 0
            || previous.deleting
            || previous.uncertain
            || previous.receipt.is_some()
        {
            return false;
        }
        drop(previous);
        let epoch = Arc::new(Epoch::default());
        {
            let mut s = epoch.state.lock().unwrap();
            unsafe { ms_native_remote_begin_v1() };
            s.tracked = true;
            s.open = true;
        }
        *slot = epoch;
        true
    }

    pub fn epoch(&self) -> Arc<Epoch> {
        self.current.lock().unwrap().clone()
    }

    pub fn retire(&self) {
        self.epoch().retire();
    }
}
impl Drop for Remote {
    fn drop(&mut self) {
        self.retire();
    }
}

impl State {
    fn finish(&mut self) {
        if !self.open
            && !self.posting
            && self.callbacks == 0
            && self.outbound_bodies == 0
            && !self.deleting
            && self.receipt.is_none()
            && self.tracked
        {
            self.tracked = false;
            unsafe { ms_native_remote_end_v1(i32::from(!self.uncertain)) };
        }
    }
}

impl Epoch {
    pub fn retire(self: &Arc<Self>) {
        {
            let mut s = self.state.lock().unwrap();
            s.open = false;
            // A POST may already have reached the server. Keep reading its creation headers
            // under the original timeout; after a receipt, response-body work is cancellable.
            if !s.sent_without_headers {
                if let Some(handle) = &s.cancel {
                    handle.abort();
                }
            }
        }
        self.dispatch_cleanup();
    }

    pub fn open(&self) -> bool {
        self.state.lock().unwrap().open
    }

    #[cfg(test)]
    pub fn retired_unconfirmed(&self) -> bool {
        let state = self.state.lock().unwrap();
        !state.tracked && state.uncertain
    }

    pub fn callback(self: &Arc<Self>) -> Option<Callback> {
        let mut s = self.state.lock().unwrap();
        if !s.open {
            return None;
        }
        s.callbacks = s.callbacks.checked_add(1)?;
        Some(Callback(self.clone()))
    }

    // The SDK owns this closure while create-offer is pending. Count the entire
    // wait, including cancellation, and suppress replies from retired generations.
    pub fn offer_promise(
        self: &Arc<Self>,
        on_reply: impl FnOnce(&Self, Result<Option<&gst::StructureRef>, gst::PromiseError>) + Send + 'static,
    ) -> Option<gst::Promise> {
        let pending = self.callback()?;
        Some(gst::Promise::with_change_func(move |reply| {
            if pending.0.open() {
                on_reply(&pending.0, reply);
            }
            drop(pending);
        }))
    }

    pub fn negotiate(&self) -> bool {
        let mut s = self.state.lock().unwrap();
        if !s.open || s.negotiating {
            return false;
        }
        s.negotiating = true;
        true
    }

    pub fn remember_offer(&self, origin: Option<&gst_sdp::SDPOrigin>) -> bool {
        let mut s = self.state.lock().unwrap();
        let Some((id, version)) = origin.and_then(|o| o.sess_id().zip(o.sess_version())) else {
            return false;
        };
        if !s.open || !s.negotiating || s.offer_origin.is_some() {
            return false;
        }
        s.offer_origin = Some((id.to_owned(), version.to_owned()));
        true
    }

    pub fn begin(
        self: &Arc<Self>,
        origin: Option<&gst_sdp::SDPOrigin>,
    ) -> Option<(Post, AbortRegistration)> {
        let mut s = self.state.lock().unwrap();
        if !s.open
            || !s.negotiating
            || s.attempted
            || s.deleting
            || s.uncertain
            || s.receipt.is_some()
        {
            return None;
        }
        let observed = origin.and_then(|o| o.sess_id().zip(o.sess_version()))?;
        let expected = s.offer_origin.as_ref()?;
        if (expected.0.as_str(), expected.1.as_str()) != observed {
            return None;
        }
        let (handle, registration) = AbortHandle::new_pair();
        s.attempted = true;
        s.posting = true;
        s.cancel = Some(handle);
        Some((Post(self.clone()), registration))
    }

    fn dispatch_cleanup(self: &Arc<Self>) {
        let receipt = {
            let mut s = self.state.lock().unwrap();
            if s.open || s.posting || s.callbacks != 0 || s.deleting {
                return;
            }
            let Some(receipt) = s.receipt.take() else {
                s.finish();
                return;
            };
            s.deleting = true;
            receipt
        };
        let owner = self.clone();
        RUNTIME.spawn(async move {
            let confirmed = delete_receipt(receipt).await;
            let mut s = owner.state.lock().unwrap();
            s.uncertain |= !confirmed;
            s.deleting = false;
            s.finish();
        });
    }
}

// Admitted callbacks may reenter GStreamer. Retirement completes after they return.
pub struct Callback(Arc<Epoch>);
impl Drop for Callback {
    fn drop(&mut self) {
        self.0.state.lock().unwrap().callbacks -= 1;
        self.0.dispatch_cleanup();
    }
}

// The network stack can keep the upload after response headers and remote DELETE.
// Keep the generation charged until the final Bytes owner releases the allocation.
// A slow upload must not delay dispatch of the remote DELETE itself.
pub struct Upload(Arc<Epoch>);
impl Drop for Upload {
    fn drop(&mut self) {
        let mut s = self.0.state.lock().unwrap();
        s.outbound_bodies -= 1;
        s.finish();
    }
}

pub struct Post(Arc<Epoch>);

impl Post {
    pub fn upload(&self) -> Option<Upload> {
        let mut s = self.0.state.lock().unwrap();
        if !s.open || !s.posting {
            return None;
        }
        s.outbound_bodies = s.outbound_bodies.checked_add(1)?;
        Some(Upload(self.0.clone()))
    }
    pub fn callback(&self) -> Option<Callback> {
        self.0.callback()
    }
    pub fn open(&self) -> bool {
        self.0.open()
    }

    pub fn sending(&self) -> bool {
        let mut s = self.0.state.lock().unwrap();
        if !s.open {
            return false;
        }
        s.sent_without_headers = true;
        true
    }

    pub fn headers(&self) {
        self.0.state.lock().unwrap().sent_without_headers = false;
    }

    pub fn created(
        &self,
        response: &reqwest::Response,
        client: &Client,
        authorization: Option<HeaderValue>,
        timeout: u32,
    ) -> Result<(), &'static str> {
        let location = response
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| response.url().join(v).ok())
            .filter(|v| {
                matches!(v.scheme(), "http" | "https")
                    && v.host().is_some()
                    && v.username().is_empty()
                    && v.password().is_none()
            });
        let mut s = self.0.state.lock().unwrap();
        let Some(url) = location else {
            s.uncertain = true;
            return Err("Created resource has no usable HTTP Location; remote cleanup unconfirmed");
        };
        if s.receipt.is_some() {
            s.uncertain = true;
            return Err("Duplicate resource receipt; remote cleanup unconfirmed");
        }
        let authorization = if response.url().origin() == url.origin() {
            authorization
        } else {
            None
        };
        s.receipt = Some(Receipt {
            url,
            authorization,
            client: client.clone(),
            timeout,
        });
        Ok(())
    }

    pub fn fail(&self) {
        self.0.state.lock().unwrap().open = false;
    }
}

impl Drop for Post {
    fn drop(&mut self) {
        let mut s = self.0.state.lock().unwrap();
        let unknown = s.sent_without_headers;
        if unknown {
            s.uncertain = true;
            s.open = false;
        }
        s.posting = false;
        s.cancel = None;
        drop(s);
        if unknown {
            gst::warning!(
                CAT,
                "POST ended before response headers; remote resource is unconfirmed"
            );
        }
        self.0.dispatch_cleanup();
    }
}

async fn delete_receipt(receipt: Receipt) -> bool {
    let mut req = receipt.client.delete(receipt.url);
    if let Some(auth) = receipt.authorization {
        req = req.header(reqwest::header::AUTHORIZATION, auth);
    }
    if receipt.timeout != 0 {
        req = req.timeout(Duration::from_secs(u64::from(receipt.timeout)));
    }
    match req.send().await {
        Ok(response)
            if matches!(
                response.status(),
                reqwest::StatusCode::OK | reqwest::StatusCode::NO_CONTENT
            ) =>
        {
            true
        }
        Ok(response) => {
            gst::error!(CAT, "Remote DELETE returned HTTP {}", response.status());
            false
        }
        Err(error) => {
            gst::error!(CAT, "Remote DELETE unconfirmed: {}", error.without_url());
            false
        }
    }
}
