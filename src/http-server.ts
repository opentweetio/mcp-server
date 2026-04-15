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
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';

const PORT = parseInt(process.env.MCP_HTTP_PORT || '3002', 10);
const BASE_URL = process.env.OPENTWEET_BASE_URL || 'https://opentweet.io';

function createServer(apiKey: string, baseUrl: string): McpServer {
  const client = new OpenTweetClient({ apiKey, baseUrl });
  const server = new McpServer({ name: 'opentweet', version: '1.0.0' });

  registerPostTools(server, client);
  registerSchedulingTools(server, client);
  registerAnalyticsTools(server, client);
  registerAccountTools(server, client);
  registerMediaTools(server, client);
  registerEvergreenTools(server, client);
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

// GET and DELETE on /mcp return 405 in stateless mode
app.get('/mcp', (_req, res) => {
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
