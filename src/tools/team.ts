import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetApiError, OpenTweetClient } from '../api-client.js';
import type { ReviewPost, TeamAccess, TeamMember } from '../types.js';

// Team workspaces (Agency plan). A key or MCP connection created by a team member acts
// as that member: their role (admin, editor, contributor) and their connected accounts.

const roleSchema = z.enum(['admin', 'editor', 'contributor']);

const accessSchema = z
  .object({
    all: z.boolean().describe('true = every current and future connected account'),
    x_account_ids: z.array(z.string()).optional().describe('X account ids (when all is false)'),
    bluesky_account_ids: z.array(z.string()).optional().describe('Bluesky account ids (when all is false)'),
    linkedin_account_ids: z.array(z.string()).optional().describe('LinkedIn account ids (when all is false)'),
  })
  .describe('Which connected accounts the member may use. Account ids come from opentweet_team_info.');

function toAccess(a: z.infer<typeof accessSchema>): TeamAccess {
  return a.all
    ? { all: true, xAccountIds: [], blueskyAccountIds: [], linkedInAccountIds: [] }
    : { all: false, xAccountIds: a.x_account_ids ?? [], blueskyAccountIds: a.bluesky_account_ids ?? [], linkedInAccountIds: a.linkedin_account_ids ?? [] };
}

function accessLabel(a: TeamAccess): string {
  if (a.all) return 'all accounts';
  const parts = [
    a.xAccountIds.length ? `X: ${a.xAccountIds.join(', ')}` : '',
    a.blueskyAccountIds.length ? `Bluesky: ${a.blueskyAccountIds.join(', ')}` : '',
    a.linkedInAccountIds.length ? `LinkedIn: ${a.linkedInAccountIds.join(', ')}` : '',
  ].filter(Boolean);
  return parts.join('; ') || 'no accounts';
}

function memberLine(m: TeamMember): string {
  const status = m.status === 'invited'
    ? (m.expired ? 'invite expired' : 'invited')
    : m.suspended ? `suspended (${m.suspendedReason === 'seat' ? 'no seat' : 'plan inactive'})` : 'active';
  return `- ${m.name ? `${m.name} <${m.email}>` : m.email} | ${m.role} | ${status} | ${accessLabel(m.access)} | id: ${m.id}`;
}

function reviewLine(p: ReviewPost): string {
  const text = p.post_text.length > 140 ? `${p.post_text.slice(0, 140)}...` : p.post_text;
  let line = `- ${p.id} [${p.submissionState}] "${text}"`;
  if (p.preferredAt) line += ` | preferred: ${p.preferredAt}`;
  if (p.submittedAt) line += ` | submitted: ${p.submittedAt}`;
  if (p.reviewNote) line += ` | note: ${p.reviewNote}`;
  return line;
}

function errorResult(error: unknown) {
  return { content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }], isError: true };
}

export function registerTeamTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_team_info',
    'Show who this connection acts as: the workspace, the role in it (owner, admin, editor or contributor), what that role may do, ' +
    'and the connected accounts it may use. Call this first in a team workspace: a contributor can only create drafts and submit them for approval.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const t = await client.getTeamInfo();
        const can = Object.entries(t.capabilities).filter(([, v]) => v).map(([k]) => k);
        let text = `Workspace: ${t.workspace.name}${t.workspace.isOwn ? ' (own account)' : ''}\nRole: ${t.role}\n`;
        text += `Account access: ${accessLabel(t.access)}\nCan: ${can.join(', ') || 'nothing'}\n`;
        if (t.capabilities.approve) text += `Submissions waiting for review: ${t.pendingReviews}\n`;
        text += `\nAccounts this connection can use:`;
        for (const a of t.accounts.x) text += `\n- X @${a.handle}${a.is_primary ? ' (primary)' : ''} | id: ${a.id}`;
        for (const a of t.accounts.bluesky) text += `\n- Bluesky @${a.handle} | id: ${a.id}`;
        for (const a of t.accounts.linkedin) text += `\n- LinkedIn ${a.name} | id: ${a.id}`;
        if (!t.accounts.x.length && !t.accounts.bluesky.length && !t.accounts.linkedin.length) text += '\n- none connected';
        if (t.role === 'contributor') {
          text += '\n\nAs a contributor: create posts with submit_for_approval: true (optional preferred_at). Scheduling, publishing and deleting are not allowed.';
        }
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_list_team_members',
    'List the workspace owner, team members, pending invites and seats (10 included, then $9/month per member). Admins and the owner only.',
    {},
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async () => {
      try {
        const r = await client.listTeamMembers();
        const s = r.seats;
        let text = `Owner: ${r.owner.name}${r.owner.email ? ` <${r.owner.email}>` : ''}\n`;
        text += `Seats: ${s.used} used of ${s.included} included + ${s.paid} paid ($${s.pricePerSeatUsd}/${s.interval === 'annual' ? 'year' : 'month'} each)`;
        if (s.blockedReason) text += ` | ${s.blockedReason}`;
        text += `\n\nMembers (${r.members.length}):`;
        text += r.members.length ? `\n${r.members.map(memberLine).join('\n')}` : '\n- none yet';
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_invite_team_member',
    'Invite someone to the workspace by email with a role and account access. Admins and the owner only. ' +
    'Up to 10 members are included. Beyond that each member costs $9/month (charged now, prorated): the first call returns the price, ' +
    'then ask the user and call again with confirm_charge: true only after they agree.',
    {
      email: z.string().email().describe('Email of the person to invite. They sign in with this email to accept.'),
      role: roleSchema.describe('admin: everything except billing. editor: content, scheduling, publishing. contributor: drafts for approval only.'),
      access: accessSchema.optional().describe('Accounts the member may use. Defaults to all accounts.'),
      confirm_charge: z.boolean().optional().describe('Set true only after the user agreed to pay for an extra seat.'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async ({ email, role, access, confirm_charge }) => {
      try {
        const r = await client.inviteTeamMember({ email, role, access: access ? toAccess(access) : { all: true }, ...(confirm_charge ? { confirm_charge: true } : {}) });
        return { content: [{ type: 'text' as const, text: `Invite sent to ${r.member.email} as ${r.member.role} (${accessLabel(r.member.access)}). It expires in 7 days.\nid: ${r.member.id}` }] };
      } catch (error) {
        if (error instanceof OpenTweetApiError && error.code === 'seat_charge_required') {
          const seats = (error.body.seats || {}) as { paidAfter?: number; pricePerSeatUsd?: number; interval?: string; preview?: { chargeNow?: number; nextInvoice?: number; currency?: string; nextInvoiceDate?: string | null } };
          const money = (v?: number) => (typeof v === 'number' ? `${(v / 100).toFixed(2)} ${seats.preview?.currency || 'USD'}` : null);
          let text = `Not invited yet: the workspace has used its 10 included members. This member needs a paid seat at $${seats.pricePerSeatUsd ?? 9}/${seats.interval === 'annual' ? 'year' : 'month'}`;
          text += ` (paid seats after this: ${seats.paidAfter ?? '?'}).`;
          const now = money(seats.preview?.chargeNow);
          if (now) text += ` Charged now (prorated): ${now}.`;
          const next = money(seats.preview?.nextInvoice);
          if (next) text += ` Next invoice: ${next}${seats.preview?.nextInvoiceDate ? ` on ${seats.preview.nextInvoiceDate}` : ''}.`;
          text += '\nAsk the user to confirm, then call opentweet_invite_team_member again with confirm_charge: true.';
          return { content: [{ type: 'text' as const, text }] };
        }
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_update_team_member',
    "Change a team member's (or pending invite's) role and/or account access. Admins and the owner only. Takes effect on the member's next request, including their API keys.",
    {
      id: z.string().describe('Member id from opentweet_list_team_members'),
      role: roleSchema.optional(),
      access: accessSchema.optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async ({ id, role, access }) => {
      try {
        if (!role && !access) return errorResult(new Error('Pass role and/or access.'));
        const r = await client.updateTeamMember(id, { ...(role ? { role } : {}), ...(access ? { access: toAccess(access) } : {}) });
        return { content: [{ type: 'text' as const, text: `Updated.\n${memberLine(r.member)}` }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_remove_team_member',
    'Remove a team member or revoke a pending invite. Admins and the owner only. Their access and API keys stop at once and paid seats shrink. Confirm with the user first.',
    { id: z.string().describe('Member id from opentweet_list_team_members') },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ id }) => {
      try {
        await client.removeTeamMember(id);
        return { content: [{ type: 'text' as const, text: `Removed ${id}.` }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_update_workspace',
    'Rename the team workspace or set its logo (what members see when they switch workspaces). Admins and the owner only. ' +
    'For a logo, upload the image with opentweet_upload_media first and pass the URL it returns.',
    {
      name: z.string().max(60).nullable().optional().describe('New workspace name, max 60 characters. null resets it to the owner\'s name.'),
      logo_url: z.string().nullable().optional().describe('Logo URL returned by opentweet_upload_media (PNG, JPG or WebP). null removes the logo.'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async ({ name, logo_url }) => {
      try {
        const r = await client.updateWorkspace({ name, logo_url });
        const text = `Workspace: ${r.name}${r.customName ? '' : ' (the owner\'s name)'}\nLogo: ${r.logoUrl || 'none'}`;
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_list_pending_approvals',
    'List posts waiting for approval. For editors, admins and the owner: contributor submissions (status "submitted", the default). ' +
    'For contributors: their own drafts, submissions and rejected posts with the reviewer note (status "mine").',
    {
      status: z.enum(['submitted', 'mine']).optional().describe('"submitted": waiting for review (approvers). "mine": your own drafts and submissions.'),
      cursor: z.string().optional().describe('nextCursor from a previous call'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ status, cursor }) => {
      try {
        const r = await client.listTeamReviews({ status, cursor });
        let text = `Waiting for review: ${r.counts.submitted}\n`;
        text += r.posts.length ? r.posts.map(reviewLine).join('\n') : 'No posts.';
        if (r.nextCursor) text += `\n\nMore: call again with cursor "${r.nextCursor}".`;
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_approve_post',
    "Approve a contributor's submitted post and schedule it. Editors, admins and the owner only. Without scheduled_date it uses the contributor's " +
    'preferred time if still in the future, else the next open posting slot.',
    {
      post_id: z.string().describe('Post id from opentweet_list_pending_approvals'),
      scheduled_date: z.string().optional().describe('ISO 8601 future time to publish at'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ post_id, scheduled_date }) => {
      try {
        const r = await client.reviewPost(post_id, { action: 'approve', ...(scheduled_date ? { scheduled_date } : {}) });
        return { content: [{ type: 'text' as const, text: `Approved and scheduled for ${r.scheduledFor ?? r.post.scheduled_date}.\nID: ${r.post.id}` }] };
      } catch (error) {
        if (error instanceof OpenTweetApiError && error.code === 'no_slot') {
          return errorResult(new Error('No open posting slot. Call again with a scheduled_date.'));
        }
        return errorResult(error);
      }
    }
  );

  server.tool(
    'opentweet_reject_post',
    "Reject a contributor's submitted post with an optional note. Editors, admins and the owner only. The contributor sees the note and can edit and resubmit.",
    {
      post_id: z.string().describe('Post id from opentweet_list_pending_approvals'),
      note: z.string().max(500).optional().describe('What to change (up to 500 characters)'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async ({ post_id, note }) => {
      try {
        const r = await client.reviewPost(post_id, { action: 'reject', ...(note ? { note } : {}) });
        return { content: [{ type: 'text' as const, text: `Rejected.${note ? ` Note: ${note}` : ''}\nID: ${r.post.id}` }] };
      } catch (error) {
        return errorResult(error);
      }
    }
  );
}
