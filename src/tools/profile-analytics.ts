import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

interface SeriesPoint { date: string; followers: number; impressions: number; engagementRate: number }

interface GrowthResponse {
  has_account: boolean;
  summary: {
    current: { followers: number; following: number; tweets: number };
    growth: { followers7d: number; followers30d: number; followers90d: number; followersDailyAvg30d: number };
    engagement: { impressions7d: number; engagement7d: number; avgRate7d: number };
    series: SeriesPoint[];
  } | null;
}

export function registerProfileAnalyticsTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_profile_growth',
    "Get the user's X profile growth: follower deltas (7/30/90 days), 7d engagement totals, and avg engagement rate. Replaces X Premium+ analytics for OpenTweet users.",
    {
      days: z.number().int().min(7).max(365).optional().describe('Days of history (default 90)'),
      x_account_id: z.string().optional().describe('Filter by X account ID (multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ days, x_account_id }) => {
      try {
        const data = (await client.getProfileGrowth({ days, x_account_id })) as unknown as GrowthResponse;
        if (!data.has_account || !data.summary) {
          return { content: [{ type: 'text' as const, text: 'No X account connected or no snapshots yet.' }] };
        }
        const s = data.summary;
        let text = `Profile Growth\n\n`;
        text += `Current: ${s.current.followers.toLocaleString()} followers · ${s.current.following.toLocaleString()} following · ${s.current.tweets.toLocaleString()} tweets\n\n`;
        text += `Growth:\n`;
        text += `  7d: ${s.growth.followers7d >= 0 ? '+' : ''}${s.growth.followers7d.toLocaleString()}\n`;
        text += `  30d: ${s.growth.followers30d >= 0 ? '+' : ''}${s.growth.followers30d.toLocaleString()}\n`;
        text += `  90d: ${s.growth.followers90d >= 0 ? '+' : ''}${s.growth.followers90d.toLocaleString()}\n`;
        text += `  Daily avg (30d): ${s.growth.followersDailyAvg30d >= 0 ? '+' : ''}${s.growth.followersDailyAvg30d}\n\n`;
        text += `Engagement (7d):\n`;
        text += `  Impressions: ${s.engagement.impressions7d.toLocaleString()}\n`;
        text += `  Engagement: ${s.engagement.engagement7d.toLocaleString()}\n`;
        text += `  Avg rate: ${s.engagement.avgRate7d.toFixed(2)}%\n`;
        text += `\nSnapshots: ${s.series.length}`;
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
