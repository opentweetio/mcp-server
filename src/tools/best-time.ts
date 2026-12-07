import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

interface BestTimeWindow {
  day: number;
  hour: number;
  score: number;
  sampleSize: number;
  multiplier: number;
  label: string;
}

interface BestTimePayload {
  has_enough_data?: boolean;
  analysis_method?: string;
  message?: string;
  total_posts_analyzed?: number;
  timezone?: string;
  last_analyzed_at?: string;
  needs_reanalysis?: boolean;
  top_windows?: BestTimeWindow[];
  best_day?: { day: number; score: number; label: string } | null;
  best_hour?: { hour: number; score: number; label: string } | null;
  worst_day?: { day: number; score: number; label: string } | null;
  worst_hour?: { hour: number; score: number; label: string } | null;
  insights?: string[];
  median_engagement_rate?: number;
  peak_engagement_rate?: number;
  x_profile?: {
    x_handle?: string;
    x_name?: string;
    followers_count?: number;
    following_count?: number;
    tweet_count?: number;
    verified?: boolean;
    x_subscription_type?: string;
  } | null;
  best_hours?: Array<{ hour: number; label: string; count: number }>;
  best_days?: Array<{ day: string; count: number }>;
  summary?: string;
}

function formatBestTimeResponse(data: BestTimePayload): string {
  if (data.has_enough_data === false) {
    return data.message || 'Not enough data to analyze best posting times yet. Publish more tweets and run an analysis.';
  }

  const lines: string[] = [];

  if (data.x_profile?.x_handle) {
    lines.push(`Account: @${data.x_profile.x_handle}${data.x_profile.x_name ? ` (${data.x_profile.x_name})` : ''}`);
    if (data.x_profile.followers_count !== undefined) {
      lines.push(`Followers: ${data.x_profile.followers_count.toLocaleString()}`);
    }
  }

  if (data.total_posts_analyzed !== undefined) {
    lines.push(`Posts analyzed: ${data.total_posts_analyzed}${data.timezone ? ` (timezone: ${data.timezone})` : ''}`);
  }
  if (data.last_analyzed_at) {
    lines.push(`Last analyzed: ${data.last_analyzed_at}`);
  }
  if (data.analysis_method === 'frequency_only') {
    lines.push('Method: frequency-only fallback (run analyze for engagement-weighted insights).');
  }

  if (data.top_windows && data.top_windows.length > 0) {
    lines.push('');
    lines.push('Top engagement windows:');
    data.top_windows.forEach((w, i) => {
      const mult = typeof w.multiplier === 'number' ? `${w.multiplier.toFixed(2)}× avg` : '';
      lines.push(`  ${i + 1}. ${w.label} — ${mult} (n=${w.sampleSize})`);
    });
  }

  if (data.best_day) lines.push(`Best day overall: ${data.best_day.label}`);
  if (data.best_hour) lines.push(`Best hour overall: ${data.best_hour.label}`);

  if (data.insights && data.insights.length > 0) {
    lines.push('');
    lines.push('Insights:');
    data.insights.forEach(i => lines.push(`  • ${i}`));
  }

  if ((!data.top_windows || data.top_windows.length === 0) && data.best_hours && data.best_hours.length > 0) {
    lines.push('');
    lines.push('Most frequent posting hours: ' + data.best_hours.map(h => h.label).join(', '));
  }
  if ((!data.top_windows || data.top_windows.length === 0) && data.best_days && data.best_days.length > 0) {
    lines.push('Most frequent posting days: ' + data.best_days.map(d => d.day).join(', '));
  }

  if (data.summary) {
    lines.push('');
    lines.push(data.summary);
  }

  return lines.join('\n');
}

export function registerBestTimeTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_best_times',
    'Get the best times to post on X based on the user\'s actual published tweets weighted by engagement (likes, retweets, replies, bookmarks, impressions). Returns a 7×24 day-of-week × hour heatmap, the top 5 windows, and AI-generated insights. If no analysis exists yet, falls back to a frequency-only summary and prompts the user to run analyze.',
    {
      x_account_id: z.string().optional().describe('Filter to a specific connected X account (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ x_account_id }) => {
      try {
        const data = (await client.getBestTimes(x_account_id)) as BestTimePayload;
        return { content: [{ type: 'text' as const, text: formatBestTimeResponse(data) }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_analyze_best_times',
    'Trigger a fresh analysis of the user\'s best posting times by pulling their last ~100 tweets from X (with engagement metrics) and computing an engagement-weighted heatmap. Uses owned-read X API calls (cheap under 2026 X pricing). Cooldown: once per 24 hours.',
    {
      x_account_id: z.string().optional().describe('Analyze a specific connected X account (for multi-account users)'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async ({ x_account_id }) => {
      try {
        const data = (await client.analyzeBestTimes(x_account_id)) as { profile?: BestTimePayload & {
          status?: string;
          postsAnalyzed?: number;
          topWindows?: BestTimeWindow[];
          insights?: string[];
          xProfileSnapshot?: { xHandle?: string; xName?: string; followersCount?: number };
          bestDay?: { day: number; score: number; label: string } | null;
          bestHour?: { hour: number; score: number; label: string } | null;
          lastAnalyzedAt?: string;
          timezone?: string;
        }; success?: boolean; message?: string };

        const profile = data.profile;
        if (!profile) {
          return { content: [{ type: 'text' as const, text: data.message || 'Analysis triggered.' }] };
        }

        if (profile.status === 'insufficient_posts') {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Not enough published tweets yet. Publish more original tweets, then re-run analyze.`,
              },
            ],
          };
        }

        // Normalize to the shape formatBestTimeResponse expects
        const normalized: BestTimePayload = {
          has_enough_data: profile.status === 'ready',
          total_posts_analyzed: profile.postsAnalyzed,
          timezone: profile.timezone,
          last_analyzed_at: profile.lastAnalyzedAt,
          top_windows: profile.topWindows,
          best_day: profile.bestDay ?? null,
          best_hour: profile.bestHour ?? null,
          insights: profile.insights,
          x_profile: profile.xProfileSnapshot
            ? {
                x_handle: profile.xProfileSnapshot.xHandle,
                x_name: profile.xProfileSnapshot.xName,
                followers_count: profile.xProfileSnapshot.followersCount,
              }
            : null,
        };

        const text = `Analysis complete.\n\n${formatBestTimeResponse(normalized)}`;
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
