#!/usr/bin/env python3
"""Canonical CLI runner for the night-camp 4-tier opaque-box E2E test suite.

Works from any current working directory:
    python3 /home/antigravity/night-camp/tests/e2e/run_e2e.py --tier all --list
    python3 /home/antigravity/night-camp/tests/e2e/run_e2e.py --tier all --dry-run
    python3 /home/antigravity/night-camp/tests/e2e/run_e2e.py --self-test
    python3 /home/antigravity/night-camp/tests/e2e/run_e2e.py --tier 1
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

# Ensure sibling modules resolve cleanly regardless of CWD
_THIS_DIR = Path(__file__).resolve().parent
if str(_THIS_DIR) not in sys.path:
    sys.path.insert(0, str(_THIS_DIR))

from contracts import ALL_FEATURES, VALID_PROFILES, TestCase  # noqa: E402
from harness import (  # noqa: E402
    PagePool,
    StaticSiteServer,
    TestContext,
    capture_failure_diagnostics,
    run_self_test,
)
import tier1_features  # noqa: E402
import tier2_boundaries  # noqa: E402
import tier3_pairwise  # noqa: E402
import tier4_scenarios  # noqa: E402

_HTTP_STATIC_IDS = {"T1_F20_1", "T1_F20_3", "T4_J04"}


def _default_repo_root() -> Path:
    return _THIS_DIR.parent.parent


def load_all_tests() -> list[TestCase]:
    tests: list[TestCase] = []
    tests.extend(tier1_features.get_tests())
    tests.extend(tier2_boundaries.get_tests())
    tests.extend(tier3_pairwise.get_tests())
    tests.extend(tier4_scenarios.get_tests())
    return tests


def filter_tests(tests: list[TestCase], tier: str, pattern: str | None) -> list[TestCase]:
    if tier != "all":
        tnum = int(tier)
        selected = [t for t in tests if t.tier == tnum]
    else:
        selected = list(tests)

    if pattern:
        try:
            rx = re.compile(pattern, flags=re.IGNORECASE)
            selected = [
                t
                for t in selected
                if rx.search(t.id) or rx.search(t.name) or any(rx.search(f) for f in t.features)
            ]
        except re.error:
            low = pattern.lower()
            selected = [
                t
                for t in selected
                if low in t.id.lower()
                or low in t.name.lower()
                or any(low in f.lower() for f in t.features)
            ]
    return selected


def validate_registry(all_tests: list[TestCase], selected: list[TestCase], check_full_floors: bool) -> list[str]:
    errors: list[str] = []
    seen_ids: set[str] = set()
    for t in all_tests:
        if t.id in seen_ids:
            errors.append(f"Duplicate test ID: {t.id}")
        seen_ids.add(t.id)
        if not callable(t.fn):
            errors.append(f"Test {t.id} fn is not callable")
        if t.profile not in VALID_PROFILES:
            errors.append(f"Test {t.id} has invalid profile '{t.profile}'")
        if t.tier not in (1, 2, 3, 4):
            errors.append(f"Test {t.id} has invalid tier {t.tier}")
        if not t.features:
            errors.append(f"Test {t.id} has empty features tuple")
        for f in t.features:
            if f not in ALL_FEATURES:
                errors.append(f"Test {t.id} references unknown feature '{f}'")

    if check_full_floors:
        by_tier: dict[int, list[TestCase]] = defaultdict(list)
        for t in selected:
            by_tier[t.tier].append(t)

        t1_feat: dict[str, int] = defaultdict(int)
        for t in by_tier[1]:
            for f in t.features:
                t1_feat[f] += 1
        t2_feat: dict[str, int] = defaultdict(int)
        for t in by_tier[2]:
            for f in t.features:
                t2_feat[f] += 1

        for f in ALL_FEATURES:
            if t1_feat[f] < 5:
                errors.append(f"Tier 1 coverage floor violated for {f}: {t1_feat[f]} < 5")
            if t2_feat[f] < 5:
                errors.append(f"Tier 2 coverage floor violated for {f}: {t2_feat[f]} < 5")

        if len(by_tier[3]) < 22:
            errors.append(f"Tier 3 coverage floor violated: {len(by_tier[3])} < 22")
        if len(by_tier[4]) < 11:
            errors.append(f"Tier 4 coverage floor violated: {len(by_tier[4])} < 11")
        if len(selected) < 257:
            errors.append(f"Total test floor violated: {len(selected)} < 257")

    return errors


def print_test_list(selected: list[TestCase]) -> None:
    by_tier: dict[int, int] = defaultdict(int)
    for t in selected:
        by_tier[t.tier] += 1
        feats = ",".join(t.features)
        print(f"{t.id:<10} [T{t.tier}] ({t.profile:<14}) [{feats:<12}] {t.name}")
    summary = ", ".join(f"T{k}={by_tier[k]}" for k in sorted(by_tier))
    print(f"\nTotal: {len(selected)} tests ({summary})")


def print_dry_run_report(selected: list[TestCase], errors: list[str]) -> None:
    by_tier: dict[int, list[TestCase]] = defaultdict(list)
    by_profile: dict[str, int] = defaultdict(int)
    for t in selected:
        by_tier[t.tier].append(t)
        by_profile[t.profile] += 1

    print("=== night-camp E2E Dry-Run Registry Validation ===")
    print(f"Selected tests: {len(selected)}")
    for tier_num in (1, 2, 3, 4):
        print(f"  Tier {tier_num}: {len(by_tier[tier_num])}")
    print("Profiles: " + ", ".join(f"{k}={v}" for k, v in sorted(by_profile.items())))

    print("\nFeature Coverage Matrix (F1-F22):")
    print(f"  {'Feat':<6} {'T1':>4} {'T2':>4} {'T3':>4} {'T4':>4} {'Total':>6}")
    for f in ALL_FEATURES:
        c1 = sum(1 for t in by_tier[1] if f in t.features)
        c2 = sum(1 for t in by_tier[2] if f in t.features)
        c3 = sum(1 for t in by_tier[3] if f in t.features)
        c4 = sum(1 for t in by_tier[4] if f in t.features)
        print(f"  {f:<6} {c1:>4} {c2:>4} {c3:>4} {c4:>4} {c1 + c2 + c3 + c4:>6}")

    if errors:
        print("\nVALIDATION FAILED:")
        for err in errors:
            print(f"  - {err}")
    else:
        print("\nRegistry validation PASSED (0 errors).")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    repo_root = _default_repo_root()
    parser = argparse.ArgumentParser(
        description="night-camp 4-tier opaque-box E2E test runner (Playwright + Chrome SwiftShader WebGL2)"
    )
    parser.add_argument(
        "--tier",
        choices=("1", "2", "3", "4", "all"),
        default="all",
        help="Tier to run (default: all)",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List matching tests & counts, then exit 0 (no browser)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate registry integrity & coverage matrix, then exit (no browser)",
    )
    parser.add_argument(
        "--filter",
        default=None,
        help="Case-insensitive regex/substring filter on test id, feature, or name",
    )
    parser.add_argument(
        "--dist",
        type=Path,
        default=repo_root / "dist",
        help="Path to built dist/ directory (default: <repo>/dist)",
    )
    parser.add_argument(
        "--project-root",
        type=Path,
        default=repo_root,
        help="Path to night-camp repo root (default: <repo>)",
    )
    parser.add_argument(
        "--url",
        default=None,
        help="Use already-running HTTP server instead of starting StaticSiteServer",
    )
    parser.add_argument(
        "--screenshots-dir",
        type=Path,
        default=Path("/tmp/night_camp_e2e_artifacts"),
        help="Directory for J11/self-test screenshots & failure artifacts",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run standalone Playwright + SwiftShader WebGL2 harness self-test",
    )
    parser.add_argument(
        "--fail-fast",
        action="store_true",
        help="Stop after first failing test",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Show HTTP server logs and verbose timing output",
    )
    parser.add_argument(
        "--json-report",
        type=Path,
        default=None,
        help="Optional path to write machine-readable JSON results",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.self_test:
        return run_self_test(screenshots_dir=args.screenshots_dir, verbose=args.verbose)

    all_tests = load_all_tests()
    selected = filter_tests(all_tests, args.tier, args.filter)

    if args.list:
        print_test_list(selected)
        return 0

    if args.dry_run:
        check_floors = args.tier == "all" and not args.filter
        errors = validate_registry(all_tests, selected, check_full_floors=check_floors)
        print_dry_run_report(selected, errors)
        return 1 if errors else 0

    if not selected:
        print("No tests matched the given --tier / --filter criteria.", file=sys.stderr)
        return 1

    dist_dir = args.dist.resolve()
    project_root = args.project_root.resolve()
    screenshots_dir = args.screenshots_dir.resolve()
    screenshots_dir.mkdir(parents=True, exist_ok=True)

    needs_browser = any(t.profile != "static" for t in selected)
    needs_http = needs_browser or any(t.id in _HTTP_STATIC_IDS for t in selected)

    server: StaticSiteServer | None = None
    pool: PagePool | None = None
    base_url = args.url.rstrip("/") if args.url else ""

    if needs_http and not base_url:
        if not (dist_dir.is_dir() and (dist_dir / "index.html").is_file()):
            print(
                f"ERROR: Built dist directory not found at '{dist_dir}' (missing index.html).\n"
                f"Run 'npm run build' inside '{project_root}' first, or pass --url / --dist.",
                file=sys.stderr,
            )
            return 2
        server = StaticSiteServer(dist_dir, verbose=args.verbose)
        base_url = server.start()

    results: list[dict[str, Any]] = []
    passed = 0
    failed = 0
    suite_start = time.monotonic()

    try:
        if needs_browser:
            pool = PagePool(base_url)

        total = len(selected)
        for idx, test in enumerate(selected, start=1):
            t0 = time.monotonic()
            page = None
            tracker = None
            ctx: TestContext | None = None
            boot_diag: dict[str, Any] | None = None
            status = "PASS"
            error_msg = ""
            diag: dict[str, Any] | None = None

            try:
                if test.profile in ("desktop", "mobile_touch", "reduced_motion"):
                    assert pool is not None

                    def _on_boot_fail(p: Any, tr: ErrorTracker | None, boot_exc: BaseException) -> None:
                        nonlocal boot_diag
                        if boot_diag is None:
                            boot_diag = capture_failure_diagnostics(p, tr, test.id, boot_exc, screenshots_dir)

                    page, tracker = pool.acquire(
                        profile=test.profile,
                        hard_reset=test.hard_reset,
                        on_failure=_on_boot_fail,
                    )

                ctx = TestContext(
                    base_url=base_url,
                    dist_dir=dist_dir,
                    project_root=project_root,
                    screenshots_dir=screenshots_dir,
                    pool=pool,
                    page=page,
                    tracker=tracker,
                    test_id=test.id,
                )
                test.fn(ctx)

                if tracker is not None:
                    if test.expect_errors:
                        tracker.assert_no_page_errors(test.id)
                    else:
                        tracker.assert_clean(test.id)

                passed += 1
            except Exception as exc:
                failed += 1
                status = "FAIL"
                error_msg = f"{type(exc).__name__}: {exc}"
                if ctx is not None and ctx.last_failure_diag is not None:
                    diag = ctx.last_failure_diag
                elif boot_diag is not None:
                    diag = boot_diag
                else:
                    diag = capture_failure_diagnostics(page, tracker, test.id, exc, screenshots_dir)
                if pool is not None and test.profile in ("desktop", "mobile_touch", "reduced_motion"):
                    pool.invalidate(test.profile)

            elapsed = time.monotonic() - t0
            feats = ",".join(test.features)
            print(f"[{idx:>3}/{total}] {status} {test.id:<9} ({elapsed:5.2f}s) [{feats}] {test.name}")
            if status == "FAIL":
                print(f"          -> {error_msg}")
                if diag and diag.get("diagnostics_json"):
                    print(f"          -> diagnostics: {diag['diagnostics_json']}")
                if diag and diag.get("screenshot"):
                    print(f"          -> screenshot:  {diag['screenshot']}")

            results.append(
                {
                    "id": test.id,
                    "tier": test.tier,
                    "features": list(test.features),
                    "name": test.name,
                    "profile": test.profile,
                    "status": status,
                    "elapsed_s": round(elapsed, 3),
                    "error": error_msg or None,
                    "diagnostics": diag.get("diagnostics_json") if diag else None,
                    "screenshot": diag.get("screenshot") if diag else None,
                }
            )

            if status == "FAIL" and args.fail_fast:
                print("Stopping early due to --fail-fast.")
                break
    finally:
        if pool is not None:
            pool.close()
        if server is not None:
            server.stop()

    total_elapsed = time.monotonic() - suite_start
    print(f"\n=== Summary: {passed} passed, {failed} failed, {len(results)} run in {total_elapsed:.2f}s ===")

    if args.json_report is not None:
        args.json_report.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "tier": args.tier,
            "filter": args.filter,
            "passed": passed,
            "failed": failed,
            "total_run": len(results),
            "elapsed_s": round(total_elapsed, 3),
            "results": results,
        }
        args.json_report.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    return 0 if (failed == 0 and passed > 0) else 1


if __name__ == "__main__":
    sys.exit(main())
