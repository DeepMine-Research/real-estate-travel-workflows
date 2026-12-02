
const spreadsheetId = 'REPLACE_WITH_SPREADSHEET_ID';
const slackChannelId = 'REPLACE_WITH_SLACK_CHANNEL_ID';
if ([spreadsheetId, slackChannelId].some((value) => !value || value.startsWith('REPLACE_'))) {
  throw new Error('Set the spreadsheet and Slack channel IDs in Zillow Settings.');
}
return [{ json: { spreadsheetId, slackChannelId } }];
