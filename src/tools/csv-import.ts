import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readFileSync } from 'fs';
import { basename, extname } from 'path';
import { OpenTweetClient, type CsvImportResult } from '../api-client.js';

/** The API takes at most this many data rows per request. */
const ROWS_PER_REQUEST = 50;
const MAX_FILE_BYTES = 1_000_000;

/**
 * Splits CSV text into the header line and data records, keeping quoted fields
 * that span lines intact, so a big file can be sent in parts with the header
 * repeated. Blank records are dropped.
 */
export function splitCsvRecords(text: string): { header: string; records: string[] } {
  const src = text.replace(/^\uFEFF/, '');
  const out: string[] = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') i++;
      else if (ch === '"') inQuotes = false;
    } else if (ch === '"' && (i === start || ',;\t'.includes(src[i - 1]))) {
      // Like the API's parser, a quote only opens a field at its start, so 5" stays literal.
      inQuotes = true;
    } else if (ch === '\n' || ch === '\r') {
      out.push(src.slice(start, i));
      if (ch === '\r' && src[i + 1] === '\n') i++;
      start = i + 1;
    }
  }
  if (start < src.length) out.push(src.slice(start));
  const nonBlank = out.filter(r => r.trim() !== '');
  return { header: nonBlank[0] ?? '', records: nonBlank.slice(1) };
}

function formatWhen(iso: string, timeZone: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function registerCsvImportTools(server: McpServer, client: OpenTweetClient, opts: { localFiles: boolean }) {
  const source = {
    csv: z.string().optional().describe(opts.localFiles ? 'The CSV text, header row first. Give this or file_path.' : 'The CSV text, header row first.'),
    file_path: z.string().optional().describe('Absolute path to a .csv file on disk. Give this or csv.'),
  };
  // Hosted: no file_path, a remote caller must never read this server's disk.
  if (!opts.localFiles) delete (source as Partial<typeof source>).file_path;

  server.tool(
    'opentweet_import_csv',
    'Turn a CSV into posts with AI: each row becomes a post written from the prompt, keeping names, links and hashtags from the row, and image/video links in a row can be attached as media. ' +
    'Without schedule every post is saved as a draft. With schedule, rows with a future date and time are scheduled at it and will publish automatically, so confirm with the user before scheduling. ' +
    'Dates are read from the file, not guessed: one cell like "2027-10-21 18:26", "21/10/2027 6:26 pm", "Oct 21, 2027 18:26" or ISO 8601 with an offset, or a date column plus a time column. Rows dated in the past or without a readable date become drafts. ' +
    `Files over ${ROWS_PER_REQUEST} rows are sent in parts automatically (500 rows max). Uses 1 AI generation per started block of 25 rows from the daily quota. Requires an active subscription. ` +
    'During a trial, written posts that contain a link are saved as drafts instead of being scheduled and are listed under trial_links_locked (links unlock when the plan starts).',
    {
      ...source,
      prompt: z.string().min(3).max(2000).describe('How the AI should turn each row into a post, e.g. "Write a birthday tribute for each artist with their best-known song. Attach the image."'),
      schedule: z.union([
        z.boolean(),
        z.object({
          date_column: z.string().describe('Header of the column with the date (or the date and time)'),
          time_column: z.string().optional().describe('Header of a separate time column, if the time is not in the date cell'),
          order: z.enum(['dmy', 'mdy']).optional().describe('How a date like 03/04/2027 reads: dmy = 3 April, mdy = March 4. Defaults from the timezone.'),
        }),
      ]).optional().describe('true finds the date/time columns on its own; or name them. Omit to create drafts only.'),
      timezone: z.string().optional().describe('IANA timezone the times in the file are in, e.g. "Europe/London". Default: the account timezone setting, else UTC.'),
      group_name: z.string().optional().describe('Label for this batch of posts. Default: the file name.'),
      x_account_id: z.string().optional().describe('Target X account ID (for multi-account users)'),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      try {
        const { prompt, schedule, timezone, x_account_id } = args;
        const filePath = opts.localFiles ? args.file_path : undefined;
        let csv = args.csv;
        let groupName = args.group_name;
        if (filePath) {
          if (csv) throw new Error('Give csv or file_path, not both.');
          if (!['.csv', '.tsv', '.txt'].includes(extname(filePath).toLowerCase())) throw new Error('file_path must point to a .csv file.');
          const buffer = readFileSync(filePath);
          if (buffer.length > MAX_FILE_BYTES) throw new Error('The CSV file is too large. The limit is 1 MB.');
          csv = buffer.toString('utf-8');
          groupName ??= basename(filePath).replace(/\.[^.]+$/, '');
        }
        if (!csv || !csv.trim()) throw new Error(opts.localFiles ? 'Give the CSV text in csv, or a file in file_path.' : 'csv is required.');

        const { header, records } = splitCsvRecords(csv);
        if (records.length === 0) throw new Error('The CSV needs a header row and at least one data row.');
        const parts: string[] = [];
        for (let i = 0; i < records.length; i += ROWS_PER_REQUEST) {
          parts.push([header, ...records.slice(i, i + ROWS_PER_REQUEST)].join('\n'));
        }

        const results: Array<{ offset: number; result: CsvImportResult }> = [];
        let stopped = '';
        let partSchedule = schedule || undefined;
        let partTimezone = timezone;
        for (let p = 0; p < parts.length; p++) {
          try {
            const result = await client.importCsv({ csv: parts[p], prompt, schedule: partSchedule, timezone: partTimezone, group_name: groupName, x_account_id });
            results.push({ offset: p * ROWS_PER_REQUEST, result });
            // Later parts read dates the way the first one did, rather than detecting again on fewer rows.
            if (result.schedule) {
              partSchedule = { date_column: result.schedule.date_column, order: result.schedule.order, ...(result.schedule.time_column ? { time_column: result.schedule.time_column } : {}) };
              partTimezone = result.schedule.timezone;
            }
          } catch (error) {
            if (p === 0) throw error;
            stopped = `Stopped at row ${p * ROWS_PER_REQUEST + 1}: ${(error as Error).message}. Rows from there on were not imported.`;
            break;
          }
        }

        // Row numbers come back per part; shift them so they point at the whole file.
        const posts = results.flatMap(({ offset, result }) => result.drafts.map(d => ({ ...d, row: d.row === null ? null : d.row + offset })));
        const rowsIn = (key: 'skipped_rows' | 'failed_rows') => results.flatMap(({ offset, result }) => result[key].map(n => n + offset));
        const schedRows = (key: 'past_rows' | 'invalid_rows' | 'no_time_rows' | 'empty_rows') =>
          results.flatMap(({ offset, result }) => (result.schedule?.[key] ?? []).map(n => n + offset));
        const last = results[results.length - 1].result;
        const tz = last.schedule?.timezone ?? timezone ?? 'UTC';
        const scheduled = posts.filter(p => p.scheduled_date).sort((a, b) => a.scheduled_date!.localeCompare(b.scheduled_date!));

        const rowsSent = Math.min(records.length, results.length * ROWS_PER_REQUEST);
        let text = `Imported ${rowsSent} of ${records.length} rows: ${posts.length} posts created`;
        text += schedule ? `, ${scheduled.length} scheduled, ${posts.length - scheduled.length} drafts.` : ' as drafts.';
        if (last.schedule) {
          text += `\nDates read from "${last.schedule.date_column}"${last.schedule.time_column ? ` + "${last.schedule.time_column}"` : ''} (${last.schedule.order}) in ${tz}.`;
          if (scheduled.length) text += `\nFirst: ${formatWhen(scheduled[0].scheduled_date!, tz)}. Last: ${formatWhen(scheduled[scheduled.length - 1].scheduled_date!, tz)}.`;
          const past = schedRows('past_rows');
          const unreadable = [...schedRows('invalid_rows'), ...schedRows('no_time_rows'), ...schedRows('empty_rows')];
          if (past.length) text += `\nRows dated in the past (now drafts): ${past.join(', ')}`;
          if (unreadable.length) text += `\nRows without a readable date and time (now drafts): ${unreadable.sort((a, b) => a - b).join(', ')}`;
        }
        const skipped = rowsIn('skipped_rows');
        const failed = rowsIn('failed_rows');
        if (skipped.length) text += `\nRows the AI skipped: ${skipped.join(', ')}`;
        if (failed.length) text += `\nRows lost to an AI error (import them again): ${failed.join(', ')}`;
        const tooLong = posts.filter(p => p.too_long).length;
        if (tooLong) text += `\n${tooLong} over the ${last.char_limit}-character limit; shorten before they publish.`;
        const trialLocked = results.flatMap(({ offset, result }) => (result.trial_links_locked?.rows || []).map(n => n + offset));
        if (trialLocked.length) text += `\nRows kept as drafts because they contain a link (trial_links_locked: links unlock when the plan starts, ${results.find(({ result }) => result.trial_links_locked)?.result.trial_links_locked?.activate_url}): ${trialLocked.join(', ')}`;
        if (stopped) text += `\n${stopped}`;
        text += `\nAI generations left today: ${last.usage.ai_generations_remaining} of ${last.usage.daily_limit}.`;

        // Scheduled link posts past the link allowance: one forecast for the whole import.
        if (results.some(({ result }) => result.link_warning)) {
          try {
            const f = await client.getLinkForecast();
            if (f.message) text += `\n\nLink warning: ${f.message}\nSee opentweet_get_link_forecast for the posts, or opentweet_set_link_rule to change what happens.`;
          } catch {
            // advice only
          }
        }

        text += '\n\nPosts:';
        posts.forEach(p => {
          const when = p.scheduled_date ? `scheduled ${formatWhen(p.scheduled_date, tz)}` : 'draft';
          text += `\n- ${p.id} (row ${p.row ?? '?'}, ${when}): "${p.text.slice(0, 80)}${p.text.length > 80 ? '...' : ''}"`;
          if (p.media_urls.length) text += ` [${p.media_urls.length} media]`;
        });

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
