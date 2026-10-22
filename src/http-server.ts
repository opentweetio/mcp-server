import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { OpenTweetClient } from './api-client.js';
import { registerPostTools } from './tools/posts.js';
import { registerSchedulingTools } from './tools/scheduling.js';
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
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';

const PORT = parseInt(process.env.MCP_HTTP_PORT || '3002', 10);
const BASE_URL = process.env.OPENTWEET_BASE_URL || 'https://opentweet.io';
// Public-facing site URL for browser-facing redirects. Distinct from BASE_URL,
// which in production is the internal Docker API address (http://app:3000).
const SITE_URL = process.env.PUBLIC_SITE_URL || 'https://opentweet.io';

function createServer(apiKey: string, baseUrl: string): McpServer {
  const client = new OpenTweetClient({ apiKey, baseUrl });
  const server = new McpServer({ name: 'opentweet', version: '1.7.0' });

  registerPostTools(server, client);
  registerSchedulingTools(server, client);
  registerAnalyticsTools(server, client);
  registerAccountTools(server, client);
  registerMediaTools(server, client);
  registerEvergreenTools(server, client);
  registerArticleTools(server, client);
  registerInspirationTools(server, client);
  registerBestTimeTools(server, client);
  registerTopPostsTools(server, client);
  registerContentGapTools(server, client);
  registerProfileAnalyticsTools(server, client);
  registerDmCampaignTools(server, client);
  registerCsvImportTools(server, client, { localFiles: false });
  registerResources(server, client);
  registerPrompts(server);

  return server;
}

const app = express();

// CORS — allow all origins for ChatGPT and other remote clients
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate');
  next();
});

// Handle CORS preflight
app.options('*', (_req, res) => {
  res.status(204).end();
});

// Parse JSON bodies for MCP requests
app.use('/mcp', express.json());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// OAuth discovery. The authorization server is the web app (opentweet.io); the
// access tokens it issues are ordinary ot_ API keys, so /mcp needs no changes to
// validate them. Clients without a key follow the 401 challenge below to sign in.
const MCP_PUBLIC_URL = process.env.MCP_PUBLIC_URL || 'https://mcp.opentweet.io';
const RESOURCE_METADATA_URL = `${MCP_PUBLIC_URL}/.well-known/oauth-protected-resource`;

const protectedResourceMetadata = {
  resource: `${MCP_PUBLIC_URL}/mcp`,
  authorization_servers: [SITE_URL],
  scopes_supported: ['mcp'],
  bearer_methods_supported: ['header'],
  resource_name: 'OpenTweet',
  resource_documentation: `${SITE_URL}/twitter-mcp-server`,
};

app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (_req, res) => {
  res.json(protectedResourceMetadata);
});

// Older MCP clients (2025-03-26 spec) look for authorization server metadata on
// the MCP host itself. Point them at the web app's endpoints.
app.get('/.well-known/oauth-authorization-server', (_req, res) => {
  res.json({
    issuer: SITE_URL,
    authorization_endpoint: `${SITE_URL}/oauth/authorize`,
    token_endpoint: `${SITE_URL}/api/oauth/token`,
    registration_endpoint: `${SITE_URL}/api/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['mcp'],
  });
});

function unauthorized(res: express.Response, message: string) {
  res.setHeader(
    'WWW-Authenticate',
    `Bearer resource_metadata="${RESOURCE_METADATA_URL}", scope="mcp"`
  );
  res.status(401).json({ error: message });
}

// Clients on a newer MCP spec than our SDK send an MCP-Protocol-Version the SDK
// rejects with a 400. The server is stateless and uses no newer-spec features,
// so treat unknown versions as the latest one we support. The SDK reads
// rawHeaders (via @hono/node-server), so that is what has to be rewritten.
function normalizeProtocolVersion(req: express.Request) {
  const raw = req.rawHeaders;
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i].toLowerCase() !== 'mcp-protocol-version') continue;
    if (SUPPORTED_PROTOCOL_VERSIONS.includes(raw[i + 1])) return;
    console.warn(`MCP: mapping unsupported protocol version ${raw[i + 1]} to ${LATEST_PROTOCOL_VERSION}`);
    raw[i + 1] = LATEST_PROTOCOL_VERSION;
    req.headers['mcp-protocol-version'] = LATEST_PROTOCOL_VERSION;
  }
}

// MCP endpoint — POST handles JSON-RPC requests (stateless mode)
app.post('/mcp', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    unauthorized(res, 'Missing or invalid Authorization header. Sign in with OAuth or use: Bearer ot_xxx');
    return;
  }

  const apiKey = authHeader.slice(7);
  if (!apiKey || !apiKey.startsWith('ot_')) {
    unauthorized(res, 'Invalid API key. Keys must start with ot_');
    return;
  }

  const server = createServer(apiKey, BASE_URL);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  transport.onerror = (err) => console.error(`MCP transport error: ${err.message}`);
  normalizeProtocolVersion(req);

  res.on('close', () => {
    transport.close();
    server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// GET on /mcp: real browsers and crawlers (which explicitly prefer text/html)
// are sent to the marketing page so the endpoint stops surfacing a raw JSON 405
// in search results. MCP clients (Accept: application/json, text/event-stream)
// and generic */* callers still get the protocol-correct 405 — POST is unchanged.
app.get('/mcp', (req, res) => {
  if (req.accepts(['application/json', 'text/html']) === 'text/html') {
    res.redirect(301, `${SITE_URL}/twitter-mcp-server`);
    return;
  }
  res.status(405).json({ error: 'Method not allowed. Use POST for MCP requests (stateless mode).' });
});

app.delete('/mcp', (_req, res) => {
  res.status(405).json({ error: 'Method not allowed. Use POST for MCP requests (stateless mode).' });
});

app.listen(PORT, () => {
  console.log(`OpenTweet MCP HTTP server listening on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
});
