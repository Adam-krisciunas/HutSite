"""Tier 3 E2E Tests — Cross-Feature Pairwise Combinations (26 tests: T3_P01–T3_P26).

Strict opaque-box discipline:
- Zero imports from src/**.
- Zero disk/HTTP reads at import time.
- Pooled desktop for state-clean tests; fresh BrowserContext for fresh-discovery,
  mobile touch, reduced motion, print media, WebGL-disabled, route-intercept, and resize tests.
"""

from __future__ import annotations

import math
import time
from typing import Any

from contracts import (
    DOM,
    TestCase,
    aim_uv_at_target,
    angular_diff_deg,
    assert_finite_camera,
    click_dice_roll_button,
    click_map_pin,
    click_mobile_dock_target,
    click_writing_by_title,
    cycle_quality_to,
    detect_vertical_drag_polarity,
    ensure_prop_clickable,
    find_cringe_matches,
    find_secret_ids_by_type,
    get_discovered_ids,
    get_shooting_star_count,
    get_state,
    http_get,
    load_dist_json,
    normalize_constellations,
    normalize_easter_eggs,
    normalize_fire_state,
    normalize_quality,
    set_document_hidden,
    toggle_map_uv_trail,
    wait_panel_closed,
    wait_panel_open,
    wait_raf,
    wait_until,
)
from harness import (
    TestContext,
    assert_non_blank,
    assert_rich_non_blank_png,
    capture_canvas_png,
    compute_png_mean_abs_diff,
    mouse_drag,
    region_warm_stats,
    touch_drag,
    wait_frames,
)


def test_t3_p01_uv_treeline_sweep_discovers_all_without_losing_firelight(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]

    with ctx.fresh_context() as (page, _tracker):
        st0 = get_state(page)
        assert normalize_fire_state(st0) == "steady"
        eggs0 = normalize_easter_eggs(st0)
        for sid in (eye_id, da_id, cu_id):
            assert eggs0[sid]["reveal"] < 0.1

        page.locator(DOM["btn_uv"]).click()
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV pickup via #btn-uv")
        assert page.locator(DOM["btn_uv"]).get_attribute("aria-pressed") == "true"

        for sid in (eye_id, da_id, cu_id):
            peak, _ = aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
            assert peak >= 0.4

        wait_until(
            lambda: da_id in get_discovered_ids(get_state(page)) and cu_id in get_discovered_ids(get_state(page)),
            timeout=4.0,
            message="Dark Angels and Custodes not both recorded in discoveredIds",
        )
        ids = get_discovered_ids(get_state(page))
        assert len(ids) == len(set(ids)), f"Duplicate discoveredIds: {ids!r}"

        page.evaluate("() => window.__NIGHT_CAMP__.resetCamera()")
        wait_until(lambda: get_state(page)["mode"] == "free", timeout=3.5, message="resetCamera free")
        wait_frames(page, 4)
        assert normalize_fire_state(get_state(page)) == "steady"
        cx, cy = ensure_prop_clickable(page, "campfire")
        warm = region_warm_stats(capture_canvas_png(page), cx, cy, half=95)
        assert warm["mean_r"] > warm["mean_b"] and warm["warm_count"] >= 10, (
            f"Campfire warm glow missing after UV treeline sweep: {warm}"
        )


def test_t3_p02_desktop_drag_upward_uv_reveals_constellations(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    assert normalize_constellations(get_state(page))[cid] < 0.1

    pol = detect_vertical_drag_polarity(page)
    page.evaluate("() => window.__NIGHT_CAMP__.setCameraAngles(0, 10)")
    wait_frames(page, 3)
    p0 = float(get_state(page)["camera"]["pitchDeg"])
    start_y = 200 if pol > 0 else 540
    end_y = 540 if pol > 0 else 200
    mouse_drag(page, 640, start_y, 640, end_y, steps=12)
    wait_frames(page, 4)
    time.sleep(0.2)
    p1 = float(get_state(page)["camera"]["pitchDeg"])
    assert p1 > p0 + 10.0, f"Desktop vertical drag did not pitch upward by >=10°: {p0:.1f} -> {p1:.1f}"

    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="U hotkey UV on")
    peak, _info = aim_uv_at_target(page, "constellation", cid, use_mouse=True, min_reveal=0.5, timeout=4.5)
    assert peak >= 0.5
    wait_frames(page, 4)
    sky_uv = capture_canvas_png(page)

    page.evaluate("() => window.__NIGHT_CAMP__.setUv(false)")
    wait_until(lambda: normalize_constellations(get_state(page))[cid] < 0.15, timeout=4.0, message="constellation fade")
    wait_frames(page, 4)
    sky_normal = capture_canvas_png(page)

    diff = compute_png_mean_abs_diff(sky_uv, sky_normal)
    assert diff >= 1.2, f"UV constellation sky did not visibly differ from normal sky at same angle: diff={diff:.2f}"


def test_t3_p03_uv_active_topo_map_secret_trail_and_restore(ctx: TestContext) -> None:
    page = ctx.page
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    uv_pin = next((p for p in projects["pins"] if p.get("uvOnly") is True), None)
    if uv_pin is None:
        uv_pin = next((p for p in projects["pins"] if str(p.get("uvNote", "")).strip()), None)
    assert uv_pin is not None

    page.locator(DOM["btn_uv"]).click()
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on")

    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    body = page.locator(DOM["panel_body"])
    body_text = body.inner_text().lower()
    marker = (uv_pin["title"] if uv_pin.get("uvOnly") else str(uv_pin.get("uvNote", ""))[:20]).lower()
    if marker not in body_text:
        toggle_map_uv_trail(page)
        wait_raf(page, 3)
        if not uv_pin.get("uvOnly"):
            click_map_pin(page, uv_pin)
    body_text_after = body.inner_text().lower()
    assert marker in body_text_after or str(uv_pin.get("code", "")).lower() in body_text_after, (
        f"UV secret trail/pin '{uv_pin['title']}' not revealed inside Topo Map"
    )

    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)
    assert get_state(page)["uvActive"] is True
    assert page.locator(DOM["btn_uv"]).get_attribute("aria-pressed") == "true"


def test_t3_p04_audio_stoke_campfire_and_nat20_crit_burst(ctx: TestContext) -> None:
    page = ctx.page
    assert get_state(page)["audioEnabled"] is False
    assert normalize_fire_state(get_state(page)) == "steady"

    page.locator(DOM["btn_audio"]).click()
    wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio on")
    assert page.locator(DOM["btn_audio"]).get_attribute("aria-pressed") == "true"

    page.keyboard.press("f")
    wait_until(lambda: normalize_fire_state(get_state(page)) == "stoked", timeout=3.0, message="Stoke campfire")

    page.locator(DOM["nav_dice"]).click()
    wait_panel_open(page, expected_panel="dice", timeout=4.5)
    prev_len = len(get_state(page).get("rollHistory") or [])
    page.evaluate("() => window.__NIGHT_CAMP__.rollD20(20)")
    st = wait_until(
        lambda: get_state(page)
        if get_state(page).get("lastRoll") == 20 and len(get_state(page).get("rollHistory") or []) == prev_len + 1
        else False,
        timeout=4.5,
        message="Forced Natural 20 did not settle",
    )
    assert st["audioEnabled"] is True
    assert normalize_fire_state(st) == "stoked"
    assert st["lastRoll"] == 20
    assert 20 in st["rollHistory"]


def test_t3_p05_mobile_touch_drag_360_look_around_non_blank(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        assert page.locator(DOM["mobile_dock"]).is_visible()
        ta = page.evaluate("() => getComputedStyle(document.querySelector('#camp-canvas')).touchAction")
        assert ta == "none"

        for step in range(4):
            yaw0 = float(get_state(page)["camera"]["yawDeg"])
            touch_drag(page, 60, 420, 330, 415, steps=12, step_delay_ms=16)
            wait_frames(page, 4)
            time.sleep(0.15)
            st = get_state(page)
            assert_finite_camera(st)
            yaw1 = float(st["camera"]["yawDeg"])
            assert angular_diff_deg(yaw1, yaw0) >= 10.0, (
                f"Mobile touch drag #{step + 1} changed yaw by <10°: {yaw0:.1f} -> {yaw1:.1f}"
            )
            png = capture_canvas_png(page)
            assert_rich_non_blank_png(
                png,
                min_file_bytes=4000,
                min_max_stddev=8.0,
                min_mean_luma=4.0,
                min_distinct_colors=20,
                min_non_black_ratio=0.05,
                label=f"T3_P05_quadrant_{step + 1}",
            )
            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 1


def test_t3_p06_rapid_focus_switch_tent_to_writings_cancels_tween(ctx: TestContext) -> None:
    page = ctx.page
    page.evaluate("() => window.__NIGHT_CAMP__.focusProp('tent')")
    time.sleep(0.05)
    page.locator(DOM["nav_writings"]).click()

    wait_panel_open(page, expected_panel="writings", timeout=4.5)
    time.sleep(0.8)
    st = get_state(page)
    assert st["activePanel"] == "writings", f"Cancelled tent tween overwrote activePanel: {st['activePanel']!r}"
    assert st["mode"] != "transitioning"

    page.keyboard.press("Escape")
    st_closed = wait_panel_closed(page, timeout=4.0, require_free=True)
    assert_finite_camera(st_closed)


def test_t3_p07_eco_quality_desktop_drag_look_and_zoom(ctx: TestContext) -> None:
    page = ctx.page
    cycle_quality_to(page, "eco")
    cam0 = get_state(page)["camera"]
    yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])

    mouse_drag(page, 540, 360, 720, 280, steps=10)
    page.mouse.move(640, 360)
    page.mouse.wheel(0, -300)
    page.mouse.wheel(0, 300)
    wait_frames(page, 4)

    st = get_state(page)
    assert normalize_quality(st) == "eco"
    assert 1 <= int(st["stats"]["drawCalls"]) < 65
    assert int(st["stats"]["triangles"]) > 0
    cam1 = assert_finite_camera(st)
    assert angular_diff_deg(cam1["yawDeg"], yaw0) > 2.0 or abs(float(cam1["pitchDeg"]) - pitch0) > 1.5
    assert_rich_non_blank_png(
        capture_canvas_png(page),
        min_file_bytes=5000,
        min_max_stddev=8.0,
        min_mean_luma=4.0,
        min_distinct_colors=20,
        min_non_black_ratio=0.05,
        label="T3_P07_eco",
    )


def test_t3_p08_resume_print_media_emulation_and_esc_restore(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    with ctx.fresh_context() as (page, _tracker):
        page.locator(DOM["nav_resume"]).click()
        wait_panel_open(page, expected_panel="resume", timeout=4.5)
        assert resume["headline"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()

        page.emulate_media(media="print")
        info = page.evaluate(
            """() => {
                const c = document.querySelector('#camp-canvas');
                const n = document.querySelector('#top-nav');
                const b = document.querySelector('#panel-body');
                return {
                    cDisp: getComputedStyle(c).display,
                    nDisp: getComputedStyle(n).display,
                    bDisp: getComputedStyle(b).display,
                    bH: b.getBoundingClientRect().height,
                };
            }"""
        )
        assert info["cDisp"] == "none" and info["nDisp"] == "none"
        assert info["bDisp"] != "none" and info["bH"] > 100

        page.emulate_media(media="screen")
        page.keyboard.press("Escape")
        wait_panel_closed(page, timeout=4.0, require_free=True)

        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        mouse_drag(page, 640, 360, 780, 360, steps=8)
        wait_frames(page, 4)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) >= 3.0


def test_t3_p09_keyboard_nav_and_esc_priority_modal_before_uv(ctx: TestContext) -> None:
    page = ctx.page
    page.keyboard.press("u")
    wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on via U")

    page.locator(DOM["nav_personal"]).focus()
    page.keyboard.press("Enter")
    wait_panel_open(page, expected_panel="personal", timeout=4.5)

    page.keyboard.press("Escape")
    wait_panel_closed(page, timeout=4.0)
    assert get_state(page)["uvActive"] is True, "First Esc must close modal ONLY without holstering UV"

    page.keyboard.press("Escape")
    wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.5, message="Second Esc must holster UV")
    assert get_state(page)["mode"] == "free"


def test_t3_p10_deep_link_writings_slug_and_esc_returns_free(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    with ctx.fresh_context(url_hash=f"#writings/{post['slug']}") as (page, _tracker):
        st = wait_panel_open(page, expected_panel="writings", timeout=5.0)
        assert st.get("activeWritingSlug") == post["slug"]
        assert post["title"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()

        page.keyboard.press("Escape")
        wait_panel_closed(page, timeout=4.0, require_free=True)
        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        mouse_drag(page, 640, 360, 780, 360, steps=8)
        wait_frames(page, 4)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) >= 3.0


def test_t3_p11_mobile_dock_d20_roll_no_overflow(ctx: TestContext) -> None:
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        click_mobile_dock_target(page, ["d20", "dice", "roll"])
        wait_panel_open(page, expected_panel="dice", timeout=4.5)
        h0 = len(get_state(page).get("rollHistory") or [])
        click_dice_roll_button(page)
        st = wait_until(
            lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
            timeout=4.5,
            message="Mobile dice roll button did not complete",
        )
        assert isinstance(st["lastRoll"], int) and 1 <= st["lastRoll"] <= 20
        assert len((page.locator(DOM["panel_body"]).inner_text() or "").strip()) >= 20
        ov = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                return {
                    docSw: document.documentElement.scrollWidth,
                    iw: window.innerWidth,
                    bodySw: b.scrollWidth,
                    bodyCw: b.clientWidth,
                };
            }"""
        )
        assert ov["docSw"] <= ov["iw"] + 1 and ov["bodySw"] <= ov["bodyCw"] + 3, f"Mobile D20 overflow: {ov}"


def test_t3_p12_broken_image_graceful_degradation_personal_and_map(ctx: TestContext) -> None:
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    proj_pin = next(p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly"))

    def _abort_images(route: Any) -> None:
        route.abort("failed")

    with ctx.fresh_context(routes=[("**/images/**", _abort_images)], allow_console_errors=True) as (page, _tracker):
        page.locator(DOM["nav_personal"]).click()
        wait_panel_open(page, expected_panel="personal", timeout=4.5)
        assert site["bioParagraphs"][0][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, proj_pin)
        assert proj_pin["summary"][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)


def test_t3_p13_quality_cycling_during_yaw_sweep(ctx: TestContext) -> None:
    page = ctx.page
    for target_q, yaw in (("high", 45), ("eco", 165), ("auto", 285)):
        cycle_quality_to(page, target_q)
        page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [yaw, 12])
        wait_frames(page, 4)
        st = get_state(page)
        assert normalize_quality(st) == target_q
        assert 1 <= int(st["stats"]["drawCalls"]) < 65
        assert int(st["stats"]["triangles"]) > 0
        assert st["webglAvailable"] is True
    assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="T3_P13_final")


def test_t3_p14_smolder_fire_audio_on_uv_warhammer_reveal(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]

    with ctx.fresh_context() as (page, _tracker):
        page.locator(DOM["btn_audio"]).click()
        wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Audio on")
        for _ in range(2):
            page.keyboard.press("f")
            wait_raf(page, 2)
        wait_until(lambda: normalize_fire_state(get_state(page)) == "smolder", timeout=3.0, message="Smolder fire")

        page.locator(DOM["btn_uv"]).click()
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on")
        for sid in (cu_id, da_id):
            peak, _ = aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
            assert peak >= 0.4
            wait_until(lambda s=sid: s in get_discovered_ids(get_state(page)), timeout=3.5, message=f"discover {sid}")

        st = get_state(page)
        assert normalize_fire_state(st) == "smolder" and st["audioEnabled"] is True
        assert len((page.locator(DOM["whisper_bar"]).inner_text() or "").strip()) >= 5


def test_t3_p15_resume_panel_and_print_view_anti_cringe_recruiter_audit(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    with ctx.fresh_context() as (page, _tracker):
        page.locator(DOM["nav_resume"]).click()
        wait_panel_open(page, expected_panel="resume", timeout=4.5)
        txt = page.locator(DOM["panel_body"]).inner_text()
        assert resume["headline"].lower() in txt.lower()
        assert resume["experience"][0]["role"].lower() in txt.lower()
        assert find_cringe_matches(txt, is_resume=True) == []
        assert page.locator(".uv-swap").count() == 0

        page.emulate_media(media="print")
        assert page.locator(DOM["panel_body"]).is_visible()
        assert page.locator(".uv-swap").count() == 0
        page.emulate_media(media="screen")


def test_t3_p16_sky_look_up_uv_constellation_and_shooting_star(ctx: TestContext) -> None:
    page = ctx.page
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cid = secrets["constellations"][0]["id"]
    aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)

    page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
    wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="Shooting star spawn")
    assert normalize_constellations(get_state(page))[cid] >= 0.4
    wait_until(lambda: get_shooting_star_count(page) == 0, timeout=7.0, message="Shooting star cleanup")


def test_t3_p17_reduced_motion_audio_on_keyboard_prop_navigation(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        page.locator(DOM["btn_audio"]).focus()
        page.keyboard.press("Enter")
        wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="Keyboard audio on")

        for nav_sel, pid in ((DOM["nav_resume"], "resume"), (DOM["nav_map"], "map")):
            t0 = time.monotonic()
            page.locator(nav_sel).focus()
            page.keyboard.press("Enter")
            wait_panel_open(page, expected_panel=pid, timeout=2.5)
            wait_until(lambda: get_state(page)["mode"] != "transitioning", timeout=2.0, message=f"settle {pid}")
            assert (time.monotonic() - t0) <= 1.8
            page.keyboard.press("Escape")
            wait_panel_closed(page, timeout=2.5, require_free=True)

        assert get_state(page)["audioEnabled"] is True


def test_t3_p18_webgl_disabled_fallback_deep_link_writings_slug(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    with ctx.fresh_context(
        block_webgl=True,
        url_hash=f"#writings/{post['slug']}",
        allow_console_errors=True,
    ) as (page, _tracker):
        st = wait_panel_open(page, expected_panel="writings", timeout=5.0)
        assert st["webglAvailable"] is False
        assert st.get("activeWritingSlug") == post["slug"]
        assert post["title"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        assert page.locator("#panel-body p").count() >= 1

        img_count = page.locator("#panel-body img").count()
        if img_count > 0:
            wait_until(
                lambda: page.evaluate(
                    "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
                ),
                timeout=5.0,
                message="Fallback essay images did not load",
            )

        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)
        assert page.locator(DOM["webgl_fallback"]).is_visible()
        assert page.locator(DOM["top_nav"]).is_visible()


def test_t3_p19_mobile_uv_reticle_reveals_woods_eyes(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        assert normalize_easter_eggs(get_state(page))[eye_id]["reveal"] < 0.1
        btn_uv = page.locator(DOM["btn_uv"])
        if btn_uv.is_visible():
            btn_uv.click()
        else:
            click_mobile_dock_target(page, ["uv", "flashlight", "light"])
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="Mobile UV on")

        peak, _info = aim_uv_at_target(
            page,
            "easter_egg",
            eye_id,
            use_mouse=False,
            use_reticle=True,
            min_reveal=0.4,
            timeout=4.5,
        )
        assert peak >= 0.4


def test_t3_p20_visibility_hidden_pause_reduced_motion_no_burst(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        set_document_hidden(page, True)
        time.sleep(1.5)
        set_document_hidden(page, False)
        wait_frames(page, 4)
        st = get_state(page)
        assert_finite_camera(st)
        count = get_shooting_star_count(page)
        assert count <= 1, f"Meteor burst after hidden tab return: {count}"
        fps = st["stats"]["fps"]
        assert isinstance(fps, (int, float)) and math.isfinite(fps) and fps >= 0


def test_t3_p21_viewport_resize_desktop_mobile_landscape_under_eco(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        cycle_quality_to(page, "eco")
        for vw, vh in ((1280, 720), (390, 844), (844, 390), (1280, 720)):
            page.set_viewport_size({"width": vw, "height": vh})
            wait_frames(page, 4)
            bbox = page.locator(DOM["canvas"]).bounding_box()
            assert bbox is not None and bbox["width"] >= vw - 2.5 and bbox["height"] >= vh - 2.5
            assert page.locator(DOM["top_nav"]).is_visible()
            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 1
            assert 1 <= int(get_state(page)["stats"]["drawCalls"]) < 65
            assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label=f"T3_P21_{vw}x{vh}")


def test_t3_p22_fire_stoke_journal_resume_guide_schema_and_anti_cringe(ctx: TestContext) -> None:
    page = ctx.page
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")

    page.keyboard.press("f")
    wait_until(lambda: normalize_fire_state(get_state(page)) == "stoked", timeout=3.0, message="Stoke fire")

    page.locator(DOM["nav_resume"]).click()
    wait_panel_open(page, expected_panel="resume", timeout=4.5)
    live_resume = page.locator(DOM["panel_body"]).inner_text()
    assert resume["headline"].lower() in live_resume.lower()
    assert resume["experience"][0]["org"].lower() in live_resume.lower()
    assert "resume.json" in guide
    assert all(k in guide.lower() for k in ("experience", "skills"))
    assert find_cringe_matches(live_resume, is_resume=True) == []
    assert find_cringe_matches(guide) == []


def test_t3_p23_tent_gallery_and_map_images_aligned_with_guide(ctx: TestContext) -> None:
    page = ctx.page
    guide = (ctx.project_root / "CUSTOMIZATION_GUIDE.md").read_text(encoding="utf-8")
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    assert "public/images" in guide

    page.locator(DOM["nav_personal"]).click()
    wait_panel_open(page, expected_panel="personal", timeout=4.5)
    wait_until(
        lambda: page.evaluate(
            "() => { const imgs = Array.from(document.querySelectorAll('#panel-body img')); return imgs.length >= 1 && imgs.every(i => i.complete && i.naturalWidth > 0); }"
        ),
        timeout=5.0,
        message="Tent gallery images failed to load",
    )
    page.locator(DOM["panel_close"]).click()
    wait_panel_closed(page, timeout=4.0)

    proj_with_img = next((p for p in projects["pins"] if p.get("image") and not p.get("uvOnly")), None)
    assert proj_with_img is not None
    page.locator(DOM["nav_map"]).click()
    wait_panel_open(page, expected_panel="map", timeout=4.5)
    click_map_pin(page, proj_with_img)
    wait_until(
        lambda: page.evaluate(
            "() => { const imgs = Array.from(document.querySelectorAll('#panel-body img')); return imgs.length >= 1 && imgs.every(i => i.complete && i.naturalWidth > 0); }"
        ),
        timeout=5.0,
        message="Topo Map project image failed to load",
    )

    urls = [g["src"] for g in site.get("gallery", []) if g.get("src")] + [
        p["image"] for p in projects.get("pins", []) if p.get("image")
    ]
    for raw in urls:
        norm = raw.lstrip("./").lstrip("/")
        status, _, body = http_get(ctx.resolve_url(norm))
        assert status == 200 and len(body) > 50, f"Image HTTP check failed for {norm}: status={status}"


def test_t3_p24_mobile_writings_long_essay_smooth_scroll(ctx: TestContext) -> None:
    idx = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    post = idx["posts"][0]
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, post["title"])
        wait_until(lambda: get_state(page).get("activeWritingSlug") == post["slug"], timeout=4.5, message="open essay")

        cam0 = get_state(page)["camera"]
        yaw0, pitch0 = float(cam0["yawDeg"]), float(cam0["pitchDeg"])

        metrics = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                b.scrollTop = 300;
                return { top: b.scrollTop, sh: b.scrollHeight, ch: b.clientHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
            }"""
        )
        touch_drag(page, 195, 620, 195, 320, steps=8, step_delay_ms=14)
        wait_frames(page, 3)

        if metrics["sh"] > metrics["ch"] + 10:
            assert page.evaluate("() => document.querySelector('#panel-body').scrollTop") > 0
        assert metrics["sw"] <= metrics["iw"] + 1
        cam1 = get_state(page)["camera"]
        assert angular_diff_deg(cam1["yawDeg"], yaw0) < 1.0 and abs(float(cam1["pitchDeg"]) - pitch0) < 1.0


def test_t3_p25_d20_roll_and_warhammer_discoveries_anti_cringe(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]

    with ctx.fresh_context() as (page, _tracker):
        collected: list[str] = []
        page.locator(DOM["nav_dice"]).click()
        wait_panel_open(page, expected_panel="dice", timeout=4.5)
        for forced in (1, 20):
            h0 = len(get_state(page).get("rollHistory") or [])
            page.evaluate("v => window.__NIGHT_CAMP__.rollD20(v)", forced)
            wait_until(
                lambda target=forced, prev=h0: get_state(page).get("lastRoll") == target
                and len(get_state(page).get("rollHistory") or []) == prev + 1,
                timeout=4.5,
                message=f"rollD20({forced})",
            )
            collected.append(page.locator(DOM["panel_body"]).inner_text())
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        page.locator(DOM["btn_uv"]).click()
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="UV on")
        for sid in (da_id, cu_id):
            aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
            collected.append(page.locator(DOM["whisper_bar"]).inner_text())
            egg = normalize_easter_eggs(get_state(page))[sid]
            collected.extend([egg["name"], egg["whisper"], egg["note"]])

        combined = "\n".join(collected)
        assert len(combined.strip()) >= 50
        assert find_cringe_matches(combined) == []


def test_t3_p26_full_uv_accessibility_mode_reveals_all_layers_and_toggles_off(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cids = [c["id"] for c in secrets["constellations"]]
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    ff_id = find_secret_ids_by_type(secrets, "foxfire")[0]
    rep_secrets = (eye_id, da_id, cu_id, ff_id)

    with ctx.fresh_context() as (page, _tracker):
        st0 = get_state(page)
        assert all(v < 0.1 for v in normalize_constellations(st0).values())
        assert all(normalize_easter_eggs(st0)[sid]["reveal"] < 0.1 for sid in rep_secrets)

        page.evaluate("() => window.__NIGHT_CAMP__.setFullUv(true)")
        wait_raf(page, 2)
        if not get_state(page).get("uvActive"):
            page.evaluate("() => window.__NIGHT_CAMP__.setUv(true)")

        wait_until(
            lambda: (
                all(normalize_constellations(get_state(page))[cid] >= 0.5 for cid in cids)
                and all(normalize_easter_eggs(get_state(page))[sid]["reveal"] >= 0.4 for sid in rep_secrets)
            ),
            timeout=4.5,
            message="Full UV did not illuminate all constellations + woods categories simultaneously",
        )

        page.evaluate("() => { window.__NIGHT_CAMP__.setFullUv(false); window.__NIGHT_CAMP__.setUv(false); }")
        wait_until(
            lambda: (
                get_state(page)["fullUvMode"] is False
                and get_state(page)["uvActive"] is False
                and all(normalize_constellations(get_state(page))[cid] < 0.15 for cid in cids)
                and all(normalize_easter_eggs(get_state(page))[sid]["reveal"] < 0.15 for sid in rep_secrets)
            ),
            timeout=4.5,
            message="Turning Full UV off did not fade all UV layers cleanly",
        )


# ===========================================================================
# Registry (Exactly 26 Tier 3 Pairwise Tests: T3_P01–T3_P26)
# ===========================================================================


def get_tests() -> list[TestCase]:
    return [
        TestCase("T3_P01", 3, ("F1", "F11", "F14", "F15"), "UV treeline sweep discovers eyes/Dark Angels/Custodes without losing firelight", test_t3_p01_uv_treeline_sweep_discovers_all_without_losing_firelight, "fresh"),
        TestCase("T3_P02", 3, ("F3", "F11", "F12"), "Desktop upward drag + UV beam reveals constellations with visual sky diff", test_t3_p02_desktop_drag_upward_uv_reveals_constellations, "desktop"),
        TestCase("T3_P03", 3, ("F10", "F11", "F16"), "UV active + Topo Map reveals secret UV trail & restores UV on close", test_t3_p03_uv_active_topo_map_secret_trail_and_restore, "desktop"),
        TestCase("T3_P04", 3, ("F1", "F9", "F17"), "Audio enabled + stoked campfire + forced Natural 20 crit burst", test_t3_p04_audio_stoke_campfire_and_nat20_crit_burst, "desktop"),
        TestCase("T3_P05", 3, ("F2", "F4"), "Mobile 390x844 1-finger touch drag 360° look-around renders non-blank", test_t3_p05_mobile_touch_drag_360_look_around_non_blank, "fresh"),
        TestCase("T3_P06", 3, ("F5", "F6", "F8"), "Rapid focus switch Tent -> Top-Nav Writings cancels camera tween cleanly", test_t3_p06_rapid_focus_switch_tent_to_writings_cancels_tween, "desktop"),
        TestCase("T3_P07", 3, ("F3", "F18"), "Eco quality + desktop drag look & zoom keeps <65 drawCalls non-blank", test_t3_p07_eco_quality_desktop_drag_look_and_zoom, "desktop"),
        TestCase("T3_P08", 3, ("F7", "F19"), "Resume @media print emulation + Esc close restores interactive 3D view", test_t3_p08_resume_print_media_emulation_and_esc_restore, "fresh"),
        TestCase("T3_P09", 3, ("F5", "F19"), "Keyboard focus navigation + two-step Esc priority (modal before UV)", test_t3_p09_keyboard_nav_and_esc_priority_modal_before_uv, "desktop"),
        TestCase("T3_P10", 3, ("F8", "F19"), "Deep link #writings/<slug> + Esc returns cleanly to interactive free camp", test_t3_p10_deep_link_writings_slug_and_esc_returns_free, "fresh"),
        TestCase("T3_P11", 3, ("F4", "F9"), "Mobile 390x844 dock D20 roll fits oracle & history with zero overflow", test_t3_p11_mobile_dock_d20_roll_no_overflow, "fresh"),
        TestCase("T3_P12", 3, ("F6", "F10", "F20"), "Broken image interception on Personal & Map degrades gracefully", test_t3_p12_broken_image_graceful_degradation_personal_and_map, "fresh", expect_errors=True),
        TestCase("T3_P13", 3, ("F2", "F18"), "Cycling High->Eco->Auto during yaw sweep keeps <65 drawCalls error-free", test_t3_p13_quality_cycling_during_yaw_sweep, "desktop"),
        TestCase("T3_P14", 3, ("F1", "F15", "F17"), "Smolder fire + Audio on + UV reveal of Custodes & Dark Angels", test_t3_p14_smolder_fire_audio_on_uv_warhammer_reveal, "fresh"),
        TestCase("T3_P15", 3, ("F7", "F22"), "Rendered Resume + print view passes full anti-cringe recruiter audit", test_t3_p15_resume_panel_and_print_view_anti_cringe_recruiter_audit, "fresh"),
        TestCase("T3_P16", 3, ("F3", "F12", "F13"), "Sky look-up + UV constellation active + shooting star coexist cleanly", test_t3_p16_sky_look_up_uv_constellation_and_shooting_star, "desktop"),
        TestCase("T3_P17", 3, ("F5", "F17", "F19"), "Reduced motion + Audio on + keyboard prop navigation", test_t3_p17_reduced_motion_audio_on_keyboard_prop_navigation, "fresh"),
        TestCase("T3_P18", 3, ("F8", "F19", "F20"), "WebGL disabled fallback + #writings/<slug> renders full essay & images", test_t3_p18_webgl_disabled_fallback_deep_link_writings_slug, "fresh", expect_errors=True),
        TestCase("T3_P19", 3, ("F4", "F11", "F14"), "Mobile 390x844 + UV active + camera-center reticle reveals treeline eyes", test_t3_p19_mobile_uv_reticle_reveals_woods_eyes, "fresh"),
        TestCase("T3_P20", 3, ("F13", "F18", "F19"), "Tab visibility hidden pause + reduced motion prevents meteor burst/NaN", test_t3_p20_visibility_hidden_pause_reduced_motion_no_burst, "fresh"),
        TestCase("T3_P21", 3, ("F2", "F18", "F19"), "Desktop->mobile->landscape resize under Eco keeps canvas & HUD intact", test_t3_p21_viewport_resize_desktop_mobile_landscape_under_eco, "fresh"),
        TestCase("T3_P22", 3, ("F1", "F7", "F21", "F22"), "Fire stoke + Journal Resume + guide schema alignment + anti-cringe audit", test_t3_p22_fire_stoke_journal_resume_guide_schema_and_anti_cringe, "desktop"),
        TestCase("T3_P23", 3, ("F6", "F10", "F20", "F21"), "Tent gallery & Topo Map project images match guide & resolve HTTP 200", test_t3_p23_tent_gallery_and_map_images_aligned_with_guide, "desktop"),
        TestCase("T3_P24", 3, ("F4", "F8"), "Mobile 390x844 long Writings essay scrolls cleanly without panning camp", test_t3_p24_mobile_writings_long_essay_smooth_scroll, "fresh"),
        TestCase("T3_P25", 3, ("F9", "F15", "F22"), "D20 Nat-1/Nat-20 + Dark Angels/Custodes discoveries pass anti-cringe audit", test_t3_p25_d20_roll_and_warhammer_discoveries_anti_cringe, "fresh"),
        TestCase("T3_P26", 3, ("F11", "F12", "F14", "F15", "F16"), "Full UV reveals constellations, eyes, Warhammer & foxfire, then toggles off", test_t3_p26_full_uv_accessibility_mode_reveals_all_layers_and_toggles_off, "fresh"),
    ]
