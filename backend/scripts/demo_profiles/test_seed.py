"""Needs MongoDB on 127.0.0.1:27017 or MONGODB_TEST_SERVER, as the backend tests do."""

import os
import tempfile
import unittest
import uuid
from datetime import date
from pathlib import Path

from pymongo import MongoClient

from portraits import HAIR_STYLES
from profiles import PROFILES
from seed import COLLECTION, seed_profiles, write_portraits

SERVER = os.environ.get("MONGODB_TEST_SERVER", "mongodb://127.0.0.1:27017")


class ProfilesTest(unittest.TestCase):
    def test_has_50_different_profiles(self):
        self.assertEqual(len(PROFILES), 50)
        for field in ("demo_id", "first_name", "bio"):
            values = {getattr(profile, field) for profile in PROFILES}
            self.assertEqual(len(values), 50, field)

    def test_follows_the_rules_for_users(self):
        for profile in PROFILES:
            with self.subTest(profile.demo_id):
                born = date.fromisoformat(profile.date_of_birth)
                self.assertGreaterEqual((date.today() - born).days, 18 * 366)
                self.assertLessEqual(len(profile.bio), 500)
                self.assertTrue(1 <= len(profile.interests) <= 20)
                self.assertIn(profile.hair, HAIR_STYLES)


class SeedTest(unittest.TestCase):
    def setUp(self):
        self.client = MongoClient(SERVER, serverSelectionTimeoutMS=5000)
        self.database = self.client[f"meetly-test-{uuid.uuid4()}"]

    def tearDown(self):
        self.client.drop_database(self.database.name)
        self.client.close()

    def test_adds_profiles_once_and_leaves_users_alone(self):
        self.database.userprofiles.insert_one({"_id": 1, "firebaseUid": "asha"})

        self.assertEqual(seed_profiles(self.database), (50, 0, 0, 50))
        before = list(self.database[COLLECTION].find())
        self.assertEqual(seed_profiles(self.database), (0, 0, 50, 50))

        self.assertEqual(list(self.database[COLLECTION].find()), before)
        self.assertEqual(
            list(self.database.userprofiles.find()),
            [{"_id": 1, "firebaseUid": "asha"}],
        )

    def test_restores_a_changed_profile(self):
        seed_profiles(self.database)
        self.database[COLLECTION].update_one(
            {"demoId": "demo-01"}, {"$set": {"bio": "Changed"}}
        )
        self.assertEqual(seed_profiles(self.database), (0, 1, 49, 50))


class PortraitsTest(unittest.TestCase):
    def test_draws_50_different_portraits_once(self):
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            self.assertEqual(write_portraits(folder), 50)
            self.assertEqual(write_portraits(folder), 0)
            drawings = {file.read_text() for file in folder.glob("*.svg")}
            self.assertEqual(len(drawings), 50)


if __name__ == "__main__":
    unittest.main()
