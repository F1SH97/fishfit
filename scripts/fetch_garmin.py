#!/usr/bin/env python3
"""Fetch live Garmin Connect metrics and write data/<profile>/garmin.json.

Triathlon-aware: pulls recovery/fitness metrics, weekly swim/bike/run volume,
and a multi-sport recent-session list for the dashboard.

This is the deployable equivalent of the taxuspt/garmin_mcp server: it reuses the
same underlying `python-garminconnect` library, but runs headless in CI instead
of as an interactive MCP server, because a static GitHub Pages site cannot speak
the MCP protocol or reach a local server.

Auth is token-only by design: the GARMINTOKENS env var holds a garth token string
minted once locally by scripts/garmin_auth.py (which handles MFA at that step).
No Garmin email or password is ever read here or stored in CI.

Robustness:
- Every endpoint is fetched in isolation; a single failing endpoint never aborts
  the run (safe()).
- Day-based metrics (HRV, sleep, resting HR, Body Battery, VO2, readiness) are
  tried for TODAY and then YESTERDAY, because early in the UTC day "today" is
  often not populated yet even though the data exists in Garmin Connect.
- Diagnostic logging: each metric logs `ok:` with its value or `empty:` with the
  response's top-level keys, so one run reveals exactly what Garmin returned and
  why a field is missing (not-recorded vs response-shape-changed).
- If authentication itself fails it exits non-zero so the workflow does NOT
  overwrite a previously good data file.
"""
from __future__ import annotations

import json
import os
import re
import sys
import warnings
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

warnings.filterwarnings("ignore")  # silence garth deprecation noise in CI logs

try:
    from garminconnect import Garmin
except ImportError:  # pragma: no cover
    print("ERROR: garminconnect not installed. Run: pip install -r scripts/requirements.txt", file=sys.stderr)
    sys.exit(2)

PROFILE = (os.getenv("PROFILE") or "cjf").lower()
if not re.fullmatch(r"[a-z0-9_-]{1,32}", PROFILE):
    print(f"ERROR: invalid PROFILE {PROFILE!r}", file=sys.stderr)
    sys.exit(2)
OUT_PATH = Path(__file__).resolve().parent.parent / "data" / PROFILE / "garmin.json"
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def log(msg: str) -> None:
    print(f"[garmin-sync] {msg}", file=sys.stderr)


def authenticate() -> Garmin:
    tokens = os.getenv("GARMINTOKENS")
    if tokens and len(tokens.strip()) > 512:
        log("Authenticating with stored garth tokens (GARMINTOKENS).")
        api = Garmin()
        api.login(tokens.strip())
        return api
    raise SystemExit(
        "No GARMINTOKENS found. Mint one locally with scripts/garmin_auth.py and "
        "store it as the GARMINTOKENS secret."
    )


def safe(fn, *args, default=None, label=""):
    try:
        return fn(*args)
    except Exception as e:  # noqa: BLE001 - one bad endpoint must not kill the run
        log(f"skip {label or getattr(fn, '__name__', 'call')}: {e}")
        return default


def first_num(d, *keys):
    if not isinstance(d, dict):
        return None
    for k in keys:
        v = d.get(k)
        if isinstance(v, (int, float)):
            return v
    return None


def keyhint(resp):
    if isinstance(resp, dict):
        return "keys=" + str(list(resp.keys())[:10])
    if isinstance(resp, list):
        return f"list[{len(resp)}]"
    return type(resp).__name__


def fmt_time(sec):
    sec = int(round(sec))
    h, m, s = sec // 3600, (sec % 3600) // 60, sec % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def classify(type_key: str) -> str:
    t = (type_key or "").lower()
    if "swim" in t:
        return "swim"
    if any(k in t for k in ("cycling", "biking", "bike", "_ride", "ride")):
        return "bike"
    if "running" in t or t in ("track_running", "trail_running", "treadmill_running"):
        return "run"
    if "multi_sport" in t or "triathlon" in t or "brick" in t:
        return "brick"
    if "strength" in t:
        return "strength"
    return "other"


def fetch(api: Garmin) -> dict:
    today = date.today()
    dates = [today.isoformat(), (today - timedelta(days=1)).isoformat()]
    metrics: dict[str, str] = {}
    scores: dict[str, float] = {}

    def day_metric(getter, label, extractor):
        """Try getter(date) for today then yesterday; extract a number; log ok/empty."""
        last = None
        for d in dates:
            resp = safe(getter, d, label=label)
            last = resp
            if resp:
                try:
                    v = extractor(resp)
                except Exception as e:  # noqa: BLE001
                    log(f"parse-error {label}: {e}")
                    v = None
                if v is not None:
                    log(f"ok: {label} = {v} (date {d})")
                    return v
        log(f"empty: {label} ({keyhint(last)})")
        return None

    # ---- VO2 max (max_metrics, then training_status) ---------------------
    def vo2_from_max(resp):
        r = resp[0] if isinstance(resp, list) and resp else resp
        gm = (r or {}).get("generic") or {}
        v = first_num(gm, "vo2MaxPreciseValue", "vo2MaxValue")
        return round(v, 1) if v else None
    vo2 = day_metric(api.get_max_metrics, "vo2(max_metrics)", vo2_from_max)
    if vo2:
        metrics["vo2"] = f"{vo2}"

    ts = None
    for d in dates:
        ts = safe(api.get_training_status, d, label="training_status")
        if ts:
            break
    if isinstance(ts, dict):
        if "vo2" not in metrics:
            latest = ts.get("mostRecentVO2Max") or {}
            generic = (latest.get("generic") or {}) if isinstance(latest, dict) else {}
            v = first_num(generic, "vo2MaxPreciseValue", "vo2MaxValue")
            if v:
                metrics["vo2"] = f"{round(v, 1)}"
                log(f"ok: vo2(training_status) = {metrics['vo2']}")
        load_block = ts.get("mostRecentTrainingLoadBalance") or {}
        acute = None
        if isinstance(load_block, dict):
            for prof in (load_block.get("metricsTrainingLoadBalanceDTOMap") or {}).values():
                acute = first_num(prof, "acuteTrainingLoad")
                if acute:
                    break
        if acute:
            metrics["load"] = f"{round(acute)}"
            log(f"ok: load = {metrics['load']}")
    if "vo2" not in metrics:
        log("empty: vo2 (both max_metrics and training_status)")
    if "load" not in metrics:
        log(f"empty: load ({keyhint(ts)})")

    # ---- HRV -------------------------------------------------------------
    hrv = day_metric(api.get_hrv_data, "hrv",
                     lambda r: (lambda v: round(v) if v else None)(first_num(r.get("hrvSummary") or {}, "lastNightAvg", "weeklyAvg")))
    if hrv:
        metrics["hrv"] = f"{hrv}"

    # ---- Sleep score -----------------------------------------------------
    def sleep_x(r):
        dto = r.get("dailySleepDTO") or {}
        overall = (dto.get("sleepScores") or {}).get("overall") or {}
        v = first_num(overall, "value")
        return round(v) if v else None
    sleep = day_metric(api.get_sleep_data, "sleep", sleep_x)
    if sleep:
        metrics["sleep"] = f"{sleep}"

    # ---- Resting HR ------------------------------------------------------
    def rhr_x(r):
        allm = r.get("allMetrics", {}).get("metricsMap", {}) if isinstance(r.get("allMetrics"), dict) else {}
        series = allm.get("WELLNESS_RESTING_HEART_RATE") or []
        if series and isinstance(series, list):
            return (lambda v: round(v) if v else None)(first_num(series[0], "value"))
        return (lambda v: round(v) if v else None)(first_num(r, "restingHeartRate"))
    rhr = day_metric(api.get_rhr_day, "rhr", rhr_x)
    if rhr:
        metrics["rhr"] = f"{rhr}"

    # ---- Body Battery + weight (+ RHR fallback) --------------------------
    def stats_x(r):
        return r  # keep whole dict; we pull several fields below
    stats = None
    for d in dates:
        stats = safe(api.get_stats_and_body, d, label="stats_and_body")
        if stats:
            break
    if isinstance(stats, dict):
        bb = first_num(stats, "bodyBatteryMostRecentValue", "bodyBatteryHighestValue")
        if bb:
            metrics["battery"] = f"{round(bb)}"
            log(f"ok: battery = {metrics['battery']}")
        wt = first_num(stats, "weight")  # grams
        if wt:
            metrics["weight"] = f"{round(wt / 1000, 1)}"
            log(f"ok: weight = {metrics['weight']}")
        if "rhr" not in metrics:
            rv = first_num(stats, "restingHeartRate")
            if rv:
                metrics["rhr"] = f"{round(rv)}"
                log(f"ok: rhr(stats) = {metrics['rhr']}")
    if "battery" not in metrics:
        log(f"empty: battery ({keyhint(stats)})")

    # ---- Training readiness score ---------------------------------------
    def readiness_x(r):
        rr = r[0] if isinstance(r, list) and r else r
        v = first_num(rr or {}, "score")
        return round(v) if v else None
    rd = day_metric(api.get_training_readiness, "readiness", readiness_x)
    if rd:
        scores["readiness"] = rd

    # ---- Race predictions (kept; harmless if unused) ---------------------
    predictions: dict[str, object] = {}
    rp = safe(api.get_race_predictions, label="race_predictions")
    if isinstance(rp, list) and rp:
        rp = rp[-1]
    if isinstance(rp, dict):
        k10 = first_num(rp, "raceTime10K", "time10K", "raceTime10k")
        if k10 and 900 < k10 < 12000:
            predictions["k10"] = round(k10)
            predictions["band"] = [round(k10 * 0.975), round(k10 * 1.025)]

    # ---- Personal records: 5 km / 10 km bests ----------------------------
    pr = safe(api.get_personal_record, label="personal_record")
    if isinstance(pr, list):
        for rec in pr:
            if not isinstance(rec, dict):
                continue
            tid = rec.get("typeId")
            val = first_num(rec, "value")
            if not val:
                continue
            if tid == 3 and 600 <= val <= 3600:
                metrics["pb5"] = fmt_time(val)
            elif tid == 4 and 1200 <= val <= 7200:
                metrics["pb10"] = fmt_time(val)

    # ---- Multi-sport activities: weekly volume + recent sessions ---------
    weekly = {"swim": 0.0, "bike": 0.0, "run": 0.0}
    sessions: list[dict] = []
    counts: dict[str, int] = {}
    acts = safe(api.get_activities, 0, 30, label="activities", default=[]) or []
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    for a in acts if isinstance(acts, list) else []:
        try:
            type_key = (a.get("activityType") or {}).get("typeKey") or ""
            sport = classify(type_key)
            counts[sport] = counts.get(sport, 0) + 1
            dist_m = a.get("distance") or 0
            dur_s = a.get("duration") or 0
            dist_km = round(dist_m / 1000, 1)
            start = a.get("startTimeGMT") or a.get("startTimeLocal") or ""
            dt = None
            for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S"):
                try:
                    dt = datetime.strptime(start, fmt)
                    break
                except ValueError:
                    continue
            if dt and dt.replace(tzinfo=timezone.utc) >= week_ago and sport in weekly:
                weekly[sport] += dist_m / 1000

            if len(sessions) < 6:
                # discipline-appropriate headline metric
                metric = ""
                if sport == "swim" and dist_m:
                    metric = fmt_time(dur_s / (dist_m / 100)) + "/100m"
                elif sport == "bike" and dur_s:
                    pw = first_num(a, "avgPower", "averagePower")
                    metric = f"{round(pw)} W" if pw else f"{round(dist_km / (dur_s / 3600), 1)} km/h"
                elif sport == "run" and dist_km:
                    metric = fmt_time(dur_s / dist_km) + "/km"
                elif dist_km:
                    metric = f"{dist_km} km"
                hr = round(a.get("averageHR") or 0) or 0
                label = f"{DAYS[dt.weekday()]} {dt.day} {MON[dt.month - 1]}" if dt else ""
                detail = f"{dist_km} km" if dist_km else (fmt_time(dur_s) if dur_s else "")
                sessions.append({
                    "date": label,
                    "sport": sport,
                    "type": (a.get("activityName") or sport.title())[:28],
                    "detail": detail,
                    "metric": metric or "—",
                    "hr": hr,
                })
        except Exception as e:  # noqa: BLE001
            log(f"skip activity: {e}")

    log(f"activities: {len(acts) if isinstance(acts, list) else 0} fetched, by sport {counts}")
    if weekly["swim"] > 0:
        metrics["swimdist"] = f"{round(weekly['swim'], 1)}"
        log(f"ok: swimdist = {metrics['swimdist']}")
    else:
        log("empty: swimdist (no swim activities in last 7 days)")
    if weekly["bike"] > 0:
        metrics["bikedist"] = f"{round(weekly['bike'])}"
        log(f"ok: bikedist = {metrics['bikedist']}")
    else:
        log("empty: bikedist (no bike activities in last 7 days)")
    if weekly["run"] > 0:
        metrics["rundist"] = f"{round(weekly['run'])}"
        metrics["wdist"] = f"{round(weekly['run'])}"
        log(f"ok: rundist = {metrics['rundist']}")
    else:
        log("empty: rundist (no run activities in last 7 days)")

    # ---- CSS / FTP are not directly exposed by python-garminconnect ------
    # Logged so we know to derive them (CSS from a swim test set, FTP from a
    # cycling power test) in a follow-up once we see what the activity payloads
    # actually carry.
    log("note: css (swim critical speed) not pulled — no direct Garmin endpoint; derive later")
    log("note: ftp (bike) not pulled — no direct Garmin endpoint; derive later")

    out = {
        "live": True,
        "syncedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "Garmin Connect",
        "metrics": metrics,
        "scores": scores,
        "predictions": predictions,
        "sessions": sessions,
    }
    log(f"SUMMARY metrics={sorted(metrics)} scores={sorted(scores)} sessions={len(sessions)}")
    return out


def main() -> int:
    try:
        api = authenticate()
    except SystemExit as e:
        log(str(e))
        return 1
    except Exception as e:  # noqa: BLE001
        log(f"Authentication failed: {e}")
        return 1

    data = fetch(api)
    n = len(data["metrics"]) + len(data["scores"]) + len(data["sessions"]) + len(data["predictions"])
    if n == 0:
        log("Authenticated but fetched zero data points; leaving existing file untouched.")
        return 1

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(data, indent=2) + "\n")
    log(f"Wrote {OUT_PATH} ({len(data['metrics'])} metrics, "
        f"{len(data['scores'])} scores, {len(data['sessions'])} sessions).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
