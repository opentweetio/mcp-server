import type {
  OpenTweetConfig,
  PaginatedResponse,
  Post,
  AccountStatus,
  AnalyticsOverview,
  UploadResponse,
  XAccountInfo,
  GeneratedImage,
  VideoJob,
  PlatformId,
  PostResult,
  RawPlatformsStatus,
  CsvScheduleOption,
  CsvImportResult,
  LinkWarning,
  LinkForecast,
  LinkLimitRule,
  TeamAccess,
  TeamInfo,
  TeamMember,
  TeamMembersResponse,
  ReviewListResponse,
  ReviewPost,
} from './types.js';

export type { CsvImportResult } from './types.js';

/** A non-2xx API response. message stays the API's error text; status, code and body ride along. */
export class OpenTweetApiError extends Error {
  status: number;
  code?: string;
  body: Record<string, unknown>;
  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message);
    this.name = 'OpenTweetApiError';
    this.status = status;
    this.code = typeof body.code === 'string' ? body.code : undefined;
    this.body = body;
  }
}

export class OpenTweetClient {
  private apiKey: string;
  private baseUrl: string;

  constructor(config: OpenTweetConfig) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
  }

  private async request<T>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    isFormData?: boolean
  ): Promise<T> {
    const url = `${this.baseUrl}/api/v1${path}`;
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.apiKey}`,
    };

    if (!isFormData) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body && !isFormData ? JSON.stringify(body) : (body as unknown as BodyInit),
    });

    const data = await response.json();

    if (!response.ok) {
      const errorMessage = data.error || `API error: ${response.status}`;
      const details = data.details
        ? Array.isArray(data.details)
          ? data.details.join('; ')
          : data.details
        : '';
      // Team denials (403) carry a code an agent can act on: keep it in the message.
      const withCode = response.status === 403 && data.code ? `${errorMessage} (code: ${data.code})` : errorMessage;
      throw new OpenTweetApiError(details ? `${withCode} — ${details}` : withCode, response.status, data);
    }

    return data as T;
  }

  // Posts
  async listPosts(params: {
    status?: string;
    page?: number;
    limit?: number;
    x_account_id?: string;
  } = {}): Promise<PaginatedResponse<Post>> {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.set('status', params.status);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<PaginatedResponse<Post>>('GET', `/posts${qs ? `?${qs}` : ''}`);
  }

  async getPost(id: string): Promise<Post> {
    return this.request<Post>('GET', `/posts/${id}`);
  }

  async createPost(data: {
    text: string;
    category?: string;
    scheduled_date?: string;
    is_thread?: boolean;
    thread_tweets?: string[];
    media_urls?: string[];
    thread_media?: string[][];
    community_id?: string;
    share_with_followers?: boolean;
    publish_now?: boolean;
    x_account_id?: string;
    platforms?: PlatformId[];
    auto_retweet_enabled?: boolean;
    auto_retweet_offset_minutes?: number;
    auto_unretweet_after_minutes?: number;
    // Team contributors: submit the post for approval (else it is saved as a draft).
    submit?: boolean;
    preferred_at?: string;
  }): Promise<{
    success: boolean;
    count: number;
    posts: Post[];
    message?: string;
    link_warning?: LinkWarning;
    // publish_now with the link rule 'reschedule' and no link posts left (HTTP 202)
    code?: string;
    post_id?: string;
    status?: string;
    scheduled_date?: string | null;
  }> {
    return this.request('POST', '/posts', data as unknown as Record<string, unknown>);
  }

  async createBatchPosts(posts: Array<{
    text: string;
    category?: string;
    scheduled_date?: string;
    is_thread?: boolean;
    thread_tweets?: string[];
    media_urls?: string[];
    platforms?: PlatformId[];
  }>): Promise<{ success: boolean; count: number; posts: Post[]; link_warning?: LinkWarning }> {
    return this.request('POST', '/posts', { posts } as unknown as Record<string, unknown>);
  }

  async updatePost(id: string, data: {
    text?: string;
    category?: string;
    scheduled_date?: string | null;
    is_thread?: boolean;
    thread_tweets?: string[];
    media_urls?: string[];
    thread_media?: string[][];
    community_id?: string;
    share_with_followers?: boolean;
    auto_retweet_enabled?: boolean;
    auto_retweet_offset_minutes?: number;
    // Team contributors: true submits / resubmits, false withdraws a submission.
    submit?: boolean;
    preferred_at?: string | null;
  }): Promise<Post & { link_warning?: LinkWarning }> {
    return this.request<Post & { link_warning?: LinkWarning }>('PUT', `/posts/${id}`, data as unknown as Record<string, unknown>);
  }

  async deletePost(id: string, deleteFromX: boolean = true): Promise<{ success: boolean; message: string; x_deleted?: boolean; x_delete_error?: string }> {
    const query = deleteFromX ? '' : '?delete_from_x=false';
    return this.request('DELETE', `/posts/${id}${query}`);
  }

  async schedulePost(id: string, scheduledDate: string): Promise<{
    success: boolean;
    id: string;
    text: string;
    scheduled_date: string;
    message: string;
    link_warning?: LinkWarning;
  }> {
    return this.request('POST', `/posts/${id}/schedule`, { scheduled_date: scheduledDate });
  }

  async publishPost(id: string): Promise<{
    success: boolean;
    id: string;
    status: string;
    text: string;
    x_post_id: string;
    url: string;
    posted_date: string;
    message: string;
    platforms?: PlatformId[];
    results?: PostResult[];
    // Link rule 'reschedule' with no link posts left (HTTP 202): not published, moved.
    code?: string;
    scheduled_date?: string | null;
  }> {
    return this.request('POST', `/posts/${id}/publish`);
  }

  async batchSchedule(schedules: Array<{
    post_id: string;
    scheduled_date: string;
  }>, communityId?: string, shareWithFollowers?: boolean, xAccountId?: string): Promise<{
    success: boolean;
    message: string;
    scheduled: Array<{ id: string; text: string; scheduled_date: string }>;
    errors?: Array<{ post_id: string; error: string }>;
    link_warning?: LinkWarning;
  }> {
    const body: Record<string, unknown> = {
      schedules,
      community_id: communityId,
      share_with_followers: shareWithFollowers,
    };
    if (xAccountId) body.x_account_id = xAccountId;
    return this.request('POST', '/posts/batch-schedule', body);
  }

  async importCsv(input: {
    csv: string;
    prompt: string;
    schedule?: CsvScheduleOption;
    timezone?: string;
    group_name?: string;
    x_account_id?: string;
  }): Promise<CsvImportResult> {
    const body: Record<string, unknown> = { csv: input.csv, prompt: input.prompt };
    if (input.schedule) body.schedule = input.schedule;
    if (input.timezone) body.timezone = input.timezone;
    if (input.group_name) body.group_name = input.group_name;
    if (input.x_account_id) body.x_account_id = input.x_account_id;
    return this.request('POST', '/posts/import-csv', body);
  }

  // Link posts: forecast against the link allowance, and the rule for running out
  async getLinkForecast(): Promise<LinkForecast> {
    return this.request<LinkForecast>('GET', '/link-forecast');
  }

  async getLinkRule(): Promise<{ link_limit_rule: LinkLimitRule; description: string; options: Array<{ id: LinkLimitRule; label: string; description: string }> }> {
    return this.request('GET', '/settings/link-limit');
  }

  async setLinkRule(rule: LinkLimitRule): Promise<{ success: boolean; link_limit_rule: LinkLimitRule; description: string }> {
    return this.request('PUT', '/settings/link-limit', { link_limit_rule: rule });
  }

  // Account
  async getAccountStatus(): Promise<AccountStatus> {
    return this.request<AccountStatus>('GET', '/me');
  }

  async listAccounts(): Promise<{ accounts: XAccountInfo[] }> {
    return this.request<{ accounts: XAccountInfo[] }>('GET', '/accounts');
  }

  async getCrossPosting(): Promise<RawPlatformsStatus> {
    return this.request<RawPlatformsStatus>('GET', '/cross-posting');
  }

  // Analytics
  async getAnalyticsOverview(xAccountId?: string): Promise<AnalyticsOverview> {
    const qs = xAccountId ? `?x_account_id=${xAccountId}` : '';
    return this.request<AnalyticsOverview>('GET', `/analytics/overview${qs}`);
  }

  async getTweetAnalytics(params: {
    period?: string;
    sort_by?: string;
    limit?: number;
    x_account_id?: string;
  } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.period) searchParams.set('period', params.period);
    if (params.sort_by) searchParams.set('sort_by', params.sort_by);
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/analytics/tweets${qs ? `?${qs}` : ''}`);
  }

  async getBestTimes(xAccountId?: string): Promise<Record<string, unknown>> {
    const qs = xAccountId ? `?x_account_id=${xAccountId}` : '';
    return this.request<Record<string, unknown>>('GET', `/analytics/best-times${qs}`);
  }

  async analyzeBestTimes(xAccountId?: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(
      'POST',
      '/analytics/best-times/analyze',
      xAccountId ? { x_account_id: xAccountId } : undefined
    );
  }

  async getTopPosts(params: {
    sort?: string;
    days?: number;
    limit?: number;
    min_impressions?: number;
    min_likes?: number;
    since?: string;
    until?: string;
    x_account_id?: string;
  } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.sort) searchParams.set('sort', params.sort);
    if (params.min_likes !== undefined) searchParams.set('min_likes', String(params.min_likes));
    if (params.since) searchParams.set('since', params.since);
    if (params.until) searchParams.set('until', params.until);
    if (params.days !== undefined) searchParams.set('days', String(params.days));
    if (params.limit !== undefined) searchParams.set('limit', String(params.limit));
    if (params.min_impressions !== undefined) searchParams.set('min_impressions', String(params.min_impressions));
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/analytics/top-posts${qs ? `?${qs}` : ''}`);
  }

  async getContentGap(xAccountId?: string): Promise<Record<string, unknown>> {
    const qs = xAccountId ? `?x_account_id=${xAccountId}` : '';
    return this.request<Record<string, unknown>>('GET', `/analytics/content-gap${qs}`);
  }

  async getProfileGrowth(params: { days?: number; x_account_id?: string } = {}): Promise<Record<string, unknown>> {
    const sp = new URLSearchParams();
    if (params.days !== undefined) sp.set('days', String(params.days));
    if (params.x_account_id) sp.set('x_account_id', params.x_account_id);
    const qs = sp.toString();
    return this.request<Record<string, unknown>>('GET', `/analytics/profile-growth${qs ? `?${qs}` : ''}`);
  }

  // Evergreen Queue
  async getEvergreenSettings(xAccountId?: string): Promise<Record<string, unknown>> {
    const qs = xAccountId ? `?x_account_id=${xAccountId}` : '';
    return this.request<Record<string, unknown>>('GET', `/evergreen/settings${qs}`);
  }

  async updateEvergreenSettings(data: {
    enabled?: boolean;
    posts_per_day?: number;
    posting_times?: string[];
    default_cooldown_days?: number;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('PUT', '/evergreen/settings', data as unknown as Record<string, unknown>);
  }

  async listEvergreenPosts(params: {
    page?: number;
    limit?: number;
    paused?: string;
    x_account_id?: string;
  } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.paused) searchParams.set('paused', params.paused);
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/evergreen/posts${qs ? `?${qs}` : ''}`);
  }

  async addEvergreenPost(data: {
    post_id?: string;
    text?: string;
    category?: string;
    cooldown_days?: number;
    is_thread?: boolean;
    thread_tweets?: string[];
    media_urls?: string[];
    x_account_id?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', '/evergreen/posts', data as unknown as Record<string, unknown>);
  }

  async getEvergreenPost(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', `/evergreen/posts/${id}`);
  }

  async updateEvergreenPost(id: string, data: {
    cooldown_days?: number | null;
    paused?: boolean;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('PUT', `/evergreen/posts/${id}`, data as unknown as Record<string, unknown>);
  }

  async removeEvergreenPost(id: string): Promise<{ success: boolean; message: string; id: string }> {
    return this.request('DELETE', `/evergreen/posts/${id}`);
  }

  async getEvergreenHistory(params: {
    page?: number;
    limit?: number;
    source_id?: string;
    x_account_id?: string;
  } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.source_id) searchParams.set('source_id', params.source_id);
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/evergreen/history${qs ? `?${qs}` : ''}`);
  }

  // Articles (long-form X posts)
  async listArticles(params: {
    status?: string;
    page?: number;
    limit?: number;
    x_account_id?: string;
  } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.set('status', params.status);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.x_account_id) searchParams.set('x_account_id', params.x_account_id);
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/articles${qs ? `?${qs}` : ''}`);
  }

  async getArticle(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', `/articles/${id}`);
  }

  async createArticle(data: {
    title: string;
    content_markdown: string;
    cover_image_url?: string;
    scheduled_date?: string;
    publish_now?: boolean;
    x_account_id?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', '/articles', data as unknown as Record<string, unknown>);
  }

  async updateArticle(id: string, data: {
    title?: string;
    content_markdown?: string;
    cover_image_url?: string;
    scheduled_date?: string | null;
    x_account_id?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('PUT', `/articles/${id}`, data as unknown as Record<string, unknown>);
  }

  async deleteArticle(id: string): Promise<{ success: boolean }> {
    return this.request('DELETE', `/articles/${id}`);
  }

  async publishArticle(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', `/articles/${id}/publish`);
  }

  /** Starts a PDF import. Returns 202 with the draft; poll getArticle until generating is false. */
  async importPdfArticle(input:
    | { pdf_url: string; x_account_id?: string }
    | { file: Buffer; file_name: string; x_account_id?: string }
  ): Promise<Record<string, unknown>> {
    if ('pdf_url' in input) {
      return this.request<Record<string, unknown>>('POST', '/articles/import-pdf', input as unknown as Record<string, unknown>);
    }
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(input.file)], { type: 'application/pdf' }), input.file_name);
    if (input.x_account_id) form.append('x_account_id', input.x_account_id);
    return this.request<Record<string, unknown>>('POST', '/articles/import-pdf', form as unknown as Record<string, unknown>, true);
  }

  // Inspiration
  async searchInspiration(queryString: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', `/inspiration/search?${queryString}`);
  }

  async repurposeInspiration(data: {
    tweet_text: string;
    tweet_author?: string;
    instructions?: string;
    tone?: string;
    save_as_draft?: boolean;
    x_account_id?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', '/inspiration/repurpose', data as unknown as Record<string, unknown>);
  }

  // DM Campaigns (Advanced + Agency plans)
  async listDmCampaigns(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', '/dm-campaigns');
  }

  async createDmCampaign(data: {
    name: string;
    x_account_id: string;
    sources: Array<{ type: string; value: string; max_candidates?: number }>;
    icp_prompt: string;
    message_brief: {
      offer: string;
      tone?: string;
      cta?: string;
      follow_up_enabled?: boolean;
      follow_up_after_days?: number;
    };
    limits?: {
      dms_per_day?: number;
      active_hours_start?: number;
      active_hours_end?: number;
      timezone?: string;
    };
    rules_filter?: {
      followers_min?: number;
      followers_max?: number;
      bio_include?: string[];
      bio_exclude?: string[];
      languages?: string[];
      active_within_days?: number;
    };
    score_threshold?: number;
    accepted_policy_at?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', '/dm-campaigns', data as unknown as Record<string, unknown>);
  }

  async getDmCampaign(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', `/dm-campaigns/${id}`);
  }

  async discoverDmCampaign(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('POST', `/dm-campaigns/${id}/discover`);
  }

  async listDmLeads(id: string, params: { state?: string; page?: number } = {}): Promise<Record<string, unknown>> {
    const searchParams = new URLSearchParams();
    if (params.state) searchParams.set('state', params.state);
    if (params.page) searchParams.set('page', String(params.page));
    const qs = searchParams.toString();
    return this.request<Record<string, unknown>>('GET', `/dm-campaigns/${id}/leads${qs ? `?${qs}` : ''}`);
  }

  async updateDmLead(id: string, leadId: string, data: {
    action: 'approve' | 'skip' | 'edit';
    final_message?: string;
  }): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('PATCH', `/dm-campaigns/${id}/leads/${leadId}`, data as unknown as Record<string, unknown>);
  }

  async getDmInbox(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', `/dm-campaigns/${id}/inbox`);
  }

  // Generate
  async generateImage(prompt: string, aspectRatio?: string, resolution?: '1k' | '2k'): Promise<GeneratedImage> {
    return this.request<GeneratedImage>('POST', '/generate/image', { prompt, aspect_ratio: aspectRatio, resolution });
  }

  async generateVideo(prompt: string, aspectRatio?: string, resolution?: '480p' | '720p', duration?: number): Promise<VideoJob> {
    return this.request<VideoJob>('POST', '/generate/video', {
      prompt,
      aspect_ratio: aspectRatio,
      resolution,
      duration,
    });
  }

  async getVideoStatus(jobId: string): Promise<VideoJob> {
    return this.request<VideoJob>('GET', `/generate/video/${jobId}`);
  }

  // Upload
  /** The OpenTweet API fetches the URL itself (public hosts only) and stores the media. */
  async uploadMediaFromUrl(sourceUrl: string, fileName?: string): Promise<UploadResponse> {
    const response = await fetch(`${this.baseUrl}/api/v1/upload`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: sourceUrl, ...(fileName && { file_name: fileName }) }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Upload failed: ${response.status}`);
    }
    return data as UploadResponse;
  }

  async uploadMedia(fileBuffer: Buffer, fileName: string, mimeType: string): Promise<UploadResponse> {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
    formData.append('file', blob, fileName);

    const url = `${this.baseUrl}/api/v1/upload`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: formData,
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Upload failed: ${response.status}`);
    }
    return data as UploadResponse;
  }

  // Team workspaces (Agency)
  async getTeamInfo(): Promise<TeamInfo> {
    return this.request<TeamInfo>('GET', '/team');
  }

  async updateWorkspace(data: { name?: string | null; logo_url?: string | null }): Promise<{ name: string; customName: string | null; defaultName: string; logoUrl: string | null }> {
    return this.request('PATCH', '/team', data as unknown as Record<string, unknown>);
  }

  async listTeamMembers(): Promise<TeamMembersResponse> {
    return this.request<TeamMembersResponse>('GET', '/team/members');
  }

  async inviteTeamMember(data: {
    email: string;
    role: 'admin' | 'editor' | 'contributor';
    access: TeamAccess | { all: true };
    confirm_charge?: boolean;
  }): Promise<{ member: TeamMember }> {
    return this.request('POST', '/team/members', data as unknown as Record<string, unknown>);
  }

  async updateTeamMember(id: string, data: {
    role?: 'admin' | 'editor' | 'contributor';
    access?: TeamAccess | { all: true };
  }): Promise<{ member: TeamMember }> {
    return this.request('PATCH', `/team/members/${id}`, data as unknown as Record<string, unknown>);
  }

  async removeTeamMember(id: string): Promise<{ ok: true }> {
    return this.request('DELETE', `/team/members/${id}`);
  }

  async listTeamReviews(params: { status?: 'submitted' | 'mine'; cursor?: string } = {}): Promise<ReviewListResponse> {
    const searchParams = new URLSearchParams();
    if (params.status) searchParams.set('status', params.status);
    if (params.cursor) searchParams.set('cursor', params.cursor);
    const qs = searchParams.toString();
    return this.request<ReviewListResponse>('GET', `/team/reviews${qs ? `?${qs}` : ''}`);
  }

  async reviewPost(postId: string, data: {
    action: 'approve' | 'reject';
    scheduled_date?: string;
    note?: string;
  }): Promise<{ post: ReviewPost; scheduledFor: string | null }> {
    return this.request('POST', `/team/reviews/${postId}`, data as unknown as Record<string, unknown>);
  }
}
