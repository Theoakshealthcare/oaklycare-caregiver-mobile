"""Seed + stand-ins for the patient simulator pass (2026-12-02). Run from a backend checkout (develop):

    OAKLY_ENV_FILE=<scratch.env> PYTHONPATH=. .venv/bin/python sp_driver.py --env-file <scratch.env> --out <dir> [--seed]

- Fake Paystack API on :9932 whose authorization_url points at a fake checkout page on :9933.
- Fake Expo push endpoint on :9934 (bodies recorded in <out>/pushes.jsonl).
- Control API on :9933 (/ctl/...) to drive the caregiver side and to make more data. Placeholder data only.
- --seed: admin, pricing row, three approved carers, two patients ("ada" with history, "empty" with none), a paid and
  staffed care package order for ada, vitals recorded by a carer, FallGuard history. Nothing here proves live Paystack.
"""

import argparse
import hashlib
import hmac
import json
import threading
import urllib.parse
import uuid
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from scripts.capture_caregiver_flow import (  # noqa: E402
    DB, Ctx, FakePaystack, Recorder, approve_caregiver, onboard_caregiver, post_location, read_env, seed_admin_session,
)

PASSWORD = "Oakly1234pass"
PATIENTS = {"ada": ("ada@example.com", "2348031230001", "Ada Okafor"),
            "empty": ("empty@example.com", "2348031230002", "Tunde Bello")}
CARERS = {"grace": "Grace Adeyemi", "chidi": "Chidi Eze", "funke": "Funke Balogun"}
WEBHOOK = "/api/v1/payment/paystack/webhook"
FG = "/api/v1/fallguard"


def zero_answers() -> list:
    from scripts.capture_patient_fallguard import PART_A_ZERO, ZERO_B
    return PART_A_ZERO + ZERO_B


class CheckoutPaystack(FakePaystack):
    def _initialize(self, payload: dict) -> dict:
        out = super()._initialize(payload)
        if out.get("status"):
            out["data"]["authorization_url"] = f"http://localhost:9933/pay/{payload['reference']}"
        return out


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--env-file", required=True)
    p.add_argument("--base-url", default="http://127.0.0.1:8021")
    p.add_argument("--db-url", default="postgresql://oakly:oakly@127.0.0.1:5432/oakly_simpass_patient")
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
    lock = threading.Lock()

    from app.tests.fake_meta import serve_fake_paystack

    paystack_server = serve_fake_paystack(fake, host="127.0.0.1", port=9932)
    ctx = Ctx(rec, db, env, None, tag, fake)  # type: ignore[arg-type]
    H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731

    def login(email_or_phone: str, pw: str = PASSWORD) -> str:
        return rec.http.post("/api/v1/auth/login/mobile", json={"email_or_phone": email_or_phone, "password": pw}).json()["access_token"]

    def carer_token(key: str) -> str:
        return login(f"{key}@example.com", "Placeholder-Pass-1!")

    def ptoken(who: str) -> str:
        return login(PATIENTS[who][1])

    def webhook(reference: str, amount_kobo: int) -> int:
        payload = {"event": "charge.success", "data": {"reference": reference, "amount": amount_kobo, "currency": "NGN", "status": "success", "fees": 25000}}
        raw = json.dumps(payload).encode()
        sig = hmac.new(secret.encode(), raw, hashlib.sha512).hexdigest()
        return rec.http.post(WEBHOOK, content=raw, headers={"content-type": "application/json", "x-paystack-signature": sig}).status_code

    def booking_body(hours: float, dur: int, service: str = "nurse", **kw) -> dict:
        body = {"service_type": service, "assistance_type": "Wound dressing and medication", "duration_hours": dur,
                "scheduled_date": (datetime.utcnow() + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:00"),
                "patient_address": "12 Admiralty Way, Lekki Phase 1", "patient_latitude": 6.4474, "patient_longitude": 3.4723,
                "patient_city": "Lagos", "patient_state": "Lagos", "booking_for": "myself"}
        body.update(kw)
        return body

    def make_booking(who: str, hours: float = 48, dur: int = 2, paid: bool = True, **kw) -> str:
        tp = ptoken(who)
        r = rec.http.post("/api/v1/booking/create", json=booking_body(hours, dur, **kw), headers=H(tp))
        if r.status_code >= 300:
            raise RuntimeError(f"create booking {r.status_code} {r.text[:300]}")
        res = r.json()
        if paid:
            ref = res.get("paystack_reference") or db.run("SELECT paystack_reference FROM bookings WHERE id = %s", (res["id"],))[0][0]
            fake.paid.add(ref)
            v = rec.http.post(f"/api/v1/booking/booking/{res['id']}/verify-payment", headers=H(tp))
            if v.status_code >= 300:
                raise RuntimeError(f"verify {v.status_code} {v.text[:300]}")
        return res["id"]

    def cg_loc(key: str, off: float = 0.001) -> None:
        post_location(ctx, "loc", carer_token(key), available=True, offset=off)

    def cg_action(key: str, bid: str, body: dict) -> dict:
        if body["action"] in ("accept", "on_my_way", "start"):
            cg_loc(key)
        r = rec.http.post(f"/api/v1/booking/caregiver/action/{bid}", json=body, headers=H(carer_token(key)))
        return {"status_code": r.status_code, "body": r.json()}

    def move(bid: str, hours: float, dur: int) -> None:
        start = datetime.utcnow() + timedelta(hours=hours)
        db.run("UPDATE bookings SET scheduled_date = %s, scheduled_end_date = %s WHERE id = %s", (start, start + timedelta(hours=dur), bid))

    def visit(who: str, key: str, bid: str, vitals: list | None = None) -> None:
        """Accept, travel, start (with the patient's visit code), record vitals as the carer, complete, then date it in the past."""
        move(bid, 0.1, 2)
        a = cg_action(key, bid, {"action": "accept"})
        assert a["status_code"] == 200, a
        assert cg_action(key, bid, {"action": "on_my_way"})["status_code"] == 200
        code = rec.http.get(f"/api/v1/booking/booking/{bid}", headers=H(ptoken(who))).json().get("visit_code")
        s = cg_action(key, bid, {"action": "start", "visit_code": code})
        assert s["status_code"] == 200, s
        if vitals:
            (pid,) = db.run("SELECT p.id FROM patients p JOIN users u ON u.id = p.user_id WHERE u.email = %s", (PATIENTS[who][0],))[0]
            (cuid,) = db.run("SELECT id FROM users WHERE email = %s", (f"{key}@example.com",))[0]
            for vt, val, unit in vitals:
                r = rec.http.post("/api/v1/vitals/", headers=H(carer_token(key)), json={
                    "patient_id": str(pid), "recorded_by_user_id": str(cuid), "vital_type": vt, "value": val, "unit": unit, "source": "manual"})
                assert r.status_code == 200, r.text[:300]
        c = cg_action(key, bid, {"action": "complete"})
        assert c["status_code"] == 200, c

    def age(bid: str, days: float) -> None:
        start = datetime.utcnow() - timedelta(days=days)
        db.run("UPDATE bookings SET scheduled_date = %s, scheduled_end_date = %s WHERE id = %s", (start, start + timedelta(hours=2), bid))

    def order_body(**kw) -> dict:
        body = {"idempotency_key": uuid.uuid4().hex, "task_codes": ["laundry"], "condition_codes": [], "term_months": 1, "tier": "basic",
                "addon_codes": [], "specialist_choices": [], "patient_address": "12 Admiralty Way, Lekki Phase 1",
                "patient_latitude": 6.4474, "patient_longitude": 3.4723, "patient_city": "Lagos", "patient_state": "Lagos",
                "booking_for": "Myself", "expected_total_kobo": 17_000_000}
        body.update(kw)
        return body

    def seed() -> None:
        admin = seed_admin_session(rec, db, env, f"admin{tag}@example.com")
        rec.call("pricing", "POST", "/api/v1/booking-settings/", token=admin, json_body={
            "base_fee": 5000.0, "platform_fee_percent": 10.0, "multipliers": {"nurse": 1.0, "caregiver": 0.8},
            "reason": "First pricing version for the simulator pass"})
        for i, (key, name) in enumerate(CARERS.items()):
            cg = onboard_caregiver(ctx, key, f"{key}@example.com", name, capture=False)
            approve_caregiver(ctx, admin, cg, capture=False)
            post_location(ctx, "loc", cg["token"], available=True, offset=0.002 * (i + 1))
        for key, (email, phone, name) in PATIENTS.items():
            rec.call(f"{key}-register", "POST", "/api/v1/auth/register", json_body={"email": email, "password": PASSWORD, "full_name": name, "user_type": "patient"})
            (code,) = db.run("SELECT verification_code FROM users WHERE email = %s", (email,))[0]
            rec.call(f"{key}-verify", "POST", "/api/v1/auth/verify-email", json_body={"email": email, "code": code})
            db.run("UPDATE users SET phone_number = %s WHERE email = %s", (phone, email))

        # --- ada's history -----------------------------------------------------------------------------------------------------
        b1 = make_booking("ada", 48, 2)
        visit("ada", "grace", b1, vitals=[("heart_rate", "74", "bpm"), ("blood_pressure", "128/84", "mmHg"), ("temperature", "36.8", "°C"),
                                         ("respiratory_rate", "16", "breaths/min"), ("blood_glucose", "112", "mg/dL")])
        age(b1, 9)
        b2 = make_booking("ada", 48, 3)
        visit("ada", "chidi", b2, vitals=[("heart_rate", "96", "bpm"), ("blood_pressure", "168/102", "mmHg"), ("temperature", "37.9", "°C")])
        age(b2, 4)
        b3 = make_booking("ada", 72, 2)  # cancelled with a refund
        rec.http.post(f"/api/v1/booking/{b3}/cancel", json={"reason": "I no longer need this visit"}, headers=H(ptoken("ada")))
        b4 = make_booking("ada", 30, 2)  # upcoming, accepted by Grace
        cg_action("grace", b4, {"action": "accept"})
        make_booking("ada", 120, 4, paid=True)  # paid, still looking for a carer (carers stay unaware: it is offered, nobody accepts)
        make_booking("ada", 96, 2, paid=False)  # unpaid
        # --- care package order, paid and staffed ------------------------------------------------------------------------------
        tp = ptoken("ada")
        o = rec.call("order", "POST", "/api/v1/packages/orders", token=tp, expect=201, json_body=order_body()).json()
        assert webhook(o["paystack_reference"], 17_000_000) == 200
        team = rec.http.get(f"/api/v1/packages/orders/{o['id']}", headers=H(tp)).json()["care_team"]
        for slot, key in zip(team, ("funke", "chidi")):
            r = cg_action(key, slot["booking_id"], {"action": "accept"})
            print("slot accept", key, r["status_code"], flush=True)
        # --- FallGuard history -----------------------------------------------------------------------------------------------------
        ver = rec.http.get(f"{FG}/consents", headers=H(tp)).json()["text_version"]
        rec.http.post(f"{FG}/consents", headers=H(tp), json={"decisions": [
            {"consent_type": "SERVICE", "granted": True}, {"consent_type": "SHARING", "granted": False}, {"consent_type": "RESEARCH_TRAINING", "granted": False}],
            "text_version": ver, "given_by_role": "CLIENT", "proxy_attested": False})
        for dob in ("1946-05-20",):
            r = rec.http.post(f"{FG}/submit", headers=H(tp), json={"answers": zero_answers(), "date_of_birth": dob})
            print("fallguard submit", r.status_code, flush=True)
        print("SEEDED", flush=True)

    if args.seed:
        seed()

    def latest(who: str):
        rows = db.run("SELECT b.id, b.booking_code, b.status, b.payment_status, b.paystack_reference FROM bookings b JOIN patients p ON p.id = b.patient_id"
                      " JOIN users u ON u.id = p.user_id WHERE u.email = %s ORDER BY b.created_at DESC LIMIT 1", (PATIENTS.get(who, (who,))[0],))
        return rows[0] if rows else None

    def ctl(action: str, q: dict) -> dict:
        who = q.get("who", ["ada"])[0]
        cg = q.get("cg", ["grace"])[0]
        if action == "vcode":
            rows = db.run("SELECT verification_code FROM users WHERE email = %s", (q["email"][0],))
            return {"code": rows[0][0] if rows else None}
        if action == "book":
            bid = make_booking(who, float(q.get("h", ["48"])[0]), int(q.get("dur", ["2"])[0]), paid=q.get("paid", ["1"])[0] == "1")
            return {"created": bid}
        if action == "setcode":  # known password-reset code for a scratch user
            from app.services.password_reset import hash_code
            (uid,) = db.run("SELECT id FROM users WHERE email = %s", (q["email"][0],))[0]
            db.run("UPDATE users SET password_reset_code_hash = %s WHERE email = %s", (hash_code(uid, q["code"][0]), q["email"][0]))
            return {"set": True}
        row = latest(who)
        if row is None:
            return {"error": "no booking yet"}
        bid = str(q.get("id", [row[0]])[0])
        if action in ("accept", "onmyway", "complete"):
            return cg_action(cg, bid, {"action": {"accept": "accept", "onmyway": "on_my_way", "complete": "complete"}[action]})
        if action == "start":
            code = rec.http.get(f"/api/v1/booking/booking/{bid}", headers=H(ptoken(who))).json().get("visit_code")
            return cg_action(cg, bid, {"action": "start", "visit_code": code})
        if action == "hours":
            move(bid, float(q.get("h", ["1"])[0]), int(q.get("dur", ["2"])[0]))
            return {"moved": bid}
        if action == "cgmsg":
            r = rec.http.post(f"/api/v1/booking/chat/{bid}/send", json={"message": q.get("text", ["Hello from your caregiver"])[0]}, headers=H(carer_token(cg)))
            return {"status_code": r.status_code}
        if action == "cgloc":
            cg_loc(cg, float(q.get("off", ["0.001"])[0]))
            return {"ok": True}
        if action == "state":
            return {"id": bid, "code": row[1], "status": row[2], "payment_status": row[3], "ref": row[4]}
        if action == "paid_in_fake":
            fake.paid.add(row[4])
            return {"paid_in_fake": row[4]}
        if action == "package_pay":  # settle the latest unpaid package order of `who`
            ref = db.run("SELECT o.paystack_reference FROM care_package_orders o JOIN patients p ON p.id = o.patient_id JOIN users u ON u.id = p.user_id"
                         " WHERE u.email = %s AND o.status = 'pending_payment' ORDER BY o.created_at DESC LIMIT 1", (PATIENTS[who][0],))
            if not ref:
                return {"error": "no unpaid order"}
            fake.paid.add(ref[0][0])
            return {"webhook": webhook(ref[0][0], int(q.get("kobo", ["17000000"])[0]))}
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
                        self._send(500, json.dumps({"error": repr(exc)}), "application/json")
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
                    self._send(200, PAGE.format(title="Payment successful", body="<p>Your payment was received. Close this window to go back to the app.</p>"))
                    return
                if parts[:1] == ["pay"] and len(parts) == 3 and parts[2] == "cancel":
                    self._send(200, PAGE.format(title="Payment cancelled", body="<p>You cancelled the payment. Close this window to go back to the app.</p>"))
                    return
                if parts[:1] == ["payment"]:
                    self._send(200, PAGE.format(title="Back to the app", body="<p>Close this window to go back to the app.</p>"))
                    return
            self._send(404, "not found", "text/plain")

        def log_message(self, *a):
            pass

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

    push = ThreadingHTTPServer(("127.0.0.1", 9934), PushHandler)
    threading.Thread(target=push.serve_forever, daemon=True).start()
    print("READY: log in with the phone digits and the placeholder password", flush=True)
    server = ThreadingHTTPServer(("127.0.0.1", 9933), Handler)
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
