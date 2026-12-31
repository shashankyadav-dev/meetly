"""Adds the demo profiles to MongoDB and draws their portraits.

Safe to repeat: profiles are matched by `demoId`, so a second run changes
nothing. Only the `demoprofiles` collection is written, never the profiles of
users.
"""

import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple

from dotenv import dotenv_values
from pymongo import MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

from portraits import draw_portrait
from profiles import PROFILES, DemoProfile

BACKEND = Path(__file__).resolve().parents[2]
# Served by the frontend. Committed, so the frontend runs without this script.
PORTRAIT_FOLDER = BACKEND.parent / "frontend" / "public" / "demo-profiles"
COLLECTION = "demoprofiles"
CONNECT_TIMEOUT_MS = 5000


class SeedResult(NamedTuple):
    added: int
    updated: int
    unchanged: int
    total: int


def to_document(profile: DemoProfile) -> dict:
    return {
        "firstName": profile.first_name,
        "dateOfBirth": profile.date_of_birth,
        "location": {"name": profile.city, "region": profile.region},
        "interests": profile.interests,
        "bio": profile.bio,
    }


def seed_profiles(database: Database) -> SeedResult:
    collection = database[COLLECTION]
    # Rules out duplicates even if two runs overlap.
    collection.create_index("demoId", unique=True)

    added = updated = 0
    for profile in PROFILES:
        result = collection.update_one(
            {"demoId": profile.demo_id},
            {
                "$set": to_document(profile),
                "$setOnInsert": {"createdAt": datetime.now(timezone.utc)},
            },
            upsert=True,
        )
        if result.upserted_id is not None:
            added += 1
        elif result.modified_count:
            updated += 1
    return SeedResult(
        added,
        updated,
        len(PROFILES) - added - updated,
        collection.count_documents({}),
    )


def write_portraits(folder: Path) -> int:
    """Returns how many files were new or different."""
    folder.mkdir(parents=True, exist_ok=True)
    written = 0
    for index, profile in enumerate(PROFILES):
        svg = draw_portrait(index, profile.hair, int(profile.date_of_birth[:4]))
        file = folder / f"{profile.demo_id}.svg"
        if not file.exists() or file.read_text(encoding="utf-8") != svg:
            file.write_text(svg, encoding="utf-8")
            written += 1
    return written


def read_mongodb_uri() -> str:
    """The environment wins over backend/.env, as it does for the backend."""
    uri = os.environ.get("MONGODB_URI") or dotenv_values(BACKEND / ".env").get(
        "MONGODB_URI"
    )
    if not uri:
        raise SystemExit("MONGODB_URI is not set. See backend/.env.example.")
    return uri


def main() -> None:
    written = write_portraits(PORTRAIT_FOLDER)
    try:
        with MongoClient(
            read_mongodb_uri(), serverSelectionTimeoutMS=CONNECT_TIMEOUT_MS
        ) as client:
            result = seed_profiles(client.get_default_database())
    except PyMongoError as error:
        raise SystemExit(f"Could not seed the demo profiles: {error}") from error

    print(
        f"Demo profiles: {result.added} added, {result.updated} updated, "
        f"{result.unchanged} unchanged. {result.total} in the database. "
        f"{written} portraits written."
    )
    if result.total != len(PROFILES):
        sys.exit(f"Expected {len(PROFILES)} demo profiles, found {result.total}.")


if __name__ == "__main__":
    main()
