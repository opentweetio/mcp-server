import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

// DM Campaigns are human-in-the-loop by design: creating a campaign discovers and
// AI-qualifies leads and drafts personalized DMs, but a human approves every send
// (in the OpenTweet app or via dm_lead_approve), and approved sends are drip-scheduled
// and rate-limited by the OpenTweet scheduler. There is deliberately no raw DM-send tool.

const HUMAN_IN_LOOP_NOTE =
  'Human-in-the-loop: this does not send any DMs directly. Discovery finds and AI-qualifies leads and drafts messages; a human then approves sends in the OpenTweet app (or via dm_lead_approve), and approved messages are drip-scheduled and rate-limited before going out.';

type Json = Record<string, unknown>;

function asRecord(v: unknown): Json {
  return v && typeof v === 'object' ? (v as Json) : {};
}

function pick(obj: Json, ...keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function idOf(obj: Json): string {
  return String(pick(obj, 'id', '_id') ?? '');
}

function statsLine(stats: Json): string {
  const n = (k: string) => Number(stats[k] ?? 0);
  return `found ${n('found')}, shortlisted ${n('shortlisted')}, qualified ${n('qualified')}, approved ${n('approved')}, sent ${n('sent')}, replied ${n('replied')}, interested ${n('interested')}`;
}

function formatCampaign(c: Json): string {
  const stats = asRecord(pick(c, 'stats'));
  let text = `${pick(c, 'name') ?? 'Untitled'} (${idOf(c)})`;
  text += `\n  Status: ${pick(c, 'status') ?? 'unknown'}`;
  const xAcct = pick(c, 'x_account_id', 'xAccountId');
  if (xAcct) text += `\n  X account: ${xAcct}`;
  if (Object.keys(stats).length) text += `\n  Funnel: ${statsLine(stats)}`;
  return text;
}

function formatLead(l: Json): string {
  const handle = pick(l, 'handle');
  const score = pick(l, 'score');
  const state = pick(l, 'state');
  let text = `@${handle ?? '?'} (${idOf(l)}) [${state ?? '?'}]`;
  if (score !== undefined) text += ` score ${score}`;
  const reason = pick(l, 'reason');
  if (reason) text += `\n    Why: ${reason}`;
  const hook = pick(l, 'angle_hook', 'angleHook');
  if (hook) text += `\n    Angle: ${hook}`;
  const draft = pick(l, 'final_message', 'finalMessage', 'draft_message', 'draftMessage');
  if (draft) text += `\n    Message: ${draft}`;
  return text;
}

export function registerDmCampaignTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'dm_campaign_create',
    `Create an outbound X DM campaign that finds qualified leads and drafts personalized cold DMs for human approval. Requires a paid OpenTweet plan (Advanced or Agency) with a connected X account authorized for DMs. ${HUMAN_IN_LOOP_NOTE} Creating the campaign kicks off discovery: it pulls candidates from your chosen sources, filters and AI-qualifies them against your ideal-customer prompt, and drafts a tailored opening DM for each. Nothing is sent until a human approves the leads and the drip scheduler releases them under daily and per-account rate limits.`,
    {
      name: z.string().min(1).describe('A name for the campaign (internal label)'),
      x_account_id: z.string().describe('The connected X account ID that will send the DMs. Use dm-capable accounts; list accounts with opentweet_list_accounts.'),
      sources: z.array(z.object({
        type: z.enum(['search', 'followers_of', 'tweet_engagers', 'own_followers']).describe('Where to find candidates: "search" (X search query), "followers_of" (a handle\'s followers), "tweet_engagers" (people who engaged a tweet), or "own_followers"'),
        value: z.string().describe('The source value: a search query for "search", an @handle for "followers_of", a tweet id or URL for "tweet_engagers". Ignored for "own_followers".'),
        max_candidates: z.number().int().min(1).max(5000).optional().describe('Max candidates to pull from this source (capped by your plan).'),
      })).min(1).describe('One or more lead sources to discover candidates from.'),
      icp_prompt: z.string().min(1).describe('Plain-language description of your ideal customer. Used by AI to score and qualify each candidate (e.g. "SaaS founders with 1k-50k followers who tweet about growth and are likely hiring").'),
      message_brief: z.object({
        offer: z.string().min(1).describe('What you are offering / the point of the outreach. Used to draft each DM.'),
        tone: z.string().optional().describe('Desired tone (e.g. "friendly and direct").'),
        cta: z.string().optional().describe('The call to action (e.g. "ask if they want a demo link").'),
        follow_up_enabled: z.boolean().optional().describe('Whether to send one follow-up DM if there is no reply.'),
        follow_up_after_days: z.number().int().min(1).max(30).optional().describe('Days to wait before the follow-up (if enabled).'),
      }).describe('Brief the AI uses to draft each personalized DM. No links or em dashes are used in drafts.'),
      limits: z.object({
        dms_per_day: z.number().int().min(1).max(50).optional().describe('Max DMs to send per day for this campaign (also capped by your plan).'),
        active_hours_start: z.number().int().min(0).max(23).optional().describe('Hour (0-23, campaign timezone) sends may start.'),
        active_hours_end: z.number().int().min(0).max(23).optional().describe('Hour (0-23, campaign timezone) sends must stop.'),
        timezone: z.string().optional().describe('IANA timezone for the active-hours window (e.g. "America/New_York").'),
      }).optional().describe('Drip-send pacing controls.'),
      rules_filter: z.object({
        followers_min: z.number().int().min(0).optional(),
        followers_max: z.number().int().min(0).optional(),
        bio_include: z.array(z.string()).optional().describe('Only keep candidates whose bio contains one of these terms.'),
        bio_exclude: z.array(z.string()).optional().describe('Drop candidates whose bio contains one of these terms.'),
        languages: z.array(z.string()).optional(),
        active_within_days: z.number().int().min(1).optional().describe('Only keep candidates who tweeted within this many days.'),
      }).optional().describe('Optional hard filters applied before AI qualification.'),
      score_threshold: z.number().int().min(0).max(100).optional().describe('Minimum AI qualification score (0-100) for a lead to reach the approval queue. Default 60.'),
      accept_policy: z.boolean().describe('Must be true to confirm you accept OpenTweet\'s acceptable-use policy for cold outreach (no spam, honor opt-outs). The campaign cannot be created without it.'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async ({ name, x_account_id, sources, icp_prompt, message_brief, limits, rules_filter, score_threshold, accept_policy }) => {
      if (!accept_policy) {
        return {
          content: [{ type: 'text' as const, text: 'Error: accept_policy must be true. Cold outreach campaigns require accepting the acceptable-use policy (no spam, honor opt-outs) before they can be created.' }],
          isError: true,
        };
      }
      try {
        const data = await client.createDmCampaign({
          name,
          x_account_id,
          sources,
          icp_prompt,
          message_brief,
          limits,
          rules_filter,
          score_threshold,
          accepted_policy_at: new Date().toISOString(),
        });
        const campaign = asRecord(pick(asRecord(data), 'campaign') ?? data);
        return {
          content: [{
            type: 'text' as const,
            text: `Campaign created and discovery started.\n\n${formatCampaign(campaign)}\n\nDiscovery runs in the background: candidates are pulled, filtered, AI-qualified, and drafted. Check progress with dm_campaign_report, then review the drafted leads with dm_leads_list and approve them with dm_lead_approve. Nothing sends until a human approves it and the scheduler drips it out.`,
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
    'dm_campaign_list',
    'List your outbound DM campaigns with their status and funnel stats (found, qualified, approved, sent, replied). Read-only.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const data = asRecord(await client.listDmCampaigns());
        const raw = pick(data, 'campaigns', 'data');
        const campaigns = Array.isArray(raw) ? (raw as Json[]) : [];
        if (campaigns.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No DM campaigns yet. Create one with dm_campaign_create.' }] };
        }
        const list = campaigns.map((c) => formatCampaign(asRecord(c))).join('\n\n');
        return { content: [{ type: 'text' as const, text: `DM campaigns (${campaigns.length}):\n\n${list}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'dm_campaign_report',
    'Get a campaign report: status, the full discovery-to-reply funnel (found, shortlisted, qualified, approved, sent, replied, interested, opted out), and the reply rate. Read-only. Use this to check discovery progress after creating a campaign and to measure results.',
    {
      campaign_id: z.string().describe('The campaign ID (from dm_campaign_list or dm_campaign_create).'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ campaign_id }) => {
      try {
        const data = asRecord(await client.getDmCampaign(campaign_id));
        const campaign = asRecord(pick(data, 'campaign') ?? data);
        const stats = asRecord(pick(campaign, 'stats'));
        const n = (k: string) => Number(stats[k] ?? 0);
        const sent = n('sent');
        const replied = n('replied');
        const replyRate = sent > 0 ? `${((replied / sent) * 100).toFixed(1)}%` : 'n/a (no sends yet)';

        let text = `Campaign report: ${pick(campaign, 'name') ?? 'Untitled'} (${idOf(campaign)})`;
        text += `\nStatus: ${pick(campaign, 'status') ?? 'unknown'}`;
        text += `\n\nFunnel:`;
        text += `\n  Found:       ${n('found')}`;
        text += `\n  Shortlisted: ${n('shortlisted')}`;
        text += `\n  Qualified:   ${n('qualified')}`;
        text += `\n  Approved:    ${n('approved')}`;
        text += `\n  Sent:        ${sent}`;
        text += `\n  Unreachable: ${n('unreachable')}`;
        text += `\n  Replied:     ${replied}`;
        text += `\n  Interested:  ${n('interested')}`;
        text += `\n  Opted out:   ${n('optedOut')}`;
        text += `\n\nReply rate: ${replyRate}`;

        const discoveryError = pick(campaign, 'discovery_error', 'discoveryError');
        if (discoveryError) text += `\n\nDiscovery error: ${discoveryError}`;

        text += `\n\nQualified leads await human approval. Review them with dm_leads_list (state="qualified") and approve with dm_lead_approve.`;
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
    'dm_leads_list',
    'List leads in a campaign, optionally filtered by state (e.g. "qualified" for the human-approval queue, "approved", "sent", "replied"). Shows each lead\'s handle, AI score, qualification reason, and the drafted or approved message. Read-only. Approving a lead is a separate step (dm_lead_approve).',
    {
      campaign_id: z.string().describe('The campaign ID.'),
      state: z.enum([
        'found', 'filtered_out', 'shortlisted', 'qualified', 'rejected',
        'approved', 'skipped', 'queued', 'sent', 'unreachable',
        'replied', 'interested', 'not_interested', 'opted_out', 'closed_won',
      ]).optional().describe('Filter by lead state. Use "qualified" to see the leads waiting for human approval.'),
      page: z.number().int().min(1).optional().describe('Page number (default 1).'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ campaign_id, state, page }) => {
      try {
        const data = asRecord(await client.listDmLeads(campaign_id, { state, page }));
        const raw = pick(data, 'leads', 'data');
        const leads = Array.isArray(raw) ? (raw as Json[]) : [];
        if (leads.length === 0) {
          return { content: [{ type: 'text' as const, text: state ? `No leads in state "${state}".` : 'No leads found.' }] };
        }
        const list = leads.map((l) => formatLead(asRecord(l))).join('\n\n');
        const pg = asRecord(pick(data, 'pagination'));
        let footer = '';
        if (Object.keys(pg).length) {
          const p = pick(pg, 'page') ?? 1;
          const pages = pick(pg, 'pages', 'total_pages');
          const total = pick(pg, 'total', 'total_count');
          footer = `\n\nPage ${p}${pages ? `/${pages}` : ''}${total !== undefined ? ` (${total} total)` : ''}`;
        }
        const hint = state === 'qualified' ? '\n\nApprove a lead to queue it for sending: dm_lead_approve.' : '';
        return { content: [{ type: 'text' as const, text: `Leads${state ? ` [${state}]` : ''}:\n\n${list}${footer}${hint}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'dm_lead_approve',
    `Approve a qualified lead so its DM is queued for sending. This is the human-in-the-loop approval step. Optionally override the AI-drafted message with your own final_message. Approving does not send immediately: the OpenTweet scheduler drips approved DMs out within the campaign's active hours under daily and per-account rate limits, and honors opt-outs and suppression. Keep messages plain and personal, with no links or em dashes.`,
    {
      campaign_id: z.string().describe('The campaign ID.'),
      lead_id: z.string().describe('The lead ID to approve (from dm_leads_list).'),
      final_message: z.string().max(1000).optional().describe('Optional final DM text to send instead of the AI draft. No links, no em dashes; keep under 280 characters for reliable delivery.'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async ({ campaign_id, lead_id, final_message }) => {
      try {
        const data = asRecord(await client.updateDmLead(campaign_id, lead_id, {
          action: 'approve',
          final_message,
        }));
        const lead = asRecord(pick(data, 'lead') ?? data);
        return {
          content: [{
            type: 'text' as const,
            text: `Lead approved and queued for drip sending.\n\n${formatLead(lead)}\n\nThe scheduler will send this within the campaign's active hours, respecting daily and per-account rate limits. Track delivery with dm_leads_list (state="sent") and replies with dm_inbox_list.`,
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
    'dm_inbox_list',
    'List reply conversations for a campaign, grouped by lead: the outbound DMs that were sent and any inbound replies, with reply classification (interested, question, not interested, opt-out). Read-only. Replies are polled periodically by OpenTweet.',
    {
      campaign_id: z.string().describe('The campaign ID.'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ campaign_id }) => {
      try {
        const data = asRecord(await client.getDmInbox(campaign_id));
        const raw = pick(data, 'conversations', 'inbox', 'data');
        const convos = Array.isArray(raw) ? (raw as Json[]) : [];
        if (convos.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No conversations yet. Replies appear here once sent leads respond.' }] };
        }
        const blocks = convos.map((raw) => {
          const c = asRecord(raw);
          const lead = asRecord(pick(c, 'lead') ?? c);
          const handle = pick(lead, 'handle') ?? pick(c, 'handle') ?? '?';
          const tag = pick(c, 'reply_tag', 'replyTag', 'tag');
          const eventsRaw = pick(c, 'events', 'messages');
          const events = Array.isArray(eventsRaw) ? (eventsRaw as Json[]) : [];
          let block = `@${handle}${tag ? ` [${tag}]` : ''}`;
          for (const ev of events) {
            const e = asRecord(ev);
            const dir = pick(e, 'direction') === 'inbound' ? '<-' : '->';
            block += `\n    ${dir} ${pick(e, 'text') ?? ''}`;
          }
          return block;
        });
        return { content: [{ type: 'text' as const, text: `Conversations (${convos.length}):\n\n${blocks.join('\n\n')}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );
}
