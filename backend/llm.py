"""All calls to Gemini go through here, so every call's tokens are recorded."""
import logging
import math
import time
from dataclasses import dataclass

import httpx2
from google import genai
from google.genai import errors, types

from . import config

log = logging.getLogger("uvicorn.error")
client = genai.Client(
    api_key=config.GEMINI_KEY,
    http_options={"base_url": config.GEMINI_BASE_URL, "timeout": 90_000},
)


class AIBusyError(Exception):
    """Gemini could not answer right now."""


@dataclass
class Usage:
    stage: str
    model: str
    input_tokens: int
    output_tokens: int
    is_estimate: bool = False


def _with_retry(call):
    for wait in (2, 5, None):
        try:
            return call()
        except errors.APIError as err:
            out_of_budget = "budget" in str(err).lower()
            log.warning("Gemini error %s: %s", err.code, str(err)[:200])
            if err.code not in (429, 500, 502, 503, 504) or out_of_budget or wait is None:
                raise AIBusyError(f"Gemini error {err.code}") from err
            time.sleep(wait)
        except httpx2.TransportError as err:  # no internet, or the server did not reply
            if wait is None:
                raise AIBusyError("Cannot reach the Gemini server. Check your internet.") from err
            time.sleep(wait)


def generate(stage: str, contents: list, settings: types.GenerateContentConfig):
    """Return (Gemini response, Usage)."""
    reply = _with_retry(
        lambda: client.models.generate_content(
            model=config.CHAT_MODEL, contents=contents, config=settings
        )
    )
    used = reply.usage_metadata
    # Thinking tokens are billed as output.
    output = (used.candidates_token_count or 0) + (used.thoughts_token_count or 0)
    return reply, Usage(stage, config.CHAT_MODEL, used.prompt_token_count or 0, output)


def embed(texts: list[str], task: str) -> list[list[float]]:
    """task is RETRIEVAL_DOCUMENT for the Knowledge Base, RETRIEVAL_QUERY for a question."""
    reply = _with_retry(
        lambda: client.models.embed_content(
            model=config.EMBEDDING_MODEL,
            contents=texts,
            config={"task_type": task, "output_dimensionality": config.EMBEDDING_SIZE},
        )
    )
    vectors = [item.values for item in reply.embeddings]
    if len(vectors) != len(texts):
        raise AIBusyError("Gemini returned the wrong number of embeddings")
    # This model does not normalise shortened vectors, so we do it.
    return [[x / (math.sqrt(sum(y * y for y in v)) or 1) for x in v] for v in vectors]
