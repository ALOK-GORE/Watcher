"""Unit tests for Watcher SSRF protection (runnable via pytest or python3 -m unittest)."""
import unittest
from unittest.mock import patch
from app.core.ssrf import (
    SSRFError,
    is_ip_public,
    resolve_and_validate_url,
    validate_url_syntax_and_host,
)


class TestSSRFProtection(unittest.TestCase):
    def test_public_ips_allowed(self):
        self.assertTrue(is_ip_public("1.1.1.1"))
        self.assertTrue(is_ip_public("8.8.8.8"))
        self.assertTrue(is_ip_public("93.184.216.34"))

    def test_private_loopback_and_metadata_ips_blocked(self):
        blocked_ips = [
            "127.0.0.1",
            "127.0.1.1",
            "10.0.0.1",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",  # Cloud metadata service
            "0.0.0.0",
            "::1",
            "fe80::1",
            "fc00::1",
        ]
        for ip in blocked_ips:
            with self.subTest(ip=ip):
                self.assertFalse(is_ip_public(ip))

    def test_validate_url_syntax_allows_valid_public_https(self):
        url = "https://api.openstatus.dev/health"
        self.assertEqual(validate_url_syntax_and_host(url), url)

    def test_validate_url_blocks_localhost_and_internal_hosts(self):
        malicious_urls = [
            "http://localhost:8000/admin",
            "http://127.0.0.1:5432/",
            "http://169.254.169.254/latest/meta-data/",
            "http://metadata.google.internal/computeMetadata/v1/",
            "http://redis.internal:6379/",
            "http://printer.local/",
            "ftp://example.com/file",
            "file:///etc/passwd",
            "https://user:pass@example.com/secret",
        ]
        for url in malicious_urls:
            with self.subTest(url=url):
                with self.assertRaises(SSRFError):
                    validate_url_syntax_and_host(url)

    @patch("socket.getaddrinfo")
    def test_dns_rebinding_to_private_ip_is_blocked(self, mock_getaddrinfo):
        # Simulate an attacker domain resolving to 127.0.0.1 or 169.254.169.254
        mock_getaddrinfo.return_value = [
            (2, 1, 6, "", ("169.254.169.254", 80)),
        ]
        with self.assertRaises(SSRFError):
            resolve_and_validate_url("https://evil-rebind.example.com/hook")

    @patch("socket.getaddrinfo")
    def test_dns_resolution_to_public_ip_succeeds(self, mock_getaddrinfo):
        mock_getaddrinfo.return_value = [
            (2, 1, 6, "", ("93.184.216.34", 443)),
        ]
        ips = resolve_and_validate_url("https://example.com/health")
        self.assertEqual(ips, ["93.184.216.34"])


if __name__ == "__main__":
    unittest.main()
