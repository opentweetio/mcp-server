import type {
  OpenTweetConfig,
  PaginatedResponse,
  Post,
  AccountStatus,
  AnalyticsOverview,
  UploadResponse,
  XAccountInfo,
} from './types.js';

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
      throw new Error(details ? `${errorMessage} — ${details}` : errorMessage);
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
    auto_retweet_enabled?: boolean;
    auto_retweet_offset_minutes?: number;
  }): Promise<{ success: boolean; count: number; posts: Post[]; message?: string }> {
    return this.request('POST', '/posts', data as unknown as Record<string, unknown>);
  }

  async createBatchPosts(posts: Array<{
    text: string;
    category?: string;
    scheduled_date?: string;
    is_thread?: boolean;
    thread_tweets?: string[];
    media_urls?: string[];
  }>): Promise<{ success: boolean; count: number; posts: Post[] }> {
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
  }): Promise<Post> {
    return this.request<Post>('PUT', `/posts/${id}`, data as unknown as Record<string, unknown>);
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
  }> {
    const body: Record<string, unknown> = {
      schedules,
      community_id: communityId,
      share_with_followers: shareWithFollowers,
    };
    if (xAccountId) body.x_account_id = xAccountId;
    return this.request('POST', '/posts/batch-schedule', body);
  }

  // Account
  async getAccountStatus(): Promise<AccountStatus> {
    return this.request<AccountStatus>('GET', '/me');
  }

  async listAccounts(): Promise<{ accounts: XAccountInfo[] }> {
    return this.request<{ accounts: XAccountInfo[] }>('GET', '/accounts');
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

  async getBestTimes(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('GET', '/analytics/best-times');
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

  // Upload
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
}
