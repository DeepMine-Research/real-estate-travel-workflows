
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { profiles, bookingPropertyTypes } = read('./profiles.json');
const contracts = read('../schemas/actor-input-contracts.json');

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}
const record = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
function list(v, key) {
  requireThat(Array.isArray(v) && v.length > 0, key + ' must be a nonempty list.');
  return v;
}
function links(v, key, host, warnings) {
  return list(v, key).map((entry) => {
    const value = record(entry) ? entry.url : entry;
    requireThat(isText(value), key + ' needs a URL in every entry.');
    let url;
    try { url = new URL(value.trim()); } catch { throw new Error(key + ' contains an invalid URL.'); }
    requireThat(/^https?:\/\//i.test(value.trim()) && host.test(url.hostname) &&
      !url.username && !url.password && !url.port, key + ' contains an unsupported URL.');
    if (record(entry) && Object.keys(entry).some((k) => k !== 'url')) {
      warnings.add(key + ' request metadata was not copied.');
    }
    return [value.trim(), url];
  });
}
function validate(value, schema, key) {
  const validType = {
    string: typeof value === 'string',
    integer: Number.isSafeInteger(value),
    boolean: typeof value === 'boolean',
    array: Array.isArray(value),
  };
  requireThat(validType[schema.type], key + ' must have type ' + schema.type + '.');
  requireThat(!schema.enum || schema.enum.includes(value), key + ' has no supported value.');
  if (schema.minimum !== undefined) requireThat(value >= schema.minimum, key + ' is below its minimum.');
  if (schema.maximum !== undefined) requireThat(value <= schema.maximum, key + ' is above its maximum.');
  if (schema.minItems !== undefined) requireThat(value.length >= schema.minItems, key + ' has too few entries.');
  if (schema.minLength !== undefined) requireThat(value.length >= schema.minLength, key + ' is too short.');
  if (schema.pattern) requireThat(new RegExp(schema.pattern).test(value), key + ' has an invalid format.');
  if (schema.items) for (const v of value) validate(v, schema.items, key + ' entry');
}

export function convertInput(profileName, source) {
  requireThat(Object.hasOwn(profiles, profileName), 'Choose a supported migration profile.');
  requireThat(record(source), 'Input must be a JSON object.');
  const { actor, fields } = profiles[profileName];
  const warnings = new Set();
  const used = new Set();
  const take = (key) => {
    used.add(key);
    return Object.hasOwn(source, key) ? source[key] : undefined;
  };
  const input = {};
  for (const [from, to] of Object.entries(fields)) {
    const value = take(from);
    if (value != null && value !== '') input[to] = value;
  }

  if (profileName === 'zillow-scraper') {
    input.searchUrls = links(take('searchUrls'), 'searchUrls', /^(?:www\.)?zillow\.com$/, warnings)
      .map(([raw, url]) => {
        requireThat(url.pathname !== '/' && !/^\/(?:homedetails|b|community)\//i.test(url.pathname) &&
          !/[0-9]+_zpid(?:\/|$)/i.test(url.pathname), 'Use a Zillow search URL, not a home or building link.');
        return raw;
      });
    if (take('extractionMethod') != null) warnings.add('extractionMethod is not copied. Compare coverage for each URL.');
  } else if (profileName === 'zillow-zip-search') {
    input.locations = [...new Set(list(take('zipCodes'), 'zipCodes').map((zip) => {
      requireThat(typeof zip === 'string' && /^[0-9]{5}$/.test(zip), 'Use five-digit ZIP strings.');
      return zip;
    }))];
    const flag = (key, fallback = false) => {
      const value = take(key);
      requireThat(value === undefined || typeof value === 'boolean', key + ' must be a boolean.');
      return value ?? fallback;
    };
    const agent = flag('forSaleByAgent', true);
    const owner = flag('forSaleByOwner');
    const rent = flag('forRent');
    const sold = flag('sold');
    requireThat(Number(agent || owner) + Number(rent) + Number(sold) === 1,
      'Select one listing type per file: for sale, for rent, or sold.');
    input.listingType = rent ? 'forRent' : sold ? 'sold' : 'forSale';
    if (owner && !agent) input.fsbo = true;
    if (agent) warnings.add('For-sale categories may differ. Use a filtered Zillow search URL for exact selection.');
    const days = take('daysOnZillow');
    if (days != null) input.daysOnZillow = days === '' ? 'any' : days;
  } else if (profileName === 'airbnb') {
    const queries = take('locationQueries');
    const urls = take('startUrls');
    input.locationQueries = [];
    if (queries != null && !(Array.isArray(queries) && queries.length === 0)) {
      for (const value of list(queries, 'locationQueries')) {
        requireThat(isText(value), 'Each locationQueries entry must be a nonempty string.');
        input.locationQueries.push(value.trim());
      }
    }
    if (urls != null && !(Array.isArray(urls) && urls.length === 0)) {
      input.locationQueries.push(...links(urls, 'startUrls', /^(?:www\.)?airbnb\.[a-z]{2,3}(?:\.[a-z]{2})?$/, warnings)
        .map(([raw]) => raw));
    }
    input.locationQueries = [...new Set(input.locationQueries)];
    requireThat(input.locationQueries.length, 'Provide locationQueries or startUrls.');
    const locale = take('locale');
    if (locale != null && locale !== '') {
      requireThat(typeof locale === 'string' && /^[a-z]{2}(?:-[a-z]{2})?$/i.test(locale), 'locale must be a language or language-region code.');
      input.locale = locale.split('-')[0].toLowerCase();
    }
  } else if (profileName === 'booking') {
    const urls = take('startUrls');
    if (urls != null && !(Array.isArray(urls) && urls.length === 0)) {
      requireThat(input.search === undefined, 'Provide either search or startUrls. Split mixed inputs.');
      input.startUrls = links(urls, 'startUrls', /^(?:www\.)?booking\.com$/, warnings).map(([raw, url]) => {
        requireThat(/^\/(?:searchresults(?:\.[a-z-]+)?\.html$|hotel\/)/i.test(url.pathname),
          'Use a Booking.com search or hotel URL. Shared lists must be expanded first.');
        return { url: raw };
      });
    } else {
      requireThat(isText(input.search), 'Provide search or startUrls.');
      input.sortBy ??= 'distance_from_search';
    }
    const type = take('propertyType');
    if (type != null && type !== '') {
      requireThat(typeof type === 'string' && Object.hasOwn(bookingPropertyTypes, type),
        'propertyType has no equivalent in this Actor. Choose a type in its Input tab.');
      input.propertyType = bookingPropertyTypes[type];
    }
    const stars = take('starsCountFilter');
    if (stars != null && stars !== '' && stars !== 'any') input.starsCountFilter = [stars];
    const details = take('extractAdditionalHotelData');
    requireThat(details == null || typeof details === 'boolean', 'extractAdditionalHotelData must be a boolean.');
    input.includeDetails = input.includeHotelPage = details ?? false;
    if (input.minMaxPrice !== undefined) {
      requireThat(typeof input.minMaxPrice === 'string' && /^\d+\s*-\s*\d+$/.test(input.minMaxPrice) &&
        Number(input.minMaxPrice.split('-')[0]) <= Number(input.minMaxPrice.split('-')[1]),
      'minMaxPrice must be a closed range such as 80-200.');
    }
  } else if (profileName === 'tripadvisor') {
    const query = take('query');
    const urls = take('startUrls');
    const limit = take('maxItemsPerQuery');
    const searches = [];
    const pages = [];
    if (query != null && query !== '') {
      requireThat(isText(query), 'query must be a nonempty string.');
      searches.push(query.trim());
    }
    if (urls != null && !(Array.isArray(urls) && urls.length === 0)) {
      for (const [raw, url] of links(urls, 'startUrls', /^(?:[a-z]{2,3}\.|www\.)?tripadvisor\.[a-z]{2,3}(?:\.[a-z]{2})?$/, warnings)) {
        const q = url.searchParams.get('q');
        if (/^\/Search\/?$/i.test(url.pathname) && isText(q)) searches.push(q.trim());
        else {
          requireThat(/^\/(?:Hotel_Review|Restaurant_Review|Attraction_Review|AttractionProductReview)-.*-d[0-9]+(?:-|\.html)/i.test(url.pathname),
            'Use a Tripadvisor search URL with q= or a specific place URL.');
          pages.push({ url: raw });
        }
      }
    }
    requireThat(Boolean(searches.length) !== Boolean(pages.length),
      'Provide a Tripadvisor query or place URLs. Split mixed inputs.');
    if (searches.length) {
      input.mode = 'search';
      input.searchQueries = [...new Set(searches)];
      if (limit != null && limit !== '') input.maxSearchResults = limit;
      warnings.add('Search returns matching places. It does not crawl every place in a destination.');
    } else {
      input.mode = 'reviews';
      input.startUrls = pages;
      input.maxReviewsPerPlace = 10;
      warnings.add('Place URLs produce reviews. Edit maxReviewsPerPlace to change the example limit of 10.');
      if (limit != null && limit !== '') warnings.add('maxItemsPerQuery was a place limit and was not copied.');
    }
  }

  const ignored = Object.keys(source).filter((key) => !used.has(key)).sort();
  if (ignored.length) warnings.add('Review fields not copied: ' + ignored.join(', ') + '.');
  const schema = contracts[actor];
  for (const key of schema.required ?? []) requireThat(Object.hasOwn(input, key), key + ' is required.');
  for (const [key, value] of Object.entries(input)) validate(value, schema.properties[key], key);
  return { actor, input, warnings: [...warnings] };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [name, file, ...extra] = process.argv.slice(2);
    requireThat(name && file && !extra.length, 'Usage: node migrations/convert_input.mjs PROFILE INPUT.json');
    const source = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
    console.log(JSON.stringify(convertInput(name, source), null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Input is not valid JSON.' : error.message);
    process.exitCode = 1;
  }
}
