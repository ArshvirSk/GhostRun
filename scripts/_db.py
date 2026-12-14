import os
from pathlib import Path
import psycopg2


def _load_dotenv() -> dict[str, str]:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    values: dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        val = val.strip()
        if (val.startswith('"') and val.endswith('"')) or (
            val.startswith("'") and val.endswith("'")
        ):
            val = val[1:-1]
        values[key.strip()] = val
    return values


def connect_db():
    env_vars = _load_dotenv()
    dsn = os.environ.get("SUPABASE_DB_URL") or env_vars.get("SUPABASE_DB_URL")
    if dsn:
        return psycopg2.connect(dsn)

    password = os.environ.get("SUPABASE_DB_PASSWORD") or env_vars.get(
        "SUPABASE_DB_PASSWORD"
    )
    if not password:
        raise RuntimeError(
            "Missing SUPABASE_DB_PASSWORD or SUPABASE_DB_URL in environment/.env"
        )

    supabase_url = (
        os.environ.get("EXPO_PUBLIC_SUPABASE_URL")
        or env_vars.get("EXPO_PUBLIC_SUPABASE_URL")
        or ""
    )
    host = os.environ.get("SUPABASE_DB_HOST") or env_vars.get("SUPABASE_DB_HOST")
    if not host and supabase_url.startswith("https://"):
        ref = supabase_url.removeprefix("https://").split(".")[0]
        host = f"db.{ref}.supabase.co"
    if not host:
        raise RuntimeError(
            "Missing SUPABASE_DB_HOST or EXPO_PUBLIC_SUPABASE_URL in environment/.env"
        )

    return psycopg2.connect(
        host=host,
        port=5432,
        dbname="postgres",
        user="postgres",
        password=password,
        sslmode="require",
    )
