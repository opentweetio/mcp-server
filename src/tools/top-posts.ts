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
    "Rank and filter your own X posts by real metrics: most liked, most viewed, posts over N likes, a date range, or your latest posts above a threshold (sort 'recent' + min_likes). Includes posts made directly on X, not only via OpenTweet. Metrics refresh from X automatically.",
    {
      sort: z.enum(['engagement', 'rate', 'likes', 'retweets', 'replies', 'impressions', 'bookmarks', 'recent']).optional().describe("Sort field (default: engagement). 'recent' = newest first."),
      min_likes: z.number().int().min(0).optional().describe('Only posts with at least this many likes'),
      since: z.string().optional().describe('Only posts on or after this date (YYYY-MM-DD)'),
      until: z.string().optional().describe('Only posts on or before this date (YYYY-MM-DD)'),
      days: z.number().int().min(0).max(3650).optional().describe('Restrict to last N days (0 or omit = all time)'),
      limit: z.number().int().min(1).max(50).optional().describe('Number of posts to return (default 10, max 50)'),
      min_impressions: z.number().int().min(0).optional().describe('Filter out posts below this impression count'),
      x_account_id: z.string().optional().describe('Filter by X account ID (multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ sort, days, limit, min_impressions, min_likes, since, until, x_account_id }) => {
      try {
        const data = (await client.getTopPosts({
          sort,
          days,
          limit: limit ?? 10,
          min_impressions,
          min_likes,
          since,
          until,
          x_account_id,
        })) as unknown as TopPostsResponse;

        if (!data.posts || data.posts.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No posts match these filters, or none have been published on this account yet.' }] };
        }

        let text = `Top ${data.posts.length} posts by ${sort || 'engagement'}${days ? ` (last ${days} days)` : since || until ? ` (${since || '...'} to ${until || 'now'})` : ' (all time)'}${min_likes ? `, ${min_likes}+ likes` : ''}\n`;
        text += `Avg engagement: ${data.averages.engagement} | Avg rate: ${Number(data.averages.engagement_rate).toFixed(2)}% | ${data.total_count} posts analyzed\n\n`;

        data.posts.forEach((p: TopPost, i: number) => {
          const preview = (p.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
          text += `${i + 1}. ${preview}${p.text && p.text.length > 140 ? '…' : ''}\n`;
          text += `   ${p.likes} likes · ${p.retweets} RT · ${p.replies} replies · ${p.impressions} impr · ${Number(p.engagement_rate).toFixed(2)}% rate`;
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
