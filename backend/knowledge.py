"""Splits the Knowledge Base into chunks and searches them."""
import re
from dataclasses import dataclass

from . import config, llm
from .db import connect

TOP_CHUNKS = 5
SMALL_CHUNK_CHARS = 160


@dataclass
class Chunk:
    parent: str
    section: str
    content: str

    @property
    def text(self) -> str:
        return f"{self.section}\n{self.content}"


def split_into_chunks(markdown: str) -> list[Chunk]:
    """One chunk per heading, so a table or list is never cut in half."""
    chunks: list[Chunk] = []
    headings: list[str] = []
    lines: list[str] = []

    def close_chunk() -> None:
        content = "\n".join(lines).strip()
        lines.clear()
        if not content:
            return
        section = " > ".join(headings)
        parent = " > ".join(headings[:-1]) or section
        weeks = [line for line in content.splitlines() if re.match(r"Week \d+ \|", line)]
        if weeks:  # The curriculum table is long, so each week is its own chunk.
            header = next(line for line in content.splitlines() if line.startswith("Week |"))
            rest = [l for l in content.splitlines() if l and l not in weeks and l != header]
            for week in weeks:
                name = week.split(" |")[0]
                chunks.append(Chunk(section, f"{section} > {name}", week))
            content, section, parent = "\n".join(rest), f"{section} > Projects", section
        chunks.append(Chunk(parent, section, content))

    for line in markdown.splitlines():
        heading = re.match(r"(#+) (.+)", line)
        if heading:
            close_chunk()
            headings[len(heading[1]) - 1 :] = [heading[2]]
        else:
            lines.append(line)
    close_chunk()
    return _merge_small_intros(chunks)


def _merge_small_intros(chunks: list[Chunk]) -> list[Chunk]:
    """Join a very short intro to the first sub-section below it."""
    merged: list[Chunk] = []
    for chunk in chunks:
        last = merged[-1] if merged else None
        if last and len(last.content) < SMALL_CHUNK_CHARS and chunk.section.startswith(last.section + " > "):
            merged[-1] = Chunk(chunk.parent, chunk.section, f"{last.content}\n{chunk.content}")
        else:
            merged.append(chunk)
    return merged


# Two searches, joined by rank (reciprocal rank fusion):
# by meaning (finds "Saturday" for "weekend") and by exact words (finds names and prices).
SEARCH_SQL = """
with by_meaning as (
  select id, row_number() over (order by embedding <=> %(vector)s::vector) as place
  from kb_chunks order by embedding <=> %(vector)s::vector limit 15
), words as (
  select replace(plainto_tsquery('english', %(question)s)::text, '&', '|')::tsquery as query
), by_words as (
  select id, row_number() over (order by ts_rank_cd(search, query, 1) desc) as place
  from kb_chunks, words where search @@ query
  order by ts_rank_cd(search, query, 1) desc limit 15
)
select c.position, c.parent, c.section, c.content
from kb_chunks c left join by_meaning m using (id) left join by_words w using (id)
where m.id is not null or w.id is not null
order by coalesce(1.0 / (60 + m.place), 0) + coalesce(1.0 / (60 + w.place), 0) desc
limit %(limit)s
"""


COMPANY_NAME = re.compile(r"\b(?:at |by |from )?alumnx(?: ai)?(?: labs?)?\b(?:['’]s)?", re.IGNORECASE)
FILLER_WORDS = set("what who when where which how does tell about give have this that the and for you your are is".split())


def clean_question(question: str) -> str:
    """Remove the company name. The whole Knowledge Base is about Alumnx, so the name
    only pulls in the "About Alumnx AI Labs" sections and hides the real topic."""
    cleaned = " ".join(COMPANY_NAME.sub(" ", question).split())
    topic = [w for w in re.findall(r"\w{3,}", cleaned.lower()) if w not in FILLER_WORDS]
    return cleaned if topic else question  # "What is Alumnx?" needs the name


def search(question: str, whole_section: bool = False) -> tuple[list[dict], llm.Usage]:
    """Return the best chunks. whole_section returns every chunk beside the best one."""
    question = clean_question(question)
    vector = llm.embed([question], "RETRIEVAL_QUERY")[0]
    with connect() as db:
        rows = db.execute(
            SEARCH_SQL, {"vector": str(vector), "question": question, "limit": TOP_CHUNKS}
        ).fetchall()
        if whole_section and rows:
            rows = db.execute(
                "select position, parent, section, content from kb_chunks"
                " where parent = %s order by position limit 12",
                (rows[0]["parent"],),
            ).fetchall()
    # The embedding API does not report tokens, so we estimate 4 characters per token.
    usage = llm.Usage("search", config.EMBEDDING_MODEL, len(question) // 4 + 1, 0, True)
    return rows, usage
