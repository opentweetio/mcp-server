import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

interface TopPost {
  post_id: string;
  text: string;
  posted_at: string;
  likes: number;
  retweets: number;
  replies: number;
  bookmarks: number;
  impressions: number;
  engagement: number;
  engagement_rate: number;
  multiplier_vs_avg: number;
  tweet_url: string | null;
}

interface TopPostsResponse {
  total_count: number;
  averages: { engagement: number; engagement_rate: number; impressions: number };
  posts: TopPost[];
}

export function registerTopPostsTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_top_posts',
    "Get your top-performing tweets ranked by engagement (or other metric). Returns the user's actual best-performing posts with metrics, useful for repurposing or studying what works.",
    {
      sort: z.enum(['engagement', 'rate', 'likes', 'retweets', 'replies', 'impressions']).optional().describe('Sort field (default: engagement)'),
      days: z.number().int().min(0).max(3650).optional().describe('Restrict to last N days (0 or omit = all time)'),
      limit: z.number().int().min(1).max(50).optional().describe('Number of posts to return (default 10, max 50)'),
      min_impressions: z.number().int().min(0).optional().describe('Filter out posts below this impression count'),
      x_account_id: z.string().optional().describe('Filter by X account ID (multi-account users)'),
    },
    { readOnlyHint: true },
    async ({ sort, days, limit, min_impressions, x_account_id }) => {
      try {
        const data = (await client.getTopPosts({
          sort,
          days,
          limit: limit ?? 10,
          min_impressions,
          x_account_id,
        })) as unknown as TopPostsResponse;

        if (!data.posts || data.posts.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No tweet metrics available yet. Publish posts and let metrics sync first.' }] };
        }

        let text = `Top ${data.posts.length} posts by ${sort || 'engagement'}${days ? ` (last ${days} days)` : ' (all time)'}\n`;
        text += `Avg engagement: ${data.averages.engagement} | Avg rate: ${(data.averages.engagement_rate * 100).toFixed(2)}% | ${data.total_count} posts analyzed\n\n`;

        data.posts.forEach((p: TopPost, i: number) => {
          const preview = (p.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
          text += `${i + 1}. ${preview}${p.text && p.text.length > 140 ? '…' : ''}\n`;
          text += `   ${p.likes} likes · ${p.retweets} RT · ${p.replies} replies · ${p.impressions} impr · ${(p.engagement_rate * 100).toFixed(2)}% rate`;
          if (p.multiplier_vs_avg > 1) text += ` · ${p.multiplier_vs_avg}× avg`;
          text += `\n`;
          if (p.tweet_url) text += `   ${p.tweet_url}\n`;
          text += `\n`;
        });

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
