import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OpenTweetClient } from '../api-client.js';

export function registerAccountTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_account',
    'Get your OpenTweet account status including subscription plan, daily posting limits, and post counts.',
    {},
    { readOnlyHint: true },
    async () => {
      try {
        const data = await client.getAccountStatus();
        const { subscription: sub, limits, stats } = data;

        let text = `OpenTweet Account Status\n\n`;
        text += `Subscription:\n`;
        text += `  Status: ${sub.status}\n`;
        text += `  Has access: ${sub.has_access ? 'Yes' : 'No'}\n`;
        if (sub.is_trialing) {
          text += `  Trial: Active (ends ${sub.trial_ends_at})\n`;
        }
        if (sub.current_period_ends_at) {
          text += `  Current period ends: ${sub.current_period_ends_at}\n`;
        }

        if (limits) {
          text += `\nDaily Limits:\n`;
          text += `  Can post: ${limits.can_post ? 'Yes' : 'No'}\n`;
          text += `  Posted today: ${limits.posts_published_today}\n`;
          text += `  Remaining today: ${limits.remaining_posts_today}\n`;
          text += `  Daily limit: ${limits.daily_limit}\n`;
        }

        text += `\nPost Counts:\n`;
        text += `  Total: ${stats.total_posts}\n`;
        text += `  Scheduled: ${stats.scheduled_posts}\n`;
        text += `  Posted: ${stats.posted_posts}\n`;
        text += `  Drafts: ${stats.draft_posts}`;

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
