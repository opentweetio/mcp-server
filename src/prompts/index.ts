import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

export function registerPrompts(server: McpServer) {
  server.prompt(
    'weekly_content_plan',
    'Generate a week of tweet content based on topics and preferences',
    {
      topics: z.string().describe('Comma-separated topics to tweet about (e.g. "AI, startups, product launches")'),
      tone: z.enum(['professional', 'casual', 'humorous', 'inspirational', 'technical']).optional()
        .describe('Desired tone for the tweets'),
      tweets_per_day: z.string().optional().describe('Number of tweets per day (default "2")'),
    },
    ({ topics, tone = 'professional', tweets_per_day = '2' }) => ({
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: `Create a weekly content plan for X/Twitter.

Topics: ${topics}
Tone: ${tone}
Tweets per day: ${tweets_per_day}

For each day (Monday through Sunday), generate ${tweets_per_day} tweet(s). Each tweet should:
- Be under 280 characters
- Be engaging and encourage interaction
- Include a mix of content types (insights, questions, tips, stories)
- Be relevant to the topics listed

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
3. Review each draft for quality - suggest any improvements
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
Each tweet should:
- Be under 280 characters
- Have a unique angle or perspective
- Be engaging and shareable
- Include relevant hashtags where appropriate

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
3. For each selected tweet, use opentweet_repurpose_tweet to rewrite it in my voice and save as a draft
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
