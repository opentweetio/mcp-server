import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';

export interface ArticleResponse {
  id: string;
  title: string;
  content_markdown: string;
  cover_image_url: string | null;
  status: string;
  scheduled_date: string | null;
  published_date: string | null;
  x_post_id: string | null;
  article_url: string | null;
  failed_reason: string | null;
  x_account_id: string | null;
  generating?: boolean;
  generation_error?: string | null;
  created_at: string;
  updated_at: string;
}

export function formatArticle(a: ArticleResponse, includeBody = false): string {
  let text = `ID: ${a.id}\nTitle: ${a.title}\nStatus: ${a.status}${a.generating ? ' (still being written, do not publish yet)' : ''}`;
  if (a.generation_error) text += `\nGeneration error: ${a.generation_error}`;
  if (a.scheduled_date) text += `\nScheduled: ${a.scheduled_date}`;
  if (a.published_date) text += `\nPublished: ${a.published_date}`;
  if (a.article_url) text += `\nURL: ${a.article_url}`;
  if (a.failed_reason) text += `\nFailure reason: ${a.failed_reason}`;
  if (a.cover_image_url) text += `\nCover image: ${a.cover_image_url}`;
  if (a.x_account_id) text += `\nX account: ${a.x_account_id}`;
  if (includeBody) text += `\n\n--- Content (markdown) ---\n${a.content_markdown}`;
  return text;
}

const MARKDOWN_HELP =
  'Markdown supported: # / ## / ### headings, **bold**, *italic*, ~~strikethrough~~, [links](url), bullet/numbered lists, > blockquotes, images via ![caption](url) (uploaded to X automatically), and embedded posts by placing an x.com status URL on its own line. Fenced code blocks are preserved as plain text (X articles have no code formatting).';

export function registerArticleTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_create_article',
    `Create a long-form X Article from markdown. Save as a draft, schedule it for later, or publish immediately. Articles are X's long-form format with rich text, headings, images, and embedded posts. Requires a paid OpenTweet plan and an X account eligible for Articles (any X Premium tier). ${MARKDOWN_HELP}`,
    {
      title: z.string().min(1).describe('The article title'),
      content_markdown: z.string().min(1).describe('The full article body as markdown'),
      cover_image_url: z.string().optional().describe('URL of a cover image (shown at the top of the article)'),
      scheduled_date: z.string().optional().describe('ISO 8601 datetime to schedule publishing (mutually exclusive with publish_now)'),
      publish_now: z.boolean().optional().describe('Publish to X immediately (mutually exclusive with scheduled_date)'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users)'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ title, content_markdown, cover_image_url, scheduled_date, publish_now, x_account_id }) => {
      try {
        const requestData: Record<string, unknown> = { title, content_markdown };
        if (cover_image_url) requestData.cover_image_url = cover_image_url;
        if (scheduled_date) requestData.scheduled_date = scheduled_date;
        if (publish_now) requestData.publish_now = publish_now;
        if (x_account_id) requestData.x_account_id = x_account_id;

        const data = await client.createArticle(requestData as {
          title: string; content_markdown: string; cover_image_url?: string;
          scheduled_date?: string; publish_now?: boolean; x_account_id?: string;
        }) as { article: ArticleResponse };

        const a = data.article;
        const verb = a.status === 'published' ? 'Article published!' : a.status === 'scheduled' ? 'Article scheduled.' : 'Article draft saved.';
        return { content: [{ type: 'text' as const, text: `${verb}\n\n${formatArticle(a)}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_list_articles',
    'List your long-form X Articles with optional status filtering. Shows title, status, schedule, and the published article URL.',
    {
      status: z.enum(['draft', 'scheduled', 'publishing', 'published', 'failed']).optional().describe('Filter by status'),
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (default 20)'),
      x_account_id: z.string().optional().describe('Filter by X account ID (for multi-account users)'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ status, page, limit, x_account_id }) => {
      try {
        const data = await client.listArticles({ status, page, limit, x_account_id }) as {
          articles: ArticleResponse[];
          pagination: { page: number; total_count: number; total_pages: number; has_more: boolean };
        };

        if (data.articles.length === 0) {
          return { content: [{ type: 'text' as const, text: status ? `No articles with status "${status}".` : 'No articles yet. Create one with opentweet_create_article.' }] };
        }

        const list = data.articles.map((a) => formatArticle(a)).join('\n\n---\n\n');
        const footer = `\n\nPage ${data.pagination.page}/${data.pagination.total_pages} (${data.pagination.total_count} total)`;
        return { content: [{ type: 'text' as const, text: list + footer }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_get_article',
    'Get a single article including its full markdown content.',
    {
      id: z.string().describe('The article ID'),
    },
    { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    async ({ id }) => {
      try {
        const data = await client.getArticle(id) as { article: ArticleResponse };
        return { content: [{ type: 'text' as const, text: formatArticle(data.article, true) }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_update_article',
    `Update a draft, scheduled, or failed article. Published articles cannot be edited. Set scheduled_date to schedule, or pass an empty string to unschedule back to draft. ${MARKDOWN_HELP}`,
    {
      id: z.string().describe('The article ID'),
      title: z.string().optional().describe('New title'),
      content_markdown: z.string().optional().describe('New markdown body (replaces the existing content)'),
      cover_image_url: z.string().optional().describe('New cover image URL (empty string removes the cover)'),
      scheduled_date: z.string().optional().describe('ISO 8601 datetime to (re)schedule, or empty string to unschedule'),
      x_account_id: z.string().optional().describe('Target X account ID'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ id, title, content_markdown, cover_image_url, scheduled_date, x_account_id }) => {
      try {
        const requestData: Record<string, unknown> = {};
        if (title !== undefined) requestData.title = title;
        if (content_markdown !== undefined) requestData.content_markdown = content_markdown;
        if (cover_image_url !== undefined) requestData.cover_image_url = cover_image_url;
        if (scheduled_date !== undefined) requestData.scheduled_date = scheduled_date === '' ? null : scheduled_date;
        if (x_account_id !== undefined) requestData.x_account_id = x_account_id;

        const data = await client.updateArticle(id, requestData) as { article: ArticleResponse };
        return { content: [{ type: 'text' as const, text: `Article updated.\n\n${formatArticle(data.article)}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_publish_article',
    'Publish a draft, scheduled, or failed article to X immediately. Returns the live article URL on success.',
    {
      id: z.string().describe('The article ID'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ id }) => {
      try {
        const data = await client.publishArticle(id) as { article: ArticleResponse };
        const a = data.article;
        return { content: [{ type: 'text' as const, text: `Article published!\n\n${formatArticle(a)}` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'opentweet_delete_article',
    'Delete an article from OpenTweet. Does not remove already-published articles from X.',
    {
      id: z.string().describe('The article ID'),
    },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async ({ id }) => {
      try {
        await client.deleteArticle(id);
        return { content: [{ type: 'text' as const, text: `Article ${id} deleted.` }] };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );
}
