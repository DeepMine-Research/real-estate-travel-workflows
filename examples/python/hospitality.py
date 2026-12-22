"""Read Booking.com prices and recent Tripadvisor reviews."""

import argparse
from datetime import datetime, timedelta, timezone
import json
import os


def build_runs(location, place_url):
    today = datetime.now(timezone.utc).date()
    return [
        {"actor": "deepmine/booking-hotels-rust", "input": {
            "search": location,
            "checkIn": (today + timedelta(days=30)).isoformat(),
            "checkOut": (today + timedelta(days=33)).isoformat(),
            "adults": 2, "rooms": 1, "maxItems": 10, "currency": "USD",
            "includeDetails": False, "includeHotelPage": False,
        }},
        {"actor": "deepmine/tripadvisor-scraper-rust", "input": {
            "mode": "reviews", "startUrls": [{"url": place_url}],
            "lastReviewDate": "14 days", "maxReviewsPerPlace": 10, "sortBy": "newest",
        }},
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--location", default="Singapore")
    parser.add_argument("--place-url", default="https://www.tripadvisor.com/Hotel_Review-g294265-d1770798-Reviews-Marina_Bay_Sands-Singapore.html")
    parser.add_argument("--dry-run", action="store_true", help="Print inputs without calling Apify.")
    args = parser.parse_args()
    runs = build_runs(args.location, args.place_url)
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
