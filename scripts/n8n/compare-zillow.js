
const rows = $('Search Zillow').first().json.body;
if (!Array.isArray(rows)) throw new Error('Zillow did not return a dataset array.');

const idOf = (value) => typeof value === 'string' && /^[0-9]+$/.test(value.trim())
  ? value.trim() : Number.isSafeInteger(value) && value > 0 ? String(value) : '';
const priceOf = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
const priceFromSheet = (value) => typeof value === 'string' && /^[0-9]+(?:\.[0-9]+)?$/.test(value.trim())
  ? priceOf(Number(value)) : priceOf(value);
const prior = new Map($input.all().flatMap(({ json }) => {
  const id = typeof json.zpid === 'string' && json.zpid.startsWith('zpid:')
    ? idOf(json.zpid.slice(5)) : idOf(json.zpid);
  return id ? [[id, priceFromSheet(json.price_usd)]] : [];
}));
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const seen = new Set();
const alerts = [];
const snapshots = [];
const observed_at = new Date().toISOString();
function propertyUrl(value) {
  // Keep links on Zillow and strip query strings before sharing them.
  return typeof value === 'string'
    ? (value.match(/^https:\/\/(?:www\.)?zillow\.com\/[^\s?<>&#]+/i)?.[0] ?? '') : '';
}
function safeSlack(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

for (const row of rows) {
  if (row?.noResults || (row?.status !== 'For sale' && row?.status !== 'Coming soon')) continue;
  const zpid = idOf(row.zpid);
  if (!zpid || seen.has(zpid)) continue;
  seen.add(zpid);
  const current = priceOf(row.priceUsd);
  const previous = prior.get(zpid) ?? null;
  const address = typeof row.address === 'string' ? row.address.trim().slice(0, 300) : '';
  const url = propertyUrl(row.propertyUrl);
  const listing = { zpid: 'zpid:' + zpid, address, url, price_usd: current ?? previous ?? '', observed_at };
  snapshots.push(listing);
  if (!prior.size) continue; // Seed an empty tracker without sending a batch of alerts.
  let event;
  if (!prior.has(zpid)) event = 'new_listing';
  else if (previous !== null && current !== null && current < previous) event = 'price_drop';
  else continue;

  const label = safeSlack(address || 'Zillow property ' + zpid);
  const link = url && !url.includes('|') ? '<' + url + '|' + label.replaceAll('|', '/') + '>' : label;
  const message = event === 'new_listing'
    ? 'New Zillow listing: ' + link + (current === null ? '' : ' at ' + money.format(current))
    : 'Zillow price cut: ' + link + ' from ' + money.format(previous) + ' to ' + money.format(current);
  alerts.push({
    message,
    row: { ...listing, event, previous_price_usd: previous ?? '', price_usd: current ?? '' },
  });
}
return [{ json: { alerts, snapshots } }];
