"""Settings, read from environment variables (.env on your computer)."""
import os

from dotenv import load_dotenv

load_dotenv()


def required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing environment variable: {name}")
    return value


GEMINI_KEY = required("GEMINI_FDE_TALENT_HUNT_KEY")
GEMINI_BASE_URL = required("GEMINI_BASE_URL").rstrip("/")
DATABASE_URL = required("DATABASE_URL")
SUPABASE_URL = required("SUPABASE_URL").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = required("SUPABASE_PUBLISHABLE_KEY")
ALUMNX_MCP_URL = required("ALUMNX_MCP_URL")
# The organisers asked for a dashboard that opens without a login. Set this to "false"
# to allow only ADMIN_EMAILS. User messages are never shown while it is public.
PUBLIC_DASHBOARD = os.getenv("PUBLIC_DASHBOARD", "true").strip().lower() != "false"
# People who may open the dashboard, separated by commas.
ADMIN_EMAILS = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}

CHAT_MODEL = "gemini-3.1-flash-lite"
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_SIZE = 768

MAX_MESSAGE_CHARS = 2000
HISTORY_MESSAGES = 10
MESSAGES_PER_MINUTE = 8  # The shared Gemini key allows 30 requests a minute.
