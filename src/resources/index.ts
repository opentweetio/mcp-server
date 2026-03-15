import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OpenTweetClient } from '../api-client.js';

export function registerResources(server: McpServer, client: OpenTweetClient) {
  server.resource(
    'account-status',
    'opentweet://account',
    {
      description: 'Your OpenTweet account status: subscription plan, daily limits, and post counts',
      mimeType: 'application/json',
    },
    async () => {
      const data = await client.getAccountStatus();
      return {
        contents: [{
          uri: 'opentweet://account',
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        }],
      };
    }
  );

  server.resource(
    'scheduled-tweets',
    'opentweet://posts/scheduled',
    {
      description: 'All your currently scheduled tweets (upcoming posts waiting to be published)',
      mimeType: 'application/json',
    },
    async () => {
      const data = await client.listPosts({ status: 'scheduled', limit: 100 });
      return {
        contents: [{
          uri: 'opentweet://posts/scheduled',
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        }],
      };
    }
  );

  server.resource(
    'draft-tweets',
    'opentweet://posts/drafts',
    {
      description: 'All your draft tweets (saved but not yet scheduled)',
      mimeType: 'application/json',
    },
    async () => {
      const data = await client.listPosts({ status: 'draft', limit: 100 });
      return {
        contents: [{
          uri: 'opentweet://posts/drafts',
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        }],
      };
    }
  );

  server.resource(
    'analytics-summary',
    'opentweet://analytics/summary',
    {
      description: 'Your posting analytics: stats, streaks, trends, and category breakdown',
      mimeType: 'application/json',
    },
    async () => {
      const data = await client.getAnalyticsOverview();
      return {
        contents: [{
          uri: 'opentweet://analytics/summary',
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        }],
      };
    }
  );
}
