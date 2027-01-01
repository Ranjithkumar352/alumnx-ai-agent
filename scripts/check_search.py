"""Checks that search finds the right Knowledge Base text for sample questions.

Run from the project folder: python -m scripts.check_search
"""
from backend import knowledge, llm
from backend.db import connect

# (question, words that must appear in one of the chunks found)
QUESTIONS = [
    ("Who founded Alumnx AI Labs?", "founded by Vijender"),
    ("Where is your office?", "Whitefields"),
    ("Where did Vijender study?", "B.Tech from IIT Guwahati"),
    ("Which companies did Vijender work at?", "Deloitte"),
    ("What is the fee for the AI FDE Accelerator?", "₹20,060"),
    ("How much does it cost to join the course?", "₹20,060"),
    ("When does the accelerator start?", "18 Jan to 26 Feb"),
    ("What time are the live classes?", "9 to 10 PM"),
    ("Do you have weekend classes?", "Saturday, 11 AM"),
    ("What do we learn in the MCP week?", "Secure your MCP Server"),
    ("What is taught in week 4?", "Vector Embeddings in RAG"),
    ("Do you guarantee a job?", "do not guarantee a job"),
    ("Difference between the standard and placement plan?", "mock interviews | No | Yes"),
    ("What is the personalised mentorship?", "application-only"),
    ("Is the mentorship suitable for a CXO?", "CXOs, VPs"),
    ("Difference between AI engineer and ML engineer?", "Trains, optimises"),
    ("What does a forward deployed engineer do?", "works directly with a customer"),
    ("How should a fresher start in AI?", "Students and freshers"),
    ("What mistakes should I avoid?", "Tutorial hopping"),
    ("Tell me about the drone project", "surveys a farm, detects"),
    ("Who got placed at EPAM?", "Mandava"),
    ("Share some success stories", "Sonwane"),
    ("What are the prizes in the talent hunt?", "Ranks 1 and 2"),
    ("What do I need to submit for the hunt?", "GitHub repository URL"),
    ("Can I learn while working full time?", "60 to 90 focused minutes"),
    ("How do I prepare for interviews?", "Practise system design"),
    # The agent often adds the company name when it rewrites a question.
    ("What is the fee for programs at Alumnx AI Labs?", "₹20,060"),
    ("What is the fee for Alumnx AI Labs courses?", "₹20,060"),
    ("Does Alumnx AI Labs offer weekend classes?", "Saturday, 11 AM"),
    ("Does Alumnx AI Labs guarantee a job after the course?", "do not guarantee a job"),
    ("What is Alumnx AI Labs?", "Hyderabad-based AI training"),
]

if __name__ == "__main__":
    cleaned = [knowledge.clean_question(question) for question, _ in QUESTIONS]
    vectors = llm.embed(cleaned, "RETRIEVAL_QUERY")
    found = 0
    with connect() as db:
        for (question, expected), text, vector in zip(QUESTIONS, cleaned, vectors):
            rows = db.execute(
                knowledge.SEARCH_SQL,
                {"vector": str(vector), "question": text, "limit": knowledge.TOP_CHUNKS},
            ).fetchall()
            ok = any(expected in row["content"] for row in rows)
            found += ok
            print("PASS" if ok else "MISS", question)
    print(f"\nFound the right text for {found} of {len(QUESTIONS)} questions")
