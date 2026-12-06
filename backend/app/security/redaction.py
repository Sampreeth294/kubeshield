"""Masks credentials in any text before it leaves the backend (API responses,
WebSocket logs, MongoDB documents)."""
import re

MASK = "********"

_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    # KEY=value / KEY: value where the key name looks sensitive
    (
        re.compile(
            r"(?i)\b([A-Z0-9_.-]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|PRIVATE[_-]?KEY)[A-Z0-9_.-]*)"
            r"(\s*[=:]\s*)(\"[^\"]*\"|'[^']*'|[^\s\"',}]+)"
        ),
        rf"\1\2{MASK}",
    ),
    # docker config.json "auth": "base64"
    (re.compile(r'("auth"\s*:\s*")[^"]+(")'), rf"\1{MASK}\2"),
    # bearer tokens
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]{8,}"), rf"\1{MASK}"),
    # Docker Hub PATs, GitHub tokens
    (re.compile(r"\bdckr_pat_[A-Za-z0-9_-]+"), MASK),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]+"), MASK),
    # credentials embedded in URLs: https://user:pass@host
    (re.compile(r"(https?://)[^/\s:@]+:[^/\s@]+@"), rf"\1{MASK}@"),
]


def redact(text: str | None) -> str:
    if not text:
        return text or ""
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text


SENSITIVE_NAME = re.compile(r"(?i)(password|passwd|secret|token|api[_-]?key|private[_-]?key|credential)")


def is_sensitive_name(name: str) -> bool:
    return bool(SENSITIVE_NAME.search(name or ""))
