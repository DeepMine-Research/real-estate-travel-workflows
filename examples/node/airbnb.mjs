import { parseArgs } from 'node:util';

const now = Date.now();
const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);

function buildRuns(location, listingIds) {
  const stay = {
    checkIn: day(30), checkOut: day(33), adults: 2, currency: 'USD', includeTaxesAndFees: true,
  };
  if (listingIds?.length) {
    return [{ actor: 'deepmine/airbnb-listing-scraper', input: { ...stay, listingIds } }];
  }
  return [{ actor: 'deepmine/airbnb-scraper', input: {
    ...stay, locationQueries: [location], roomType: 'entire', maxResults: 10, includeDetails: false,
  } }];
}

const { values } = parseArgs({
  options: {
    location: { type: 'string', default: "Lisbon, Portugal" },
    'listing-id': { type: 'string', multiple: true },
    'dry-run': { type: 'boolean' },
  },
});
const listingIds = values['listing-id'];
if (listingIds?.some((id) => !/^[0-9]+$/.test(id))) throw new Error('Each --listing-id must contain digits only.');
const runs = buildRuns(values.location, listingIds);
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
