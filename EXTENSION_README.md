# OpenTweet - Claude Desktop Extension

Schedule and manage your X (Twitter) posts directly from Claude.

## Getting Started

1. Create an account at [opentweet.io](https://opentweet.io)
2. Get your API key from [opentweet.io/developer](https://opentweet.io/developer)
3. Install this extension in Claude Desktop
4. Enter your API key when prompted — it's stored securely in your OS keychain

## Features

- Create and schedule tweets and threads
- Publish directly to X/Twitter
- Track posting analytics, streaks, and trends
- Manage your evergreen content queue
- Upload images and videos
- Batch schedule up to 50 tweets at once

## Usage Examples

### Create and schedule a tweet

> "Schedule a tweet about JavaScript performance tips for tomorrow at 9am"

Claude will use `opentweet_create_tweet` with a scheduled date to create and schedule your tweet.

### Build a content thread

> "Create a 5-tweet thread explaining async/await in TypeScript and save it as a draft"

Claude will use `opentweet_create_thread` to create a multi-tweet thread saved as a draft for your review.

### Review your analytics

> "Show me my posting streak and best posting times this month"

Claude will use `opentweet_get_analytics` to fetch your posting stats, streaks, and optimal posting times.

### Manage your evergreen queue

> "Add my top-performing tweets to my evergreen queue with a 14-day cooldown"

Claude will use `opentweet_list_tweets`, then `opentweet_add_to_evergreen` to add posts to your auto-recycling queue.

### Batch schedule a week of content

> "Create 7 tweets about React best practices and schedule them for next week, one per day at 10am EST"

Claude will use `opentweet_create_tweet` and `opentweet_batch_schedule` to create and schedule an entire week of content.

## Available Tools

| Tool | Description |
|------|-------------|
| `opentweet_create_tweet` | Create a tweet (draft, scheduled, or publish now) |
| `opentweet_create_thread` | Create a multi-tweet thread (2-25 tweets) |
| `opentweet_list_tweets` | List tweets with status filters and pagination |
| `opentweet_get_tweet` | Get full details of a specific tweet |
| `opentweet_update_tweet` | Edit tweet text, category, schedule, or media |
| `opentweet_delete_tweet` | Permanently delete a tweet |
| `opentweet_publish_tweet` | Publish a draft or scheduled tweet to X |
| `opentweet_batch_schedule` | Schedule up to 50 tweets at once |
| `opentweet_get_analytics` | Get posting stats, streaks, trends, engagement |
| `opentweet_get_account` | Get account status, subscription, limits |
| `opentweet_upload_media` | Upload images/videos for use in tweets |
| `opentweet_get_evergreen_settings` | Get evergreen queue settings |
| `opentweet_update_evergreen_settings` | Update evergreen queue settings |
| `opentweet_list_evergreen_posts` | List posts in the evergreen pool |
| `opentweet_add_to_evergreen` | Add a post to the evergreen pool |
| `opentweet_update_evergreen_post` | Update cooldown or pause status |
| `opentweet_remove_from_evergreen` | Remove a post from the pool |
| `opentweet_get_evergreen_history` | View evergreen publishing history |

## Privacy Policy

OpenTweet processes your data through the OpenTweet API (https://opentweet.io).

- **Data collected**: Tweet content you create, scheduling preferences, and account metadata.
- **How it's used**: To schedule and publish your tweets to X/Twitter via your connected account.
- **Data retention**: Your data is stored in your OpenTweet account until you delete it.
- **Third-party sharing**: Tweet content is shared with X/Twitter when published. No data is sold to third parties.
- **API key storage**: Your API key is stored securely in your OS keychain by Claude Desktop.

Full privacy policy: https://opentweet.io/privacy

## Support

- Website: [opentweet.io](https://opentweet.io)
- MCP Documentation: [opentweet.io/mcp](https://opentweet.io/mcp)
- Developer Dashboard: [opentweet.io/developer](https://opentweet.io/developer)
