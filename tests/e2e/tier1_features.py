"""Tier 1 E2E Tests — Feature Coverage (F1–F22).

Strict opaque-box discipline:
- Zero imports from src/**.
- Zero disk/HTTP reads at import time.
- Every test makes real, concrete observable assertions via public DOM IDs, ARIA roles,
  URL hashes, HTTP/static deliverables, Pillow/pure-Python pixel checks, and window.__NIGHT_CAMP__.
"""

from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import tempfile
import time
import wave
from pathlib import Path
from typing import Any

from contracts import (
    BANNED_ANTI_CRINGE_PATTERNS,
    DOM,
    LEGACY_V1_ROOT_FILES,
    TOP_NAV_CONTROL_IDS,
    VALID_FIRE_STATES,
    VALID_QUALITIES,
    TestCase,
    aim_uv_at_target,
    angular_diff_deg,
    assert_finite_camera,
    assert_quality_button_matches,
    click_3d_prop,
    click_category_filter,
    click_map_pin,
    click_writing_by_title,
    collect_referenced_images,
    collect_text_files,
    cycle_quality_to,
    ensure_prop_clickable,
    extract_guide_repo_paths,
    fetch_json,
    find_cringe_matches,
    find_secret_ids_by_type,
    get_discovered_ids,
    get_shooting_star_count,
    get_state,
    http_get,
    load_dist_json,
    locate_resume_print_button,
    normalize_constellations,
    normalize_easter_eggs,
    normalize_fire_state,
    normalize_quality,
    scan_files_for_patterns,
    vec3_dist,
    wait_panel_closed,
    wait_panel_open,
    wait_raf,
    wait_until,
)
from harness import (
    TestContext,
    analyze_png,
    assert_non_blank,
    capture_canvas_png,
    compare_pngs,
    mouse_drag,
    region_warm_stats,
    touch_drag,
    wait_frames,
)


# ===========================================================================
# F1 — 3D Campfire Model & Dynamic Lighting (5 tests)
# ===========================================================================


def test_t1_f01_1_campfire_canvas_non_blank(ctx: TestContext) -> None:
    page = ctx.page
    state = get_state(page)
    assert state["webglAvailable"] is True
    canvas = page.locator(DOM["canvas"])
    assert canvas.is_visible(), "#camp-canvas must be visible"
    bbox = canvas.bounding_box()
    assert bbox is not None and bbox["width"] >= 300 and bbox["height"] >= 200, f"Bad canvas bbox: {bbox}"
    png = capture_canvas_png(page)
    assert_non_blank(png, min_std_lum=3.0, min_non_black_ratio=0.05, label="T1_F01_1")


def test_t1_f01_2_campfire_warm_center_pixels(ctx: TestContext) -> None:
    page = ctx.page
    cx, cy = ensure_prop_clickable(page, "campfire")
    wait_frames(page, 3)
    png = capture_canvas_png(page)
    stats = region_warm_stats(png, cx, cy, half=95)
    assert stats["warm_count"] >= 15 and stats["mean_r"] > 18.0, (
        f"Expected warm campfire pixels near ({cx:.1f}, {cy:.1f}), got {stats}"
    )


def test_t1_f01_3_click_3d_campfire_cycles_states(ctx: TestContext) -> None:
    page = ctx.page
    assert normalize_fire_state(get_state(page)) == "steady"
    click_3d_prop(page, "campfire")
    wait_until(
        lambda: normalize_fire_state(get_state(page)) == "stoked",
        timeout=3.0,
        message="Clicking 3D campfire did not transition steady -> stoked",
    )
    click_3d_prop(page, "campfire")
    wait_until(
        lambda: normalize_fire_state(get_state(page)) == "smolder",
        timeout=3.0,
        message="Clicking 3D campfire did not transition stoked -> smolder",
    )


def test_t1_f01_4_hotkey_f_cycles_campfire(ctx: TestContext) -> None:
    page = ctx.page
    assert normalize_fire_state(get_state(page)) == "steady"
    page.keyboard.press("f")
    wait_until(
        lambda: normalize_fire_state(get_state(page)) == "stoked",
        timeout=3.0,
        message="Pressing 'f' did not transition steady -> stoked",
    )
    page.keyboard.press("f")
    wait_until(
        lambda: normalize_fire_state(get_state(page)) == "smolder",
        timeout=3.0,
        message="Pressing 'f' did not transition stoked -> smolder",
    )


def test_t1_f01_5_cycle_fire_wraps_and_updates_whisper(ctx: TestContext) -> None:
    page = ctx.page
    assert normalize_fire_state(get_state(page)) == "steady"
    seen: list[str] = []
    whispers: list[str] = []
    for expected in ("stoked", "smolder", "steady"):
        page.evaluate("() => window.__NIGHT_CAMP__.cycleFire()")
        wait_raf(page, 2)
        cur = normalize_fire_state(get_state(page))
        assert cur == expected, f"Expected fireState '{expected}', got '{cur}'"
        seen.append(cur)
        whispers.append((page.locator(DOM["whisper_bar"]).inner_text() or "").strip())
    assert seen == ["stoked", "smolder", "steady"]
    assert any(len(w) >= 5 for w in whispers), f"Expected non-empty #whisper-bar update, got {whispers!r}"


# ===========================================================================
# F2 — 360° Night Forest Clearing (5 tests)
# ===========================================================================


def test_t1_f02_1_webgl2_context_active(ctx: TestContext) -> None:
    page = ctx.page
    state = get_state(page)
    assert state["webglAvailable"] is True
    fb = page.locator(DOM["webgl_fallback"])
    if fb.count() > 0:
        assert not fb.is_visible(), "#webgl-fallback should be hidden when WebGL2 is active"
    png = capture_canvas_png(page)
    assert_non_blank(png, min_std_lum=2.5, label="T1_F02_1")


def test_t1_f02_2_draw_call_budget_under_65(ctx: TestContext) -> None:
    page = ctx.page
    wait_frames(page, 4)
    stats = get_state(page).get("stats") or {}
    dc = stats.get("drawCalls")
    assert isinstance(dc, (int, float)) and 1 <= int(dc) < 65, f"Draw call budget violated: {stats!r}"


def test_t1_f02_3_nonzero_geometry_triangles(ctx: TestContext) -> None:
    page = ctx.page
    wait_frames(page, 4)
    stats = get_state(page).get("stats") or {}
    tris = stats.get("triangles")
    assert isinstance(tris, (int, float)) and int(tris) >= 500, f"Expected >=500 triangles, got {stats!r}"


def test_t1_f02_4_360_yaw_sweep_renders_all_quadrants(ctx: TestContext) -> None:
    page = ctx.page
    shots: dict[int, bytes] = {}
    for yaw in (0, 90, 180, 270):
        page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [yaw, 4])
        wait_frames(page, 4)
        png = capture_canvas_png(page)
        assert_non_blank(png, min_std_lum=2.5, label=f"T1_F02_4_yaw_{yaw}")
        shots[yaw] = png
    diff = compare_pngs(shots[0], shots[180], threshold=10)
    assert diff.mean_abs_diff > 1.5, f"0° and 180° views look identical: {diff!r}"


def test_t1_f02_5_sky_and_clearing_horizon_distinct(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 6)")
    wait_frames(page, 4)
    png = capture_canvas_png(page)
    full = analyze_png(png)
    w, h = full.width, full.height
    sky = analyze_png(png, crop_box=(0, 0, w, int(h * 0.30)))
    ground = analyze_png(png, crop_box=(0, int(h * 0.65), w, h))
    sky_rb = sky.mean_r - sky.mean_b
    ground_rb = ground.mean_r - ground.mean_b
    lum_delta = abs(sky.mean_luminance - ground.mean_luminance)
    assert abs(sky_rb - ground_rb) > 2.5 or lum_delta > 4.0, (
        f"Sky and clearing crops lack contrast: sky={sky}, ground={ground}"
    )


# ===========================================================================
# F3 — Desktop Mouse Look-Around & Parallax (5 tests)
# ===========================================================================


def test_t1_f03_1_horizontal_mouse_drag_changes_yaw(ctx: TestContext) -> None:
    page = ctx.page
    yaw0 = float(get_state(page)["camera"]["yawDeg"])
    mouse_drag(page, 640, 360, 810, 360, steps=10)
    wait_frames(page, 4)
    time.sleep(0.15)
    st = get_state(page)
    yaw1 = float(st["camera"]["yawDeg"])
    assert angular_diff_deg(yaw1, yaw0) > 3.0, f"Horizontal drag did not rotate yaw: {yaw0:.2f} -> {yaw1:.2f}"
    assert st["activePanel"] in (None, ""), f"Horizontal drag unexpectedly opened panel: {st['activePanel']}"


def test_t1_f03_2_vertical_mouse_drag_changes_pitch(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 15)")
    wait_frames(page, 3)
    pitch0 = float(get_state(page)["camera"]["pitchDeg"])
    mouse_drag(page, 640, 360, 640, 490, steps=10)
    wait_frames(page, 4)
    time.sleep(0.15)
    st = get_state(page)
    pitch1 = float(st["camera"]["pitchDeg"])
    assert abs(pitch1 - pitch0) > 2.0, f"Vertical drag did not rotate pitch: {pitch0:.2f} -> {pitch1:.2f}"
    assert st["activePanel"] in (None, "")


def test_t1_f03_3_wheel_zoom_keeps_viewpoint(ctx: TestContext) -> None:
    page = ctx.page
    page.mouse.move(640, 360)
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(90, 0)")
    start = assert_finite_camera(get_state(page))
    page.mouse.wheel(0, -350)
    wait_until(lambda: get_state(page)["camera"]["fov"] < start["fov"] - 2, message="zoom in")
    closer = assert_finite_camera(get_state(page))
    page.mouse.wheel(0, 350)
    wait_until(lambda: get_state(page)["camera"]["fov"] > start["fov"] - 0.5, message="zoom out")
    wider = assert_finite_camera(get_state(page))
    for cam in (closer, wider):
        assert cam["position"] == start["position"]
        assert cam["yawDeg"] == start["yawDeg"] and cam["pitchDeg"] == start["pitchDeg"]


def test_t1_f03_4_nav_home_resets_camera_view(ctx: TestContext) -> None:
    page = ctx.page
    home_cam = get_state(page)["camera"]
    home_yaw, home_pitch = float(home_cam["yawDeg"]), float(home_cam["pitchDeg"])

    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(125, 38)")
    wait_frames(page, 3)
    page.locator(DOM["nav_home"]).click()

    wait_until(
        lambda: (
            get_state(page)["mode"] == "free"
            and angular_diff_deg(get_state(page)["camera"]["yawDeg"], home_yaw) < 10.0
            and abs(float(get_state(page)["camera"]["pitchDeg"]) - home_pitch) < 10.0
        ),
        timeout=4.0,
        message="#nav-home did not reset camera back near home view",
    )


def test_t1_f03_5_set_camera_angles_deterministic(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(52, 24)")
    wait_frames(page, 3)
    cam = assert_finite_camera(get_state(page))
    assert angular_diff_deg(cam["yawDeg"], 52.0) < 2.5, f"Unexpected yawDeg: {cam['yawDeg']}"
    assert abs(float(cam["pitchDeg"]) - 24.0) < 2.5, f"Unexpected pitchDeg: {cam['pitchDeg']}"


# ===========================================================================
# F4 — Mobile Touch Look-Around & Prop Interaction (5 tests)
# ===========================================================================


def test_t1_f04_1_mobile_390x844_loads_cleanly(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844},
        has_touch=True,
        is_mobile=True,
    ) as (page, _tracker):
        st = get_state(page)
        assert st["webglAvailable"] is True
        png = capture_canvas_png(page)
        assert_non_blank(png, min_std_lum=2.5, label="T1_F04_1")


def test_t1_f04_2_canvas_touch_action_none(ctx: TestContext) -> None:
    page = ctx.page
    ta = page.evaluate("() => getComputedStyle(document.querySelector('#camp-canvas')).touchAction")
    assert ta == "none", f"Expected #camp-canvas touch-action: none, got {ta!r}"


def test_t1_f04_3_mobile_dock_visible(ctx: TestContext) -> None:
    page = ctx.page
    dock = page.locator(DOM["mobile_dock"])
    assert dock.is_visible(), "#mobile-dock must be visible on 390x844 viewport"
    bbox = dock.bounding_box()
    assert bbox is not None and bbox["x"] >= -1 and (bbox["x"] + bbox["width"]) <= 391, f"Dock out of bounds: {bbox}"
    btn_count = dock.locator("button, a").count()
    assert btn_count >= 3, f"Expected >=3 buttons in #mobile-dock, got {btn_count}"


def test_t1_f04_4_touch_drag_pans_camera(ctx: TestContext) -> None:
    page = ctx.page
    cam0 = get_state(page)["camera"]
    yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])
    touch_drag(page, 195, 420, 315, 360, steps=10, step_delay_ms=16)
    wait_frames(page, 4)
    time.sleep(0.15)
    cam1 = get_state(page)["camera"]
    assert angular_diff_deg(cam1["yawDeg"], yaw0) > 2.0 or abs(float(cam1["pitchDeg"]) - pitch0) > 1.5, (
        f"Touch drag did not pan camera: ({yaw0:.1f},{pitch0:.1f}) -> ({cam1['yawDeg']:.1f},{cam1['pitchDeg']:.1f})"
    )


def test_t1_f04_5_mobile_dock_button_opens_panel(ctx: TestContext) -> None:
    page = ctx.page
    page.locator('[data-dock-action="journal"]').tap()
    wait_panel_open(page, expected_panel="journal", timeout=4.0)
    page.locator(".journal-toc-row").filter(has_text="Camp Bookshelf").tap()
    page.locator(".journal-bookshelf .interest-link").first.wait_for(state="visible")


# ===========================================================================
# F5 — Smooth Camera Focus Transitions (5 tests)
# ===========================================================================


def _assert_focus_prop_glides(page: Any, prop_id: str, expected_panel: str) -> None:
    home_pos = list(get_state(page)["camera"]["position"])
    page.evaluate("id => window.__NIGHT_CAMP__.focusProp(id)", prop_id)
    st = wait_panel_open(page, expected_panel=expected_panel, timeout=4.5)
    wait_until(
        lambda: get_state(page)["mode"] == "focused",
        timeout=4.5,
        message=f"focusProp('{prop_id}') did not reach mode='focused'",
    )
    cam = assert_finite_camera(get_state(page))
    assert vec3_dist(cam["position"], home_pos) > 0.20, (
        f"focusProp('{prop_id}') did not move camera away from home: {home_pos} -> {cam['position']}"
    )
    assert st["activePanel"] == expected_panel


def test_t1_f05_1_focus_prop_tent_glides_camera(ctx: TestContext) -> None:
    _assert_focus_prop_glides(ctx.page, "tent", "personal")


def test_t1_f05_2_focus_prop_journal_glides_camera(ctx: TestContext) -> None:
    _assert_focus_prop_glides(ctx.page, "journal", "journal")


def test_t1_f05_3_focus_prop_map_glides_camera(ctx: TestContext) -> None:
    _assert_focus_prop_glides(ctx.page, "map", "map")


def test_t1_f05_4_focus_prop_dice_glides_camera(ctx: TestContext) -> None:
    _assert_focus_prop_glides(ctx.page, "dice", "dice")


def test_t1_f05_5_close_and_reset_returns_free_mode(ctx: TestContext) -> None:
    page = ctx.page
    home_pos = list(get_state(page)["camera"]["position"])
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    wait_until(lambda: get_state(page)["mode"] == "focused", timeout=4.5, message="tent focus")
    page.evaluate("() => { window.__NIGHT_CAMP__.closePanel(); window.__NIGHT_CAMP__.resetCamera(); }")
    wait_panel_closed(page, timeout=4.5, require_free=True)
    wait_until(
        lambda: vec3_dist(get_state(page)["camera"]["position"], home_pos) < 1.0,
        timeout=4.0,
        message="Camera did not return near home position after closePanel + resetCamera",
    )


# ===========================================================================
# F6 — Clickable 3D Canvas Tent (Personal Stuff) (5 tests)
# ===========================================================================


def test_t1_f06_1_tent_screen_projection_valid(ctx: TestContext) -> None:
    x, y = ensure_prop_clickable(ctx.page, "tent")
    assert math.isfinite(x) and math.isfinite(y)


def test_t1_f06_2_click_3d_tent_opens_personal_panel(ctx: TestContext) -> None:
    page = ctx.page
    click_3d_prop(page, "tent")
    st = wait_panel_open(page, expected_panel="personal", timeout=4.5)
    assert st["activePanel"] == "personal"


def test_t1_f06_3_nav_personal_opens_personal_panel(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_personal"]).click()
    st = wait_panel_open(page, expected_panel="personal", timeout=4.5)
    assert st["activePanel"] == "personal"


def test_t1_f06_4_personal_panel_displays_bio_and_interests(ctx: TestContext) -> None:
    page = ctx.page
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    body_text = page.locator(DOM["panel_body"]).inner_text()
    bio_snip = site["bioParagraphs"][0][:30]
    assert bio_snip.lower() in body_text.lower(), f"Expected bio snippet {bio_snip!r} in Personal panel"
    matched_interests = [
        item["label"] for item in site.get("interests", []) if item["label"].lower() in body_text.lower()
    ]
    assert len(matched_interests) >= min(2, len(site.get("interests", []))), (
        f"Expected >=2 interest labels in Personal panel, matched={matched_interests!r}"
    )


def test_t1_f06_5_personal_panel_gallery_images_and_links(ctx: TestContext) -> None:
    page = ctx.page
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)

    gallery = site.get("gallery", [])
    assert len(gallery) >= 1, "site.json must include at least 1 gallery image"

    wait_until(
        lambda: page.evaluate(
            """(minCount) => {
                const imgs = Array.from(document.querySelectorAll('#panel-body img'));
                return imgs.length >= minCount && imgs.every(im => im.complete && im.naturalWidth > 0);
            }""",
            len(gallery),
        ),
        timeout=5.0,
        message="Personal panel gallery images failed to load with naturalWidth > 0",
    )

    hrefs_and_text = page.evaluate(
        """() => Array.from(document.querySelectorAll('#panel-body a[href]')).map(a => ({
            href: a.getAttribute('href') || '',
            text: (a.innerText || a.textContent || '').trim().toLowerCase(),
        }))"""
    )
    for link in site.get("links", []):
        lbl = link["label"].lower()
        url = link["url"]
        assert any(lbl in entry["text"] or url in entry["href"] for entry in hrefs_and_text), (
            f"Contact link {link!r} missing from Personal panel: {hrefs_and_text!r}"
        )


# ===========================================================================
# F7 — 3D Log + Leather Journal (Resume & Work Experience) (5 tests)
# ===========================================================================


def test_t1_f07_1_journal_screen_projection_valid(ctx: TestContext) -> None:
    x, y = ensure_prop_clickable(ctx.page, "journal")
    assert math.isfinite(x) and math.isfinite(y)


def test_t1_f07_2_click_3d_journal_opens_resume(ctx: TestContext) -> None:
    page = ctx.page
    click_3d_prop(page, "journal")
    wait_panel_open(page, expected_panel="journal")
    page.locator(DOM["nav_resume"]).click()
    st = wait_panel_open(page, expected_panel="resume", timeout=4.5)
    assert st["activePanel"] == "resume"


def test_t1_f07_3_nav_resume_opens_resume(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_journal"]).click()
    page.locator(DOM["nav_resume"]).click()
    st = wait_panel_open(page, expected_panel="resume", timeout=4.5)
    assert st["activePanel"] == "resume"


def test_t1_f07_4_resume_renders_all_contracted_sections(ctx: TestContext) -> None:
    page = ctx.page
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    page.locator(DOM["nav_journal"]).click()
    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)
    text = page.locator(DOM["panel_body"]).inner_text().lower()

    assert resume["headline"].lower() in text, "Resume headline missing"
    assert resume["summary"][:28].lower() in text, "Resume summary missing"
    for exp in resume.get("experience", []):
        assert exp["role"].lower() in text, f"Experience role missing: {exp['role']}"
        assert exp["org"].lower() in text, f"Experience org missing: {exp['org']}"
    for grp in resume.get("skills", []):
        assert grp["group"].lower() in text, f"Skill group missing: {grp['group']}"
    if resume.get("education"):
        assert resume["education"][0]["school"].lower() in text, "Education school missing"


def test_t1_f07_5_resume_print_button_and_media_print_hides_chrome(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        page.locator(DOM["nav_journal"]).click()
        page.locator(DOM["nav_resume"]).click()
        wait_panel_open(page, expected_panel="resume", timeout=4.5)
        locate_resume_print_button(page)

        page.emulate_media(media="print")
        styles = page.evaluate(
            """() => {
                const c = document.querySelector('#camp-canvas');
                const n = document.querySelector('#top-nav');
                return {
                    canvasDisplay: c ? getComputedStyle(c).display : 'missing',
                    canvasVis: c ? getComputedStyle(c).visibility : 'missing',
                    navDisplay: n ? getComputedStyle(n).display : 'missing',
                    navVis: n ? getComputedStyle(n).visibility : 'missing',
                };
            }"""
        )
        assert styles["canvasDisplay"] == "none" or styles["canvasVis"] == "hidden", (
            f"#camp-canvas not hidden in @media print: {styles!r}"
        )
        assert styles["navDisplay"] == "none" or styles["navVis"] == "hidden", (
            f"#top-nav not hidden in @media print: {styles!r}"
        )
        page.emulate_media(media="screen")


# ===========================================================================
# F8 — Top-of-Page Nav & Writings Reader (5 tests)
# ===========================================================================


def test_t1_f08_1_nav_writings_prominent_in_top_nav(ctx: TestContext) -> None:
    page = ctx.page
    top_nav = page.locator(DOM["top_nav"])
    nav_w = page.locator(DOM["nav_journal"])
    assert top_nav.is_visible() and nav_w.is_visible(), "#top-nav and #nav-journal must be visible"
    bbox = nav_w.bounding_box()
    assert bbox is not None and bbox["y"] < 120 and bbox["width"] >= 40 and bbox["height"] >= 20, (
        f"#nav-journal bbox unexpected: {bbox}"
    )
    txt = (nav_w.inner_text() or nav_w.get_attribute("aria-label") or "").lower()
    assert "journal" in txt, f"#nav-journal label should mention Journal, got {txt!r}"


def test_t1_f08_2_click_nav_writings_opens_panel(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_journal"]).click()
    st = wait_panel_open(page, expected_panel="journal", timeout=4.5)
    assert st["activePanel"] == "journal"


def test_t1_f08_3_writings_index_lists_all_posts(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    posts = idx.get("posts", [])
    assert len(posts) >= 3, f"Expected >=3 writings in index.json, got {len(posts)}"
    page.locator(DOM["nav_journal"]).click()
    wait_panel_open(page, expected_panel="journal", timeout=4.5)
    text = page.locator(DOM["panel_body"]).inner_text().lower()
    for post in posts:
        assert post["title"].lower() in text, f"Writing title missing from index: {post['title']}"
        excerpt_snip = str(post.get("excerpt", ""))[:22].lower()
        if post.get("category") == "Books":
            assert not excerpt_snip or excerpt_snip not in text
            continue
        date_str = str(post.get("date", "")).lower()
        assert (date_str and date_str in text) or (excerpt_snip and excerpt_snip in text), (
            f"Neither date nor excerpt found for post '{post['title']}'"
        )


def test_t1_f08_4_open_essay_renders_formatted_markdown(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    page.locator(DOM["nav_journal"]).click()
    wait_panel_open(page, expected_panel="journal", timeout=4.5)
    click_writing_by_title(page, post["title"])

    wait_until(
        lambda: get_state(page).get("activeWritingSlug") == post["slug"],
        timeout=4.5,
        message=f"activeWritingSlug did not update to '{post['slug']}'",
    )
    page.locator("#panel-body .writing-prose").wait_for()
    info = page.evaluate(
        """() => {
            const body = document.querySelector('#panel-body');
            const imgs = Array.from(body.querySelectorAll('img'));
            return {
                headings: body.querySelectorAll('h1, h2, h3').length,
                paragraphs: body.querySelectorAll('p').length,
                textLen: (body.innerText || '').trim().length,
                imgCount: imgs.length,
                imgsLoaded: imgs.every(im => im.complete && im.naturalWidth > 0),
            };
        }"""
    )
    assert info["headings"] >= 1 and info["paragraphs"] >= 2 and info["textLen"] >= 200, (
        f"Rendered essay looks incomplete: {info!r}"
    )
    if info["imgCount"] > 0:
        wait_until(
            lambda: page.evaluate(
                "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
            ),
            timeout=5.0,
            message="Essay images failed to load",
        )


def test_t1_f08_5_category_filter_and_bookshelf(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    posts = idx["posts"]
    categories = sorted({str(p["category"]) for p in posts if p.get("category")})
    assert len(categories) >= 1

    page.locator(DOM["nav_journal"]).click()
    wait_panel_open(page, expected_panel="journal", timeout=4.5)

    chosen_cat = str(posts[0]["category"])
    click_category_filter(page, chosen_cat)
    wait_raf(page, 2)
    filtered_text = page.locator(DOM["panel_body"]).inner_text().lower()
    assert posts[0]["title"].lower() in filtered_text

    if len(categories) > 1:
        other_posts = [p for p in posts if str(p.get("category")) != chosen_cat]
        assert any(p["title"].lower() not in filtered_text for p in other_posts), (
            f"Category filter '{chosen_cat}' did not filter out non-matching posts"
        )
        click_category_filter(page, "All")
        wait_raf(page, 2)
        restored = page.locator(DOM["panel_body"]).inner_text().lower()
        for p in posts:
            assert p["title"].lower() in restored, f"'All' filter did not restore '{p['title']}'"

    bookshelf = resume.get("bookshelf", [])
    if bookshelf:
        page.locator(".journal-toc-row").filter(has_text="Camp Bookshelf").click()
        shelf = page.locator(".journal-bookshelf")
        shelf.wait_for()
        rows = shelf.locator(".bookshelf-item")
        assert rows.count() == len(bookshelf)
        slugs = {post["slug"] for post in posts}
        for i, book in enumerate(bookshelf):
            row = rows.nth(i)
            assert book["title"] in row.locator(".resume-role").inner_text()
            assert not row.locator("p").count()
            if book.get("writing") in slugs:
                assert row.locator("a").get_attribute("href") == "#writings/" + book["writing"]
            else:
                assert not row.locator("a").count()

        search = shelf.get_by_role("searchbox")
        search.fill("no such title on this shelf")
        assert not shelf.locator(".bookshelf-item:visible").count()
        assert shelf.locator("output").inner_text() == "No matches"
        search.press("Escape")
        assert shelf.locator(".bookshelf-item:visible").count() == len(bookshelf)
        search.fill(bookshelf[0]["title"].upper())
        assert rows.first.is_visible()
        search.fill("")
        with_essays = sum(book.get("writing") in slugs for book in bookshelf)
        if with_essays:
            shelf.get_by_label("With essays").check()
            assert shelf.locator(".bookshelf-item:visible").count() == with_essays
            assert shelf.locator(".bookshelf-item:visible a").count() == with_essays


# ===========================================================================
# F9 — 3D d20 in Leather Dice Tray / Pouch
# ===========================================================================


def test_t1_f09_1_dice_screen_projection_valid(ctx: TestContext) -> None:
    x, y = ensure_prop_clickable(ctx.page, "dice")
    assert math.isfinite(x) and math.isfinite(y)


def test_t1_f09_2_click_3d_dice_opens_panel_or_rolls(ctx: TestContext) -> None:
    page = ctx.page
    click_3d_prop(page, "dice")
    st = wait_panel_open(page, expected_panel="dice", timeout=4.5)
    assert st["activePanel"] == "dice"


def test_t1_f09_3_roll_d20_updates_last_roll(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    h0 = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20()")
    st = wait_until(
        lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
        timeout=4.5,
        message="rollD20() did not complete and record roll",
    )
    lr = st.get("lastRoll")
    assert isinstance(lr, int) and 1 <= lr <= 20, f"Invalid lastRoll: {lr!r}"


def test_t1_f09_4_roll_displays_oracle_and_appends_history(ctx: TestContext) -> None:
    page = ctx.page
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    entries_by_roll = {int(e["roll"]): e for e in dice_data["entries"]}

    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    h0 = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20()")
    st = wait_until(
        lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) == h0 + 1 else False,
        timeout=4.5,
        message="rollHistory did not increment by 1",
    )
    lr = int(st["lastRoll"])
    assert lr in st["rollHistory"], f"lastRoll {lr} missing from rollHistory {st['rollHistory']!r}"
    oracle = entries_by_roll[lr]
    body_text = page.locator(DOM["panel_body"]).inner_text().lower()
    assert oracle["text"][:24].lower() in body_text or oracle["tag"].lower() in body_text, (
        f"Oracle copy for roll {lr} not shown in Dice panel"
    )


def test_t1_f09_5_hotkey_r_triggers_d20_roll(ctx: TestContext) -> None:
    page = ctx.page
    h0 = len(get_state(page).get("rollHistory") or [])
    page.keyboard.press("r")
    st = wait_until(
        lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) == h0 + 1 else False,
        timeout=4.5,
        message="'r' hotkey did not trigger D20 roll",
    )
    assert isinstance(st["lastRoll"], int) and 1 <= st["lastRoll"] <= 20


def test_t1_f09_7_edition_frame(ctx: TestContext) -> None:
    with ctx.fresh_context(
        block_webgl=True, allow_console_errors=True, reduced_motion="reduce", expand_menu=False
    ) as (page, _tracker):
        def frame():
            return page.evaluate("""async () => {
                const sheet = document.querySelector('.panel-sheet');
                await Promise.all(sheet.getAnimations().map(a => a.finished));
                await document.fonts.ready;
                return [sheet, document.querySelector('#edition-toggle'), document.querySelector('#panel-close')]
                    .map(el => el.getBoundingClientRect().toJSON());
            }""")

        for width, height in [(1440, 1000), (390, 844), (740, 360)]:
            page.set_viewport_size({"width": width, "height": height})
            for panel in ("journal", "map", "personal", "dice"):
                page.evaluate("panel => window.__NIGHT_CAMP__.openPanel(panel)", panel)
                before = frame()
                sheet = before[0]
                assert 0 <= sheet["left"] < sheet["right"] <= width
                assert 0 <= sheet["top"] < sheet["bottom"] <= height
                for edition in ("paper", "night"):
                    page.locator("#edition-toggle").click()
                    assert page.locator("body").get_attribute("data-edition") == edition
                    assert frame() == before, f"{panel} moved in {edition} at {width}x{height}"
                page.evaluate("window.__NIGHT_CAMP__.closePanel()")


def test_t1_f09_6_edition_and_roll_recall(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce", expand_menu=False) as (page, _tracker):
        page.evaluate("window.__NIGHT_CAMP__.focusProp('tent')")
        assert page.locator("body").get_attribute("data-edition") == "night"
        page.locator("#edition-toggle").click()
        page.locator('[data-explore="map"]').click()
        assert page.locator("body").get_attribute("data-edition") == "paper"
        page.locator('[data-map-view="topo"]').click()
        page.locator("[data-map-uv-toggle]").click()
        page.locator(".map-pin--uv").first.click()
        pin = page.locator("[data-selected-pin]").get_attribute("data-selected-pin")
        page.locator("#edition-toggle").click()
        assert page.locator("[data-selected-pin]").get_attribute("data-selected-pin") == pin
        page.locator("#panel-close").click()
        page.evaluate("window.__NIGHT_CAMP__.focusProp('dice')")
        assert page.locator("[data-dice-value]").inner_text() == "·"
        assert page.locator("#panel-overlay").evaluate("el => getComputedStyle(el).backdropFilter") == "none"
        for value in (20, 5):
            page.evaluate("v => window.__NIGHT_CAMP__.rollD20(v)", value)
            page.locator(f'[data-recall="{value}"]').wait_for()
        page.locator('[data-recall="20"]').click()
        assert page.locator("[data-dice-value]").inner_text() == "20"
        assert get_state(page)["rollHistory"] == [5, 20]


# ===========================================================================
# F10 — Interactive 3D Topo Map (Projects & Fun Exploration) (5 tests)
# ===========================================================================


def test_t1_f10_1_map_screen_projection_valid(ctx: TestContext) -> None:
    x, y = ensure_prop_clickable(ctx.page, "map")
    assert math.isfinite(x) and math.isfinite(y)


def test_t1_f10_2_click_3d_map_opens_map_panel(ctx: TestContext) -> None:
    page = ctx.page
    click_3d_prop(page, "map")
    st = wait_panel_open(page, expected_panel="map", timeout=4.5)
    assert st["activePanel"] == "map"


def open_camp_map(page: Any) -> None:
    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    assert page.locator('[data-map-view="atlas"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-map-view="topo"]').click()
    assert page.locator('[data-map-view="topo"]').get_attribute("aria-pressed") == "true"


def test_t1_f10_3_nav_map_renders_contours_and_pins(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    open_camp_map(page)
    body = page.locator(DOM["panel_body"])
    body_text = body.inner_text().lower()
    assert projects["mapTitle"].lower() in body_text, "mapTitle missing from Topo Map panel"
    assert body.locator("svg, canvas").count() >= 1, "Topo Map panel missing SVG/canvas contour map"
    normal_pins = [p for p in projects["pins"] if not p.get("uvOnly")]
    assert len(normal_pins) >= 3
    matched = sum(
        1 for p in normal_pins if p["title"].lower() in body_text or str(p.get("code", "")).lower() in body_text
    )
    assert matched >= 3, f"Expected >=3 normal pins visible on Topo Map, found {matched}"


def test_t1_f10_4_click_project_pin_shows_details_and_image(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    proj_pin = next((p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly")), None)
    assert proj_pin is not None, "projects.json must have at least one non-uvOnly project pin"

    open_camp_map(page)
    click_map_pin(page, proj_pin)

    body_text = page.locator(DOM["panel_body"]).inner_text().lower()
    assert proj_pin["summary"][:28].lower() in body_text
    if proj_pin.get("highlights"):
        assert proj_pin["highlights"][0][:18].lower() in body_text
    if proj_pin.get("tags"):
        assert proj_pin["tags"][0].lower() in body_text
    if proj_pin.get("image"):
        wait_until(
            lambda: page.evaluate(
                """() => {
                    const imgs = Array.from(document.querySelectorAll('#panel-body img'));
                    return imgs.length >= 1 && imgs.some(im => im.complete && im.naturalWidth > 0);
                }"""
            ),
            timeout=5.0,
            message="Project pin image failed to load with naturalWidth > 0",
        )


def test_t1_f10_5_map_category_filter_works(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    normal_pins = [p for p in projects["pins"] if not p.get("uvOnly")]
    types_present = {p["type"] for p in normal_pins}
    assert len(types_present) >= 2, f"Expected >=2 pin types in projects.json, got {types_present}"

    open_camp_map(page)

    # Pick a category filter button matching one of the available types
    chosen_type = "trail" if "trail" in types_present else next(iter(types_present))
    category = page.locator(f'[data-map-filter="{chosen_type}"]')
    category.click()
    assert category.get_attribute("aria-pressed") == "true"
    wait_raf(page, 2)

    body = page.locator(DOM["panel_body"])
    matching = [p for p in normal_pins if p["type"] == chosen_type]
    non_matching = [p for p in normal_pins if p["type"] != chosen_type]

    def _pin_locator(pin_id: str) -> Any:
        safe_id = json.dumps(str(pin_id))
        return body.locator(f"[data-pin-id={safe_id}], [data-id={safe_id}]")

    def _pin_visibility(pin_id: str) -> bool | None:
        loc = _pin_locator(pin_id)
        cnt = loc.count()
        if cnt == 0:
            return None
        return any(loc.nth(i).is_visible() for i in range(cnt))

    visible_match = sum(1 for p in matching if _pin_visibility(p["id"]) is True)
    # Fallback text/visibility check if pins do not expose data-pin-id / data-id attributes
    body_text = body.inner_text().lower()
    assert visible_match >= 1 or any(
        p["title"].lower() in body_text or str(p.get("code", "")).lower() in body_text for p in matching
    ), f"No matching '{chosen_type}' pin visible after filtering"

    has_pin_attrs = any(_pin_locator(p["id"]).count() > 0 for p in matching)
    hidden_some = False
    for p in non_matching:
        vis = _pin_visibility(p["id"])
        if has_pin_attrs:
            if vis is None or vis is False:
                hidden_some = True
                break
        elif p["title"].lower() not in body_text:
            hidden_some = True
            break
    assert hidden_some, f"Filtering Topo Map by '{chosen_type}' did not hide non-matching pins"


# ===========================================================================
# F11 — 3D UV Flashlight Pickup & Aimed Beam (5 tests)
# ===========================================================================


def test_t1_f11_1_flashlight_screen_projection_valid(ctx: TestContext) -> None:
    x, y = ensure_prop_clickable(ctx.page, "flashlight")
    assert math.isfinite(x) and math.isfinite(y)


def test_t1_f11_2_click_3d_flashlight_picks_it_up(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["uvActive"] is False
    click_3d_prop(page, "flashlight")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.5, message="Clicking 3D flashlight did not activate UV")
    assert page.locator(DOM["btn_uv"]).get_attribute("aria-pressed") == "true"


def test_t1_f11_3_btn_uv_toggles_state_and_aria(ctx: TestContext) -> None:
    page = ctx.page
    btn = page.locator(DOM["btn_uv"])
    assert get_state(page)["uvActive"] is False
    assert btn.get_attribute("aria-pressed") == "false"

    btn.click()
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="#btn-uv did not turn UV on")
    assert btn.get_attribute("aria-pressed") == "true"

    btn.click()
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="#btn-uv did not turn UV off")
    assert btn.get_attribute("aria-pressed") == "false"


def test_t1_f11_4_hotkey_u_toggles_uv(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["uvActive"] is False
    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="'u' hotkey did not turn UV on")
    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="'u' hotkey did not turn UV off")


def test_t1_f11_5_aim_uv_shifts_beam_cleanly(ctx: TestContext) -> None:
    page = ctx.page
    wait_frames(page, 3)
    png_a = capture_canvas_png(page)

    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.aimUv(0.0, 0.0); }")
    wait_frames(page, 5)
    png_b = capture_canvas_png(page)

    page.evaluate("() => window.__NIGHT_CAMP__.aimUv(0.55, 0.25)")
    wait_frames(page, 5)
    png_c = capture_canvas_png(page)

    diff_ab = compare_pngs(png_a, png_b, threshold=8)
    diff_bc = compare_pngs(png_b, png_c, threshold=8)
    assert diff_ab.mean_abs_diff > 0.3, f"Activating UV beam produced no visible canvas change: {diff_ab!r}"
    assert diff_bc.mean_abs_diff > 0.15, f"Re-aiming UV beam produced no visible canvas change: {diff_bc!r}"


# ===========================================================================
# F12 — Normal-Mode Starfield + UV-Revealed Constellations (5 tests)
# ===========================================================================


def test_t1_f12_1_normal_mode_stars_visible_constellations_unrevealed(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    target = page.evaluate("id => window.__NIGHT_CAMP__.getSkyTargetScreenPosition(id)", cid)
    page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [target["yawDeg"], target["pitchDeg"]])
    wait_frames(page, 4)

    reveals = normalize_constellations(get_state(page))
    for k, val in reveals.items():
        assert val < 0.1, f"Constellation '{k}' revealed in normal mode: {val}"
    png = capture_canvas_png(page)
    assert_non_blank(png, min_std_lum=0.8, min_non_black_ratio=0.01, min_unique_colors=6, label="T1_F12_1_sky")


def test_t1_f12_2_uv_beam_reveals_constellation(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    peak, _info = aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
    assert peak >= 0.5


def test_t1_f12_3_all_five_constellations_in_state(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    constellations = secrets.get("constellations", [])
    assert len(constellations) >= 5, f"Expected >=5 constellations in secrets.json, got {len(constellations)}"
    st_const = normalize_constellations(get_state(page))
    for item in constellations:
        assert item["id"] in st_const, f"Constellation '{item['id']}' missing from getState().constellations"


def test_t1_f12_4_constellation_targets_expose_valid_angles(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    for item in secrets["constellations"]:
        cid = item["id"]
        info = page.evaluate("id => window.__NIGHT_CAMP__.getSkyTargetScreenPosition(id)", cid)
        assert isinstance(info, dict), f"Bad sky target for '{cid}': {info!r}"
        for k in ("yawDeg", "pitchDeg", "x", "y"):
            assert isinstance(info.get(k), (int, float)) and math.isfinite(info[k]), f"Bad {k} for '{cid}': {info!r}"
        assert isinstance(info.get("visible"), bool)
        assert float(info["pitchDeg"]) > 0.0, f"Constellation '{cid}' pitchDeg must be above horizon: {info!r}"


def test_t1_f12_5_visual_canvas_diff_uv_constellation_vs_normal(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    target = page.evaluate("id => window.__NIGHT_CAMP__.getSkyTargetScreenPosition(id)", cid)
    page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [target["yawDeg"], target["pitchDeg"]])
    wait_frames(page, 4)
    png_normal = capture_canvas_png(page)

    aim_uv_at_target(page, "constellation", cid, min_reveal=0.55, timeout=4.5)
    wait_frames(page, 4)
    png_uv = capture_canvas_png(page)

    diff = compare_pngs(png_normal, png_uv, threshold=10)
    assert diff.mean_abs_diff > 0.35 and diff.changed_ratio > 0.0005, (
        f"UV constellation illumination did not visibly change sky canvas: {diff!r}"
    )


# ===========================================================================
# F13 — Random Shooting Stars (5 tests)
# ===========================================================================


def test_t1_f13_1_trigger_shooting_star_spawns_meteor(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(
        lambda: get_shooting_star_count(page) >= 1,
        timeout=2.0,
        message="triggerShootingStar() did not increment active shooting star count >= 1",
    )


def test_t1_f13_2_shooting_star_completes_and_cleans_up(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="Meteor did not spawn")
    wait_until(
        lambda: get_shooting_star_count(page) == 0,
        timeout=7.0,
        message="Shooting star did not complete and clean up back to 0",
    )


def test_t1_f13_3_shooting_star_in_normal_mode(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["uvActive"] is False
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 48)")
    wait_frames(page, 2)
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="Normal-mode meteor did not spawn")
    wait_frames(page, 3)
    png = capture_canvas_png(page)
    assert_non_blank(png, min_std_lum=0.8, min_non_black_ratio=0.01, min_unique_colors=6, label="T1_F13_3")


def test_t1_f13_4_shooting_star_in_uv_mode(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setCameraAngles(0, 48); }")
    wait_frames(page, 2)
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="UV-mode meteor did not spawn")
    wait_frames(page, 3)
    png = capture_canvas_png(page)
    assert_non_blank(png, min_std_lum=0.8, min_non_black_ratio=0.01, min_unique_colors=6, label="T1_F13_4")


def test_t1_f13_5_state_remains_valid_during_flight(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    for _ in range(5):
        st = get_state(page)
        assert_finite_camera(st)
        dc = st["stats"]["drawCalls"]
        assert 1 <= dc < 65, f"Draw call spike during meteor flight: {dc}"
        time.sleep(0.18)


# ===========================================================================
# F14 — UV Eyes Peeking from the Woods (5 tests)
# ===========================================================================


def test_t1_f14_1_eyes_hidden_in_normal_mode(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_ids = find_secret_ids_by_type(secrets, "eyes")
    eggs = normalize_easter_eggs(get_state(page))
    for eid in eye_ids:
        assert eid in eggs, f"Eyes secret '{eid}' missing from getState().easterEggs"
        assert eggs[eid]["reveal"] < 0.1, f"Eyes secret '{eid}' visible in normal mode: {eggs[eid]}"


def test_t1_f14_2_uv_beam_reveals_woods_eyes(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    peak, _info = aim_uv_at_target(page, "easter_egg", eye_id, min_reveal=0.4, timeout=4.5)
    assert peak >= 0.4


def test_t1_f14_3_eyes_target_positions_valid(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    for eid in find_secret_ids_by_type(secrets, "eyes"):
        info = page.evaluate("id => window.__NIGHT_CAMP__.getEasterEggScreenPosition(id)", eid)
        assert isinstance(info, dict), f"Invalid screen position for eyes '{eid}': {info!r}"
        for k in ("yawDeg", "pitchDeg", "x", "y"):
            assert isinstance(info.get(k), (int, float)) and math.isfinite(info[k]), f"Bad {k} for '{eid}': {info!r}"
        assert isinstance(info.get("visible"), bool)


def test_t1_f14_4_multiple_distinct_eye_pairs_around_treeline(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eyes = [w for w in secrets["woodsSecrets"] if str(w.get("type", "")).lower() == "eyes"]
    assert len(eyes) >= 3, f"Expected >=3 eye pairs in secrets.json, got {len(eyes)}"
    bearings = sorted(float(e["bearingDeg"]) % 360.0 for e in eyes)
    # Check maximum pairwise angular spread >= 90 deg
    max_spread = max(angular_diff_deg(a, b) for a in bearings for b in bearings)
    assert max_spread >= 90.0, f"Eye pairs are clustered too tightly around treeline: {bearings!r}"


def test_t1_f14_5_full_uv_reveals_all_eyes(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_ids = find_secret_ids_by_type(secrets, "eyes")
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
    wait_until(
        lambda: all(normalize_easter_eggs(get_state(page))[eid]["reveal"] >= 0.4 for eid in eye_ids),
        timeout=4.5,
        message="Full UV did not reveal all treeline eye pairs",
    )


# ===========================================================================
# F15 — UV Warhammer Easter Eggs (Dark Angels & Custodes) (5 tests)
# ===========================================================================


def test_t1_f15_1_dark_angels_exists_and_hidden_normal(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    eggs = normalize_easter_eggs(get_state(page))
    assert da_id in eggs
    assert eggs[da_id]["reveal"] < 0.1
    assert eggs[da_id]["discovered"] is False


def test_t1_f15_2_custodes_exists_and_hidden_normal(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    eggs = normalize_easter_eggs(get_state(page))
    assert cu_id in eggs
    assert eggs[cu_id]["reveal"] < 0.1
    assert eggs[cu_id]["discovered"] is False


def test_t1_f15_3_uv_reveals_dark_angels_and_whisper(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    aim_uv_at_target(page, "easter_egg", da_id, min_reveal=0.4, timeout=4.5)
    st = wait_until(
        lambda: get_state(page)
        if (da_id in get_discovered_ids(get_state(page)) or normalize_easter_eggs(get_state(page))[da_id]["discovered"])
        else False,
        timeout=3.5,
        message="Dark Angels discovery was not recorded",
    )
    assert da_id in get_discovered_ids(st)
    assert normalize_easter_eggs(st)[da_id]["discovered"] is True
    whisper = (page.locator(DOM["whisper_bar"]).inner_text() or "").strip()
    assert len(whisper) >= 5, f"Expected discovery whisper in #whisper-bar for Dark Angels, got {whisper!r}"


def test_t1_f15_4_uv_reveals_custodes_and_whisper(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    aim_uv_at_target(page, "easter_egg", cu_id, min_reveal=0.4, timeout=4.5)
    st = wait_until(
        lambda: get_state(page)
        if (cu_id in get_discovered_ids(get_state(page)) or normalize_easter_eggs(get_state(page))[cu_id]["discovered"])
        else False,
        timeout=3.5,
        message="Custodes discovery was not recorded",
    )
    assert cu_id in get_discovered_ids(st)
    assert normalize_easter_eggs(st)[cu_id]["discovered"] is True
    whisper = (page.locator(DOM["whisper_bar"]).inner_text() or "").strip()
    assert len(whisper) >= 5, f"Expected discovery whisper in #whisper-bar for Custodes, got {whisper!r}"


def test_t1_f15_5_revealed_warhammer_field_note_inspection(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_meta = next(w for w in secrets["woodsSecrets"] if str(w.get("type", "")).lower() == "dark_angels")
    da_id = da_meta["id"]
    _peak, info2 = aim_uv_at_target(page, "easter_egg", da_id, min_reveal=0.4, timeout=4.5)
    egg_state = normalize_easter_eggs(get_state(page))[da_id]

    note_text = egg_state["note"].strip()
    whisper_text = egg_state["whisper"].strip()
    name_text = egg_state["name"].strip()
    assert len(note_text) >= 10, (
        f"Runtime getState().easterEggs[{da_id!r}].note missing/too short: {egg_state!r}"
    )
    assert len(whisper_text) >= 5, (
        f"Runtime getState().easterEggs[{da_id!r}].whisper missing/too short: {egg_state!r}"
    )

    cur_pos = page.evaluate("id => window.__NIGHT_CAMP__.getEasterEggScreenPosition(id)", da_id)
    click_x = float(cur_pos["x"]) if isinstance(cur_pos, dict) and cur_pos.get("visible") else float(info2["x"])
    click_y = float(cur_pos["y"]) if isinstance(cur_pos, dict) and cur_pos.get("visible") else float(info2["y"])
    page.mouse.click(click_x, click_y)
    wait_panel_open(page, expected_panel="secret", timeout=4.0)

    panel_text = (page.locator(DOM["panel_body"]).inner_text() or "").strip()
    assert len(panel_text) >= 15, f"Secret field-note panel body too short: {panel_text!r}"
    expected_name = (name_text or da_meta["name"]).lower()
    assert (
        expected_name in panel_text.lower()
        or "dark angels" in panel_text.lower()
        or note_text[:20].lower() in panel_text.lower()
    ), f"Secret field-note panel did not show Dark Angels copy: {panel_text!r}"

    combined = "\n".join([name_text or da_meta["name"], whisper_text, note_text, panel_text])
    assert find_cringe_matches(combined) == [], f"Cringe detected in Warhammer field note: {find_cringe_matches(combined)}"


# ===========================================================================
# F16 — Subtle UV Forest & Prop Details (5 tests)
# ===========================================================================


def test_t1_f16_1_secrets_registry_covers_all_categories(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    assert len(secrets.get("constellations", [])) >= 5
    types = {str(w.get("type", "")).lower() for w in secrets.get("woodsSecrets", [])}
    for req in ("dark_angels", "custodes", "eyes", "foxfire"):
        assert req in types, f"secrets.json missing woodsSecrets category '{req}': {types!r}"


def test_t1_f16_2_uv_reveals_foxfire_mushrooms(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    ff_id = find_secret_ids_by_type(secrets, "foxfire")[0]
    peak, _info = aim_uv_at_target(page, "easter_egg", ff_id, min_reveal=0.4, timeout=4.5)
    assert peak >= 0.4


def test_t1_f16_3_topo_map_has_uv_trail_data(ctx: TestContext) -> None:
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    uv_pins = [p for p in projects["pins"] if p.get("uvOnly") is True or bool(str(p.get("uvNote", "")).strip())]
    assert len(uv_pins) >= 1, "projects.json must include at least one uvOnly pin or non-empty uvNote"


def test_t1_f16_4_normal_mode_keeps_uv_details_hidden(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    st = get_state(page)
    assert st["uvActive"] is False and st["fullUvMode"] is False
    eggs = normalize_easter_eggs(st)
    for ff_id in find_secret_ids_by_type(secrets, "foxfire"):
        assert eggs[ff_id]["reveal"] < 0.1, f"Foxfire '{ff_id}' revealed in normal mode: {eggs[ff_id]}"
    assert_non_blank(capture_canvas_png(page), min_std_lum=2.5, label="T1_F16_4")


def test_t1_f16_5_discovered_ids_tracks_across_categories(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    ff_id = find_secret_ids_by_type(secrets, "foxfire")[0]
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]

    for sid in (eye_id, ff_id, da_id):
        aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
        wait_until(
            lambda target=sid: target in get_discovered_ids(get_state(page)),
            timeout=3.5,
            message=f"Secret '{sid}' was not added to discoveredIds",
        )
    ids = get_discovered_ids(get_state(page))
    for sid in (eye_id, ff_id, da_id):
        assert sid in ids
    assert len(ids) == len(set(ids)), f"Duplicate entries found in discoveredIds: {ids!r}"


# ===========================================================================
# F17 — Procedural Web Audio Soundscape & Foley (5 tests)
# ===========================================================================


def test_t1_f17_1_audio_muted_by_default(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["audioEnabled"] is False
    assert page.locator(DOM["btn_audio"]).get_attribute("aria-pressed") == "false"


def test_t1_f17_2_click_btn_audio_enables(ctx: TestContext) -> None:
    page = ctx.page
    btn = page.locator(DOM["btn_audio"])
    btn.click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio did not enable")
    assert btn.get_attribute("aria-pressed") == "true"


def test_t1_f17_3_click_btn_audio_mutes_cleanly(ctx: TestContext) -> None:
    page = ctx.page
    btn = page.locator(DOM["btn_audio"])
    btn.click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio enable")
    btn.click()
    wait_until(lambda: get_state(page)["audioEnabled"] is False, timeout=3.0, message="Audio mute")
    assert btn.get_attribute("aria-pressed") == "false"


def test_t1_f17_4_stoke_fire_with_audio_enabled(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["btn_audio"]).click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio enable")
    for expected in ("stoked", "smolder", "steady"):
        page.keyboard.press("f")
        wait_until(
            lambda exp=expected: normalize_fire_state(get_state(page)) == exp,
            timeout=3.0,
            message=f"Fire did not transition to {expected} with audio enabled",
        )
    assert get_state(page)["audioEnabled"] is True


def test_t1_f17_5_uv_and_d20_foley_with_audio_enabled(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["btn_audio"]).click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio enable")

    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on with audio")

    h0 = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20()")
    st = wait_until(
        lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
        timeout=4.5,
        message="D20 roll with audio enabled did not complete",
    )
    assert isinstance(st["lastRoll"], int) and 1 <= st["lastRoll"] <= 20

    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="UV off with audio")
    assert get_state(page)["audioEnabled"] is True


# ===========================================================================
# F18 — Adaptive Quality Modes & Thermal Discipline (5 tests)
# ===========================================================================


def test_t1_f18_1_btn_quality_visible_with_valid_mode(ctx: TestContext) -> None:
    page = ctx.page
    mode = normalize_quality(get_state(page))
    assert mode in VALID_QUALITIES
    assert_quality_button_matches(page, mode)


def test_t1_f18_2_click_btn_quality_cycles_all_three_modes(ctx: TestContext) -> None:
    page = ctx.page
    q0 = normalize_quality(get_state(page))
    seen = [q0]
    for _ in range(3):
        page.locator(DOM["btn_quality"]).click()
        wait_raf(page, 2)
        seen.append(normalize_quality(get_state(page)))
    assert set(seen[:3]) == set(VALID_QUALITIES), f"Did not cycle all 3 quality modes: {seen!r}"
    assert seen[3] == q0, f"Quality cycle did not wrap back to {q0}: {seen!r}"


def test_t1_f18_3_eco_mode_draw_calls_and_non_blank(ctx: TestContext) -> None:
    page = ctx.page
    cycle_quality_to(page, "eco")
    wait_frames(page, 4)
    st = get_state(page)
    assert 1 <= int(st["stats"]["drawCalls"]) < 65
    assert_non_blank(capture_canvas_png(page), min_std_lum=2.5, label="T1_F18_3_eco")


def test_t1_f18_4_high_mode_dpr_cap_and_non_blank(ctx: TestContext) -> None:
    with ctx.fresh_context(device_scale_factor=3.0) as (page, _tracker):
        cycle_quality_to(page, "high")
        wait_frames(page, 4)
        eff_dpr = page.evaluate(
            """() => {
                const c = document.querySelector('#camp-canvas');
                return c.clientWidth > 0 ? (c.width / c.clientWidth) : 0;
            }"""
        )
        assert 0.5 <= float(eff_dpr) <= 2.05, f"Canvas DPR cap <= 2 violated on 3x screen: eff_dpr={eff_dpr:.2f}"
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.5, label="T1_F18_4_high")


def test_t1_f18_5_stats_schema_complete_and_valid(ctx: TestContext) -> None:
    page = ctx.page
    wait_frames(page, 4)
    stats = get_state(page).get("stats")
    assert isinstance(stats, dict), f"stats missing: {stats!r}"
    assert isinstance(stats.get("drawCalls"), (int, float)) and int(stats["drawCalls"]) > 0
    assert isinstance(stats.get("triangles"), (int, float)) and int(stats["triangles"]) > 0
    fps = stats.get("fps")
    assert isinstance(fps, (int, float)) and math.isfinite(fps) and fps >= 0
    assert str(stats.get("quality", "")).lower() in VALID_QUALITIES
    assert stats.get("webglAvailable") is True


# ===========================================================================
# F19 — Accessibility, Keyboard Nav & WebGL Fallback
# ===========================================================================


def test_t1_f19_1_top_nav_semantic_landmarks_and_controls(ctx: TestContext) -> None:
    page = ctx.page
    info = page.evaluate(
        """(ids) => {
            const top = document.querySelector('#top-nav');
            if (!top) return { ok: false, reason: 'missing #top-nav' };
            const isLandmark = top.tagName === 'HEADER' || top.tagName === 'NAV' || Boolean(top.closest('header, nav'));
            const controls = ids.map(sel => {
                const el = document.querySelector(sel);
                if (!el) return { sel, exists: false };
                const name = ((el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).trim();
                return { sel, exists: true, tag: el.tagName, nameLen: name.length };
            });
            return { ok: true, isLandmark, controls };
        }""",
        list(TOP_NAV_CONTROL_IDS),
    )
    assert info["ok"] and info["isLandmark"], f"#top-nav must be a semantic <header>/<nav>: {info!r}"
    for ctrl in info["controls"]:
        assert ctrl["exists"], f"Contracted control {ctrl['sel']} missing"
        assert ctrl["tag"] in ("BUTTON", "A"), f"{ctrl['sel']} must be <button> or <a>, got {ctrl['tag']}"
        assert ctrl["nameLen"] > 0, f"{ctrl['sel']} missing accessible name"


def test_t1_f19_2_panel_overlay_aria_dialog_contract(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_journal"]).click()
    wait_panel_open(page, expected_panel="journal", timeout=4.5)
    overlay = page.locator(DOM["panel_overlay"])
    assert overlay.get_attribute("role") == "dialog"
    assert overlay.get_attribute("aria-modal") == "true"
    close_btn = page.locator(DOM["panel_close"])
    assert close_btn.is_visible()
    name = (close_btn.inner_text() or close_btn.get_attribute("aria-label") or "").strip()
    assert len(name) > 0, "#panel-close missing accessible label"


def test_t1_f19_3_esc_closes_modal_and_restores_focus(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_journal"]).focus()
    page.keyboard.press("Enter")
    wait_panel_open(page, expected_panel="journal", timeout=4.5)
    page.keyboard.press("Escape")
    wait_panel_closed(page, timeout=4.0)
    in_hidden = page.evaluate(
        """() => {
            const ov = document.querySelector('#panel-overlay');
            return Boolean(ov && document.activeElement && ov.contains(document.activeElement));
        }"""
    )
    assert not in_hidden, "Focus remained trapped inside hidden #panel-overlay after Esc"


def test_t1_f19_4_keyboard_arrows_wasd_rotate_camera(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => { document.activeElement?.blur?.(); window.__NIGHT_CAMP__.setCameraAngles(0, 15); }")
    wait_frames(page, 2)
    cam0 = get_state(page)["camera"]
    yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])

    for _ in range(6):
        page.keyboard.down("ArrowRight")
        time.sleep(0.06)
        page.keyboard.up("ArrowRight")
    for _ in range(6):
        page.keyboard.down("ArrowUp")
        time.sleep(0.06)
        page.keyboard.up("ArrowUp")
    wait_frames(page, 4)

    cam1 = get_state(page)["camera"]
    assert angular_diff_deg(cam1["yawDeg"], yaw0) > 1.5, f"ArrowRight did not rotate yaw: {yaw0:.2f} -> {cam1['yawDeg']:.2f}"
    assert abs(float(cam1["pitchDeg"]) - pitch0) > 1.0, f"ArrowUp did not rotate pitch: {pitch0:.2f} -> {cam1['pitchDeg']:.2f}"


def test_t1_f19_6_quiet_camp_and_sky_labels(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, expand_menu=False
    ) as (page, _tracker):
        toggle = page.locator("#menu-toggle")
        dock = page.locator("#mobile-dock")
        assert toggle.get_attribute("aria-expanded") == "false"
        assert dock.is_hidden() and page.locator("#camp-tools").is_hidden()
        toggle.tap()
        assert dock.is_visible() and page.locator("#camp-tools").is_visible()
        page.locator('[data-dock-action="uv"]').tap()
        page.keyboard.press("m")
        assert dock.is_hidden() and get_state(page)["uvActive"]
        for cid in ("little-dipper", "big-dipper"):
            aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=6)
            label = page.locator(f'.sky-label[data-constellation="{cid}"]')
            box = label.bounding_box()
            assert box and 0 <= box["x"] <= 390 - box["width"]
            assert 0 <= box["y"] <= 844 - box["height"]
            assert label.evaluate("el => getComputedStyle(el).opacity") == "1"

        page.keyboard.press("m")
        page.locator("#star-chart summary").tap()
        page.locator("#chart-city").press("m")
        assert toggle.get_attribute("aria-expanded") == "true"
        page.locator('[name="latitude"]').fill("-80")
        page.locator('#chart-form button[type="submit"]').tap()
        page.wait_for_function("() => !document.querySelector('[data-constellation=little-dipper]')")
        toggle.tap()
        assert not page.locator("#star-chart").evaluate("el => el.open")
        assert dock.is_hidden()


def test_t1_f19_9_camp_gear(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce", expand_menu=False) as (page, _tracker):
        def select_prop(name):
            point = page.evaluate("id => window.__NIGHT_CAMP__.getPropScreenPosition(id)", name)
            assert point["visible"]
            page.mouse.click(point["x"], point["y"])

        assert not get_state(page)["audioEnabled"]
        select_prop("radio")
        page.locator(".receiver").wait_for()
        guitar = page.locator("[data-station=guts]")
        guitar.click()
        assert get_state(page)["station"] == "guts"
        assert get_state(page)["audioEnabled"]
        assert guitar.get_attribute("aria-pressed") == "true"
        assert page.locator(".station-credit a").is_visible()
        page.click("[data-station=strings]")
        assert guitar.get_attribute("aria-pressed") == "false"
        assert page.locator(".station-credit a").is_hidden()
        assert get_state(page)["audioEnabled"]
        assert get_state(page)["station"] == "strings"
        page.click("[data-power]")
        assert not get_state(page)["audioEnabled"]
        for front in ("Rain", "Mist", "Snow", "Clear"):
            page.click(f"[data-weather={front}]")
            page.wait_for_function("front => window.__NIGHT_CAMP__.getState().weather === front", arg=front)
        page.click("[data-lights=On]")
        page.wait_for_function("window.__NIGHT_CAMP__.getState().aurora === 1")
        page.keyboard.press("Escape")
        page.locator(".receiver").wait_for(state="hidden")
        page.keyboard.press("l")
        page.wait_for_function("window.__NIGHT_CAMP__.getState().aurora === 0")
        select_prop("bookshelf")
        page.locator(".bookshelf-item a").first.click()
        page.wait_for_function("window.__NIGHT_CAMP__.getState().activeWritingSlug === 'the-sibyl-par-lagerkvist'")


def test_t1_f19_11_play_guitar(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce", expand_menu=False) as (page, _tracker):
        point = page.evaluate("window.__NIGHT_CAMP__.getPropScreenPosition('guitar')")
        assert point["visible"]
        page.mouse.click(point["x"], point["y"])
        guitar = page.locator(".guitar[open]")
        guitar.wait_for()
        guitar.locator("[data-match]").click()
        guitar.locator("[data-replay]").wait_for()
        page.keyboard.press("1")
        page.keyboard.press("6")
        assert "again" in guitar.locator("[data-prompt]").inner_text()
        assert guitar.locator(".filled").count() == 1
        page.keyboard.press("3")
        page.keyboard.press("4")
        guitar.locator("[data-next]").click()
        page.keyboard.press("Escape")
        guitar.wait_for(state="hidden")
        assert not get_state(page)["audioEnabled"]

        # A single pointer move can cross several strings. Every row should sound once.
        page.keyboard.press("g")
        guitar.locator("[data-write]").click()
        rect = guitar.locator(".soundboard").bounding_box()
        x = rect["x"] + rect["width"] / 2
        page.mouse.move(x, rect["y"] + 10)
        page.mouse.down()
        page.mouse.move(x, rect["y"] + rect["height"] - 10)
        page.mouse.up()
        assert guitar.locator(".filled").all_text_contents() == list("123456")


def test_t1_f19_12_guitar_by_touch(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        page.tap("#menu-toggle")
        page.tap("#camp-radio")
        page.tap("[data-station=guts]")
        page.tap("[data-guitar]")
        guitar = page.locator(".guitar[open]")
        guitar.locator("[data-write]").tap()
        assert guitar.evaluate("el => el.scrollWidth <= el.clientWidth")

        def tap(n):
            guitar.locator(f'[data-string="{n}"]').tap()

        tap(3)
        assert guitar.locator("[data-replay]").is_disabled()
        tap(3)
        tap(2)
        guitar.locator("[data-replay]").tap()
        guitar.locator("[data-replay]").wait_for()
        for n in (3, 3, 2):
            tap(n)
        assert "matched" in guitar.locator("[data-prompt]").inner_text()
        guitar.locator("[data-close]").tap()
        state = get_state(page)
        assert state["station"] == "guts" and state["audioEnabled"]


def test_t1_f19_13_guitar_studio(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        page.keyboard.press("g")
        page.tap("#studio-tab")
        studio = page.locator("#studio-panel")
        assert studio.evaluate("el => el.scrollWidth <= el.clientWidth")
        studio.locator("[data-clear]").tap()
        assert studio.locator("[data-export]").is_disabled()
        studio.locator("select").select_option("2")
        studio.locator('[data-cell="0"]').tap()
        studio.locator('[data-cell="8"]').tap()
        assert studio.locator('[data-cell][aria-pressed="true"]').all_text_contents() == ["F♯2", "B2"]
        studio.locator("[data-add]").tap()
        assert studio.locator('[data-bar="1"]').is_visible()
        studio.locator("[data-undo]").tap()
        assert studio.locator('[data-bar="1"]').count() == 0
        studio.locator("[data-loop]").tap()
        studio.locator("span.current").wait_for()
        assert studio.locator("[data-export]").is_enabled()
        voice = page.get_by_role("combobox", name="Studio instrument")
        assert voice.input_value() == "guitar"
        for sound, pitch in (("bass", "F♯1"), ("box", "F♯3"), ("marimba", "F♯2"), ("piano", "F♯2")):
            voice.select_option(sound)
            assert studio.locator('[data-cell="0"]').inner_text() == pitch
            assert studio.locator("[data-loop]").get_attribute("aria-pressed") == "true"
        assert studio.locator("[data-cell][aria-pressed=true]").count() == 2
        assert studio.get_by_role("combobox", name="Shift in semitones").input_value() == "2"
        page.tap("#strings-tab")
        assert studio.locator(".current").count() == 0
        page.tap("#studio-tab")
        assert studio.locator('[data-cell="0"]').inner_text() == "F♯2"
        assert studio.locator("[data-loop]").get_attribute("aria-pressed") == "false"
        bpm = int(studio.locator("output").inner_text())
        with page.expect_download() as download:
            studio.locator("[data-export]").tap()
        assert download.value.suggested_filename == "camp-electric-piano.wav"
        with wave.open(str(download.value.path()), "rb") as wav:
            assert wav.getnchannels() == 2 and wav.getsampwidth() == 2
            assert wav.getnframes() == round(240 * wav.getframerate() / bpm)
            assert any(wav.readframes(4096)), "The plotted chord was silent"


def test_t1_f19_15_grand_piano(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        page.keyboard.press("g")
        page.tap("#piano-tab")
        keys = page.locator(".piano-keys")
        pedal = page.locator("[data-pedal]")
        assert keys.locator("button").count() == 13
        sky = page.locator('.piano-sky:not([width="0"])')
        sky.wait_for()
        resting = sky.evaluate("canvas => canvas.toDataURL()")
        for key in "qet":
            page.keyboard.down(key)
        assert keys.locator(".pressed").count() == 3
        assert page.locator("[data-notes]").inner_text() == "C4 · E4 · G4"
        lit = sky.evaluate("canvas => canvas.toDataURL()")
        assert lit != resting, "The piano sky should respond to the chord"
        page.keyboard.down("Space")
        assert sky.evaluate("canvas => canvas.toDataURL()") == lit, "Reduced motion should keep the sky still"
        for key in "qet":
            page.keyboard.up(key)
        assert keys.locator(".pressed").count() == 0
        assert sky.evaluate("canvas => canvas.toDataURL()") == resting
        assert pedal.get_attribute("aria-pressed") == "true"
        page.keyboard.up("Space")
        assert pedal.get_attribute("aria-pressed") == "false"
        page.tap("[data-lower]")
        assert keys.locator('[data-pitch="48"]').is_visible()
        pedal.tap()
        keys.locator('[data-pitch="49"]').tap()
        page.tap("#studio-tab")
        assert pedal.get_attribute("aria-pressed") == "false"
        page.locator("[data-voice]").select_option("grand")
        studio = page.locator("#studio-panel")
        studio.locator("[data-clear]").tap()
        studio.locator('[data-cell="16"]').tap()
        with page.expect_download() as download:
            studio.locator("[data-export]").tap()
        assert download.value.suggested_filename == "camp-grand-piano.wav"
        with wave.open(str(download.value.path()), "rb") as wav:
            assert any(wav.readframes(4096)), "The exported piano note was silent"


def test_t1_f19_10_hike_photo(ctx: TestContext) -> None:
    calls = []

    def local_only(route):
        calls.append(route.request.method)
        route.fulfill(status=204)

    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce", url_hash="#map",
        routes=[("**/api/trail-photo*", local_only)],
    ) as (page, _tracker):
        pin = page.locator('[data-us-hike="philmont-baldy"]').first
        pin.dispatch_event("click")
        page.wait_for_selector(".trail-photo [data-add]:enabled")
        page.locator(".trail-photo input[type=file]").set_input_files(ctx.dist_dir / "images/baldy-camp.jpg")
        page.wait_for_selector(".trail-photo [data-remove]:visible")
        page.reload()
        pin.dispatch_event("click")
        page.wait_for_selector(".trail-photo [data-remove]:visible")
        page.locator('.trail-photo img[src^="data:image/jpeg"]').wait_for()
        page.click(".trail-photo [data-remove]")
        page.wait_for_selector(".trail-photo [data-remove]", state="hidden")
        assert calls and set(calls) == {"GET"}


def test_t1_f19_8_camp_pug(ctx: TestContext) -> None:
    dice = load_dist_json(ctx.dist_dir, "content/dice.json")
    story = next(entry["text"] for entry in dice["entries"] if entry["roll"] == 19)
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        requests = []
        page.on("request", lambda req: requests.append(req.url) if req.url.endswith("/pug.glb") else None)
        page.wait_for_function("window.__NIGHT_CAMP__.getPropScreenPosition('pug').visible")
        assert not requests
        position = page.evaluate("window.__NIGHT_CAMP__.getPropScreenPosition('pug')")
        page.touchscreen.tap(position["x"], position["y"])
        viewer = page.locator(".specimen-view canvas")
        viewer.wait_for()
        assert not page.locator(".secret-note,.secret-meta-row").count()
        assert story not in page.locator("#panel-body").inner_text()
        assert not page.locator(".secret-progress").count()
        viewer.press("ArrowRight")
        page.keyboard.press("Escape")
        page.keyboard.press("l")
        assert get_state(page)["daylight"]
        page.keyboard.press("p")
        viewer.wait_for()
        assert not page.locator(".secret-note,.secret-meta-row").count()
        assert story not in page.locator("#panel-body").inner_text()
        assert get_state(page)["discoveredIds"] == []
        assert len(requests) == 1


def test_t1_f19_14_seasons(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        page.tap("#menu-toggle")
        page.tap("#camp-radio")
        assert get_state(page)["seasonMode"] == "Auto"
        assert page.locator(".receiver").evaluate("el => el.scrollWidth <= el.clientWidth")
        page.tap("[data-weather=Rain]")
        for season in ("Autumn", "Winter", "Spring", "Summer"):
            button = page.locator(f"[data-season={season}]")
            button.tap()
            state = get_state(page)
            assert state["season"] == season and state["weather"] == "Rain"
            assert button.get_attribute("aria-pressed") == "true"
            assert f"season={season.lower()}" in page.url
        page.tap("[data-season=Auto]")
        assert "season=" not in page.url
        assert get_state(page)["seasonMode"] == "Auto"
        page.tap(".receiver [data-close]")
        page.tap("#btn-daylight")
        assert get_state(page)["daylight"] and get_state(page)["seasonMode"] == "Auto"


def test_t1_f19_7_daylight(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce",
    ) as (page, _tracker):
        assert not get_state(page)["daylight"]
        page.locator("#menu-toggle").tap()
        page.evaluate("window.__NIGHT_CAMP__.setFullUv(true)")
        wait_until(lambda: get_state(page)["discoveredIds"], message="UV discoveries")
        before = get_state(page)
        assert before["fullUvMode"]
        page.evaluate("window.__NIGHT_CAMP__.triggerShootingStar()")
        page.locator("#btn-daylight").tap()
        day = get_state(page)
        assert day["daylight"] and not day["uvActive"] and not day["fullUvMode"]
        assert day["activeShootingStars"] == 0 and not any(day["constellations"].values())
        assert all(egg["reveal"] == 0 for egg in day["easterEggs"].values())
        uv = page.locator('[data-dock-action="uv"]')
        assert page.locator("#star-chart").is_hidden() and uv.is_hidden()
        page.keyboard.press("u")
        assert not page.evaluate("window.__NIGHT_CAMP__.setFullUv(true)")
        assert not get_state(page)["uvActive"]
        page.evaluate("window.__NIGHT_CAMP__.openPanel('map', 'topo')")
        page.locator("[data-topo-stage]").wait_for()
        assert page.locator("[data-map-uv-toggle], .map-pin--uv").count() == 0
        page.locator("#panel-close").tap()
        page.keyboard.press("l")
        night = get_state(page)
        assert not night["daylight"] and page.locator("#star-chart").is_visible()
        assert night["discoveredIds"] == before["discoveredIds"]
        uv.tap()
        assert get_state(page)["uvActive"]


def test_t1_f19_16_field_camera(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        expand_menu=False, reduced_motion="reduce", url_hash="#map/hike/zion-canyon",
        init_scripts=["localStorage.setItem('hutsite.daylight', 'true')"],
        routes=[("**/api/trail-photo*", lambda route: route.fulfill(status=204))],
    ) as (page, _tracker):
        assert get_state(page)["daylight"]
        page.tap("[data-hike-sky]")
        page.locator("#star-chart[open]").wait_for()
        assert not get_state(page)["daylight"]
        assert page.evaluate("localStorage.getItem('hutsite.daylight')") == "true"
        assert "Zion National Park" in page.locator("#chart-observation").inner_text()
        page.tap("#chart-moon-night")
        assert page.locator("#compass-place").text_content() == "Zion National Park"
        assert page.locator("#chart-moon-look").is_enabled()
        assert float(page.locator("[data-fraction]").inner_text().split("%")[0]) >= 99
        page.tap("#chart-moon-look")
        camera = get_state(page)["camera"]
        assert camera["pitchDeg"] > 17
        page.keyboard.press("c")
        dialog = page.locator(".field-camera[open]")
        dialog.wait_for()
        assert page.locator("#top-nav").is_hidden()
        assert page.locator("#camp-dock").is_hidden()
        dialog.locator("[data-grid]").tap()
        dialog.locator('[data-zoom="3"]').tap()
        page.keyboard.press("c")
        proof = dialog.locator(".camera-proof canvas")
        proof.wait_for()
        assert camera["position"] == get_state(page)["camera"]["position"]
        framed = proof.evaluate("el => el.width")
        dialog.locator("[data-frame]").tap()
        assert 0 < proof.evaluate("el => el.width") < framed
        with page.expect_download() as download:
            dialog.locator("[data-save]").tap()
        assert download.value.suggested_filename.endswith("-night.jpg")
        jpg = download.value.path().read_bytes()
        assert jpg.startswith(bytes.fromhex("ffd8")) and jpg.endswith(bytes.fromhex("ffd9"))
        dialog.locator("[data-retake]").tap()
        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden")
        assert page.locator("#camp-camera").is_visible()
        assert camera["position"] == get_state(page)["camera"]["position"]


def test_t1_f19_17_trail_links(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        block_webgl=True, allow_console_errors=True, expand_menu=False,
        reduced_motion="reduce", url_hash="#map",
        routes=[("**/api/trail-photo*", lambda route: route.fulfill(status=204))],
    ) as (page, _tracker):
        field = page.locator("[data-atlas-search]")
        field.fill("Sangre de Cristo")
        field.press("ArrowDown")
        assert page.locator(":focus").get_attribute("data-atlas-result") == "philmont-baldy"
        page.keyboard.press("Enter")
        active = page.locator('[data-selected-hike="philmont-baldy"]')
        active.wait_for()
        assert page.url.endswith("#map/hike/philmont-baldy")
        active.locator("[data-atlas-back]").tap()
        assert field.input_value() == "Sangre de Cristo"
        field.press("Escape")
        assert page.locator("[data-us-atlas-stage]").is_visible()
        page.go_back()
        active.wait_for()
        page.reload()
        active.wait_for()
        page.go_back()
        page.locator(".atlas-key").wait_for()
        assert page.url.endswith("#map")


def test_t1_f19_18_bookmark(ctx: TestContext) -> None:
    with ctx.fresh_context(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
        block_webgl=True, allow_console_errors=True, expand_menu=False,
        reduced_motion="reduce", url_hash="#journal",
    ) as (page, _tracker):
        page.tap('[data-journal-page="1"]')
        saved = page.locator("[data-place]")
        saved.wait_for()
        panel = page.locator("#panel-body")
        page.evaluate("document.fonts.ready")
        panel.evaluate("el => el.scrollTop = (el.scrollHeight - el.clientHeight) * .45")
        y = panel.evaluate("el => el.scrollTop")
        assert y > 0
        saved.tap()
        assert saved.inner_text() == "Saved"
        page.reload()
        saved.wait_for()
        assert saved.inner_text().startswith("Resume")
        assert panel.evaluate("el => el.scrollTop") == 0
        page.evaluate("document.fonts.ready")
        saved.tap()
        wait_until(lambda: abs(panel.evaluate("el => el.scrollTop") - y) < 5, message="Bookmark position")
        page.tap("[data-clear-place]")
        assert saved.inner_text() == "Save place"


def test_t1_f19_19_compass_site(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 970, "height": 680}, reduced_motion="reduce") as (page, _tracker):
        label = page.locator(".camp-bearing .camp-place")
        heading = page.locator("#heading").inner_text()
        page.click("#star-chart summary")
        assert label.is_visible() and label.inner_text() == "Baldy Mountain, NM"
        assert "below horizon" in page.locator("#chart-moon [data-horizon]").inner_text()
        assert page.locator("#chart-moon-look").is_disabled()

        city = page.locator("#chart-city")
        city.fill("Tokyo")
        assert label.inner_text() == "Baldy Mountain, NM"
        city.press("Enter")
        assert label.inner_text() == "Tokyo, Japan"
        page.click("#chart-moon-night")
        assert label.inner_text() == "Tokyo, Japan"
        assert page.locator("#heading").inner_text() == heading

        page.fill('[name="latitude"]', "-12.34")
        page.fill('[name="longitude"]', "25.67")
        page.click('#chart-form button[type="submit"]')
        assert label.inner_text() == "12.34°S 25.67°E"
        assert page.locator("#chart-observation").inner_text().startswith(label.inner_text())

        page.context.grant_permissions(["geolocation"])
        page.context.set_geolocation({"latitude": 47.61, "longitude": -122.33})
        page.click("#chart-geolocate")
        wait_until(lambda: label.inner_text() == "Seattle, WA", message="Compass geolocation")
        page.keyboard.press("Escape")
        assert label.is_visible() and label.inner_text() == "Seattle, WA"


def test_t1_f19_5_webgl_disabled_fallback_keeps_all_content_reachable(ctx: TestContext) -> None:
    with ctx.fresh_context(block_webgl=True, allow_console_errors=True) as (page, _tracker):
        st = get_state(page)
        assert st["webglAvailable"] is False
        assert page.locator(DOM["webgl_fallback"]).is_visible(), "#webgl-fallback must be visible when WebGL is disabled"
        for nav_sel, panel_id in (
            (DOM["nav_journal"], "journal"),
            (DOM["nav_resume"], "resume"),
            (DOM["nav_personal"], "personal"),
            (DOM["nav_map"], "map"),
        ):
            if panel_id == "resume":
                page.locator(DOM["nav_journal"]).click()
            page.locator(nav_sel).click()
            wait_panel_open(page, expected_panel=panel_id, timeout=4.5, min_text=50)
            page.locator(DOM["panel_close"]).click()
            wait_panel_closed(page, timeout=4.0)


# ===========================================================================
# F20 — Data-Driven Content Engine & Image Support (5 tests)
# ===========================================================================


def test_t1_f20_1_all_content_jsons_http_200_and_valid_schema(ctx: TestContext) -> None:
    required_keys: dict[str, tuple[str, ...]] = {
        "content/site.json": ("title", "bioParagraphs", "interests", "gallery", "links"),
        "content/resume.json": ("headline", "summary", "experience", "skills", "education"),
        "content/projects.json": ("mapTitle", "pins"),
        "content/dice.json": ("entries",),
        "content/secrets.json": ("constellations", "woodsSecrets"),
        "content/writings/index.json": ("posts",),
    }
    for rel, keys in required_keys.items():
        data = fetch_json(ctx.base_url, rel)
        for k in keys:
            assert k in data, f"{rel} missing contracted key '{k}'"


def test_t1_f20_2_writings_index_matches_md_files_newest_first(ctx: TestContext) -> None:
    writings_dir = ctx.dist_dir / "content" / "writings"
    md_stems = {p.stem for p in writings_dir.glob("*.md")}
    assert len(md_stems) >= 3, f"Expected >=3 markdown writings in {writings_dir}, got {md_stems}"
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    posts = idx["posts"]
    indexed_slugs = [p["slug"] for p in posts]
    for stem in md_stems:
        assert stem in indexed_slugs, f"Markdown file '{stem}.md' missing from writings/index.json"
    dates = [str(p["date"]) for p in posts]
    assert dates == sorted(dates, reverse=True), f"writings/index.json is not sorted newest-first: {dates!r}"


def test_t1_f20_3_all_referenced_images_resolve_http_200(ctx: TestContext) -> None:
    refs = collect_referenced_images(ctx.dist_dir)
    assert len(refs) >= 3, f"Expected >=3 referenced images across content, got {refs!r}"
    for ref in refs:
        url = ctx.resolve_url(ref)
        status, _headers, body = http_get(url)
        assert status == 200 and len(body) > 50, f"Image {url} failed: HTTP {status}, {len(body)} bytes"


def test_t1_f20_4_sync_writings_script_indexes_new_post_in_temp_dir(ctx: TestContext) -> None:
    script_src = ctx.project_root / "scripts" / "sync-writings.mjs"
    writings_src = ctx.project_root / "public" / "content" / "writings"
    assert script_src.is_file(), f"Missing {script_src}"
    assert writings_src.is_dir(), f"Missing {writings_src}"

    orig_index_bytes = (writings_src / "index.json").read_bytes()
    orig_posts = json.loads(orig_index_bytes.decode("utf-8"))["posts"]

    with tempfile.TemporaryDirectory(prefix="night_camp_t1_f20_sync_") as tmp:
        tmp_root = Path(tmp)
        (tmp_root / "scripts").mkdir(parents=True)
        shutil.copy2(script_src, tmp_root / "scripts" / "sync-writings.mjs")
        shutil.copytree(writings_src, tmp_root / "public" / "content" / "writings")

        probe_md = tmp_root / "public" / "content" / "writings" / "e2e-probe.md"
        probe_md.write_text(
            "---\n"
            'title: "E2E Probe Entry"\n'
            'date: "2099-01-15"\n'
            'category: "Field Notes"\n'
            'readTime: "2 min read"\n'
            'coverImage: ""\n'
            'excerpt: "Temporary isolated sync test."\n'
            "---\n\n"
            "# E2E Probe\n\nBody text for isolated sync-writings verification.\n",
            encoding="utf-8",
        )

        proc = subprocess.run(
            ["node", "scripts/sync-writings.mjs"],
            cwd=str(tmp_root),
            capture_output=True,
            text=True,
            timeout=15,
        )
        assert proc.returncode == 0, f"sync-writings.mjs failed ({proc.returncode}): {proc.stderr}\n{proc.stdout}"
        new_idx = json.loads((tmp_root / "public" / "content" / "writings" / "index.json").read_text(encoding="utf-8"))
        new_posts = new_idx["posts"]
        assert len(new_posts) == len(orig_posts) + 1
        assert new_posts[0]["slug"] == "e2e-probe", f"Expected newest post first, got {new_posts[0]!r}"
        orig_slugs = {p["slug"] for p in orig_posts}
        assert orig_slugs.issubset({p["slug"] for p in new_posts})

    assert (writings_src / "index.json").read_bytes() == orig_index_bytes, "Real repo index.json was mutated!"


def test_t1_f20_5_fallback_data_boots_when_json_fetches_aborted(ctx: TestContext) -> None:
    def _abort_json(route: Any) -> None:
        route.abort("failed")

    with ctx.fresh_context(
        routes=[("**/content/**/*.json", _abort_json)],
        allow_console_errors=True,
    ) as (page, _tracker):
        assert get_state(page)["ready"] is True
        for nav_sel, panel_id in (
            (DOM["nav_resume"], "resume"),
            (DOM["nav_personal"], "personal"),
            (DOM["nav_journal"], "journal"),
            (DOM["nav_map"], "map"),
            (DOM["nav_dice"], "dice"),
        ):
            if panel_id == "resume":
                page.locator(DOM["nav_journal"]).click()
            page.locator(nav_sel).click()
            wait_panel_open(page, expected_panel=panel_id, timeout=4.5, min_text=40)
            page.locator(DOM["panel_close"]).click()
            wait_panel_closed(page, timeout=4.0)


# ===========================================================================
# F21 — Owner Customization, Image Upload & Domain Guide (5 tests)
# ===========================================================================


def test_t1_f21_1_guide_and_readme_exist_and_substantive(ctx: TestContext) -> None:
    guide_p = ctx.project_root / "CUSTOMIZATION_GUIDE.md"
    readme_p = ctx.project_root / "README.md"
    assert guide_p.is_file(), f"Missing {guide_p}"
    assert readme_p.is_file(), f"Missing {readme_p}"
    guide = guide_p.read_text(encoding="utf-8")
    readme = readme_p.read_text(encoding="utf-8")
    assert len(guide) >= 2500, f"CUSTOMIZATION_GUIDE.md too brief: {len(guide)} chars"
    assert len(readme) >= 500, f"README.md too brief: {len(readme)} chars"
    assert guide.count("\n## ") >= 4, "CUSTOMIZATION_GUIDE.md should have multiple structured sections"


def test_t1_f21_2_guide_referenced_repo_paths_exist(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    paths = extract_guide_repo_paths(guide)
    assert len(paths) >= 6, f"Expected >=6 concrete repo paths in CUSTOMIZATION_GUIDE.md, found {paths!r}"
    missing = [rel for rel in paths if not (ctx.project_root / rel.rstrip("/")).exists()]
    assert not missing, f"CUSTOMIZATION_GUIDE.md references non-existent repo paths: {missing!r}"


def test_t1_f21_3_guide_documents_text_bio_and_resume_edits(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    assert "site.json" in guide and "resume.json" in guide
    assert re.search(r"(?i)(bio|about|personal)", guide)
    assert re.search(r"(?i)(experience|skills|resume)", guide)


def test_t1_f21_4_guide_documents_writings_images_and_sync(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    assert "public/content/writings" in guide
    assert "---" in guide
    assert "sync-writings" in guide or "npm run sync" in guide
    assert "public/images" in guide


def test_t1_f21_5_guide_documents_local_preview_and_domain_budget(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    assert re.search(r"npm run (dev|preview)", guide), "Guide missing local preview command"
    assert re.search(r"(?i)(domain|registrar|cloudflare|github pages|netlify|vercel)", guide), (
        "Guide missing domain/hosting deployment guidance"
    )
    assert re.search(r"(?i)(\$50|\$100|5\+? ?year|5 years|10/yr|12/yr)", guide), (
        "Guide missing $50-$100 / 5+ year domain budget guidance"
    )


# ===========================================================================
# F22 — Anti-Cringe Tone Compliance (5 tests)
# ===========================================================================


def test_t1_f22_1_zero_banned_phrases_in_public_content(ctx: TestContext) -> None:
    files = collect_text_files(ctx.project_root / "public" / "content") + collect_text_files(ctx.dist_dir / "content")
    assert len(files) >= 6, f"Expected content files to scan, found {len(files)}"
    violations = scan_files_for_patterns(files)
    assert violations == [], f"Banned anti-cringe phrases found in content:\n" + "\n".join(violations)


def test_t1_f22_2_zero_banned_phrases_in_src_and_index(ctx: TestContext) -> None:
    files = collect_text_files(ctx.project_root / "src")
    idx_html = ctx.project_root / "index.html"
    if idx_html.is_file():
        files.append(idx_html)
    assert len(files) >= 5, f"Expected src files to scan, found {len(files)}"
    violations = scan_files_for_patterns(files)
    assert violations == [], f"Banned anti-cringe phrases found in src/index.html:\n" + "\n".join(violations)


def test_t1_f22_3_zero_banned_phrases_in_live_rendered_dom(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    all_hits: list[str] = []

    chrome_text = (page.locator(DOM["top_nav"]).inner_text() or "") + "\n" + (page.locator(DOM["whisper_bar"]).inner_text() or "")
    all_hits.extend(f"[chrome] {h}" for h in find_cringe_matches(chrome_text))

    for nav_sel, panel_id, is_res in (
        (DOM["nav_personal"], "personal", False),
        (DOM["nav_resume"], "resume", True),
        (DOM["nav_dice"], "dice", False),
    ):
        if panel_id == "resume":
            page.locator(DOM["nav_journal"]).click()
        page.locator(nav_sel).click()
        wait_panel_open(page, expected_panel=panel_id, timeout=4.5)
        txt = page.locator(DOM["panel_body"]).inner_text()
        all_hits.extend(f"[{panel_id}] {h}" for h in find_cringe_matches(txt, is_resume=is_res))
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

    # Writings index + every essay
    page.locator(DOM["nav_journal"]).click()
    wait_panel_open(page, expected_panel="journal", timeout=4.5)
    all_hits.extend(f"[writings-index] {h}" for h in find_cringe_matches(page.locator(DOM["panel_body"]).inner_text()))
    for post in idx["posts"]:
        page.evaluate("slug => window.__NIGHT_CAMP__.openPanel('writings', slug)", post["slug"])
        wait_until(lambda s=post["slug"]: get_state(page).get("activeWritingSlug") == s, timeout=4.5, message=f"open {post['slug']}")
        txt = page.locator(DOM["panel_body"]).inner_text()
        all_hits.extend(f"[essay:{post['slug']}] {h}" for h in find_cringe_matches(txt))
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)

    # Topo Map + normal pins
    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    all_hits.extend(f"[map] {h}" for h in find_cringe_matches(page.locator(DOM["panel_body"]).inner_text()))
    for pin in [p for p in projects["pins"] if not p.get("uvOnly")]:
        click_map_pin(page, pin)
        all_hits.extend(f"[map:{pin['id']}] {h}" for h in find_cringe_matches(page.locator(DOM["panel_body"]).inner_text()))
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)

    assert all_hits == [], "Banned anti-cringe phrases found in live rendered DOM:\n" + "\n".join(all_hits)


def test_t1_f22_4_zero_uv_swap_facade_mechanic(ctx: TestContext) -> None:
    page = ctx.page
    dom_count = page.locator(".uv-swap").count()
    assert dom_count == 0, f"Found {dom_count} forbidden .uv-swap elements in live DOM"
    files = (
        collect_text_files(ctx.project_root / "src")
        + collect_text_files(ctx.dist_dir, extensions=(".html", ".css", ".js", ".json"))
    )
    idx_html = ctx.project_root / "index.html"
    if idx_html.is_file():
        files.append(idx_html)
    uv_swap_pat = [("uv-swap", r"uv-swap")]
    violations = scan_files_for_patterns(files, patterns=uv_swap_pat)
    assert violations == [], "Forbidden uv-swap facade references found:\n" + "\n".join(violations)


def test_t1_f22_5_legacy_v1_files_deleted(ctx: TestContext) -> None:
    remaining = [fname for fname in LEGACY_V1_ROOT_FILES if (ctx.project_root / fname).exists()]
    assert remaining == [], f"Legacy v1 root files must be removed: {remaining!r}"


# ===========================================================================
# Registry (Exactly 110 Tier 1 Tests: 5 per Feature x F1–F22)
# ===========================================================================


def get_tests() -> list[TestCase]:
    return [
        # F1
        TestCase("T1_F01_1", 1, ("F1",), "Campfire canvas non-blank & WebGL active", test_t1_f01_1_campfire_canvas_non_blank, "desktop"),
        TestCase("T1_F01_2", 1, ("F1",), "Campfire renders warm center firelight pixels", test_t1_f01_2_campfire_warm_center_pixels, "desktop"),
        TestCase("T1_F01_3", 1, ("F1",), "Clicking 3D campfire cycles steady->stoked->smolder", test_t1_f01_3_click_3d_campfire_cycles_states, "desktop"),
        TestCase("T1_F01_4", 1, ("F1",), "Pressing F hotkey cycles campfire states", test_t1_f01_4_hotkey_f_cycles_campfire, "desktop"),
        TestCase("T1_F01_5", 1, ("F1",), "cycleFire() wraps back to steady & updates whisper", test_t1_f01_5_cycle_fire_wraps_and_updates_whisper, "desktop"),
        # F2
        TestCase("T1_F02_1", 1, ("F2",), "WebGL2 context active & fallback hidden", test_t1_f02_1_webgl2_context_active, "desktop"),
        TestCase("T1_F02_2", 1, ("F2",), "Draw call budget strictly under 65", test_t1_f02_2_draw_call_budget_under_65, "desktop"),
        TestCase("T1_F02_3", 1, ("F2",), "Non-zero 3D scene geometry triangles (>=500)", test_t1_f02_3_nonzero_geometry_triangles, "desktop"),
        TestCase("T1_F02_4", 1, ("F2",), "360° yaw sweep renders distinct non-blank quadrants", test_t1_f02_4_360_yaw_sweep_renders_all_quadrants, "desktop"),
        TestCase("T1_F02_5", 1, ("F2",), "Night sky and campfire clearing horizon distinct", test_t1_f02_5_sky_and_clearing_horizon_distinct, "desktop"),
        # F3
        TestCase("T1_F03_1", 1, ("F3",), "Horizontal desktop mouse drag changes yawDeg", test_t1_f03_1_horizontal_mouse_drag_changes_yaw, "desktop"),
        TestCase("T1_F03_2", 1, ("F3",), "Vertical desktop mouse drag changes pitchDeg", test_t1_f03_2_vertical_mouse_drag_changes_pitch, "desktop"),
        TestCase("T1_F03_3", 1, ("F3",), "Mouse wheel zoom changes field of view in place", test_t1_f03_3_wheel_zoom_keeps_viewpoint, "desktop"),
        TestCase("T1_F03_4", 1, ("F3",), "#nav-home resets camera back to default view", test_t1_f03_4_nav_home_resets_camera_view, "desktop"),
        TestCase("T1_F03_5", 1, ("F3",), "setCameraAngles deterministically updates camera", test_t1_f03_5_set_camera_angles_deterministic, "desktop"),
        # F4
        TestCase("T1_F04_1", 1, ("F4",), "Mobile 390x844 viewport loads cleanly with WebGL", test_t1_f04_1_mobile_390x844_loads_cleanly, "fresh"),
        TestCase("T1_F04_2", 1, ("F4",), "Canvas enforces CSS touch-action: none on mobile", test_t1_f04_2_canvas_touch_action_none, "mobile_touch"),
        TestCase("T1_F04_3", 1, ("F4",), "Mobile quick-access #mobile-dock is visible", test_t1_f04_3_mobile_dock_visible, "mobile_touch"),
        TestCase("T1_F04_4", 1, ("F4",), "Single-finger CDP touch drag pans camera", test_t1_f04_4_touch_drag_pans_camera, "mobile_touch"),
        TestCase("T1_F04_5", 1, ("F4",), "Tapping mobile dock button opens content panel", test_t1_f04_5_mobile_dock_button_opens_panel, "mobile_touch"),
        # F5
        TestCase("T1_F05_1", 1, ("F5",), "focusProp('tent') glides camera to tent preset", test_t1_f05_1_focus_prop_tent_glides_camera, "desktop"),
        TestCase("T1_F05_2", 1, ("F5",), "focusProp('journal') glides camera to journal preset", test_t1_f05_2_focus_prop_journal_glides_camera, "desktop"),
        TestCase("T1_F05_3", 1, ("F5",), "focusProp('map') glides camera to topo map preset", test_t1_f05_3_focus_prop_map_glides_camera, "desktop"),
        TestCase("T1_F05_4", 1, ("F5",), "focusProp('dice') glides camera to dice tray preset", test_t1_f05_4_focus_prop_dice_glides_camera, "desktop"),
        TestCase("T1_F05_5", 1, ("F5",), "Closing panel + resetCamera returns to free mode", test_t1_f05_5_close_and_reset_returns_free_mode, "desktop"),
        # F6
        TestCase("T1_F06_1", 1, ("F6",), "3D Tent projects inside clickable viewport bounds", test_t1_f06_1_tent_screen_projection_valid, "desktop"),
        TestCase("T1_F06_2", 1, ("F6",), "Clicking 3D Tent opens Personal Stuff panel", test_t1_f06_2_click_3d_tent_opens_personal_panel, "desktop"),
        TestCase("T1_F06_3", 1, ("F6",), "Clicking #nav-personal opens Personal Stuff panel", test_t1_f06_3_nav_personal_opens_personal_panel, "desktop"),
        TestCase("T1_F06_4", 1, ("F6",), "Personal panel renders bio & interests from site.json", test_t1_f06_4_personal_panel_displays_bio_and_interests, "desktop"),
        TestCase("T1_F06_5", 1, ("F6",), "Personal panel renders loaded gallery images & links", test_t1_f06_5_personal_panel_gallery_images_and_links, "desktop"),
        # F7
        TestCase("T1_F07_1", 1, ("F7",), "3D Journal on cedar log projects inside viewport", test_t1_f07_1_journal_screen_projection_valid, "desktop"),
        TestCase("T1_F07_2", 1, ("F7",), "3D Journal opens contents with a work history link", test_t1_f07_2_click_3d_journal_opens_resume, "desktop"),
        TestCase("T1_F07_3", 1, ("F7",), "Journal work history opens Resume panel", test_t1_f07_3_nav_resume_opens_resume, "desktop"),
        TestCase("T1_F07_4", 1, ("F7",), "Resume renders headline, summary, experience, skills, education", test_t1_f07_4_resume_renders_all_contracted_sections, "desktop"),
        TestCase("T1_F07_5", 1, ("F7",), "Resume Print/PDF button present & @media print hides chrome", test_t1_f07_5_resume_print_button_and_media_print_hides_chrome, "fresh"),
        # F8
        TestCase("T1_F08_1", 1, ("F8",), "#nav-journal is prominently visible in #top-nav", test_t1_f08_1_nav_writings_prominent_in_top_nav, "desktop"),
        TestCase("T1_F08_2", 1, ("F8",), "Clicking #nav-journal opens the contents", test_t1_f08_2_click_nav_writings_opens_panel, "desktop"),
        TestCase("T1_F08_3", 1, ("F8",), "Writings index lists >=3 essays from writings/index.json", test_t1_f08_3_writings_index_lists_all_posts, "desktop"),
        TestCase("T1_F08_4", 1, ("F8",), "Opening an essay renders formatted Markdown HTML & images", test_t1_f08_4_open_essay_renders_formatted_markdown, "desktop"),
        TestCase("T1_F08_5", 1, ("F8",), "Writings category filter & bookshelf render cleanly", test_t1_f08_5_category_filter_and_bookshelf, "desktop"),
        # F9
        TestCase("T1_F09_1", 1, ("F9",), "3D d20 in leather tray projects inside viewport", test_t1_f09_1_dice_screen_projection_valid, "desktop"),
        TestCase("T1_F09_2", 1, ("F9",), "Clicking 3D d20 opens Dice panel", test_t1_f09_2_click_3d_dice_opens_panel_or_rolls, "desktop"),
        TestCase("T1_F09_3", 1, ("F9",), "rollD20() updates lastRoll to integer 1..20", test_t1_f09_3_roll_d20_updates_last_roll, "desktop"),
        TestCase("T1_F09_4", 1, ("F9",), "Roll displays grounded oracle text & appends rollHistory", test_t1_f09_4_roll_displays_oracle_and_appends_history, "desktop"),
        TestCase("T1_F09_5", 1, ("F9",), "Pressing R hotkey triggers a D20 roll", test_t1_f09_5_hotkey_r_triggers_d20_roll, "desktop"),
        TestCase("T1_F09_6", 1, ("F9", "F10"), "Switch editions without losing a pin and reread a D20 note", test_t1_f09_6_edition_and_roll_recall, "fresh"),
        TestCase("T1_F09_7", 1, ("F9", "F10"), "Keep panel bounds and controls fixed when changing editions", test_t1_f09_7_edition_frame, "fresh"),
        # F10
        TestCase("T1_F10_1", 1, ("F10",), "3D Topo Map on boulder projects inside viewport", test_t1_f10_1_map_screen_projection_valid, "desktop"),
        TestCase("T1_F10_2", 1, ("F10",), "Clicking 3D Topo Map opens Map panel", test_t1_f10_2_click_3d_map_opens_map_panel, "desktop"),
        TestCase("T1_F10_3", 1, ("F10",), "Topo Map panel renders contour SVG and >=3 pins", test_t1_f10_3_nav_map_renders_contours_and_pins, "desktop"),
        TestCase("T1_F10_4", 1, ("F10",), "Clicking project pin renders details, tags & loaded image", test_t1_f10_4_click_project_pin_shows_details_and_image, "desktop"),
        TestCase("T1_F10_5", 1, ("F10",), "Topo Map category filter filters pins accurately", test_t1_f10_5_map_category_filter_works, "desktop"),
        # F11
        TestCase("T1_F11_1", 1, ("F11",), "3D UV Flashlight on cedar log projects inside viewport", test_t1_f11_1_flashlight_screen_projection_valid, "desktop"),
        TestCase("T1_F11_2", 1, ("F11",), "Clicking 3D UV Flashlight picks it up (uvActive=true)", test_t1_f11_2_click_3d_flashlight_picks_it_up, "desktop"),
        TestCase("T1_F11_3", 1, ("F11",), "#btn-uv toggles uvActive & aria-pressed in lockstep", test_t1_f11_3_btn_uv_toggles_state_and_aria, "desktop"),
        TestCase("T1_F11_4", 1, ("F11",), "Pressing U hotkey toggles UV flashlight", test_t1_f11_4_hotkey_u_toggles_uv, "desktop"),
        TestCase("T1_F11_5", 1, ("F11",), "aimUv(ndcX, ndcY) visibly renders & shifts UV beam", test_t1_f11_5_aim_uv_shifts_beam_cleanly, "desktop"),
        # F12
        TestCase("T1_F12_1", 1, ("F12",), "Normal mode renders stars while constellations stay hidden", test_t1_f12_1_normal_mode_stars_visible_constellations_unrevealed, "desktop"),
        TestCase("T1_F12_2", 1, ("F12",), "Aiming UV beam at sky target reveals constellation", test_t1_f12_2_uv_beam_reveals_constellation, "desktop"),
        TestCase("T1_F12_3", 1, ("F12",), "All 5 constellations from secrets.json present in state", test_t1_f12_3_all_five_constellations_in_state, "desktop"),
        TestCase("T1_F12_4", 1, ("F12",), "Constellation sky targets expose valid above-horizon angles", test_t1_f12_4_constellation_targets_expose_valid_angles, "desktop"),
        TestCase("T1_F12_5", 1, ("F12",), "Visual canvas pixel diff confirms UV constellation glow", test_t1_f12_5_visual_canvas_diff_uv_constellation_vs_normal, "desktop"),
        # F13
        TestCase("T1_F13_1", 1, ("F13",), "triggerShootingStar() spawns active meteor count >= 1", test_t1_f13_1_trigger_shooting_star_spawns_meteor, "desktop"),
        TestCase("T1_F13_2", 1, ("F13",), "Shooting star completes & cleans up back to 0", test_t1_f13_2_shooting_star_completes_and_cleans_up, "desktop"),
        TestCase("T1_F13_3", 1, ("F13",), "Shooting star renders cleanly in normal mode", test_t1_f13_3_shooting_star_in_normal_mode, "desktop"),
        TestCase("T1_F13_4", 1, ("F13",), "Shooting star renders cleanly in UV mode", test_t1_f13_4_shooting_star_in_uv_mode, "desktop"),
        TestCase("T1_F13_5", 1, ("F13",), "Runtime state stays finite & within draw budget during meteor", test_t1_f13_5_state_remains_valid_during_flight, "desktop"),
        # F14
        TestCase("T1_F14_1", 1, ("F14",), "All woods eye pairs hidden in normal mode", test_t1_f14_1_eyes_hidden_in_normal_mode, "desktop"),
        TestCase("T1_F14_2", 1, ("F14",), "Aiming UV beam at treeline reveals blinking woods eyes", test_t1_f14_2_uv_beam_reveals_woods_eyes, "desktop"),
        TestCase("T1_F14_3", 1, ("F14",), "getEasterEggScreenPosition returns valid coords for eyes", test_t1_f14_3_eyes_target_positions_valid, "desktop"),
        TestCase("T1_F14_4", 1, ("F14",), "Multiple distinct eye pairs placed around treeline sectors", test_t1_f14_4_multiple_distinct_eye_pairs_around_treeline, "static"),
        TestCase("T1_F14_5", 1, ("F14",), "Full UV mode reveals all treeline eye pairs simultaneously", test_t1_f14_5_full_uv_reveals_all_eyes, "desktop"),
        # F15
        TestCase("T1_F15_1", 1, ("F15",), "Dark Angels easter egg exists & is hidden in normal mode", test_t1_f15_1_dark_angels_exists_and_hidden_normal, "desktop", hard_reset=True),
        TestCase("T1_F15_2", 1, ("F15",), "Adeptus Custodes easter egg exists & is hidden in normal mode", test_t1_f15_2_custodes_exists_and_hidden_normal, "desktop", hard_reset=True),
        TestCase("T1_F15_3", 1, ("F15",), "UV beam reveals Dark Angels, records discovery & whisper", test_t1_f15_3_uv_reveals_dark_angels_and_whisper, "desktop", hard_reset=True),
        TestCase("T1_F15_4", 1, ("F15",), "UV beam reveals Custodes, records discovery & whisper", test_t1_f15_4_uv_reveals_custodes_and_whisper, "desktop", hard_reset=True),
        TestCase("T1_F15_5", 1, ("F15",), "Inspecting revealed Warhammer egg shows non-cringe field note", test_t1_f15_5_revealed_warhammer_field_note_inspection, "desktop"),
        # F16
        TestCase("T1_F16_1", 1, ("F16",), "secrets.json covers constellations, eyes, foxfire & Warhammer", test_t1_f16_1_secrets_registry_covers_all_categories, "static"),
        TestCase("T1_F16_2", 1, ("F16",), "UV beam reveals foxfire mushrooms at tree roots", test_t1_f16_2_uv_reveals_foxfire_mushrooms, "desktop"),
        TestCase("T1_F16_3", 1, ("F16",), "projects.json includes UV-only secret trail/pin data", test_t1_f16_3_topo_map_has_uv_trail_data, "static"),
        TestCase("T1_F16_4", 1, ("F16",), "Normal mode keeps foxfire & UV overlays hidden", test_t1_f16_4_normal_mode_keeps_uv_details_hidden, "desktop"),
        TestCase("T1_F16_5", 1, ("F16",), "discoveredIds tracks discoveries uniquely across categories", test_t1_f16_5_discovered_ids_tracks_across_categories, "desktop", hard_reset=True),
        # F17
        TestCase("T1_F17_1", 1, ("F17",), "Web Audio starts muted by default with aria-pressed=false", test_t1_f17_1_audio_muted_by_default, "desktop"),
        TestCase("T1_F17_2", 1, ("F17",), "Clicking #btn-audio enables audio & aria-pressed=true", test_t1_f17_2_click_btn_audio_enables, "desktop"),
        TestCase("T1_F17_3", 1, ("F17",), "Clicking #btn-audio again mutes cleanly", test_t1_f17_3_click_btn_audio_mutes_cleanly, "desktop"),
        TestCase("T1_F17_4", 1, ("F17",), "Stoking campfire while audio enabled runs error-free", test_t1_f17_4_stoke_fire_with_audio_enabled, "desktop"),
        TestCase("T1_F17_5", 1, ("F17",), "UV flashlight & D20 foley while audio enabled run error-free", test_t1_f17_5_uv_and_d20_foley_with_audio_enabled, "desktop"),
        # F18
        TestCase("T1_F18_1", 1, ("F18",), "#btn-quality visible & matches current quality mode", test_t1_f18_1_btn_quality_visible_with_valid_mode, "desktop"),
        TestCase("T1_F18_2", 1, ("F18",), "Clicking #btn-quality cycles auto, high, eco cleanly", test_t1_f18_2_click_btn_quality_cycles_all_three_modes, "desktop"),
        TestCase("T1_F18_3", 1, ("F18",), "Eco quality keeps drawCalls < 65 & renders non-blank", test_t1_f18_3_eco_mode_draw_calls_and_non_blank, "desktop"),
        TestCase("T1_F18_4", 1, ("F18",), "High quality enforces DPR cap <= 2 on 3x display", test_t1_f18_4_high_mode_dpr_cap_and_non_blank, "fresh"),
        TestCase("T1_F18_5", 1, ("F18",), "getStats() exposes complete valid rendering metrics", test_t1_f18_5_stats_schema_complete_and_valid, "desktop"),
        # F19
        TestCase("T1_F19_1", 1, ("F19",), "#top-nav uses semantic landmarks & accessible controls", test_t1_f19_1_top_nav_semantic_landmarks_and_controls, "desktop"),
        TestCase("T1_F19_2", 1, ("F19",), "#panel-overlay exposes role=dialog & aria-modal=true", test_t1_f19_2_panel_overlay_aria_dialog_contract, "desktop"),
        TestCase("T1_F19_3", 1, ("F19",), "Esc closes open modal & restores focus outside dialog", test_t1_f19_3_esc_closes_modal_and_restores_focus, "desktop"),
        TestCase("T1_F19_4", 1, ("F19",), "Keyboard Arrow keys rotate camera when no modal is open", test_t1_f19_4_keyboard_arrows_wasd_rotate_camera, "desktop"),
        TestCase("T1_F19_5", 1, ("F19",), "WebGL-disabled fallback keeps all content panels reachable", test_t1_f19_5_webgl_disabled_fallback_keeps_all_content_reachable, "fresh", expect_errors=True),
        TestCase("T1_F19_6", 1, ("F19", "F12"), "Quiet camp menu, UV captions and observer changes", test_t1_f19_6_quiet_camp_and_sky_labels, "fresh"),
        TestCase("T1_F19_9", 1, ("F19",), "Tune camp radio, change weather and visit the bookshelf", test_t1_f19_9_camp_gear, "fresh"),
        TestCase("T1_F19_10", 1, ("F19",), "Keep a hike photo local across reloads", test_t1_f19_10_hike_photo, "fresh"),
        TestCase("T1_F19_11", 1, ("F19",), "Match a guitar tune and strum all six strings", test_t1_f19_11_play_guitar, "fresh"),
        TestCase("T1_F19_12", 1, ("F19",), "Play back a custom tune by touch and retain the radio station", test_t1_f19_12_guitar_by_touch, "fresh"),
        TestCase("T1_F19_13", 1, ("F19",), "Plot guitar chords by touch, undo a bar and stop on tab change", test_t1_f19_13_guitar_studio, "fresh"),
        TestCase("T1_F19_15", 1, ("F19",), "Play grand piano chords, sustain and export a Studio loop", test_t1_f19_15_grand_piano, "fresh"),
        TestCase("T1_F19_16", 1, ("F19", "F12"), "Find a moonlit sky and export a photo at 3× by touch", test_t1_f19_16_field_camera, "fresh"),
        TestCase("T1_F19_17", 1, ("F19",), "Search by region and navigate back to a selected hike", test_t1_f19_17_trail_links, "fresh", expect_errors=True),
        TestCase("T1_F19_18", 1, ("F19",), "Save, reload, resume and clear a journal bookmark", test_t1_f19_18_bookmark, "fresh", expect_errors=True),
        TestCase("T1_F19_19", 1, ("F19", "F12"), "Keep the compass in sync with the selected observing site", test_t1_f19_19_compass_site, "fresh"),
        TestCase("T1_F19_8", 1, ("F19",), "Inspect the camp pug by touch and keyboard in both lights", test_t1_f19_8_camp_pug, "fresh"),
        TestCase("T1_F19_14", 1, ("F19",), "Change seasons on touch without resetting manual weather", test_t1_f19_14_seasons, "fresh"),
        TestCase("T1_F19_7", 1, ("F19", "F12"), "Daylight hides UV and preserves night discoveries", test_t1_f19_7_daylight, "fresh"),
        # F20
        TestCase("T1_F20_1", 1, ("F20",), "All 6 dist/content JSONs return HTTP 200 & valid schema", test_t1_f20_1_all_content_jsons_http_200_and_valid_schema, "static"),
        TestCase("T1_F20_2", 1, ("F20",), "writings/index.json matches .md files newest-first", test_t1_f20_2_writings_index_matches_md_files_newest_first, "static"),
        TestCase("T1_F20_3", 1, ("F20",), "All referenced gallery/project/writing images return HTTP 200", test_t1_f20_3_all_referenced_images_resolve_http_200, "static"),
        TestCase("T1_F20_4", 1, ("F20",), "sync-writings.mjs indexes new .md post in isolated temp dir", test_t1_f20_4_sync_writings_script_indexes_new_post_in_temp_dir, "static"),
        TestCase("T1_F20_5", 1, ("F20",), "Embedded fallbackData boots cleanly when JSON fetches abort", test_t1_f20_5_fallback_data_boots_when_json_fetches_aborted, "fresh", expect_errors=True),
        # F21
        TestCase("T1_F21_1", 1, ("F21",), "CUSTOMIZATION_GUIDE.md & README.md exist and are substantive", test_t1_f21_1_guide_and_readme_exist_and_substantive, "static"),
        TestCase("T1_F21_2", 1, ("F21",), "Every repo path referenced in CUSTOMIZATION_GUIDE.md exists", test_t1_f21_2_guide_referenced_repo_paths_exist, "static"),
        TestCase("T1_F21_3", 1, ("F21",), "Guide documents editing text, bio & resume JSONs", test_t1_f21_3_guide_documents_text_bio_and_resume_edits, "static"),
        TestCase("T1_F21_4", 1, ("F21",), "Guide documents writings, images & sync-writings workflow", test_t1_f21_4_guide_documents_writings_images_and_sync, "static"),
        TestCase("T1_F21_5", 1, ("F21",), "Guide covers local preview & $50-$100 / 5+ yr domain hosting", test_t1_f21_5_guide_documents_local_preview_and_domain_budget, "static"),
        # F22
        TestCase("T1_F22_1", 1, ("F22",), "Zero banned anti-cringe phrases in public/content & dist/content", test_t1_f22_1_zero_banned_phrases_in_public_content, "static"),
        TestCase("T1_F22_2", 1, ("F22",), "Zero banned anti-cringe phrases in src/** & index.html", test_t1_f22_2_zero_banned_phrases_in_src_and_index, "static"),
        TestCase("T1_F22_3", 1, ("F22",), "Zero banned anti-cringe phrases across all live rendered DOM", test_t1_f22_3_zero_banned_phrases_in_live_rendered_dom, "desktop"),
        TestCase("T1_F22_4", 1, ("F22",), "Zero .uv-swap strikethrough facade mechanic anywhere", test_t1_f22_4_zero_uv_swap_facade_mechanic, "desktop"),
        TestCase("T1_F22_5", 1, ("F22",), "Legacy v1 root files app.js, data.js, styles.css deleted", test_t1_f22_5_legacy_v1_files_deleted, "static"),
    ]
