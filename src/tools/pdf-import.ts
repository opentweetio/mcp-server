import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readFileSync, statSync } from 'fs';
import { basename, extname } from 'path';
import { OpenTweetClient } from '../api-client.js';
import { formatArticle, type ArticleResponse } from './articles.js';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
// MCP clients commonly time a tool call out at 60 seconds, so waiting stays under it.
const MAX_WAIT_SECONDS = 50;
const POLL_MS = 4000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function summarize(a: ArticleResponse): string {
  const md = a.content_markdown || '';
  const words = md.trim() ? md.trim().split(/\s+/).length : 0;
  const images = (md.match(/!\[[^\]]*\]\([^)]+\)/g) || []).length;
  const headings = (md.match(/^#{2,3} /gm) || []).length;
  const n = (count: number, one: string, many: string) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
  return `${n(words, 'word', 'words')}, ${n(headings, 'section heading', 'section headings')}, ${n(images, 'image', 'images')}`;
}

export function registerPdfImportTools(server: McpServer, client: OpenTweetClient, opts: { localFiles: boolean }) {
  const source = {
    pdf_url: z.string().optional().describe(opts.localFiles
      ? 'Public https URL of the PDF. Give this or file_path.'
      : 'Public https URL of the PDF.'),
    file_path: z.string().optional().describe('Absolute path to a .pdf file on disk. Give this or pdf_url.'),
  };
  // Hosted: no file_path, a remote caller must never read this server's disk.
  if (!opts.localFiles) delete (source as Partial<typeof source>).file_path;

  server.tool(
    'opentweet_import_pdf_article',
    'Turn a PDF into a draft long-form X Article, keeping its formatting: the text is converted word for word (not rewritten), with headings, bold, italic, nested lists, quotes, links, footnotes and the PDF\'s images carried over. Page numbers, running headers and line-break hyphenation are removed; tables become lists because X Articles cannot show tables; scanned PDFs are read from the page images. ' +
    'Always saves a draft, never publishes. The conversion runs on OpenTweet\'s servers and takes from about 20 seconds to a few minutes by page count; this tool waits up to wait_seconds, then returns the article id. If it is still being written, check it with opentweet_get_article and do not publish until it is finished. ' +
    'Limits: 20MB, 50 pages. Uses 1 AI generation from the daily quota (refunded if the import fails). Requires a paid plan (not available during trial).',
    {
      ...source,
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users)'),
      wait_seconds: z.number().int().min(0).max(MAX_WAIT_SECONDS).optional()
        .describe(`How long to wait for the conversion before returning, 0 to ${MAX_WAIT_SECONDS}. Default 45.`),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async (args) => {
      try {
        const filePath = opts.localFiles ? args.file_path : undefined;
        const { pdf_url, x_account_id } = args;
        if (filePath && pdf_url) throw new Error('Give pdf_url or file_path, not both.');

        let started: Record<string, unknown>;
        if (filePath) {
          if (extname(filePath).toLowerCase() !== '.pdf') throw new Error('file_path must point to a .pdf file.');
          if (statSync(filePath).size > MAX_FILE_BYTES) throw new Error('The PDF is over the 20MB limit.');
          started = await client.importPdfArticle({ file: readFileSync(filePath), file_name: basename(filePath), x_account_id });
        } else if (pdf_url) {
          started = await client.importPdfArticle({ pdf_url, x_account_id });
        } else {
          throw new Error(opts.localFiles ? 'Give the PDF as pdf_url or file_path.' : 'pdf_url is required.');
        }

        let article = started.article as ArticleResponse;
        const pages = (started.import as { pages?: number } | undefined)?.pages;
        const deadline = Date.now() + (args.wait_seconds ?? 45) * 1000;
        while (article.generating && Date.now() < deadline) {
          await sleep(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
          try {
            article = ((await client.getArticle(article.id)) as { article: ArticleResponse }).article;
          } catch (error) {
            // A failed import on the web is deleted; through the API it stays with the reason.
            throw new Error(`The import stopped: ${(error as Error).message}`);
          }
        }

        const pagesText = pages ? `${pages}-page ` : '';
        if (article.generation_error && !article.generating) {
          const partial = article.content_markdown?.trim();
          return {
            content: [{
              type: 'text' as const,
              text: `The ${pagesText}PDF import did not finish: ${article.generation_error}\n${partial ? `What was converted is saved in the draft (${summarize(article)}).` : 'Nothing was converted, and the AI generation was refunded. You can delete the empty draft.'}\n\n${formatArticle(article)}`,
            }],
            isError: !partial,
          };
        }
        if (article.generating) {
          return {
            content: [{
              type: 'text' as const,
              text: `Converting the ${pagesText}PDF. It is still being written on OpenTweet's servers (${summarize(article)} so far). Check back with opentweet_get_article id "${article.id}" in a minute, and do not publish until it is finished.\n\n${formatArticle(article)}`,
            }],
          };
        }
        return {
          content: [{
            type: 'text' as const,
            text: `Imported the ${pagesText}PDF as a draft article: ${summarize(article)}. Show the user the result (opentweet_get_article returns the full markdown) before publishing with opentweet_publish_article.\n\n${formatArticle(article)}`,
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
          isError: true,
        };
      }
    }
  );
}
