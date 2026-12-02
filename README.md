# Real estate and travel workflows

Track Zillow listings and price cuts, compare Airbnb and Booking.com rates, or monitor recent Tripadvisor reviews. This kit includes local input converters, Python and Node.js examples, n8n templates, and setup for MCP and coding agents.

- [Choose an Actor](#choose-an-actor)
- [Run a quickstart](#run-a-quickstart)
- [Move from another scraper](migrations/README.md)
- [Import a workflow into n8n](workflows/n8n/README.md)
- [Connect MCP and install the skill](#connect-mcp-and-install-the-skill)

## Choose an Actor

Open an Apify Store listing and select **Input** to see all fields, choices, and defaults.

| Apify Store | Use it for | Input to start with |
| --- | --- | --- |
| [Zillow Scraper](https://apify.com/deepmine/zillow-scraper) | Search for sale, rentals or sold homes, or look up a home. | `locations`, `listingType`, `maxResults` |
| [Zillow Rentals Scraper](https://apify.com/deepmine/zillow-rentals-scraper) | Find rentals and apartment communities. | `locations`, `maxRent`, `maxResults` |
| [Zillow Property Details Scraper](https://apify.com/deepmine/zillow-property-details-scraper) | Read known properties by address, Zillow ID or link. | `properties`, `maxProperties` |
| [Airbnb Scraper](https://apify.com/deepmine/airbnb-scraper) | Find stays and compare prices for specific dates. | `locationQueries`, `checkIn`, `checkOut` |
| [Airbnb Listing Scraper](https://apify.com/deepmine/airbnb-listing-scraper) | Monitor known Airbnb rooms. | `startUrls` or `listingIds` |
| [Airbnb Reviews Scraper](https://apify.com/deepmine/airbnb-reviews-scraper) | Track recent guest reviews for a listing. | `listingIds`, `maxReviewsPerListing` |
| [Booking.com Hotels Search Scraper](https://apify.com/deepmine/booking-hotels-rust) | Search by destination or read a hotel page. | `search` or `startUrls` |
| [Booking.com Hotel Prices Scraper](https://apify.com/deepmine/booking-hotel-prices) | Compare whole-stay quotes, including available taxes and fees. | `search`, `checkIn`, `checkOut` |
| [Booking.com Reviews Scraper](https://apify.com/deepmine/booking-reviews-rust) | Read reviews for known hotels. | `startUrls`, `cutoffDate` |
| [Tripadvisor Scraper](https://apify.com/deepmine/tripadvisor-scraper-rust) | Search for places or read their reviews. | `searchQueries` in search mode; `startUrls` in reviews mode |
| [Tripadvisor Attraction Reviews](https://apify.com/deepmine/tripadvisor-attraction-reviews) | Track reviews of attractions and tours. | `startUrls`, `lastReviewDate` |
| [Google Hotels Scraper](https://apify.com/deepmine/google-hotels-scraper) | Compare hotel listings and available offers. | `locations`, `includeOffers` |
| [Agoda Reviews Scraper](https://apify.com/deepmine/agoda-reviews-rust) | Read guest reviews for Agoda hotels. | `startUrls`, `maxReviewsPerHotel` |
| [Trip.com Reviews Scraper](https://apify.com/deepmine/tripcom-reviews-rust) | Read guest reviews for Trip.com hotels. | `startUrls`, `maxReviewsPerHotel` |
| [Zoover Reviews Scraper](https://apify.com/deepmine/zoover-reviews-rust) | Read hotel reviews on Zoover. | `startUrls`, `maxReviewsPerHotel` |

## Run a quickstart

Install the [Python client](examples/python/requirements.txt) with `python3 -m pip install -r examples/python/requirements.txt`, or install the [Node.js client](examples/node/package.json) with `npm install --prefix examples/node`. Use Python 3.10+ or Node.js 20+.

| Example | Python | Node.js |
| --- | --- | --- |
| Zillow market search | [zillow.py](examples/python/zillow.py) | [zillow.mjs](examples/node/zillow.mjs) |
| Airbnb short-term rental prices | [airbnb.py](examples/python/airbnb.py) | [airbnb.mjs](examples/node/airbnb.mjs) |
| Booking.com prices and Tripadvisor reviews | [hospitality.py](examples/python/hospitality.py) | [hospitality.mjs](examples/node/hospitality.mjs) |

Append `--dry-run` to print the Actor and JSON input without credentials or a network request. To make a live request, set `APIFY_TOKEN` in your shell, remove `--dry-run`, and set `--location` as needed. For Airbnb, repeat `--listing-id` to monitor prices for specific rooms. For hospitality, pass `--place-url` for the Tripadvisor property you want to monitor. Live calls can incur charges. The scripts print one JSON object per dataset row.

```sh
python3 examples/python/zillow.py --dry-run
node examples/node/airbnb.mjs --dry-run
python3 examples/python/hospitality.py --dry-run
```

## Connect MCP and install the skill

1. Merge [apify-mcp-config.json](mcp/apify-mcp-config.json) into a remote MCP client such as Cursor, or add its URL to a client that has a connector setup screen. Sign in to Apify when prompted.
2. Claude Code can find the [project skill](skills/real-estate-travel/SKILL.md) when you open this repository. For other projects, copy its folder to `.claude/skills/` or `.cursor/skills/`, or give the agent the skill file directly.
3. Try: “Draft an Austin Zillow search with a budget of 600,000 USD and at most 20 results. Show me the input before starting any run.”

## Validate locally

The converters, quickstart dry runs, workflow logic, and JSON checks make no network requests.

```sh
python3 -m pip install -r requirements-dev.txt
python3 -m unittest discover -s tests
node --test tests/workflows.test.mjs
```

The Python tests use a checked-in input contract when Actor checkouts are absent. Set `ACTOR_SCHEMAS_ROOT` to a directory of Actor checkouts or leave it unset to look for `~/Developer/Apify`. For local checkouts, the tests also check the payloads against each matching Actor input schema. See the [n8n import instructions](workflows/n8n/README.md#check-the-import-offline) for a Docker check.
