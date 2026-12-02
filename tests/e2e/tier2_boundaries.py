"""Tier 2 E2E Tests — Boundary, Corner & Adversarial Cases (110 tests: 5 per feature x F1–F22).

Strict opaque-box discipline:
- Zero imports from src/**.
- Zero disk/HTTP reads at import time.
- Fault-injection tests still strictly enforce zero uncaught pageerror.
"""

from __future__ import annotations

import json
import math
import re
import time
from typing import Any

from contracts import (
    BANNED_ANTI_CRINGE_PATTERNS,
    DOM,
    META_JOKE_PATTERNS,
    RESUME_BANNED_PATTERNS,
    VALID_FIRE_STATES,
    TestCase,
    aim_uv_at_target,
    angular_diff_deg,
    assert_finite_camera,
    assert_quality_button_matches,
    click_3d_prop,
    click_back_to_writings_index,
    click_map_pin,
    click_mobile_dock_target,
    click_writing_by_title,
    collect_text_files,
    cycle_fire_to,
    cycle_quality_to,
    detect_vertical_drag_polarity,
    ensure_prop_clickable,
    find_cringe_matches,
    find_secret_ids_by_type,
    get_discovered_ids,
    get_shooting_star_count,
    get_state,
    is_panel_closed,
    load_dist_json,
    normalize_constellations,
    normalize_easter_eggs,
    normalize_fire_state,
    normalize_quality,
    scan_files_for_patterns,
    set_document_hidden,
    sweep_uv_away_and_verify_fade,
    toggle_map_uv_trail,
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
# F1 — 3D Campfire Boundaries (5 tests)
# ===========================================================================


def test_t2_f01_1_rapid_f_bursts_deterministic_valid_enum(ctx: TestContext) -> None:
    page = ctx.page
    assert normalize_fire_state(get_state(page)) == "steady"
    for _ in range(7):
        page.keyboard.press("f")
        time.sleep(0.04)
    wait_raf(page, 3)
    final_state = normalize_fire_state(get_state(page))
    assert final_state in VALID_FIRE_STATES
    assert final_state == "stoked", f"Expected 7 presses from steady -> stoked (7%3==1), got {final_state!r}"


def test_t2_f01_2_smolder_to_steady_recovery(ctx: TestContext) -> None:
    page = ctx.page
    cycle_fire_to(page, "smolder")
    wait_frames(page, 4)
    page.evaluate("() => window.__NIGHT_CAMP__.cycleFire()")
    wait_until(lambda: normalize_fire_state(get_state(page)) == "steady", timeout=3.0, message="smolder->steady")
    wait_frames(page, 5)
    cx, cy = ensure_prop_clickable(page, "campfire")
    stats = region_warm_stats(capture_canvas_png(page), cx, cy, half=95)
    assert stats["warm_count"] >= 15, f"Campfire warm glow did not recover from smolder: {stats}"


def test_t2_f01_3_campfire_click_blocked_while_modal_open(ctx: TestContext) -> None:
    page = ctx.page
    cx, cy = ensure_prop_clickable(page, "campfire")
    assert normalize_fire_state(get_state(page)) == "steady"
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    page.mouse.click(cx, cy)
    wait_frames(page, 3)
    assert normalize_fire_state(get_state(page)) == "steady", "Click leaked through open modal to campfire!"


def test_t2_f01_4_fire_state_persists_across_modal_open_close(ctx: TestContext) -> None:
    page = ctx.page
    cycle_fire_to(page, "stoked")
    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)
    assert normalize_fire_state(get_state(page)) == "stoked"


def test_t2_f01_5_visual_brightness_shift_stoked_vs_smolder(ctx: TestContext) -> None:
    page = ctx.page
    cx, cy = ensure_prop_clickable(page, "campfire")
    cycle_fire_to(page, "stoked")
    time.sleep(0.45)
    wait_frames(page, 4)
    png_stoked = capture_canvas_png(page)

    cycle_fire_to(page, "smolder")
    time.sleep(0.45)
    wait_frames(page, 4)
    png_smolder = capture_canvas_png(page)

    st_stoked = region_warm_stats(png_stoked, cx, cy, half=95)
    st_smolder = region_warm_stats(png_smolder, cx, cy, half=95)
    full = analyze_png(png_stoked)
    box = (
        max(0, int(cx - 95)),
        max(0, int(cy - 95)),
        min(full.width, int(cx + 95)),
        min(full.height, int(cy + 95)),
    )
    diff = compare_pngs(png_stoked, png_smolder, threshold=8, crop_box=box)
    assert st_stoked["mean_r"] > st_smolder["mean_r"] or diff.mean_abs_diff > 2.0, (
        f"No measurable campfire brightness shift between stoked and smolder: "
        f"stoked={st_stoked}, smolder={st_smolder}, diff={diff}"
    )


# ===========================================================================
# F2 — 360° Clearing Boundaries (5 tests)
# ===========================================================================


def test_t2_f02_1_extreme_yaw_wrap_finite(ctx: TestContext) -> None:
    page = ctx.page
    for yaw, pitch in ((360, 0), (-360, 0), (1080, 12), (-900, -5)):
        page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [yaw, pitch])
        wait_frames(page, 3)
        assert_finite_camera(get_state(page))
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label=f"T2_F02_1_{yaw}")


def test_t2_f02_2_stats_fps_finite_non_negative(ctx: TestContext) -> None:
    page = ctx.page
    time.sleep(0.5)
    wait_frames(page, 4)
    stats = get_state(page)["stats"]
    fps = stats["fps"]
    assert isinstance(fps, (int, float)) and math.isfinite(fps) and fps >= 0
    assert 1 <= int(stats["drawCalls"]) < 65


def test_t2_f02_3_full_drag_rotation_no_nan_vectors(ctx: TestContext) -> None:
    page = ctx.page
    for _ in range(8):
        mouse_drag(page, 560, 360, 700, 360, steps=6)
        wait_frames(page, 2)
    st = get_state(page)
    assert_finite_camera(st)
    assert st["mode"] == "free"


def test_t2_f02_4_viewport_resize_no_letterbox_bars(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        for vw, vh in ((1280, 720), (900, 600), (1440, 820)):
            page.set_viewport_size({"width": vw, "height": vh})
            wait_frames(page, 4)
            bbox = page.locator(DOM["canvas"]).bounding_box()
            assert bbox is not None, f"Canvas bbox missing at {vw}x{vh}"
            assert abs(bbox["width"] - vw) <= 2.5 and abs(bbox["height"] - vh) <= 2.5, (
                f"Canvas letterboxed at {vw}x{vh}: {bbox}"
            )
            assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label=f"T2_F02_4_{vw}x{vh}")


def test_t2_f02_5_high_altitude_lookup_no_clipping_void(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 70)")
    wait_frames(page, 4)
    st = analyze_png(capture_canvas_png(page))
    assert st.mean_luminance < 95.0, f"High-altitude night sky looks clipped/washed out: {st}"
    assert max(st.std_luminance, st.std_r, st.std_g, st.std_b) > 0.5, f"High-altitude sky completely uniform: {st}"


# ===========================================================================
# F3 — Desktop Mouse Look-Around Boundaries (5 tests)
# ===========================================================================


def test_t2_f03_1_drag_under_8px_counts_as_click(ctx: TestContext) -> None:
    page = ctx.page
    x, y = ensure_prop_clickable(page, "tent")
    mouse_drag(page, x, y, x + 3, y + 2, steps=2)  # 3.61px < 8px
    wait_panel_open(page, expected_panel="personal", timeout=4.0)


def test_t2_f03_2_drag_over_40px_on_prop_does_not_open_modal(ctx: TestContext) -> None:
    page = ctx.page
    x, y = ensure_prop_clickable(page, "tent")
    yaw0 = float(get_state(page)["camera"]["yawDeg"])
    end_x = x + 90 if x + 90 < 1240 else x - 90
    mouse_drag(page, x, y, end_x, y + 12, steps=10)
    wait_frames(page, 4)
    time.sleep(0.25)
    st = get_state(page)
    assert is_panel_closed(page, st), f"Long drag (>=40px) starting on tent opened panel: {st['activePanel']}"
    assert angular_diff_deg(st["camera"]["yawDeg"], yaw0) > 2.0


def test_t2_f03_3_pitch_clamps_at_lower_bound_minus_14(ctx: TestContext) -> None:
    page = ctx.page
    pol = detect_vertical_drag_polarity(page)
    # Move toward lower pitch: dy has sign -pol
    start_y = 240 if pol < 0 else 500
    end_y = 560 if pol < 0 else 140
    for _ in range(3):
        mouse_drag(page, 640, start_y, 640, end_y, steps=8)
        wait_frames(page, 2)
    time.sleep(0.25)
    p_drag = float(get_state(page)["camera"]["pitchDeg"])
    assert -25.0 <= p_drag <= -5.0, f"Lower drag pitch clamp out of expected bounds: {p_drag:.2f}°"

    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, -85)")
    wait_frames(page, 3)
    p_api = float(get_state(page)["camera"]["pitchDeg"])
    assert -25.0 <= p_api <= -5.0, f"setCameraAngles(0, -85) not clamped cleanly: {p_api:.2f}°"


def test_t2_f03_4_pitch_clamps_at_upper_bound_plus_72(ctx: TestContext) -> None:
    page = ctx.page
    pol = detect_vertical_drag_polarity(page)
    # Move toward upper pitch: dy has sign +pol
    start_y = 180 if pol > 0 else 560
    end_y = 560 if pol > 0 else 180
    for _ in range(3):
        mouse_drag(page, 640, start_y, 640, end_y, steps=8)
        wait_frames(page, 2)
    time.sleep(0.25)
    p_drag = float(get_state(page)["camera"]["pitchDeg"])
    assert 55.0 <= p_drag <= 85.0, f"Upper drag pitch clamp out of expected bounds: {p_drag:.2f}°"

    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 120)")
    wait_frames(page, 3)
    p_api = float(get_state(page)["camera"]["pitchDeg"])
    assert 55.0 <= p_api <= 85.0, f"setCameraAngles(0, 120) not clamped cleanly: {p_api:.2f}°"


def test_t2_f03_5_excessive_wheel_zoom_clamps_safely(ctx: TestContext) -> None:
    page = ctx.page
    page.mouse.move(640, 360)
    for _ in range(15):
        page.mouse.wheel(0, -400)
    wait_frames(page, 4)
    cam_in = assert_finite_camera(get_state(page))
    dist_in = vec3_dist(cam_in["position"], [0.0, 0.0, 0.0])

    for _ in range(20):
        page.mouse.wheel(0, 400)
    wait_frames(page, 4)
    cam_out = assert_finite_camera(get_state(page))
    dist_out = vec3_dist(cam_out["position"], [0.0, 0.0, 0.0])

    assert 0.5 <= dist_in <= 14.0, f"Zoom-in clipped out of safe clearing radius: dist_in={dist_in:.2f}"
    assert 0.5 <= dist_out <= 14.0, f"Zoom-out clipped out of safe clearing radius: dist_out={dist_out:.2f}"
    assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T2_F03_5")


# ===========================================================================
# F4 — Mobile Touch Boundaries (5 tests)
# ===========================================================================


def test_t2_f04_1_narrow_375x667_zero_horizontal_overflow(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 375, "height": 667}, has_touch=True, is_mobile=True) as (page, _tracker):
        ov_camp = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov_camp["sw"] <= ov_camp["iw"] + 1, f"Horizontal overflow on 375x667 camp: {ov_camp}"

        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        ov_modal = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov_modal["sw"] <= ov_modal["iw"] + 1, f"Horizontal overflow on 375x667 Writings modal: {ov_modal}"


def test_t2_f04_2_landscape_844x390_resize_intact(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        page.set_viewport_size({"width": 844, "height": 390})
        wait_frames(page, 4)
        bbox = page.locator(DOM["canvas"]).bounding_box()
        assert bbox is not None and abs(bbox["width"] - 844) <= 2.5 and abs(bbox["height"] - 390) <= 2.5
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T2_F04_2_landscape")
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)


def test_t2_f04_3_mobile_modal_scroll_does_not_pan_canvas(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, post["title"])
        wait_until(lambda: get_state(page).get("activeWritingSlug") == post["slug"], timeout=4.5, message="essay open")

        cam0 = get_state(page)["camera"]
        yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])

        scroll_info = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                b.scrollTop = 260;
                return { top: b.scrollTop, sh: b.scrollHeight, ch: b.clientHeight };
            }"""
        )
        touch_drag(page, 195, 620, 195, 340, steps=8, step_delay_ms=14)
        wait_frames(page, 3)

        if scroll_info["sh"] > scroll_info["ch"] + 10:
            assert page.evaluate("() => document.querySelector('#panel-body').scrollTop") > 0
        cam1 = get_state(page)["camera"]
        assert angular_diff_deg(cam1["yawDeg"], yaw0) < 0.8 and abs(float(cam1["pitchDeg"]) - pitch0) < 0.8, (
            f"Scrolling open mobile modal panned background 3D camera: ({yaw0},{pitch0}) -> ({cam1['yawDeg']},{cam1['pitchDeg']})"
        )


def test_t2_f04_4_mobile_tap_vs_drag_disambiguation(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        x, y = ensure_prop_clickable(page, "tent")
        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        end_x = x + 85 if x + 85 < 375 else x - 85
        touch_drag(page, x, y, end_x, y + 6, steps=8, step_delay_ms=16)
        wait_frames(page, 4)
        time.sleep(0.2)
        st = get_state(page)
        assert is_panel_closed(page, st), "Touch drag >30px starting on tent unexpectedly opened panel"
        assert angular_diff_deg(st["camera"]["yawDeg"], yaw0) > 1.5

        x2, y2 = ensure_prop_clickable(page, "tent")
        touch_drag(page, x2, y2, x2 + 2, y2 + 1, steps=2, step_delay_ms=10)
        wait_panel_open(page, expected_panel="personal", timeout=4.5)


def test_t2_f04_5_mobile_close_modal_restores_dock_and_pan(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        click_mobile_dock_target(page, ["writings", "resume", "personal", "map", "dice"])
        wait_panel_open(page, timeout=4.5)
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0, require_free=True)
        assert page.locator(DOM["mobile_dock"]).is_visible()

        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        touch_drag(page, 180, 420, 310, 400, steps=8, step_delay_ms=16)
        wait_frames(page, 4)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) > 2.0


# ===========================================================================
# F5 — Camera Transition Boundaries (5 tests)
# ===========================================================================


def test_t2_f05_1_rapid_prop_switch_cancels_tween_cleanly(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    time.sleep(0.06)
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('journal')")
    time.sleep(0.06)
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('map')")

    wait_panel_open(page, expected_panel="map", timeout=4.5)
    st = wait_until(
        lambda: get_state(page) if get_state(page)["mode"] != "transitioning" else False,
        timeout=4.5,
        message="Rapid prop switch left camera stuck in transitioning mode",
    )
    assert st["activePanel"] == "map" and st["mode"] == "focused"
    assert_finite_camera(st)


def test_t2_f05_2_focus_already_focused_prop_idempotent(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    wait_until(lambda: get_state(page)["mode"] == "focused", timeout=4.5, message="first tent focus")

    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    time.sleep(0.35)
    st = get_state(page)
    assert st["activePanel"] == "personal" and st["mode"] == "focused"
    assert_finite_camera(st)


def test_t2_f05_3_reduced_motion_snaps_swiftly(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        t0 = time.monotonic()
        page.evaluate("() => window.__NIGHT_CAMP__.focusProp('journal')")
        wait_panel_open(page, expected_panel="resume", timeout=2.0)
        wait_until(lambda: get_state(page)["mode"] == "focused", timeout=2.0, message="reduced motion snap")
        elapsed = time.monotonic() - t0
        assert elapsed <= 1.2, f"Reduced-motion focus transition took too long: {elapsed:.2f}s"
        assert_finite_camera(get_state(page))


def test_t2_f05_4_esc_mid_transition_cancels_to_free(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    time.sleep(0.06)
    page.keyboard.press("Escape")
    wait_panel_closed(page, timeout=4.0, require_free=True)


def test_t2_f05_5_invalid_prop_id_does_not_crash(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('does_not_exist_999')")
    wait_frames(page, 3)
    assert get_state(page)["ready"] is True
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('map')")
    wait_panel_open(page, expected_panel="map", timeout=4.5)


# ===========================================================================
# F6 — Tent (Personal) Boundaries (5 tests)
# ===========================================================================


def test_t2_f06_1_broken_gallery_image_degrades_gracefully(ctx: TestContext) -> None:
    site = load_dist_json(ctx.dist_dir, "content/site.json")

    def _abort_img(route: Any) -> None:
        route.abort("failed")

    with ctx.fresh_context(routes=[("**/images/**", _abort_img)], allow_console_errors=True) as (page, _tracker):
        page.locator(DOM["nav_personal"]).click()
        wait_panel_open(page, expected_panel="personal", timeout=4.5)
        assert site["bioParagraphs"][0][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)


def test_t2_f06_2_panel_close_button_restores_null_panel(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    page.locator(DOM["panel_close"]).click()
    st = wait_panel_closed(page, timeout=4.0)
    assert st["activePanel"] in (None, "")


def test_t2_f06_3_backdrop_click_closes_personal_panel(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    # Click an edge point on #panel-overlay strictly outside inner modal card
    backdrop_pt = page.evaluate(
        """() => {
            const ov = document.querySelector('#panel-overlay');
            const body = document.querySelector('#panel-body');
            if (!ov || !body) return null;
            const or = ov.getBoundingClientRect();
            const br = body.getBoundingClientRect();
            const candidates = [
                [or.left + 8, or.top + or.height * 0.5],
                [or.right - 8, or.top + or.height * 0.5],
                [or.left + or.width * 0.5, or.bottom - 6],
                [or.left + 8, or.bottom - 8],
            ];
            for (const [x, y] of candidates) {
                const el = document.elementFromPoint(x, y);
                if (el === ov && (x < br.left || x > br.right || y < br.top || y > br.bottom)) {
                    return { x, y };
                }
            }
            return { x: or.left + 6, y: or.top + or.height * 0.5 };
        }"""
    )
    assert backdrop_pt is not None
    page.mouse.click(backdrop_pt["x"], backdrop_pt["y"])
    wait_panel_closed(page, timeout=4.0)


def test_t2_f06_4_personal_panel_blocks_3d_click_through(ctx: TestContext) -> None:
    page = ctx.page
    jx, jy = ensure_prop_clickable(page, "journal")
    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    page.mouse.click(jx, jy)
    wait_frames(page, 4)
    assert get_state(page).get("activePanel") != "resume", "Click leaked through Personal modal to 3D Journal!"


def test_t2_f06_5_personal_hash_deep_link_on_fresh_load(ctx: TestContext) -> None:
    with ctx.fresh_context(url_hash="#personal") as (page, _tracker):
        st = wait_panel_open(page, expected_panel="personal", timeout=5.0)
        assert st["activePanel"] == "personal"


# ===========================================================================
# F7 — Journal (Resume) Boundaries (5 tests)
# ===========================================================================


def test_t2_f07_1_print_media_renders_readable_resume_body(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    with ctx.fresh_context() as (page, _tracker):
        page.locator(DOM["nav_resume"]).click()
        wait_panel_open(page, expected_panel="resume", timeout=4.5)
        page.emulate_media(media="print")
        info = page.evaluate(
            """() => {
                const body = document.querySelector('#panel-body');
                const cs = getComputedStyle(body);
                const parseRgb = (s) => {
                    const m = s.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
                    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
                };
                return {
                    display: cs.display,
                    text: (body.innerText || ''),
                    color: parseRgb(cs.color),
                };
            }"""
        )
        assert info["display"] != "none"
        assert resume["headline"].lower() in info["text"].lower()
        assert info["color"] is not None
        r, g, b = info["color"]
        luma = 0.299 * r + 0.587 * g + 0.114 * b
        assert luma < 130.0, f"Expected dark print text color (luma < 130), got RGB={info['color']} luma={luma:.1f}"
        page.emulate_media(media="screen")


def test_t2_f07_2_resume_hash_deep_link_on_fresh_load(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    with ctx.fresh_context(url_hash="#resume") as (page, _tracker):
        wait_panel_open(page, expected_panel="resume", timeout=5.0)
        assert resume["headline"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()


def test_t2_f07_3_resume_panel_blocks_3d_click_through(ctx: TestContext) -> None:
    page = ctx.page
    cx, cy = ensure_prop_clickable(page, "campfire")
    assert normalize_fire_state(get_state(page)) == "steady"
    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)
    page.mouse.click(cx, cy)
    wait_frames(page, 3)
    assert normalize_fire_state(get_state(page)) == "steady"


def test_t2_f07_4_esc_closes_resume_and_clears_hash(ctx: TestContext) -> None:
    with ctx.fresh_context(url_hash="#resume") as (page, _tracker):
        wait_panel_open(page, expected_panel="resume", timeout=5.0)
        page.keyboard.press("Escape")
        wait_panel_closed(page, timeout=4.0, require_free=True)
        h = page.evaluate("() => window.location.hash")
        assert h in ("", "#"), f"Expected #resume hash cleared on Esc, got {h!r}"


def test_t2_f07_5_resume_zero_cringe_skills_or_copy(ctx: TestContext) -> None:
    page = ctx.page
    resume_raw = (ctx.dist_dir / "content" / "resume.json").read_text(encoding="utf-8")
    assert find_cringe_matches(resume_raw, is_resume=True) == []
    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)
    live_text = page.locator(DOM["panel_body"]).inner_text()
    assert find_cringe_matches(live_text, is_resume=True) == []


# ===========================================================================
# F8 — Writings Reader Boundaries (5 tests)
# ===========================================================================


def test_t2_f08_1_writings_hash_deep_link_opens_index(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    with ctx.fresh_context(url_hash="#writings") as (page, _tracker):
        wait_panel_open(page, expected_panel="writings", timeout=5.0)
        txt = page.locator(DOM["panel_body"]).inner_text().lower()
        for post in idx["posts"]:
            assert post["title"].lower() in txt


def test_t2_f08_2_writings_slug_deep_link_opens_essay(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    with ctx.fresh_context(url_hash=f"#writings/{post['slug']}") as (page, _tracker):
        st = wait_panel_open(page, expected_panel="writings", timeout=5.0)
        assert st.get("activeWritingSlug") == post["slug"]
        txt = page.locator(DOM["panel_body"]).inner_text()
        assert post["title"].lower() in txt.lower() and len(txt.strip()) >= 200


def test_t2_f08_3_unknown_slug_falls_back_to_writings_index(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    with ctx.fresh_context(url_hash="#writings/does-not-exist-999", allow_console_errors=True) as (page, _tracker):
        wait_panel_open(page, expected_panel="writings", timeout=5.0)
        txt = page.locator(DOM["panel_body"]).inner_text().lower()
        assert idx["posts"][0]["title"].lower() in txt, "Unknown slug did not fall back to Writings index"


def test_t2_f08_4_xss_payload_sanitized_in_markdown(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    xss_md = (
        "---\n"
        f'title: "{post["title"]}"\n'
        'date: "2026-01-01"\n'
        'category: "Security"\n'
        'readTime: "1 min"\n'
        'excerpt: "XSS test"\n'
        "---\n\n"
        "<script>window.__XSS__ = true;</script>\n"
        '<img src="x" onerror="window.__XSS__ = true">\n'
        '<iframe src="javascript:window.__XSS__=true"></iframe>\n'
        "[bad](javascript:window.__XSS__=true)\n\n"
        "Safe body text.\n"
    )

    def _serve_xss(route: Any) -> None:
        route.fulfill(status=200, content_type="text/markdown; charset=utf-8", body=xss_md)

    with ctx.fresh_context(routes=[("**/content/writings/*.md", _serve_xss)], allow_console_errors=True) as (
        page,
        _tracker,
    ):
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, post["title"])
        wait_until(
            lambda: "safe body text." in (page.locator(DOM["panel_body"]).inner_text() or "").lower(),
            timeout=4.5,
            message="Sanitized essay body did not render",
        )
        audit = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                const badAttrs = Array.from(b.querySelectorAll('*')).filter(el =>
                    Array.from(el.attributes).some(a =>
                        a.name.toLowerCase().startsWith('on') ||
                        (a.name.toLowerCase() === 'href' && a.value.trim().toLowerCase().startsWith('javascript:'))
                    )
                );
                return {
                    xssExecuted: Boolean(window.__XSS__),
                    scripts: b.querySelectorAll('script').length,
                    iframes: b.querySelectorAll('iframe').length,
                    badAttrCount: badAttrs.length,
                };
            }"""
        )
        assert audit == {"xssExecuted": False, "scripts": 0, "iframes": 0, "badAttrCount": 0}, (
            f"XSS sanitization gap detected: {audit!r}"
        )


def test_t2_f08_5_back_to_index_returns_to_list(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    page.locator(DOM["nav_writings"]).click()
    wait_panel_open(page, expected_panel="writings", timeout=4.5)
    click_writing_by_title(page, idx["posts"][0]["title"])
    wait_until(lambda: get_state(page).get("activeWritingSlug") == idx["posts"][0]["slug"], timeout=4.5, message="open essay")

    click_back_to_writings_index(page)
    wait_until(lambda: get_state(page).get("activeWritingSlug") in (None, ""), timeout=4.0, message="back to index")
    txt = page.locator(DOM["panel_body"]).inner_text().lower()
    for p in idx["posts"]:
        assert p["title"].lower() in txt


# ===========================================================================
# F9 — 3D d20 Boundaries (5 tests)
# ===========================================================================


def test_t2_f09_1_forced_nat_20_crit_clean(ctx: TestContext) -> None:
    page = ctx.page
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    e20 = next(e for e in dice_data["entries"] if int(e["roll"]) == 20)
    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    h0 = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20(20)")
    st = wait_until(
        lambda: get_state(page)
        if len(get_state(page).get("rollHistory") or []) == h0 + 1 and get_state(page).get("lastRoll") == 20
        else False,
        timeout=4.5,
        message="Forced rollD20(20) did not settle on 20",
    )
    assert st["lastRoll"] == 20
    body = page.locator(DOM["panel_body"]).inner_text().lower()
    assert e20["text"][:22].lower() in body or e20["tag"].lower() in body


def test_t2_f09_2_forced_nat_1_zero_cringe(ctx: TestContext) -> None:
    page = ctx.page
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    e1 = next(e for e in dice_data["entries"] if int(e["roll"]) == 1)
    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    h0 = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20(1)")
    st = wait_until(
        lambda: get_state(page)
        if len(get_state(page).get("rollHistory") or []) == h0 + 1 and get_state(page).get("lastRoll") == 1
        else False,
        timeout=4.5,
        message="Forced rollD20(1) did not settle on 1",
    )
    assert st["lastRoll"] == 1
    body = page.locator(DOM["panel_body"]).inner_text()
    whisper = page.locator(DOM["whisper_bar"]).inner_text()
    assert e1["text"][:22].lower() in body.lower() or e1["tag"].lower() in body.lower()
    assert find_cringe_matches(body + "\n" + whisper) == []


def test_t2_f09_3_rapid_roll_spam_debounced(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    h0 = len(get_state(page).get("rollHistory") or [])
    for _ in range(8):
        page.keyboard.press("r")
        time.sleep(0.02)
    wait_until(
        lambda: len(get_state(page).get("rollHistory") or []) > h0,
        timeout=4.5,
        message="Rapid R spam produced no roll",
    )
    time.sleep(1.2)
    st = get_state(page)
    history = st.get("rollHistory") or []
    assert len(history) == h0 + 1, f"Rapid R spam was not debounced! Expected {h0 + 1}, got {len(history)}"
    assert st["lastRoll"] in history


def test_t2_f09_4_dice_json_complete_1_to_20_zero_cringe(ctx: TestContext) -> None:
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    entries = dice_data["entries"]
    assert len(entries) == 20, f"Expected 20 entries in dice.json, got {len(entries)}"
    assert {int(e["roll"]) for e in entries} == set(range(1, 21))
    for e in entries:
        assert str(e.get("tag", "")).strip() and str(e.get("text", "")).strip()
        hits = find_cringe_matches(f"{e['tag']} {e['text']}")
        assert hits == [], f"Cringe in dice.json roll {e['roll']}: {hits}"


def test_t2_f09_5_dice_hash_deep_link_on_fresh_load(ctx: TestContext) -> None:
    with ctx.fresh_context(url_hash="#dice") as (page, _tracker):
        st = wait_panel_open(page, expected_panel="dice", timeout=5.0)
        assert st["activePanel"] == "dice"


# ===========================================================================
# F10 — Topo Map Boundaries (5 tests)
# ===========================================================================


def test_t2_f10_1_dismiss_active_pin_popover_cleanly(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    normal_pins = [p for p in projects["pins"] if not p.get("uvOnly")]
    assert len(normal_pins) >= 2
    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    click_map_pin(page, normal_pins[0])

    # Try dismissing via inner detail close button if present, else empty SVG background click
    body = page.locator(DOM["panel_body"])
    dismiss_btn = body.locator("button[aria-label*='close' i], button[aria-label*='dismiss' i]").first
    if dismiss_btn.count() > 0 and dismiss_btn.is_visible():
        dismiss_btn.click()
    else:
        svg = body.locator("svg").first
        if svg.count() > 0 and svg.is_visible():
            box = svg.bounding_box()
            if box is not None:
                page.mouse.click(box["x"] + 6, box["y"] + 6)
    wait_raf(page, 2)
    assert get_state(page)["activePanel"] == "map", "Dismissing pin popover should keep Topo Map panel open"
    # Verify switching to a 2nd pin works cleanly after dismissal
    click_map_pin(page, normal_pins[1])
    assert normal_pins[1]["title"].lower() in body.inner_text().lower()


def test_t2_f10_2_in_map_uv_trail_toggle_reveals_secret_pin(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    uv_pin = next((p for p in projects["pins"] if p.get("uvOnly") is True), None)
    if uv_pin is None:
        uv_pin = next((p for p in projects["pins"] if str(p.get("uvNote", "")).strip()), None)
    assert uv_pin is not None, "projects.json must have a uvOnly pin or uvNote"

    assert get_state(page)["uvActive"] is False
    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    body = page.locator(DOM["panel_body"])
    if uv_pin.get("uvOnly"):
        assert uv_pin["title"].lower() not in body.inner_text().lower(), "UV-only pin should be hidden before UV toggle"

    toggle_map_uv_trail(page)
    wait_raf(page, 3)
    target_marker = (uv_pin["title"] if uv_pin.get("uvOnly") else str(uv_pin.get("uvNote", ""))[:20]).lower()
    if uv_pin.get("uvOnly"):
        wait_until(
            lambda: target_marker in body.inner_text().lower()
            or str(uv_pin.get("code", "")).lower() in body.inner_text().lower(),
            timeout=3.0,
            message="In-map UV trail toggle did not reveal UV-only pin",
        )
    else:
        click_map_pin(page, uv_pin)
        assert target_marker in body.inner_text().lower()


def test_t2_f10_3_map_hash_deep_link_on_fresh_load(ctx: TestContext) -> None:
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    with ctx.fresh_context(url_hash="#map") as (page, _tracker):
        wait_panel_open(page, expected_panel="map", timeout=5.0)
        assert projects["mapTitle"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()


def test_t2_f10_4_map_mobile_390x844_zero_overflow(ctx: TestContext) -> None:
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    pin = next(p for p in projects["pins"] if not p.get("uvOnly"))
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        if page.locator(DOM["nav_map"]).is_visible():
            page.locator(DOM["nav_map"]).click()
        else:
            click_mobile_dock_target(page, ["map"])
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, pin)
        ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov["sw"] <= ov["iw"] + 1, f"Topo Map overflowed mobile 390px viewport: {ov}"


def test_t2_f10_5_broken_project_image_degrades_gracefully(ctx: TestContext) -> None:
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    proj_pin = next(p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly"))

    def _abort_img(route: Any) -> None:
        route.abort("failed")

    with ctx.fresh_context(routes=[("**/images/**", _abort_img)], allow_console_errors=True) as (page, _tracker):
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, proj_pin)
        txt = page.locator(DOM["panel_body"]).inner_text().lower()
        assert proj_pin["summary"][:24].lower() in txt
        if proj_pin.get("tags"):
            assert proj_pin["tags"][0].lower() in txt


# ===========================================================================
# F11 — UV Flashlight Boundaries (5 tests)
# ===========================================================================


def test_t2_f11_1_full_uv_accessibility_toggle(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setFullUv(true)")
    wait_until(lambda: get_state(page)["fullUvMode"] is True, timeout=3.0, message="setFullUv(true)")
    page.evaluate("() => window.__NIGHT_CAMP__.setFullUv(false)")
    wait_until(lambda: get_state(page)["fullUvMode"] is False, timeout=3.0, message="setFullUv(false)")


def test_t2_f11_2_esc_holsters_uv_when_no_modal_open(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setUv(true)")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="setUv(true)")
    assert is_panel_closed(page)
    page.keyboard.press("Escape")
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="Esc did not holster UV")
    assert page.locator(DOM["btn_uv"]).get_attribute("aria-pressed") == "false"


def test_t2_f11_3_pickup_and_holster_restores_log_state(ctx: TestContext) -> None:
    page = ctx.page
    click_3d_prop(page, "flashlight")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.5, message="1st flashlight pickup")
    page.locator(DOM["btn_uv"]).click()
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="holster via #btn-uv")
    click_3d_prop(page, "flashlight")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.5, message="2nd flashlight pickup failed")


def test_t2_f11_4_uv_preserved_across_modal_open_close(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setUv(true)")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="setUv(true)")
    page.locator(DOM["nav_writings"]).click()
    wait_panel_open(page, expected_panel="writings", timeout=4.5)
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)
    assert get_state(page)["uvActive"] is True, "UV state was lost after opening/closing a modal"


def test_t2_f11_5_rapid_u_toggle_stress_no_desync(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["uvActive"] is False
    for _ in range(9):
        page.keyboard.press("u")
        time.sleep(0.04)
    wait_raf(page, 3)
    assert get_state(page)["uvActive"] is True
    assert page.locator(DOM["btn_uv"]).get_attribute("aria-pressed") == "true"


# ===========================================================================
# F12 — Starfield & UV Constellations Boundaries (5 tests)
# ===========================================================================


def test_t2_f12_1_moving_uv_away_fades_constellation_down(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    _peak, info = aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
    faded = sweep_uv_away_and_verify_fade(page, "constellation", cid, info["yawDeg"], max_reveal=0.25, timeout=4.5)
    assert faded <= 0.25


def test_t2_f12_2_full_uv_illuminates_all_constellations(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cids = [c["id"] for c in secrets["constellations"]]
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
    wait_until(
        lambda: all(normalize_constellations(get_state(page))[cid] >= 0.5 for cid in cids),
        timeout=4.5,
        message="Full UV did not illuminate all constellations >= 0.5",
    )


def test_t2_f12_3_constellation_stars_above_horizon_bounds(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    for c in secrets["constellations"]:
        stars = c.get("stars", [])
        assert len(stars) >= 3, f"Constellation '{c['id']}' has <3 stars"
        for s in stars:
            assert len(s) >= 3, f"Malformed star tuple in '{c['id']}': {s!r}"
            az, el, mag = float(s[0]), float(s[1]), float(s[2])
            assert math.isfinite(az) and math.isfinite(el) and math.isfinite(mag)
            assert 0.0 < el <= 90.0, f"Star elevation out of sky bounds in '{c['id']}': el={el}"
            assert mag > 0.0, f"Star magnitude must be > 0 in '{c['id']}': mag={mag}"


def test_t2_f12_4_repeated_uv_sweeps_stable(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    for _ in range(3):
        peak, info = aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
        assert peak >= 0.5
        faded = sweep_uv_away_and_verify_fade(page, "constellation", cid, info["yawDeg"], max_reveal=0.25, timeout=4.5)
        assert faded <= 0.25


def test_t2_f12_5_constellation_edges_valid_star_indices(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    for c in secrets["constellations"]:
        n = len(c["stars"])
        edges = c.get("edges", [])
        assert len(edges) >= 2, f"Constellation '{c['id']}' has <2 edges"
        for edge in edges:
            assert len(edge) == 2 and isinstance(edge[0], int) and isinstance(edge[1], int)
            i, j = edge
            assert 0 <= i < n and 0 <= j < n and i != j, f"Invalid edge {edge!r} for '{c['id']}' (n={n})"


# ===========================================================================
# F13 — Shooting Star Boundaries (5 tests)
# ===========================================================================


def test_t2_f13_1_burst_triggers_bounded_by_pool(ctx: TestContext) -> None:
    page = ctx.page
    triggers = 16
    page.evaluate(
        "n => { for (let i = 0; i < n; i++) window.__NIGHT_CAMP__.triggerShootingStar(); }",
        triggers,
    )
    count_immediate = get_shooting_star_count(page)
    wait_frames(page, 1)
    count_next = get_shooting_star_count(page)
    max_seen = max(count_immediate, count_next)
    assert 1 <= max_seen < triggers and max_seen <= 8, (
        f"Expected shooting-star pool to cap active count strictly below {triggers} triggers (<= 8), got {max_seen}"
    )
    draw_calls = int(get_state(page)["stats"]["drawCalls"])
    assert 1 <= draw_calls < 65, f"Draw calls exceeded budget during shooting-star burst: {draw_calls}"
    wait_until(lambda: get_shooting_star_count(page) == 0, timeout=8.0, message="Burst meteors did not clean up to 0")


def test_t2_f13_2_reduced_motion_bounds_meteors(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        for _ in range(3):
            page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
        count = get_shooting_star_count(page)
        assert count <= 1, f"Reduced motion should suppress or bound meteors <= 1, got {count}"
        wait_until(lambda: get_shooting_star_count(page) == 0, timeout=5.0, message="Reduced motion meteor cleanup")


def test_t2_f13_3_visibility_hidden_pauses_meteor_pileup(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        set_document_hidden(page, True)
        time.sleep(1.8)
        set_document_hidden(page, False)
        wait_frames(page, 4)
        assert get_shooting_star_count(page) <= 1, "Tab return caused shooting star burst pileup"
        assert_finite_camera(get_state(page))


def test_t2_f13_4_high_sky_lookup_during_meteor_no_errors(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 65)")
    wait_frames(page, 2)
    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="Meteor spawn at high pitch")
    wait_frames(page, 4)
    assert_non_blank(capture_canvas_png(page), min_std_lum=0.8, min_non_black_ratio=0.01, min_unique_colors=6, label="T2_F13_4")


def test_t2_f13_5_sequential_retriggers_recycle_pool(ctx: TestContext) -> None:
    page = ctx.page
    for attempt in (1, 2):
        page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
        wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message=f"Meteor spawn #{attempt}")
        wait_until(lambda: get_shooting_star_count(page) == 0, timeout=7.0, message=f"Meteor cleanup #{attempt}")


# ===========================================================================
# F14 — UV Woods Eyes Boundaries (5 tests)
# ===========================================================================


def test_t2_f14_1_moving_uv_away_fades_eyes(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    _peak, info = aim_uv_at_target(page, "easter_egg", eye_id, min_reveal=0.4, timeout=4.5)
    faded = sweep_uv_away_and_verify_fade(page, "easter_egg", eye_id, info["yawDeg"], max_reveal=0.25, timeout=4.5)
    assert faded <= 0.25


def test_t2_f14_2_eyes_anchored_at_treeline_perimeter(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eyes = [w for w in secrets["woodsSecrets"] if str(w.get("type", "")).lower() == "eyes"]
    assert len(eyes) >= 3
    for e in eyes:
        dist = float(e["distance"])
        assert 9.0 <= dist <= 20.0, f"Eye secret '{e['id']}' distance {dist} outside treeline perimeter [9, 20]"


def test_t2_f14_3_uv_off_hides_eyes(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    aim_uv_at_target(page, "easter_egg", eye_id, min_reveal=0.4, timeout=4.5)
    page.evaluate("() => window.__NIGHT_CAMP__.setUv(false)")
    wait_until(
        lambda: normalize_easter_eggs(get_state(page))[eye_id]["reveal"] < 0.1,
        timeout=3.5,
        message="Turning UV off did not hide treeline eyes",
    )


def test_t2_f14_4_eyes_discovery_no_duplicate_ids(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    _peak, info = aim_uv_at_target(page, "easter_egg", eye_id, min_reveal=0.4, timeout=4.5)
    wait_until(lambda: eye_id in get_discovered_ids(get_state(page)), timeout=3.5, message="1st eye discovery")
    sweep_uv_away_and_verify_fade(page, "easter_egg", eye_id, info["yawDeg"], max_reveal=0.25, timeout=4.5)
    aim_uv_at_target(page, "easter_egg", eye_id, min_reveal=0.4, timeout=4.5)
    ids = get_discovered_ids(get_state(page))
    assert ids.count(eye_id) == 1 and len(ids) == len(set(ids)), f"Duplicate discoveredIds: {ids!r}"


def test_t2_f14_5_rapid_sweep_across_all_eye_pairs(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    for eid in find_secret_ids_by_type(secrets, "eyes"):
        peak, _info = aim_uv_at_target(page, "easter_egg", eid, min_reveal=0.4, timeout=4.5)
        assert peak >= 0.4


# ===========================================================================
# F15 — UV Warhammer Easter Eggs Boundaries (5 tests)
# ===========================================================================


def test_t2_f15_1_normal_mode_staring_never_discovers_warhammer(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    assert get_state(page)["uvActive"] is False

    for sid in (da_id, cu_id):
        info = page.evaluate("id => window.__NIGHT_CAMP__.getEasterEggScreenPosition(id)", sid)
        page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [info["yawDeg"], info["pitchDeg"]])
        time.sleep(0.55)
        wait_frames(page, 3)

    st = get_state(page)
    eggs = normalize_easter_eggs(st)
    ids = get_discovered_ids(st)
    for sid in (da_id, cu_id):
        assert eggs[sid]["reveal"] < 0.1 and eggs[sid]["discovered"] is False and sid not in ids, (
            f"Warhammer secret '{sid}' discovered in normal mode without UV!"
        )


def test_t2_f15_2_full_uv_reveals_both_warhammer_eggs(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
    wait_until(
        lambda: (
            normalize_easter_eggs(get_state(page))[da_id]["reveal"] >= 0.4
            and normalize_easter_eggs(get_state(page))[cu_id]["reveal"] >= 0.4
        ),
        timeout=4.5,
        message="Full UV did not reveal both Dark Angels and Custodes",
    )


def test_t2_f15_3_warhammer_copy_zero_cringe(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eggs = normalize_easter_eggs(get_state(page))
    for wtype in ("dark_angels", "custodes"):
        meta = next(w for w in secrets["woodsSecrets"] if str(w.get("type", "")).lower() == wtype)
        sid = meta["id"]
        st_entry = eggs[sid]
        pieces = [
            str(meta.get("name", "")),
            str(meta.get("whisper", "")),
            str(meta.get("note", "")),
            st_entry["name"],
            st_entry["whisper"],
            st_entry["note"],
        ]
        assert meta.get("name") and meta.get("whisper") and meta.get("note")
        assert find_cringe_matches("\n".join(pieces)) == []


def test_t2_f15_4_uv_off_hides_both_warhammer_eggs(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
    wait_until(
        lambda: (
            normalize_easter_eggs(get_state(page))[da_id]["reveal"] >= 0.4
            and normalize_easter_eggs(get_state(page))[cu_id]["reveal"] >= 0.4
        ),
        timeout=4.5,
        message="Full UV reveal",
    )
    page.evaluate("() => { window.__NIGHT_CAMP__.setFullUv(false); window.__NIGHT_CAMP__.setUv(false); }")
    wait_until(
        lambda: (
            normalize_easter_eggs(get_state(page))[da_id]["reveal"] < 0.1
            and normalize_easter_eggs(get_state(page))[cu_id]["reveal"] < 0.1
        ),
        timeout=4.0,
        message="Turning UV off did not hide Warhammer silhouettes",
    )


def test_t2_f15_5_discovering_both_unique_no_duplicates(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    for sid in (da_id, cu_id, da_id, cu_id):
        aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
        wait_until(lambda s=sid: s in get_discovered_ids(get_state(page)), timeout=3.5, message=f"discover {sid}")
    ids = get_discovered_ids(get_state(page))
    assert ids.count(da_id) == 1 and ids.count(cu_id) == 1 and len(ids) == len(set(ids))


# ===========================================================================
# F16 — Subtle UV Details Boundaries (5 tests)
# ===========================================================================


def test_t2_f16_1_empty_optional_whisper_does_not_crash(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    ff_id = find_secret_ids_by_type(secrets, "foxfire")[0]
    modified = json.loads(json.dumps(secrets))
    for w in modified["woodsSecrets"]:
        if w["id"] == ff_id:
            w["whisper"] = ""

    def _serve_mod(route: Any) -> None:
        route.fulfill(status=200, content_type="application/json; charset=utf-8", body=json.dumps(modified))

    with ctx.fresh_context(routes=[("**/content/secrets.json", _serve_mod)]) as (page, _tracker):
        peak, _info = aim_uv_at_target(page, "easter_egg", ff_id, min_reveal=0.4, timeout=4.5)
        assert peak >= 0.4


def test_t2_f16_2_sweep_uv_over_all_camp_props_zero_warnings(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setUv(true)")
    vw, vh = float(page.viewport_size["width"]), float(page.viewport_size["height"])
    for prop_id in ("tent", "journal", "map", "dice", "campfire"):
        px, py = ensure_prop_clickable(page, prop_id)
        nx = max(-0.98, min(0.98, (px / vw) * 2.0 - 1.0))
        ny = max(-0.98, min(0.98, 1.0 - (py / vh) * 2.0))
        page.evaluate("([x, y]) => window.__NIGHT_CAMP__.aimUv(x, y)", [nx, ny])
        wait_frames(page, 2)
    assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T2_F16_2")


def test_t2_f16_3_full_uv_off_leaves_no_orphaned_overlay(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
    time.sleep(0.45)
    page.evaluate("() => { window.__NIGHT_CAMP__.setFullUv(false); window.__NIGHT_CAMP__.setUv(false); }")
    wait_until(
        lambda: (
            get_state(page)["fullUvMode"] is False
            and get_state(page)["uvActive"] is False
            and is_panel_closed(page)
            and all(v < 0.15 for v in normalize_constellations(get_state(page)).values())
            and all(e["reveal"] < 0.15 for e in normalize_easter_eggs(get_state(page)).values())
        ),
        timeout=4.5,
        message="Full UV off left orphaned UV state or active reveals",
    )


def test_t2_f16_4_secrets_json_all_ids_unique(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    ids = [c["id"] for c in secrets["constellations"]] + [w["id"] for w in secrets["woodsSecrets"]]
    assert all(isinstance(i, str) and i.strip() for i in ids)
    assert len(ids) == len(set(ids)), f"Duplicate IDs in secrets.json: {ids!r}"


def test_t2_f16_5_dist_secrets_matches_public_secrets(ctx: TestContext) -> None:
    dist_sec = load_dist_json(ctx.dist_dir, "content/secrets.json")
    pub_sec = json.loads((ctx.project_root / "public" / "content" / "secrets.json").read_text(encoding="utf-8"))
    assert dist_sec == pub_sec, "dist/content/secrets.json diverged from public/content/secrets.json"


# ===========================================================================
# F17 — Procedural Web Audio Boundaries (5 tests)
# ===========================================================================


def test_t2_f17_1_rapid_audio_toggle_6x_stays_synced(ctx: TestContext) -> None:
    page = ctx.page
    btn = page.locator(DOM["btn_audio"])
    assert get_state(page)["audioEnabled"] is False
    for _ in range(6):
        btn.click()
        time.sleep(0.04)
    wait_raf(page, 2)
    assert get_state(page)["audioEnabled"] is False
    assert btn.get_attribute("aria-pressed") == "false"


def test_t2_f17_2_missing_audiocontext_degrades_gracefully(ctx: TestContext) -> None:
    with ctx.fresh_context(block_audio=True, allow_console_errors=True) as (page, _tracker):
        page.locator(DOM["btn_audio"]).click()
        wait_frames(page, 2)
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)


def test_t2_f17_3_keyboard_enter_space_toggles_audio(ctx: TestContext) -> None:
    page = ctx.page
    btn = page.locator(DOM["btn_audio"])
    btn.focus()
    page.keyboard.press("Enter")
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Enter audio on")
    assert btn.get_attribute("aria-pressed") == "true"

    btn.focus()
    page.keyboard.press("Space")
    wait_until(lambda: get_state(page)["audioEnabled"] is False, timeout=3.0, message="Space audio off")
    assert btn.get_attribute("aria-pressed") == "false"


def test_t2_f17_4_audio_state_persists_across_modals(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["btn_audio"]).click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="audio on")
    for nav_sel, pid in ((DOM["nav_resume"], "resume"), (DOM["nav_map"], "map")):
        page.locator(nav_sel).click()
        wait_panel_open(page, expected_panel=pid, timeout=4.5)
        assert get_state(page)["audioEnabled"] is True
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)
    assert get_state(page)["audioEnabled"] is True


def test_t2_f17_5_mobile_starts_muted_zero_autoplay_error(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        assert get_state(page)["audioEnabled"] is False


# ===========================================================================
# F18 — Adaptive Quality & Thermal Boundaries (5 tests)
# ===========================================================================


def test_t2_f18_1_rapid_quality_cycle_6x_no_errors(ctx: TestContext) -> None:
    page = ctx.page
    q0 = normalize_quality(get_state(page))
    for _ in range(6):
        page.locator(DOM["btn_quality"]).click()
        time.sleep(0.06)
    wait_frames(page, 3)
    q_final = normalize_quality(get_state(page))
    assert q_final == q0, f"6 clicks should wrap back to '{q0}', got '{q_final}'"
    assert_quality_button_matches(page, q_final)


def test_t2_f18_2_visibility_hidden_pause_resume_no_dt_spike(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        set_document_hidden(page, True)
        time.sleep(1.4)
        set_document_hidden(page, False)
        wait_frames(page, 4)
        st = get_state(page)
        assert_finite_camera(st)
        assert math.isfinite(st["stats"]["fps"]) and st["stats"]["fps"] >= 0
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T2_F18_2")


def test_t2_f18_3_webglcontextlost_handled_gracefully(ctx: TestContext) -> None:
    with ctx.fresh_context(allow_console_errors=True) as (page, _tracker):
        page.evaluate(
            """() => {
                const c = document.querySelector('#camp-canvas');
                const ev = new Event('webglcontextlost', { cancelable: true });
                c.dispatchEvent(ev);
            }"""
        )
        time.sleep(0.3)
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)


def test_t2_f18_4_quality_persists_across_panels(ctx: TestContext) -> None:
    page = ctx.page
    cycle_quality_to(page, "eco")
    for nav_sel, pid in ((DOM["nav_map"], "map"), (DOM["nav_personal"], "personal")):
        page.locator(nav_sel).click()
        wait_panel_open(page, expected_panel=pid, timeout=4.5)
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)
    assert normalize_quality(get_state(page)) == "eco"


def test_t2_f18_5_eco_mode_functional_on_mobile(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        cycle_quality_to(page, "eco")
        wait_frames(page, 4)
        st = get_state(page)
        assert 1 <= int(st["stats"]["drawCalls"]) < 65
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T2_F18_5_mobile_eco")


# ===========================================================================
# F19 — Accessibility, Keyboard Nav & Fallback Boundaries (5 tests)
# ===========================================================================


def test_t2_f19_1_esc_priority_modal_first_uv_second(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.setUv(true)")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on")
    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)

    page.keyboard.press("Escape")
    wait_panel_closed(page, timeout=4.0)
    assert get_state(page)["uvActive"] is True, "First Esc should close modal ONLY without holstering UV"

    page.keyboard.press("Escape")
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.5, message="Second Esc did not holster UV")


def test_t2_f19_2_arrows_wasd_blocked_while_modal_open(ctx: TestContext) -> None:
    page = ctx.page
    page.locator(DOM["nav_writings"]).click()
    wait_panel_open(page, expected_panel="writings", timeout=4.5)
    wait_until(lambda: get_state(page)["mode"] != "transitioning", timeout=4.5, message="settle")
    cam0 = get_state(page)["camera"]
    yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])

    for key in ("ArrowRight", "ArrowUp", "d", "w"):
        for _ in range(4):
            page.keyboard.press(key)
    wait_frames(page, 3)

    cam1 = get_state(page)["camera"]
    assert angular_diff_deg(cam1["yawDeg"], yaw0) < 0.8 and abs(float(cam1["pitchDeg"]) - pitch0) < 0.8, (
        f"Keyboard look keys rotated camera while modal was open: ({yaw0},{pitch0}) -> ({cam1['yawDeg']},{cam1['pitchDeg']})"
    )


def test_t2_f19_3_tab_reaches_nav_and_modal_close(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => document.activeElement?.blur?.()")
    nav_hits: set[str] = set()
    for _ in range(15):
        page.keyboard.press("Tab")
        fid = page.evaluate("() => document.activeElement?.id || ''")
        if fid.startswith(("nav-", "btn-")):
            nav_hits.add(fid)
    assert len(nav_hits) >= 2, f"Tab traversal did not reach >=2 #top-nav controls: {nav_hits!r}"

    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    hit_close = False
    for _ in range(15):
        if page.evaluate("() => document.activeElement?.id === 'panel-close'"):
            hit_close = True
            break
        page.keyboard.press("Tab")
    assert hit_close, "Tab traversal inside open modal did not reach #panel-close"


def test_t2_f19_4_reduced_motion_full_navigation_clean(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        page.keyboard.press("u")
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on reduced motion")
        for nav_sel, pid in ((DOM["nav_writings"], "writings"), (DOM["nav_resume"], "resume"), (DOM["nav_map"], "map")):
            page.locator(nav_sel).click()
            wait_panel_open(page, expected_panel=pid, timeout=3.5)
            page.keyboard.press("Escape")
            wait_panel_closed(page, timeout=3.5)


def test_t2_f19_5_all_panel_images_have_non_empty_alt(ctx: TestContext) -> None:
    page = ctx.page
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    total_imgs = 0
    missing_alt: list[str] = []

    def _audit_imgs(label: str) -> None:
        nonlocal total_imgs
        items = page.evaluate(
            """() => Array.from(document.querySelectorAll('#panel-body img')).map(im => ({
                src: im.getAttribute('src') || '',
                alt: (im.getAttribute('alt') || '').trim(),
            }))"""
        )
        total_imgs += len(items)
        for it in items:
            if not it["alt"]:
                missing_alt.append(f"{label}: {it['src']}")

    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    _audit_imgs("personal")
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)

    page.locator(DOM["nav_writings"]).click()
    wait_panel_open(page, expected_panel="writings", timeout=4.5)
    _audit_imgs("writings-index")
    click_writing_by_title(page, idx["posts"][0]["title"])
    wait_until(lambda: get_state(page).get("activeWritingSlug") == idx["posts"][0]["slug"], timeout=4.5, message="essay")
    _audit_imgs("writings-essay")
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)

    proj_pin = next((p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly")), None)
    if proj_pin is not None:
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, proj_pin)
        _audit_imgs("map-project")
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

    assert total_imgs >= 2, f"Expected >=2 images across panels, found {total_imgs}"
    assert missing_alt == [], f"Images missing non-empty alt attributes: {missing_alt!r}"


# ===========================================================================
# F20 — Data-Driven Content Engine Boundaries (5 tests)
# ===========================================================================


def test_t2_f20_1_aborted_markdown_fetch_graceful_fallback(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")

    def _abort_md(route: Any) -> None:
        route.abort("failed")

    with ctx.fresh_context(routes=[("**/content/writings/*.md", _abort_md)], allow_console_errors=True) as (
        page,
        _tracker,
    ):
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, idx["posts"][0]["title"])
        time.sleep(0.45)
        body_txt = (page.locator(DOM["panel_body"]).inner_text() or "").strip()
        assert len(body_txt) >= 15, f"Expected graceful fallback/error message on aborted .md fetch, got {body_txt!r}"
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)


def test_t2_f20_2_missing_optional_image_fields_render_cleanly(ctx: TestContext) -> None:
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    modified = json.loads(json.dumps(projects))
    proj_pin = next(p for p in modified["pins"] if p.get("type") == "project" and not p.get("uvOnly"))
    proj_pin["image"] = ""

    def _serve_proj(route: Any) -> None:
        route.fulfill(status=200, content_type="application/json; charset=utf-8", body=json.dumps(modified))

    with ctx.fresh_context(routes=[("**/content/projects.json", _serve_proj)]) as (page, _tracker):
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, proj_pin)
        assert proj_pin["summary"][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        broken_visible_imgs = page.evaluate(
            """() => Array.from(document.querySelectorAll('#panel-body img')).filter(im => {
                const cs = getComputedStyle(im);
                return cs.display !== 'none' && im.complete && im.naturalWidth === 0;
            }).length"""
        )
        assert broken_visible_imgs == 0, "Empty image field rendered a broken visible <img> frame"


def test_t2_f20_3_xss_in_markdown_never_executes(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    payload = (
        "---\n"
        f'title: "{post["title"]}"\n'
        'date: "2026-02-01"\n'
        'category: "Audit"\n'
        'readTime: "1 min"\n'
        'excerpt: "SVG XSS probe"\n'
        "---\n\n"
        '<svg onload="window.__XSS__=1"></svg>\n'
        '<a href="javascript:window.__XSS__=1">evil link</a>\n'
        "<script>window.__XSS__=1</script>\n\n"
        "Verified sanitized content.\n"
    )

    def _serve_xss(route: Any) -> None:
        route.fulfill(status=200, content_type="text/markdown; charset=utf-8", body=payload)

    with ctx.fresh_context(routes=[("**/content/writings/*.md", _serve_xss)], allow_console_errors=True) as (
        page,
        _tracker,
    ):
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, post["title"])
        wait_until(
            lambda: "verified sanitized content." in (page.locator(DOM["panel_body"]).inner_text() or "").lower(),
            timeout=4.5,
            message="Markdown essay did not render",
        )
        res = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                return {
                    xss: Boolean(window.__XSS__),
                    scripts: b.querySelectorAll('script').length,
                    onloads: b.querySelectorAll('[onload]').length,
                    jsLinks: b.querySelectorAll('a[href^="javascript:"]').length,
                };
            }"""
        )
        assert res == {"xss": False, "scripts": 0, "onloads": 0, "jsLinks": 0}, f"XSS leaked: {res!r}"


def test_t2_f20_4_special_html_chars_escaped_in_json_text(ctx: TestContext) -> None:
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    modified = json.loads(json.dumps(site))
    probe = 'Camp & Ridge <50m> "quoted" \'ok\''
    modified["bioParagraphs"][0] = probe

    def _serve_site(route: Any) -> None:
        route.fulfill(status=200, content_type="application/json; charset=utf-8", body=json.dumps(modified))

    with ctx.fresh_context(routes=[("**/content/site.json", _serve_site)]) as (page, _tracker):
        page.locator(DOM["nav_personal"]).click()
        wait_panel_open(page, expected_panel="personal", timeout=4.5)
        body_text = page.locator(DOM["panel_body"]).inner_text()
        assert "Camp & Ridge <50m>" in body_text, f"Special HTML chars were not escaped safely in bio: {body_text[:200]!r}"


def test_t2_f20_5_dist_zero_external_cdn_dependencies(ctx: TestContext) -> None:
    html = (ctx.dist_dir / "index.html").read_text(encoding="utf-8")
    ext_tags = re.findall(r"""<(?:script|link)\b[^>]*(?:src|href)=["']((?:https?:)?//[^"']+)["']""", html, flags=re.IGNORECASE)
    assert ext_tags == [], f"dist/index.html contains external CDN dependencies: {ext_tags!r}"


# ===========================================================================
# F21 — Owner Guide & Docs Boundaries (5 tests)
# ===========================================================================


def test_t2_f21_1_guide_has_troubleshooting_section(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    assert re.search(r"(?i)(troubleshoot|common mistakes|quick fixes|won't load|not showing|broken image)", guide), (
        "CUSTOMIZATION_GUIDE.md missing a troubleshooting / common mistakes section"
    )


def test_t2_f21_2_guide_mentions_zero_deleted_v1_targets(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    bad = re.findall(r"`(?:app\.js|data\.js|styles\.css)`", guide)
    assert bad == [], f"CUSTOMIZATION_GUIDE.md references deleted legacy v1 files: {bad!r}"


def test_t2_f21_3_guide_and_readme_zero_cringe(ctx: TestContext) -> None:
    files = [ctx.project_root / "CUSTOMIZATION_GUIDE.md", ctx.project_root / "README.md"]
    violations = scan_files_for_patterns(files)
    assert violations == [], "Banned anti-cringe phrases in docs:\n" + "\n".join(violations)
    placeholder_re = re.compile(r"\b(?:TODO|FIXME|TBD|XXX)\b|lorem\s+ipsum", re.IGNORECASE)
    placeholder_hits: list[str] = []
    for doc_path in files:
        for lineno, line in enumerate(doc_path.read_text(encoding="utf-8").splitlines(), start=1):
            match = placeholder_re.search(line)
            if match:
                placeholder_hits.append(f"{doc_path.name}:{lineno}: '{match.group(0)}' in {line.strip()[:80]}")
    assert placeholder_hits == [], "Unfinished placeholder tokens found in owner docs:\n" + "\n".join(placeholder_hits)


def test_t2_f21_4_readme_links_guide_and_scripts_match_package_json(ctx: TestContext) -> None:
    readme = (ctx.project_root / "README.md").read_text(encoding="utf-8")
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    pkg = json.loads((ctx.project_root / "package.json").read_text(encoding="utf-8"))
    scripts = set((pkg.get("scripts") or {}).keys())
    assert "CUSTOMIZATION_GUIDE.md" in readme, "README.md must link to CUSTOMIZATION_GUIDE.md"
    for doc_name, content in (("README.md", readme), ("CUSTOMIZATION_GUIDE.md", guide)):
        for cmd in re.findall(r"npm run ([a-zA-Z0-9:_-]+)", content):
            assert cmd in scripts, f"{doc_name} references 'npm run {cmd}' not found in package.json scripts {scripts!r}"


def test_t2_f21_5_guide_documented_json_keys_match_real_content(ctx: TestContext) -> None:
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")

    def _collect_json_keys(obj: Any) -> set[str]:
        found: set[str] = set()
        if isinstance(obj, dict):
            for k, v in obj.items():
                found.add(str(k))
                found |= _collect_json_keys(v)
        elif isinstance(obj, list):
            for item in obj:
                found |= _collect_json_keys(item)
        return found

    content_rel_paths = (
        "site.json",
        "resume.json",
        "projects.json",
        "dice.json",
        "secrets.json",
        "writings/index.json",
    )
    keys_by_file: dict[str, set[str]] = {}
    all_real_keys: set[str] = set()
    for rel in content_rel_paths:
        data = json.loads((ctx.project_root / "public" / "content" / rel).read_text(encoding="utf-8"))
        fkeys = _collect_json_keys(data)
        keys_by_file[rel] = fkeys
        all_real_keys |= fkeys

    # 1. Every fenced ```json``` example block in CUSTOMIZATION_GUIDE.md must be valid JSON
    #    and every key inside those blocks (plus inline `"key":` JSON snippets) must exist in public/content/*.json.
    json_blocks = re.findall(r"```json\s*\n(.*?)```", guide, flags=re.DOTALL)
    assert len(json_blocks) >= 2, f"Expected >=2 fenced JSON schema examples in CUSTOMIZATION_GUIDE.md, got {len(json_blocks)}"
    block_keys: set[str] = set()
    for idx, block in enumerate(json_blocks, start=1):
        try:
            parsed = json.loads(block)
        except json.JSONDecodeError as exc:
            raise AssertionError(f"CUSTOMIZATION_GUIDE.md fenced JSON block #{idx} is invalid JSON: {exc}") from exc
        block_keys |= _collect_json_keys(parsed)

    inline_kv_keys = set(re.findall(r'"([A-Za-z][A-Za-z0-9_]*)"\s*:', guide))
    documented_keys = block_keys | inline_kv_keys
    assert len(documented_keys) >= 20, (
        f"CUSTOMIZATION_GUIDE.md documented too few JSON schema keys ({len(documented_keys)}): {sorted(documented_keys)}"
    )
    stale_keys = sorted(documented_keys - all_real_keys)
    assert stale_keys == [], (
        f"CUSTOMIZATION_GUIDE.md documents JSON keys not present in any public/content/*.json: {stale_keys}"
    )

    # 2. Core schema keys for every content JSON file must exist BOTH in the real file AND in CUSTOMIZATION_GUIDE.md.
    core_schema_by_file = {
        "site.json": ("title", "name", "bioParagraphs", "interests", "gallery", "links"),
        "resume.json": ("headline", "summary", "experience", "education", "skills", "bookshelf"),
        "projects.json": ("mapTitle", "mapSubtitle", "pins", "mapPin", "uvOnly", "uvNote"),
        "dice.json": ("entries", "roll", "tag", "text"),
        "secrets.json": ("constellations", "stars", "edges", "woodsSecrets", "bearingDeg", "whisper", "note"),
        "writings/index.json": ("posts", "slug", "title", "date", "category", "readTime", "coverImage", "excerpt"),
    }
    for rel, required_keys in core_schema_by_file.items():
        for k in required_keys:
            assert k in keys_by_file[rel], f"public/content/{rel} missing required schema key '{k}'"
            assert re.search(rf"\b{re.escape(k)}\b", guide), (
                f"CUSTOMIZATION_GUIDE.md does not document key '{k}' from public/content/{rel}"
            )


# ===========================================================================
# F22 — Anti-Cringe Tone Boundaries (5 tests)
# ===========================================================================


def test_t2_f22_1_docs_zero_banned_phrases(ctx: TestContext) -> None:
    files = [ctx.project_root / "CUSTOMIZATION_GUIDE.md", ctx.project_root / "README.md"]
    assert all(f.is_file() for f in files)
    violations = scan_files_for_patterns(files, patterns=BANNED_ANTI_CRINGE_PATTERNS)
    assert violations == [], "Banned phrases found in docs:\n" + "\n".join(violations)


def test_t2_f22_2_dice_json_all_20_entries_clean(ctx: TestContext) -> None:
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    assert len(dice_data["entries"]) == 20
    text = "\n".join(f"{e['tag']} {e['text']}" for e in dice_data["entries"])
    assert find_cringe_matches(text) == []


def test_t2_f22_3_secrets_json_all_text_clean(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    chunks: list[str] = []
    for c in secrets["constellations"]:
        chunks.extend([str(c.get("name", "")), str(c.get("subtitle", "")), str(c.get("lore", ""))])
    for w in secrets["woodsSecrets"]:
        chunks.extend([str(w.get("name", "")), str(w.get("whisper", "")), str(w.get("note", ""))])
    assert find_cringe_matches("\n".join(chunks)) == []


def test_t2_f22_4_resume_json_zero_overthinking_skill(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    blob = json.dumps(resume)
    hits = find_cringe_matches(blob, is_resume=True)
    assert hits == [], f"Banned phrase or 'overthinking' skill found in resume.json: {hits!r}"


def test_t2_f22_5_zero_meta_jokes_mocking_old_3d_site(ctx: TestContext) -> None:
    files = (
        collect_text_files(ctx.project_root / "public" / "content")
        + collect_text_files(ctx.dist_dir / "content")
        + collect_text_files(ctx.project_root / "src")
    )
    guide = ctx.project_root / "CUSTOMIZATION_GUIDE.md"
    if guide.is_file():
        files.append(guide)
    violations = scan_files_for_patterns(files, patterns=META_JOKE_PATTERNS)
    assert violations == [], "Legacy meta-jokes found in site content/source:\n" + "\n".join(violations)


# ===========================================================================
# Registry (Exactly 110 Tier 2 Tests: 5 per Feature x F1–F22)
# ===========================================================================


def get_tests() -> list[TestCase]:
    return [
        # F1
        TestCase("T2_F01_1", 2, ("F1",), "Rapid F hotkey burst stays deterministic & in valid enum", test_t2_f01_1_rapid_f_bursts_deterministic_valid_enum, "desktop"),
        TestCase("T2_F01_2", 2, ("F1",), "Smolder -> steady recovery restores warm campfire pixels", test_t2_f01_2_smolder_to_steady_recovery, "desktop"),
        TestCase("T2_F01_3", 2, ("F1",), "Clicking 3D campfire blocked while modal is open", test_t2_f01_3_campfire_click_blocked_while_modal_open, "desktop"),
        TestCase("T2_F01_4", 2, ("F1",), "Campfire state persists across modal open/close", test_t2_f01_4_fire_state_persists_across_modal_open_close, "desktop"),
        TestCase("T2_F01_5", 2, ("F1",), "Visual brightness shifts between stoked and smolder", test_t2_f01_5_visual_brightness_shift_stoked_vs_smolder, "desktop"),
        # F2
        TestCase("T2_F02_1", 2, ("F2",), "Extreme yaw wraps (360/-360/1080/-900) stay finite", test_t2_f02_1_extreme_yaw_wrap_finite, "desktop"),
        TestCase("T2_F02_2", 2, ("F2",), "stats.fps remains finite non-negative with drawCalls < 65", test_t2_f02_2_stats_fps_finite_non_negative, "desktop"),
        TestCase("T2_F02_3", 2, ("F2",), "Full 360° drag rotation produces zero NaN camera vectors", test_t2_f02_3_full_drag_rotation_no_nan_vectors, "desktop"),
        TestCase("T2_F02_4", 2, ("F2",), "Viewport resize keeps canvas covering full screen cleanly", test_t2_f02_4_viewport_resize_no_letterbox_bars, "fresh"),
        TestCase("T2_F02_5", 2, ("F2",), "High-altitude lookup shows dark night sky without clipping void", test_t2_f02_5_high_altitude_lookup_no_clipping_void, "desktop"),
        # F3
        TestCase("T2_F03_1", 2, ("F3",), "Pointer drag <8px counts as click and opens prop modal", test_t2_f03_1_drag_under_8px_counts_as_click, "desktop"),
        TestCase("T2_F03_2", 2, ("F3",), "Pointer drag >=40px on prop pans camera without opening modal", test_t2_f03_2_drag_over_40px_on_prop_does_not_open_modal, "desktop"),
        TestCase("T2_F03_3", 2, ("F3",), "Vertical pitch clamps safely at lower bound (~ -14°)", test_t2_f03_3_pitch_clamps_at_lower_bound_minus_14, "desktop"),
        TestCase("T2_F03_4", 2, ("F3",), "Vertical pitch clamps safely at upper bound (~ +72°)", test_t2_f03_4_pitch_clamps_at_upper_bound_plus_72, "desktop"),
        TestCase("T2_F03_5", 2, ("F3",), "Excessive wheel zoom clamps inside safe clearing bounds", test_t2_f03_5_excessive_wheel_zoom_clamps_safely, "desktop"),
        # F4
        TestCase("T2_F04_1", 2, ("F4",), "Narrow 375x667 viewport has zero horizontal overflow", test_t2_f04_1_narrow_375x667_zero_horizontal_overflow, "fresh"),
        TestCase("T2_F04_2", 2, ("F4",), "Landscape 844x390 resize preserves canvas & HUD access", test_t2_f04_2_landscape_844x390_resize_intact, "fresh"),
        TestCase("T2_F04_3", 2, ("F4",), "Scrolling open mobile modal does not pan 3D background", test_t2_f04_3_mobile_modal_scroll_does_not_pan_canvas, "fresh"),
        TestCase("T2_F04_4", 2, ("F4",), "Mobile touch tap (<8px) opens prop vs drag (>30px) pans", test_t2_f04_4_mobile_tap_vs_drag_disambiguation, "fresh"),
        TestCase("T2_F04_5", 2, ("F4",), "Closing mobile modal restores dock & touch pan", test_t2_f04_5_mobile_close_modal_restores_dock_and_pan, "fresh"),
        # F5
        TestCase("T2_F05_1", 2, ("F5",), "Rapid prop switches tent->journal->map cancel prior tweens", test_t2_f05_1_rapid_prop_switch_cancels_tween_cleanly, "desktop"),
        TestCase("T2_F05_2", 2, ("F5",), "Calling focusProp on already-focused prop is idempotent", test_t2_f05_2_focus_already_focused_prop_idempotent, "desktop"),
        TestCase("T2_F05_3", 2, ("F5",), "prefers-reduced-motion snaps focus swiftly without hang", test_t2_f05_3_reduced_motion_snaps_swiftly, "fresh"),
        TestCase("T2_F05_4", 2, ("F5",), "Esc mid-transition cancels cleanly back to free mode", test_t2_f05_4_esc_mid_transition_cancels_to_free, "desktop"),
        TestCase("T2_F05_5", 2, ("F5",), "Invalid propId to focusProp does not crash app", test_t2_f05_5_invalid_prop_id_does_not_crash, "desktop"),
        # F6
        TestCase("T2_F06_1", 2, ("F6",), "Broken gallery image route degrades gracefully without pageerror", test_t2_f06_1_broken_gallery_image_degrades_gracefully, "fresh", expect_errors=True),
        TestCase("T2_F06_2", 2, ("F6",), "#panel-close restores activePanel to null", test_t2_f06_2_panel_close_button_restores_null_panel, "desktop"),
        TestCase("T2_F06_3", 2, ("F6",), "Backdrop click outside modal closes Personal panel", test_t2_f06_3_backdrop_click_closes_personal_panel, "desktop"),
        TestCase("T2_F06_4", 2, ("F6",), "Personal panel blocks click-through to 3D Journal behind it", test_t2_f06_4_personal_panel_blocks_3d_click_through, "desktop"),
        TestCase("T2_F06_5", 2, ("F6",), "#personal hash deep link opens Personal panel on cold load", test_t2_f06_5_personal_hash_deep_link_on_fresh_load, "fresh"),
        # F7
        TestCase("T2_F07_1", 2, ("F7",), "@media print renders visible dark-on-light Resume body", test_t2_f07_1_print_media_renders_readable_resume_body, "fresh"),
        TestCase("T2_F07_2", 2, ("F7",), "#resume hash deep link opens Resume on cold load", test_t2_f07_2_resume_hash_deep_link_on_fresh_load, "fresh"),
        TestCase("T2_F07_3", 2, ("F7",), "Resume panel blocks 3D click-through to campfire", test_t2_f07_3_resume_panel_blocks_3d_click_through, "desktop"),
        TestCase("T2_F07_4", 2, ("F7",), "Esc closes deep-linked Resume & clears #resume hash", test_t2_f07_4_esc_closes_resume_and_clears_hash, "fresh"),
        TestCase("T2_F07_5", 2, ("F7",), "Resume contains zero banned skills like overthinking/goblin", test_t2_f07_5_resume_zero_cringe_skills_or_copy, "desktop"),
        # F8
        TestCase("T2_F08_1", 2, ("F8",), "#writings hash deep link opens Writings index on cold load", test_t2_f08_1_writings_hash_deep_link_opens_index, "fresh"),
        TestCase("T2_F08_2", 2, ("F8",), "#writings/<slug> deep link opens exact essay directly", test_t2_f08_2_writings_slug_deep_link_opens_essay, "fresh"),
        TestCase("T2_F08_3", 2, ("F8",), "Unknown #writings slug falls back to Writings index cleanly", test_t2_f08_3_unknown_slug_falls_back_to_writings_index, "fresh", expect_errors=True),
        TestCase("T2_F08_4", 2, ("F8",), "XSS payload in Markdown is sanitized & never executes", test_t2_f08_4_xss_payload_sanitized_in_markdown, "fresh", expect_errors=True),
        TestCase("T2_F08_5", 2, ("F8",), "Back-to-index button returns cleanly to Writings list", test_t2_f08_5_back_to_index_returns_to_list, "desktop"),
        # F9
        TestCase("T2_F09_1", 2, ("F9",), "Forced rollD20(20) settles on 20 & renders Nat-20 oracle", test_t2_f09_1_forced_nat_20_crit_clean, "desktop"),
        TestCase("T2_F09_2", 2, ("F9",), "Forced rollD20(1) settles on 1 with zero cringe copy", test_t2_f09_2_forced_nat_1_zero_cringe, "desktop"),
        TestCase("T2_F09_3", 2, ("F9",), "Rapid R spam is debounced without corrupting rollHistory", test_t2_f09_3_rapid_roll_spam_debounced, "desktop"),
        TestCase("T2_F09_4", 2, ("F9",), "dice.json has all 20 entries (1..20) with zero cringe", test_t2_f09_4_dice_json_complete_1_to_20_zero_cringe, "static"),
        TestCase("T2_F09_5", 2, ("F9",), "#dice hash deep link opens Dice panel on cold load", test_t2_f09_5_dice_hash_deep_link_on_fresh_load, "fresh"),
        # F10
        TestCase("T2_F10_1", 2, ("F10",), "Dismissing active Topo Map pin keeps Map modal open", test_t2_f10_1_dismiss_active_pin_popover_cleanly, "desktop"),
        TestCase("T2_F10_2", 2, ("F10",), "In-map UV trail toggle reveals UV-only secret pin/note", test_t2_f10_2_in_map_uv_trail_toggle_reveals_secret_pin, "desktop"),
        TestCase("T2_F10_3", 2, ("F10",), "#map hash deep link opens Topo Map on cold load", test_t2_f10_3_map_hash_deep_link_on_fresh_load, "fresh"),
        TestCase("T2_F10_4", 2, ("F10",), "Topo Map & pin detail fit mobile 390x844 with zero overflow", test_t2_f10_4_map_mobile_390x844_zero_overflow, "fresh"),
        TestCase("T2_F10_5", 2, ("F10",), "Broken project pin image degrades gracefully without pageerror", test_t2_f10_5_broken_project_image_degrades_gracefully, "fresh", expect_errors=True),
        # F11
        TestCase("T2_F11_1", 2, ("F11",), "setFullUv(true/false) toggles Full UV accessibility mode", test_t2_f11_1_full_uv_accessibility_toggle, "desktop"),
        TestCase("T2_F11_2", 2, ("F11",), "Esc holsters UV flashlight when no modal is open", test_t2_f11_2_esc_holsters_uv_when_no_modal_open, "desktop"),
        TestCase("T2_F11_3", 2, ("F11",), "Holstering restores log flashlight for second 3D pickup", test_t2_f11_3_pickup_and_holster_restores_log_state, "desktop"),
        TestCase("T2_F11_4", 2, ("F11",), "Opening & closing modal preserves active UV flashlight state", test_t2_f11_4_uv_preserved_across_modal_open_close, "desktop"),
        TestCase("T2_F11_5", 2, ("F11",), "Rapid 9x U hotkey stress keeps uvActive & aria-pressed synced", test_t2_f11_5_rapid_u_toggle_stress_no_desync, "desktop"),
        # F12
        TestCase("T2_F12_1", 2, ("F12",), "Sweeping UV away smoothly fades constellation reveal down", test_t2_f12_1_moving_uv_away_fades_constellation_down, "desktop"),
        TestCase("T2_F12_2", 2, ("F12",), "Full UV mode illuminates all 5 constellations simultaneously", test_t2_f12_2_full_uv_illuminates_all_constellations, "desktop"),
        TestCase("T2_F12_3", 2, ("F12",), "All constellation stars in secrets.json have elDeg in (0, 90]", test_t2_f12_3_constellation_stars_above_horizon_bounds, "static"),
        TestCase("T2_F12_4", 2, ("F12",), "Repeated UV reveal/fade sweeps stay stable & error-free", test_t2_f12_4_repeated_uv_sweeps_stable, "desktop"),
        TestCase("T2_F12_5", 2, ("F12",), "All constellation edges reference valid distinct star indices", test_t2_f12_5_constellation_edges_valid_star_indices, "static"),
        # F13
        TestCase("T2_F13_1", 2, ("F13",), "12x rapid triggerShootingStar() stays pool-bounded & cleans up", test_t2_f13_1_burst_triggers_bounded_by_pool, "desktop"),
        TestCase("T2_F13_2", 2, ("F13",), "prefers-reduced-motion suppresses or bounds shooting stars", test_t2_f13_2_reduced_motion_bounds_meteors, "fresh"),
        TestCase("T2_F13_3", 2, ("F13",), "document.hidden pause prevents meteor burst on tab return", test_t2_f13_3_visibility_hidden_pauses_meteor_pileup, "fresh"),
        TestCase("T2_F13_4", 2, ("F13",), "High-pitch lookup during active meteor renders error-free", test_t2_f13_4_high_sky_lookup_during_meteor_no_errors, "desktop"),
        TestCase("T2_F13_5", 2, ("F13",), "Sequential shooting star triggers recycle pool cleanly", test_t2_f13_5_sequential_retriggers_recycle_pool, "desktop"),
        # F14
        TestCase("T2_F14_1", 2, ("F14",), "Sweeping UV away fades woods eyes back to hidden", test_t2_f14_1_moving_uv_away_fades_eyes, "desktop"),
        TestCase("T2_F14_2", 2, ("F14",), "All woods eyes sit at treeline perimeter (9 <= dist <= 20)", test_t2_f14_2_eyes_anchored_at_treeline_perimeter, "static"),
        TestCase("T2_F14_3", 2, ("F14",), "Turning UV off hides illuminated treeline eyes cleanly", test_t2_f14_3_uv_off_hides_eyes, "desktop"),
        TestCase("T2_F14_4", 2, ("F14",), "Re-illuminating eyes never duplicates discoveredIds", test_t2_f14_4_eyes_discovery_no_duplicate_ids, "desktop", hard_reset=True),
        TestCase("T2_F14_5", 2, ("F14",), "Sweeping across all treeline eye pairs succeeds error-free", test_t2_f14_5_rapid_sweep_across_all_eye_pairs, "desktop"),
        # F15
        TestCase("T2_F15_1", 2, ("F15",), "Staring at Dark Angels/Custodes in normal mode never discovers", test_t2_f15_1_normal_mode_staring_never_discovers_warhammer, "desktop", hard_reset=True),
        TestCase("T2_F15_2", 2, ("F15",), "Full UV reveals both Dark Angels and Custodes simultaneously", test_t2_f15_2_full_uv_reveals_both_warhammer_eggs, "desktop"),
        TestCase("T2_F15_3", 2, ("F15",), "Dark Angels & Custodes whispers/notes contain zero cringe", test_t2_f15_3_warhammer_copy_zero_cringe, "desktop"),
        TestCase("T2_F15_4", 2, ("F15",), "Turning UV off hides both Warhammer silhouettes cleanly", test_t2_f15_4_uv_off_hides_both_warhammer_eggs, "desktop"),
        TestCase("T2_F15_5", 2, ("F15",), "Discovering both Warhammer eggs twice yields unique IDs", test_t2_f15_5_discovering_both_unique_no_duplicates, "desktop", hard_reset=True),
        # F16
        TestCase("T2_F16_1", 2, ("F16",), "Empty optional whisper field on secret never crashes UI", test_t2_f16_1_empty_optional_whisper_does_not_crash, "fresh"),
        TestCase("T2_F16_2", 2, ("F16",), "Sweeping UV over all 5 camp props produces zero warnings", test_t2_f16_2_sweep_uv_over_all_camp_props_zero_warnings, "desktop"),
        TestCase("T2_F16_3", 2, ("F16",), "Toggling Full UV off leaves zero orphaned overlay or reveals", test_t2_f16_3_full_uv_off_leaves_no_orphaned_overlay, "desktop"),
        TestCase("T2_F16_4", 2, ("F16",), "All constellation & woods secret IDs in secrets.json unique", test_t2_f16_4_secrets_json_all_ids_unique, "static"),
        TestCase("T2_F16_5", 2, ("F16",), "dist/content/secrets.json matches public/content/secrets.json", test_t2_f16_5_dist_secrets_matches_public_secrets, "static"),
        # F17
        TestCase("T2_F17_1", 2, ("F17",), "Rapid 6x audio toggle stays synced & error-free", test_t2_f17_1_rapid_audio_toggle_6x_stays_synced, "desktop"),
        TestCase("T2_F17_2", 2, ("F17",), "Missing AudioContext degrades gracefully without pageerror", test_t2_f17_2_missing_audiocontext_degrades_gracefully, "fresh", expect_errors=True),
        TestCase("T2_F17_3", 2, ("F17",), "Keyboard Enter & Space toggle #btn-audio accurately", test_t2_f17_3_keyboard_enter_space_toggles_audio, "desktop"),
        TestCase("T2_F17_4", 2, ("F17",), "audioEnabled persists cleanly across opening/closing modals", test_t2_f17_4_audio_state_persists_across_modals, "desktop"),
        TestCase("T2_F17_5", 2, ("F17",), "Mobile context starts muted with zero autoplay errors", test_t2_f17_5_mobile_starts_muted_zero_autoplay_error, "fresh"),
        # F18
        TestCase("T2_F18_1", 2, ("F18",), "Rapid 6x quality cycling wraps cleanly with zero WebGL errors", test_t2_f18_1_rapid_quality_cycle_6x_no_errors, "desktop"),
        TestCase("T2_F18_2", 2, ("F18",), "visibilitychange pause/resume avoids NaN or dt explosion", test_t2_f18_2_visibility_hidden_pause_resume_no_dt_spike, "fresh"),
        TestCase("T2_F18_3", 2, ("F18",), "Simulated webglcontextlost handled without uncaught pageerror", test_t2_f18_3_webglcontextlost_handled_gracefully, "fresh", expect_errors=True),
        TestCase("T2_F18_4", 2, ("F18",), "Eco quality mode persists across opening/closing panels", test_t2_f18_4_quality_persists_across_panels, "desktop"),
        TestCase("T2_F18_5", 2, ("F18",), "Eco quality mode renders non-blank <65 drawCalls on mobile", test_t2_f18_5_eco_mode_functional_on_mobile, "fresh"),
        # F19
        TestCase("T2_F19_1", 2, ("F19",), "Esc priority closes modal first, holsters UV on second Esc", test_t2_f19_1_esc_priority_modal_first_uv_second, "desktop"),
        TestCase("T2_F19_2", 2, ("F19",), "Arrows & WASD do not rotate camera while modal is open", test_t2_f19_2_arrows_wasd_blocked_while_modal_open, "desktop"),
        TestCase("T2_F19_3", 2, ("F19",), "Tab reaches top-nav controls and modal #panel-close", test_t2_f19_3_tab_reaches_nav_and_modal_close, "desktop"),
        TestCase("T2_F19_4", 2, ("F19",), "prefers-reduced-motion navigates UV & panels cleanly", test_t2_f19_4_reduced_motion_full_navigation_clean, "fresh"),
        TestCase("T2_F19_5", 2, ("F19",), "All <img> elements inside open panels have non-empty alt", test_t2_f19_5_all_panel_images_have_non_empty_alt, "desktop"),
        # F20
        TestCase("T2_F20_1", 2, ("F20",), "Aborted writing .md fetch renders graceful notice without crash", test_t2_f20_1_aborted_markdown_fetch_graceful_fallback, "fresh", expect_errors=True),
        TestCase("T2_F20_2", 2, ("F20",), "Empty optional project image field renders cleanly", test_t2_f20_2_missing_optional_image_fields_render_cleanly, "fresh"),
        TestCase("T2_F20_3", 2, ("F20",), "SVG/javascript:/script XSS payloads never execute in Markdown", test_t2_f20_3_xss_in_markdown_never_executes, "fresh", expect_errors=True),
        TestCase("T2_F20_4", 2, ("F20",), "Special HTML chars (&, <, >) escape safely in JSON content", test_t2_f20_4_special_html_chars_escaped_in_json_text, "fresh"),
        TestCase("T2_F20_5", 2, ("F20",), "dist/index.html has zero external CDN runtime dependencies", test_t2_f20_5_dist_zero_external_cdn_dependencies, "static"),
        # F21
        TestCase("T2_F21_1", 2, ("F21",), "CUSTOMIZATION_GUIDE.md includes troubleshooting section", test_t2_f21_1_guide_has_troubleshooting_section, "static"),
        TestCase("T2_F21_2", 2, ("F21",), "Guide references zero deleted v1 files (app.js/data.js/styles.css)", test_t2_f21_2_guide_mentions_zero_deleted_v1_targets, "static"),
        TestCase("T2_F21_3", 2, ("F21",), "CUSTOMIZATION_GUIDE.md & README.md contain zero cringe", test_t2_f21_3_guide_and_readme_zero_cringe, "static"),
        TestCase("T2_F21_4", 2, ("F21",), "README links guide & all npm run scripts exist in package.json", test_t2_f21_4_readme_links_guide_and_scripts_match_package_json, "static"),
        TestCase("T2_F21_5", 2, ("F21",), "JSON schema keys documented in guide exist in public/content", test_t2_f21_5_guide_documented_json_keys_match_real_content, "static"),
        # F22
        TestCase("T2_F22_1", 2, ("F22",), "Docs contain zero banned anti-cringe phrases", test_t2_f22_1_docs_zero_banned_phrases, "static"),
        TestCase("T2_F22_2", 2, ("F22",), "All 20 dice.json entries pass anti-cringe audit", test_t2_f22_2_dice_json_all_20_entries_clean, "static"),
        TestCase("T2_F22_3", 2, ("F22",), "All secrets.json constellations & woods texts pass anti-cringe", test_t2_f22_3_secrets_json_all_text_clean, "static"),
        TestCase("T2_F22_4", 2, ("F22",), "resume.json contains zero 'overthinking' skill or banned phrases", test_t2_f22_4_resume_json_zero_overthinking_skill, "static"),
        TestCase("T2_F22_5", 2, ("F22",), "Zero meta-jokes mocking 40MB Three.js or old 3D game site", test_t2_f22_5_zero_meta_jokes_mocking_old_3d_site, "static"),
    ]
