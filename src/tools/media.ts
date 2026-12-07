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

const UPLOAD_DESCRIPTION_LIMITS =
  'Supported formats: JPG, PNG, WebP (max 20MB, images over 5MB are compressed to fit X), GIF (max 5MB), MP4, MOV (max 20MB).';

// ChatGPT passes an attached file as this object (openai/fileParams).
const openAiFile = z.object({
  download_url: z.string().describe('Temporary download URL of the attached file'),
  file_id: z.string().describe('ChatGPT file ID'),
  mime_type: z.string().optional().describe('MIME type of the file'),
  file_name: z.string().optional().describe('Original file name'),
});

function uploaded(result: { url: string }) {
  return {
    content: [{
      type: 'text' as const,
      text: `Media uploaded successfully.\n\nURL: ${result.url}\n\nUse this URL in the media_urls field when creating or updating a post.`,
    }],
  };
}

function failed(error: unknown) {
  return {
    content: [{ type: 'text' as const, text: `Error: ${(error as Error).message}` }],
    isError: true,
  };
}

export function registerMediaTools(
  server: McpServer,
  client: OpenTweetClient,
  opts: { localFiles: boolean; aiGeneration?: boolean } = { localFiles: true },
) {
  if (!opts.localFiles) {
    // Hosted: a remote caller must never read this server's disk. The file is
    // fetched from a URL by the OpenTweet API, which blocks private addresses.
    server.registerTool(
      'opentweet_upload_media',
      {
        description:
          'Upload an image or video to use in posts, from a public https URL or from a file the user attached in the chat. ' +
          'Give url or file, not both. Returns a URL that can be passed to opentweet_create_tweet or opentweet_update_tweet in media_urls. ' +
          UPLOAD_DESCRIPTION_LIMITS,
        inputSchema: {
          url: z.string().url().optional().describe('Public https URL of the image or video'),
          file: openAiFile.optional().describe('A file the user attached in the chat'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        _meta: { 'openai/fileParams': ['file'] },
      },
      async ({ url, file }) => {
        try {
          if (url && file) throw new Error('Give url or file, not both.');
          const source = file?.download_url || url;
          if (!source) throw new Error('Give url (a public https link) or file (an attached file).');
          return uploaded(await client.uploadMediaFromUrl(source, file?.file_name));
        } catch (error) {
          return failed(error);
        }
      }
    );
  } else {
    server.tool(
      'opentweet_upload_media',
      'Upload an image or video file to use in tweets. Returns a URL that can be passed to create_tweet or update_tweet in the media_urls field. Supported formats: JPG, PNG, WebP (max 20MB, images over 5MB are compressed to fit X), GIF (max 5MB), MP4, MOV (max 20MB).',
      {
        file_path: z.string().describe('Absolute path to the image or video file on disk'),
      },
      { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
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

  // The Claude directory does not accept connectors that generate images or
  // video with AI, so the /mcp/claude endpoint registers without these two.
  if (opts.aiGeneration === false) return;

  server.tool(
    'opentweet_generate_image',
    'Generate an AI image from a text prompt using Grok Imagine (xAI). Returns a permanent URL ready to use in tweets via media_urls. Requires XAI_API_KEY to be configured on the server.',
    {
      prompt: z.string().describe('Description of the image to generate'),
      aspect_ratio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional().describe('Image aspect ratio. Default: 1:1'),
      resolution: z.enum(['1k', '2k']).optional().describe('Image resolution. Default: 1k'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async ({ prompt, aspect_ratio, resolution }) => {
      try {
        const result = await client.generateImage(prompt, aspect_ratio, resolution);
        return {
          content: [{
            type: 'text' as const,
            text: `Image generated successfully.\n\nURL: ${result.url}\n\nUse this URL in the media_urls field when creating a tweet.`,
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

  server.tool(
    'opentweet_generate_video',
    'Generate an AI video from a text prompt using Grok Imagine (xAI). Video generation is async — this tool starts the job AND polls until complete (up to 5 minutes). Returns the final video URL ready to use in tweets. Requires XAI_API_KEY to be configured on the server.',
    {
      prompt: z.string().describe('Description of the video to generate'),
      aspect_ratio: z.enum(['16:9', '9:16', '1:1', '4:3', '3:4']).optional().describe('Video aspect ratio. Default: 16:9'),
      resolution: z.enum(['480p', '720p']).optional().describe('Video resolution. Default: 480p'),
      duration: z.number().min(5).max(10).optional().describe('Duration in seconds (5-10). Default: 5'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async ({ prompt, aspect_ratio, resolution, duration }) => {
      try {
        const job = await client.generateVideo(prompt, aspect_ratio, resolution, duration);

        for (let i = 0; i < 60; i++) {
          await new Promise(r => setTimeout(r, 5000));
          const result = await client.getVideoStatus(job.job_id);
          if (result.status === 'completed') {
            return {
              content: [{
                type: 'text' as const,
                text: `Video generated successfully.\n\nURL: ${result.url}\n\nUse this URL in the media_urls field when creating a tweet.`,
              }],
            };
          }
          if (result.status === 'failed') {
            return {
              content: [{ type: 'text' as const, text: `Error: ${result.error}` }],
              isError: true,
            };
          }
        }

        return {
          content: [{ type: 'text' as const, text: 'Error: Video generation timed out after 5 minutes' }],
          isError: true,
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
