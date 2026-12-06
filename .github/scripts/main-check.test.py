#!/usr/bin/env python3
"""Tests for main-check.sh, site.yml's main check, against a stand-in `gh` that answers from a
made-up repository: python3 .github/scripts/main-check.test.py. ljos-ui's
scripts/main_check_test.py holds the same script to the same tests.

The stand-in runs each call's `--jq` through jq, as gh does, so the filters are tested too.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORT = HERE / "main-check.sh"
REPO = "owner/repo"

# The stand-in gh. STATE is a JSON file: `refs` (name -> sha), `runs` (gh run list's
# answer), `issues` (gh issue list's), `compare` ("a...b" -> the compare API's answer),
# `jobs` (the jobs API's), and `ref_error` and `jobs_error` (an HTTP status every ref read
# or jobs read fails with). A
# failure answers as gh does: the error body on stdout, `gh: ... (HTTP n)` on stderr. Every
# call is appended to CALLS, one JSON list per line.
GH = textwrap.dedent('''\
    #!/usr/bin/env python3
    import json, os, subprocess, sys
    args = sys.argv[1:]
    with open(os.environ["CALLS"], "a") as f:
        f.write(json.dumps(args) + "\\n")
    state = json.load(open(os.environ["STATE"]))
    repo = "repos/" + os.environ["GITHUB_REPOSITORY"] + "/"

    def fail(status, message):
        print(json.dumps({"message": message, "documentation_url": "https://docs.github.com/rest", "status": str(status)}))
        print(f"gh: {message} (HTTP {status})", file=sys.stderr)
        sys.exit(1)

    def value(name):
        return args[args.index(name) + 1] if name in args else None

    def answer(data):
        jq = value("--jq")
        text = json.dumps(data)
        if jq:
            text = subprocess.run(["jq", "-r", jq], input=text, text=True,
                                  capture_output=True, check=True).stdout
            sys.stdout.write(text)
        else:
            print(text)
        sys.exit(0)

    if args[:2] == ["run", "list"]:
        answer(state.get("runs", []))
    if args[:2] == ["issue", "list"]:
        answer(state.get("issues", []))
    if args[0] == "api":
        path = next(a for a in args[1:] if a.startswith(repo))[len(repo):]
        if "-X" in args or path == "git/refs":
            sys.exit(0)
        if path.startswith("git/ref/heads/"):
            if "ref_error" in state:
                fail(state["ref_error"], "Server Error")
            sha = state.get("refs", {}).get(path[len("git/ref/heads/"):])
            if sha is None:
                fail(404, "Not Found")
            answer({"object": {"sha": sha}})
        if path.startswith("compare/"):
            found = state.get("compare", {}).get(path[len("compare/"):])
            if found is None:
                fail(502, "Server Error")
            answer(found)
        if path.startswith("actions/runs/"):
            if "jobs_error" in state:
                fail(state["jobs_error"], "Server Error")
            answer({"jobs": state.get("jobs", [])})
    sys.exit(0)
''')


class Stand(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        bin_dir = self.dir / "bin"
        bin_dir.mkdir()
        (bin_dir / "gh").write_text(GH)
        (bin_dir / "gh").chmod(0o755)
        self.calls = self.dir / "calls"
        self.calls.touch()
        self.state = self.dir / "state.json"
        self.env = {
            **os.environ,
            "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
            "CALLS": str(self.calls),
            "STATE": str(self.state),
            "GITHUB_REPOSITORY": REPO,
            "GITHUB_SERVER_URL": "https://github.example",
            "GH_TOKEN": "unused",
        }

    def given(self, **state):
        self.state.write_text(json.dumps(state))

    def made(self):
        """The calls that changed something: refs written, issues and labels touched."""
        calls = [json.loads(line) for line in self.calls.read_text().splitlines()]
        return [c for c in calls if ("-X" in c or "git/refs" in " ".join(c) or c[0] in ("issue", "label"))
                and c[:2] != ["issue", "list"]]


SHA = "a" * 40
OLD = "b" * 40
PASSED = {"check": {"result": "success"}, "e2e": {"result": "success"}, "astro": {"result": "skipped"}}
FAILED = {"check": {"result": "success"}, "e2e": {"result": "failure"}, "astro": {"result": "skipped"}}


class Report(Stand):
    def report(self, needs):
        env = {**self.env, "NEEDS": json.dumps(needs), "GITHUB_SHA": SHA, "RUN_ID": "42", "RUN_ATTEMPT": "2"}
        return subprocess.run([str(REPORT)], env=env, capture_output=True, text=True)

    def test_a_first_pass_creates_verified(self):
        self.given()
        self.assertEqual(self.report(PASSED).returncode, 0)
        self.assertEqual(self.made(), [["api", f"repos/{REPO}/git/refs", "-f", "ref=refs/heads/verified", "-f", f"sha={SHA}"]])

    def test_a_missing_verified_is_none_though_gh_prints_its_404(self):
        # The 404's body on stdout is not a sha: the first failure says there is no `verified`.
        self.given()
        self.assertEqual(self.report(FAILED).returncode, 1)
        body = self.made()[-1][self.made()[-1].index("--body") + 1]
        self.assertIn("There is no `verified` commit yet", body)
        self.assertNotIn("Not Found", body)

    def test_a_pass_whose_verified_cannot_be_read_reports_nothing(self):
        # Taken for none, the unread ref would be created over a newer one. Unreported, the
        # next main check looks at this commit again.
        self.given(ref_error=502, issues=[{"number": 9}])
        out = self.report(PASSED)
        self.assertEqual(out.returncode, 1)
        self.assertIn("::error title=Main check::could not read the verified branch", out.stdout)
        self.assertIn("HTTP 502", out.stderr)
        self.assertEqual(self.made(), [])

    def test_a_failure_whose_verified_cannot_be_read_still_files_the_issue(self):
        # Unfiled, a broken main would go unreported; the issue says the range is missing.
        self.given(ref_error=502, jobs=[{"name": "e2e (demos)", "html_url": "https://job/1", "conclusion": "failure"}])
        out = self.report(FAILED)
        self.assertEqual(out.returncode, 1)
        self.assertIn("HTTP 502", out.stderr)
        create = self.made()[-1]
        self.assertEqual(create[:2], ["issue", "create"])
        body = create[create.index("--body") + 1]
        self.assertIn("- [e2e (demos)](https://job/1): failure", body)
        self.assertIn("Commit range unavailable", body)
        self.assertNotIn("compare/", body)

    def test_a_failure_whose_jobs_lookup_fails_still_files_the_issue(self):
        # Unfiled, the failure would never be reported: the issue names the jobs `needs` knows
        # and links the run for the rest.
        self.given(refs={"verified": OLD}, compare={f"{OLD}...{SHA}": {"status": "ahead", "commits": []}}, jobs_error=502)
        self.assertEqual(self.report(FAILED).returncode, 1)
        create = self.made()[-1]
        self.assertEqual(create[:2], ["issue", "create"])
        body = create[create.index("--body") + 1]
        self.assertIn("- e2e: failure", body)
        self.assertIn("Failed jobs unavailable", body)
        self.assertIn("[run](https://github.example/owner/repo/actions/runs/42)", body)

    def test_a_failure_whose_commit_list_fails_still_files_the_issue(self):
        # No compare answers: the behind check cannot say behind, and the commit list is missing.
        self.given(refs={"verified": OLD}, jobs=[{"name": "e2e (demos)", "html_url": "https://job/1", "conclusion": "failure"}])
        self.assertEqual(self.report(FAILED).returncode, 1)
        create = self.made()[-1]
        self.assertEqual(create[:2], ["issue", "create"])
        body = create[create.index("--body") + 1]
        self.assertIn("- [e2e (demos)](https://job/1): failure", body)
        self.assertIn(f"compare/{OLD}...{SHA}", body)
        self.assertIn("Commit details unavailable", body)

    def test_a_pass_moves_verified_forward_and_closes_the_issue(self):
        self.given(refs={"verified": OLD}, compare={f"{OLD}...{SHA}": {"status": "ahead"}}, issues=[{"number": 9}])
        self.assertEqual(self.report(PASSED).returncode, 0)
        made = self.made()
        self.assertEqual(made[0], ["api", "-X", "PATCH", f"repos/{REPO}/git/refs/heads/verified", "-f", f"sha={SHA}"])
        self.assertEqual(made[1][:3], ["issue", "close", "9"])
        self.assertIn("https://github.example/owner/repo/actions/runs/42", made[1][-1])

    def test_a_pass_never_moves_verified_backwards(self):
        self.given(refs={"verified": OLD}, compare={f"{OLD}...{SHA}": {"status": "behind"}}, issues=[{"number": 9}])
        out = self.report(PASSED)
        self.assertEqual(out.returncode, 0)
        self.assertIn("::warning::", out.stdout)
        self.assertEqual(self.made(), [])

    def test_a_pass_whose_compare_fails_moves_nothing(self):
        # The API, not the commit: verified stays, the issue stays open, the check does not fail.
        self.given(refs={"verified": OLD}, issues=[{"number": 9}])
        out = self.report(PASSED)
        self.assertEqual(out.returncode, 0)
        self.assertIn("::warning::could not compare", out.stdout)
        self.assertEqual(self.made(), [])

    def test_a_pass_on_verified_closes_the_issue_only(self):
        self.given(refs={"verified": SHA}, issues=[{"number": 9}])
        self.assertEqual(self.report(PASSED).returncode, 0)
        self.assertEqual([c[:2] for c in self.made()], [["issue", "close"]])

    def test_a_failure_opens_an_issue_naming_jobs_and_commits(self):
        self.given(
            refs={"verified": OLD},
            compare={f"{OLD}...{SHA}": {"commits": [
                {"sha": "c" * 40, "commit": {"message": "site-ljos: one\n\nbody"}},
                {"sha": SHA, "commit": {"message": "packages: two"}},
            ]}},
            jobs=[
                {"name": "e2e (demos)", "html_url": "https://job/1", "conclusion": "failure"},
                {"name": "e2e (rest)", "html_url": "https://job/2", "conclusion": "success"},
                {"name": "astro", "html_url": "https://job/3", "conclusion": "skipped"},
                {"name": "main-check", "html_url": "https://job/4", "conclusion": None},
            ],
        )
        out = self.report(FAILED)
        self.assertEqual(out.returncode, 1)
        self.assertIn("::error title=Main check::e2e: failure", out.stdout)
        made = self.made()
        self.assertEqual([c[:2] for c in made], [["label", "create"], ["issue", "create"]])
        create = made[1]
        self.assertEqual(create[create.index("--title") + 1], f"Main check fails at {SHA[:10]}")
        body = create[create.index("--body") + 1]
        self.assertIn("- [e2e (demos)](https://job/1): failure", body)
        self.assertNotIn("e2e (rest)", body)
        self.assertIn(f"- {'c' * 10} site-ljos: one\n- {SHA[:10]} packages: two", body)
        self.assertIn(f"compare/{OLD}...{SHA}", body)

    def test_a_failure_comments_on_the_open_issue(self):
        self.given(issues=[{"number": 9}])
        self.assertEqual(self.report(FAILED).returncode, 1)
        made = self.made()
        self.assertEqual(made[-1][:3], ["issue", "comment", "9"])
        body = made[-1][made[-1].index("--body") + 1]
        # No job listing from the API: the verdict's own names stand in.
        self.assertIn("- e2e: failure", body)
        self.assertIn("There is no `verified` commit yet", body)

    def test_a_failure_behind_verified_files_nothing(self):
        # A later commit passed before this run ended: the failure is already fixed.
        self.given(refs={"verified": OLD}, compare={f"{OLD}...{SHA}": {"status": "behind"}}, issues=[{"number": 9}])
        out = self.report(FAILED)
        self.assertEqual(out.returncode, 1)
        self.assertIn("::warning::", out.stdout)
        self.assertEqual(self.made(), [])

    def test_a_cancelled_job_fails_the_check(self):
        self.given()
        needs = {**PASSED, "astro": {"result": "cancelled"}}
        self.assertEqual(self.report(needs).returncode, 1)
        self.assertNotIn(["api", f"repos/{REPO}/git/refs"], [c[:2] for c in self.made()])


if __name__ == "__main__":
    # The script and the stand-in gh filter answers through jq, as gh's --jq does: without it
    # every test would fail on a missing program rather than say what is missing.
    if shutil.which("jq") is None:
        sys.exit(f"{Path(__file__).name} needs jq, which is not on PATH: install jq (mise install; "
                 "Arch: pacman -S jq; Debian, Ubuntu: apt install jq; macOS: brew install jq)")
    unittest.main()
