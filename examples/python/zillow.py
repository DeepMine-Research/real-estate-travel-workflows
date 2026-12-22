"""Find Zillow homes for sale within a sample budget."""

import argparse
from datetime import timedelta
import json
import os


def build_runs(location):
    return [{"actor": "deepmine/zillow-scraper", "input": {
        "locations": [location], "listingType": "forSale", "maxResults": 20,
        "maxPrice": 600000, "minBeds": 2, "includeDetails": False,
    }}]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--location", default="Austin, TX")
    parser.add_argument("--dry-run", action="store_true", help="Print inputs without calling Apify.")
    args = parser.parse_args()
    runs = build_runs(args.location)
    if args.dry_run:
        print(json.dumps(runs, indent=2))
        return

    token = os.environ.get("APIFY_TOKEN")
    if not token:
        parser.error("Set APIFY_TOKEN or use --dry-run.")

    import apify_client

    client = apify_client.ApifyClient(token)
    # apify-client 3 renamed timeout_secs to run_timeout
    time_limit = {"timeout_secs": 240} if apify_client.__version__.startswith("2.") else {"run_timeout": timedelta(minutes=4)}
    for job in runs:
        run = client.actor(job["actor"]).call(run_input=job["input"], logger=None, **time_limit)
        # apify-client 3 returns the run as an object, older versions as a dict
        if run is not None and not isinstance(run, dict):
            run = {"status": run.status, "defaultDatasetId": run.default_dataset_id}
        if not run or run.get("status") != "SUCCEEDED":
            raise SystemExit(f"{job['actor']} did not succeed.")
        for item in client.dataset(run["defaultDatasetId"]).iterate_items():
            print(json.dumps({"actor": job["actor"], "item": item}, ensure_ascii=False))


if __name__ == "__main__":
    main()
