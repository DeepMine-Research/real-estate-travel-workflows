# Real estate and travel workflows

Track Zillow listings and price cuts, compare Airbnb and Booking.com rates, or monitor recent Tripadvisor reviews. This kit includes local input converters, Python and Node.js examples, n8n templates, and setup for MCP and coding agents.

- [Choose an Actor](#choose-an-actor)
- [Run a quickstart](#run-a-quickstart)
- [Move from another scraper](migrations/README.md)
- [Import a workflow into n8n](workflows/n8n/README.md)
- [Connect MCP and install the skill](#connect-mcp-and-install-the-skill)

## Copy-paste quickstart

<!-- price-sync: actor=deepmine/zillow-scraper -->
**Price, checked December 15, 2026:** [Zillow Scraper](https://apify.com/deepmine/zillow-scraper) costs $0.89 on Free and $0.18 on Business per 1,000 properties, with no start fee.

<!-- price-sync: actor=deepmine/zillow-scraper event=property-details -->
Full property details are optional and add $0.89 on Free and $0.59 on Business per 1,000 properties.

Each snippet runs it by its permanent Actor ID, `E06NkVlxCqCIGPp7M`, which stays the same even if the Actor is renamed. `maxTotalChargeUsd` stops the run at $0.05, well above what this small test costs.

Copy your `APIFY_TOKEN` from the [Apify integrations settings](https://console.apify.com/settings/integrations) first.

**Python** (`pip install "apify-client>=2.5"`)

```python
import os
from decimal import Decimal

from apify_client import ApifyClient

client = ApifyClient(os.environ["APIFY_TOKEN"])
run = client.actor("E06NkVlxCqCIGPp7M").call(  # Zillow Scraper
    run_input={
        "locations": ["Seattle, WA"],
        "listingType": "forSale",
        "maxResults": 10,
        "includeDetails": False,
    },
    max_total_charge_usd=Decimal("0.05"),
)
if not isinstance(run, dict):  # apify-client 3 returns an object
    run = {"defaultDatasetId": run.default_dataset_id}
for item in client.dataset(run["defaultDatasetId"]).iterate_items():
    print(item)
```

**Node.js or TypeScript** (`npm install apify-client`, save as `quickstart.mjs` or `quickstart.ts`)

```typescript
import { ApifyClient } from 'apify-client';

const client = new ApifyClient({ token: process.env.APIFY_TOKEN });
const run = await client.actor('E06NkVlxCqCIGPp7M').call( // Zillow Scraper
  {
    locations: ['Seattle, WA'],
    listingType: 'forSale',
    maxResults: 10,
    includeDetails: false,
  },
  { maxTotalChargeUsd: 0.05 },
);
const { items } = await client.dataset(run.defaultDatasetId).listItems();
console.log(items);
```

**cURL** (waits for the run, then prints the dataset as JSON)

```bash
curl -sS -X POST "https://api.apify.com/v2/acts/E06NkVlxCqCIGPp7M/run-sync-get-dataset-items?maxTotalChargeUsd=0.05" \
  -H "Authorization: Bearer $APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"locations":["Seattle, WA"],"listingType":"forSale","maxResults":10,"includeDetails":false}'
```

Ready inputs in [examples/presets](examples/presets), each checked against the Actor's input schema on December 15, 2026:

- [`quickstart.json`](examples/presets/quickstart.json): the input above, 10 homes for sale, search fields only.
- [`recently-sold-30-days.json`](examples/presets/recently-sold-30-days.json): 25 Austin homes sold in the last 30 days.
- [`rentals-under-2500.json`](examples/presets/rentals-under-2500.json): 25 Denver rentals with 2+ beds under $2,500 a month.

The same ID is on the Actor's **API** tab in Apify Console. The name `deepmine/zillow-scraper` works too (`deepmine~zillow-scraper` in REST URLs).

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
| [Booking.com Hotels Search Scraper](https://apify.com/deepmine/booking-hotels-rust) | Search by destination and dates for whole-stay quotes with taxes, or read a hotel page. | `search`, `checkIn`, `checkOut`, or `startUrls` |
| [Booking.com Reviews Scraper](https://apify.com/deepmine/booking-reviews-rust) | Read reviews for known hotels. | `startUrls`, `cutoffDate` |
| [Tripadvisor Scraper](https://apify.com/deepmine/tripadvisor-scraper-rust) | Search for places or read reviews of hotels, restaurants, attractions and tours. | `searchQueries` in search mode; `startUrls` in reviews mode |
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
