import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

// Human-readable tool titles. ChatGPT shows these in its tool-call UI, and the
// plugin review asks for one on every tool.
const TOOL_TITLES: Record<string, string> = {
  opentweet_create_tweet: 'Create post',
  opentweet_create_thread: 'Create thread',
  opentweet_list_tweets: 'List posts',
  opentweet_get_tweet: 'Get post',
  opentweet_update_tweet: 'Update post',
  opentweet_delete_tweet: 'Delete post',
  opentweet_publish_tweet: 'Publish post now',
  opentweet_schedule_tweet: 'Schedule post',
  opentweet_batch_schedule: 'Schedule several posts',
  opentweet_get_link_forecast: 'Forecast link reach',
  opentweet_set_link_rule: 'Set link rule',
  opentweet_get_analytics: 'Get posting analytics',
  opentweet_get_account: 'Get account',
  opentweet_list_accounts: 'List connected accounts',
  opentweet_list_platforms: 'List platforms',
  opentweet_upload_media: 'Upload media',
  opentweet_generate_image: 'Generate image',
  opentweet_generate_video: 'Generate video',
  opentweet_get_evergreen_settings: 'Get evergreen settings',
  opentweet_update_evergreen_settings: 'Update evergreen settings',
  opentweet_list_evergreen_posts: 'List evergreen posts',
  opentweet_add_to_evergreen: 'Add post to evergreen',
  opentweet_get_evergreen_post: 'Get evergreen post',
  opentweet_update_evergreen_post: 'Update evergreen post',
  opentweet_remove_from_evergreen: 'Remove post from evergreen',
  opentweet_get_evergreen_history: 'Get evergreen history',
  opentweet_create_article: 'Create X Article',
  opentweet_list_articles: 'List X Articles',
  opentweet_get_article: 'Get X Article',
  opentweet_update_article: 'Update X Article',
  opentweet_publish_article: 'Publish X Article',
  opentweet_delete_article: 'Delete X Article',
  opentweet_search_inspiration: 'Search inspiration',
  opentweet_repurpose_tweet: 'Repurpose post',
  opentweet_get_best_times: 'Get best posting times',
  opentweet_analyze_best_times: 'Analyze best posting times',
  opentweet_get_top_posts: 'Get top posts',
  opentweet_get_content_gaps: 'Get content gaps',
  opentweet_get_profile_growth: 'Get profile growth',
  dm_campaign_create: 'Create DM campaign',
  dm_campaign_list: 'List DM campaigns',
  dm_campaign_report: 'Get DM campaign report',
  dm_leads_list: 'List DM leads',
  dm_lead_approve: 'Approve DM lead',
  dm_inbox_list: 'List DM inbox',
  opentweet_import_csv: 'Import posts from CSV',
  opentweet_import_pdf_article: 'Import PDF as X Article',
  opentweet_team_info: 'Get team info',
  opentweet_list_team_members: 'List team members',
  opentweet_invite_team_member: 'Invite team member',
  opentweet_update_team_member: 'Update team member',
  opentweet_remove_team_member: 'Remove team member',
  opentweet_update_workspace: 'Update workspace',
  opentweet_list_pending_approvals: 'List posts awaiting approval',
  opentweet_approve_post: 'Approve post',
  opentweet_reject_post: 'Reject post',
};

const REQUIRED_HINTS = ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const;

/**
 * Sets each tool's title and checks that every tool declares the three hints
 * as explicit booleans. Throws at startup when a new tool skips either, so a
 * missing annotation never reaches the ChatGPT plugin review.
 */
export function finalizeTools(server: McpServer): void {
  // The SDK keeps registered tools in a private map; update() is public.
  const tools = (server as unknown as {
    _registeredTools: Record<string, { title?: string; annotations?: Record<string, unknown>; update(u: { title?: string; annotations?: Record<string, unknown> }): void }>;
  })._registeredTools;
  const problems: string[] = [];
  for (const [name, tool] of Object.entries(tools)) {
    const title = TOOL_TITLES[name];
    // Both places: MCP clients read the tool's title, the Claude directory
    // reads annotations.title.
    if (title) tool.update({ title, annotations: { ...tool.annotations, title } });
    else problems.push(`${name}: no title in TOOL_TITLES`);
    for (const hint of REQUIRED_HINTS) {
      if (typeof tool.annotations?.[hint] !== 'boolean') problems.push(`${name}: ${hint} is not an explicit boolean`);
    }
  }
  if (problems.length) throw new Error(`Tool metadata is incomplete:\n${problems.join('\n')}`);
}
