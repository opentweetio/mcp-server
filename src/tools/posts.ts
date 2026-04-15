import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export function registerPostTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_create_tweet',
    'Create a tweet. Can save as draft, schedule for a specific time, or publish immediately to X.',
    {
      text: z.string().max(25000).describe('Tweet text content (max 280 characters for free X accounts, up to 25,000 for Premium+)'),
      category: z.string().optional().describe('Category/topic tag (e.g. "Tech", "Marketing"). Defaults to "General"'),
      scheduled_date: z.string().optional().describe('ISO 8601 date-time to schedule the tweet (e.g. "2026-03-15T09:00:00Z"). Omit to save as draft.'),
      publish_now: z.boolean().optional().describe('Set to true to publish immediately to X instead of saving as draft'),
      media_urls: z.array(z.string()).optional().describe('Array of media URLs (upload first with opentweet_upload_media)'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users). Omit to use primary account.'),
      auto_retweet: z.boolean().optional().describe('Enable auto-retweet after posting. The tweet will be retweeted automatically after the specified offset.'),
      auto_retweet_offset_minutes: z.number().int().optional().describe('Minutes to wait before auto-retweeting (e.g. 60, 120, 240, 480, 1440). Defaults to 60.'),
    },
    { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ text, category, scheduled_date, publish_now, media_urls, x_account_id, auto_retweet, auto_retweet_offset_minutes }) => {
      try {
        const result = await client.createPost({
          text,
          category,
          scheduled_date,
          publish_now,
          media_urls,
          x_account_id,
          auto_retweet_enabled: auto_retweet,
          auto_retweet_offset_minutes: auto_retweet ? (auto_retweet_offset_minutes || 60) : undefined,
        });
        const post = result.posts[0];
        let statusLine = post.status === 'posted'
          ? `Published to X`
          : post.status === 'scheduled'
            ? `Scheduled for ${post.scheduled_date}`
            : 'Saved as draft';
        let lines = `Tweet created successfully.\n\nStatus: ${statusLine}\nID: ${post.id}\nText: ${post.text}\nCategory: ${post.category}`;
        if (post.url) lines += `\nURL: ${post.url}`;
        if (post.x_post_id) lines += `\nX Post ID: ${post.x_post_id}`;
        return {
          content: [{
            type: 'text' as const,
            text: lines,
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
    'opentweet_create_thread',
    'Create a Twitter/X thread (multiple connected tweets posted as a chain).',
    {
      tweets: z.array(z.string().max(25000)).min(2).max(25).describe('Array of tweet texts in order (max 280 chars per tweet for free X accounts, up to 25,000 for Premium+)'),
      category: z.string().optional().describe('Category/topic tag'),
      scheduled_date: z.string().optional().describe('ISO 8601 date-time to schedule. Omit to save as draft.'),
      publish_now: z.boolean().optional().describe('Set to true to publish immediately'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users). Omit to use primary account.'),
      auto_retweet: z.boolean().optional().describe('Enable auto-retweet after posting'),
      auto_retweet_offset_minutes: z.number().int().optional().describe('Minutes to wait before auto-retweeting (e.g. 60, 120, 240). Defaults to 60.'),
    },
    { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ tweets, category, scheduled_date, publish_now, x_account_id, auto_retweet, auto_retweet_offset_minutes }) => {
      try {
        const result = await client.createPost({
          text: tweets[0],
          is_thread: true,
          thread_tweets: tweets.slice(1),
          category,
          scheduled_date,
          publish_now,
          x_account_id,
          auto_retweet_enabled: auto_retweet,
          auto_retweet_offset_minutes: auto_retweet ? (auto_retweet_offset_minutes || 60) : undefined,
        });
        const post = result.posts[0];
        let statusLine = post.status === 'posted'
          ? 'Published to X'
          : post.status === 'scheduled'
            ? `Scheduled for ${post.scheduled_date}`
            : 'Saved as draft';
        let lines = `Thread created (${tweets.length} tweets).\n\nStatus: ${statusLine}\nID: ${post.id}\nFirst tweet: ${tweets[0]}`;
        if (post.url) lines += `\nURL: ${post.url}`;
        return {
          content: [{
            type: 'text' as const,
            text: lines,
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
    'opentweet_list_tweets',
    'List your tweets with optional filtering by status. Returns paginated results.',
    {
      status: z.enum(['scheduled', 'posted', 'draft', 'failed']).optional().describe('Filter by status: "scheduled" (upcoming), "posted" (published), "draft" (unscheduled), "failed" (errors)'),
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (default 20, max 100)'),
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true },
    async ({ status, page, limit, x_account_id }) => {
      try {
        const result = await client.listPosts({ status, page, limit, x_account_id });
        if (result.posts.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: status
                ? `No ${status} tweets found.`
                : 'No tweets found.',
            }],
          };
        }

        const lines = result.posts.map((p, i) => {
          const num = ((result.pagination.page - 1) * result.pagination.limit) + i + 1;
          const statusLabel = p.status === 'scheduled'
            ? `SCHEDULED ${p.scheduled_date}`
            : p.status.toUpperCase();
          const preview = p.text.length > 100 ? p.text.slice(0, 100) + '...' : p.text;
          let line = `${num}. [${statusLabel}] (${p.id})\n   ${preview}`;
          if (p.url) line += `\n   URL: ${p.url}`;
          return line;
        });

        const { pagination: pg } = result;
        return {
          content: [{
            type: 'text' as const,
            text: `Tweets (page ${pg.page}/${pg.pages}, ${pg.total} total):\n\n${lines.join('\n\n')}`,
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
    'opentweet_get_tweet',
    'Get full details of a specific tweet by its ID.',
    {
      id: z.string().describe('The tweet/post ID'),
    },
    { readOnlyHint: true },
    async ({ id }) => {
      try {
        const post = await client.getPost(id);
        let statusLabel = post.status === 'posted'
          ? `Posted on ${post.posted_date}`
          : post.status === 'failed'
            ? `Failed: ${post.failed_reason}`
            : post.status === 'scheduled'
              ? `Scheduled for ${post.scheduled_date}`
              : 'Draft';

        let text = `Tweet Details:\n\nID: ${post.id}\nStatus: ${statusLabel}\nCategory: ${post.category}\nText: ${post.text}`;
        if (post.is_thread && post.thread_tweets) {
          text += `\n\nThread (${post.thread_tweets.length + 1} tweets):\n1. ${post.text}`;
          post.thread_tweets.forEach((t, i) => {
            text += `\n${i + 2}. ${t}`;
          });
        }
        if (post.url) text += `\nURL: ${post.url}`;
        if (post.x_post_id) text += `\nX Post ID: ${post.x_post_id}`;
        if (post.media_urls?.length) text += `\nMedia: ${post.media_urls.join(', ')}`;

        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_update_tweet',
    'Update an existing tweet. Can change text, category, schedule, or media. Cannot edit already-posted tweets.',
    {
      id: z.string().describe('The tweet/post ID to update'),
      text: z.string().max(25000).optional().describe('New tweet text (max 280 chars for free X accounts, up to 25,000 for Premium+)'),
      category: z.string().optional().describe('New category'),
      scheduled_date: z.string().nullable().optional().describe('New schedule date (ISO 8601), or null to unschedule'),
      media_urls: z.array(z.string()).optional().describe('New media URLs (replaces existing)'),
      is_thread: z.boolean().optional().describe('Convert to/from thread'),
      thread_tweets: z.array(z.string().max(25000)).optional().describe('Updated thread tweets (excluding the first tweet which is the main text)'),
      thread_media: z.array(z.array(z.string())).optional().describe('Media URLs per thread tweet (array of arrays)'),
      community_id: z.string().nullable().optional().describe('X Community ID to post to, or null to remove'),
      share_with_followers: z.boolean().optional().describe('Share community post with followers too'),
    },
    { destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ id, text, category, scheduled_date, media_urls, is_thread, thread_tweets, thread_media, community_id, share_with_followers }) => {
      try {
        const updated = await client.updatePost(id, {
          text,
          category,
          scheduled_date,
          media_urls,
          is_thread,
          thread_tweets,
          thread_media,
          community_id: community_id ?? undefined,
          share_with_followers,
        });
        let lines = `Tweet updated.\n\nID: ${updated.id}\nStatus: ${updated.status}\nText: ${updated.text}\nCategory: ${updated.category}\nScheduled: ${updated.scheduled_date || 'Not scheduled (draft)'}`;
        if (updated.url) lines += `\nURL: ${updated.url}`;
        return {
          content: [{
            type: 'text' as const,
            text: lines,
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
    'opentweet_delete_tweet',
    'Permanently delete a tweet. This cannot be undone. If the tweet was published to X, it will also be deleted from X by default.',
    {
      id: z.string().describe('The tweet/post ID to delete'),
      delete_from_x: z.boolean().optional().default(true).describe('Whether to also delete the tweet from X/Twitter if it was published. Defaults to true.'),
    },
    { destructiveHint: true, idempotentHint: true },
    async ({ id, delete_from_x }) => {
      try {
        const result = await client.deletePost(id, delete_from_x);
        let text = `Tweet ${id} deleted successfully.`;
        if (result.x_deleted) {
          text += ' Also deleted from X/Twitter.';
        } else if (result.x_delete_error) {
          text += ` Warning: failed to delete from X/Twitter: ${result.x_delete_error}`;
        }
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
}
