import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export function registerInspirationTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_search_inspiration',
    'Search X/Twitter for high-performing tweets to find content inspiration. Returns tweets with engagement metrics. Use filters to narrow results.',
    {
      query: z.string().describe('Search query (e.g. "SaaS marketing", "from:naval", "#startup")'),
      max_results: z.number().int().min(10).max(100).optional().describe('Number of results (10-100, default 20)'),
      sort_order: z.enum(['relevancy', 'recency']).optional().describe('Sort by relevancy (default) or recency'),
      lang: z.string().optional().describe('Language filter (e.g. "en", "es", "fr")'),
      has_media: z.boolean().optional().describe('Only return tweets with media attachments'),
      min_likes: z.number().int().min(0).optional().describe('Minimum number of likes (client-side filter)'),
      min_retweets: z.number().int().min(0).optional().describe('Minimum number of retweets (client-side filter)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    async ({ query, max_results, sort_order, lang, has_media, min_likes, min_retweets }) => {
      try {
        const params = new URLSearchParams({ q: query });
        if (max_results) params.set('max_results', String(max_results));
        if (sort_order) params.set('sort_order', sort_order);
        if (lang) params.set('lang', lang);
        if (has_media) params.set('has_media', 'true');
        if (min_likes) params.set('min_likes', String(min_likes));
        if (min_retweets) params.set('min_retweets', String(min_retweets));

        const data = await client.searchInspiration(params.toString()) as {
          data: Array<{
            id: string;
            text: string;
            author_username: string;
            author_name: string;
            author_followers_count: number;
            public_metrics: {
              like_count: number;
              retweet_count: number;
              reply_count: number;
              impression_count: number;
              bookmark_count: number;
            };
            created_at: string;
          }>;
          meta: { result_count: number };
          cached: boolean;
          usage: { searches_used: number; searches_remaining: number; daily_limit: number };
        };

        const tweets = data.data || [];

        if (tweets.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: 'No tweets found matching your query. Try different keywords or broaden your filters.',
            }],
          };
        }

        let text = `Found ${tweets.length} tweet(s)${data.cached ? ' (cached)' : ''}\n`;
        text += `Searches used: ${data.usage.searches_used}/${data.usage.daily_limit}\n\n`;

        tweets.forEach((tweet, i) => {
          const m = tweet.public_metrics;
          text += `${i + 1}. @${tweet.author_username} (${tweet.author_name})`;
          if (tweet.author_followers_count > 0) {
            text += ` — ${formatCount(tweet.author_followers_count)} followers`;
          }
          text += `\n`;
          text += `   "${tweet.text}"\n`;
          text += `   ❤️ ${formatCount(m.like_count)} · 🔁 ${formatCount(m.retweet_count)} · 💬 ${formatCount(m.reply_count)}`;
          if (m.impression_count > 0) text += ` · 👁 ${formatCount(m.impression_count)}`;
          if (m.bookmark_count > 0) text += ` · 🔖 ${formatCount(m.bookmark_count)}`;
          text += `\n   🔗 https://x.com/i/status/${tweet.id}\n\n`;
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

  server.tool(
    'opentweet_repurpose_tweet',
    'Repurpose an existing tweet with AI, transforming it into your own voice. Saves the result as a draft by default.',
    {
      tweet_text: z.string().describe('The original tweet text to repurpose'),
      tweet_author: z.string().optional().describe('Original tweet author (e.g. "@naval")'),
      instructions: z.string().optional().describe('Additional instructions for the AI (e.g. "make it more technical")'),
      tone: z.string().optional().describe('Desired tone (e.g. "professional", "casual", "witty", "bold")'),
      save_as_draft: z.boolean().optional().describe('Save repurposed tweet as a draft (default: true)'),
      x_account_id: z.string().optional().describe('X account ID for multi-account users'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async ({ tweet_text, tweet_author, instructions, tone, save_as_draft, x_account_id }) => {
      try {
        const data = await client.repurposeInspiration({
          tweet_text,
          tweet_author,
          instructions,
          tone,
          save_as_draft: save_as_draft ?? true,
          x_account_id,
        }) as {
          success: boolean;
          repurposed: { text: string; category: string; key_topics: string[] };
          draft?: { id: string; text: string; status: string };
          usage: { ai_generations_used: number; ai_generations_remaining: number; daily_limit: number };
        };

        let text = `Repurposed tweet:\n\n"${data.repurposed.text}"\n\n`;
        text += `Category: ${data.repurposed.category}\n`;
        if (data.repurposed.key_topics.length > 0) {
          text += `Topics: ${data.repurposed.key_topics.join(', ')}\n`;
        }
        if (data.draft) {
          text += `\nSaved as draft (ID: ${data.draft.id})\n`;
        }
        text += `\nAI generations: ${data.usage.ai_generations_used}/${data.usage.daily_limit}`;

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

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
