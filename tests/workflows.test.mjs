
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { convertInput } from '../migrations/convert_input.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const zillow = read('../workflows/n8n/zillow-deal-price-drop-alert-slack-sheets.json');
const travel = read('../workflows/n8n/str-comp-pricing-tracker-notion.json');
const config = read('../migrations/profiles.json').profiles;
const cases = read('./converter-cases.json');
const node = (workflow, name) => workflow.nodes.find((item) => item.name === name);

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}
class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [FixedDate.now()]));
  }
  static now() {
    return Date.parse('2027-04-02T22:00:00Z');
  }
}
const testSourceId = '11111111-2222-4333-a444-555555555555';
function evalCode(workflow, name, { current = [], previous = {}, edit = (value) => value } = {}) {
  const code = edit(node(workflow, name).parameters.jsCode);
  const $ = (label) => {
    assert.ok(Object.hasOwn(previous, label), 'Missing fixture for ' + label);
    return {
      first: () => ({ json: previous[label] }),
      itemMatching: (i) => ({ json: previous[label][i] }),
    };
  };
  const $input = { all: () => current.map((json) => ({ json })) };
  return plain(runInNewContext('(() => {\n' + code + '\n})()', { $, $input, Date: FixedDate }, { timeout: 1000 }));
}
const stay = () => evalCode(travel, 'Stay Settings', {
  edit: (code) => code.replace('REPLACE_WITH_NOTION_DATA_SOURCE_ID', testSourceId),
})[0].json;

function actorRequests() {
  const settings = stay();
  return [zillow, travel].flatMap((workflow) => workflow.nodes.flatMap(({ parameters }) => {
    const actor = parameters.url?.match(/^https:\/\/api\.apify\.com\/v2\/acts\/([^/]+)\/run-sync-get-dataset-items\?/);
    if (!actor) return [];
    const body = parameters.jsonBody;
    let input;
    if (body.startsWith('={{')) {
      const expr = body.slice(3, -2).trim();
      const $ = (name) => {
        assert.equal(name, 'Stay Settings');
        return { first: () => ({ json: settings }) };
      };
      input = plain(runInNewContext(expr, { $, $json: settings }, { timeout: 1000 }));
    } else {
      input = JSON.parse(body);
    }
    return [{ actor: actor[1].replace('~', '/'), input }];
  }));
}

if (process.argv.includes('--print-actor-requests')) {
  console.log(JSON.stringify(actorRequests()));
} else {
  for (const { name, profile, source, input, warningFragments } of cases.positive) {
    test(name, () => {
      const actual = convertInput(profile, source);
      assert.equal(actual.actor, config[profile].actor);
      assert.deepEqual(actual.input, input);
      assert.equal(actual.warnings.length, warningFragments.length);
      for (const fragment of warningFragments) assert.ok(actual.warnings.some((s) => s.includes(fragment)));
    });
  }
  for (const { profile, source, error } of cases.negative) {
    test(profile + ' rejects ' + error, () => {
      assert.throws(() => convertInput(profile, source), new RegExp(error));
    });
  }
  for (const workflow of [zillow, travel]) {
    test(workflow.name + ' imports inactive with no saved credentials', () => {
      assert.equal(workflow.active, false);
      const names = new Set(workflow.nodes.map((n) => n.name));
      assert.equal(names.size, workflow.nodes.length);
      assert.equal(new Set(workflow.nodes.map((n) => n.id)).size, workflow.nodes.length);
      assert.ok(workflow.nodes.some((n) => n.type.endsWith('.scheduleTrigger')));
      assert.ok(workflow.nodes.every((n) => !n.credentials));
      for (const [name, outputs] of Object.entries(workflow.connections)) {
        assert.ok(names.has(name));
        for (const branch of outputs.main) {
          for (const edge of branch) assert.ok(names.has(edge.node));
        }
      }
    });
  }

  test('Zillow seeds the sheet without alerting on existing listings', () => {
    const existing = { zpid: '123', status: 'For sale', priceUsd: 100 };
    const [result] = evalCode(zillow, 'Compare Zillow Listings', {
      current: [{}],
      previous: { 'Search Zillow': { body: [existing] } },
    });
    assert.deepEqual(result.json.alerts, []);
    assert.deepEqual(result.json.snapshots.map((r) => [r.zpid, r.price_usd]), [['zpid:123', 100]]);
  });

  test('Zillow reports one price drop and one new listing; unknown prices keep the last price', () => {
    const listing = (zpid, priceUsd, extra = {}) => ({ zpid, priceUsd, status: 'For sale', ...extra });
    const [result] = evalCode(zillow, 'Compare Zillow Listings', {
      current: [{ zpid: 'zpid:101', price_usd: '150.00' }, { zpid: 'zpid:102', price_usd: 100 },
        { zpid: 'zpid:103', price_usd: 200 }, { zpid: 'zpid:105', price_usd: '' }],
      previous: { 'Search Zillow': { body: [
        listing(101, 140, { address: '<Main & First>', propertyUrl: 'https://www.zillow.com/home?tracking=1' }),
        listing(101, 130),
        listing(102, 110),
        listing(103, null),
        listing(104, 250),
        listing(105, 350),
        listing(106, 150, { status: 'Sold' }),
        { noResults: true },
        { address: 'Unknown', priceUsd: 10, status: 'For sale' },
      ] } },
    });
    const { alerts, snapshots } = result.json;
    assert.deepEqual(alerts.map((a) => a.row.event), ['price_drop', 'new_listing']);
    assert.equal(alerts[0].row.previous_price_usd, 150);
    assert.equal(alerts[0].row.url, 'https://www.zillow.com/home');
    assert.match(alerts[0].message, /&lt;Main &amp; First&gt;/);
    assert.equal(snapshots.find((row) => row.zpid === 'zpid:103').price_usd, 200);
    assert.equal(snapshots.length, 5);
  });

  test('a Zillow no-results row leaves existing sheet rows alone', () => {
    const [result] = evalCode(zillow, 'Compare Zillow Listings', {
      current: [{ zpid: 'zpid:100', price_usd: 500 }],
      previous: { 'Search Zillow': { body: [{ noResults: true }] } },
    });
    assert.deepEqual(result.json, { alerts: [], snapshots: [] });
  });

  test('both stay requests use the same dates, guest count and currency', () => {
    assert.throws(() => evalCode(travel, 'Stay Settings'), /data source ID/);
    const [zillowRequest, a, b] = actorRequests();
    assert.equal(zillowRequest.input.listingType, 'forSale');
    assert.equal(a.input.checkIn, '2027-05-02');
    assert.equal(a.input.checkOut, '2027-05-05');
    for (const key of ['checkIn', 'checkOut', 'adults', 'currency']) assert.equal(a.input[key], b.input[key]);
  });

  test('stay rates and ratings use the same units without turning missing values into zero', () => {
    const settings = stay();
    const dates = { checkIn: settings.checkIn, checkOut: settings.checkOut, currency: settings.currency };
    const output = evalCode(travel, 'Normalize Quotes', { previous: {
      'Stay Settings': settings,
      'Search Airbnb': { body: [
        { ...dates, id: '123', pricePerNight: 100, totalPrice: 360, rating: 4.5, name: 'Riverside' },
        { ...dates, id: '123', pricePerNight: 50 },
        { ...dates, id: '124', rating: 4 },
        { ...dates, id: '125', pricePerNight: 100, currency: 'EUR' },
        { ...dates, id: '126', pricePerNight: 100, checkIn: '2027-05-01' },
        { ...dates, id: '127', isAvailable: false, pricePerNight: 400 },
        { ...dates, id: '128' },
      ] },
      'Search Booking.com': { body: [
        { ...dates, hotelId: 123, price: 330, priceWithTaxes: 375, rating: 8.6 },
        { ...dates, hotelId: 134, price: 450, rating: '9.3' },
        { ...dates, hotelId: 135, price: 600, adults: 4, roomsBooked: 2 },
      ] },
    } });
    assert.equal(output.length, 4);
    assert.notEqual(output[0].json.key, output[2].json.key);
    assert.deepEqual(output.map(({ json: { properties: p } }) => [
      p['Nightly rate'].number, p['Nightly with fees'].number, p['Rating out of 10'].number,
    ]), [[100, 120, 9], [null, null, 8], [110, 125, 8.6], [150, null, null]]);
  });

  test('Notion creates missing rows and patches matches using the corresponding quote', () => {
    const settings = stay();
    const existing = '33333333-2222-4333-a444-555555555555';
    const quotes = [{ key: 'new', properties: { new: {} } }, { key: 'matched', properties: { matched: {} } }];
    const previous = { 'Stay Settings': settings, 'Normalize Quotes': quotes };
    const result = evalCode(travel, 'Prepare Notion Upsert', {
      current: [{ results: [] }, { results: [{ id: existing }] }], previous,
    });
    assert.deepEqual(result.map(({ json }) => json.method), ['POST', 'PATCH']);
    assert.equal(result[0].json.body.parent.data_source_id, testSourceId);
    assert.match(result[1].json.url, new RegExp(existing + '$'));
    assert.deepEqual(result[1].json.body, { properties: { matched: {} } });
    assert.throws(() => evalCode(travel, 'Prepare Notion Upsert', {
      current: [{ results: [{ id: existing }, { id: existing }] }], previous,
    }), /More than one Notion row/);
  });
}
