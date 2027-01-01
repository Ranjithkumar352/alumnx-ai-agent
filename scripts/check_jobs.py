"""Checks resume reading, the real jobs portal and the ranking, using a made-up resume.

Run from the project folder: python -m scripts.check_jobs
"""
from pathlib import Path

from backend import jobs, llm, resume

SAMPLE = Path(__file__).parent.parent / "samples" / "made_up_resume.docx"

if __name__ == "__main__":
    text = resume.read_text(SAMPLE.name, SAMPLE.read_bytes())
    print("Contact details removed:", "example.com" not in text and "90000" not in text)
    try:
        profile, _ = resume.build_profile(text)
        print("\nProfile found:")
        for name, value in profile.items():
            print(f"   {name}: {value}")
        raw = jobs.call_portal([("search_jobs_by_resume", {"resumeText": text, "topN": 10})])[0]
        print("\nWhat the portal's resume search returns (start):\n" + raw[:900])
        print(f"\nJobs read from that text: {len(jobs.read_jobs(raw))}")
        message, found, _ = jobs.recommend("I uploaded my resume. Find jobs.", profile, {}, text)
    except llm.AIBusyError as err:
        raise SystemExit(f"Stopped: {err}")
    except jobs.JobsUnavailableError:
        raise SystemExit("Stopped: the jobs portal did not respond. Check ALUMNX_MCP_URL and your internet.")
    print(f"\nOur reply: {message}")
    for job in found:
        print(f"\n{job['score']}/100  {job['title']} ({job['company'] or 'company not listed'})\n   {job['location']} | {job['mode']} | {job['experience']}")
        print(f"   {job['why']}\n   You have: {', '.join(job['matched_skills'])}\n   To build: {', '.join(job['missing_skills'])}\n   {job['link']}")
