"""Public contract constants, schemas, anti-cringe scanners, and resilient opaque-box helpers.

Strict opaque-box discipline:
- NEVER imports internal application source modules (src/**).
- NEVER reads public/content/**, dist/**, or CUSTOMIZATION_GUIDE.md at import time.
- Uses ONLY PROJECT.md § Interface Contracts #4 public DOM IDs, ARIA roles, URL hashes,
  semantic data-driven in-panel locators, HTTP/static deliverables, and window.__NIGHT_CAMP__.
"""

from __future__ import annotations

import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Callable

if TYPE_CHECKING:
    from playwright.sync_api import Locator, Page

# ---------------------------------------------------------------------------
# Feature & Test Registry Metadata
# ---------------------------------------------------------------------------

ALL_FEATURES: tuple[str, ...] = tuple(f"F{i}" for i in range(1, 23))
VALID_PROFILES: tuple[str, ...] = ("desktop", "mobile_touch", "reduced_motion", "fresh", "static")


@dataclass(frozen=True)
class TestCase:
    id: str
    tier: int
    features: tuple[str, ...]
    name: str
    fn: Callable[[Any], None]
    profile: str = "desktop"
    expect_errors: bool = False
    hard_reset: bool = False


# ---------------------------------------------------------------------------
# Public DOM Contract Constants (PROJECT.md § Interface Contracts #4)
# ---------------------------------------------------------------------------

DOM: dict[str, str] = {
    "canvas": "#camp-canvas",
    "top_nav": "#top-nav",
    "nav_home": "#nav-home",
    "nav_journal": "#nav-journal",
    "nav_writings": "#nav-journal",
    "nav_resume": "[data-work-history]",
    "nav_personal": "#nav-personal",
    "nav_map": "#nav-map",
    "nav_dice": "#nav-dice",
    "btn_uv": "#btn-uv",
    "btn_audio": "#btn-audio",
    "btn_quality": "#btn-quality",
    "hover_label": "#hover-label",
    "whisper_bar": "#whisper-bar",
    "mobile_dock": "#mobile-dock",
    "panel_overlay": "#panel-overlay",
    "panel_close": "#panel-close",
    "panel_body": "#panel-body",
    "webgl_fallback": "#webgl-fallback",
}

TOP_NAV_CONTROL_IDS: tuple[str, ...] = (
    "#nav-home",
    "#nav-journal",
    "#nav-personal",
    "#nav-map",
    "#nav-dice",
    "#btn-uv",
    "#btn-audio",
    "#btn-quality",
)

VALID_FIRE_STATES: tuple[str, ...] = ("steady", "stoked", "smolder")
VALID_QUALITIES: tuple[str, ...] = ("auto", "high", "eco")
VALID_MODES: tuple[str, ...] = ("free", "transitioning", "focused")
VALID_PANELS: tuple[str, ...] = ("journal", "writings", "resume", "personal", "map", "dice", "secret")

# ---------------------------------------------------------------------------
# Anti-Cringe Hard-Banned Patterns (PROJECT.md § Tone & Anti-Cringe Policy)
# ---------------------------------------------------------------------------

BANNED_ANTI_CRINGE_PATTERNS: list[tuple[str, str]] = [
    ("goblin", r"\bgoblin\b"),
    ("gremlin", r"\bgremlin\b"),
    ("brooding", r"\bbrooding\b"),
    ("moody", r"\bmoody\b"),
    ("normal human suit", r"normal\s+human\s+suit"),
    ("social battery", r"social\s+battery"),
    ("unhinged woodland", r"unhinged\s+woodland"),
    ("girlfriend", r"\bgirlfriend\b"),
    ("gf pov", r"\bgf\s+pov\b"),
    ("monkey brain", r"monkey\s+brain"),
    ("touching grass", r"touching\s+grass"),
    ("containment zone for the weird", r"containment\s+zone\s+for\s+the\s+weird"),
    ("still slaps though", r"still\s+slaps\s+though"),
    ("narrator: he will", r"narrator:\s*he\s+will"),
    ("40mb of three.js", r"40\s*mb\s+of\s+three\.?js"),
    ("old 3d game site", r"old\s+3d\s+game\s+site"),
    ("rip to the old 3d", r"rip\s+to\s+the\s+old\s+3d"),
    ("uv-swap", r"(?:\.|class=[\"'][^\"']*|\b)uv-swap\b"),
]

RESUME_BANNED_PATTERNS: list[tuple[str, str]] = BANNED_ANTI_CRINGE_PATTERNS + [
    ("overthinking as resume skill", r"\boverthinking\b"),
]

META_JOKE_PATTERNS: list[tuple[str, str]] = [
    ("40mb", r"\b40\s*mb\b"),
    ("old 3d game", r"old\s+3d\s+game"),
    ("rip to the old", r"rip\s+to\s+the\s+old"),
    ("proper gremlin", r"proper\s+gremlin"),
    ("still slaps", r"still\s+slaps"),
    ("narrator:", r"narrator:"),
    ("containment zone", r"containment\s+zone"),
]

LEGACY_V1_ROOT_FILES: tuple[str, ...] = ("app.js", "data.js", "styles.css")


# ---------------------------------------------------------------------------
# Generic Polling, Timing & Math Helpers
# ---------------------------------------------------------------------------


def wait_until(
    predicate: Callable[[], Any],
    timeout: float = 5.0,
    interval: float = 0.05,
    message: str = "Condition not met",
) -> Any:
    """Poll predicate() until truthy or raise AssertionError with last value."""
    deadline = time.monotonic() + timeout
    last_val: Any = None
    while time.monotonic() < deadline:
        last_val = predicate()
        if last_val:
            return last_val
        time.sleep(interval)
    last_val = predicate()
    if last_val:
        return last_val
    raise AssertionError(f"{message} (timed out after {timeout:.1f}s; last_val={last_val!r})")


def wait_raf(page: Page, frames: int = 3) -> None:
    """Await N nested requestAnimationFrame callbacks."""
    page.evaluate(
        """(n) => new Promise(resolve => {
            let count = 0;
            const step = () => {
                count += 1;
                if (count >= n) resolve();
                else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        })""",
        max(1, int(frames)),
    )


def angular_diff_deg(a: float, b: float) -> float:
    """Wrap-safe shortest circular angular distance in degrees [0, 180]."""
    return abs((float(a) - float(b) + 180.0) % 360.0 - 180.0)


def vec3_dist(a: list[float] | tuple[float, ...], b: list[float] | tuple[float, ...]) -> float:
    """Euclidean distance between two 3D vectors."""
    assert len(a) == 3 and len(b) == 3, f"Expected 3D vectors, got {a!r} and {b!r}"
    return math.sqrt(sum((float(x) - float(y)) ** 2 for x, y in zip(a, b)))


def assert_finite_vec3(vec: Any, label: str = "vec3") -> tuple[float, float, float]:
    assert isinstance(vec, (list, tuple)) and len(vec) == 3, f"{label} must be 3-element array, got {vec!r}"
    vals = tuple(float(v) for v in vec)
    for idx, v in enumerate(vals):
        assert math.isfinite(v), f"{label}[{idx}] is not finite: {vec!r}"
    return vals  # type: ignore[return-value]


def assert_finite_camera(state: dict[str, Any]) -> dict[str, Any]:
    cam = state.get("camera")
    assert isinstance(cam, dict), f"state.camera missing or invalid: {cam!r}"
    for key in ("yawDeg", "pitchDeg"):
        val = cam.get(key)
        assert isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val), (
            f"camera.{key} must be finite number, got {val!r}"
        )
    assert_finite_vec3(cam.get("position"), "camera.position")
    assert_finite_vec3(cam.get("target"), "camera.target")
    return cam


# ---------------------------------------------------------------------------
# Public Runtime State Inspection & Normalization Helpers
# ---------------------------------------------------------------------------


def get_state(page: Page) -> dict[str, Any]:
    state = page.evaluate("() => window.__NIGHT_CAMP__ && window.__NIGHT_CAMP__.getState()")
    assert isinstance(state, dict), f"window.__NIGHT_CAMP__.getState() returned non-dict: {state!r}"
    assert state.get("ready") is True, f"App state is not ready: {state!r}"
    return state


def extract_reveal(val: Any) -> float:
    """Normalize a reveal value (float or dict) and assert finite range [-0.01, 1.05]."""
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        fval = float(val)
        assert math.isfinite(fval) and -0.01 <= fval <= 1.05, f"Reveal out of range: {val!r}"
        return fval
    if isinstance(val, dict):
        for key in ("reveal", "revealAmount", "visibility", "value"):
            if key in val and isinstance(val[key], (int, float)) and not isinstance(val[key], bool):
                fval = float(val[key])
                assert math.isfinite(fval) and -0.01 <= fval <= 1.05, f"Reveal '{key}' out of range: {val!r}"
                return fval
    raise AssertionError(f"Unrecognized reveal payload shape: {val!r}")


def normalize_constellations(state: dict[str, Any]) -> dict[str, float]:
    """Normalize state.constellations into {id: float_reveal}."""
    raw = state.get("constellations")
    result: dict[str, float] = {}
    if isinstance(raw, dict):
        for cid, entry in raw.items():
            result[str(cid)] = extract_reveal(entry)
    elif isinstance(raw, list):
        for item in raw:
            assert isinstance(item, dict) and item.get("id"), f"Invalid constellation list item: {item!r}"
            result[str(item["id"])] = extract_reveal(item)
    else:
        raise AssertionError(f"state.constellations must be dict or list, got {raw!r}")
    assert len(result) > 0, f"state.constellations is empty: {raw!r}"
    return result


def get_discovered_ids(state: dict[str, Any]) -> list[str]:
    raw = state.get("discoveredIds")
    assert isinstance(raw, list), f"state.discoveredIds must be a list, got {raw!r}"
    out: list[str] = []
    for item in raw:
        assert isinstance(item, str) and item.strip(), f"Invalid discoveredId entry: {item!r}"
        out.append(item)
    return out


def normalize_easter_eggs(state: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Normalize state.easterEggs into {id: {reveal, discovered, type, name, whisper, note}}."""
    raw = state.get("easterEggs")
    discovered_set = set(state.get("discoveredIds") or [])
    result: dict[str, dict[str, Any]] = {}
    if isinstance(raw, dict):
        items = list(raw.items())
    elif isinstance(raw, list):
        items = []
        for entry in raw:
            assert isinstance(entry, dict) and entry.get("id"), f"Invalid easterEgg list item: {entry!r}"
            items.append((str(entry["id"]), entry))
    else:
        raise AssertionError(f"state.easterEggs must be dict or list, got {raw!r}")

    for sid, entry in items:
        key = str(sid)
        rev = extract_reveal(entry)
        if isinstance(entry, dict):
            result[key] = {
                "reveal": rev,
                "discovered": bool(entry.get("discovered", key in discovered_set)),
                "type": str(entry.get("type", "")),
                "name": str(entry.get("name", "")),
                "whisper": str(entry.get("whisper", "")),
                "note": str(entry.get("note", "")),
            }
        else:
            result[key] = {
                "reveal": rev,
                "discovered": key in discovered_set,
                "type": "",
                "name": "",
                "whisper": "",
                "note": "",
            }
    assert len(result) > 0, f"state.easterEggs is empty: {raw!r}"
    return result


def extract_shooting_star_count(state: dict[str, Any]) -> int | None:
    """Extract active shooting star count from all canonical state paths."""
    candidates: list[Any] = [
        state.get("activeShootingStars"),
        state.get("shootingStarCount"),
        state.get("shootingStars"),
    ]
    sky = state.get("sky")
    if isinstance(sky, dict):
        candidates.extend(
            [
                sky.get("activeShootingStars"),
                sky.get("shootingStarCount"),
                sky.get("shootingStars"),
            ]
        )
    stats = state.get("stats")
    if isinstance(stats, dict):
        candidates.extend(
            [
                stats.get("activeShootingStars"),
                stats.get("shootingStarCount"),
                stats.get("shootingStars"),
            ]
        )
    for val in candidates:
        if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val) and val >= 0:
            return int(val)
        if isinstance(val, list):
            return len(val)
    return None


def get_shooting_star_count(page: Page) -> int:
    """Strict non-vacuous shooting star count reader."""
    direct = page.evaluate(
        """() => {
            const api = window.__NIGHT_CAMP__;
            if (api && typeof api.getActiveShootingStarCount === 'function') {
                return api.getActiveShootingStarCount();
            }
            return null;
        }"""
    )
    if isinstance(direct, (int, float)) and not isinstance(direct, bool) and math.isfinite(direct) and direct >= 0:
        return int(direct)
    st = get_state(page)
    count = extract_shooting_star_count(st)
    assert count is not None and count >= 0, (
        "Contract gap: window.__NIGHT_CAMP__.getState() must expose numeric activeShootingStars "
        "(or shootingStarCount / stats.activeShootingStars / getActiveShootingStarCount())"
    )
    return count


def normalize_quality(state: dict[str, Any]) -> str:
    raw = str(state.get("quality", "")).strip().lower()
    assert raw in VALID_QUALITIES, f"Invalid quality '{raw}', expected one of {VALID_QUALITIES}"
    return raw


def normalize_fire_state(state: dict[str, Any]) -> str:
    raw = str(state.get("fireState", "")).strip().lower()
    assert raw in VALID_FIRE_STATES, f"Invalid fireState '{raw}', expected one of {VALID_FIRE_STATES}"
    return raw


def assert_quality_button_matches(page: Page, expected_mode: str) -> None:
    btn = page.locator(DOM["btn_quality"])
    assert btn.is_visible(), "#btn-quality must be visible"
    info = btn.evaluate(
        """el => ({
            text: (el.innerText || el.textContent || '').trim().toLowerCase(),
            aria: (el.getAttribute('aria-label') || '').trim().toLowerCase(),
            dataQ: (el.getAttribute('data-quality') || '').trim().toLowerCase(),
        })"""
    )
    mode = expected_mode.lower()
    assert mode in info["text"] or mode in info["aria"] or info["dataQ"] == mode, (
        f"#btn-quality does not reflect quality '{mode}': {info!r}"
    )


def cycle_quality_to(page: Page, target_mode: str) -> str:
    target = target_mode.lower()
    assert target in VALID_QUALITIES
    for _ in range(4):
        cur = normalize_quality(get_state(page))
        if cur == target:
            return cur
        page.locator(DOM["btn_quality"]).click()
        wait_raf(page, 2)
    cur = normalize_quality(get_state(page))
    assert cur == target, f"Failed to cycle quality to '{target}' (stuck at '{cur}')"
    return cur


def cycle_fire_to(page: Page, target_state: str) -> str:
    target = target_state.lower()
    assert target in VALID_FIRE_STATES
    for _ in range(4):
        cur = normalize_fire_state(get_state(page))
        if cur == target:
            return cur
        page.evaluate("() => window.__NIGHT_CAMP__.cycleFire()")
        wait_raf(page, 2)
    cur = normalize_fire_state(get_state(page))
    assert cur == target, f"Failed to cycle fireState to '{target}' (stuck at '{cur}')"
    return cur


# ---------------------------------------------------------------------------
# Panel Open / Closed Helpers (CSS Fade & Hidden Resilient)
# ---------------------------------------------------------------------------


def _panel_dom_snapshot(page: Page) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const el = document.querySelector('#panel-overlay');
            if (!el) return { exists: false };
            const cs = getComputedStyle(el);
            const body = document.querySelector('#panel-body');
            return {
                exists: true,
                hidden: Boolean(el.hidden),
                ariaHidden: el.getAttribute('aria-hidden'),
                dataPanel: el.getAttribute('data-panel') || '',
                display: cs.display,
                visibility: cs.visibility,
                opacity: parseFloat(cs.opacity || '1'),
                pointerEvents: cs.pointerEvents,
                bodyTextLen: body ? (body.innerText || '').trim().length : 0,
            };
        }"""
    )


def is_panel_closed(page: Page, state: dict[str, Any] | None = None) -> bool:
    st = state if state is not None else get_state(page)
    if st.get("activePanel") not in (None, ""):
        return False
    dom = _panel_dom_snapshot(page)
    if not dom.get("exists"):
        return True
    if dom["hidden"] or dom["ariaHidden"] == "true":
        return True
    if dom["display"] == "none" or dom["visibility"] == "hidden":
        return True
    if dom["opacity"] <= 0.02 and dom["pointerEvents"] == "none":
        return True
    return False


def is_panel_open(page: Page, expected_panel: str | None = None, state: dict[str, Any] | None = None) -> bool:
    st = state if state is not None else get_state(page)
    active = st.get("activePanel")
    if active in (None, ""):
        return False
    if expected_panel is not None and active != expected_panel:
        return False
    dom = _panel_dom_snapshot(page)
    if not dom.get("exists"):
        return False
    if dom["hidden"] or dom["ariaHidden"] == "true":
        return False
    if dom["display"] == "none" or dom["visibility"] == "hidden":
        return False
    if dom["opacity"] <= 0.02 and dom["pointerEvents"] == "none":
        return False
    # The field journal houses both the reader and the printable résumé.
    sheet = "journal" if expected_panel in ("writings", "resume") else expected_panel
    if sheet is not None and dom["dataPanel"] != sheet:
        return False
    return True


def wait_panel_open(page: Page, expected_panel: str | None = None, timeout: float = 5.0, min_text: int = 1) -> dict[str, Any]:
    def _ready() -> Any:
        st = get_state(page)
        if not is_panel_open(page, expected_panel=expected_panel, state=st):
            return False
        dom = _panel_dom_snapshot(page)
        if dom["bodyTextLen"] < min_text:
            return False
        return st

    return wait_until(
        _ready,
        timeout=timeout,
        message=f"Panel '{expected_panel or 'any'}' did not open with content",
    )


def wait_panel_closed(page: Page, timeout: float = 5.0, require_free: bool = False) -> dict[str, Any]:
    def _closed() -> Any:
        st = get_state(page)
        if not is_panel_closed(page, state=st):
            return False
        if require_free and st.get("mode") != "free":
            return False
        return st

    return wait_until(_closed, timeout=timeout, message="Panel did not close cleanly")


# ---------------------------------------------------------------------------
# Runtime Content & HTTP Loaders (NEVER called at module import time)
# ---------------------------------------------------------------------------


def load_dist_json(dist_dir: Path, rel_path: str) -> dict[str, Any]:
    path = Path(dist_dir) / rel_path.lstrip("/")
    assert path.is_file(), f"Expected JSON file not found: {path}"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(data, dict), f"Expected JSON object in {path}, got {type(data).__name__}"
    return data


def http_get(url: str, timeout: float = 10.0) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, headers, resp.read()
    except urllib.error.HTTPError as exc:
        headers = {k.lower(): v for k, v in exc.headers.items()}
        body = exc.read() if exc.fp is not None else b""
        return exc.code, headers, body


def fetch_json(base_url: str, rel_path: str) -> dict[str, Any]:
    url = f"{base_url.rstrip('/')}/{rel_path.lstrip('/')}"
    status, _headers, body = http_get(url)
    assert status == 200, f"HTTP {status} fetching {url}"
    data = json.loads(body.decode("utf-8"))
    assert isinstance(data, dict), f"Expected JSON object from {url}, got {type(data).__name__}"
    return data


def find_secret_ids_by_type(secrets_json: dict[str, Any], type_name: str, required: bool = True) -> list[str]:
    woods = secrets_json.get("woodsSecrets", [])
    assert isinstance(woods, list), f"secrets.json missing woodsSecrets list: {secrets_json!r}"
    target = type_name.strip().lower()
    ids = [
        str(item["id"])
        for item in woods
        if isinstance(item, dict) and str(item.get("type", "")).strip().lower() == target and item.get("id")
    ]
    if required:
        assert len(ids) > 0, f"No woodsSecrets with type='{type_name}' found in secrets.json"
    return ids


def collect_referenced_images(dist_dir: Path) -> list[str]:
    """Collect all image URLs referenced by site.json, projects.json, writings/index.json, and writings/*.md."""
    refs: list[str] = []
    seen: set[str] = set()

    def _add(raw: Any) -> None:
        if not isinstance(raw, str):
            return
        cleaned = raw.strip()
        if not cleaned or cleaned.startswith(("data:", "http://", "https://")):
            return
        norm = cleaned.lstrip("./").lstrip("/")
        if norm and norm not in seen:
            seen.add(norm)
            refs.append(norm)

    site = load_dist_json(dist_dir, "content/site.json")
    for item in site.get("gallery", []):
        if isinstance(item, dict):
            _add(item.get("src"))

    projects = load_dist_json(dist_dir, "content/projects.json")
    for pin in projects.get("pins", []):
        if isinstance(pin, dict):
            _add(pin.get("image"))

    writings = load_dist_json(dist_dir, "content/writings/index.json")
    for post in writings.get("posts", []):
        if isinstance(post, dict):
            _add(post.get("coverImage"))

    writings_dir = Path(dist_dir) / "content" / "writings"
    if writings_dir.is_dir():
        md_img_re = re.compile(r"!\[[^\]]*\]\(([^)\s]+)")
        for md_file in sorted(writings_dir.glob("*.md")):
            text = md_file.read_text(encoding="utf-8", errors="replace")
            for match in md_img_re.finditer(text):
                _add(match.group(1))

    return refs


# ---------------------------------------------------------------------------
# 3D Prop Projection, Clicking & Camera Interaction Helpers
# ---------------------------------------------------------------------------


def ensure_prop_clickable(page: Page, prop_id: str) -> tuple[float, float]:
    """Ensure a 3D prop projects onto an unoccluded clickable point on #camp-canvas."""
    vp = page.viewport_size
    assert vp is not None, "Viewport size unavailable"
    vw, vh = float(vp["width"]), float(vp["height"])

    def is_unoccluded_canvas(x: float, y: float) -> bool:
        return bool(
            page.evaluate(
                """([px, py]) => {
                    const el = document.elementFromPoint(px, py);
                    return Boolean(el && el.id === 'camp-canvas');
                }""",
                [x, y],
            )
        )

    def probe() -> tuple[float, float] | None:
        pos = page.evaluate("id => window.__NIGHT_CAMP__.getPropScreenPosition(id)", prop_id)
        if not isinstance(pos, dict) or not pos.get("visible"):
            return None
        x = pos.get("x")
        y = pos.get("y")
        if not (isinstance(x, (int, float)) and isinstance(y, (int, float))):
            return None
        fx, fy = float(x), float(y)
        if not (math.isfinite(fx) and math.isfinite(fy)):
            return None
        if not (16.0 <= fx <= vw - 16.0 and 56.0 <= fy <= vh - 24.0):
            return None
        if not is_unoccluded_canvas(fx, fy):
            return None
        return (fx, fy)

    hit = probe()
    if hit is not None:
        return hit

    page.evaluate("() => window.__NIGHT_CAMP__.resetCamera()")
    wait_until(lambda: get_state(page).get("mode") == "free", timeout=3.0, message="resetCamera free mode")
    wait_raf(page, 3)
    hit = probe()
    if hit is not None:
        return hit

    for pitch in (0, -6, 8, -10, 14):
        for yaw in (0, 30, -30, 60, -60, 95, -95, 135, -135, 180):
            page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [yaw, pitch])
            wait_raf(page, 2)
            hit = probe()
            if hit is not None:
                return hit

    raise AssertionError(f"Prop '{prop_id}' could not be brought into clickable unoccluded viewport bounds")


def click_3d_prop(page: Page, prop_id: str) -> tuple[float, float]:
    x, y = ensure_prop_clickable(page, prop_id)
    page.mouse.move(x, y)
    wait_raf(page, 2)
    page.mouse.click(x, y)
    return (x, y)


def detect_vertical_drag_polarity(page: Page) -> int:
    """Return +1 if dragging mouse down (+dy) increases pitchDeg, else -1."""
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 20)")
    wait_raf(page, 3)
    p0 = float(get_state(page)["camera"]["pitchDeg"])
    vp = page.viewport_size or {"width": 1280, "height": 720}
    cx, cy = vp["width"] * 0.5, vp["height"] * 0.5
    page.mouse.move(cx, cy)
    page.mouse.down()
    page.mouse.move(cx, min(vp["height"] - 40, cy + 120), steps=8)
    page.mouse.up()
    wait_raf(page, 4)
    time.sleep(0.15)
    p1 = float(get_state(page)["camera"]["pitchDeg"])
    assert abs(p1 - p0) > 1.0, f"Vertical drag did not move pitchDeg: {p0:.2f} -> {p1:.2f}"
    return 1 if p1 > p0 else -1


# ---------------------------------------------------------------------------
# UV Aiming & Fade Verification Helpers
# ---------------------------------------------------------------------------


def aim_uv_at_target(
    page: Page,
    kind: str,
    target_id: str,
    *,
    use_mouse: bool = True,
    use_reticle: bool = False,
    min_reveal: float = 0.45,
    timeout: float = 4.5,
) -> tuple[float, dict[str, Any]]:
    """Rotate camera toward target, activate UV, aim beam, and wait until reveal >= min_reveal."""
    norm_kind = kind.strip().lower()
    is_constellation = norm_kind == "constellation"
    fn = "getSkyTargetScreenPosition" if is_constellation else "getEasterEggScreenPosition"

    info = page.evaluate(f"id => window.__NIGHT_CAMP__.{fn}(id)", target_id)
    assert isinstance(info, dict), f"{fn}('{target_id}') returned invalid payload: {info!r}"
    yaw = info.get("yawDeg")
    pitch = info.get("pitchDeg")
    assert isinstance(yaw, (int, float)) and math.isfinite(yaw), f"Invalid yawDeg for '{target_id}': {info!r}"
    assert isinstance(pitch, (int, float)) and math.isfinite(pitch), f"Invalid pitchDeg for '{target_id}': {info!r}"

    page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [float(yaw), float(pitch)])
    wait_raf(page, 4)

    info2 = page.evaluate(f"id => window.__NIGHT_CAMP__.{fn}(id)", target_id)
    assert isinstance(info2, dict) and info2.get("visible") is True, (
        f"Target '{target_id}' not visible after looking at yaw={yaw}, pitch={pitch}: {info2!r}"
    )

    vp = page.viewport_size or {"width": 1280, "height": 720}
    vw, vh = float(vp["width"]), float(vp["height"])
    sx, sy = float(info2["x"]), float(info2["y"])
    assert math.isfinite(sx) and math.isfinite(sy), f"Non-finite screen coords for '{target_id}': {info2!r}"

    if use_reticle:
        ndc_x, ndc_y = 0.0, 0.0
    else:
        ndc_x = max(-0.98, min(0.98, (sx / vw) * 2.0 - 1.0))
        ndc_y = max(-0.98, min(0.98, 1.0 - (sy / vh) * 2.0))

    page.evaluate(
        "([nx, ny]) => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.aimUv(nx, ny); }",
        [ndc_x, ndc_y],
    )
    if use_mouse and not use_reticle:
        page.mouse.move(max(1.0, min(vw - 1.0, sx)), max(1.0, min(vh - 1.0, sy)))

    def _check() -> Any:
        # Re-assert UV aim gently in case of subtle idle camera parallax sway.
        cur = page.evaluate(f"id => window.__NIGHT_CAMP__.{fn}(id)", target_id)
        if isinstance(cur, dict) and cur.get("visible") and not use_reticle:
            cx, cy = float(cur["x"]), float(cur["y"])
            nx = max(-0.98, min(0.98, (cx / vw) * 2.0 - 1.0))
            ny = max(-0.98, min(0.98, 1.0 - (cy / vh) * 2.0))
            page.evaluate("([x, y]) => window.__NIGHT_CAMP__.aimUv(x, y)", [nx, ny])
        elif use_reticle:
            page.evaluate("() => window.__NIGHT_CAMP__.aimUv(0, 0)")
        st = get_state(page)
        if is_constellation:
            val = normalize_constellations(st)[target_id]
        else:
            val = normalize_easter_eggs(st)[target_id]["reveal"]
        return val if val >= min_reveal else False

    peak = wait_until(
        _check,
        timeout=timeout,
        interval=0.08,
        message=f"{kind} '{target_id}' did not reach reveal >= {min_reveal}",
    )
    return float(peak), info2


def sweep_uv_away_and_verify_fade(
    page: Page,
    kind: str,
    target_id: str,
    orig_yaw: float,
    max_reveal: float = 0.25,
    timeout: float = 4.5,
) -> float:
    """Rotate camera ~155 deg away while keeping UV on, and assert reveal fades <= max_reveal."""
    norm_kind = kind.strip().lower()
    is_constellation = norm_kind == "constellation"
    away_yaw = ((float(orig_yaw) + 155.0 + 180.0) % 360.0) - 180.0
    page.evaluate(
        "([y, p]) => { window.__NIGHT_CAMP__.setCameraAngles(y, p); window.__NIGHT_CAMP__.aimUv(0, 0); }",
        [away_yaw, 0.0],
    )
    wait_raf(page, 3)

    def _faded() -> Any:
        st = get_state(page)
        if is_constellation:
            val = normalize_constellations(st)[target_id]
        else:
            val = normalize_easter_eggs(st)[target_id]["reveal"]
        return (val,) if val <= max_reveal else False

    (final_val,) = wait_until(
        _faded,
        timeout=timeout,
        interval=0.08,
        message=f"{kind} '{target_id}' reveal did not fade <= {max_reveal} after sweeping away",
    )
    return float(final_val)


# ---------------------------------------------------------------------------
# Semantic In-Panel Locators (Zero Uncontracted CSS Class Names)
# ---------------------------------------------------------------------------


def click_writing_by_title(page: Page, title: str) -> None:
    body = page.locator(DOM["panel_body"])
    target = body.locator("button, a, [role='button'], article, li").filter(has_text=title).first
    if target.count() == 0:
        target = body.get_by_text(title, exact=False).first
    assert target.count() > 0, f"Could not locate writing '{title}' inside #panel-body"
    target.scroll_into_view_if_needed()
    target.click()


def click_back_to_writings_index(page: Page) -> None:
    overlay = page.locator(DOM["panel_overlay"])
    pattern = re.compile(r"(back|all\s+writings|writings\s+index|return|index|←)", re.IGNORECASE)
    btn = overlay.locator("button, a, [role='button']").filter(has_text=pattern).first
    assert btn.count() > 0, "Could not locate Back-to-index button inside Writings panel"
    btn.click()


def click_category_filter(page: Page, category_label: str) -> None:
    body = page.locator(DOM["panel_body"])
    exact_re = re.compile(rf"^\s*{re.escape(category_label)}\s*(\(\d+\))?\s*$", re.IGNORECASE)
    btn = body.locator("button, [role='tab'], [role='button']").filter(has_text=exact_re).first
    if btn.count() == 0:
        btn = body.locator("button, [role='tab'], [role='button']").filter(has_text=category_label).first
    assert btn.count() > 0, f"Could not locate category filter button '{category_label}' in #panel-body"
    btn.click()


def _css_attr_str(value: str) -> str:
    """Safely double-quote a string literal for CSS attribute selectors."""
    escaped = value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\a ")
    return f'"{escaped}"'


def click_map_pin(page: Page, pin: dict[str, Any]) -> None:
    body = page.locator(DOM["panel_body"])
    pin_id = str(pin.get("id", ""))
    code = str(pin.get("code", ""))
    title = str(pin.get("title", ""))

    candidates: list[Locator] = []
    if pin_id:
        safe_id = _css_attr_str(pin_id)
        candidates.append(body.locator(f"[data-pin-id={safe_id}], [data-id={safe_id}]").first)
    if title:
        safe_title = _css_attr_str(title)
        candidates.append(body.locator(f"[aria-label*={safe_title}]").first)
        candidates.append(body.locator("button, [role='button'], g[role='button'], g[tabindex]").filter(has_text=title).first)
    if code:
        candidates.append(body.locator("button, [role='button'], g, a").filter(has_text=code).first)
    if title:
        candidates.append(body.get_by_text(title, exact=False).first)

    clicked = False
    for loc in candidates:
        if loc.count() > 0 and loc.is_visible():
            loc.click(force=True)
            clicked = True
            break
    assert clicked, f"Could not locate clickable Topo Map pin for id={pin_id!r}, code={code!r}, title={title!r}"

    summary_snip = str(pin.get("summary", ""))[:24]
    wait_until(
        lambda: (title.lower() in (body.inner_text() or "").lower())
        and (not summary_snip or summary_snip.lower() in (body.inner_text() or "").lower()),
        timeout=3.0,
        message=f"Pin '{title}' details did not render in #panel-body after click",
    )


def toggle_map_uv_trail(page: Page) -> None:
    body = page.locator(DOM["panel_body"])
    pattern = re.compile(r"(uv|secret|hidden|ultraviolet)", re.IGNORECASE)
    ctrl = body.locator("button, input[type='checkbox'], label, [role='switch'], [role='button']").filter(
        has_text=pattern
    ).first
    if ctrl.count() == 0:
        ctrl = body.locator("button[aria-label*='UV' i], input[aria-label*='UV' i], [data-uv-toggle]").first
    assert ctrl.count() > 0, "Could not locate in-map UV trail toggle inside #panel-body"
    ctrl.click()


def locate_resume_print_button(page: Page) -> Locator:
    overlay = page.locator(DOM["panel_overlay"])
    pattern = re.compile(r"(print|pdf|save)", re.IGNORECASE)
    btn = overlay.locator("button, a").filter(has_text=pattern).first
    if btn.count() == 0:
        btn = overlay.locator("button[aria-label*='print' i], button[aria-label*='pdf' i]").first
    assert btn.count() > 0 and btn.is_visible(), "Could not locate visible Print/Save PDF button in Resume panel"
    return btn


def click_dice_roll_button(page: Page) -> None:
    body = page.locator(DOM["panel_body"])
    pattern = re.compile(r"(roll|cast|d20|tumble)", re.IGNORECASE)
    btn = body.locator("button, [role='button']").filter(has_text=pattern).first
    assert btn.count() > 0 and btn.is_visible(), "Could not locate visible Roll D20 button in Dice panel"
    btn.click()


def click_mobile_dock_target(page: Page, keywords: list[str]) -> str:
    dock = page.locator(DOM["mobile_dock"])
    assert dock.is_visible(), "#mobile-dock must be visible on mobile viewport"
    buttons = dock.locator("button, a")
    count = buttons.count()
    assert count >= 1, "#mobile-dock contains no buttons"
    kw_lower = [k.lower() for k in keywords]
    for idx in range(count):
        btn = buttons.nth(idx)
        if not btn.is_visible():
            continue
        meta = btn.evaluate(
            """el => [
                el.innerText || '',
                el.getAttribute('aria-label') || '',
                el.getAttribute('title') || '',
                el.getAttribute('data-panel') || '',
                el.getAttribute('data-target') || '',
                el.getAttribute('data-action') || '',
                el.id || '',
            ].join(' ').toLowerCase()"""
        )
        if any(k in meta for k in kw_lower):
            btn.click()
            return meta
    raise AssertionError(f"No visible button in #mobile-dock matched keywords {keywords!r}")


# ---------------------------------------------------------------------------
# Tab Visibility Simulation Helper
# ---------------------------------------------------------------------------


def set_document_hidden(page: Page, hidden: bool) -> None:
    """Install reversible document.hidden / visibilityState shim and dispatch visibilitychange."""
    page.evaluate(
        """(isHidden) => {
            Object.defineProperty(document, 'hidden', {
                configurable: true,
                get: () => isHidden,
            });
            Object.defineProperty(document, 'visibilityState', {
                configurable: true,
                get: () => (isHidden ? 'hidden' : 'visible'),
            });
            document.dispatchEvent(new Event('visibilitychange'));
        }""",
        bool(hidden),
    )


# ---------------------------------------------------------------------------
# Anti-Cringe Scanners (Strictly Excluding tests/** and node_modules/**)
# ---------------------------------------------------------------------------


def find_cringe_matches(
    text: str,
    *,
    is_resume: bool = False,
    patterns: list[tuple[str, str]] | None = None,
) -> list[str]:
    active = patterns if patterns is not None else (RESUME_BANNED_PATTERNS if is_resume else BANNED_ANTI_CRINGE_PATTERNS)
    hits: list[str] = []
    for label, pat in active:
        for match in re.finditer(pat, text, flags=re.IGNORECASE):
            start = max(0, match.start() - 25)
            end = min(len(text), match.end() + 25)
            snippet = text[start:end].replace("\n", " ").strip()
            hits.append(f"{label}: '...{snippet}...'")
    return hits


def scan_files_for_patterns(
    files: list[Path],
    patterns: list[tuple[str, str]] | None = None,
    *,
    resume_filenames: set[str] | None = None,
) -> list[str]:
    """Scan explicit file paths for banned patterns; returns list of 'file:line: match' strings."""
    resume_names = resume_filenames if resume_filenames is not None else {"resume.json"}
    violations: list[str] = []
    for fpath in files:
        if not fpath.is_file():
            continue
        is_res = fpath.name.lower() in resume_names
        active = patterns if patterns is not None else (RESUME_BANNED_PATTERNS if is_res else BANNED_ANTI_CRINGE_PATTERNS)
        try:
            content = fpath.read_text(encoding="utf-8", errors="strict")
        except UnicodeDecodeError:
            continue
        for lineno, line in enumerate(content.splitlines(), start=1):
            for label, pat in active:
                m = re.search(pat, line, flags=re.IGNORECASE)
                if m:
                    violations.append(f"{fpath}:{lineno} [{label}]: {line.strip()[:120]}")
    return violations


def collect_text_files(root: Path, extensions: tuple[str, ...] = (".json", ".md", ".js", ".mjs", ".css", ".html", ".svg", ".txt")) -> list[Path]:
    """Recursively collect text files under root, strictly excluding tests/, node_modules/, .git/."""
    if not root.exists():
        return []
    excluded = {"tests", "node_modules", ".git", "__pycache__"}
    out: list[Path] = []
    if root.is_file():
        return [root]
    for path in sorted(root.rglob("*")):
        if any(part in excluded for part in path.parts):
            continue
        if path.is_file() and path.suffix.lower() in extensions:
            out.append(path)
    return out


def scan_repo_for_cringe(repo_root: Path, *, include_dist: bool = True) -> list[str]:
    """Scan user-facing app/content/guide files for banned anti-cringe phrases (NEVER tests/**)."""
    targets: list[Path] = []
    targets.extend(collect_text_files(repo_root / "public" / "content"))
    targets.extend(collect_text_files(repo_root / "src"))
    for single in ("index.html", "CUSTOMIZATION_GUIDE.md", "README.md"):
        p = repo_root / single
        if p.is_file():
            targets.append(p)
    if include_dist:
        targets.extend(collect_text_files(repo_root / "dist" / "content"))
    return scan_files_for_patterns(targets)


def extract_guide_repo_paths(guide_text: str) -> list[str]:
    """Extract backticked repo-relative paths referenced in CUSTOMIZATION_GUIDE.md."""
    pattern = re.compile(
        r"`((?:public/content/[a-zA-Z0-9_./-]+\.(?:json|md)|"
        r"public/content/writings/?|"
        r"public/images/?|"
        r"scripts/[a-zA-Z0-9_.-]+|"
        r"package\.json|"
        r"README\.md|"
        r"index\.html))`"
    )
    found: list[str] = []
    seen: set[str] = set()
    for match in pattern.finditer(guide_text):
        raw = match.group(1).strip()
        # Skip illustrative placeholder filenames like public/content/writings/my-new-post.md
        if any(tok in raw.lower() for tok in ("my-", "example", "your-", "<", ">", "new-post", "post-name")):
            continue
        if raw not in seen:
            seen.add(raw)
            found.append(raw)
    return found
