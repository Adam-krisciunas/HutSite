"""Playwright + Chrome SwiftShader WebGL2 E2E harness, HTTP server, pixel analysis & self-test.

Strict discipline:
- Zero numpy imports (uses Pillow primary + pure-Python zlib/struct PNG fallback).
- Zero canvas.toDataURL() calls (always uses Playwright screenshots for WebGL pixels).
- Uses CDP Input.dispatchTouchEvent for genuine single-finger touch drags on mobile contexts.
- StaticSiteServer returns 204 ONLY for absent /favicon.ico and real 404 for all other missing paths.
"""

from __future__ import annotations

import functools
import io
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import threading
import time
import traceback
import urllib.parse
import zlib
from contextlib import contextmanager
from dataclasses import dataclass, field
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Iterator

from contracts import DOM, http_get, wait_raf

try:
    from PIL import Image, ImageChops, ImageStat

    HAS_PIL = True
except ImportError:
    Image = None  # type: ignore[assignment]
    ImageChops = None  # type: ignore[assignment]
    ImageStat = None  # type: ignore[assignment]
    HAS_PIL = False

# ---------------------------------------------------------------------------
# Constants & Configuration
# ---------------------------------------------------------------------------

CHROME_EXECUTABLE = os.getenv("CHROME_EXECUTABLE") or shutil.which("google-chrome") or shutil.which("chromium")

CHROME_WEBGL_ARGS: list[str] = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
    "--disable-dev-shm-usage",
]

DEFAULT_VIEWPORTS: dict[str, dict[str, int]] = {
    "desktop": {"width": 1280, "height": 720},
    "mobile_touch": {"width": 390, "height": 844},
    "reduced_motion": {"width": 1280, "height": 720},
}

MIME_OVERRIDES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm",
    ".txt": "text/plain; charset=utf-8",
}

WEBGL_BLOCK_INIT_SCRIPT = """
(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    if (typeof type === 'string' && type.toLowerCase().includes('webgl')) {
      return null;
    }
    return orig.call(this, type, ...args);
  };
})();
"""

AUDIO_BLOCK_INIT_SCRIPT = """
(() => {
  try { Object.defineProperty(window, 'AudioContext', { value: undefined, configurable: true }); } catch {}
  try { Object.defineProperty(window, 'webkitAudioContext', { value: undefined, configurable: true }); } catch {}
})();
"""


# ---------------------------------------------------------------------------
# Built-in Ephemeral Local Static HTTP Server
# ---------------------------------------------------------------------------


class _ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class StaticSiteHandler(SimpleHTTPRequestHandler):
    verbose_logs: bool = False

    def guess_type(self, path: str) -> str:
        ext = os.path.splitext(path)[1].lower()
        if ext in MIME_OVERRIDES:
            return MIME_OVERRIDES[ext]
        return super().guess_type(path)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == "/favicon.ico":
            fs_path = self.translate_path(self.path)
            if not os.path.isfile(fs_path):
                self.send_response(204)
                self.end_headers()
                return
        super().do_GET()

    def log_message(self, format: str, *args: Any) -> None:
        if self.verbose_logs:
            super().log_message(format, *args)


class StaticSiteServer:
    """Background ThreadingHTTPServer bound to 127.0.0.1:0."""

    def __init__(self, directory: Path | str, verbose: bool = False) -> None:
        self.directory = Path(directory).resolve()
        self.verbose = verbose
        self._httpd: _ReusableThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self._base_url: str = ""

    @property
    def base_url(self) -> str:
        if not self._base_url:
            raise RuntimeError("StaticSiteServer is not started")
        return self._base_url

    def start(self) -> str:
        if self._httpd is not None:
            return self._base_url
        handler_cls = type(
            "ConfiguredStaticSiteHandler",
            (StaticSiteHandler,),
            {"verbose_logs": self.verbose},
        )
        handler = functools.partial(handler_cls, directory=str(self.directory))
        self._httpd = _ReusableThreadingHTTPServer(("127.0.0.1", 0), handler)
        host, port = self._httpd.server_address[:2]
        self._base_url = f"http://{host}:{port}"
        self._thread = threading.Thread(target=self._httpd.serve_forever, name="night-camp-http", daemon=True)
        self._thread.start()
        return self._base_url

    def stop(self) -> None:
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
            finally:
                self._httpd.server_close()
                self._httpd = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None
        self._base_url = ""

    def __enter__(self) -> "StaticSiteServer":
        self.start()
        return self

    def __exit__(self, *exc: Any) -> None:
        self.stop()


# ---------------------------------------------------------------------------
# Per-Page Console / PageError / RequestFailed Collector
# ---------------------------------------------------------------------------


@dataclass
class PageErrors:
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    request_failures: list[str] = field(default_factory=list)


class ErrorTracker:
    def __init__(self, page: Any) -> None:
        self._console_errors: list[str] = []
        self._page_errors: list[str] = []
        self._request_failures: list[str] = []

        def _on_console(msg: Any) -> None:
            if msg.type == "error":
                self._console_errors.append(str(msg.text))

        def _on_pageerror(exc: Any) -> None:
            self._page_errors.append(str(exc))

        def _on_requestfailed(req: Any) -> None:
            self._request_failures.append(f"{req.method} {req.url}: {req.failure}")

        page.on("console", _on_console)
        page.on("pageerror", _on_pageerror)
        page.on("requestfailed", _on_requestfailed)

    def clear(self) -> None:
        self._console_errors.clear()
        self._page_errors.clear()
        self._request_failures.clear()

    def snapshot(self) -> PageErrors:
        return PageErrors(
            console_errors=list(self._console_errors),
            page_errors=list(self._page_errors),
            request_failures=list(self._request_failures),
        )

    def has_errors(self) -> bool:
        return bool(self._console_errors or self._page_errors)

    def assert_no_page_errors(self, label: str = "") -> None:
        if self._page_errors:
            prefix = f"[{label}] " if label else ""
            raise AssertionError(f"{prefix}Uncaught pageerror(s): {self._page_errors!r}")

    def assert_clean(self, label: str = "") -> None:
        self.assert_no_page_errors(label=label)
        if self._console_errors:
            prefix = f"[{label}] " if label else ""
            raise AssertionError(f"{prefix}Unexpected console.error(s): {self._console_errors!r}")


# ---------------------------------------------------------------------------
# App Readiness, State Reset & Deterministic Input Helpers
# ---------------------------------------------------------------------------


def wait_frames(page: Any, count: int = 2) -> None:
    wait_raf(page, frames=count)


def wait_for_app_ready(
    page: Any, timeout_ms: int = 15000, expect_webgl: bool = True, expand_menu: bool = True
) -> dict[str, Any]:
    page.wait_for_function(
        "() => Boolean(window.__NIGHT_CAMP__ && typeof window.__NIGHT_CAMP__.getState === 'function' && window.__NIGHT_CAMP__.getState().ready === true)",
        timeout=timeout_ms,
    )
    wait_frames(page, 2)
    state = page.evaluate("() => window.__NIGHT_CAMP__.getState()")
    assert isinstance(state, dict) and state.get("ready") is True, f"App did not become ready: {state!r}"
    if expect_webgl:
        assert state.get("webglAvailable") is True, (
            f"Expected WebGL2 to be available under SwiftShader, got state={state!r}"
        )
    # Existing control journeys start with the navigation available. Leave deep links alone.
    if expand_menu and not state.get("activePanel"):
        page.locator('#menu-toggle[aria-expanded="false"]').click()
    return state


def wait_for_state(page: Any, js_predicate: str, timeout_ms: int = 5000) -> dict[str, Any]:
    page.wait_for_function(
        f"() => {{ const state = window.__NIGHT_CAMP__ && window.__NIGHT_CAMP__.getState(); return Boolean(state && ({js_predicate})); }}",
        timeout=timeout_ms,
    )
    return page.evaluate("() => window.__NIGHT_CAMP__.getState()")


def reset_app_state(
    page: Any,
    tracker: ErrorTracker,
    base_url: str,
    profile: str = "desktop",
    hard_reset: bool = False,
) -> None:
    """Restore pooled page to clean default home state between tests."""
    vp = DEFAULT_VIEWPORTS.get(profile, DEFAULT_VIEWPORTS["desktop"])
    page.emulate_media(media="screen")
    cur_vp = page.viewport_size
    if not cur_vp or cur_vp["width"] != vp["width"] or cur_vp["height"] != vp["height"]:
        page.set_viewport_size(vp)

    cur_url = page.url or ""
    need_goto = hard_reset or (not cur_url.startswith(base_url.rstrip("/")))
    if need_goto:
        tracker.clear()
        page.goto(base_url, wait_until="domcontentloaded")
        wait_for_app_ready(page, timeout_ms=15000, expect_webgl=True)
        tracker.clear()
        return

    page.evaluate(
        """() => {
            if (window.location.hash) {
                history.replaceState(null, '', window.location.pathname + window.location.search);
            }
            const api = window.__NIGHT_CAMP__;
            if (!api || typeof api.getState !== 'function') return;
            let st = api.getState();
            if (st.activePanel !== null && st.activePanel !== '') {
                api.closePanel();
            }
            if (st.fullUvMode && typeof api.setFullUv === 'function') {
                api.setFullUv(false);
            }
            if (st.uvActive && typeof api.setUv === 'function') {
                api.setUv(false);
            }
            if (typeof api.resetCamera === 'function') {
                api.resetCamera();
            }
            for (let i = 0; i < 4; i++) {
                st = api.getState();
                if (String(st.fireState || '').toLowerCase() === 'steady') break;
                api.cycleFire();
            }
            st = api.getState();
            if (st.audioEnabled) {
                const audioBtn = document.querySelector('#btn-audio');
                if (audioBtn) audioBtn.click();
            }
            for (let i = 0; i < 4; i++) {
                st = api.getState();
                if (String(st.quality || '').toLowerCase() === 'auto') break;
                const qBtn = document.querySelector('#btn-quality');
                if (!qBtn) break;
                qBtn.click();
            }
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
        }"""
    )
    page.wait_for_function(
        """() => {
            const st = window.__NIGHT_CAMP__ && window.__NIGHT_CAMP__.getState();
            return Boolean(st && st.mode === 'free' && (st.activePanel === null || st.activePanel === ''));
        }""",
        timeout=5000,
    )
    from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

    try:
        page.wait_for_function(
            """() => {
                const st = window.__NIGHT_CAMP__ && window.__NIGHT_CAMP__.getState();
                if (!st || st.uvActive || st.fullUvMode) return false;
                const extractReveal = (entry) => {
                    if (typeof entry === 'number') return entry;
                    if (entry && typeof entry === 'object') {
                        for (const k of ['reveal', 'revealAmount', 'visibility', 'value']) {
                            if (typeof entry[k] === 'number') return entry[k];
                        }
                    }
                    return 0;
                };
                const allCleared = (col) => {
                    if (!col) return true;
                    const items = Array.isArray(col) ? col : Object.values(col);
                    for (const item of items) {
                        const v = extractReveal(item);
                        if (Number.isFinite(v) && v >= 0.05) return false;
                    }
                    return true;
                };
                return allCleared(st.constellations) && allCleared(st.easterEggs);
            }""",
            timeout=3500,
        )
    except PlaywrightTimeoutError:
        tracker.clear()
        page.goto(base_url, wait_until="domcontentloaded")
        wait_for_app_ready(page, timeout_ms=15000, expect_webgl=True)
        tracker.clear()
        return

    if profile != "mobile_touch":
        page.mouse.move(10, 10)
    wait_frames(page, 2)
    tracker.clear()


def mouse_drag(page: Any, x1: float, y1: float, x2: float, y2: float, steps: int = 10) -> None:
    page.mouse.move(x1, y1)
    page.mouse.down()
    page.mouse.move(x2, y2, steps=max(1, int(steps)))
    page.mouse.up()


def touch_tap(page: Any, x: float, y: float) -> None:
    page.touchscreen.tap(x, y)


def touch_drag(
    page: Any,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    steps: int = 10,
    step_delay_ms: int = 16,
) -> None:
    """Dispatch real single-finger Chromium touch events via CDP Input.dispatchTouchEvent."""
    cdp = page.context.new_cdp_session(page)
    try:
        cdp.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchStart",
                "touchPoints": [{"x": float(x1), "y": float(y1), "id": 1}],
            },
        )
        n = max(1, int(steps))
        delay_s = max(0.0, float(step_delay_ms) / 1000.0)
        for i in range(1, n + 1):
            t = i / n
            px = float(x1) + (float(x2) - float(x1)) * t
            py = float(y1) + (float(y2) - float(y1)) * t
            cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchMove",
                    "touchPoints": [{"x": px, "y": py, "id": 1}],
                },
            )
            if delay_s > 0:
                time.sleep(delay_s)
        cdp.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchEnd",
                "touchPoints": [],
            },
        )
    finally:
        cdp.detach()


# ---------------------------------------------------------------------------
# Session-Scoped Browser & PagePool
# ---------------------------------------------------------------------------


class PagePool:
    """Manages a single session-scoped Chrome SwiftShader browser and pooled/fresh contexts."""

    def __init__(
        self,
        base_url: str,
        headless: bool = True,
        extra_args: list[str] | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.headless = headless
        self.extra_args = list(extra_args or [])
        self._pw: Any = None
        self._browser: Any = None
        self._pooled: dict[str, tuple[Any, Any, ErrorTracker]] = {}

    def start(self) -> None:
        if self._browser is not None:
            return
        from playwright.sync_api import sync_playwright

        self._pw = sync_playwright().start()
        args = list(CHROME_WEBGL_ARGS) + self.extra_args
        self._browser = self._pw.chromium.launch(
            executable_path=CHROME_EXECUTABLE,
            headless=self.headless,
            args=args,
        )

    def close(self) -> None:
        for profile in list(self._pooled.keys()):
            self.invalidate(profile)
        if self._browser is not None:
            try:
                self._browser.close()
            finally:
                self._browser = None
        if self._pw is not None:
            try:
                self._pw.stop()
            finally:
                self._pw = None

    def invalidate(self, profile: str) -> None:
        entry = self._pooled.pop(profile, None)
        if entry is None:
            return
        ctx, _page, _tracker = entry
        try:
            ctx.close()
        except Exception:
            pass

    def acquire(
        self,
        profile: str = "desktop",
        hard_reset: bool = False,
        on_failure: Callable[[Any, ErrorTracker | None, BaseException], None] | None = None,
    ) -> tuple[Any, ErrorTracker]:
        self.start()
        if profile in self._pooled:
            ctx, page, tracker = self._pooled[profile]
            if not page.is_closed():
                try:
                    reset_app_state(page, tracker, self.base_url, profile=profile, hard_reset=hard_reset)
                    return page, tracker
                except Exception as exc:
                    if on_failure is not None:
                        try:
                            on_failure(page, tracker, exc)
                        except Exception as diag_exc:
                            print(f"[e2e] diagnostic callback failed during reset: {diag_exc}", file=sys.stderr)
                    self.invalidate(profile)
                    raise
            self.invalidate(profile)

        vp = DEFAULT_VIEWPORTS.get(profile, DEFAULT_VIEWPORTS["desktop"])
        kwargs: dict[str, Any] = {"viewport": dict(vp)}
        if profile == "mobile_touch":
            kwargs["has_touch"] = True
            kwargs["is_mobile"] = True
        if profile == "reduced_motion":
            kwargs["reduced_motion"] = "reduce"

        ctx = self._browser.new_context(**kwargs)
        page: Any = None
        tracker: ErrorTracker | None = None
        try:
            page = ctx.new_page()
            tracker = ErrorTracker(page)
            page.goto(self.base_url, wait_until="domcontentloaded")
            wait_for_app_ready(page, timeout_ms=15000, expect_webgl=True)
            tracker.assert_clean(f"boot:{profile}")
        except Exception as exc:
            if on_failure is not None:
                try:
                    on_failure(page, tracker, exc)
                except Exception as diag_exc:
                    print(f"[e2e] diagnostic callback failed during boot: {diag_exc}", file=sys.stderr)
            try:
                ctx.close()
            except Exception as close_exc:
                print(f"[e2e] context close failed during boot cleanup: {close_exc}", file=sys.stderr)
            raise
        self._pooled[profile] = (ctx, page, tracker)
        return page, tracker

    @contextmanager
    def fresh_context(
        self,
        *,
        viewport: dict[str, int] | None = None,
        has_touch: bool = False,
        is_mobile: bool = False,
        device_scale_factor: float = 1.0,
        reduced_motion: str | None = None,
        block_webgl: bool = False,
        block_audio: bool = False,
        init_scripts: list[str] | None = None,
        routes: list[tuple[str, Callable[..., Any]]] | None = None,
        url: str | None = None,
        url_hash: str = "",
        wait_ready: bool = True,
        expand_menu: bool = True,
        expect_webgl: bool = True,
        allow_console_errors: bool = False,
        verify_errors_on_exit: bool = True,
        on_failure: Callable[[Any, ErrorTracker | None, BaseException], None] | None = None,
    ) -> Iterator[tuple[Any, ErrorTracker]]:
        self.start()
        vp = dict(viewport) if viewport is not None else dict(DEFAULT_VIEWPORTS["desktop"])
        kwargs: dict[str, Any] = {
            "viewport": vp,
            "has_touch": has_touch,
            "is_mobile": is_mobile,
            "device_scale_factor": device_scale_factor,
        }
        if reduced_motion is not None:
            kwargs["reduced_motion"] = reduced_motion

        ctx = self._browser.new_context(**kwargs)
        page: Any = None
        tracker: ErrorTracker | None = None
        try:
            if block_webgl:
                ctx.add_init_script(WEBGL_BLOCK_INIT_SCRIPT)
            if block_audio:
                ctx.add_init_script(AUDIO_BLOCK_INIT_SCRIPT)
            for script in init_scripts or []:
                ctx.add_init_script(script)

            page = ctx.new_page()
            tracker = ErrorTracker(page)
            for pattern, handler in routes or []:
                page.route(pattern, handler)

            target_url = url if url is not None else self.base_url
            if url_hash:
                clean_hash = url_hash if url_hash.startswith("#") else f"#{url_hash}"
                base_no_frag = target_url.split("#", 1)[0]
                if base_no_frag.endswith(".html") or base_no_frag.endswith(".htm"):
                    target_url = f"{base_no_frag}{clean_hash}"
                else:
                    target_url = f"{base_no_frag.rstrip('/')}/{clean_hash}"

            page.goto(target_url, wait_until="domcontentloaded")
            if wait_ready:
                eff_webgl = expect_webgl and (not block_webgl)
                wait_for_app_ready(page, timeout_ms=15000, expect_webgl=eff_webgl, expand_menu=expand_menu)

            yield page, tracker

            if verify_errors_on_exit:
                if allow_console_errors or block_webgl or block_audio:
                    tracker.assert_no_page_errors("fresh_context")
                else:
                    tracker.assert_clean("fresh_context")
        except Exception as exc:
            if on_failure is not None:
                try:
                    on_failure(page, tracker, exc)
                except Exception as diag_exc:
                    print(f"[e2e] diagnostic callback failed in fresh_context: {diag_exc}", file=sys.stderr)
            raise
        finally:
            ctx.close()


@dataclass
class TestContext:
    base_url: str
    dist_dir: Path
    project_root: Path
    screenshots_dir: Path
    pool: PagePool | None = None
    page: Any = None
    tracker: ErrorTracker | None = None
    test_id: str = "unknown_test"
    last_failure_diag: dict[str, Any] | None = None

    def _record_failure_diag(
        self,
        page: Any,
        tracker: ErrorTracker | None,
        exc: BaseException,
    ) -> None:
        if self.last_failure_diag is None:
            self.last_failure_diag = capture_failure_diagnostics(
                page, tracker, self.test_id, exc, self.screenshots_dir
            )

    def fresh_context(self, **kwargs: Any) -> Any:
        assert self.pool is not None, "TestContext.pool is not initialized"
        kwargs.setdefault("on_failure", self._record_failure_diag)
        return self.pool.fresh_context(**kwargs)

    def resolve_url(self, rel_path: str) -> str:
        return f"{self.base_url.rstrip('/')}/{rel_path.lstrip('/')}"


# ---------------------------------------------------------------------------
# PNG Decoding & Pixel Analysis (Pillow Primary + Pure-Python Fallback)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ImageStats:
    width: int
    height: int
    mean_r: float
    mean_g: float
    mean_b: float
    std_r: float
    std_g: float
    std_b: float
    mean_luminance: float
    std_luminance: float
    non_black_ratio: float


@dataclass(frozen=True)
class ImageDiff:
    width: int
    height: int
    changed_ratio: float
    mean_abs_diff: float
    max_channel_diff: int


def _paeth_predictor(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def decode_png_pure(png_bytes: bytes) -> tuple[int, int, bytes]:
    """Pure-Python 8-bit PNG decoder (color types 0, 2, 3, 4, 6; filters 0..4) -> (w, h, RGB bytes)."""
    if len(png_bytes) < 24 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Invalid PNG signature")

    pos = 8
    width = 0
    height = 0
    bit_depth = 0
    color_type = 0
    palette: bytes = b""
    idat_chunks: list[bytes] = []

    while pos + 8 <= len(png_bytes):
        length, ctype = struct.unpack(">I4s", png_bytes[pos : pos + 8])
        pos += 8
        chunk_data = png_bytes[pos : pos + length]
        pos += length + 4  # skip CRC
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", chunk_data)
            if bit_depth != 8 or comp != 0 or filt != 0 or interlace != 0:
                raise ValueError(
                    f"Unsupported PNG format: bit_depth={bit_depth}, comp={comp}, filt={filt}, interlace={interlace}"
                )
        elif ctype == b"PLTE":
            palette = chunk_data
        elif ctype == b"IDAT":
            idat_chunks.append(chunk_data)
        elif ctype == b"IEND":
            break

    if width <= 0 or height <= 0:
        raise ValueError("PNG missing valid IHDR")

    bpp_map = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
    if color_type not in bpp_map:
        raise ValueError(f"Unsupported PNG color_type={color_type}")
    bpp = bpp_map[color_type]
    stride = width * bpp

    raw = zlib.decompress(b"".join(idat_chunks))
    expected_len = height * (1 + stride)
    if len(raw) < expected_len:
        raise ValueError(f"Truncated PNG IDAT stream: {len(raw)} < {expected_len}")

    prev_row = bytearray(stride)
    rgb = bytearray(width * height * 3)
    out_idx = 0
    in_idx = 0

    for _y in range(height):
        filt_type = raw[in_idx]
        in_idx += 1
        cur = bytearray(raw[in_idx : in_idx + stride])
        in_idx += stride

        if filt_type == 1:  # Sub
            for i in range(bpp, stride):
                cur[i] = (cur[i] + cur[i - bpp]) & 0xFF
        elif filt_type == 2:  # Up
            for i in range(stride):
                cur[i] = (cur[i] + prev_row[i]) & 0xFF
        elif filt_type == 3:  # Average
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + ((left + prev_row[i]) >> 1)) & 0xFF
        elif filt_type == 4:  # Paeth
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                up = prev_row[i]
                up_left = prev_row[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + _paeth_predictor(left, up, up_left)) & 0xFF
        elif filt_type != 0:
            raise ValueError(f"Unsupported PNG filter type {filt_type}")

        if color_type == 2:
            rgb[out_idx : out_idx + stride] = cur
            out_idx += stride
        elif color_type == 6:
            for i in range(0, stride, 4):
                rgb[out_idx] = cur[i]
                rgb[out_idx + 1] = cur[i + 1]
                rgb[out_idx + 2] = cur[i + 2]
                out_idx += 3
        elif color_type == 0:
            for g in cur:
                rgb[out_idx] = g
                rgb[out_idx + 1] = g
                rgb[out_idx + 2] = g
                out_idx += 3
        elif color_type == 4:
            for i in range(0, stride, 2):
                g = cur[i]
                rgb[out_idx] = g
                rgb[out_idx + 1] = g
                rgb[out_idx + 2] = g
                out_idx += 3
        elif color_type == 3:
            for idx in cur:
                p = idx * 3
                rgb[out_idx] = palette[p]
                rgb[out_idx + 1] = palette[p + 1]
                rgb[out_idx + 2] = palette[p + 2]
                out_idx += 3

        prev_row = cur

    return width, height, bytes(rgb)


def decode_png(png_bytes: bytes, force_pure: bool = False) -> tuple[int, int, bytes]:
    if HAS_PIL and not force_pure:
        im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
        return im.width, im.height, im.tobytes()
    return decode_png_pure(png_bytes)


def _crop_rgb_bytes(width: int, height: int, rgb: bytes, crop_box: tuple[int, int, int, int]) -> tuple[int, int, bytes]:
    left = max(0, min(width, int(crop_box[0])))
    top = max(0, min(height, int(crop_box[1])))
    right = max(left, min(width, int(crop_box[2])))
    bottom = max(top, min(height, int(crop_box[3])))
    cw = right - left
    ch = bottom - top
    assert cw > 0 and ch > 0, f"Empty crop_box {crop_box} for image {width}x{height}"
    out = bytearray(cw * ch * 3)
    row_bytes = cw * 3
    for row in range(ch):
        src_start = ((top + row) * width + left) * 3
        dst_start = row * row_bytes
        out[dst_start : dst_start + row_bytes] = rgb[src_start : src_start + row_bytes]
    return cw, ch, bytes(out)


def analyze_png(
    png_bytes: bytes,
    crop_box: tuple[int, int, int, int] | None = None,
    force_pure: bool = False,
) -> ImageStats:
    if HAS_PIL and not force_pure:
        im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
        if crop_box is not None:
            im = im.crop(crop_box)
        w, h = im.size
        assert w > 0 and h > 0, f"Empty image after crop: {w}x{h}"
        st_rgb = ImageStat.Stat(im)
        lum = im.convert("L")
        st_lum = ImageStat.Stat(lum)
        r_band, g_band, b_band = im.split()
        max_band = ImageChops.lighter(ImageChops.lighter(r_band, g_band), b_band)
        hist = max_band.histogram()
        total = w * h
        non_black = sum(hist[9:]) / max(1, total)
        return ImageStats(
            width=w,
            height=h,
            mean_r=float(st_rgb.mean[0]),
            mean_g=float(st_rgb.mean[1]),
            mean_b=float(st_rgb.mean[2]),
            std_r=float(st_rgb.stddev[0]),
            std_g=float(st_rgb.stddev[1]),
            std_b=float(st_rgb.stddev[2]),
            mean_luminance=float(st_lum.mean[0]),
            std_luminance=float(st_lum.stddev[0]),
            non_black_ratio=float(non_black),
        )

    w, h, rgb = decode_png_pure(png_bytes)
    if crop_box is not None:
        w, h, rgb = _crop_rgb_bytes(w, h, rgb, crop_box)
    n = w * h
    sum_r = sum_g = sum_b = 0.0
    sum_r2 = sum_g2 = sum_b2 = 0.0
    sum_l = sum_l2 = 0.0
    non_black = 0
    for i in range(0, len(rgb), 3):
        r = rgb[i]
        g = rgb[i + 1]
        b = rgb[i + 2]
        sum_r += r
        sum_g += g
        sum_b += b
        sum_r2 += r * r
        sum_g2 += g * g
        sum_b2 += b * b
        lum_val = 0.299 * r + 0.587 * g + 0.114 * b
        sum_l += lum_val
        sum_l2 += lum_val * lum_val
        if max(r, g, b) > 8:
            non_black += 1

    inv = 1.0 / max(1, n)
    mr, mg, mb, ml = sum_r * inv, sum_g * inv, sum_b * inv, sum_l * inv
    sr = math.sqrt(max(0.0, sum_r2 * inv - mr * mr))
    sg = math.sqrt(max(0.0, sum_g2 * inv - mg * mg))
    sb = math.sqrt(max(0.0, sum_b2 * inv - mb * mb))
    sl = math.sqrt(max(0.0, sum_l2 * inv - ml * ml))
    return ImageStats(
        width=w,
        height=h,
        mean_r=mr,
        mean_g=mg,
        mean_b=mb,
        std_r=sr,
        std_g=sg,
        std_b=sb,
        mean_luminance=ml,
        std_luminance=sl,
        non_black_ratio=non_black * inv,
    )


def compare_pngs(
    png_a: bytes,
    png_b: bytes,
    threshold: int = 15,
    crop_box: tuple[int, int, int, int] | None = None,
    force_pure: bool = False,
) -> ImageDiff:
    if HAS_PIL and not force_pure:
        im_a = Image.open(io.BytesIO(png_a)).convert("RGB")
        im_b = Image.open(io.BytesIO(png_b)).convert("RGB")
        if crop_box is not None:
            im_a = im_a.crop(crop_box)
            im_b = im_b.crop(crop_box)
        assert im_a.size == im_b.size, f"PNG size mismatch: {im_a.size} vs {im_b.size}"
        w, h = im_a.size
        diff = ImageChops.difference(im_a, im_b)
        st = ImageStat.Stat(diff)
        mean_abs = sum(st.mean) / 3.0
        r_d, g_d, b_d = diff.split()
        max_ch_img = ImageChops.lighter(ImageChops.lighter(r_d, g_d), b_d)
        hist = max_ch_img.histogram()
        total = max(1, w * h)
        changed = sum(hist[threshold + 1 :]) / total
        max_diff = 0
        for idx in range(255, -1, -1):
            if hist[idx] > 0:
                max_diff = idx
                break
        return ImageDiff(
            width=w,
            height=h,
            changed_ratio=float(changed),
            mean_abs_diff=float(mean_abs),
            max_channel_diff=int(max_diff),
        )

    wa, ha, rgba = decode_png_pure(png_a)
    wb, hb, rgbb = decode_png_pure(png_b)
    if crop_box is not None:
        wa, ha, rgba = _crop_rgb_bytes(wa, ha, rgba, crop_box)
        wb, hb, rgbb = _crop_rgb_bytes(wb, hb, rgbb, crop_box)
    assert (wa, ha) == (wb, hb), f"PNG size mismatch: {(wa, ha)} vs {(wb, hb)}"
    n = wa * ha
    changed_px = 0
    sum_abs = 0.0
    max_diff = 0
    for i in range(0, len(rgba), 3):
        dr = abs(rgba[i] - rgbb[i])
        dg = abs(rgba[i + 1] - rgbb[i + 1])
        db = abs(rgba[i + 2] - rgbb[i + 2])
        m = max(dr, dg, db)
        if m > threshold:
            changed_px += 1
        if m > max_diff:
            max_diff = m
        sum_abs += (dr + dg + db) / 3.0
    return ImageDiff(
        width=wa,
        height=ha,
        changed_ratio=changed_px / max(1, n),
        mean_abs_diff=sum_abs / max(1, n),
        max_channel_diff=max_diff,
    )


def _distinct_colors_thumb(png_bytes: bytes, crop_box: tuple[int, int, int, int] | None = None) -> int:
    if HAS_PIL:
        im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
        if crop_box is not None:
            im = im.crop(crop_box)
        thumb = im.resize((160, 90))
        colors = thumb.getcolors(maxcolors=20000)
        return len(colors) if colors is not None else 20000
    w, h, rgb = decode_png_pure(png_bytes)
    if crop_box is not None:
        w, h, rgb = _crop_rgb_bytes(w, h, rgb, crop_box)
    step_x = max(1, w // 80)
    step_y = max(1, h // 45)
    uniq: set[tuple[int, int, int]] = set()
    for y in range(0, h, step_y):
        for x in range(0, w, step_x):
            idx = (y * w + x) * 3
            uniq.add((rgb[idx], rgb[idx + 1], rgb[idx + 2]))
    return len(uniq)


def assert_non_blank(
    png_bytes: bytes,
    *,
    min_std_lum: float = 2.0,
    min_non_black_ratio: float = 0.02,
    min_unique_colors: int = 8,
    crop_box: tuple[int, int, int, int] | None = None,
    label: str = "",
) -> ImageStats:
    stats = analyze_png(png_bytes, crop_box=crop_box)
    prefix = f"[{label}] " if label else ""
    assert stats.std_luminance >= min_std_lum or max(stats.std_r, stats.std_g, stats.std_b) >= min_std_lum, (
        f"{prefix}Image appears blank/flat: mean_rgb=({stats.mean_r:.1f},{stats.mean_g:.1f},{stats.mean_b:.1f}), "
        f"mean_lum={stats.mean_luminance:.2f}, std_lum={stats.std_luminance:.2f}, "
        f"non_black_ratio={stats.non_black_ratio:.3f}"
    )
    assert stats.non_black_ratio >= min_non_black_ratio, (
        f"{prefix}Image is mostly black: non_black_ratio={stats.non_black_ratio:.4f} < {min_non_black_ratio}"
    )
    assert stats.mean_luminance <= 248.0, (
        f"{prefix}Image is washed out white: mean_luminance={stats.mean_luminance:.1f}"
    )
    if min_unique_colors > 0:
        uniq = _distinct_colors_thumb(png_bytes, crop_box=crop_box)
        assert uniq >= min_unique_colors, (
            f"{prefix}Image lacks color richness: distinct_colors={uniq} < {min_unique_colors}"
        )
    return stats


def _to_png_bytes(path_or_bytes: Path | str | bytes) -> tuple[bytes, int]:
    if isinstance(path_or_bytes, (bytes, bytearray)):
        raw = bytes(path_or_bytes)
        return raw, len(raw)
    p = Path(path_or_bytes)
    assert p.is_file(), f"PNG file does not exist: {p}"
    raw = p.read_bytes()
    return raw, len(raw)


def assert_rich_non_blank_png(
    path_or_bytes: Path | str | bytes,
    *,
    expected_size: tuple[int, int] | None = None,
    min_file_bytes: int = 10_000,
    min_max_stddev: float = 10.0,
    min_mean_luma: float = 5.0,
    max_mean_luma: float = 245.0,
    min_distinct_colors: int = 25,
    min_non_black_ratio: float = 0.12,
    label: str = "",
) -> dict[str, Any]:
    raw, file_bytes = _to_png_bytes(path_or_bytes)
    prefix = f"[{label}] " if label else ""
    assert file_bytes >= min_file_bytes, f"{prefix}PNG too small: {file_bytes} B < {min_file_bytes} B"
    stats = analyze_png(raw)
    if expected_size is not None:
        assert (stats.width, stats.height) == expected_size, (
            f"{prefix}Unexpected PNG dimensions {(stats.width, stats.height)}, expected {expected_size}"
        )
    max_std = max(stats.std_r, stats.std_g, stats.std_b)
    assert max_std >= min_max_stddev, (
        f"{prefix}PNG max_stddev={max_std:.2f} < {min_max_stddev} "
        f"(mean_luma={stats.mean_luminance:.2f}, std_rgb=({stats.std_r:.1f},{stats.std_g:.1f},{stats.std_b:.1f}))"
    )
    assert min_mean_luma <= stats.mean_luminance <= max_mean_luma, (
        f"{prefix}PNG mean_luma={stats.mean_luminance:.2f} outside [{min_mean_luma}, {max_mean_luma}]"
    )
    assert stats.non_black_ratio >= min_non_black_ratio, (
        f"{prefix}PNG non_black_ratio={stats.non_black_ratio:.3f} < {min_non_black_ratio}"
    )
    distinct = _distinct_colors_thumb(raw)
    assert distinct >= min_distinct_colors, (
        f"{prefix}PNG distinct_colors_thumb={distinct} < {min_distinct_colors}"
    )
    return {
        "width": stats.width,
        "height": stats.height,
        "file_bytes": file_bytes,
        "mean_rgb": (stats.mean_r, stats.mean_g, stats.mean_b),
        "stddev_rgb": (stats.std_r, stats.std_g, stats.std_b),
        "max_stddev": max_std,
        "mean_luma": stats.mean_luminance,
        "non_black_ratio": stats.non_black_ratio,
        "distinct_colors_thumb": distinct,
    }


def compute_png_mean_abs_diff(path_or_bytes_a: Path | str | bytes, path_or_bytes_b: Path | str | bytes) -> float:
    raw_a, _ = _to_png_bytes(path_or_bytes_a)
    raw_b, _ = _to_png_bytes(path_or_bytes_b)
    return compare_pngs(raw_a, raw_b).mean_abs_diff


def region_warm_stats(png_bytes: bytes, cx: float, cy: float, half: int = 85) -> dict[str, float]:
    w, h, rgb = decode_png(png_bytes)
    left = max(0, int(cx - half))
    top = max(0, int(cy - half))
    right = min(w, int(cx + half))
    bottom = min(h, int(cy + half))
    cw, ch, crop_rgb = _crop_rgb_bytes(w, h, rgb, (left, top, right, bottom))
    n = max(1, cw * ch)
    warm_count = 0
    sum_r = 0.0
    sum_b = 0.0
    sum_luma = 0.0
    for i in range(0, len(crop_rgb), 3):
        r = crop_rgb[i]
        g = crop_rgb[i + 1]
        b = crop_rgb[i + 2]
        if r > 70 and (r - b) > 20:
            warm_count += 1
        sum_r += r
        sum_b += b
        sum_luma += 0.299 * r + 0.587 * g + 0.114 * b
    return {
        "warm_count": float(warm_count),
        "mean_r": sum_r / n,
        "mean_b": sum_b / n,
        "mean_luma": sum_luma / n,
    }


def capture_canvas_png(page: Any, save_path: Path | None = None) -> bytes:
    """Capture live WebGL canvas pixels via Playwright locator screenshot (NEVER canvas.toDataURL)."""
    canvas = page.locator(DOM["canvas"])
    if canvas.count() > 0 and canvas.is_visible():
        raw = canvas.screenshot(type="png")
    else:
        raw = page.screenshot(type="png")
    if save_path is not None:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_bytes(raw)
    return raw


def capture_page_png(page: Any, save_path: Path | None = None) -> bytes:
    raw = page.screenshot(type="png")
    if save_path is not None:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_bytes(raw)
    return raw


# ---------------------------------------------------------------------------
# Failure Diagnostics & Artifact Capture
# ---------------------------------------------------------------------------


def _safe_filename(name: str) -> str:
    return "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in name)


def capture_failure_diagnostics(
    page: Any | None,
    tracker: ErrorTracker | None,
    test_id: str,
    error: BaseException,
    artifacts_dir: Path,
) -> dict[str, Any]:
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    safe = _safe_filename(test_id)
    png_path = artifacts_dir / f"fail_{safe}.png"
    json_path = artifacts_dir / f"fail_{safe}.json"

    diag: dict[str, Any] = {
        "test_id": test_id,
        "error_type": type(error).__name__,
        "error": str(error),
        "traceback": traceback.format_exc(),
        "screenshot": None,
        "url": None,
        "viewport": None,
        "state": None,
        "console_errors": [],
        "page_errors": [],
        "request_failures": [],
    }

    if tracker is not None:
        snap = tracker.snapshot()
        diag["console_errors"] = snap.console_errors
        diag["page_errors"] = snap.page_errors
        diag["request_failures"] = snap.request_failures

    if page is not None:
        try:
            if not page.is_closed():
                diag["url"] = page.url
                diag["viewport"] = page.viewport_size
                try:
                    diag["state"] = page.evaluate(
                        "() => (window.__NIGHT_CAMP__ && typeof window.__NIGHT_CAMP__.getState === 'function') ? window.__NIGHT_CAMP__.getState() : null"
                    )
                except Exception as st_exc:
                    diag["state_error"] = str(st_exc)
                try:
                    page.screenshot(path=str(png_path), type="png")
                    diag["screenshot"] = str(png_path)
                except Exception as shot_exc:
                    diag["screenshot_error"] = str(shot_exc)
        except Exception as pg_exc:
            diag["page_error"] = str(pg_exc)

    json_path.write_text(json.dumps(diag, indent=2, default=str), encoding="utf-8")
    diag["diagnostics_json"] = str(json_path)
    return diag


# ---------------------------------------------------------------------------
# Standalone Harness Self-Test (WebGL2 GLSL ES 3.00 + CDP Touch + Print + Fallback)
# ---------------------------------------------------------------------------

_SELFTEST_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>night-camp E2E harness self-test</title>
  <link rel="icon" href="data:," />
  <style>
    html, body { margin: 0; padding: 0; background: #0a1019; color: #eef2f6; font-family: sans-serif; }
    #camp-canvas { display: block; width: 640px; height: 480px; touch-action: none; }
    #print-only { display: none; padding: 16px; color: #111; background: #fff; }
    @media print {
      #camp-canvas { display: none !important; }
      #print-only { display: block !important; }
    }
  </style>
</head>
<body>
  <canvas id="camp-canvas" width="640" height="480"></canvas>
  <section id="print-only">Printable Resume Self-Test Surface</section>
  <script type="module">
    const canvas = document.getElementById('camp-canvas');
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: false, antialias: true });
    const touchLog = [];

    canvas.addEventListener('pointerdown', e => touchLog.push('pdown:' + e.pointerType));
    canvas.addEventListener('pointermove', e => touchLog.push('pmove:' + e.pointerType));
    canvas.addEventListener('pointerup', e => touchLog.push('pup:' + e.pointerType));
    canvas.addEventListener('touchstart', () => touchLog.push('tstart'), { passive: true });
    canvas.addEventListener('touchmove', () => touchLog.push('tmove'), { passive: true });
    canvas.addEventListener('touchend', () => touchLog.push('tend'), { passive: true });

    let mode = 0.0;
    let glError = 0;

    if (gl) {
      const vsSrc = `#version 300 es
        in vec2 aPos;
        in vec3 aCol;
        out vec3 vCol;
        void main() {
          vCol = aCol;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;
      const fsSrc = `#version 300 es
        precision mediump float;
        in vec3 vCol;
        uniform float uMode;
        out vec4 outColor;
        void main() {
          vec3 uvCol = vec3(0.45 + 0.55 * vCol.b, 0.12 + 0.45 * vCol.g, 0.95);
          outColor = vec4(mix(vCol, uvCol, uMode), 1.0);
        }
      `;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(s));
        }
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog));
      }
      gl.useProgram(prog);

      const verts = new Float32Array([
        0.0,  0.75,   1.0, 0.52, 0.14,
       -0.78, -0.68,  0.18, 0.58, 0.34,
        0.78, -0.68,  0.16, 0.34, 0.88,
      ]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

      const aPos = gl.getAttribLocation(prog, 'aPos');
      const aCol = gl.getAttribLocation(prog, 'aCol');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(aCol);
      gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 20, 8);

      const uModeLoc = gl.getUniformLocation(prog, 'uMode');
      const render = () => {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0.04, 0.07, 0.12, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uModeLoc, mode);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        glError = gl.getError();
        requestAnimationFrame(render);
      };
      requestAnimationFrame(render);
    }

    const probeCanvas2d = document.createElement('canvas');
    const ctx2dAvailable = Boolean(probeCanvas2d.getContext('2d'));

    window.__SELFTEST__ = {
      isWebGL2: Boolean(gl && gl instanceof WebGL2RenderingContext),
      ctx2dAvailable,
      glVersion: gl ? gl.getParameter(gl.VERSION) : null,
      getGlError: () => glError,
      setMode: (m) => { mode = Number(m); },
      getTouchLog: () => touchLog.slice(),
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
  </script>
</body>
</html>
"""


def run_self_test(screenshots_dir: Path | str | None = None, verbose: bool = False) -> int:
    """Verify full E2E harness stack against an isolated WebGL2 GLSL ES 3.00 page."""
    checks: list[tuple[str, bool, str]] = []
    shots_dir = Path(screenshots_dir) if screenshots_dir is not None else None
    if shots_dir is not None:
        shots_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="night_camp_selftest_") as tmp:
        tmp_dir = Path(tmp)
        (tmp_dir / "index.html").write_text(_SELFTEST_HTML, encoding="utf-8")
        (tmp_dir / "sample.mjs").write_text("export const ok = true;\n", encoding="utf-8")
        (tmp_dir / "sample.json").write_text('{"ok": true}\n', encoding="utf-8")
        (tmp_dir / "sample.md").write_text("# Self-Test\n", encoding="utf-8")
        (tmp_dir / "sample.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'></svg>\n", encoding="utf-8")

        server = StaticSiteServer(tmp_dir, verbose=verbose)
        pool: PagePool | None = None
        try:
            base_url = server.start()

            # 1. HTTP MIME types, 204 for absent /favicon.ico, real 404 for absent paths
            expected_mimes = {
                "/index.html": "text/html",
                "/sample.mjs": "application/javascript",
                "/sample.json": "application/json",
                "/sample.md": "text/markdown",
                "/sample.svg": "image/svg+xml",
            }
            for rel, mime_prefix in expected_mimes.items():
                status, headers, _body = http_get(f"{base_url}{rel}")
                ctype = headers.get("content-type", "")
                assert status == 200 and ctype.startswith(mime_prefix), (
                    f"Bad HTTP response for {rel}: status={status}, content-type={ctype!r}"
                )
                assert "no-store" in headers.get("cache-control", ""), f"Missing no-store on {rel}"

            fav_status, _, _ = http_get(f"{base_url}/favicon.ico")
            assert fav_status == 204, f"Expected 204 for absent /favicon.ico, got {fav_status}"
            miss_status, _, _ = http_get(f"{base_url}/nonexistent.json")
            assert miss_status == 404, f"Expected 404 for absent /nonexistent.json, got {miss_status}"
            checks.append(("HTTP server MIME types + 204 favicon + 404 missing", True, base_url))

            # 2. WebGL2 SwiftShader + Screenshots + Pillow-vs-Pure-Python Match + Uniform Diff + Print Media
            pool = PagePool(base_url)
            with pool.fresh_context(
                viewport={"width": 640, "height": 480},
                wait_ready=False,
                verify_errors_on_exit=True,
            ) as (page, tracker):
                page.wait_for_function("() => Boolean(window.__SELFTEST__)", timeout=10000)
                wait_frames(page, 3)
                info = page.evaluate("() => window.__SELFTEST__")
                gl_err = page.evaluate("() => window.__SELFTEST__.getGlError()")
                assert info["isWebGL2"] is True, f"WebGL2 not active: {info!r}"
                assert gl_err == 0, f"WebGL2 error: {gl_err}"
                checks.append(("Chrome SwiftShader WebGL2 GLSL ES 3.00 active", True, str(info["glVersion"])))

                shot_normal = capture_page_png(
                    page, save_path=(shots_dir / "selftest_normal.png") if shots_dir else None
                )
                st_norm = assert_non_blank(
                    shot_normal,
                    min_std_lum=5.0,
                    min_non_black_ratio=0.10,
                    label="selftest_normal",
                )
                checks.append(
                    (
                        "Non-blank WebGL2 screenshot (preserveDrawingBuffer:false)",
                        True,
                        f"mean_lum={st_norm.mean_luminance:.1f}, std_lum={st_norm.std_luminance:.1f}",
                    )
                )

                # Cross-check Pillow vs Pure-Python PNG decoder on a 160x120 crop
                crop = (160, 120, 320, 240)
                st_pil = analyze_png(shot_normal, crop_box=crop, force_pure=False)
                st_pure = analyze_png(shot_normal, crop_box=crop, force_pure=True)
                lum_delta = abs(st_pil.mean_luminance - st_pure.mean_luminance)
                assert lum_delta <= 0.5, f"Pillow vs pure-Python luminance mismatch: {lum_delta}"
                checks.append(
                    (
                        f"PNG decoder cross-check (Pillow={HAS_PIL} vs pure-Python)",
                        True,
                        f"lum_delta={lum_delta:.4f}",
                    )
                )

                # Uniform switch visual diff
                page.evaluate("() => window.__SELFTEST__.setMode(1.0)")
                wait_frames(page, 3)
                shot_uv = capture_page_png(
                    page, save_path=(shots_dir / "selftest_uv.png") if shots_dir else None
                )
                diff = compare_pngs(shot_normal, shot_uv, threshold=15)
                assert diff.changed_ratio > 0.10 and diff.mean_abs_diff > 2.0, (
                    f"Shader uniform visual diff too small: {diff!r}"
                )
                checks.append(
                    (
                        "GLSL uniform switch visual pixel diff",
                        True,
                        f"changed_ratio={diff.changed_ratio:.3f}, mean_abs_diff={diff.mean_abs_diff:.2f}",
                    )
                )

                # @media print emulation
                page.emulate_media(media="print")
                print_state = page.evaluate(
                    """() => ({
                        canvasDisplay: getComputedStyle(document.getElementById('camp-canvas')).display,
                        printDisplay: getComputedStyle(document.getElementById('print-only')).display,
                    })"""
                )
                assert print_state["canvasDisplay"] == "none" and print_state["printDisplay"] == "block", (
                    f"@media print failed: {print_state!r}"
                )
                page.emulate_media(media="screen")
                checks.append(("@media print hides canvas & reveals print block", True, str(print_state)))

                tracker.assert_clean("selftest_desktop")
                checks.append(("Zero console.error & pageerror on desktop", True, "clean"))

            # 3. CDP touch_drag & touch_tap on mobile_touch context
            with pool.fresh_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
                wait_ready=False,
                verify_errors_on_exit=True,
            ) as (page, _tracker):
                page.wait_for_function("() => Boolean(window.__SELFTEST__)", timeout=10000)
                touch_tap(page, 120, 120)
                touch_drag(page, 100, 180, 260, 220, steps=6, step_delay_ms=10)
                log = page.evaluate("() => window.__SELFTEST__.getTouchLog()")
                assert "tstart" in log and "tmove" in log and "tend" in log, f"Missing touch events: {log!r}"
                assert any(ev.endswith(":touch") for ev in log), f"Expected pointerType=touch: {log!r}"
                checks.append(("CDP touch_drag & touch_tap native touch events", True, f"{len(log)} events"))

            # 4. prefers-reduced-motion context
            with pool.fresh_context(
                reduced_motion="reduce",
                wait_ready=False,
                verify_errors_on_exit=True,
            ) as (page, _tracker):
                page.wait_for_function("() => Boolean(window.__SELFTEST__)", timeout=10000)
                rm = page.evaluate("() => window.__SELFTEST__.reducedMotion")
                assert rm is True, "prefers-reduced-motion: reduce did not match"
                checks.append(("prefers-reduced-motion: reduce emulation", True, "matched"))

            # 5. block_webgl fallback context
            with pool.fresh_context(
                block_webgl=True,
                wait_ready=False,
                verify_errors_on_exit=True,
            ) as (page, _tracker):
                page.wait_for_function("() => Boolean(window.__SELFTEST__)", timeout=10000)
                fb = page.evaluate("() => window.__SELFTEST__")
                assert fb["isWebGL2"] is False and fb["ctx2dAvailable"] is True, f"block_webgl failed: {fb!r}"
                checks.append(("block_webgl init script blocks WebGL while keeping 2D", True, "verified"))

            if shots_dir is not None:
                for fname in ("selftest_normal.png", "selftest_uv.png"):
                    p = shots_dir / fname
                    assert p.is_file() and p.stat().st_size > 1000, f"Screenshot missing or empty: {p}"
                checks.append(("Screenshots written to --screenshots-dir", True, str(shots_dir)))

        except Exception as exc:
            checks.append(("SELF-TEST FAILURE", False, f"{type(exc).__name__}: {exc}"))
            for name, ok, detail in checks:
                mark = "PASS" if ok else "FAIL"
                print(f"  [{mark}] {name} ({detail})")
            traceback.print_exc()
            return 1
        finally:
            if pool is not None:
                pool.close()
            server.stop()

    print("=== night-camp E2E Harness Self-Test ===")
    for name, ok, detail in checks:
        mark = "PASS" if ok else "FAIL"
        print(f"  [{mark}] {name} ({detail})")
    print(f"Self-test passed ({len(checks)}/{len(checks)} checks).")
    return 0
