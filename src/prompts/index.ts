import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

// Shared instruction: the author's own recent posts are the style guide. The
// agent fetches them instead of guessing a register, and a picked tone only
// nudges the attitude on top of that.
const MATCH_AUTHOR_VOICE = `Before writing, read how I actually write: use opentweet_list_tweets with status "posted" and limit 20 (pass x_account_id if I use more than one account) and study those posts. They are the style guide. Match their casing (if I write in lowercase, write in lowercase), punctuation, length, line breaks, emoji and hashtag habits, and attitude. Do not copy their sentences or claims. If I have fewer than 3 posted tweets, write plainly, like a person talking to peers, not a brand.`;

const HOUSE_RULES = `- Never invent facts, numbers, customers or stories. If a detail is needed and unknown, write around it.
- No hashtags or emoji unless my own posts use them.
- No em dashes unless my own posts use them.
- No engagement-bait closers ("thoughts?", "agree?", "follow for more").
- One idea per tweet. Let each tweet's format follow its idea instead of forcing a mix.`;

export function registerPrompts(server: McpServer) {
  server.prompt(
    'weekly_content_plan',
    'Generate a week of tweet content based on topics and preferences',
    {
      topics: z.string().describe('Comma-separated topics to tweet about (e.g. "AI, startups, product launches")'),
      tone: z.enum(['auto', 'professional', 'casual', 'humorous', 'inspirational', 'technical']).optional()
        .describe('Tone for the tweets. "auto" (default) matches the author\'s recent posts; the others nudge the attitude on top of that.'),
      tweets_per_day: z.string().optional().describe('Number of tweets per day (default "2")'),
    },
    ({ topics, tone = 'auto', tweets_per_day = '2' }) => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Create a weekly content plan for X/Twitter.

Topics: ${topics}
Tone: ${tone === 'auto' ? 'match the author\'s recent posts' : `${tone}, as a nudge on top of how I usually write (keep my casing, length and punctuation)`}
Tweets per day: ${tweets_per_day}

${MATCH_AUTHOR_VOICE}

For each day (Monday through Sunday), generate ${tweets_per_day} tweet(s). Each tweet should:
- Be under 280 characters, unless my posted tweets show a longer limit
- Be specific and take a position, so people have a reason to reply
- Be relevant to the topics listed
${HOUSE_RULES}

After generating the tweets, use the opentweet_create_tweet tool to save each one as a draft with an appropriate category. Then I can review and schedule them.

Format each tweet clearly with the day and tweet number.`,
        },
      }],
    })
  );

  server.prompt(
    'review_and_schedule_drafts',
    'Review your current drafts and suggest optimal scheduling times',
    {},
    () => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Please help me review and schedule my draft tweets.

1. First, use opentweet_list_tweets with status "draft" to see all my drafts
2. Then use opentweet_get_analytics with type "best_times" to find my optimal posting times
3. Review each draft for quality and suggest improvements. Judge them against how I write in my posted tweets (opentweet_list_tweets with status "posted"), and never suggest changing my casing, punctuation or emoji habits
4. Propose a schedule that spreads the tweets across the next few days at optimal times
5. After I approve, use opentweet_batch_schedule to schedule them all

Show me the drafts and your recommended schedule before taking action.`,
        },
      }],
    })
  );

  server.prompt(
    'content_from_url',
    'Generate tweets from a URL/article/topic',
    {
      source: z.string().describe('URL, article title, or topic to generate tweets about'),
      count: z.string().optional().describe('Number of tweets to generate (default "5")'),
      style: z.string().optional().describe('Additional style instructions (e.g. "include statistics", "ask questions")'),
    },
    ({ source, count = '5', style }) => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Generate ${count} engaging tweets about: ${source}

${style ? `Style: ${style}\n` : ''}
${MATCH_AUTHOR_VOICE}

Use the source for ideas and facts only; do not copy its wording or style.

Each tweet should:
- Be under 280 characters, unless my posted tweets show a longer limit
- Have its own angle, pulled from a specific point in the source
${HOUSE_RULES}

After generating them, use opentweet_create_tweet to save each as a draft so I can review and schedule them.`,
        },
      }],
    })
  );

  server.prompt(
    'find_and_repurpose',
    'Search X for viral tweets on a topic and repurpose the best ones as your own drafts',
    {
      topic: z.string().describe('Topic to search for (e.g. "SaaS growth", "developer productivity", "AI tools")'),
      count: z.string().optional().describe('Number of tweets to repurpose (default "3")'),
    },
    ({ topic, count = '3' }) => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Find and repurpose ${count} viral tweets about: ${topic}

Follow these steps:
1. Use opentweet_search_inspiration to search for "${topic}" with sort_order "relevancy"
2. Pick the top ${count} tweets with the highest engagement (likes + retweets)
3. For each selected tweet, use opentweet_repurpose_tweet to rewrite it in my voice and save as a draft (it follows my recent posts). Take the idea, not the original author's wording or style
4. Show me the original tweets and the repurposed versions side by side

Focus on tweets that have strong, shareable ideas rather than just high numbers.`,
        },
      }],
    })
  );

  server.prompt(
    'performance_review',
    'Analyze your recent tweet performance and get improvement suggestions',
    {},
    () => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Analyze my Twitter/X performance and give me actionable suggestions.

1. Use opentweet_get_analytics with type "overview" to get my posting stats and streaks
2. Use opentweet_get_analytics with type "best_times" to see optimal posting times
3. Use opentweet_get_analytics with type "tweets" to see per-tweet engagement (if available)

Based on the data, tell me:
- How consistent am I with posting?
- What categories/topics perform best?
- Am I posting at optimal times?
- What's my streak status and how can I maintain it?
- Specific actionable tips to improve engagement
- Any concerning trends I should address`,
        },
      }],
    })
  );
}
