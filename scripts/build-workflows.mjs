
import { readFileSync, writeFileSync } from 'node:fs';

const here = (file) => new URL(file, import.meta.url);
const code = (file) => readFileSync(here('./n8n/' + file + '.js'), 'utf8').trim();
const write = (filename, workflow) => {
  const dest = here('../workflows/n8n/' + filename + '.json');
  const contents = JSON.stringify(workflow, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(dest, 'utf8') !== contents) throw new Error(filename + ' needs to be rebuilt.');
  } else {
    writeFileSync(dest, contents);
  }
};

function builder(name, prefix, timeout) {
  const workflow = {
    name, nodes: [], connections: {},
    settings: { executionOrder: 'v1', timezone: 'UTC', executionTimeout: timeout },
    active: false,
  };
  function node(name, kind, version, x, y, parameters = {}, extra = {}) {
    workflow.nodes.push({
      id: prefix + String(workflow.nodes.length + 1).padStart(12, '0'),
      name, type: 'n8n-nodes-base.' + kind, typeVersion: version,
      position: [x * 240, y * 200], parameters, ...extra,
    });
    return name;
  }
  function connect(from, ...to) {
    workflow.connections[from] = {
      main: [to.map((node) => ({ node, type: 'main', index: 0 }))],
    };
  }
  function triggers(first) {
    connect(node('Daily Schedule', 'scheduleTrigger', 1.2, 0, 0, {
      rule: { interval: [{ field: 'cronExpression', expression: '0 9 * * *' }] },
    }), first);
    connect(node('Run Manually', 'manualTrigger', 1, 0, 1), first);
  }
  function js(name, file, x, y) {
    return node(name, 'code', 2, x, y, { jsCode: code(file) });
  }
  function http(name, x, y, parameters, extra) {
    return node(name, 'httpRequest', 4.2, x, y, {
      authentication: 'genericCredentialType', genericAuthType: 'httpBearerAuth',
      sendBody: true, specifyBody: 'json', ...parameters,
    }, extra);
  }
  function actor(name, slug, jsonBody, x, y) {
    return http(name, x, y, {
      method: 'POST',
      url: 'https://api.apify.com/v2/acts/deepmine~' + slug + '/run-sync-get-dataset-items?timeout=240',
      jsonBody,
      options: {
        timeout: 270000,
        response: { response: { fullResponse: true, responseFormat: 'json' } },
      },
    });
  }
  return { node, js, http, actor, connect, triggers, workflow };
}

const id = (value) => ({ __rl: true, value, mode: 'id' });
const byName = (value) => ({ __rl: true, value, mode: 'name' });
{
  const { node, js, actor, connect, triggers, workflow } =
    builder('Zillow New Listings and Price Cuts to Slack and Sheets', 'ee5d44a6-5015-4619-a101-', 600);
  const settings = js('Zillow Settings', 'zillow-settings', 1, 0);
  const search = actor('Search Zillow', 'zillow-scraper', JSON.stringify({
    locations: ['Austin, TX'], listingType: 'forSale', maxResults: 50,
    maxPrice: 600000, minBeds: 2, includeDetails: false,
  }, null, 2), 2, 0);
  function sheets(name, sheetName, x, y, params, extra) {
    return node(name, 'googleSheets', 4.7, x, y, {
      documentId: id("={{ $('Zillow Settings').first().json.spreadsheetId }}"),
      sheetName: byName(sheetName), ...params,
    }, extra);
  }
  const read = sheets('Read Listings', 'Listings', 3, 0, {
    operation: 'read',
    options: { outputFormatting: { values: { general: 'UNFORMATTED_VALUE' } } },
  }, { alwaysOutputData: true });
  const compare = js('Compare Zillow Listings', 'compare-zillow', 4, 0);
  const alerts = node('Expand Alerts', 'code', 2, 5, -1, {
    jsCode: 'return $input.first().json.alerts.map(({ row }) => ({ json: row }));',
  });
  const append = sheets('Append Alerts', 'Alerts', 6, -1, {
    operation: 'append',
    columns: { mappingMode: 'autoMapInputData' },
    options: { cellFormat: 'RAW', handlingExtraData: 'error' },
  });
  const slack = node('Post Slack Alert', 'slack', 2.3, 6, 0, {
    resource: 'message', operation: 'post', select: 'channel', messageType: 'text',
    channelId: id("={{ $('Zillow Settings').first().json.slackChannelId }}"),
    text: "={{ $('Compare Zillow Listings').first().json.alerts[$itemIndex].message }}",
    otherOptions: { includeLinkToWorkflow: false, unfurl_links: false, unfurl_media: false },
  });
  const snapshots = node('Expand Snapshots', 'code', 2, 5, 1, {
    jsCode: 'return $input.first().json.snapshots.map((json) => ({ json }));',
  });
  const upsert = sheets('Save Latest Listings', 'Listings', 6, 1, {
    operation: 'appendOrUpdate',
    columns: { mappingMode: 'autoMapInputData', matchingColumns: ['zpid'] },
    options: { cellFormat: 'RAW', handlingExtraData: 'error' },
  });
  triggers(settings);
  connect(settings, search);
  connect(search, read);
  connect(read, compare);
  connect(compare, alerts, snapshots);
  connect(alerts, append, slack);
  connect(snapshots, upsert);
  write('zillow-deal-price-drop-alert-slack-sheets', workflow);
}

{
  const { js, http, actor, connect, triggers, workflow } =
    builder('Airbnb and Booking.com Comp Prices to Notion', '8acdde7a-5541-40ac-b102-', 900);
  const settings = js('Stay Settings', 'stay-settings', 1, 0);
  const airbnb = actor('Search Airbnb', 'airbnb-scraper', '={{ $json.airbnbInput }}', 2, 0);
  const booking = actor('Search Booking.com', 'booking-hotel-prices',
    "={{ $('Stay Settings').first().json.bookingInput }}", 3, 0);
  const rates = js('Normalize Quotes', 'normalize-quotes', 4, 0);
  const notion = {
    sendHeaders: true,
    headerParameters: { parameters: [{ name: 'Notion-Version', value: '2025-09-03' }] },
    options: { timeout: 20000, batching: { batch: { batchSize: 1, batchInterval: 400 } } },
  };
  const query = http('Find Notion Row', 5, 0, {
    ...notion, method: 'POST',
    url: "=https://api.notion.com/v1/data_sources/{{ $('Stay Settings').first().json.notionDataSourceId }}/query",
    jsonBody: "={{ { page_size: 2, filter: { property: 'Key', rich_text: { equals: $json.key } } } }}",
  });
  const prepare = js('Prepare Notion Upsert', 'prepare-notion-upsert', 6, 0);
  const save = http('Create or Update Notion Row', 7, 0, {
    ...notion, method: '={{ $json.method }}', url: '={{ $json.url }}', jsonBody: '={{ $json.body }}',
  });
  triggers(settings);
  connect(settings, airbnb);
  connect(airbnb, booking);
  connect(booking, rates);
  connect(rates, query);
  connect(query, prepare);
  connect(prepare, save);
  write('str-comp-pricing-tracker-notion', workflow);
}
