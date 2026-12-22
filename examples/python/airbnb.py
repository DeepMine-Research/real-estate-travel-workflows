"""Read Airbnb prices for a three-night stay two adults can book."""

import argparse
from datetime import datetime, timedelta, timezone
import json
import os


def build_runs(location, listing_ids):
    today = datetime.now(timezone.utc).date()
    stay = {
        "checkIn": (today + timedelta(days=30)).isoformat(),
        "checkOut": (today + timedelta(days=33)).isoformat(),
        "adults": 2, "currency": "USD", "includeTaxesAndFees": True,
    }
    if listing_ids:
        return [{"actor": "deepmine/airbnb-listing-scraper",
                 "input": {**stay, "listingIds": listing_ids}}]
    return [{"actor": "deepmine/airbnb-scraper", "input": {
        **stay, "locationQueries": [location], "roomType": "entire",
        "maxResults": 10, "includeDetails": False,
    }}]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--location", default="Lisbon, Portugal")
    parser.add_argument("--listing-id", action="append", help="Track a known room ID. Repeat for multiple rooms.")
    parser.add_argument("--dry-run", action="store_true", help="Print inputs without calling Apify.")
    args = parser.parse_args()
    if args.listing_id and any(not value.isascii() or not value.isdecimal() for value in args.listing_id):
        parser.error("Each --listing-id must contain digits only.")
    runs = build_runs(args.location, args.listing_id)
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
