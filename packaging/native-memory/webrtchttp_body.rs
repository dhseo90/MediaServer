// SPDX-License-Identifier: MPL-2.0
// WHEP/WHIP가 소유하는 연속 HTTP 본문을 제품과 같은 SDK 예산에서 할당한다.
use bytes::Bytes;
use std::{ffi::c_void, fmt, ptr::NonNull, slice};

#[link(name = "ms_native_memory")]
unsafe extern "C" {
    fn ms_native_realloc_v1(block: *mut c_void, bytes: usize, alignment: usize) -> *mut c_void;
    fn ms_native_free_v1(block: *mut c_void);
    fn ms_native_domain_v1() -> *const c_void;
}

#[unsafe(no_mangle)]
pub extern "C" fn gst_webrtchttp_ms_memory_domain_v1() -> *const c_void {
    unsafe { ms_native_domain_v1() }
}

#[derive(Debug)]
pub enum BodyError {
    Transport(reqwest::Error),
    Allocation,
    Length,
}

impl fmt::Display for BodyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Transport(error) => write!(f, "HTTP body read failed: {error}"),
            Self::Allocation => f.write_str("HTTP body memory unavailable"),
            Self::Length => f.write_str("SDP length exceeds the GStreamer parser representation"),
        }
    }
}

#[derive(Default)]
pub struct NativeBody {
    data: Option<NonNull<u8>>,
    len: usize,
    capacity: usize,
    // Field drop follows the native free in Drop::drop.
    _upload: Option<crate::remote::Upload>,
}

// Storage is exclusively owned. Mutation needs &mut self; readers only see initialized bytes.
unsafe impl Send for NativeBody {}
unsafe impl Sync for NativeBody {}

impl NativeBody {
    fn grow(&mut self, capacity: usize) -> bool {
        let old = self
            .data
            .map_or(std::ptr::null_mut(), |ptr| ptr.as_ptr().cast());
        // The native realloc retains the old allocation on denial and charges both on growth.
        let Some(next) = NonNull::new(unsafe { ms_native_realloc_v1(old, capacity, 1) }.cast())
        else {
            return false;
        };
        self.data = Some(next);
        self.capacity = capacity;
        true
    }

    fn append(&mut self, bytes: &[u8]) -> Result<(), BodyError> {
        if bytes.is_empty() {
            return Ok(());
        }
        let len = self.len.checked_add(bytes.len()).ok_or(BodyError::Length)?;
        let max = (u32::MAX as usize).min(isize::MAX as usize);
        if len > max {
            return Err(BodyError::Length);
        }
        if len > self.capacity {
            let preferred = len.max(self.capacity.saturating_mul(2).min(max));
            if !self.grow(preferred) && (preferred == len || !self.grow(len)) {
                return Err(BodyError::Allocation);
            }
        }
        // append's source is disjoint from this exclusive allocation.
        unsafe {
            self.data
                .unwrap()
                .as_ptr()
                .add(self.len)
                .copy_from_nonoverlapping(bytes.as_ptr(), bytes.len());
        }
        self.len = len;
        Ok(())
    }

    pub fn request(bytes: &[u8], upload: crate::remote::Upload) -> Result<Bytes, BodyError> {
        let mut body = Self::default();
        body._upload = Some(upload);
        body.append(bytes)?;
        Ok(Bytes::from_owner(body))
    }

    pub async fn response(mut response: reqwest::Response) -> Result<Self, BodyError> {
        let mut body = Self::default();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|e| BodyError::Transport(e.without_url()))?
        {
            body.append(&chunk)?;
        }
        Ok(body)
    }
}

impl AsRef<[u8]> for NativeBody {
    fn as_ref(&self) -> &[u8] {
        match self.data {
            Some(ptr) => unsafe { slice::from_raw_parts(ptr.as_ptr(), self.len) },
            None => &[],
        }
    }
}

impl Drop for NativeBody {
    fn drop(&mut self) {
        if let Some(ptr) = self.data {
            unsafe { ms_native_free_v1(ptr.as_ptr().cast()) }
        }
    }
}

// The status remains an error. Only diagnostic text is clipped; SDP uses the full body path.
pub async fn status_error(mut response: reqwest::Response) -> String {
    let status = response.status();
    let mut preview = [0u8; 256];
    let mut used = 0;
    let suffix = loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                let copied = chunk.len().min(preview.len() - used);
                preview[used..used + copied].copy_from_slice(&chunk[..copied]);
                used += copied;
                if copied < chunk.len() {
                    break " [body truncated]";
                }
            }
            Ok(None) => break "",
            Err(_) => break " [body read failed]",
        }
    };
    format!(
        "Unexpected response: {} - {}{}",
        status.as_str(),
        preview[..used].escape_ascii(),
        suffix
    )
}
