import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export function registerAnalyticsTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_analytics',
    'Get your posting analytics including stats, streaks, trends, category breakdown, and recent activity. Use type parameter to get specific analytics.',
    {
      type: z.enum(['overview', 'tweets', 'best_times']).optional()
        .describe('Type of analytics: "overview" (default, posting stats + streaks + trends), "tweets" (per-tweet engagement, requires Advanced plan), "best_times" (optimal posting hours/days)'),
      period: z.string().optional().describe('Time period for tweet analytics (e.g. "7d", "30d", "90d"). Only for type="tweets".'),
      sort_by: z.string().optional().describe('Sort tweet analytics by metric (e.g. "impressions", "engagement_rate"). Only for type="tweets".'),
      x_account_id: z.string().optional().describe('Filter analytics by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true },
    async ({ type = 'overview', period, sort_by, x_account_id }) => {
      try {
        if (type === 'overview') {
          const data = await client.getAnalyticsOverview(x_account_id);
          const { stats: s, streaks: st, trends: t, categories } = data;

          let text = `📊 Posting Analytics Overview\n\n`;
          text += `Stats:\n`;
          text += `  Posts created: ${s.total_posts_created}\n`;
          text += `  Posts published: ${s.total_posts_published}\n`;
          text += `  Posts scheduled: ${s.total_posts_scheduled}\n`;
          text += `  Publishing rate: ${s.publishing_rate}%\n`;
          text += `  Active days: ${s.total_active_days}\n`;
          text += `  Avg posts/week: ${s.avg_posts_per_week}\n`;
          text += `  Most active day: ${s.most_active_day}\n`;
          text += `  Most active hour: ${s.most_active_hour}:00\n`;
          text += `  Threads created: ${s.total_threads_created}\n`;
          text += `  Media posts: ${s.total_media_posts}\n\n`;
          text += `Streaks:\n`;
          text += `  Current streak: ${st.current} days\n`;
          text += `  Longest streak: ${st.longest} days\n`;
          text += `  Last posted: ${st.last_posted_date || 'Never'}\n\n`;
          text += `Trends:\n`;
          text += `  This week: ${t.this_week} posts (last week: ${t.last_week})\n`;
          text += `  This month: ${t.this_month} posts (last month: ${t.last_month})\n`;
          if (t.best_month) text += `  Best month: ${t.best_month.month} (${t.best_month.count} posts)\n`;
          text += `\nTop categories:\n`;
          categories.slice(0, 5).forEach(c => {
            text += `  ${c.name}: ${c.count} posts (${c.percentage}%)\n`;
          });
          text += `\nLast 7 days activity: [${data.recent_activity.last_7_days.join(', ')}]`;

          return { content: [{ type: 'text' as const, text }] };
        }

        if (type === 'tweets') {
          const data = await client.getTweetAnalytics({ period, sort_by, x_account_id });
          return {
            content: [{
              type: 'text' as const,
              text: `Tweet Engagement Analytics:\n\n${JSON.stringify(data, null, 2)}`,
            }],
          };
        }

        if (type === 'best_times') {
          const data = await client.getBestTimes();
          return {
            content: [{
              type: 'text' as const,
              text: `Best Posting Times:\n\n${JSON.stringify(data, null, 2)}`,
            }],
          };
        }

        return {
          content: [{ type: 'text' as const, text: 'Unknown analytics type.' }],
          isError: true,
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
