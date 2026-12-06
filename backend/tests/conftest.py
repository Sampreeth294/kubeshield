import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("KUBESHIELD_ADMIN_TOKEN", "test-token")
os.environ.setdefault("MONGODB_URI", "mongodb://127.0.0.1:1")   # unreachable on purpose
os.environ.setdefault("MONGODB_TIMEOUT_MS", "200")
