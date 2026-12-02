
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import unittest

from jsonschema import Draft7Validator

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "migrations"))
from convert_input import convert_input

SKIP_DIRS = {"node_modules", "target", "vendor", "build", "dist", "src", "tests", "fixtures", "__pycache__"}
SCHEMA_KEYS = {"type", "default", "enum", "minimum", "maximum", "minItems", "maxItems",
               "uniqueItems", "minLength", "maxLength", "pattern", "items", "required",
               "properties", "additionalProperties", "nullable"}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def project_schema(schema):
    """Keep validation keywords and explicit defaults, without editor metadata."""
    out = {k: v for k, v in schema.items() if k in SCHEMA_KEYS}
    if "properties" in out:
        out["properties"] = {k: project_schema(v) for k, v in out["properties"].items()}
    if "items" in out:
        out["items"] = project_schema(out["items"])
    return out


def local_schemas(actors):
    root = Path(os.getenv("ACTOR_SCHEMAS_ROOT", Path.home() / "Developer" / "Apify")).expanduser()
    categories = ("Airbnb", "Booking", "Google", "Hotels", "Tripadvisor", "Zillow")
    scopes = [root / category for category in categories if (root / category).is_dir()] or [root]
    found = {}
    for scope in scopes:
        for folder, dirs, files in os.walk(scope):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS and (d == ".actor" or not d.startswith("."))]
            if not {"actor.json", "input_schema.json"}.issubset(files):
                continue
            path = Path(folder)
            actor = f'deepmine/{load(path / "actor.json").get("name")}'
            if actor in actors:
                found.setdefault(actor, []).append(path)
    # Match manifest names first. Prefer primary checkout names over copies with
    # appended labels or extra path segments. Use a curated folder to disambiguate.
    return {
        actor: min(paths, key=lambda p: (any(" " in part for part in p.relative_to(root).parts),
                                         len(str(p.relative_to(root))), str(p))) / "input_schema.json"
        for actor, paths in found.items()
    }


def repository_files(ext):
    for folder, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in {".git", ".venv", "node_modules", "__pycache__"}]
        yield from (Path(folder) / name for name in files if name.endswith(ext))


CONTRACTS = load(ROOT / "schemas/actor-input-contracts.json")
PROFILES = load(ROOT / "migrations/profiles.json")["profiles"]
CASES = load(ROOT / "tests/converter-cases.json")
LOCAL = local_schemas(CONTRACTS)
NODE = shutil.which("node")


def command(args, source=None):
    env = os.environ.copy()
    env.pop("APIFY_TOKEN", None)
    return subprocess.run(args, input=source, cwd=ROOT, env=env, capture_output=True,
                          text=True, encoding="utf-8", timeout=10, check=True).stdout


def validator(schema):
    return Draft7Validator({**schema, "additionalProperties": False})


class ContractTests(unittest.TestCase):
    def validate_input(self, actor, payload):
        self.assertIn(actor, CONTRACTS)
        validator(CONTRACTS[actor]).validate(payload)
        if actor in LOCAL:
            validator(load(LOCAL[actor])).validate(payload)

    def test_local_contracts_match_snapshots(self):
        for actor, path in LOCAL.items():
            with self.subTest(actor=actor):
                self.assertEqual(project_schema(load(path)), CONTRACTS[actor])
        if os.getenv("REQUIRE_LOCAL_ACTOR_SCHEMAS") == "1":
            self.assertEqual(set(LOCAL), set(CONTRACTS), "Missing local Actor schemas")
        elif not LOCAL:
            self.skipTest("No Actor checkouts found. The offline input contracts are still validated.")

    def test_json_documents(self):
        for path in repository_files(".json"):
            with self.subTest(file=path.relative_to(ROOT)):
                load(path)

    def test_markdown_links_and_json_blocks(self):
        for path in repository_files(".md"):
            body = path.read_text(encoding="utf-8")
            with self.subTest(file=path.relative_to(ROOT)):
                self.assertNotIn("\u2014", body)
                for block in re.findall(r"(?ms)^" + chr(96)*3 + r"json\n(.*?)^" + chr(96)*3, body):
                    json.loads(block)
                for target in re.findall(r"\]\(([^)\s]+)\)", body):
                    if target.startswith(("https://", "http://")):
                        if target.startswith("https://apify.com/deepmine/"):
                            self.assertIn(target.removeprefix("https://apify.com/"), CONTRACTS)
                        continue
                    filename, _, anchor = target.partition("#")
                    destination = path.parent / filename if filename else path
                    self.assertTrue(destination.exists(), f"Broken link: {target}")
                    if anchor:
                        headings = re.findall(r"(?m)^#{1,6} (.+)$", destination.read_text(encoding="utf-8"))
                        slugs = {re.sub(r"[^\w\s-]", "", h.lower()).replace(" ", "-") for h in headings}
                        self.assertIn(anchor, slugs)
        skill = ROOT / "skills/real-estate-travel/SKILL.md"
        auto_skill = ROOT / ".claude/skills/real-estate-travel/SKILL.md"
        self.assertEqual(auto_skill.read_text(), skill.read_text())

    def test_actor_directory_and_mcp_agree(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        directory = set(re.findall(r"https://apify\.com/(deepmine/[a-z0-9-]+)", readme))
        self.assertEqual(directory, set(CONTRACTS))
        config = load(ROOT / "mcp/apify-mcp-config.json")["mcpServers"]["real-estate-travel-workflows"]
        self.assertEqual(config["type"], "http")
        prefix = "https://mcp.apify.com/?tools="
        self.assertTrue(config["url"].startswith(prefix))
        tools = config["url"].removeprefix(prefix).split(",")
        self.assertCountEqual(tools, ["fetch-actor-details", "call-actor", "get-dataset-items", *CONTRACTS])

    def test_python_conversion(self):
        for case in CASES["positive"]:
            with self.subTest(name=case["name"]):
                result = convert_input(case["profile"], case["source"])
                self.assertEqual(result["actor"], PROFILES[case["profile"]]["actor"])
                self.assertEqual(result["input"], case["input"])
                self.assertEqual(len(result["warnings"]), len(case["warningFragments"]))
                for fragment in case["warningFragments"]:
                    self.assertTrue(any(fragment in warning for warning in result["warnings"]))
                self.validate_input(result["actor"], result["input"])

    def test_python_rejects_unsupported_input(self):
        for case in CASES["negative"]:
            with self.subTest(profile=case["profile"], error=case["error"]):
                with self.assertRaisesRegex(ValueError, case["error"]):
                    convert_input(case["profile"], case["source"])

    @unittest.skipUnless(NODE, "Node.js is not installed")
    def test_node_conversion_matches_python(self):
        for case in CASES["positive"]:
            with self.subTest(name=case["name"]):
                converted = json.loads(command([NODE, "migrations/convert_input.mjs", case["profile"], "-"],
                                               json.dumps(case["source"])))
                self.assertEqual(converted, convert_input(case["profile"], case["source"]))
                self.validate_input(converted["actor"], converted["input"])

    def test_quickstarts(self):
        actors = {"zillow": ["deepmine/zillow-scraper"], "airbnb": ["deepmine/airbnb-scraper"],
                  "hospitality": ["deepmine/booking-hotel-prices", "deepmine/tripadvisor-scraper-rust"]}
        for example, expected in actors.items():
            scripts = [[sys.executable, f"examples/python/{example}.py"]]
            if NODE:
                scripts.append([NODE, f"examples/node/{example}.mjs"])
            for script in scripts:
                with self.subTest(script=script[1]):
                    runs = json.loads(command([*script, "--dry-run", "--location", "Sample Market"]))
                    self.assertEqual([job["actor"] for job in runs], expected)
                    for job in runs:
                        payload = job["input"]
                        self.validate_input(job["actor"], payload)
                        for key in ("locations", "locationQueries", "search"):
                            if key in payload:
                                self.assertIn("Sample Market", payload[key])
                        if "checkIn" in payload:
                            self.assertLess(payload["checkIn"], payload["checkOut"])

    def test_airbnb_listing_quickstarts(self):
        scripts = [[sys.executable, "examples/python/airbnb.py"]]
        if NODE:
            scripts.append([NODE, "examples/node/airbnb.mjs"])
        for script in scripts:
            with self.subTest(script=script[1]):
                [job] = json.loads(command([*script, "--dry-run", "--listing-id", "1701622328401155281"]))
                self.assertEqual(job["actor"], "deepmine/airbnb-listing-scraper")
                self.assertEqual(job["input"]["listingIds"], ["1701622328401155281"])
                self.validate_input(job["actor"], job["input"])

    @unittest.skipUnless(NODE, "Node.js is not installed")
    def test_n8n_request_payloads(self):
        command([NODE, "scripts/build-workflows.mjs", "--check"])
        jobs = json.loads(command([NODE, "tests/workflows.test.mjs", "--print-actor-requests"]))
        self.assertCountEqual([job["actor"] for job in jobs],
                              ["deepmine/zillow-scraper", "deepmine/airbnb-scraper", "deepmine/booking-hotel-prices"])
        for job in jobs:
            self.validate_input(job["actor"], job["input"])


if __name__ == "__main__":
    unittest.main()
