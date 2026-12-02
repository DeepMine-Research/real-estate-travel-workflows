# Move a Zillow search

Use this guide for [Max Copell’s Zillow Scraper](https://apify.com/maxcopell/zillow-scraper) and [Zillow ZIP Code Search](https://apify.com/maxcopell/zillow-zip-search). Both profiles target [DeepMine Zillow Scraper](https://apify.com/deepmine/zillow-scraper).

| Saved input | What the converter does |
| --- | --- |
| `searchUrls` as URL objects | Copies the URL strings to `searchUrls`, preserving the query and map filters. |
| `zipCodes` | Copies five-digit strings, including leading zeroes, to `locations`. |
| `resultsLimit` | Sets `maxResults`. Pick an explicit limit if the old task had none. |
| `priceMin`, `priceMax` | Become `minPrice`, `maxPrice`. Rental prices are monthly. |
| `daysOnZillow` | Keeps the saved value; an empty string becomes `any`. |
| Listing checkboxes | Become `listingType: "forSale"`, `"forRent"` or `"sold"`. Owner-only becomes `forSale` plus `fsbo: true`. |
| `extractionMethod` | Needs review. The new Actor chooses how to page its results. |

Split a ZIP task with multiple listing types into one input per type. For exact control over a mix of agent and owner listings, copy a filtered search URL from Zillow and use the `zillow-scraper` profile. The URL carries the listing type, filters, and map bounds. Move the map once if Zillow has not put the search state into the URL.

For example, save this ZIP input as `zips.json`:

```json
{"zipCodes":["07306"],"forSaleByAgent":false,"forSaleByOwner":false,"forRent":true,"sold":false,"priceMax":3000,"resultsLimit":20}
```

```sh
python3 migrations/convert_input.py zillow-zip-search zips.json
node migrations/convert_input.mjs zillow-zip-search zips.json
```

Compare rows by `zpid` where it is available. Apartment communities can lack a ZPID; keep their source link or the IDs from [Zillow Rentals Scraper](https://apify.com/deepmine/zillow-rentals-scraper). Use its `minRent` and `maxRent` if switching to that Actor. For known street addresses, ZPIDs or home links, put them in `properties` on [Zillow Property Details Scraper](https://apify.com/deepmine/zillow-property-details-scraper).
