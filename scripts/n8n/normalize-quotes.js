
const stay = $('Stay Settings').first().json;
const feeds = [
  ['Airbnb', $('Search Airbnb').first().json.body],
  ['Booking.com', $('Search Booking.com').first().json.body],
];
const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
const perNight = (value) => value === null ? null : Math.round(value / stay.nights * 100) / 100;
const rated = (v, scale) => positive(v) !== null && v <= scale ? v : null;
const text = (v) => typeof v === 'string' ? v.trim() : '';
const seen = new Set();
const out = [];
const observedAt = new Date().toISOString();

for (const [source, rows] of feeds) {
  if (!Array.isArray(rows)) throw new Error(source + ' did not return a dataset array.');
  for (const row of rows) {
    if (!row || row.isAvailable === false || row.checkIn !== stay.checkIn ||
        row.checkOut !== stay.checkOut || row.currency !== stay.currency) continue;
    const airbnb = source === 'Airbnb';
    if (!airbnb && ((row.adults != null && row.adults !== stay.adults) ||
        (row.roomsBooked != null && row.roomsBooked !== 1) || (row.children != null && row.children !== 0))) continue;
    const siteId = airbnb ? row.id : row.hotelId;
    const id = typeof siteId === 'string' && /^[0-9]+$/.test(siteId)
      ? siteId : Number.isSafeInteger(siteId) && siteId > 0 ? String(siteId) : '';
    if (!id) continue;
    const key = [source, id, stay.checkIn, stay.checkOut, stay.adults, stay.currency].join(':');
    if (seen.has(key)) continue;

    const nightlyRate = airbnb ? positive(row.pricePerNight) : perNight(positive(row.price));
    const nightlyWithFees = perNight(positive(airbnb ? row.totalPrice : row.priceWithTaxes));
    const rating = rated(row.rating, airbnb ? 5 : 10);
    const ratingOutOf10 = rating === null ? null : airbnb ? rating * 2 : rating;
    if (nightlyRate === null && nightlyWithFees === null && ratingOutOf10 === null) continue;

    const sourceUrl = text(row.url);
    const url = /^https:\/\/(?:[^./]+\.)?(?:airbnb\.com|booking\.com)\//i.test(sourceUrl) ? sourceUrl : null;
    const name = text(row.name).slice(0, 250) || source + ' ' + id;
    seen.add(key);
    out.push({ json: {
      key,
      properties: {
        Name: { title: [{ text: { content: name } }] },
        Key: { rich_text: [{ text: { content: key } }] },
        Source: { rich_text: [{ text: { content: source } }] },
        Market: { rich_text: [{ text: { content: stay.market } }] },
        Currency: { rich_text: [{ text: { content: stay.currency } }] },
        'Nightly rate': { number: nightlyRate },
        'Nightly with fees': { number: nightlyWithFees },
        'Rating out of 10': { number: ratingOutOf10 },
        Adults: { number: stay.adults },
        'Check in': { date: { start: stay.checkIn } },
        'Check out': { date: { start: stay.checkOut } },
        'Observed at': { date: { start: observedAt } },
        URL: { url },
      },
    } });
  }
}
return out;
