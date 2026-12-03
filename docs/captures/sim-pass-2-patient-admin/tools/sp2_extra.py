"""Extra seed for simulator pass 2 (2026-12-03), run AFTER sp2_driver.py --seed, from a backend checkout on develop:

    OAKLY_ENV_FILE=<scratch.env> PYTHONPATH=. .venv/bin/python sp2_extra.py --env-file <scratch.env> --out <dir>

Adds the states pass 1 could not show. Every call is a real HTTP call to the scratch API, except what is SIMULATED (and says so):
- time: package orders are moved back whole weeks (``shift_back`` from the backend's own unfilled capture script), then the real sweep
  ``care_package_unfilled.sweep`` runs in this process; the renewal order's term is moved to end in 5 days and the real
  ``care_package_renewal.renew_due_orders`` runs in this process (its e-mail is replaced by a no-op: no mail provider here);
- SP-09: the paid "still looking" booking is set ``dispatch_state = 'unmatched'`` (stands in for the 30-minute dispatch window);
- Paystack is the local fake; payments are settled with a correctly signed webhook.
Patient "kemi" (Kemi Ade, phone 2348031230003) holds the package states; Ada gets the SP-09 state and a clinician override.
Placeholder data only.
"""

import argparse
import uuid
from datetime import date, timedelta

from scripts.capture_care_package_orders import base_body, webhook
from scripts.capture_care_package_unfilled import shift_back
from scripts.capture_caregiver_flow import DB, Recorder, read_env, seed_admin_session

PASSWORD = "Oakly1234pass"
KEMI = ("kemi@example.com", "2348031230003", "Kemi Ade")
API = "/api/v1/packages"
FG = "/api/v1/fallguard"
LAT, LON = 6.4474, 3.4723
BASIC_1, BASIC_3 = 17_000_000, 50_500_000


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--env-file", required=True)
    p.add_argument("--base-url", default="http://127.0.0.1:8021")
    p.add_argument("--db-url", default="postgresql://oakly:oakly@127.0.0.1:5432/oakly_sim2_patient")
    p.add_argument("--out", required=True)
    args = p.parse_args()
    env = read_env(args.env_file)
    secret = env["PAYSTACK_SECRET_KEY"]
    rec = Recorder(args.base_url, __import__("pathlib").Path(args.out))
    rec.quiet = True
    db = DB(args.db_url)
    H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731

    def login(who: str, pw: str = PASSWORD) -> str:
        r = rec.http.post("/api/v1/auth/login/mobile", json={"email_or_phone": who, "password": pw})
        assert r.status_code == 200, r.text[:200]
        return r.json()["access_token"]

    def carer(key: str) -> str:
        return login(f"{key}@example.com", "Placeholder-Pass-1!")

    # --- Kemi ---------------------------------------------------------------------------------------------------------------------
    email, phone, name = KEMI
    if not db.run("SELECT 1 FROM users WHERE email = %s", (email,)):
        rec.http.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD, "full_name": name, "user_type": "patient"})
        (code,) = db.run("SELECT verification_code FROM users WHERE email = %s", (email,))[0]
        rec.http.post("/api/v1/auth/verify-email", json={"email": email, "code": code})
        db.run("UPDATE users SET phone_number = %s WHERE email = %s", (phone, email))
    tk = login(phone)

    def order(term: int, total: int, label: str) -> dict:
        body = base_body(task_codes=["laundry"], patient_latitude=LAT, patient_longitude=LON, tier="basic", term_months=term,
                         expected_total_kobo=total, patient_address="12 Admiralty Way, Lekki Phase 1")
        r = rec.http.post(f"{API}/orders", json=body, headers=H(tk))
        assert r.status_code == 201, (label, r.status_code, r.text[:300])
        o = r.json()
        webhook(rec, f"pay-{label}", secret, o["paystack_reference"], total, "paid", fees=25_000)
        return o

    def team(oid: str) -> list:
        return rec.http.get(f"{API}/orders/{oid}", headers=H(tk)).json()["care_team"]

    def accept(key: str, bid: str) -> None:
        r = rec.http.post(f"/api/v1/booking/caregiver/action/{bid}", json={"action": "accept"}, headers=H(carer(key)))
        print("accept", key, r.status_code, flush=True)

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.services import care_package_renewal, care_package_unfilled

    session = sessionmaker(bind=create_engine(args.db_url))()

    # U1: 3 months, place 1 taken by Funke, place 2 never: 21 days in -> extended, place 2 cancellable (partly staffed)
    u1 = order(3, BASIC_3, "u1")
    accept("funke", team(u1["id"])[0]["booking_id"])
    shift_back(db, u1["id"], 21)
    # U2: 1 month, nobody: 21 days in -> the whole package may be cancelled
    u2 = order(1, BASIC_1, "u2")
    shift_back(db, u2["id"], 21)
    # U3: 1 month, nobody: one week in -> alerted and extended, option not open yet
    u3 = order(1, BASIC_1, "u3")
    shift_back(db, u3["id"], 7)
    print("unfilled sweep processed", care_package_unfilled.sweep(session), flush=True)

    # R: 1 month, fully staffed, term moved to end in 5 days, then the real renewal job -> "Time to renew"
    r_ = order(1, BASIC_1, "renew")
    for slot, key in zip(team(r_["id"]), ("funke", "chidi")):
        accept(key, slot["booking_id"])
    end = date.today() + timedelta(days=5)
    db.run("UPDATE care_package_orders SET starts_on = %s, ends_on = %s WHERE id = %s", (end - timedelta(days=29), end, r_["id"]))
    care_package_renewal.email_service.send_email = lambda to, subject, html: True  # type: ignore[assignment]
    print("renewals made", care_package_renewal.renew_due_orders(session), flush=True)

    # X: 1 month, fully staffed, for the in-app cancel with the refund preview
    x = order(1, BASIC_1, "cancel")
    for slot, key in zip(team(x["id"]), ("funke", "chidi")):
        accept(key, slot["booking_id"])
    session.close()

    # --- Ada: SP-09 and the FallGuard override ----------------------------------------------------------------------------------
    rows = db.run("SELECT b.id FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN users u ON u.id = p.user_id WHERE u.email = "
                  "'ada@example.com' AND b.payment_status = 'PAID' AND b.caregiver_id IS NULL AND b.status = 'PENDING' AND b.recurrence IS NULL "
                  "ORDER BY b.created_at")
    for (bid,) in rows:
        db.run("UPDATE bookings SET dispatch_state = 'unmatched' WHERE id = %s", (bid,))
        print("SP-09 unmatched", bid, flush=True)
    ta = login("2348031230001")
    ver = rec.http.get(f"{FG}/consents", headers=H(ta)).json()["text_version"]
    rec.http.post(f"{FG}/consents", headers=H(ta), json={"decisions": [
        {"consent_type": "SERVICE", "granted": True}, {"consent_type": "SHARING", "granted": True},
        {"consent_type": "RESEARCH_TRAINING", "granted": False}], "text_version": ver, "given_by_role": "CLIENT", "proxy_attested": False})
    admin = seed_admin_session(rec, db, env, f"admin-x{uuid.uuid4().hex[:5]}@example.com")
    (gid,) = db.run("SELECT c.id FROM caregivers c JOIN users u ON u.id = c.user_id WHERE u.email = 'grace@example.com'")[0]
    t = rec.http.put(f"/api/v1/admin/caregivers/{gid}/fallguard-training", headers=H(admin),
                     json={"trained": True, "reason": "Completed the FallGuard course (placeholder)"})
    print("training", t.status_code, t.text[:120], flush=True)
    tg = carer("grace")
    (pid,) = db.run("SELECT p.id FROM patients p JOIN users u ON u.id = p.user_id WHERE u.email = 'ada@example.com'")[0]
    latest = rec.http.get(f"{FG}/clinician/patients/{pid}/latest", headers=H(tg))
    print("latest", latest.status_code, latest.text[:160], flush=True)
    if latest.status_code == 200:
        aid = latest.json()["assessment_id"]
        o = rec.http.post(f"{FG}/assessments/{aid}/override", headers=H(tg), json={
            "new_tier": "INTERMEDIATE", "reason_code": "RECENT_FALL_NOT_CAPTURED",
            "note": "Near fall on the stairs last week (placeholder note)."})
        print("override", o.status_code, o.text[:200], flush=True)
    print("EXTRA SEEDED", flush=True)


if __name__ == "__main__":
    main()
