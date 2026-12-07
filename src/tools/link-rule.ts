import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';
import type { LinkWarning } from '../types.js';

/**
 * Trial accounts have no link posts (the API's trial publish gate). Appended to
 * the description of every tool that creates, schedules or publishes posts.
 */
export const TRIAL_LINKS_NOTE =
  ' During the 7-day trial, posts with links (any URL, including a bare domain like example.com; media images are fine) are refused with 403 code trial_links_locked: remove the URL, or ask the user to activate the plan at the activate_url in the error (https://opentweet.io/settings?tab=billing). Link credits do not apply in a trial. ' +
  'Once a trial reaches its X usage limit, publishing returns 403 trial_budget_reached and scheduled posts wait until activation.';

/**
 * Appended to any scheduling result whose response carried a link_warning:
 * scheduled link posts that run past the account's link allowance (daily link
 * posts, trial link posts, link credits), and what the account's link rule will
 * do with them.
 */
export function formatLinkWarning(warning?: LinkWarning | null): string {
  if (!warning) return '';
  let text = `\n\nLink warning: ${warning.message}`;
  text += `\nCheck every scheduled link post with opentweet_get_link_forecast, or change what happens with opentweet_set_link_rule.`;
  if (warning.credits_needed) text += `\nBuy link credits: ${warning.buy_credits_url}`;
  return text;
}

const RULE_HELP =
  'remove_links: the post goes out on time with its links removed (default). ' +
  'skip: the post is not published; it is marked failed with a "Skipped" reason and can be rescheduled. ' +
  'reschedule: the post waits and goes out in the next free posting slot once link posts are available again (after the daily reset at midnight UTC, or when link credits are bought).';

export function registerLinkRuleTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_link_forecast',
    'Check scheduled link posts against the account link allowance. Posts with links use the plan daily link posts first (resets at midnight UTC), then link credits; during a trial they use the trial link allowance. ' +
    'Returns how many scheduled link posts are covered, which ones are not (with dates), what the account link rule will do with them, how many link credits would cover them, and how many posts are on hold waiting for link posts. ' +
    'Call this after scheduling a batch of posts that contain links.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const f = await client.getLinkForecast();
        const a = f.allowance;
        let text = `Link rule: ${f.link_limit_rule}\n`;
        text += a.trial
          ? `Trial link posts: ${a.trial.used} of ${a.trial.limit} used\n`
          : a.monthly
            ? `Link posts this billing month: ${a.monthly.limit} (used: ${a.monthly.used}${a.resets_at ? `, resets ${a.resets_at}` : ''})\n`
            : `Daily link posts: ${a.daily_limit} (used today: ${a.used_today}${a.resets_at ? `, resets ${a.resets_at}` : ''})\n`;
        text += `Link credits: ${a.credits_remaining}\n\n`;
        text += `Scheduled link posts: ${f.scheduled_link_posts} (covered: ${f.covered}, past the allowance: ${f.uncovered})`;
        if (f.waiting_for_link_posts > 0) text += `\nOn hold waiting for link posts: ${f.waiting_for_link_posts}`;
        if (f.uncovered_posts.length) {
          text += `\n\nNot covered:`;
          for (const p of f.uncovered_posts.slice(0, 25)) {
            text += `\n- ${p.id} at ${p.scheduled_date}${p.url_count > 1 ? ` (${p.url_count} link tweets)` : ''}`;
          }
          if (f.uncovered > 25) text += `\n- and ${f.uncovered - 25} more`;
        }
        if (f.credits_needed) text += `\n\nLink credits that would cover them: ${f.credits_needed}. Buy: ${f.buy_credits_url}`;
        if (f.message) text += `\n\n${f.message}`;
        else text += `\n\nEvery scheduled link post is covered.`;
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return { content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }], isError: true };
      }
    }
  );

  server.tool(
    'opentweet_set_link_rule',
    'Set what happens to a scheduled link post that comes due when the account has no link posts left (daily allowance, trial allowance and link credits all used). ' + RULE_HELP,
    {
      rule: z.enum(['remove_links', 'skip', 'reschedule']).describe(RULE_HELP),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async ({ rule }) => {
      try {
        const result = await client.setLinkRule(rule);
        return {
          content: [{ type: 'text' as const, text: `Link rule set to ${result.link_limit_rule}. ${result.description}` }],
        };
      } catch (error) {
        return { content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }], isError: true };
      }
    }
  );
}
