import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export function registerAnalyticsTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_analytics',
    'Get your posting analytics including stats, streaks, trends, category breakdown, and recent activity. Use type parameter to get specific analytics.',
    {
      type: z.enum(['overview', 'tweets', 'best_times']).optional()
        .describe('Type of analytics: "overview" (default, posting stats + streaks + trends), "tweets" (per-tweet engagement), "best_times" (optimal posting hours/days)'),
      period: z.string().optional().describe('Time period for tweet analytics (e.g. "7d", "30d", "90d"). Only for type="tweets".'),
      sort_by: z.string().optional().describe('Sort tweet analytics by metric (e.g. "impressions", "engagement_rate"). Only for type="tweets".'),
      x_account_id: z.string().optional().describe('Filter analytics by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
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
          const data: any = await client.getTweetAnalytics({ period, sort_by, x_account_id });

          const fmtPct = (v: unknown) =>
            typeof v === 'number' ? `${v.toFixed(1)}%` : 'N/A';

          let text = `📈 Tweet Engagement Analytics\n\n`;
          const summary = data.summary;
          if (summary) {
            text += `Summary:\n`;
            text += `  Tracked tweets: ${summary.totalTrackedTweets ?? summary.total_tracked_tweets ?? 0}\n`;
            text += `  Avg engagement rate: ${fmtPct(summary.avgEngagementRate ?? summary.avg_engagement_rate)}\n`;
            text += `  Avg impressions: ${summary.avgImpressions ?? summary.avg_impressions ?? 0}\n`;
            text += `  Avg likes: ${summary.avgLikes ?? summary.avg_likes ?? 0}\n`;
            text += `  Avg reposts: ${summary.avgRetweets ?? summary.avg_retweets ?? 0}\n`;
            text += `  Avg replies: ${summary.avgReplies ?? summary.avg_replies ?? 0}\n`;
            text += `  Total impressions: ${summary.totalImpressions ?? summary.total_impressions ?? 0}\n\n`;
          }

          const tweets: any[] = data.tweets ?? data.topPerformers ?? data.top_performers ?? [];
          if (tweets.length > 0) {
            text += `Tweets:\n`;
            tweets.slice(0, 15).forEach((t) => {
              const preview = (t.text ?? t.postTextPreview ?? t.post_text_preview ?? '')
                .replace(/\s+/g, ' ')
                .slice(0, 70);
              const eng = fmtPct(t.engagementRate ?? t.engagement_rate);
              const imp = t.impressions ?? t.impressionCount ?? t.impression_count ?? 0;
              const likes = t.likes ?? t.likeCount ?? t.like_count ?? 0;
              const rts = t.retweets ?? t.retweetCount ?? t.retweet_count ?? 0;
              const replies = t.replies ?? t.replyCount ?? t.reply_count ?? 0;
              text += `\n  "${preview}${preview.length >= 70 ? '…' : ''}"\n`;
              text += `    Engagement rate: ${eng} | Impressions: ${imp} | Likes: ${likes} | Reposts: ${rts} | Replies: ${replies}\n`;
            });
          } else if (!summary) {
            text += `No tweet engagement data available yet.`;
          }

          return { content: [{ type: 'text' as const, text: text.trimEnd() }] };
        }

        if (type === 'best_times') {
          const data: any = await client.getBestTimes();

          const fmtPct = (v: unknown) =>
            typeof v === 'number' ? `${v.toFixed(1)}%` : 'N/A';

          const bestHours: any[] = data.best_hours ?? [];
          const bestDays: any[] = data.best_days ?? [];

          if (data.has_enough_data === false || (bestHours.length === 0 && bestDays.length === 0)) {
            return {
              content: [{
                type: 'text' as const,
                text: data.message || 'Not enough data to determine best posting times yet.',
              }],
            };
          }

          let text = `🕒 Best Times to Post (engagement-weighted)\n\n`;
          if (typeof data.median_engagement_rate === 'number') {
            text += `Median engagement rate: ${fmtPct(data.median_engagement_rate)}\n`;
          }
          if (typeof data.peak_engagement_rate === 'number') {
            text += `Peak engagement rate: ${fmtPct(data.peak_engagement_rate)}\n`;
          }

          if (bestHours.length > 0) {
            text += `\nTop hours:\n`;
            bestHours.slice(0, 5).forEach((h) => {
              const label = h.label ?? (h.hour !== undefined ? `${h.hour}:00` : 'Unknown');
              text += `  ${label} — ${h.count ?? 0} posts\n`;
            });
          }

          if (bestDays.length > 0) {
            text += `\nTop days:\n`;
            bestDays.slice(0, 5).forEach((d) => {
              text += `  ${d.day ?? 'Unknown'} — ${d.count ?? 0} posts\n`;
            });
          }

          if (data.summary) text += `\n${data.summary}`;

          return { content: [{ type: 'text' as const, text: text.trimEnd() }] };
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
