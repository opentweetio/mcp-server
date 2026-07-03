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
  review_status?: string;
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
