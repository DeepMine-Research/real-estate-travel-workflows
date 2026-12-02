
const pagesUrl = 'https://api.notion.com/v1/pages';
const sourceId = $('Stay Settings').first().json.notionDataSourceId;
return $input.all().map(({ json }, index) => {
  const quote = $('Normalize Quotes').itemMatching(index).json;
  if (!Array.isArray(json.results)) throw new Error('Notion did not return a results array.');
  if (json.results.length > 1 || json.has_more) {
    throw new Error('More than one Notion row has key ' + quote.key + '. Remove the duplicate before retrying.');
  }
  if (json.results.length) {
    const id = json.results[0]?.id;
    if (typeof id !== 'string' || !/^[a-f0-9-]{32,36}$/i.test(id)) throw new Error('Notion returned an invalid page ID.');
    return { json: { method: 'PATCH', url: pagesUrl + '/' + id, body: { properties: quote.properties } },
      pairedItem: { item: index } };
  }
  return { json: { method: 'POST', url: pagesUrl, body: {
    parent: { type: 'data_source_id', data_source_id: sourceId },
    properties: quote.properties,
  } }, pairedItem: { item: index } };
});
