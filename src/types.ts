export interface OpenTweetConfig {
  apiKey: string;
  baseUrl: string;
}

export interface PaginatedResponse<T> {
  posts: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export type PlatformId = 'x' | 'bluesky' | 'linkedin';

/**
 * Per-network outcome for one post. `skipped` is not a failure: the post went
 * out, one target was dropped and the reason says why.
 *
 * The skip reason is read under both spellings so this client keeps working
 * whichever casing the API settles on.
 */
export interface PostResult {
  platform: PlatformId;
  status: 'published' | 'failed' | 'skipped';
  url?: string | null;
  error?: string;
  skipReason?: string;
  skip_reason?: string;
}

export interface Post {
  id: string;
  status: 'draft' | 'scheduled' | 'posted' | 'failed';
  category: string;
  text: string;
  scheduled_date: string | null;
  posted: boolean;
  posted_date: string | null;
  failed: boolean;
  failed_reason?: string;
  is_thread: boolean;
  thread_tweets?: string[];
  media_urls?: string[];
  thread_media?: string[][];
  community_id?: string;
  share_with_followers?: boolean;
  x_post_id?: string;
  x_account_id?: string | null;
  url?: string | null;
  platforms?: PlatformId[];
  results?: PostResult[];
  review_status?: string;
  metrics?: { likes: number; retweets: number; replies: number; quotes: number; bookmarks: number; impressions: number; last_synced_at: string | null } | null;
  auto_retweet_enabled?: boolean;
  auto_retweet_offset_minutes?: number | null;
  auto_retweet_scheduled_at?: string | null;
  auto_retweet_done?: boolean;
  auto_retweet_date?: string | null;
  auto_retweet_failed?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface XAccountInfo {
  id: string;
  x_handle: string;
  x_name: string;
  is_primary: boolean;
  nickname: string | null;
  x_subscription_type?: string;
  connected_at?: string;
  profile_image_url?: string | null;
}

export interface AccountStatus {
  authenticated: boolean;
  subscription: {
    has_access: boolean;
    status: string;
    is_trialing: boolean;
    trial_ends_at: string | null;
    current_period_ends_at: string | null;
  };
  limits: {
    can_post: boolean;
    posts_published_today: number;
    remaining_posts_today: number;
    daily_limit: number;
  } | null;
  stats: {
    total_posts: number;
    scheduled_posts: number;
    posted_posts: number;
    draft_posts: number;
  };
  accounts?: XAccountInfo[];
}

export interface AnalyticsOverview {
  stats: {
    total_posts_created: number;
    total_posts_published: number;
    total_posts_scheduled: number;
    publishing_rate: number;
    total_active_days: number;
    avg_posts_per_week: number;
    most_active_day: string;
    most_active_hour: number;
    total_characters_written: number;
    total_threads_created: number;
    total_media_posts: number;
  };
  streaks: {
    current: number;
    longest: number;
    last_posted_date: string | null;
    streak_start_date: string | null;
  };
  trends: {
    this_week: number;
    last_week: number;
    this_month: number;
    last_month: number;
    best_month: { month: string; count: number } | null;
  };
  categories: {
    name: string;
    count: number;
    percentage: number;
  }[];
  recent_activity: {
    last_7_days: number[];
    last_30_days: number[];
  };
}

export interface UploadResponse {
  url: string;
}

export interface ApiError {
  error: string;
  details?: string | string[];
  remaining?: number;
}

export interface GeneratedImage {
  url: string;
  prompt: string;
  aspect_ratio?: string;
  resolution?: string;
}

export interface VideoJob {
  job_id: string;
  status: 'processing' | 'completed' | 'failed';
  message?: string;
  url?: string;
  error?: string;
}

export interface PlatformAccountInfo {
  account_id: string;
  handle: string;
  display_name?: string;
  is_primary: boolean;
  /** This one account is dead even when the platform as a whole is usable. */
  disconnected: boolean;
}

export interface PlatformLimitsInfo {
  max_text_length?: number;
  text_unit?: string;
  max_images?: number;
  max_videos?: number;
  max_thread_parts?: number;
}

/**
 * `connected` means an account row exists. `usable` means we believe we can
 * publish right now. They differ: a dead Bluesky grant is connected, not usable,
 * and reporting only `connected` would tell the user everything is fine.
 */
export interface PlatformStatus {
  platform: PlatformId;
  /** The server's own display name for the network. */
  label?: string;
  connected: boolean;
  usable: boolean;
  needs_reconnect: boolean;
  accounts: PlatformAccountInfo[];
  limits?: PlatformLimitsInfo;
}

/**
 * `default_targets` is where a post that omits `platforms` is ATTEMPTED.
 * `deliverable_targets` is the subset that will actually land. A platform whose
 * account is unusable stays in `default_targets` on purpose: it gets attempted
 * and fails visibly, rather than being dropped and rolling up as a clean post.
 */
export interface PlatformsStatus {
  auto_cross_post: boolean;
  default_targets: PlatformId[];
  deliverable_targets: PlatformId[];
  platforms: PlatformStatus[];
}

/**
 * The wire shape. The API emits snake_case, and every key is read under a
 * camelCase twin as well so a casing change upstream cannot silently turn a
 * missing field into a wrong answer.
 */
export interface RawPlatformAccountInfo {
  account_id?: string;
  accountId?: string;
  handle?: string;
  display_name?: string;
  displayName?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
  disconnected?: boolean;
}

export interface RawPlatformLimitsInfo {
  max_text_length?: number;
  maxTextLength?: number;
  text_unit?: string;
  textUnit?: string;
  max_images?: number;
  maxImages?: number;
  max_videos?: number;
  maxVideos?: number;
  max_thread_parts?: number;
  maxThreadParts?: number;
}

export interface RawPlatformStatus {
  platform: PlatformId;
  label?: string;
  connected?: boolean;
  usable?: boolean;
  needs_reconnect?: boolean;
  needsReconnect?: boolean;
  accounts?: RawPlatformAccountInfo[];
  limits?: RawPlatformLimitsInfo | null;
}

export interface RawPlatformsStatus {
  auto_cross_post?: boolean;
  autoCrossPost?: boolean;
  default_targets?: PlatformId[];
  defaultTargets?: PlatformId[];
  deliverable_targets?: PlatformId[];
  deliverableTargets?: PlatformId[];
  platforms?: RawPlatformStatus[];
}

export type CsvScheduleOption = true | {
  date_column: string;
  time_column?: string;
  order?: 'dmy' | 'mdy';
};

export interface CsvImportResult {
  success: boolean;
  group_id: string;
  count: number;
  drafts: Array<{
    id: string;
    status: 'draft' | 'scheduled';
    scheduled_date: string | null;
    row: number | null;
    text: string;
    media_urls: string[];
    too_long: boolean;
    has_link: boolean;
  }>;
  skipped_rows: number[];
  failed_rows: number[];
  char_limit: number;
  usage: { ai_generations_used: number; ai_generations_remaining: number; daily_limit: number };
  schedule?: {
    date_column: string;
    time_column: string | null;
    order: 'dmy' | 'mdy';
    timezone: string;
    scheduled: number;
    past_rows: number[];
    invalid_rows: number[];
    no_time_rows: number[];
    empty_rows: number[];
  };
}
