"""Install the five staging settings from SSH stdin without logging values."""
import base64
import os
import re
import sys
import tempfile
from pathlib import Path


def install():
    path = Path(".env.staging")
    if path.is_symlink() or not path.is_file():
        raise ValueError()
    original = path.read_text()
    if not re.search(r"^STAGING_IMAGE=", original, re.M):
        raise ValueError()
    lines = sys.stdin.read().splitlines()
    settings = dict(line.split("=", 1) for line in lines)
    vault = "STAGING_CALENDAR_VAULT_KEY"
    keys = {vault}
    for prefix in ("STAGING_GOOGLE_", "STAGING_CALENDAR_"):
        keys.update((prefix + "CLIENT_ID", prefix + "CLIENT_SECRET"))
        if not re.fullmatch(r"[\w-]+\.apps\.googleusercontent\.com", settings[prefix + "CLIENT_ID"], re.ASCII):
            raise ValueError()
        if not re.fullmatch(r"[\w-]{16,}", settings[prefix + "CLIENT_SECRET"], re.ASCII):
            raise ValueError()
    if len(lines) != 5 or settings.keys() != keys or len(base64.b64decode(settings[vault], validate=True)) != 32:
        raise ValueError()
    if settings["STAGING_GOOGLE_CLIENT_ID"] == settings["STAGING_CALENDAR_CLIENT_ID"]:
        raise ValueError()
    kept = []
    for line in original.splitlines():
        match = re.match(r"^\s*(?:export\s+)?(\w+)\s*=(.*)", line)
        if not match or match[1] not in keys:
            kept.append(line)
        elif match[1] == vault and match[2].strip() not in ("", settings[vault]):
            raise ValueError()
    tmp = tempfile.NamedTemporaryFile(mode="w", dir=".", delete=False)
    try:
        with tmp:
            tmp.write("\n".join(kept + lines) + "\n")
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name, path)
    finally:
        if os.path.exists(tmp.name):
            os.unlink(tmp.name)


if __name__ == "__main__":
    try:
        install()
    except Exception:
        sys.exit("Cannot install staging Google settings. Check format and existing vault key.")
