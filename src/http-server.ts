import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { OpenTweetClient } from './api-client.js';
import { registerPostTools } from './tools/posts.js';
import { registerSchedulingTools } from './tools/scheduling.js';
import { registerAnalyticsTools } from './tools/analytics.js';
import { registerAccountTools } from './tools/account.js';
import { registerMediaTools } from './tools/media.js';
import { registerEvergreenTools } from './tools/evergreen.js';
import { registerInspirationTools } from './tools/inspiration.js';
import { registerBestTimeTools } from './tools/best-time.js';
import { registerTopPostsTools } from './tools/top-posts.js';
import { registerContentGapTools } from './tools/content-gap.js';
import { registerProfileAnalyticsTools } from './tools/profile-analytics.js';
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';

const PORT = parseInt(process.env.MCP_HTTP_PORT || '3002', 10);
const BASE_URL = process.env.OPENTWEET_BASE_URL || 'https://opentweet.io';
// Public-facing site URL for browser-facing redirects. Distinct from BASE_URL,
// which in production is the internal Docker API address (http://app:3000).
const SITE_URL = process.env.PUBLIC_SITE_URL || 'https://opentweet.io';

function createServer(apiKey: string, baseUrl: string): McpServer {
  const client = new OpenTweetClient({ apiKey, baseUrl });
  const server = new McpServer({ name: 'opentweet', version: '1.2.0' });

  registerPostTools(server, client);
  registerSchedulingTools(server, client);
  registerAnalyticsTools(server, client);
  registerAccountTools(server, client);
  registerMediaTools(server, client);
  registerEvergreenTools(server, client);
  registerInspirationTools(server, client);
  registerBestTimeTools(server, client);
  registerTopPostsTools(server, client);
  registerContentGapTools(server, client);
  registerProfileAnalyticsTools(server, client);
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
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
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

// MCP endpoint — POST handles JSON-RPC requests (stateless mode)
app.post('/mcp', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header. Use: Bearer ot_xxx' });
    return;
  }

  const apiKey = authHeader.slice(7);
  if (!apiKey || !apiKey.startsWith('ot_')) {
    res.status(401).json({ error: 'Invalid API key. Keys must start with ot_' });
    return;
  }

  const server = createServer(apiKey, BASE_URL);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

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
