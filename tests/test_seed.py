import unittest

from app.core.ssrf import validate_url_syntax_and_host
from app.db.seed import DEMO_MONITORS, resolve_demo_credentials


class DemoSeedValidationTests(unittest.TestCase):
    def test_contains_10_to_15_unique_valid_endpoints(self):
        self.assertGreaterEqual(len(DEMO_MONITORS), 10)
        self.assertLessEqual(len(DEMO_MONITORS), 15)

        seen_urls = set()
        seen_names = set()
        for spec in DEMO_MONITORS:
            name = spec["name"]
            url = spec["url"]
            self.assertTrue(1 <= len(name) <= 100, f"Invalid name length: {name}")
            self.assertNotIn(url, seen_urls, f"Duplicate URL: {url}")
            self.assertNotIn(name, seen_names, f"Duplicate name: {name}")
            seen_urls.add(url)
            seen_names.add(name)

            validate_url_syntax_and_host(url)
            self.assertTrue(url.startswith("https://"), f"Expected HTTPS URL: {url}")
            self.assertTrue(30 <= spec["interval_seconds"] <= 86400)
            self.assertTrue(1 <= spec["timeout_seconds"] <= 60)
            self.assertTrue(100 <= spec["expected_status_code"] <= 599)
            self.assertIsInstance(spec["is_active"], bool)

    def test_includes_active_and_paused_examples(self):
        active_states = {spec["is_active"] for spec in DEMO_MONITORS}
        self.assertEqual(active_states, {True, False})

    def test_resolve_demo_credentials_validates_email_and_password(self):
        email, password = resolve_demo_credentials("  Demo@Watcher.Dev ", "StrongDemoPass123!")
        self.assertEqual(email, "demo@watcher.dev")
        self.assertEqual(password, "StrongDemoPass123!")

        with self.assertRaises(ValueError):
            resolve_demo_credentials("invalid-email", "StrongDemoPass123!")
        with self.assertRaises(ValueError):
            resolve_demo_credentials("demo@watcher.dev", "short")
        with self.assertRaises(ValueError):
            resolve_demo_credentials("demo@watcher.dev", "")


if __name__ == "__main__":
    unittest.main()
