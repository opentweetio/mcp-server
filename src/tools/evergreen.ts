import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export function registerEvergreenTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_evergreen_settings',
    'Get your evergreen queue settings and pool statistics. Shows whether the queue is enabled, posting frequency, cooldown, and pool size limits.',
    {
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ x_account_id }) => {
      try {
        const data = await client.getEvergreenSettings(x_account_id) as {
          settings: { enabled: boolean; posts_per_day: number; posting_times: string[]; default_cooldown_days: number; last_processed_at: string | null };
          pool: { total_posts: number; active_posts: number; paused_posts: number; total_published: number; pool_limit: number; can_add_more: boolean; daily_limit: number };
        };
        const { settings: s, pool: p } = data;

        let text = `Evergreen Queue Settings\n\n`;
        text += `Status: ${s.enabled ? 'Enabled' : 'Disabled'}\n`;
        text += `Posts per day: ${s.posts_per_day}\n`;
        text += `Posting times: ${s.posting_times.join(', ')}\n`;
        text += `Default cooldown: ${s.default_cooldown_days} days\n`;
        text += `Last processed: ${s.last_processed_at || 'Never'}\n`;
        text += `\nPool Stats:\n`;
        text += `  Total posts: ${p.total_posts} / ${p.pool_limit}\n`;
        text += `  Active: ${p.active_posts}\n`;
        text += `  Paused: ${p.paused_posts}\n`;
        text += `  Total published: ${p.total_published}\n`;
        text += `  Daily limit: ${p.daily_limit}\n`;
        text += `  Can add more: ${p.can_add_more ? 'Yes' : 'No (pool full)'}`;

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
    'opentweet_update_evergreen_settings',
    'Update evergreen queue settings. Control whether the queue is active, how many posts per day, posting times, and default cooldown period.',
    {
      enabled: z.boolean().optional().describe('Enable or disable the evergreen queue'),
      posts_per_day: z.number().int().min(1).max(10).optional().describe('Number of evergreen posts to publish per day (1-10, limited by plan)'),
      posting_times: z.array(z.string()).optional().describe('Array of posting times in "HH:mm" format (e.g. ["09:00", "17:00"])'),
      default_cooldown_days: z.number().int().min(1).max(90).optional().describe('Default days to wait before reposting (1-90)'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ enabled, posts_per_day, posting_times, default_cooldown_days }) => {
      try {
        const updates: Record<string, unknown> = {};
        if (enabled !== undefined) updates.enabled = enabled;
        if (posts_per_day !== undefined) updates.posts_per_day = posts_per_day;
        if (posting_times !== undefined) updates.posting_times = posting_times;
        if (default_cooldown_days !== undefined) updates.default_cooldown_days = default_cooldown_days;

        const data = await client.updateEvergreenSettings(updates as {
          enabled?: boolean;
          posts_per_day?: number;
          posting_times?: string[];
          default_cooldown_days?: number;
        }) as {
          settings: { enabled: boolean; posts_per_day: number; posting_times: string[]; default_cooldown_days: number };
          message: string;
        };

        const { settings: s } = data;
        let text = `Evergreen settings updated.\n\n`;
        text += `Enabled: ${s.enabled}\n`;
        text += `Posts per day: ${s.posts_per_day}\n`;
        text += `Posting times: ${s.posting_times.join(', ')}\n`;
        text += `Default cooldown: ${s.default_cooldown_days} days`;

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
    'opentweet_list_evergreen_posts',
    'List posts in your evergreen pool. Shows all source posts that will be automatically reposted on rotation.',
    {
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (default 20, max 100)'),
      paused: z.enum(['true', 'false']).optional().describe('Filter by paused status'),
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ page, limit, paused, x_account_id }) => {
      try {
        const data = await client.listEvergreenPosts({ page, limit, paused, x_account_id }) as {
          posts: Array<{
            id: string; text: string; category: string; cooldown_days: number | null;
            last_posted_at: string | null; times_posted: number; paused: boolean;
            is_thread: boolean; created_at: string;
          }>;
          pagination: { page: number; limit: number; total: number; pages: number };
        };

        if (data.posts.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: 'No evergreen posts found. Add posts to the pool with opentweet_add_to_evergreen.',
            }],
          };
        }

        const lines = data.posts.map((p, i) => {
          const num = ((data.pagination.page - 1) * data.pagination.limit) + i + 1;
          const preview = p.text.length > 100 ? p.text.slice(0, 100) + '...' : p.text;
          const status = p.paused ? 'PAUSED' : 'ACTIVE';
          let line = `${num}. [${status}] (${p.id})\n   ${preview}`;
          line += `\n   Category: ${p.category} | Posted ${p.times_posted}x | Cooldown: ${p.cooldown_days || 'default'}d`;
          if (p.last_posted_at) line += ` | Last: ${p.last_posted_at}`;
          return line;
        });

        const { pagination: pg } = data;
        return {
          content: [{
            type: 'text' as const,
            text: `Evergreen Pool (page ${pg.page}/${pg.pages}, ${pg.total} total):\n\n${lines.join('\n\n')}`,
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
    'opentweet_add_to_evergreen',
    'Add a post to the evergreen queue pool. Either add an existing post by ID or create a new evergreen post with text content.',
    {
      post_id: z.string().optional().describe('ID of an existing post to add to the evergreen pool'),
      text: z.string().max(280).optional().describe('Text for a new evergreen post (if not using post_id)'),
      category: z.string().optional().describe('Category for the new post (default: "General")'),
      cooldown_days: z.number().int().min(1).max(90).optional().describe('Custom cooldown days for this post (overrides default)'),
      is_thread: z.boolean().optional().describe('Whether this is a thread'),
      thread_tweets: z.array(z.string().max(280)).optional().describe('Thread tweets (if is_thread is true)'),
      media_urls: z.array(z.string()).optional().describe('Media URLs for the post'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users)'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    async ({ post_id, text, category, cooldown_days, is_thread, thread_tweets, media_urls, x_account_id }) => {
      try {
        const requestData: Record<string, unknown> = {};
        if (post_id) requestData.post_id = post_id;
        if (text) requestData.text = text;
        if (category) requestData.category = category;
        if (cooldown_days) requestData.cooldown_days = cooldown_days;
        if (is_thread) requestData.is_thread = is_thread;
        if (thread_tweets) requestData.thread_tweets = thread_tweets;
        if (media_urls) requestData.media_urls = media_urls;
        if (x_account_id) requestData.x_account_id = x_account_id;

        const data = await client.addEvergreenPost(requestData as {
          post_id?: string; text?: string; category?: string; cooldown_days?: number;
          is_thread?: boolean; thread_tweets?: string[]; media_urls?: string[]; x_account_id?: string;
        }) as {
          success: boolean;
          post: { id: string; text: string; category: string; cooldown_days: number | null; paused: boolean; times_posted: number };
          message: string;
        };

        const p = data.post;
        let lines = `${data.message}\n\nID: ${p.id}\nText: ${p.text}\nCategory: ${p.category}`;
        lines += `\nCooldown: ${p.cooldown_days || 'default'} days`;
        lines += `\nStatus: ${p.paused ? 'Paused' : 'Active'}`;

        return { content: [{ type: 'text' as const, text: lines }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_get_evergreen_post',
    'Get full details of a specific evergreen post including its recent publishing history.',
    {
      id: z.string().describe('The evergreen post ID'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ id }) => {
      try {
        const data = await client.getEvergreenPost(id) as {
          id: string; text: string; category: string; is_thread: boolean;
          thread_tweets?: string[]; media_urls?: string[];
          cooldown_days: number | null; last_posted_at: string | null;
          times_posted: number; paused: boolean; created_at: string;
          recent_posts?: Array<{ posted_date: string; x_post_id: string; url: string | null }>;
        };

        let text = `Evergreen Post Details\n\nID: ${data.id}\nText: ${data.text}\nCategory: ${data.category}`;
        if (data.is_thread && data.thread_tweets?.length) {
          text += `\n\nThread (${data.thread_tweets.length + 1} tweets):\n1. ${data.text}`;
          data.thread_tweets.forEach((t, i) => {
            text += `\n${i + 2}. ${t}`;
          });
        }
        text += `\n\nCooldown: ${data.cooldown_days || 'default'} days`;
        text += `\nStatus: ${data.paused ? 'Paused' : 'Active'}`;
        text += `\nTimes posted: ${data.times_posted}`;
        text += `\nLast posted: ${data.last_posted_at || 'Never'}`;
        text += `\nCreated: ${data.created_at}`;
        if (data.media_urls?.length) text += `\nMedia: ${data.media_urls.join(', ')}`;

        if (data.recent_posts?.length) {
          text += `\n\nRecent Publishing History:`;
          data.recent_posts.forEach((p, i) => {
            text += `\n  ${i + 1}. ${p.posted_date}`;
            if (p.url) text += ` — ${p.url}`;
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

  server.tool(
    'opentweet_update_evergreen_post',
    'Update an evergreen post\'s cooldown period or pause/unpause it.',
    {
      id: z.string().describe('The evergreen post ID'),
      cooldown_days: z.number().int().min(1).max(90).nullable().optional().describe('Custom cooldown days (1-90), or null to use the global default'),
      paused: z.boolean().optional().describe('Pause (true) or unpause (false) this post'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ id, cooldown_days, paused }) => {
      try {
        const updates: Record<string, unknown> = {};
        if (cooldown_days !== undefined) updates.cooldown_days = cooldown_days;
        if (paused !== undefined) updates.paused = paused;

        const data = await client.updateEvergreenPost(id, updates as {
          cooldown_days?: number | null; paused?: boolean;
        }) as {
          id: string; text: string; cooldown_days: number | null;
          times_posted: number; paused: boolean; message: string;
        };

        let text = `Evergreen post updated.\n\nID: ${data.id}\nText: ${data.text}`;
        text += `\nCooldown: ${data.cooldown_days || 'default'} days`;
        text += `\nStatus: ${data.paused ? 'Paused' : 'Active'}`;
        text += `\nTimes posted: ${data.times_posted}`;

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
    'opentweet_remove_from_evergreen',
    'Remove a post from the evergreen pool. The post is converted back to a regular draft, not deleted.',
    {
      id: z.string().describe('The evergreen post ID to remove from pool'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ id }) => {
      try {
        const result = await client.removeEvergreenPost(id);
        return {
          content: [{ type: 'text' as const, text: `${result.message}\nPost ID: ${result.id}` }],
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
    'opentweet_get_evergreen_history',
    'View the publishing history of evergreen posts. Shows clones that were automatically created and posted from the evergreen pool.',
    {
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (default 20, max 100)'),
      source_id: z.string().optional().describe('Filter by source evergreen post ID to see history for a specific post'),
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ page, limit, source_id, x_account_id }) => {
      try {
        const data = await client.getEvergreenHistory({ page, limit, source_id, x_account_id }) as {
          posts: Array<{
            id: string; status: string; source_id: string; text: string; category: string;
            scheduled_date: string | null; posted: boolean; posted_date: string | null;
            failed: boolean; failed_reason: string | null; x_post_id: string | null;
            url: string | null; created_at: string;
          }>;
          pagination: { page: number; limit: number; total: number; pages: number };
        };

        if (data.posts.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: source_id
                ? 'No publishing history found for this evergreen post.'
                : 'No evergreen publishing history found.',
            }],
          };
        }

        const lines = data.posts.map((p, i) => {
          const num = ((data.pagination.page - 1) * data.pagination.limit) + i + 1;
          const preview = p.text.length > 80 ? p.text.slice(0, 80) + '...' : p.text;
          const statusLabel = p.status === 'posted'
            ? `POSTED ${p.posted_date}`
            : p.status === 'failed'
              ? `FAILED: ${p.failed_reason}`
              : p.status === 'scheduled'
                ? `SCHEDULED ${p.scheduled_date}`
                : p.status.toUpperCase();
          let line = `${num}. [${statusLabel}] (${p.id})\n   ${preview}`;
          line += `\n   Source: ${p.source_id}`;
          if (p.url) line += `\n   URL: ${p.url}`;
          return line;
        });

        const { pagination: pg } = data;
        return {
          content: [{
            type: 'text' as const,
            text: `Evergreen History (page ${pg.page}/${pg.pages}, ${pg.total} total):\n\n${lines.join('\n\n')}`,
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
}
