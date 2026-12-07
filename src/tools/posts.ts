import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';
import type { Post, PlatformId } from '../types.js';
import { PLATFORM_LABELS, formatResults } from './platform-format.js';
import { formatLinkWarning, TRIAL_LINKS_NOTE } from './link-rule.js';

const platformsSchema = z
  .array(z.enum(['x', 'bluesky', 'linkedin']))
  .min(1)
  .optional()
  .describe(
    'Networks to post to: "x", "bluesky", "linkedin". Pass ["x", "bluesky", "linkedin"] to publish the same content to all three in one call. ' +
    'Any non-empty subset works, so ["linkedin"] posts to LinkedIn only, and an explicit list is always honoured exactly. ' +
    'LinkedIn posts go to the connected personal profile, and a thread goes to LinkedIn as one combined post. ' +
    'Leaving this out is not the same as pinning to X: an unspecified post follows the account auto cross-post setting, ' +
    'which sends it to every connected network when that setting is on. Call opentweet_list_platforms to see what an ' +
    'unspecified post would target. A network the user has not connected is reported as skipped rather than failing the call.'
  );

/**
 * The networks a post actually landed on, preferring what the API reported over
 * what the caller asked for. Null when nothing pinned them down, which happens
 * on an unspecified draft whose fanout is decided at publish time.
 */
function targetLabel(post: Post, requested?: PlatformId[]): string | null {
  const ids = post.results?.length
    ? post.results.map((r) => r.platform)
    : post.platforms?.length
      ? post.platforms
      : requested;
  if (!ids?.length) return null;
  const labels = ids.map((p) => PLATFORM_LABELS[p] ?? p);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0];
}

const submitSchema = z
  .boolean()
  .optional()
  .describe(
    'Team workspaces: send the post to the owner, admins and editors for approval. Needed when this key belongs to a contributor ' +
    '(contributors cannot schedule or publish; leave this out to save a draft). Check the role with opentweet_team_info.'
  );
const preferredAtSchema = z
  .string()
  .optional()
  .describe('Team contributors: suggested publish time (ISO 8601, future) the approver sees. Use instead of scheduled_date.');

/** Status line for a contributor's draft or submission, else null. */
function submissionLine(post: Post): string | null {
  if (post.submission_state === 'submitted') return `Submitted for approval${post.preferred_at ? ` (preferred time ${post.preferred_at})` : ''}. An editor, admin or the owner will approve or reject it.`;
  if (post.submission_state === 'draft') return 'Saved as draft (not submitted). Submit it with opentweet_update_tweet and submit_for_approval: true.';
  return null;
}

export function registerPostTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_create_tweet',
    'Create a post. Can save as draft, schedule for a specific time, or publish immediately. ' +
    'Use the platforms parameter to cross-post the same text to X, Bluesky and LinkedIn in one call. ' +
    'Omitting platforms leaves the targeting to the account auto cross-post setting rather than pinning the post to X.' + TRIAL_LINKS_NOTE,
    {
      text: z.string().max(25000).describe('Post text content (max 280 characters for free X accounts, up to 25,000 for Premium+; Bluesky caps at 300 characters, LinkedIn at 3,000)'),
      category: z.string().optional().describe('Category/topic tag (e.g. "Tech", "Marketing"). Defaults to "General"'),
      scheduled_date: z.string().optional().describe('ISO 8601 date-time to schedule the tweet (e.g. "2026-03-15T09:00:00Z"). Omit to save as draft.'),
      publish_now: z.boolean().optional().describe('Set to true to publish immediately instead of saving as draft'),
      media_urls: z.array(z.string()).optional().describe('Array of media URLs (upload first with opentweet_upload_media)'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users). Omit to use primary account.'),
      platforms: platformsSchema,
      auto_retweet: z.boolean().optional().describe('Enable auto-retweet after posting. X only, ignored on Bluesky and LinkedIn. The post will be retweeted automatically after the specified offset.'),
      auto_retweet_offset_minutes: z.number().int().optional().describe('Minutes to wait before auto-retweeting (e.g. 60, 120, 240, 480, 1440). Defaults to 60.'),
      auto_unretweet_after_minutes: z.number().int().optional().describe('Remove the auto-retweet again this many minutes after it was made (e.g. 720 for 12 hours, 1440 for 24 hours), so the profile does not fill up with old retweets. Only the retweet is undone, never the post. Omit to keep the retweet. Needs auto_retweet.'),
      submit_for_approval: submitSchema,
      preferred_at: preferredAtSchema,
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ text, category, scheduled_date, publish_now, media_urls, x_account_id, platforms, auto_retweet, auto_retweet_offset_minutes, auto_unretweet_after_minutes, submit_for_approval, preferred_at }) => {
      try {
        const result = await client.createPost({
          text,
          category,
          scheduled_date,
          publish_now,
          media_urls,
          x_account_id,
          platforms,
          auto_retweet_enabled: auto_retweet,
          auto_retweet_offset_minutes: auto_retweet ? (auto_retweet_offset_minutes || 60) : undefined,
          auto_unretweet_after_minutes: auto_retweet ? auto_unretweet_after_minutes : undefined,
          ...(submit_for_approval ? { submit: true } : {}),
          ...(preferred_at ? { preferred_at } : {}),
        });
        // publish_now with no link posts left and the link rule 'reschedule': kept, not published.
        if (result.code === 'link_post_rescheduled') {
          return {
            content: [{
              type: 'text' as const,
              text: `Not published now.

${result.message}
ID: ${result.post_id}
Status: ${result.status}${result.scheduled_date ? `
New time: ${result.scheduled_date}` : ''}`,
            }],
          };
        }
        const post = result.posts[0];
        const targets = targetLabel(post, platforms);
        let statusLine = submissionLine(post) ?? (post.status === 'posted'
          ? `Published${targets ? ` to ${targets}` : ''}`
          : post.status === 'scheduled'
            ? `Scheduled for ${post.scheduled_date}${targets ? ` on ${targets}` : ''}`
            : `Saved as draft${targets ? ` for ${targets}` : ''}`);
        let lines = `Post created successfully.\n\nStatus: ${statusLine}\nID: ${post.id}\nText: ${post.text}\nCategory: ${post.category}`;
        if (!targets) lines += `\nNetworks: not pinned, so this follows the auto cross-post setting at publish time. Check it with opentweet_list_platforms.`;
        if (post.url) lines += `\nURL: ${post.url}`;
        if (post.x_post_id) lines += `\nX Post ID: ${post.x_post_id}`;
        lines += formatResults(post.results);
        lines += formatLinkWarning(result.link_warning);
        return {
          content: [{
            type: 'text' as const,
            text: lines,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_create_thread',
    'Create a thread (multiple connected posts published as a chain). ' +
    'Use the platforms parameter to post the same thread to X, Bluesky and LinkedIn in one call. ' +
    'LinkedIn has no threads, so it gets the whole thread as one post. ' +
    'Omitting platforms leaves the targeting to the account auto cross-post setting rather than pinning the thread to X.' + TRIAL_LINKS_NOTE,
    {
      tweets: z.array(z.string().max(25000)).min(2).max(25).describe('Array of post texts in order (max 280 chars each for free X accounts, up to 25,000 for Premium+; Bluesky caps at 300 characters per post; on LinkedIn the parts are joined into one post of up to 3,000 characters)'),
      category: z.string().optional().describe('Category/topic tag'),
      scheduled_date: z.string().optional().describe('ISO 8601 date-time to schedule. Omit to save as draft.'),
      publish_now: z.boolean().optional().describe('Set to true to publish immediately'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users). Omit to use primary account.'),
      platforms: platformsSchema,
      auto_retweet: z.boolean().optional().describe('Enable auto-retweet after posting. X only, ignored on Bluesky and LinkedIn.'),
      auto_retweet_offset_minutes: z.number().int().optional().describe('Minutes to wait before auto-retweeting (e.g. 60, 120, 240). Defaults to 60.'),
      auto_unretweet_after_minutes: z.number().int().optional().describe('Remove the auto-retweet again this many minutes after it was made (e.g. 720 for 12 hours, 1440 for 24 hours), so the profile does not fill up with old retweets. Only the retweet is undone, never the post. Omit to keep the retweet. Needs auto_retweet.'),
      submit_for_approval: submitSchema,
      preferred_at: preferredAtSchema,
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ tweets, category, scheduled_date, publish_now, x_account_id, platforms, auto_retweet, auto_retweet_offset_minutes, auto_unretweet_after_minutes, submit_for_approval, preferred_at }) => {
      try {
        const result = await client.createPost({
          text: tweets[0],
          is_thread: true,
          thread_tweets: tweets.slice(1),
          category,
          scheduled_date,
          publish_now,
          x_account_id,
          platforms,
          auto_retweet_enabled: auto_retweet,
          auto_retweet_offset_minutes: auto_retweet ? (auto_retweet_offset_minutes || 60) : undefined,
          auto_unretweet_after_minutes: auto_retweet ? auto_unretweet_after_minutes : undefined,
          ...(submit_for_approval ? { submit: true } : {}),
          ...(preferred_at ? { preferred_at } : {}),
        });
        // publish_now with no link posts left and the link rule 'reschedule': kept, not published.
        if (result.code === 'link_post_rescheduled') {
          return {
            content: [{
              type: 'text' as const,
              text: `Not published now.

${result.message}
ID: ${result.post_id}
Status: ${result.status}${result.scheduled_date ? `
New time: ${result.scheduled_date}` : ''}`,
            }],
          };
        }
        const post = result.posts[0];
        const targets = targetLabel(post, platforms);
        let statusLine = submissionLine(post) ?? (post.status === 'posted'
          ? `Published${targets ? ` to ${targets}` : ''}`
          : post.status === 'scheduled'
            ? `Scheduled for ${post.scheduled_date}${targets ? ` on ${targets}` : ''}`
            : `Saved as draft${targets ? ` for ${targets}` : ''}`);
        let lines = `Thread created (${tweets.length} posts).\n\nStatus: ${statusLine}\nID: ${post.id}\nFirst post: ${tweets[0]}`;
        if (!targets) lines += `\nNetworks: not pinned, so this follows the auto cross-post setting at publish time. Check it with opentweet_list_platforms.`;
        if (post.url) lines += `\nURL: ${post.url}`;
        lines += formatResults(post.results);
        lines += formatLinkWarning(result.link_warning);
        return {
          content: [{
            type: 'text' as const,
            text: lines,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_list_tweets',
    'List your tweets with optional filtering by status. Returns paginated results.',
    {
      status: z.enum(['scheduled', 'posted', 'draft', 'failed']).optional().describe('Filter by status: "scheduled" (upcoming), "posted" (published), "draft" (unscheduled), "failed" (errors)'),
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (default 20, max 100)'),
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ status, page, limit, x_account_id }) => {
      try {
        const result = await client.listPosts({ status, page, limit, x_account_id });
        if (result.posts.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: status
                ? `No ${status} tweets found.`
                : 'No tweets found.',
            }],
          };
        }

        const lines = result.posts.map((p, i) => {
          const num = ((result.pagination.page - 1) * result.pagination.limit) + i + 1;
          const statusLabel = p.status === 'scheduled'
            ? `SCHEDULED ${p.scheduled_date}`
            : p.status.toUpperCase();
          const preview = p.text.length > 100 ? p.text.slice(0, 100) + '...' : p.text;
          let line = `${num}. [${statusLabel}] (${p.id})\n   ${preview}`;
          if (p.url) line += `\n   URL: ${p.url}`;
          return line;
        });

        const { pagination: pg } = result;
        return {
          content: [{
            type: 'text' as const,
            text: `Tweets (page ${pg.page}/${pg.pages}, ${pg.total} total):\n\n${lines.join('\n\n')}`,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_get_tweet',
    'Get full details of a specific tweet by its ID.',
    {
      id: z.string().describe('The tweet/post ID'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ id }) => {
      try {
        const post = await client.getPost(id);
        let statusLabel = post.status === 'posted'
          ? `Posted on ${post.posted_date}`
          : post.status === 'failed'
            ? `Failed: ${post.failed_reason}`
            : post.status === 'scheduled'
              ? `Scheduled for ${post.scheduled_date}`
              : 'Draft';

        let text = `Tweet Details:\n\nID: ${post.id}\nStatus: ${statusLabel}\nCategory: ${post.category}\nText: ${post.text}`;
        if (post.is_thread && post.thread_tweets) {
          text += `\n\nThread (${post.thread_tweets.length + 1} tweets):\n1. ${post.text}`;
          post.thread_tweets.forEach((t, i) => {
            text += `\n${i + 2}. ${t}`;
          });
        }
        if (post.url) text += `\nURL: ${post.url}`;
        if (post.x_post_id) text += `\nX Post ID: ${post.x_post_id}`;
        if (post.metrics) {
          const m = post.metrics;
          text += `\nMetrics: ${m.likes} likes · ${m.retweets} reposts · ${m.replies} replies · ${m.bookmarks} bookmarks · ${m.impressions} impressions`;
        }
        if (post.media_urls?.length) text += `\nMedia: ${post.media_urls.join(', ')}`;
        if (post.platforms?.length) text += `\nPlatforms: ${post.platforms.map((pl) => PLATFORM_LABELS[pl] ?? pl).join(', ')}`;
        text += formatResults(post.results);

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
    'opentweet_update_tweet',
    'Update an existing tweet. Can change text, category, schedule, or media. Cannot edit already-posted tweets.' + TRIAL_LINKS_NOTE,
    {
      id: z.string().describe('The tweet/post ID to update'),
      text: z.string().max(25000).optional().describe('New tweet text (max 280 chars for free X accounts, up to 25,000 for Premium+)'),
      category: z.string().optional().describe('New category'),
      scheduled_date: z.string().nullable().optional().describe('New schedule date (ISO 8601), or null to unschedule'),
      media_urls: z.array(z.string()).optional().describe('New media URLs (replaces existing)'),
      is_thread: z.boolean().optional().describe('Convert to/from thread'),
      thread_tweets: z.array(z.string().max(25000)).optional().describe('Updated thread tweets (excluding the first tweet which is the main text)'),
      thread_media: z.array(z.array(z.string())).optional().describe('Media URLs per thread tweet (array of arrays)'),
      community_id: z.string().nullable().optional().describe('X Community ID to post to, or null to remove'),
      share_with_followers: z.boolean().optional().describe('Share community post with followers too'),
      submit_for_approval: z.boolean().optional().describe('Team contributors: true submits (or resubmits after a rejection) the post for approval, false withdraws a pending submission back to draft.'),
      preferred_at: z.string().nullable().optional().describe('Team contributors: suggested publish time (ISO 8601, future), or null to clear it.'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ id, text, category, scheduled_date, media_urls, is_thread, thread_tweets, thread_media, community_id, share_with_followers, submit_for_approval, preferred_at }) => {
      try {
        const updated = await client.updatePost(id, {
          text,
          category,
          scheduled_date,
          media_urls,
          is_thread,
          thread_tweets,
          thread_media,
          community_id: community_id ?? undefined,
          share_with_followers,
          ...(submit_for_approval !== undefined ? { submit: submit_for_approval } : {}),
          ...(preferred_at !== undefined ? { preferred_at } : {}),
        });
        let lines = `Tweet updated.\n\nID: ${updated.id}\nStatus: ${updated.submission_state ? `${updated.status} (submission: ${updated.submission_state})` : updated.status}\nText: ${updated.text}\nCategory: ${updated.category}\nScheduled: ${updated.scheduled_date || 'Not scheduled (draft)'}`;
        if (updated.url) lines += `\nURL: ${updated.url}`;
        lines += formatLinkWarning(updated.link_warning);
        return {
          content: [{
            type: 'text' as const,
            text: lines,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_delete_tweet',
    'Permanently delete a tweet. This cannot be undone. If the tweet was published to X, it will also be deleted from X by default.',
    {
      id: z.string().describe('The tweet/post ID to delete'),
      delete_from_x: z.boolean().optional().default(true).describe('Whether to also delete the tweet from X/Twitter if it was published. Defaults to true.'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ id, delete_from_x }) => {
      try {
        const result = await client.deletePost(id, delete_from_x);
        let text = `Tweet ${id} deleted successfully.`;
        if (result.x_deleted) {
          text += ' Also deleted from X/Twitter.';
        } else if (result.x_delete_error) {
          text += ` Warning: failed to delete from X/Twitter: ${result.x_delete_error}`;
        }
        return {
          content: [{ type: 'text' as const, text }],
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
