"""Revoke an issued Academy credential using the deployment operator's DB access."""

import argparse
from uuid import UUID

from app.academy.models import Credential
from app.core.db import SessionLocal
from app.models.entities import utcnow


def revoke(db, identifier):
    credential = db.get(Credential, identifier, with_for_update=True)
    if not credential:
        raise ValueError("Credential not found")
    credential.revoked_at = credential.revoked_at or utcnow()
    db.commit()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("credential_id", type=UUID)
    args = parser.parse_args()
    with SessionLocal() as session:
        try:
            revoke(session, args.credential_id)
        except ValueError as error:
            parser.exit(1, str(error) + "\n")
