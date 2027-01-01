"""Loads the Knowledge Base into the database. Run again whenever the file changes.

Run from the project folder: python -m scripts.load_kb
"""
from pathlib import Path

from backend import knowledge, llm
from backend.db import connect

KB_FILE = Path(__file__).parent.parent / "kb" / "knowledge_base.md"

if __name__ == "__main__":
    chunks = knowledge.split_into_chunks(KB_FILE.read_text(encoding="utf-8"))
    sizes = [len(chunk.text) // 4 for chunk in chunks]
    print(f"{len(chunks)} chunks, about {sum(sizes) // len(sizes)} tokens each, largest {max(sizes)}")
    print("Creating embeddings (the first call can take a minute)...")
    try:
        vectors = llm.embed([chunk.text for chunk in chunks], "RETRIEVAL_DOCUMENT")
    except llm.AIBusyError as err:
        raise SystemExit(f"Stopped: {err}")
    with connect() as db:
        db.execute("delete from kb_chunks")
        for position, (chunk, vector) in enumerate(zip(chunks, vectors)):
            db.execute(
                "insert into kb_chunks (position, parent, section, content, embedding)"
                " values (%s, %s, %s, %s, %s::vector)",
                (position, chunk.parent, chunk.section, chunk.content, str(vector)),
            )
    print("Done. The Knowledge Base is loaded.")
