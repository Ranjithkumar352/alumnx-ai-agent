"""Checks the Gemini key and the Alumnx MCP link. Prints no secrets.

Run: python check_setup.py
"""
import asyncio
import json
import os

import httpx
from dotenv import load_dotenv
from google import genai
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

load_dotenv()
KEY = os.getenv("GEMINI_FDE_TALENT_HUNT_KEY", "").strip()
BASE_URL = os.getenv("GEMINI_BASE_URL", "").strip().rstrip("/")
MCP_URL = os.getenv("ALUMNX_MCP_URL", "").strip()
# Only these tools may ever be called. post_job is deliberately not here.
ALLOWED_TOOLS = ("search_jobs_by_keyword", "search_jobs_by_resume")


def safe(value) -> str:
    """Hide secrets in anything we print, including error messages."""
    text = str(value)
    for secret in (KEY, MCP_URL, MCP_URL.rstrip("/").split("/")[-1]):
        if len(secret) > 5:
            text = text.replace(secret, "[hidden]")
    return text


def root_error(err: BaseException) -> BaseException:
    while isinstance(err, BaseExceptionGroup):
        err = err.exceptions[0]
    return err


def check_gemini() -> None:
    client = genai.Client(api_key=KEY, http_options={"base_url": BASE_URL})
    reply = client.models.generate_content(
        model="gemini-3.1-flash-lite", contents="Reply with the single word: ready"
    )
    usage = reply.usage_metadata
    print(f"   Chat reply: {safe(reply.text).strip()}")
    print(f"   Tokens: {usage.prompt_token_count} in, {usage.candidates_token_count} out")


def check_embeddings() -> None:
    client = genai.Client(api_key=KEY, http_options={"base_url": BASE_URL})
    result = client.models.embed_content(
        model="gemini-embedding-001",
        contents=["weekend classes", "Saturday sessions"],
        config={"output_dimensionality": 768},
    )
    print(f"   {len(result.embeddings)} vectors, {len(result.embeddings[0].values)} numbers each")


def check_budget() -> None:
    reply = httpx.get(
        f"{BASE_URL}/v1/usage", headers={"Authorization": f"Bearer {KEY}"}, timeout=90
    )
    reply.raise_for_status()
    print(f"   {safe(reply.text)[:500]}")


async def mcp_check() -> None:
    async with streamable_http_client(MCP_URL) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = {t.name: t for t in (await session.list_tools()).tools}
            for name in ALLOWED_TOOLS:
                if name not in tools:
                    raise RuntimeError(f"{name} is missing. Found: {sorted(tools)}")
                print(f"   {name} input: {json.dumps(tools[name].input_schema)}")
            schema = tools["search_jobs_by_keyword"].input_schema
            fields = schema.get("required") or list(schema.get("properties", {}))
            result = await session.call_tool(ALLOWED_TOOLS[0], {fields[0]: "AI Engineer"})
            text = "\n".join(getattr(part, "text", "") for part in result.content)
            if result.is_error:
                raise RuntimeError(text)
            print("   Sample result for 'AI Engineer':")
            print(safe(text)[:1800])


def run(title: str, check) -> bool:
    print(f"\n{title}")
    try:
        check()
        print("   PASS")
        return True
    except Exception as err:
        err = root_error(err)
        print(f"   FAIL: {type(err).__name__}: {safe(err)[:400]}")
        return False


if __name__ == "__main__":
    values = {
        "GEMINI_FDE_TALENT_HUNT_KEY": KEY,
        "GEMINI_BASE_URL": BASE_URL,
        "ALUMNX_MCP_URL": MCP_URL,
    }
    missing = [name for name, value in values.items() if not value]
    if missing:
        raise SystemExit(f"Missing in .env: {', '.join(missing)}")
    results = [
        run("1. Gemini chat (the first call can take a minute)", check_gemini),
        run("2. Embeddings", check_embeddings),
        run("3. Budget", check_budget),
        run("4. Alumnx Jobs MCP", lambda: asyncio.run(mcp_check())),
    ]
    print(f"\n{sum(results)} of {len(results)} checks passed")
