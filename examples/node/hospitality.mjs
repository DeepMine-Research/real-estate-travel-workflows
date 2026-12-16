import { parseArgs } from 'node:util';

const now = Date.now();
const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);

function buildRuns(location, placeUrl) {
  return [
    { actor: 'deepmine/booking-hotels-rust', input: {
      search: location, checkIn: day(30), checkOut: day(33),
      adults: 2, rooms: 1, maxItems: 10, currency: 'USD',
      includeDetails: false, includeHotelPage: false,
    } },
    { actor: 'deepmine/tripadvisor-scraper-rust', input: {
      mode: 'reviews', startUrls: [{ url: placeUrl }],
      lastReviewDate: '14 days', maxReviewsPerPlace: 10, sortBy: 'newest',
    } },
  ];
}

const { values } = parseArgs({
  options: {
    location: { type: 'string', default: "Singapore" },
    'place-url': { type: 'string', default: "https://www.tripadvisor.com/Hotel_Review-g294265-d1770798-Reviews-Marina_Bay_Sands-Singapore.html" },
    'dry-run': { type: 'boolean' },
  },
});
const runs = buildRuns(values.location, values['place-url']);
if (values['dry-run']) {
  console.log(JSON.stringify(runs, null, 2));
} else {
  if (!process.env.APIFY_TOKEN) throw new Error('Set APIFY_TOKEN or use --dry-run.');
  const { ApifyClient } = await import('apify-client');
  const client = new ApifyClient({ token: process.env.APIFY_TOKEN });
  for (const job of runs) {
    const run = await client.actor(job.actor).call(job.input, { timeout: 240, log: null });
    if (run.status !== 'SUCCEEDED') throw new Error(job.actor + ' did not succeed.');
    const dataset = client.dataset(run.defaultDatasetId);
    for (let offset = 0; ;) {
      const { items, total } = await dataset.listItems({ limit: 100, offset });
      for (const item of items) console.log(JSON.stringify({ actor: job.actor, item }));
      offset += items.length;
      if (!items.length || offset >= total) break;
    }
  }
}
