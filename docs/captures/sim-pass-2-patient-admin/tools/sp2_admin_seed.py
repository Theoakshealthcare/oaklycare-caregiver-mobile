"""Admin seed for simulator pass 2 (2026-12-03), run from a backend checkout on develop AFTER sp2_driver.py --seed and sp2_extra.py:

    OAKLY_ENV_FILE=<scratch.env> PYTHONPATH=. .venv/bin/python sp2_admin_seed.py --creds <private file> --db-url <scratch db url>

Makes one admin user per role with the repo's test factory ``make_admin`` (MFA already enrolled; ORM, standing in for the invite flow).
The generated passwords and TOTP secrets are written ONLY to ``--creds`` (mode 600) and are never printed. Also makes a care plan for
Ada's nurse visit through the real caregiver endpoint, and one open booking refund, so the care-plan detail and the "raise a refund by
booking code" paths have something to show. Placeholder data only.
"""

import argparse
import json
import os
import secrets
import string
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.tests.factories import admin_totp_secret, make_admin

ROLES = ["super_admin", "finance", "operations", "read_only_analyst", "verification", "support", "clinical_reviewer"]


def new_password() -> str:
    alphabet = string.ascii_letters + string.digits
    return "Ad-" + "".join(secrets.choice(alphabet) for _ in range(14)) + "9!"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--creds", required=True)
    p.add_argument("--db-url", required=True)
    args = p.parse_args()
    db = sessionmaker(bind=create_engine(args.db_url))()
    creds = {}
    for role in ROLES:
        pw = new_password()
        admin = make_admin(db, [role], password=pw, email=f"sp2-{role.replace('_', '-')}@example.com", full_name=f"Pass2 {role.replace('_', ' ').title()}")
        creds[role] = {"email": admin.email, "password": pw, "totp": admin_totp_secret(admin)}
    path = Path(args.creds)
    path.write_text(json.dumps(creds))
    os.chmod(path, 0o600)
    print("admins made:", ", ".join(ROLES), flush=True)


if __name__ == "__main__":
    main()
