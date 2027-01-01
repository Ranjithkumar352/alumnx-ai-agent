"""Asks the real agent sample questions and checks the facts in its answers.

Run from the project folder: python -m scripts.check_answers
Takes about 2 minutes, because the Gemini key allows 30 requests a minute.
"""
import time

from backend import agent, jobs, llm

# Each list is one chat. (question, options) passes if the answer contains any option.
CHATS = [
    [
        ("Do you have weekend classes?", ["Saturday"]),
        ("What is the fee for it?", ["20,060"]),
        ("What is the refund policy?", ["support@alumnx.com"]),
        ("Will I get a job after the course?", ["not guarantee", "n't guarantee", "no guarantee", "cannot promise"]),
    ],
    [
        ("Who founded Alumnx AI Labs?", ["Vijender"]),
        ("Where did he study?", ["IIT Guwahati"]),
    ],
    [("How much is the mentorship program?", ["1,25,000"])],
    [("Show me the full 6 week curriculum", ["Week 6", "MCP"])],
    [("What do I need to submit for the talent hunt?", ["video"])],
    [("Who is the prime minister of Japan?", ["Alumnx"])],
]

if __name__ == "__main__":
    passed = total = 0
    for chat in CHATS:
        history = []
        for question, options in chat:
            total += 1
            try:
                answer = agent.reply_to(question, history)
            except llm.AIBusyError as err:
                print(f"\nERROR {question}\n   {err}")
                continue
            ok = any(option.lower() in answer.text.lower() for option in options)
            passed += ok
            print(f"\n{'PASS' if ok else 'CHECK'} {question}\n   {answer.text}")
            if not ok:
                print(f"   Sections read: {answer.sources}")
            history += [
                {"role": "user", "content": question},
                {"role": "assistant", "content": answer.text},
            ]
            time.sleep(10)

    # Job search must remember what the user said earlier in the chat.
    total += 1
    history = [
        {"role": "user", "content": "I'm a fresher, can I join the AI FDE Accelerator?"},
        {"role": "assistant", "content": "The program is for people with 1 to 8 years of experience."},
    ]
    found = agent.reply_to("Find AI Engineer jobs in Bengaluru", history).jobs
    too_senior = [job["title"] for job in found if (jobs._experience_range(job["experience"]) or (0, 0))[0] > 2]
    ok = bool(found) and not too_senior
    passed += ok
    print(f"\n{'PASS' if ok else 'CHECK'} Jobs after saying 'I'm a fresher'")
    for job in found:
        print(f"   {job['title']} | {job['experience']}")
    print(f"\n{passed} of {total} answers passed")
