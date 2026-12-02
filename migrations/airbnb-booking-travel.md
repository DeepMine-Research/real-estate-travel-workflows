# Move a travel scraper input

Choose a profile and use either converter. For example, `node migrations/convert_input.mjs booking booking-input.json`. The output can be copied into the linked Actor’s Input tab.

## Airbnb

Move from [Tri Angle’s Airbnb Scraper](https://apify.com/tri_angle/airbnb-scraper) to [DeepMine Airbnb Scraper](https://apify.com/deepmine/airbnb-scraper) with the `airbnb` profile.

- Keep the locations, dates, guests, currency and `maxResults`. The converter folds Airbnb `startUrls` into `locationQueries` and turns a locale such as `en-US` into `en`.
- An Airbnb URL can carry its own dates and filters. Verify the dates and guests in your output before comparing it with a saved export.
- Compare rows by the room ID. Read `pricePerNight` and `totalPrice` separately. Use the latter for the checkout total when the quote is available.
- For known room IDs use the [Airbnb Listing Scraper](https://apify.com/deepmine/airbnb-listing-scraper) with `listingIds`. For guest reviews use the [Airbnb Reviews Scraper](https://apify.com/deepmine/airbnb-reviews-scraper).

```json
{"locationQueries":["Lisbon, Portugal"],"checkIn":"30 days","checkOut":"33 days","adults":2,"maxResults":10,"locale":"en-US","currency":"USD"}
```

## Booking.com

Move from [Voyager’s Booking Scraper](https://apify.com/voyager/booking-scraper) to [DeepMine Booking.com Hotels Search Scraper](https://apify.com/deepmine/booking-hotels-rust) with the `booking` profile.

| Saved input | What changes |
| --- | --- |
| `search` or `startUrls` | Keep a destination, a Booking.com search URL or a hotel page. Expand saved lists into hotel URLs first. |
| `checkIn`, `checkOut`, guests, rooms, currency, `maxItems` | Keep the saved values. Check the URL for its own stay settings. |
| `starsCountFilter: "4"` | Becomes `["4"]`. The source value `"any"` leaves the filter off. |
| `propertyType: "Apartments"` | Becomes `"201"`. Unmatched property types require manual selection. |
| `extractAdditionalHotelData` | Sets both `includeDetails` and `includeHotelPage`. Both are off in the converted input unless requested. |
| `minScore`, `minMaxPrice`, `sortBy` | Review unsupported choices. The new Actor accepts score bands `"6"` through `"9"` and closed price ranges such as `"80-200"`. |

The example below keeps the scope to apartments. [Booking.com Hotel Prices Scraper](https://apify.com/deepmine/booking-hotel-prices) is an alternative if you only need quotes. Its `price` and `priceWithTaxes` fields are whole-stay amounts. Divide by the number of nights for a nightly comparison and compare quotes with the same currency, occupancy and fee basis.

```json
{"search":"Lisbon","adults":2,"rooms":1,"maxItems":10,"propertyType":"Apartments","starsCountFilter":"4","minScore":"8"}
```

## Tripadvisor

Move from [Max Copell’s Tripadvisor Scraper](https://apify.com/maxcopell/tripadvisor) to [DeepMine Tripadvisor Scraper](https://apify.com/deepmine/tripadvisor-scraper-rust) with the `tripadvisor` profile.

- A `query` or a `/Search?q=...` URL becomes `searchQueries` in `search` mode. `maxItemsPerQuery` maps to `maxSearchResults` if it is between 1 and 20. This mode finds matching places; it does not crawl a whole destination.
- Specific hotel, restaurant, or attraction links become `startUrls` in `reviews` mode. The converter suggests ten reviews per place. Use `lastReviewDate` if you want only recent reviews.
- Split search terms and place links into separate files. Category and itinerary links, offers, photos, and other add-ons do not map. Check the warnings and use Booking.com for dated rates.
- Search rows and review rows have different fields. Save the place URL from each search row and use it to start a reviews task.

```json
{"query":"Marina Bay Sands Singapore","maxItemsPerQuery":10}
```
