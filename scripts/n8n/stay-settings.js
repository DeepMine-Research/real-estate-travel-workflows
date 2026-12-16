
const market = 'Lisbon, Portugal';
const adults = 2;
const currency = 'USD';
const startInDays = 30;
const nights = 3;
const notionDataSourceId = 'REPLACE_WITH_NOTION_DATA_SOURCE_ID';

if (!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(notionDataSourceId)) {
  throw new Error('Set your Notion data source ID in Stay Settings.');
}
if (!market.trim() || !Number.isInteger(startInDays) || startInDays < 1 ||
    !Number.isInteger(nights) || nights < 1 || !Number.isInteger(adults) || adults < 1 || adults > 16) {
  throw new Error('Set a market, positive date offsets, and 1 to 16 adults.');
}
const now = Date.now();
const date = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
const checkIn = date(startInDays);
const checkOut = date(startInDays + nights);
const stay = { checkIn, checkOut, adults, currency };
return [{ json: {
  market, notionDataSourceId, nights, ...stay,
  airbnbInput: { ...stay, locationQueries: [market], roomType: 'entire',
    maxResults: 10, includeDetails: false, includeTaxesAndFees: true },
  bookingInput: { ...stay, search: market, propertyType: '201', rooms: 1, maxItems: 10,
    includeDetails: false, includeHotelPage: false },
} }];
