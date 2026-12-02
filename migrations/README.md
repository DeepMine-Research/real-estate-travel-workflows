# Move an existing scraper input

Export the JSON input from your saved task. The converters work on that file locally and never start an Actor. The result has an `actor` slug, an `input` object to paste into that Actor, and `warnings` for settings to review.

- [Zillow Scraper and ZIP Code Search](zillow-scraper.md)
- [Airbnb, Booking.com and Tripadvisor](airbnb-booking-travel.md)

```sh
python3 migrations/convert_input.py zillow-scraper my-input.json
node migrations/convert_input.mjs zillow-scraper my-input.json
```

Use `-` in place of the file name to read JSON from standard input. The two versions accept the same profiles: `zillow-scraper`, `zillow-zip-search`, `airbnb`, `booking`, and `tripadvisor`.

Review the warnings before replacing a saved task. Convert the input first, then update downstream field mappings with a small sample. Result rows have different shapes even when the search criteria match.
