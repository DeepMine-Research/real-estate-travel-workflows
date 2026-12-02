# Import the n8n workflows

Download one of the JSON files, open **Workflows** in n8n, and use **Import from File** in the editor menu. The templates start inactive. Configure the credentials and destinations before running or publishing one. Both schedule nodes use 09:00 UTC daily. Live Actor calls can incur charges.

For each Apify HTTP Request node, create or select an n8n **Bearer Auth** credential using your Apify API token. Use small result limits for the synchronous requests. If you need long searches, start the Actor asynchronously and fetch its dataset after it succeeds.

## Zillow price cuts and new listings

Import [Zillow deal alerts](zillow-deal-price-drop-alert-slack-sheets.json).

1. Create one Google spreadsheet with two tabs. Put these headers in row 1:
   - **Listings:** `zpid, address, url, price_usd, observed_at`
   - **Alerts:** `zpid, address, url, price_usd, observed_at, event, previous_price_usd`
2. In **Zillow Settings**, fill in the spreadsheet ID and Slack channel ID. Select a Google Sheets credential on the three Sheets nodes and a Slack credential with permission to post in the chosen channel.
3. Edit the JSON body in **Search Zillow** for your market, budget, and result limit. Use a fresh spreadsheet for a different saved search.

The first nonempty run seeds **Listings** quietly. Later runs alert when a Zillow ID is new to the tracker or its observed price falls. Homes without a Zillow ID are skipped. A missing price leaves the last known price in place; a home missing from one run stays in the tracker. Only rows inside your result limit can be observed. Avoid overlapping runs on the same spreadsheet. If a run fails after one destination was updated, check Slack and **Alerts** before retrying because messages and appends can repeat.

## Airbnb and Booking.com rates in Notion

Import [Short-term rental comp prices](str-comp-pricing-tracker-notion.json).

1. Create a Notion database and share it with your Notion integration. Add columns exactly as shown:

   | Type | Column names |
   | --- | --- |
   | Title | Name |
   | Text | Key, Source, Market, Currency |
   | Number | Nightly rate, Nightly with fees, Rating out of 10, Adults |
   | Date | Check in, Check out, Observed at |
   | URL | URL |

2. In **Stay Settings**, set the Notion data source ID and market. To find the ID in Notion, open the database menu, choose **Manage data sources**, and copy the source ID. Use a separate **Bearer Auth** credential for Notion on both Notion nodes. The integration needs read, insert, and update access.
3. Adjust dates, adults and currency in **Stay Settings**. Keep the currency supported by both Actors. The sample compares entire Airbnb homes with Booking.com apartments, one room, and a stay that starts 30 days from each run.

**Nightly rate** is Airbnb’s nightly price or Booking.com’s stay price divided by nights. **Nightly with fees** uses the checkout total divided by nights when available. The workflow puts Airbnb’s five-point rating on a ten-point scale and keeps missing rates and ratings blank. Always compare the same fee column and currency. Separate dates produce separate rows. Repeating the same source, listing, dates, party size and currency updates that row. Run only one copy at a time against the same database. For another CRM, replace the Notion nodes with an upsert keyed on the normalized `key`.

## Check the import offline

Run these commands from the repository root after the official n8n image is available locally. They import the two inactive templates into fresh containers with networking disabled. They do not run workflows.

```sh
docker run --rm --pull never --network none --mount "type=bind,src=$PWD/workflows/n8n,dst=/workflows,readonly" docker.n8n.io/n8nio/n8n:2.49.9 import:workflow --input=/workflows/zillow-deal-price-drop-alert-slack-sheets.json
docker run --rm --pull never --network none --mount "type=bind,src=$PWD/workflows/n8n,dst=/workflows,readonly" docker.n8n.io/n8nio/n8n:2.49.9 import:workflow --input=/workflows/str-comp-pricing-tracker-notion.json
```

If you edit the source under `scripts/`, rebuild the two files with `node scripts/build-workflows.mjs`.
