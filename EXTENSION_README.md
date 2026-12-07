# OpenTweet - Claude Desktop Extension

Schedule and manage your X (Twitter), Bluesky and LinkedIn posts directly from Claude.

## Getting Started

1. Create an account at [opentweet.io](https://opentweet.io)
2. Get your API key from [opentweet.io/developer](https://opentweet.io/developer)
3. Install this extension in Claude Desktop
4. Enter your API key when prompted. It is stored securely in your OS keychain.

## Features

- Create and schedule posts and threads
- Publish directly to X/Twitter
- Cross-post the same content to X, Bluesky and LinkedIn in one call
- Track posting analytics, streaks, and trends
- Manage your evergreen content queue
- Write, schedule, and publish long-form X Articles from markdown
- Upload images and videos
- Batch schedule up to 50 tweets at once

## Usage Examples

### Create and schedule a tweet

> "Schedule a tweet about JavaScript performance tips for tomorrow at 9am"

Claude will use `opentweet_create_tweet` with a scheduled date to create and schedule your tweet.

### Build a content thread

> "Create a 5-tweet thread explaining async/await in TypeScript and save it as a draft"

Claude will use `opentweet_create_thread` to create a multi-tweet thread saved as a draft for your review.

### Cross-post to X, Bluesky and LinkedIn

> "Post this to X, Bluesky and LinkedIn: shipped the new scheduler today"

Claude will use `opentweet_create_tweet` with `platforms: ["x", "bluesky", "linkedin"]` and report what published on each network. LinkedIn posts go to your personal profile, and a thread goes to LinkedIn as one post. An explicit list is always honoured exactly. Leave `platforms` out and the post follows your auto cross-post setting instead, which sends it to every connected network when the setting is on. Ask Claude to "check my cross-posting settings" and it will use `opentweet_list_platforms`.

### Review your analytics

> "Show me my posting streak and best posting times this month"

Claude will use `opentweet_get_analytics` to fetch your posting stats, streaks, and optimal posting times.

### Manage your evergreen queue

> "Add my top-performing tweets to my evergreen queue with a 14-day cooldown"

Claude will use `opentweet_list_tweets`, then `opentweet_add_to_evergreen` to add posts to your auto-recycling queue.

### Write a long-form X Article

> "Write an article about how we cut our X API bill by 80% and schedule it for Monday at 9am"

Claude will use `opentweet_create_article` with markdown and a scheduled date. Articles need a paid OpenTweet plan and X Premium on the connected account.

### Turn a PDF into an X Article

> "Import ~/Documents/q3-report.pdf as an X Article and show me how it looks"

Claude will use `opentweet_import_pdf_article`. The text is converted word for word, with headings, lists, links and the PDF's images kept, and saved as a draft for you to review before publishing. Up to 50 pages.

### Batch schedule a week of content

> "Create 7 tweets about React best practices and schedule them for next week, one per day at 10am EST"

Claude will use `opentweet_create_tweet` and `opentweet_batch_schedule` to create and schedule an entire week of content.

### Import a spreadsheet

> "Import ~/Downloads/birthdays.csv. Write a birthday tribute for each artist, attach the image, and schedule each one at the date in the file."

Claude will use `opentweet_import_csv`. Dates like `2027-10-21 18:26` (or separate date and time columns) schedule each post; rows without a future date become drafts.

## Available Tools

| Tool | Description |
|------|-------------|
| `opentweet_create_tweet` | Create a post on X, Bluesky, LinkedIn, or any mix (draft, scheduled, or publish now) |
| `opentweet_create_thread` | Create a multi-post thread (2-25 posts) on X, Bluesky, LinkedIn, or any mix |
| `opentweet_list_tweets` | List tweets with status filters and pagination |
| `opentweet_get_tweet` | Get full details of a specific tweet |
| `opentweet_update_tweet` | Edit tweet text, category, schedule, or media |
| `opentweet_delete_tweet` | Permanently delete a tweet |
| `opentweet_publish_tweet` | Publish a draft or scheduled post, with a per-network result |
| `opentweet_batch_schedule` | Schedule up to 50 tweets at once |
| `opentweet_import_csv` | Turn a CSV into posts with AI, scheduled at each row's date and time or saved as drafts |
| `opentweet_get_analytics` | Get posting stats, streaks, trends, engagement |
| `opentweet_get_account` | Get account status, subscription, limits |
| `opentweet_list_platforms` | Show connected networks, the auto cross-post setting, and what an unspecified post targets |
| `opentweet_upload_media` | Upload images/videos for use in tweets |
| `opentweet_get_evergreen_settings` | Get evergreen queue settings |
| `opentweet_update_evergreen_settings` | Update evergreen queue settings |
| `opentweet_list_evergreen_posts` | List posts in the evergreen pool |
| `opentweet_add_to_evergreen` | Add a post to the evergreen pool |
| `opentweet_update_evergreen_post` | Update cooldown or pause status |
| `opentweet_remove_from_evergreen` | Remove a post from the pool |
| `opentweet_get_evergreen_history` | View evergreen publishing history |
| `opentweet_create_article` | Write a long-form X Article from markdown (draft, scheduled, or publish now) |
| `opentweet_import_pdf_article` | Turn a PDF (file or URL) into a draft Article, keeping its formatting and images |
| `opentweet_list_articles` | List your Articles, filterable by status |
| `opentweet_get_article` | Get one Article with its full markdown body |
| `opentweet_update_article` | Edit or reschedule a draft, scheduled, or failed Article |
| `opentweet_publish_article` | Publish an Article to X right now |
| `opentweet_delete_article` | Delete an Article |

## Privacy Policy

OpenTweet processes your data through the OpenTweet API (https://opentweet.io).

- **Data collected**: Tweet content you create, scheduling preferences, and account metadata.
- **How it's used**: To schedule and publish your posts to X/Twitter, Bluesky and LinkedIn via your connected accounts.
- **Data retention**: Your data is stored in your OpenTweet account until you delete it.
- **Third-party sharing**: Post content is shared with the networks you publish to (X/Twitter, Bluesky, LinkedIn). No data is sold to third parties.
- **API key storage**: Your API key is stored securely in your OS keychain by Claude Desktop.

Full privacy policy: https://opentweet.io/privacy

## Support

- Website: [opentweet.io](https://opentweet.io)
- MCP Documentation: [opentweet.io/mcp](https://opentweet.io/mcp)
- Developer Dashboard: [opentweet.io/developer](https://opentweet.io/developer)
