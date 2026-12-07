#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { OpenTweetClient } from './api-client.js';
import { registerPostTools } from './tools/posts.js';
import { registerSchedulingTools } from './tools/scheduling.js';
import { registerLinkRuleTools } from './tools/link-rule.js';
import { registerAnalyticsTools } from './tools/analytics.js';
import { registerAccountTools } from './tools/account.js';
import { registerMediaTools } from './tools/media.js';
import { registerEvergreenTools } from './tools/evergreen.js';
import { registerArticleTools } from './tools/articles.js';
import { registerInspirationTools } from './tools/inspiration.js';
import { registerBestTimeTools } from './tools/best-time.js';
import { registerTopPostsTools } from './tools/top-posts.js';
import { registerContentGapTools } from './tools/content-gap.js';
import { registerProfileAnalyticsTools } from './tools/profile-analytics.js';
import { registerDmCampaignTools } from './tools/dm-campaigns.js';
import { registerCsvImportTools } from './tools/csv-import.js';
import { registerPdfImportTools } from './tools/pdf-import.js';
import { registerTeamTools } from './tools/team.js';
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';
import { runInstaller } from './installer.js';
import { finalizeTools } from './tool-titles.js';

// Handle --install flag
if (process.argv.includes('--install')) {
  const keyIndex = process.argv.indexOf('--api-key');
  const apiKey = keyIndex !== -1 ? process.argv[keyIndex + 1] : undefined;

  if (!apiKey) {
    console.error('Error: --api-key is required with --install.');
    console.error('');
    console.error('Usage:');
    console.error('  npx -y @opentweet/mcp-server --install --api-key ot_your_key_here');
    console.error('');
    console.error('Get your API key from: https://opentweet.io/developer');
    process.exit(1);
  }

  if (!apiKey.startsWith('ot_')) {
    console.warn('Warning: API key does not start with "ot_". Proceeding anyway.');
  }

  runInstaller(apiKey);
  process.exit(0);
}

const API_KEY = process.env.OPENTWEET_API_KEY;
const BASE_URL = process.env.OPENTWEET_BASE_URL || 'https://opentweet.io';

if (!API_KEY) {
  console.error('Error: OPENTWEET_API_KEY environment variable is required.');
  console.error('');
  console.error('Get your API key from: https://opentweet.io/developer');
  console.error('');
  console.error('If using the Claude Desktop Extension, configure your API key in the extension settings.');
  console.error('Otherwise, set it in your MCP client config:');
  console.error('  "env": { "OPENTWEET_API_KEY": "ot_your_key_here" }');
  process.exit(1);
}

const client = new OpenTweetClient({
  apiKey: API_KEY,
  baseUrl: BASE_URL,
});

const server = new McpServer({
  name: 'opentweet',
  version: '1.8.0',
});

// Register all tools
registerPostTools(server, client);
registerSchedulingTools(server, client);
registerLinkRuleTools(server, client);
registerAnalyticsTools(server, client);
registerAccountTools(server, client);
registerMediaTools(server, client, { localFiles: true });
registerEvergreenTools(server, client);
registerArticleTools(server, client);
registerInspirationTools(server, client);
registerBestTimeTools(server, client);
registerTopPostsTools(server, client);
registerContentGapTools(server, client);
registerProfileAnalyticsTools(server, client);
registerDmCampaignTools(server, client);
registerCsvImportTools(server, client, { localFiles: true });
registerPdfImportTools(server, client, { localFiles: true });
registerTeamTools(server, client);
finalizeTools(server);

// Register resources
registerResources(server, client);

// Register prompts
registerPrompts(server);

// Start server with stdio transport
const transport = new StdioServerTransport();
await server.connect(transport);
