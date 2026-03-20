import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OpenTweetClient } from '../api-client.js';

export function registerAccountTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_account',
    'Get your OpenTweet account status including subscription plan, daily posting limits, post counts, and connected X accounts.',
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

        if (data.accounts && data.accounts.length > 0) {
          text += `\n\nConnected X Accounts (${data.accounts.length}):`;
          data.accounts.forEach(a => {
            text += `\n  @${a.x_handle} (${a.id})${a.is_primary ? ' [PRIMARY]' : ''}`;
            if (a.nickname) text += ` "${a.nickname}"`;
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
    'opentweet_list_accounts',
    'List your connected X/Twitter accounts. Use the returned account IDs with x_account_id parameter in other tools to target a specific account.',
    {},
    { readOnlyHint: true },
    async () => {
      try {
        const data = await client.listAccounts();

        if (data.accounts.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: 'No X accounts connected. Connect your X account at https://opentweet.io/settings',
            }],
          };
        }

        let text = `Connected X Accounts (${data.accounts.length}):\n`;
        data.accounts.forEach((a, i) => {
          text += `\n${i + 1}. @${a.x_handle}`;
          if (a.x_name) text += ` (${a.x_name})`;
          text += `\n   ID: ${a.id}`;
          if (a.is_primary) text += `\n   Primary: Yes`;
          if (a.nickname) text += `\n   Nickname: ${a.nickname}`;
          if (a.x_subscription_type) text += `\n   X Plan: ${a.x_subscription_type}`;
        });

        text += `\n\nUse the ID with the x_account_id parameter in other tools to target a specific account.`;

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
