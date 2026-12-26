"""SSRF (Server-Side Request Forgery) protection utilities for Watcher.

Blocks private, loopback, link-local, multicast, reserved, and cloud metadata
addresses both at URL validation time and on every HTTP redirect hop.
"""
from __future__ import annotations

import ipaddress
import socket
from dataclasses import dataclass
from typing import Any
from urllib.parse import urljoin, urlparse

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata",
    "169.254.169.254",
    "100.100.100.200",
}

BLOCKED_HOSTNAME_SUFFIXES = (
    ".local",
    ".internal",
    ".localhost",
    ".lan",
    ".home",
    ".corp",
)


class SSRFError(ValueError):
    """Raised when a monitor URL targets a forbidden or non-public destination."""


def is_ip_public(ip_str: str) -> bool:
    """Return True only if the IP address is a globally routable public address."""
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False

    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
        ip_obj = ip_obj.ipv4_mapped

    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    ):
        return False

    return ip_obj.is_global


def validate_url_syntax_and_host(url: str) -> str:
    """Validate URL scheme, hostname syntax, and literal IP restrictions."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise SSRFError("Only http:// and https:// URLs are allowed.")

    if not parsed.hostname:
        raise SSRFError("URL must include a valid hostname.")

    if parsed.username or parsed.password:
        raise SSRFError("URLs containing embedded credentials are not allowed.")

    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(BLOCKED_HOSTNAME_SUFFIXES):
        raise SSRFError(f"Hostname '{hostname}' is restricted for security reasons.")

    # Check if the hostname is a literal IP address
    try:
        ipaddress.ip_address(hostname)
        is_literal_ip = True
    except ValueError:
        is_literal_ip = False

    if is_literal_ip and not is_ip_public(hostname):
        raise SSRFError(f"IP address '{hostname}' is not a public routable address.")

    return url


def resolve_and_validate_url(url: str) -> list[str]:
    """Validate URL syntax and verify all DNS-resolved IPs are public."""
    validate_url_syntax_and_host(url)
    parsed = urlparse(url)
    hostname = parsed.hostname
    assert hostname is not None

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        addr_info = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise SSRFError(f"DNS resolution failed for '{hostname}': {exc}") from exc

    if not addr_info:
        raise SSRFError(f"No DNS records found for '{hostname}'.")

    resolved_ips: list[str] = []
    for family, _, _, _, sockaddr in addr_info:
        ip_str = str(sockaddr[0])
        if not is_ip_public(ip_str):
            raise SSRFError(
                f"Hostname '{hostname}' resolved to restricted non-public IP '{ip_str}'."
            )
        if ip_str not in resolved_ips:
            resolved_ips.append(ip_str)

    return resolved_ips


@dataclass
class SafeHttpResponse:
    """Lightweight HTTP response metadata without buffering the response body."""
    status_code: int
    headers: dict[str, str]
    url: str


def safe_http_get(url: str, timeout_seconds: int = 10, max_redirects: int = 5) -> SafeHttpResponse:
    """Execute an HTTP GET request while validating DNS and every redirect hop against SSRF."""
    current_url = url
    with httpx.Client(timeout=timeout_seconds, follow_redirects=False) as client:
        for _ in range(max_redirects + 1):
            resolve_and_validate_url(current_url)
            with client.stream(
                "GET",
                current_url,
                headers={"User-Agent": "Watcher/1.0"},
            ) as response:
                if response.is_redirect and "location" in response.headers:
                    next_location = response.headers["location"]
                    current_url = urljoin(current_url, next_location)
                    continue
                return SafeHttpResponse(
                    status_code=response.status_code,
                    headers=dict(response.headers),
                    url=str(response.url),
                )

    raise SSRFError(f"Exceeded maximum redirects ({max_redirects}).")
