import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { OpenTweetClient } from '../api-client.js';
import { readFileSync } from 'fs';
import { basename, extname } from 'path';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
};

export function registerMediaTools(server: McpServer, client: OpenTweetClient) {
  server.tool(
    'opentweet_upload_media',
    'Upload an image or video file to use in tweets. Returns a URL that can be passed to create_tweet or update_tweet in the media_urls field. Supported formats: JPG, PNG, GIF, WebP (max 5MB), MP4, MOV (max 20MB).',
    {
      file_path: z.string().describe('Absolute path to the image or video file on disk'),
    },
    { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async ({ file_path }) => {
      try {
        const ext = extname(file_path).toLowerCase();
        const mimeType = MIME_MAP[ext];
        if (!mimeType) {
          return {
            content: [{
              type: 'text' as const,
              text: `Error: Unsupported file type "${ext}". Supported: ${Object.keys(MIME_MAP).join(', ')}`,
            }],
            isError: true,
          };
        }

        const buffer = readFileSync(file_path);
        const fileName = basename(file_path);
        const result = await client.uploadMedia(buffer, fileName, mimeType);

        return {
          content: [{
            type: 'text' as const,
            text: `Media uploaded successfully.\n\nURL: ${result.url}\n\nUse this URL in the media_urls field when creating or updating a tweet.`,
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
