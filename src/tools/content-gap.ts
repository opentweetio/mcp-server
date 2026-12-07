import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

interface GapItem { topic: string; likedCount: number; postedCount: number; gapScore: number }

interface ContentGapResponse {
  status: string;
  gaps: GapItem[];
  insights: string[];
  generated_hooks: string[];
  top_liked_topics: string[];
  top_posted_topics: string[];
  liked_analyzed: number;
  posted_analyzed: number;
  last_analyzed_at?: string;
}

export function registerContentGapTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_get_content_gaps',
    'Returns the user\'s content gaps: topics they engage with as a reader on X (likes) but rarely post about themselves, plus AI-generated post hook suggestions for those gaps.',
    {
      x_account_id: z.string().optional().describe('Filter by X account ID (multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ x_account_id }) => {
      try {
        const data = (await client.getContentGap(x_account_id)) as unknown as ContentGapResponse;

        if (data.status !== 'ready') {
          return { content: [{ type: 'text' as const, text: `Content gap analysis status: ${data.status}. Run analysis from /content-gap first.` }] };
        }

        let text = `Content Gap Analysis\n`;
        text += `Liked tweets analyzed: ${data.liked_analyzed} | Posts analyzed: ${data.posted_analyzed}\n\n`;

        if (data.gaps.length > 0) {
          text += `Top gaps:\n`;
          data.gaps.forEach((g, i) => {
            text += `  ${i + 1}. ${g.topic} — gap score ${g.gapScore} (${g.likedCount} liked, ${g.postedCount} posted)\n`;
          });
          text += `\n`;
        }

        if (data.insights.length > 0) {
          text += `Insights:\n`;
          data.insights.forEach(i => { text += `  • ${i}\n`; });
          text += `\n`;
        }

        if (data.generated_hooks.length > 0) {
          text += `Ready-to-write hooks:\n`;
          data.generated_hooks.forEach((h, i) => { text += `  ${i + 1}. ${h}\n`; });
        }

        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );
}
