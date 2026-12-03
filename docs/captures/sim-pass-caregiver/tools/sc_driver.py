"""Seed + stand-ins for the CAREGIVER simulator pass (2026-12-02). Run from a backend checkout (develop):

    OAKLY_ENV_FILE=<scratch.env> PYTHONPATH=. .venv/bin/python sc_driver.py --env-file <scratch.env> --out <dir> [--seed]

What is REAL
- Every step below that has an API goes through the running API over HTTP (register, verify, onboarding, admin approval, the
  FallGuard training flag, bookings, payment verification, the caregiver actions, vitals, care notes, the care plan, chat, the
  bank account, the care package order and its payment webhook, FallGuard consents and submit).
- Recurring bookings have NO public route (the care-package code calls the internal service), so the two plain series are made
  IN-PROCESS with the real ``app.services.recurring_visits.create_recurring_booking`` + ``dispatch.start_dispatch`` (labelled).
- The 24 h earning hold is ended IN-PROCESS: the earning's ``available_at`` is moved into the past by SQL, then the real
  ``app.services.earnings.release_due`` (the ARQ job's body) runs once (labelled).

What is FAKE / SIMULATED
- Paystack is a LOCAL FAKE on :9942 (app/tests/fake_meta.py); its checkout URL points at a fake checkout page on :9943. The bank
  holder names are what the fake returns for these placeholder accounts. Nothing here proves live Paystack.
- Expo push is a local fake on :9944 (bodies recorded in <out>/pushes.jsonl). No real push is sent.
- Direct SQL (no API exists): the admin user (seed_admin_session), moving a booking's times (to make "today" and "past" visits),
  moving actual_start_time back 90 minutes (a normal-length visit), and the earning's available_at (above).

Control API on :9943 (/ctl/<action>), see ``ctl`` below. Placeholder data only (example.com, fake phones, placeholder names).
"""

import os
import sys

# The app's settings must read the scratch env file (not capture_caregiver_flow's placeholders), because this driver also calls
# service functions in-process (they encrypt visit codes and send pushes with the real settings). Values are never printed.
if os.environ.get("OAKLY_ENV_FILE"):
    for _line in open(os.environ["OAKLY_ENV_FILE"]).read().splitlines():
        if "=" in _line and not _line.lstrip().startswith("#"):
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip())

import argparse  # noqa: E402
import hashlib  # noqa: E402
import hmac  # noqa: E402
import json  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
import urllib.parse  # noqa: E402
import uuid  # noqa: E402
from datetime import date, datetime, timedelta, timezone  # noqa: E402
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer  # noqa: E402
from pathlib import Path  # noqa: E402
from zoneinfo import ZoneInfo  # noqa: E402

from scripts.capture_caregiver_flow import (  # noqa: E402
    DB, PLACEHOLDER_PASSWORD, Ctx, FakePaystack, Recorder, approve_caregiver, onboard_caregiver, post_location, read_env,
    seed_admin_session,
)

PASSWORD = PLACEHOLDER_PASSWORD
LAGOS = ZoneInfo("Africa/Lagos")
PATIENTS = {"ada": ("ada@example.com", "+2348031230001", "Ada Okafor"),
            "bola": ("bola@example.com", "+2348031230002", "Bola Adebayo")}
CARERS = {"grace": "Grace Adeyemi", "chidi": "Chidi Eze"}
PENDING = ("pending", "Funke Balogun")
WEBHOOK = "/api/v1/payment/paystack/webhook"
FG = "/api/v1/fallguard"
ADDR = {"patient_address": "12 Admiralty Way, Lekki Phase 1", "patient_latitude": 6.4474, "patient_longitude": 3.4723,
        "patient_city": "Lagos", "patient_state": "Lagos"}
# Ports: SC_PORT_BASE (default 9942) gives Paystack, ctl/checkout and Expo on BASE, BASE+1, BASE+2, so two sessions can run it.
_BASE = int(os.environ.get("SC_PORT_BASE", "9942"))
PORT_PAYSTACK, PORT_CTL, PORT_PUSH = _BASE, _BASE + 1, _BASE + 2


def zero_answers() -> list:
    from scripts.capture_patient_fallguard import PART_A_ZERO, ZERO_B
    return PART_A_ZERO + ZERO_B


class CheckoutPaystack(FakePaystack):
    def _initialize(self, payload: dict) -> dict:
        out = super()._initialize(payload)
        if out.get("status"):
            out["data"]["authorization_url"] = f"http://localhost:{PORT_CTL}/pay/{payload['reference']}"
        return out


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--env-file", required=True)
    p.add_argument("--base-url", default="http://127.0.0.1:8041")
    p.add_argument("--db-url", default="postgresql://oakly:oakly@127.0.0.1:5432/oakly_simpass_cg")
    p.add_argument("--out", required=True)
    p.add_argument("--seed", action="store_true")
    args = p.parse_args()

    env = read_env(args.env_file)
    secret = env["PAYSTACK_SECRET_KEY"]
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    rec = Recorder(args.base_url, out)
    rec.quiet = True
    db = DB(args.db_url)
    tag = uuid.uuid4().hex[:6]
    fake = CheckoutPaystack()
    # Bank holder names the fake returns. Grace's is NOT her name (held for Finance's name review); Chidi's matches (approved).
    fake.accounts[("0000000011", "058")] = "SAMPLE OTHERPERSON"
    fake.accounts[("0000000020", "058")] = "CHIDI EZE"
    lock = threading.Lock()
    state_file = out / "seed_state.json"
    state: dict = json.loads(state_file.read_text()) if state_file.exists() else {}

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.tests.fake_meta import serve_fake_paystack

    Session = sessionmaker(bind=create_engine(args.db_url))  # the in-process service calls (labelled where used)
    paystack_server = serve_fake_paystack(fake, host="127.0.0.1", port=PORT_PAYSTACK)
    ctx = Ctx(rec, db, env, None, tag, fake)  # type: ignore[arg-type]
    H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731
    tokens: dict = {}

    # --- fake Expo push (started before seeding: the API pushes offers while we seed) ---------------------------------------------
    class PushHandler(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            n = int(self.headers.get("Content-Length", "0"))
            with (out / "pushes.jsonl").open("a") as fh:
                fh.write(self.rfile.read(n).decode() + "\n")
            data = json.dumps({"data": [{"status": "ok", "id": str(uuid.uuid4())}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *a):
            pass

    push = ThreadingHTTPServer(("127.0.0.1", PORT_PUSH), PushHandler)
    threading.Thread(target=push.serve_forever, daemon=True).start()

    # --- helpers ------------------------------------------------------------------------------------------------------------------
    def save_state() -> None:
        state_file.write_text(json.dumps(state, indent=2, default=str))

    def phase(name: str, fn):
        """Run a seed phase once; its result is kept in seed_state.json so a re-run resumes after the last finished phase."""
        if name in state:
            print("skip (done before):", name, flush=True)
            return state[name]
        print("phase:", name, flush=True)
        res = fn()
        state[name] = res if res is not None else True
        save_state()
        return state[name]

    def login(email: str) -> str:
        hit = tokens.get(email)
        if hit and hit[1] > time.time():
            return hit[0]
        r = rec.http.post("/api/v1/auth/login/mobile", json={"email_or_phone": email, "password": PASSWORD})
        if r.status_code != 200:
            raise RuntimeError(f"login {email}: {r.status_code} {r.text[:200]}")
        tokens[email] = (r.json()["access_token"], time.time() + 600)
        return tokens[email][0]

    def carer_token(key: str) -> str:
        return login(f"{key}@example.com")

    def ptoken(who: str) -> str:
        return login(PATIENTS[who][0])

    def one(sql: str, params: tuple = ()):
        rows = db.run(sql, params)
        return rows[0][0] if rows else None

    def patient_id(who: str) -> str:
        return str(one("SELECT p.id FROM patients p JOIN users u ON u.id = p.user_id WHERE u.email = %s", (PATIENTS[who][0],)))

    def caregiver_id(key: str) -> str:
        return str(one("SELECT c.id FROM caregivers c JOIN users u ON u.id = c.user_id WHERE u.email = %s", (f"{key}@example.com",)))

    def booker_of(bid: str) -> str:
        email = one("SELECT u.email FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN users u ON u.id = p.user_id"
                    " WHERE b.id = %s", (bid,))
        return next(k for k, v in PATIENTS.items() if v[0] == email)

    def check(r, label: str, ok=(200, 201)):
        if r.status_code not in ok:
            raise RuntimeError(f"{label}: {r.status_code} {r.text[:400]}")
        return r.json() if r.content else None

    def webhook(reference: str, amount_kobo: int) -> int:
        payload = {"event": "charge.success", "data": {"reference": reference, "amount": amount_kobo, "currency": "NGN",
                                                       "status": "success", "fees": 25000}}
        raw = json.dumps(payload).encode()
        sig = hmac.new(secret.encode(), raw, hashlib.sha512).hexdigest()
        return rec.http.post(WEBHOOK, content=raw, headers={"content-type": "application/json", "x-paystack-signature": sig}).status_code

    def booking_body(hours: float, dur: int, service: str, **kw) -> dict:
        body = {"service_type": service, "assistance_type": kw.pop("assistance", "Wound dressing and medication"), "duration_hours": dur,
                "scheduled_date": (datetime.utcnow() + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:00"), "booking_for": "myself",
                **ADDR}
        body.update(kw)
        return body

    def make_booking(who: str, hours: float = 48, dur: int = 2, service: str = "nurse", paid: bool = True, **kw) -> str:
        """A real patient booking (POST /booking/create) paid through the fake Paystack (verify-payment): paying starts dispatch."""
        tp = ptoken(who)
        res = check(rec.http.post("/api/v1/booking/create", json=booking_body(hours, dur, service, **kw), headers=H(tp)), "create booking")
        if paid:
            ref = res.get("paystack_reference") or one("SELECT paystack_reference FROM bookings WHERE id = %s", (res["id"],))
            fake.paid.add(ref)
            check(rec.http.post(f"/api/v1/booking/booking/{res['id']}/verify-payment", headers=H(tp)), "verify payment")
        return str(res["id"])

    def cg_loc(key: str, off: float = 0.001) -> None:
        post_location(ctx, "loc", carer_token(key), available=True, offset=off)

    def cg_action(key: str, bid: str, body: dict) -> dict:
        if body["action"] in ("accept", "on_my_way", "arrived", "start"):
            cg_loc(key, 0.001 if key == "grace" else 0.002)
        r = rec.http.post(f"/api/v1/booking/caregiver/action/{bid}", json=body, headers=H(carer_token(key)))
        try:
            b = r.json()
        except ValueError:
            b = r.text
        return {"status_code": r.status_code, "body": b}

    def must(res: dict, label: str) -> dict:
        if res["status_code"] != 200:
            raise RuntimeError(f"{label}: {res}")
        return res

    def move(bid: str, hours: float, dur: int = 2) -> None:
        """SQL (no API): put the visit `hours` from now."""
        start = datetime.utcnow() + timedelta(hours=hours)
        db.run("UPDATE bookings SET scheduled_date = %s, scheduled_end_date = %s WHERE id = %s", (start, start + timedelta(hours=dur), bid))

    def visit_code(bid: str) -> str:
        return rec.http.get(f"/api/v1/booking/booking/{bid}", headers=H(ptoken(booker_of(bid)))).json().get("visit_code")

    def vitals(key: str, who: str, rows: list) -> None:
        cuid = one("SELECT id FROM users WHERE email = %s", (f"{key}@example.com",))
        for vt, val, unit in rows:
            check(rec.http.post("/api/v1/vitals/", headers=H(carer_token(key)), json={
                "patient_id": patient_id(who), "recorded_by_user_id": str(cuid), "vital_type": vt, "value": val, "unit": unit,
                "source": "manual"}), f"vital {vt}")

    def note(key: str, bid: str, text: str) -> None:
        check(rec.http.post(f"/api/v1/caregiver/bookings/{bid}/documentation", headers=H(carer_token(key)),
                            json={"body": text, "client_entry_id": str(uuid.uuid4())}), "care note")

    def run_visit(key: str, bid: str, vit: list | None = None, notes: list | None = None, short: bool = False) -> None:
        """Accept, on my way, start with the patient's visit code, vitals + care notes, complete. A normal visit has its
        actual_start_time moved 90 minutes back by SQL first (a 90-minute visit: earning pending_clearance); a short one is
        completed at once (under 50% on site: the earning is credited HELD for Finance)."""
        who = booker_of(bid)
        move(bid, 0.1, 2)
        must(cg_action(key, bid, {"action": "accept"}), "accept")
        must(cg_action(key, bid, {"action": "on_my_way"}), "on_my_way")
        must(cg_action(key, bid, {"action": "start", "visit_code": visit_code(bid)}), "start")
        if vit:
            vitals(key, who, vit)
        for t in notes or []:
            note(key, bid, t)
        if not short:
            db.run("UPDATE bookings SET actual_start_time = now() at time zone 'utc' - interval '90 minutes' WHERE id = %s", (bid,))
        must(cg_action(key, bid, {"action": "complete"}), "complete")

    def age(bid: str, days: float) -> None:
        """SQL (no API): date a completed visit `days` in the past (schedule and the on-site times)."""
        start = datetime.utcnow() - timedelta(days=days)
        db.run("UPDATE bookings SET scheduled_date = %s, scheduled_end_date = %s, actual_start_time = %s, actual_end_time = %s"
               " WHERE id = %s", (start, start + timedelta(hours=2), start, start + timedelta(minutes=95), bid))

    def release(bids: list | None = None, key: str = "grace") -> int:
        """SIMULATED 24 h: move the pending earnings' available_at into the past (SQL), then run the real release job in-process."""
        from app.services.earnings import release_due
        if bids is None:
            db.run("UPDATE caregiver_transactions SET available_at = now() at time zone 'utc' - interval '1 minute'"
                   " WHERE caregiver_id = %s AND status = 'pending_clearance'", (caregiver_id(key),))
        else:
            for b in bids:
                db.run("UPDATE caregiver_transactions SET available_at = now() at time zone 'utc' - interval '1 minute'"
                       " WHERE booking_id = %s AND status = 'pending_clearance'", (b,))
        s = Session()
        try:
            n = release_due(s)
            s.commit()
            return n
        finally:
            s.close()

    def make_series(who: str, recurrence: dict, service: str = "nurse", per_day_kobo: int = 1_000_000) -> str:
        """IN-PROCESS (no public route): the real create_recurring_booking, paid, then the real start_dispatch (wave 1)."""
        from app.services import visit_days
        from app.services.dispatch import start_dispatch
        from app.services.recurring_visits import create_recurring_booking
        n = len(visit_days.expand(recurrence))
        s = Session()
        try:
            b = create_recurring_booking(
                s, patient_id=uuid.UUID(patient_id(who)), service_type=service, assistance_type="Daily wound care and medication check",
                recurrence=recurrence, booking_for="Myself", total_amount_kobo=n * per_day_kobo * 11 // 10,
                service_fee_kobo=n * per_day_kobo, platform_fee_kobo=n * per_day_kobo // 10, paid=True,
                special_instructions="Please call on arrival; the gate code is with security.", **ADDR)
            s.commit()
            bid = b.id
            start_dispatch(s, bid)
            return str(bid)
        finally:
            s.close()

    def lagos_clock(hours_from_now: float) -> tuple[date, str]:
        t = datetime.now(timezone.utc).astimezone(LAGOS) + timedelta(hours=hours_from_now)
        minute = 0 if t.minute < 30 else 30
        if t.date() != datetime.now(timezone.utc).astimezone(LAGOS).date():  # never spill into tomorrow
            return datetime.now(timezone.utc).astimezone(LAGOS).date(), "23:00"
        return t.date(), f"{t.hour:02d}:{minute:02d}"

    def order_body(**kw) -> dict:
        body = {"idempotency_key": uuid.uuid4().hex, "task_codes": ["laundry"], "condition_codes": [], "term_months": 1, "tier": "basic",
                "addon_codes": [], "specialist_choices": [], "booking_for": "Myself", "expected_total_kobo": 17_000_000, **ADDR}
        body.update(kw)
        return body

    def register_patient(who: str) -> None:
        email, phone, name = PATIENTS[who]
        if one("SELECT id FROM users WHERE email = %s", (email,)):
            return
        check(rec.http.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD, "full_name": name,
                                                            "phone_number": phone, "user_type": "patient"}), f"register {who}")
        code = one("SELECT verification_code FROM users WHERE email = %s", (email,))
        check(rec.http.post("/api/v1/auth/verify-email", json={"email": email, "code": code}), f"verify {who}")

    # --- the seed -----------------------------------------------------------------------------------------------------------------
    def seed() -> None:
        admin = seed_admin_session(rec, db, env, f"admin{tag}@example.com")

        def p_pricing():
            check(rec.http.post("/api/v1/booking-settings/", headers=H(admin), json={
                "base_fee": 5000.0, "platform_fee_percent": 10.0, "multipliers": {"nurse": 1.0, "caregiver": 0.8},
                "reason": "First pricing version for the caregiver simulator pass"}), "pricing")
        phase("pricing", p_pricing)

        def p_people():
            for i, (key, name) in enumerate(CARERS.items()):
                cg = onboard_caregiver(ctx, key, f"{key}@example.com", name, capture=False)
                approve_caregiver(ctx, admin, cg, capture=False)  # licence verified, skills nurse + caregiver, approved
                post_location(ctx, "loc", cg["token"], available=True, offset=0.001 * (i + 1))
            check(rec.http.put(f"/api/v1/admin/caregivers/{caregiver_id('grace')}/fallguard-training", headers=H(admin),
                               json={"trained": True, "reason": "Completed the FallGuard course (placeholder)"}), "fallguard training")
            check(rec.http.put(f"/api/v1/admin/caregivers/{caregiver_id('chidi')}/skills", headers=H(admin),
                               json={"skills": [{"service_type": "caregiver"}]}), "chidi skills")
            onboard_caregiver(ctx, PENDING[0], f"{PENDING[0]}@example.com", PENDING[1], capture=False)  # under review, not approved
            for who in PATIENTS:
                register_patient(who)
            return {"grace": caregiver_id("grace"), "chidi": caregiver_id("chidi"), "ada": patient_id("ada"), "bola": patient_id("bola")}
        phase("people", p_people)

        def p_fallguard():
            tp = ptoken("ada")
            ver = check(rec.http.get(f"{FG}/consents", headers=H(tp)), "consents")["text_version"]
            check(rec.http.post(f"{FG}/consents", headers=H(tp), json={"decisions": [
                {"consent_type": "SERVICE", "granted": True}, {"consent_type": "SHARING", "granted": True},
                {"consent_type": "RESEARCH_TRAINING", "granted": False}],
                "text_version": ver, "given_by_role": "CLIENT", "proxy_attested": False}), "consents post")
            res = check(rec.http.post(f"{FG}/submit", headers=H(tp), json={"answers": zero_answers(), "date_of_birth": "1946-05-20"}),
                        "fallguard submit")
            return {"assessment_id": res.get("id"), "patient_id": res.get("patient_id")}
        phase("fallguard", p_fallguard)

        def p_past():
            v1 = make_booking("ada", 48, 2)
            run_visit("grace", v1, vit=[("heart_rate", "74", "bpm"), ("blood_pressure", "128/84", "mmHg"), ("temperature", "36.8", "°C"),
                                        ("respiratory_rate", "16", "breaths/min"), ("blood_glucose", "112", "mg/dL")],
                      notes=["Dressing on the left shin changed; the wound edges look clean and dry. Took her morning tablets with breakfast."])
            v2 = make_booking("bola", 48, 2)
            run_visit("grace", v2, vit=[("heart_rate", "96", "bpm"), ("blood_pressure", "168/102", "mmHg"), ("temperature", "37.2", "°C")],
                      notes=["Blood pressure high today (168/102). Rechecked after 10 minutes rest, still high. Advised the family to call "
                             "the doctor and to keep a log of readings this week."])
            v3 = make_booking("ada", 48, 2)
            run_visit("grace", v3, vit=[("heart_rate", "78", "bpm"), ("blood_pressure", "132/86", "mmHg")],
                      notes=["Walked to the gate and back with the frame. Steady on her feet. Appetite good."])
            v4 = make_booking("bola", 48, 2)
            run_visit("grace", v4, vit=[("temperature", "36.6", "°C")], notes=["Short visit: family asked to reschedule the bath."],
                      short=True)
            released = release([v1, v2])  # v1, v2: AVAILABLE. v3 stays pending (the 24 h hold). v4 is HELD (a short visit).
            age(v1, 9)
            age(v2, 5)
            age(v4, 2)
            age(v3, 0.5)
            return {"available_1": v1, "available_2": v2, "pending_24h": v3, "held_short_visit": v4, "released": released}
        phase("past_visits", p_past)

        def p_today():
            bid = make_booking("ada", 30, 2, assistance="Wound dressing, medication check and vitals")
            must(cg_action("grace", bid, {"action": "accept"}), "accept today")
            move(bid, 0.75, 2)  # SQL: starts ~45 minutes from now
            tp = ptoken("ada")
            for text in ("Good morning Grace, the gate is the black one next to the pharmacy.",
                         "Mum has had breakfast. Please remember her blood pressure tablets."):
                check(rec.http.post(f"/api/v1/booking/chat/{bid}/send", json={"message": text}, headers=H(tp)), "chat patient")
            check(rec.http.post(f"/api/v1/booking/chat/{bid}/send", json={"message": "Thank you, I will see you soon."},
                                headers=H(carer_token("grace"))), "chat grace")
            check(rec.http.post(f"/api/v1/booking/chat/{bid}/send", json={"message": "Will you be bringing new dressings or should I buy some?"},
                                headers=H(tp)), "chat patient 2")
            plan = check(rec.http.post(f"/api/v1/caregiver/bookings/{bid}/care-plan", headers=H(carer_token("grace")), json={
                "diagnosis": "Leg ulcer (left shin) with high blood pressure", "risk_level": "medium", "duration_days": 30,
                "review_every_days": 7,
                "goals": [{"title": "Wound heals fully", "target": "Wound closed within 4 weeks", "frequency": "ongoing"},
                          {"title": "Blood pressure under control", "target": "Below 140/90 on most readings", "frequency": "daily"}],
                "tasks": [{"title": "Change the wound dressing", "time_slot": "morning", "time_of_day": "09:00", "days_of_week": [1, 3, 5]},
                          {"title": "Check blood pressure", "time_slot": "morning", "time_of_day": "10:00", "days_of_week": [1, 2, 3, 4, 5, 6, 7]},
                          {"title": "Walk with the frame for 10 minutes", "time_slot": "afternoon", "days_of_week": [1, 2, 3, 4, 5]}],
                "allergies": ["Penicillin"], "special_instructions": ["Keep the leg raised when sitting"]}), "care plan")
            return {"today_visit": bid, "care_plan": plan.get("id") if isinstance(plan, dict) else None}
        phase("today", p_today)

        def p_chidi():
            # The "caregiver" service is disabled in the default catalogue: the admin enables it (real admin API) only while
            # Ada books Chidi's visit, then disables it again so the catalogue is back to its default.
            svc = {"display_name": "Caregiver visit", "mode": "home", "min_minutes": 60, "step_minutes": 30, "max_minutes": 1440,
                   "sort_order": 40}
            check(rec.http.put("/api/v1/admin/service-catalog/caregiver", headers=H(admin),
                               json={**svc, "enabled": True, "reason": "Simulator pass: one caregiver visit for Chidi"}), "enable caregiver")
            try:
                bid = make_booking("ada", 28, 3, service="caregiver", assistance="Bathing and help around the house")
            finally:
                check(rec.http.put("/api/v1/admin/service-catalog/caregiver", headers=H(admin),
                                   json={**svc, "enabled": False, "reason": "Simulator pass: back to the default"}), "disable caregiver")
            must(cg_action("chidi", bid, {"action": "accept"}), "chidi accept")
            check(rec.http.put("/api/v1/caregiver/bank-account", headers=H(carer_token("chidi")),
                               json={"account_number": "0000000020", "bank_code": "058"}), "chidi bank")
            return {"chidi_visit": bid}
        phase("chidi", p_chidi)

        def p_series_accepted():
            day, clock = lagos_clock(4)
            bid = make_series("bola", {"pattern": "daily", "start_date": day.isoformat(), "end_date": (day + timedelta(days=5)).isoformat(),
                                       "start_local": clock, "minutes_per_day": 120})
            must(cg_action("grace", bid, {"action": "accept"}), "series accept")
            return {"series_accepted": bid}
        phase("series_accepted", p_series_accepted)

        def p_offers():
            cg_loc("grace")
            a1 = make_booking("bola", 50, 2, assistance="Post-surgery wound check")
            a2 = make_booking("ada", 74, 3, assistance="Medication review and vitals")
            start = datetime.now(timezone.utc).astimezone(LAGOS).date() + timedelta(days=3)
            s1 = make_series("ada", {"pattern": "weekdays", "weekdays": [0, 2, 4], "start_date": start.isoformat(),
                                     "end_date": (start + timedelta(days=13)).isoformat(), "start_local": "08:00", "minutes_per_day": 90})
            tp = ptoken("bola")
            o = check(rec.http.post("/api/v1/packages/orders", headers=H(tp), json=order_body()), "package order")
            fake.paid.add(o["paystack_reference"])
            if webhook(o["paystack_reference"], 17_000_000) != 200:
                raise RuntimeError("package webhook failed")
            team = check(rec.http.get(f"/api/v1/packages/orders/{o['id']}", headers=H(tp)), "order")["care_team"]
            return {"single_offer_1": a1, "single_offer_2": a2, "series_offer": s1, "package_order": o["id"],
                    "package_slot_offers": [t["booking_id"] for t in team]}
        phase("offers", p_offers)

        def p_bank():
            return check(rec.http.put("/api/v1/caregiver/bank-account", headers=H(carer_token("grace")),
                                      json={"account_number": "0000000011", "bank_code": "058"}), "grace bank").get("name_review_status")
        phase("grace_bank", p_bank)
        print("SEEDED", flush=True)

    if args.seed:
        if state.get("done"):
            print("already seeded (seed_state.json says done); skipping", flush=True)
        else:
            seed()
            state["done"] = True
            save_state()
        summary = {k: v for k, v in state.items() if k not in ("pricing", "grace_bank", "done")}
        summary["grace_bank_review"] = state.get("grace_bank")
        (out / "seed_summary.json").write_text(json.dumps(summary, indent=2, default=str))
        print("SUMMARY " + json.dumps(summary, default=str), flush=True)

    # --- control API --------------------------------------------------------------------------------------------------------------
    def kinds() -> dict:
        today = (state.get("today") or {}).get("today_visit")
        return {"today": today, **{k: v for k, v in (state.get("offers") or {}).items()},
                **(state.get("past_visits") or {}), **(state.get("series_accepted") or {}), **(state.get("chidi") or {})}

    def ctl(action: str, q: dict) -> dict:
        arg = lambda name, default=None: q.get(name, [default])[0]  # noqa: E731
        cg = arg("cg", "grace")
        if action == "vcode":
            return {"code": one("SELECT verification_code FROM users WHERE email = %s", (arg("email"),))}
        if action == "setcode":  # known password-reset code for a scratch user
            from app.services.password_reset import hash_code
            uid = one("SELECT id FROM users WHERE email = %s", (arg("email"),))
            db.run("UPDATE users SET password_reset_code_hash = %s WHERE email = %s", (hash_code(uid, arg("code")), arg("email")))
            return {"set": True}
        if action == "ids":
            return kinds()
        bid = arg("id") or kinds().get("today")
        if action == "visitcode":  # what the patient's app shows (GET /booking/booking/{id} as the booker)
            return {"id": bid, "visit_code": visit_code(bid)}
        if action == "unlock":  # SQL: clear the visit-code lock (stands in for the 15 minute wait)
            db.run("UPDATE bookings SET visit_code_locked_until = NULL, visit_code_failed_attempts = 0 WHERE id = %s", (bid,))
            return {"unlocked": bid}
        if action == "cgmsg":  # the booking's PATIENT sends the caregiver a chat message
            who = booker_of(bid)
            r = rec.http.post(f"/api/v1/booking/chat/{bid}/send", json={"message": arg("text", "Hello Grace, are you on your way?")},
                              headers=H(ptoken(who)))
            return {"status_code": r.status_code, "from": who}
        if action == "offer":  # one more single paid booking, offered to the carers (grace for nurse)
            cg_loc(cg)
            nb = make_booking(arg("who", "bola"), float(arg("h", "50")), int(arg("dur", "2")), service=arg("service", "nurse"))
            return {"created": nb}
        if action == "seriesoffer":
            cg_loc(cg)
            start = datetime.now(timezone.utc).astimezone(LAGOS).date() + timedelta(days=int(arg("in_days", "2")))
            nb = make_series(arg("who", "bola"), {"pattern": "daily", "start_date": start.isoformat(),
                                                  "end_date": (start + timedelta(days=int(arg("days", "5")) - 1)).isoformat(),
                                                  "start_local": arg("at", "09:00"), "minutes_per_day": int(arg("minutes", "120"))})
            return {"created": nb}
        if action == "packageoffer":
            cg_loc(cg)
            tp = ptoken(arg("who", "bola"))
            o = check(rec.http.post("/api/v1/packages/orders", headers=H(tp), json=order_body()), "package order")
            fake.paid.add(o["paystack_reference"])
            return {"webhook": webhook(o["paystack_reference"], 17_000_000), "order": o["id"]}
        if action in ("accept", "onmyway", "arrived", "complete", "decline"):
            body = {"action": {"onmyway": "on_my_way"}.get(action, action)}
            if action == "decline":
                body["reason"] = arg("reason", "Too far")
            return cg_action(cg, bid, body)
        if action == "start":
            return cg_action(cg, bid, {"action": "start", "visit_code": visit_code(bid)})
        if action == "hours":  # SQL: move a booking to h hours from now
            move(bid, float(arg("h", "1")), int(arg("dur", "2")))
            return {"moved": bid}
        if action == "cgloc":
            cg_loc(cg, float(arg("off", "0.001")))
            return {"ok": True}
        if action == "release":  # SIMULATED 24 h hold end + the real release job
            return {"released": release(None, cg)}
        if action == "state":
            rows = db.run("SELECT b.id, b.booking_code, b.status, b.service_type, b.scheduled_date, b.recurrence IS NOT NULL,"
                          " b.package_slot_id IS NOT NULL, u.email FROM bookings b JOIN patients p ON p.id = b.patient_id"
                          " JOIN users u ON u.id = p.user_id LEFT JOIN caregivers c ON c.id = b.caregiver_id"
                          " WHERE c.user_id = (SELECT id FROM users WHERE email = %s) OR b.id IN (SELECT booking_id FROM booking_notifications"
                          " WHERE caregiver_id = (SELECT c2.id FROM caregivers c2 JOIN users u2 ON u2.id = c2.user_id WHERE u2.email = %s))"
                          " ORDER BY b.scheduled_date", (f"{cg}@example.com", f"{cg}@example.com"))
            return {"bookings": [{"id": str(r[0]), "code": r[1], "status": r[2], "service": r[3], "at_utc": r[4], "series": r[5],
                                  "package": r[6], "patient": r[7]} for r in rows], "kinds": kinds()}
        # --- pass 2 (2026-12-03) ---------------------------------------------------------------------------------------------
        if action == "bankdecide":  # Finance's decision through the REAL admin API (a fresh placeholder admin per call)
            adm = seed_admin_session(rec, db, env, f"fin{uuid.uuid4().hex[:6]}@example.com")
            cid = caregiver_id(cg)
            items = check(rec.http.get("/api/v1/admin/payouts/bank-reviews", headers=H(adm)), "bank reviews")["items"]
            item = next((i for i in items if str(i["caregiver_id"]) == cid), None)
            if item is None:
                return {"error": "no pending review for " + cg}
            verb = "approve" if arg("decision", "approve") == "approve" else "reject"
            r = rec.http.post(f"/api/v1/admin/payouts/bank-reviews/{cid}/{verb}", headers=H(adm),
                              json={"reason": arg("reason", "Placeholder Finance review"), "review_token": item["review_token"]})
            return {"status_code": r.status_code, "decision": verb}
        if action == "dayresched":  # the booker moves ONE visit day of a series (REAL patient API); day = 1-based index
            tp = ptoken(booker_of(bid))
            days = check(rec.http.get(f"/api/v1/booking/{bid}/visit-days", headers=H(tp)), "visit days")
            rows = days["visit_days"]
            day = next(d for d in rows if int(d["day_index"]) == int(arg("day", "2")))
            new = datetime.fromisoformat(str(day["starts_at"]).replace("Z", "")) + timedelta(hours=float(arg("shift_h", "2")))
            r = rec.http.post(f"/api/v1/booking/{bid}/visit-days/{day['id']}/reschedule", headers=H(tp),
                              json={"new_scheduled_date": new.strftime("%Y-%m-%dT%H:%M:00"), "request_id": uuid.uuid4().hex})
            return {"status_code": r.status_code, "body": r.json() if r.content else None}
        if action == "chatage":  # SQL (stands in for waiting): the visit ended `h` hours ago, so the 24 h chat window is judged
            db.run("UPDATE bookings SET actual_end_time = now() at time zone 'utc' - make_interval(mins => %s) WHERE id = %s",
                   (int(float(arg("h", "25")) * 60), bid))
            return {"aged": bid}
        if action == "staleloc":  # SQL (stands in for waiting): the carer's last fix is `h` hours old
            db.run("UPDATE caregiver_locations SET updated_at = now() at time zone 'utc' - make_interval(mins => %s),"
                   " location_nudged_at = NULL WHERE caregiver_id = %s", (int(float(arg("h", "7")) * 60), caregiver_id(cg)))
            return {"stale": cg}
        if action == "nudge":  # IN-PROCESS: one run of the real location_nudge job body (push goes to the fake Expo)
            from app.services.location_nudge import nudge_stale_locations
            s = Session()
            try:
                n = nudge_stale_locations(s)
                s.commit()
                return {"nudged": n}
            finally:
                s.close()
        if action == "sql1":  # read-only helper for the walk: one scalar
            return {"value": one(arg("q"))} if arg("q", "").lower().startswith("select") else {"error": "select only"}
        return {"error": "unknown action"}

    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, body: str, ctype: str = "text/html; charset=utf-8") -> None:
            data = body.encode()
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):  # noqa: N802
            path, _, qs = self.path.partition("?")
            query = urllib.parse.parse_qs(qs)
            parts = [x for x in path.split("/") if x]
            with lock:
                if parts[:1] == ["ctl"] and len(parts) == 2:
                    try:
                        self._send(200, json.dumps(ctl(parts[1], query), default=str), "application/json")
                    except Exception as exc:  # noqa: BLE001
                        self._send(500, json.dumps({"error": repr(exc)[:500]}), "application/json")
                    return
                if parts[:1] == ["pay"] and len(parts) == 2:
                    ref = parts[1]
                    init = next((x for x in fake.initialised if x["reference"] == ref), None)
                    amount = f"{init['amount'] / 100:,.0f}" if init else "?"
                    self._send(200, PAGE.format(title="Fake Paystack checkout", body=(
                        f"<p>Pay <b>NGN {amount}</b><br><small>{ref}</small></p>"
                        f"<a class='b' href='/pay/{ref}/confirm'>Pay NGN {amount}</a>"
                        f"<a class='c' href='/pay/{ref}/cancel'>Cancel payment</a>")))
                    return
                if parts[:1] == ["pay"] and len(parts) == 3 and parts[2] == "confirm":
                    fake.paid.add(parts[1])
                    self._send(200, PAGE.format(title="Payment successful", body="<p>Your payment was received. Close this window.</p>"))
                    return
                if parts[:1] == ["pay"] and len(parts) == 3 and parts[2] == "cancel":
                    self._send(200, PAGE.format(title="Payment cancelled", body="<p>You cancelled the payment. Close this window.</p>"))
                    return
                if parts[:1] == ["payment"]:
                    self._send(200, PAGE.format(title="Back to the app", body="<p>Close this window to go back to the app.</p>"))
                    return
            self._send(404, "not found", "text/plain")

        def log_message(self, *a):
            pass

    print("READY: log in with the example.com emails and the placeholder password", flush=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT_CTL), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        push.shutdown()
        paystack_server.shutdown()


PAGE = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system;padding:32px;text-align:center">
<h2>{title}</h2>{body}<style>a{{display:block;margin:20px auto;padding:18px;border-radius:30px;text-decoration:none;font-size:20px;max-width:320px}}
.b{{background:#168283;color:#fff}}.c{{border:2px solid #FD5E52;color:#FD5E52}}</style></body>"""


if __name__ == "__main__":
    main()
