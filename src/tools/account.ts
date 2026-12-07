import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OpenTweetClient } from '../api-client.js';
import type { PlatformStatus } from '../types.js';
import { normalizePlatforms, platformLabel } from './platform-format.js';

/**
 * `connected` and `usable` are different questions and an agent needs both. A
 * network whose grant died is still connected, so saying only "connected" would
 * promise a publish that is going to fail.
 */
function nameOf(p: PlatformStatus): string {
  return p.label ?? platformLabel(p.platform);
}

function networkState(p: PlatformStatus): string {
  if (!p.connected) return 'not connected';
  if (p.usable) return 'connected and ready to publish';
  return p.needs_reconnect
    ? 'connected but NOT usable, needs reconnecting before it can publish'
    : 'connected but NOT usable, cannot publish right now';
}

export function registerAccountTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_account',
    'Get your OpenTweet account status including subscription plan, daily posting limits, post counts, and connected X accounts.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const data = await client.getAccountStatus();
        const { subscription: sub, limits, stats } = data;

        let text = `OpenTweet Account Status\n\n`;
        text += `Subscription:\n`;
        text += `  Status: ${sub.status}\n`;
        text += `  Has access: ${sub.has_access ? 'Yes' : 'No'}\n`;
        if (sub.is_trialing) {
          text += `  Trial: active, ends ${sub.trial_ends_at}. Trial limits apply: a set number of link posts in total, 2 X searches a day, no Evergreen or X Articles.\n`;
          text += `  Start the paid plan now for full limits: https://opentweet.io/settings?tab=billing\n`;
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
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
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

  server.tool(
    'opentweet_list_platforms',
    'Show cross-posting state: which networks are connected, which can actually publish right now, whether auto cross-post is on, ' +
    'and where a post that leaves the platforms parameter out would go. Reports both what such a post is attempted on and the subset that will actually land. ' +
    'Call this before posting when you need to know what an unspecified post will target, or when the user asks what they are connected to.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const data = normalizePlatforms(await client.getCrossPosting());
        const targets = data.default_targets ?? [];

        const deliverable = data.deliverable_targets;
        const undeliverable = targets.filter((t) => !deliverable.includes(t));

        let text = `Cross-posting\n\n`;
        if (!targets.length) {
          text += `A post that omits platforms has no network to go to. Connect an account first.\n`;
        } else if (!undeliverable.length) {
          text += `A post that omits platforms goes to: ${targets.map(platformLabel).join(' and ')}\n`;
        } else {
          text += `A post that omits platforms is attempted on: ${targets.map(platformLabel).join(' and ')}\n`;
          text += deliverable.length
            ? `Of those, it will actually land on: ${deliverable.map(platformLabel).join(' and ')}\n`
            : `None of those can publish right now, so it will not land anywhere.\n`;
          text += `Not deliverable: ${undeliverable.map(platformLabel).join(' and ')}. `;
          text += `Still attempted on purpose, so the failure is recorded rather than silently dropped. `;
          text += `Tell the user this before posting.\n`;
        }
        text += `Auto cross-post: ${data.auto_cross_post ? 'on' : 'off'}\n`;

        const networks = data.platforms ?? [];
        if (networks.length) {
          text += `\nNetworks:`;
          for (const n of networks) {
            text += `\n  ${nameOf(n)}: ${networkState(n)}`;
            for (const a of n.accounts) {
              const handle = a.handle ? (a.handle.startsWith('@') ? a.handle : `@${a.handle}`) : '(no handle)';
              text += `\n    ${handle}`;
              if (a.display_name) text += ` (${a.display_name})`;
              if (a.is_primary) text += ` [PRIMARY]`;
              if (a.disconnected) text += ` [DISCONNECTED, needs reconnecting]`;
              if (a.account_id) text += `\n      Account ID: ${a.account_id}`;
            }
            const l = n.limits;
            if (l?.max_text_length) {
              text += `\n    Limits: ${l.max_text_length} ${l.text_unit ?? 'characters'}`;
              if (l.max_images) text += `, up to ${l.max_images} images`;
              if (l.max_thread_parts) text += `, ${l.max_thread_parts} posts per thread`;
            }
          }
          text += `\n`;
        }

        text += `\nAuto cross-post only decides what an unspecified post targets. `;
        text += `Passing platforms on a post is always honoured exactly, so ["x"] posts to X only even while auto cross-post is on. `;
        text += `Connect or reconnect networks at https://opentweet.io/settings`;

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
