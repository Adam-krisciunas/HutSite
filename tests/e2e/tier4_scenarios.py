"""Tier 4 E2E Tests — Real-World End-User Application Scenarios (11 journeys: T4_J01–T4_J11).

Strict opaque-box discipline:
- Zero imports from src/**.
- Zero disk/HTTP reads at import time.
- Every browser journey runs in a fresh BrowserContext validating a true cold-start session.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

from contracts import (
    DOM,
    LEGACY_V1_ROOT_FILES,
    TestCase,
    aim_uv_at_target,
    angular_diff_deg,
    assert_finite_camera,
    click_3d_prop,
    click_back_to_writings_index,
    click_category_filter,
    click_dice_roll_button,
    click_map_pin,
    click_mobile_dock_target,
    click_writing_by_title,
    collect_referenced_images,
    cycle_quality_to,
    ensure_prop_clickable,
    extract_guide_repo_paths,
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
    scan_repo_for_cringe,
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
    capture_page_png,
    compute_png_mean_abs_diff,
    mouse_drag,
    touch_drag,
    wait_frames,
)


def test_t4_j01_recruiter_journey(ctx: TestContext) -> None:
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    first_post = writings["posts"][0]
    first_proj = next(p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly"))

    with ctx.fresh_context() as (page, _tracker):
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.5, label="J1_landing")

        # Click 3D Journal directly on #camp-canvas
        click_3d_prop(page, "journal")
        wait_panel_open(page, expected_panel="resume", timeout=5.0)

        resume_text = page.locator(DOM["panel_body"]).inner_text()
        assert resume["headline"].lower() in resume_text.lower()
        assert resume["experience"][0]["role"].lower() in resume_text.lower()
        assert resume["skills"][0]["group"].lower() in resume_text.lower()
        if resume.get("education"):
            assert resume["education"][0]["school"].lower() in resume_text.lower()
        assert find_cringe_matches(resume_text, is_resume=True) == []

        # Print/Save PDF check + @media print emulation
        locate_resume_print_button(page)
        page.emulate_media(media="print")
        p_check = page.evaluate(
            """() => ({
                canvasDisp: getComputedStyle(document.querySelector('#camp-canvas')).display,
                navDisp: getComputedStyle(document.querySelector('#top-nav')).display,
                bodyDisp: getComputedStyle(document.querySelector('#panel-body')).display,
            })"""
        )
        assert p_check["canvasDisp"] == "none" and p_check["navDisp"] == "none" and p_check["bodyDisp"] != "none"
        page.emulate_media(media="screen")

        # Jump straight to Top-Nav Writings and read first essay
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, first_post["title"])
        wait_until(
            lambda: get_state(page).get("activeWritingSlug") == first_post["slug"],
            timeout=4.5,
            message="J1 essay open",
        )
        assert page.locator("#panel-body p").count() >= 2
        if page.locator("#panel-body img").count() > 0:
            wait_until(
                lambda: page.evaluate(
                    "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
                ),
                timeout=5.0,
                message="J1 essay images loaded",
            )

        # Close Writings, open Topo Map, inspect a project pin
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, first_proj)
        map_text = page.locator(DOM["panel_body"]).inner_text().lower()
        assert first_proj["summary"][:24].lower() in map_text
        if first_proj.get("tags"):
            assert first_proj["tags"][0].lower() in map_text
        if first_proj.get("highlights"):
            assert first_proj["highlights"][0][:18].lower() in map_text

        page.keyboard.press("Escape")
        wait_panel_closed(page, timeout=4.0, require_free=True)


def test_t4_j02_casual_explorer_night_camp_discovery_journey(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    cids = [c["id"] for c in secrets["constellations"][:2]]
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]

    with ctx.fresh_context() as (page, _tracker):
        # 1. 360° look-around
        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        mouse_drag(page, 540, 360, 740, 360, steps=10)
        wait_frames(page, 3)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) >= 3.0
        for yaw in (0, 90, 180, 270):
            page.evaluate("([y, p]) => window.__NIGHT_CAMP__.setCameraAngles(y, p)", [yaw, 6])
            wait_frames(page, 3)
            assert_finite_camera(get_state(page))
            assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label=f"J2_yaw_{yaw}")

        # 2. Stoke campfire through all 3 states
        for expected in ("stoked", "smolder", "steady"):
            page.keyboard.press("f")
            wait_until(
                lambda exp=expected: normalize_fire_state(get_state(page)) == exp,
                timeout=3.0,
                message=f"J2 fire -> {expected}",
            )

        # 3. Enable audio
        page.locator(DOM["btn_audio"]).click()
        wait_until(lambda: get_state(page)["audioEnabled"] is True, timeout=3.0, message="J2 audio on")
        assert page.locator(DOM["btn_audio"]).get_attribute("aria-pressed") == "true"

        # 4. Pick up 3D UV flashlight from cedar log
        click_3d_prop(page, "flashlight")
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.5, message="J2 3D flashlight pickup")

        # 5. Discover >= 2 constellations in sky
        for cid in cids:
            peak, _ = aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
            assert peak >= 0.5

        # 6. Trigger & observe shooting star
        page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
        wait_until(lambda: get_shooting_star_count(page) >= 1, timeout=2.0, message="J2 shooting star spawn")
        wait_until(lambda: get_shooting_star_count(page) == 0, timeout=7.0, message="J2 shooting star cleanup")

        # 7. Sweep treeline to discover eyes, Dark Angels & Custodes
        for sid in (eye_id, da_id, cu_id):
            peak, _ = aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
            assert peak >= 0.4
        wait_until(
            lambda: da_id in get_discovered_ids(get_state(page)) and cu_id in get_discovered_ids(get_state(page)),
            timeout=4.0,
            message="J2 Warhammer discoveries recorded",
        )
        ids = get_discovered_ids(get_state(page))
        assert len(ids) == len(set(ids))
        assert len((page.locator(DOM["whisper_bar"]).inner_text() or "").strip()) >= 5

        # 8. Holster UV flashlight
        page.keyboard.press("u")
        wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.0, message="J2 UV holster")


def test_t4_j03_mobile_visitor_touch_journey(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    cid = secrets["constellations"][0]["id"]
    eye_id = find_secret_ids_by_type(secrets, "eyes")[0]
    post = next((p for p in writings["posts"] if p.get("coverImage")), writings["posts"][0])

    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        assert page.locator(DOM["mobile_dock"]).is_visible()
        assert page.evaluate("() => getComputedStyle(document.querySelector('#camp-canvas')).touchAction") == "none"
        ov0 = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov0["sw"] <= ov0["iw"] + 1

        # 1-finger touch drag
        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        touch_drag(page, 60, 420, 320, 400, steps=10, step_delay_ms=16)
        wait_frames(page, 4)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) >= 8.0

        # Pick up UV and sweep sky + treeline with camera-center reticle
        if page.locator(DOM["btn_uv"]).is_visible():
            page.locator(DOM["btn_uv"]).click()
        else:
            click_mobile_dock_target(page, ["uv", "flashlight", "light"])
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="J3 mobile UV on")

        peak_c, _ = aim_uv_at_target(
            page, "constellation", cid, use_mouse=False, use_reticle=True, min_reveal=0.5, timeout=4.5
        )
        assert peak_c >= 0.5
        peak_e, _ = aim_uv_at_target(
            page, "easter_egg", eye_id, use_mouse=False, use_reticle=True, min_reveal=0.4, timeout=4.5
        )
        assert peak_e >= 0.4
        page.evaluate("() => window.__NIGHT_CAMP__.setUv(false)")

        # Open Writings, open essay, verify image & vertical scroll
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, post["title"])
        wait_until(lambda: get_state(page).get("activeWritingSlug") == post["slug"], timeout=4.5, message="J3 essay")
        if page.locator("#panel-body img").count() > 0:
            wait_until(
                lambda: page.evaluate(
                    "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
                ),
                timeout=5.0,
                message="J3 essay image load",
            )
        sc = page.evaluate(
            """() => {
                const b = document.querySelector('#panel-body');
                b.scrollTop = 260;
                return { top: b.scrollTop, sh: b.scrollHeight, ch: b.clientHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
            }"""
        )
        if sc["sh"] > sc["ch"] + 10:
            assert sc["top"] > 0
        assert sc["sw"] <= sc["iw"] + 1

        # Close Writings, tap D20 in mobile dock, roll
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)
        click_mobile_dock_target(page, ["d20", "dice", "roll"])
        wait_panel_open(page, expected_panel="dice", timeout=4.5)
        h0 = len(get_state(page).get("rollHistory") or [])
        click_dice_roll_button(page)
        st = wait_until(
            lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
            timeout=4.5,
            message="J3 mobile D20 roll",
        )
        assert isinstance(st["lastRoll"], int) and 1 <= st["lastRoll"] <= 20
        ov_d = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov_d["sw"] <= ov_d["iw"] + 1


def test_t4_j04_owner_customization_workflow_verification(ctx: TestContext) -> None:
    guide_p = ctx.project_root / "CUSTOMIZATION_GUIDE.md"
    readme_p = ctx.project_root / "README.md"
    assert guide_p.is_file() and readme_p.is_file()
    guide = guide_p.read_text(encoding="utf-8")
    readme = readme_p.read_text(encoding="utf-8")
    assert len(guide) >= 1500 and len(readme) >= 400
    assert find_cringe_matches(guide + "\n" + readme) == []

    # Verify all backticked repo paths in guide exist
    paths = extract_guide_repo_paths(guide)
    assert len(paths) >= 6
    missing = [rel for rel in paths if not (ctx.project_root / rel.rstrip("/")).exists()]
    assert not missing, f"Guide references non-existent paths: {missing!r}"

    # Verify guide covers core owner tasks
    assert "site.json" in guide and "resume.json" in guide
    assert "sync-writings" in guide or "npm run sync" in guide
    assert "public/images" in guide
    assert re.search(r"npm run (dev|preview)", guide)
    assert re.search(r"(?i)(\$50|\$100|5\+? ?year|5 years|domain)", guide)

    # Isolated temp-dir sync-writings.mjs execution + SHA-256 unchanged guarantee
    script_src = ctx.project_root / "scripts" / "sync-writings.mjs"
    writings_src = ctx.project_root / "public" / "content" / "writings"
    real_index_path = writings_src / "index.json"
    orig_bytes = real_index_path.read_bytes()
    orig_sha256 = hashlib.sha256(orig_bytes).hexdigest()
    orig_count = len(json.loads(orig_bytes.decode("utf-8"))["posts"])

    with tempfile.TemporaryDirectory(prefix="night_camp_j4_sync_") as tmp:
        tmp_root = Path(tmp)
        (tmp_root / "scripts").mkdir(parents=True)
        shutil.copy2(script_src, tmp_root / "scripts" / "sync-writings.mjs")
        shutil.copytree(writings_src, tmp_root / "public" / "content" / "writings")

        new_post = tmp_root / "public" / "content" / "writings" / "e2e-probe-campfire-notes.md"
        new_post.write_text(
            "---\n"
            'title: "E2E Probe Campfire Notes"\n'
            'date: "2099-06-15"\n'
            'category: "Field Notes"\n'
            'readTime: "2 min read"\n'
            'coverImage: "./images/camp-cover.svg"\n'
            'excerpt: "Isolated sync verification post."\n'
            "---\n\n"
            "# Campfire Notes\n\n"
            "Testing deterministic frontmatter indexing.\n",
            encoding="utf-8",
        )

        proc = subprocess.run(
            ["node", "scripts/sync-writings.mjs"],
            cwd=str(tmp_root),
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        assert proc.returncode == 0, f"sync-writings.mjs failed: {proc.stderr}\n{proc.stdout}"
        updated = json.loads((tmp_root / "public" / "content" / "writings" / "index.json").read_text(encoding="utf-8"))
        posts = updated["posts"]
        assert isinstance(posts, list) and len(posts) == orig_count + 1
        assert posts[0]["slug"] == "e2e-probe-campfire-notes"
        assert posts[0]["title"] == "E2E Probe Campfire Notes"
        assert posts[0]["date"] == "2099-06-15"
        assert posts[0]["category"] == "Field Notes"

    after_sha256 = hashlib.sha256(real_index_path.read_bytes()).hexdigest()
    assert after_sha256 == orig_sha256, "Real repo public/content/writings/index.json was mutated by J4!"

    # Verify every live image URL in dist/ returns HTTP 200
    refs = collect_referenced_images(ctx.dist_dir)
    assert len(refs) >= 3
    for ref in refs:
        status, _, body = http_get(ctx.resolve_url(ref))
        assert status == 200 and len(body) > 50, f"Image {ref} failed HTTP check: {status}"


def test_t4_j05_accessibility_keyboard_only_visitor_journey(ctx: TestContext) -> None:
    with ctx.fresh_context() as (page, _tracker):
        # Semantic header/nav landmark check
        assert page.evaluate(
            "() => { const t = document.querySelector('#top-nav'); return Boolean(t && (t.tagName === 'HEADER' || t.tagName === 'NAV' || t.closest('header, nav'))); }"
        )

        # Keyboard Arrow rotation
        page.evaluate("() => { document.activeElement?.blur?.(); window.__NIGHT_CAMP__.setCameraAngles(0, 15); }")
        wait_frames(page, 2)
        cam0 = get_state(page)["camera"]
        for _ in range(5):
            page.keyboard.down("ArrowRight")
            time.sleep(0.06)
            page.keyboard.up("ArrowRight")
        for _ in range(4):
            page.keyboard.down("ArrowUp")
            time.sleep(0.06)
            page.keyboard.up("ArrowUp")
        wait_frames(page, 3)
        cam1 = get_state(page)["camera"]
        assert angular_diff_deg(cam1["yawDeg"], cam0["yawDeg"]) >= 1.5
        assert abs(float(cam1["pitchDeg"]) - float(cam0["pitchDeg"])) >= 1.0

        # Hotkeys f (fire) and u (UV)
        page.keyboard.press("f")
        wait_until(lambda: normalize_fire_state(get_state(page)) == "stoked", timeout=3.0, message="J5 hotkey F")
        page.keyboard.press("u")
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="J5 hotkey U")

        # Open Writings via keyboard; assert ARIA dialog + arrow key lock + Esc priority
        page.locator(DOM["nav_writings"]).focus()
        page.keyboard.press("Enter")
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        overlay = page.locator(DOM["panel_overlay"])
        assert overlay.get_attribute("role") == "dialog" and overlay.get_attribute("aria-modal") == "true"

        wait_until(lambda: get_state(page)["mode"] != "transitioning", timeout=4.0, message="J5 modal settle")
        yaw_locked = float(get_state(page)["camera"]["yawDeg"])
        for _ in range(4):
            page.keyboard.press("ArrowRight")
        wait_frames(page, 2)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw_locked) < 0.8

        # 1st Esc closes modal ONLY, preserving UV
        page.keyboard.press("Escape")
        wait_panel_closed(page, timeout=4.0)
        assert get_state(page)["uvActive"] is True

        # Visit Resume, Personal, Map, Dice strictly via keyboard
        for nav_sel, pid in (
            (DOM["nav_resume"], "resume"),
            (DOM["nav_personal"], "personal"),
            (DOM["nav_map"], "map"),
            (DOM["nav_dice"], "dice"),
        ):
            page.locator(nav_sel).focus()
            page.keyboard.press("Enter")
            wait_panel_open(page, expected_panel=pid, timeout=4.5)
            assert overlay.get_attribute("role") == "dialog" and overlay.get_attribute("aria-modal") == "true"
            missing_alts = page.evaluate(
                "() => Array.from(document.querySelectorAll('#panel-body img')).filter(im => !(im.getAttribute('alt') || '').trim()).length"
            )
            assert missing_alts == 0, f"Panel '{pid}' has image(s) without alt text"
            if pid == "dice":
                h0 = len(get_state(page).get("rollHistory") or [])
                page.keyboard.press("r")
                st_r = wait_until(
                    lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
                    timeout=4.5,
                    message="J5 keyboard R roll",
                )
                assert isinstance(st_r["lastRoll"], int) and 1 <= st_r["lastRoll"] <= 20
            page.keyboard.press("Escape")
            wait_panel_closed(page, timeout=4.0)

        # Final Esc holsters UV
        page.keyboard.press("Escape")
        wait_until(lambda: get_state(page)["uvActive"] is False, timeout=3.5, message="J5 final Esc holsters UV")


def test_t4_j06_tone_and_brand_integrity_full_site_audit(ctx: TestContext) -> None:
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    dice_data = load_dist_json(ctx.dist_dir, "content/dice.json")
    violations: list[str] = []

    with ctx.fresh_context() as (page, _tracker):
        def _audit_live(label: str, is_resume: bool = False) -> None:
            assert page.locator(".uv-swap").count() == 0, f".uv-swap found on {label}"
            txt = page.locator(DOM["panel_body"]).inner_text()
            violations.extend(f"[live:{label}] {h}" for h in find_cringe_matches(txt, is_resume=is_resume))

        chrome = (page.locator(DOM["top_nav"]).inner_text() or "") + "\n" + (page.locator(DOM["whisper_bar"]).inner_text() or "")
        violations.extend(f"[live:chrome] {h}" for h in find_cringe_matches(chrome))
        assert page.locator(".uv-swap").count() == 0

        # Personal & Resume
        for nav_sel, pid, is_res in ((DOM["nav_personal"], "personal", False), (DOM["nav_resume"], "resume", True)):
            page.locator(nav_sel).click()
            wait_panel_open(page, expected_panel=pid, timeout=4.5)
            _audit_live(pid, is_resume=is_res)
            page.locator(DOM["panel_close"]).click()
            wait_panel_closed(page, timeout=4.0)

        # Writings index + every essay
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        _audit_live("writings-index")
        for post in writings["posts"]:
            page.evaluate("slug => window.__NIGHT_CAMP__.openPanel('writings', slug)", post["slug"])
            wait_until(lambda s=post["slug"]: get_state(page).get("activeWritingSlug") == s, timeout=4.5, message=f"J6 {post['slug']}")
            _audit_live(f"essay:{post['slug']}")
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # Topo Map + every pin including UV-only
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        _audit_live("map-overview")
        for pin in [p for p in projects["pins"] if not p.get("uvOnly")]:
            click_map_pin(page, pin)
            _audit_live(f"map:{pin['id']}")
        toggle_map_uv_trail(page)
        wait_raf(page, 2)
        _audit_live("map-uv-trail")
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # Dice roll + all 20 dice.json entries
        page.locator(DOM["nav_dice"]).click()
        wait_panel_open(page, expected_panel="dice", timeout=4.5)
        h0 = len(get_state(page).get("rollHistory") or [])
        page.evaluate("() => window.__NIGHT_CAMP__.rollD20(20)")
        wait_until(lambda: len(get_state(page).get("rollHistory") or []) > h0, timeout=4.5, message="J6 d20")
        _audit_live("dice")
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # Full UV discoveries
        page.evaluate("() => { window.__NIGHT_CAMP__.setUv(true); window.__NIGHT_CAMP__.setFullUv(true); }")
        wait_frames(page, 4)
        eggs = normalize_easter_eggs(get_state(page))
        for sid, info in eggs.items():
            blob = f"{info['name']} {info['whisper']} {info['note']}"
            violations.extend(f"[live:uv:{sid}] {h}" for h in find_cringe_matches(blob))

    for e in dice_data["entries"]:
        violations.extend(f"[dice.json:{e['roll']}] {h}" for h in find_cringe_matches(f"{e['tag']} {e['text']}"))

    violations.extend(scan_repo_for_cringe(ctx.project_root, include_dist=True))
    remaining_v1 = [f for f in LEGACY_V1_ROOT_FILES if (ctx.project_root / f).exists()]
    assert remaining_v1 == [], f"Legacy v1 files still present: {remaining_v1!r}"
    assert violations == [], "Tone/Brand integrity audit failed:\n" + "\n".join(violations)


def test_t4_j07_dnd_and_warhammer_fan_journey(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]

    # Prefer themed Warhammer/D&D constellations if present, else first 2
    themed = [
        c["id"]
        for c in secrets["constellations"]
        if re.search(r"(winged|sword|caliban|d20|icosahedron|angel|crown|custod)", f"{c['id']} {c.get('name', '')}", re.I)
    ]
    target_constellations = (themed + [c["id"] for c in secrets["constellations"] if c["id"] not in themed])[:2]

    with ctx.fresh_context() as (page, _tracker):
        # 1. Click 3D D20 prop on canvas
        click_3d_prop(page, "dice")
        wait_panel_open(page, expected_panel="dice", timeout=4.5)

        # 2. Forced Natural 20
        h0 = len(get_state(page).get("rollHistory") or [])
        page.evaluate("() => window.__NIGHT_CAMP__.rollD20(20)")
        st = wait_until(
            lambda: get_state(page)
            if get_state(page).get("lastRoll") == 20 and len(get_state(page).get("rollHistory") or []) == h0 + 1
            else False,
            timeout=4.5,
            message="J7 Nat 20 roll",
        )
        assert 20 in st["rollHistory"]
        oracle_text = page.locator(DOM["panel_body"]).inner_text()
        assert len(oracle_text.strip()) >= 20 and find_cringe_matches(oracle_text) == []
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 3. Pick up UV flashlight & hunt Dark Angels + Custodes
        page.locator(DOM["btn_uv"]).click()
        wait_until(lambda: get_state(page)["uvActive"] is True, timeout=3.0, message="J7 UV on")

        for sid in (da_id, cu_id):
            peak, _ = aim_uv_at_target(page, "easter_egg", sid, min_reveal=0.4, timeout=4.5)
            assert peak >= 0.4
            wait_until(lambda s=sid: s in get_discovered_ids(get_state(page)), timeout=3.5, message=f"J7 discover {sid}")
            whisper = (page.locator(DOM["whisper_bar"]).inner_text() or "").strip()
            egg = normalize_easter_eggs(get_state(page))[sid]
            assert len(whisper) >= 5 or len(egg["whisper"]) >= 5
            assert find_cringe_matches(f"{whisper}\n{egg['name']}\n{egg['whisper']}\n{egg['note']}") == []

        # 4. Shine UV on themed sky constellations
        for cid in target_constellations:
            peak_c, _ = aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
            assert peak_c >= 0.5


def test_t4_j08_returning_reader_deep_link_journey(ctx: TestContext) -> None:
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    posts = writings["posts"]
    target_post = next((p for p in posts if p.get("coverImage")), posts[0])
    categories = sorted({str(p["category"]) for p in posts if p.get("category")})

    with ctx.fresh_context(url_hash=f"#writings/{target_post['slug']}") as (page, _tracker):
        st = wait_panel_open(page, expected_panel="writings", timeout=5.0)
        assert st.get("activeWritingSlug") == target_post["slug"]
        assert target_post["title"].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        assert page.locator("#panel-body p").count() >= 2
        if page.locator("#panel-body img").count() > 0:
            wait_until(
                lambda: page.evaluate(
                    "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
                ),
                timeout=5.0,
                message="J8 deep-link essay image load",
            )

        # Back to Writings index
        click_back_to_writings_index(page)
        wait_until(lambda: get_state(page).get("activeWritingSlug") in (None, ""), timeout=4.0, message="J8 back to index")
        idx_text = page.locator(DOM["panel_body"]).inner_text().lower()
        for p in posts:
            assert p["title"].lower() in idx_text

        # Filter by category
        if target_post.get("category"):
            click_category_filter(page, str(target_post["category"]))
            wait_raf(page, 2)
            filtered = page.locator(DOM["panel_body"]).inner_text().lower()
            assert target_post["title"].lower() in filtered
            if len(categories) > 1:
                others = [p for p in posts if str(p.get("category")) != str(target_post["category"])]
                assert any(p["title"].lower() not in filtered for p in others)

        # Close modal -> 3D campfire clearing live & interactive
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0, require_free=True)
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.5, label="J8_camp_after_close")
        yaw0 = float(get_state(page)["camera"]["yawDeg"])
        mouse_drag(page, 640, 360, 790, 360, steps=10)
        wait_frames(page, 4)
        assert angular_diff_deg(get_state(page)["camera"]["yawDeg"], yaw0) >= 3.0


def test_t4_j09_low_power_eco_laptop_journey(ctx: TestContext) -> None:
    with ctx.fresh_context(reduced_motion="reduce") as (page, _tracker):
        cycle_quality_to(page, "eco")
        wait_frames(page, 4)
        st = get_state(page)
        assert normalize_quality(st) == "eco"
        assert 1 <= int(st["stats"]["drawCalls"]) < 65
        assert int(st["stats"]["triangles"]) > 0
        assert_non_blank(capture_canvas_png(page), min_std_lum=2.0, label="J9_eco")

        page.keyboard.press("f")
        wait_until(lambda: normalize_fire_state(get_state(page)) == "stoked", timeout=3.0, message="J9 stoke fire")
        page.evaluate("() => window.__NIGHT_CAMP__.triggerShootingStar()")
        wait_until(lambda: get_shooting_star_count(page) == 0, timeout=7.0, message="J9 meteor settle")

        set_document_hidden(page, True)
        time.sleep(1.2)
        set_document_hidden(page, False)
        wait_frames(page, 4)

        st_after = get_state(page)
        assert_finite_camera(st_after)
        count = get_shooting_star_count(page)
        assert count <= 1, f"J9 meteor burst after hidden tab return: {count}"
        assert normalize_quality(st_after) == "eco"


def test_t4_j10_webgl_disabled_fallback_visitor_journey(ctx: TestContext) -> None:
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    resume = load_dist_json(ctx.dist_dir, "content/resume.json")
    site = load_dist_json(ctx.dist_dir, "content/site.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")
    first_post = writings["posts"][0]
    first_proj = next(p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly"))

    with ctx.fresh_context(block_webgl=True, allow_console_errors=True) as (page, _tracker):
        assert get_state(page)["webglAvailable"] is False
        assert page.locator(DOM["webgl_fallback"]).is_visible()

        # 1. Writings + essay
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, first_post["title"])
        wait_until(lambda: get_state(page).get("activeWritingSlug") == first_post["slug"], timeout=4.5, message="J10 essay")
        assert len(page.locator(DOM["panel_body"]).inner_text().strip()) >= 150
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 2. Resume
        page.locator(DOM["nav_resume"]).click()
        wait_panel_open(page, expected_panel="resume", timeout=4.5)
        res_txt = page.locator(DOM["panel_body"]).inner_text().lower()
        assert resume["headline"].lower() in res_txt and resume["experience"][0]["role"].lower() in res_txt
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 3. Personal Stuff
        page.locator(DOM["nav_personal"]).click()
        wait_panel_open(page, expected_panel="personal", timeout=4.5)
        assert site["bioParagraphs"][0][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 4. Topo Map + project pin
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, first_proj)
        assert first_proj["summary"][:24].lower() in page.locator(DOM["panel_body"]).inner_text().lower()
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 5. Dice + roll D20
        page.locator(DOM["nav_dice"]).click()
        wait_panel_open(page, expected_panel="dice", timeout=4.5)
        h0 = len(get_state(page).get("rollHistory") or [])
        click_dice_roll_button(page)
        st_d = wait_until(
            lambda: get_state(page) if len(get_state(page).get("rollHistory") or []) > h0 else False,
            timeout=4.5,
            message="J10 fallback D20 roll",
        )
        assert isinstance(st_d["lastRoll"], int) and 1 <= st_d["lastRoll"] <= 20
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)


def test_t4_j11_visual_screenshot_inspection_desktop_and_mobile(ctx: TestContext) -> None:
    secrets = load_dist_json(ctx.dist_dir, "content/secrets.json")
    writings = load_dist_json(ctx.dist_dir, "content/writings/index.json")
    projects = load_dist_json(ctx.dist_dir, "content/projects.json")

    cid = secrets["constellations"][0]["id"]
    da_id = find_secret_ids_by_type(secrets, "dark_angels")[0]
    cu_id = find_secret_ids_by_type(secrets, "custodes")[0]
    first_post = writings["posts"][0]
    first_proj = next(p for p in projects["pins"] if p.get("type") == "project" and not p.get("uvOnly"))

    shots_dir = ctx.screenshots_dir
    shots_dir.mkdir(parents=True, exist_ok=True)

    p01 = shots_dir / "j11_01_desktop_camp_normal.png"
    p02 = shots_dir / "j11_02_desktop_uv_sky_constellations.png"
    p03 = shots_dir / "j11_03_desktop_uv_woods_dark_angels.png"
    p04 = shots_dir / "j11_04_desktop_uv_woods_custodes.png"
    p05 = shots_dir / "j11_05_desktop_writings_essay.png"
    p06 = shots_dir / "j11_06_desktop_topo_map.png"
    p07 = shots_dir / "j11_07_mobile_390x844_camp.png"

    with ctx.fresh_context(viewport={"width": 1280, "height": 720}) as (page, _tracker):
        # 01: Desktop camp normal
        wait_frames(page, 5)
        capture_page_png(page, save_path=p01)

        # 02: Desktop UV sky constellations
        aim_uv_at_target(page, "constellation", cid, min_reveal=0.5, timeout=4.5)
        wait_frames(page, 4)
        capture_page_png(page, save_path=p02)

        # 03: Desktop UV woods Dark Angels
        aim_uv_at_target(page, "easter_egg", da_id, min_reveal=0.4, timeout=4.5)
        wait_frames(page, 4)
        capture_page_png(page, save_path=p03)

        # 04: Desktop UV woods Custodes
        aim_uv_at_target(page, "easter_egg", cu_id, min_reveal=0.4, timeout=4.5)
        wait_frames(page, 4)
        capture_page_png(page, save_path=p04)

        # Reset UV & camera before capturing overlays
        page.evaluate("() => { window.__NIGHT_CAMP__.setUv(false); window.__NIGHT_CAMP__.resetCamera(); }")
        wait_until(lambda: get_state(page)["mode"] == "free", timeout=3.5, message="J11 reset")

        # 05: Desktop Writings essay
        page.locator(DOM["nav_writings"]).click()
        wait_panel_open(page, expected_panel="writings", timeout=4.5)
        click_writing_by_title(page, first_post["title"])
        wait_until(lambda: get_state(page).get("activeWritingSlug") == first_post["slug"], timeout=4.5, message="J11 essay")
        if page.locator("#panel-body img").count() > 0:
            wait_until(
                lambda: page.evaluate(
                    "() => Array.from(document.querySelectorAll('#panel-body img')).every(im => im.complete && im.naturalWidth > 0)"
                ),
                timeout=5.0,
                message="J11 essay img",
            )
        wait_frames(page, 3)
        capture_page_png(page, save_path=p05)
        page.locator(DOM["panel_close"]).click()
        wait_panel_closed(page, timeout=4.0)

        # 06: Desktop Topo Map with project pin selected
        page.locator(DOM["nav_map"]).click()
        wait_panel_open(page, expected_panel="map", timeout=4.5)
        click_map_pin(page, first_proj)
        wait_frames(page, 3)
        capture_page_png(page, save_path=p06)

    # 07: Mobile 390x844 camp
    with ctx.fresh_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True) as (page, _tracker):
        assert page.locator(DOM["mobile_dock"]).is_visible()
        ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov["sw"] <= ov["iw"] + 1
        wait_frames(page, 5)
        capture_page_png(page, save_path=p07)

    # Rich Pillow pixel-variance assertions on all 7 captures
    for p in (p01, p02, p03, p04, p05, p06):
        assert_rich_non_blank_png(
            p,
            expected_size=(1280, 720),
            min_file_bytes=10_000,
            min_max_stddev=10.0,
            min_mean_luma=5.0,
            max_mean_luma=245.0,
            min_distinct_colors=25,
            min_non_black_ratio=0.12,
            label=p.name,
        )
    assert_rich_non_blank_png(
        p07,
        expected_size=(390, 844),
        min_file_bytes=10_000,
        min_max_stddev=10.0,
        min_mean_luma=5.0,
        max_mean_luma=245.0,
        min_distinct_colors=25,
        min_non_black_ratio=0.12,
        label=p07.name,
    )

    # Cross-screenshot visual differentiation assertions
    assert compute_png_mean_abs_diff(p01, p02) >= 4.0, "Camp normal vs UV sky screenshots look too similar"
    assert compute_png_mean_abs_diff(p01, p03) >= 3.0, "Camp normal vs UV Dark Angels screenshots look too similar"
    assert compute_png_mean_abs_diff(p01, p05) >= 6.0, "Camp normal vs Writings essay screenshots look too similar"
    assert compute_png_mean_abs_diff(p05, p06) >= 4.0, "Writings essay vs Topo Map screenshots look too similar"


# ===========================================================================
# Registry (Exactly 11 Tier 4 End-User Journeys: T4_J01–T4_J11)
# ===========================================================================


def get_tests() -> list[TestCase]:
    return [
        TestCase("T4_J01", 4, ("F3", "F5", "F6", "F7", "F8", "F10"), "J1 Recruiter Journey (3D Journal Resume, Print/PDF, Writings, Topo Map)", test_t4_j01_recruiter_journey, "fresh"),
        TestCase("T4_J02", 4, ("F1", "F2", "F3", "F5", "F11", "F12", "F13", "F14", "F15", "F16", "F17"), "J2 Casual Explorer Night Camp Discovery Journey (360°, Fire, Audio, UV Sky & Woods)", test_t4_j02_casual_explorer_night_camp_discovery_journey, "fresh"),
        TestCase("T4_J03", 4, ("F4", "F6", "F8", "F9", "F11", "F12"), "J3 Mobile Visitor 390x844 Touch Journey (Touch Pan, UV Reticle, Essay Scroll, Dock D20)", test_t4_j03_mobile_visitor_touch_journey, "fresh"),
        TestCase("T4_J04", 4, ("F20", "F21"), "J4 Owner Customization Workflow (Guide Paths, Isolated sync-writings.mjs, Live Images)", test_t4_j04_owner_customization_workflow_verification, "static"),
        TestCase("T4_J05", 4, ("F5", "F7", "F11", "F19"), "J5 Accessibility & Keyboard-Only Visitor Journey (Arrows, Hotkeys, ARIA, Esc Priority)", test_t4_j05_accessibility_keyboard_only_visitor_journey, "fresh"),
        TestCase("T4_J06", 4, ("F6", "F7", "F15", "F21", "F22"), "J6 Tone & Brand Integrity Full-Site Audit (All Live Views + Static Files + Zero .uv-swap)", test_t4_j06_tone_and_brand_integrity_full_site_audit, "fresh"),
        TestCase("T4_J07", 4, ("F1", "F9", "F10", "F11", "F12", "F14", "F15", "F16", "F17"), "J7 D&D & Warhammer Fan Journey (3D D20 Nat-20, Dark Angels, Custodes, Constellations)", test_t4_j07_dnd_and_warhammer_fan_journey, "fresh"),
        TestCase("T4_J08", 4, ("F8", "F20"), "J8 Returning Reader Deep-Link Journey (#writings/<slug>, Category Filter, 3D Return)", test_t4_j08_returning_reader_deep_link_journey, "fresh"),
        TestCase("T4_J09", 4, ("F1", "F2", "F13", "F17", "F18"), "J9 Low-Power Eco Laptop Journey (Eco Quality, Reduced Motion, Fire, Meteor, Hidden Pause)", test_t4_j09_low_power_eco_laptop_journey, "fresh"),
        TestCase("T4_J10", 4, ("F19",), "J10 WebGL-Disabled Fallback Visitor Journey (100% Content Reachability Without WebGL)", test_t4_j10_webgl_disabled_fallback_visitor_journey, "fresh", expect_errors=True),
        TestCase("T4_J11", 4, ("F2", "F3", "F4", "F10", "F18"), "J11 Visual Screenshot QA Journey (7 Desktop + Mobile PNGs, Pillow Variance & Diffs)", test_t4_j11_visual_screenshot_inspection_desktop_and_mobile, "fresh"),
    ]
