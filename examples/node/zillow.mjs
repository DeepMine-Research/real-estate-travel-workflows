import { parseArgs } from 'node:util';

function buildRuns(location) {
  return [{ actor: 'deepmine/zillow-scraper', input: {
    locations: [location], listingType: 'forSale', maxResults: 20,
    maxPrice: 600000, minBeds: 2, includeDetails: false,
  } }];
}

const { values } = parseArgs({
  options: {
    location: { type: 'string', default: "Austin, TX" },
    'dry-run': { type: 'boolean' },
  },
});
const runs = buildRuns(values.location);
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
