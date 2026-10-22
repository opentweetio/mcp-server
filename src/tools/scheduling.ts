import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';
import { formatResults } from './platform-format.js';

export function registerSchedulingTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_publish_tweet',
    'Publish an existing draft or scheduled tweet immediately. Requires an active subscription and a connected account. ' +
    'The post goes to the networks it was created with, or to whatever the account auto cross-post setting resolves to when it was created without any. ' +
    'The per-network outcome comes back in the response.',
    {
      id: z.string().describe('The tweet/post ID to publish now'),
    },
    { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ id }) => {
      try {
        const result = await client.publishPost(id);
        let text = `Tweet published.\n\nID: ${result.id}\nStatus: ${result.status}\nText: ${result.text}`;
        if (result.x_post_id) text += `\nX Post ID: ${result.x_post_id}`;
        if (result.url) text += `\nURL: ${result.url}`;
        text += formatResults(result.results);
        return {
          content: [{ type: 'text' as const, text }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_schedule_tweet',
    'Schedule an existing draft tweet for a specific date and time. The post must be a draft (not already posted or an evergreen source).',
    {
      id: z.string().describe('The tweet/post ID to schedule'),
      scheduled_date: z.string().describe('ISO 8601 date-time to schedule (e.g. "2026-03-15T09:00:00Z"). Must be in the future.'),
    },
    { destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ id, scheduled_date }) => {
      try {
        const result = await client.schedulePost(id, scheduled_date);
        return {
          content: [{
            type: 'text' as const,
            text: `Tweet scheduled successfully.\n\nID: ${result.id}\nScheduled for: ${result.scheduled_date}\nText: ${result.text}`,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_batch_schedule',
    'Schedule multiple tweets at once. Each tweet must already exist as a draft. Provide an array of post IDs with their scheduled dates.',
    {
      schedules: z.array(z.object({
        post_id: z.string().describe('The tweet/post ID'),
        scheduled_date: z.string().describe('ISO 8601 date-time (e.g. "2026-03-15T09:00:00Z")'),
      })).min(1).max(50).describe('Array of {post_id, scheduled_date} pairs (max 50)'),
      community_id: z.string().optional().describe('Optional X Community ID to post to'),
      share_with_followers: z.boolean().optional().describe('Share community posts with followers too'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users)'),
    },
    { destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ schedules, community_id, share_with_followers, x_account_id }) => {
      try {
        const result = await client.batchSchedule(schedules, community_id, share_with_followers, x_account_id);

        let text = `${result.message}\n\nScheduled:`;
        result.scheduled.forEach(p => {
          text += `\n- ${p.id}: "${p.text.slice(0, 60)}${p.text.length > 60 ? '...' : ''}" → ${p.scheduled_date}`;
        });

        if (result.errors?.length) {
          text += `\n\nErrors:`;
          result.errors.forEach(e => {
            text += `\n- ${e.post_id}: ${e.error}`;
          });
        }

        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );
}
