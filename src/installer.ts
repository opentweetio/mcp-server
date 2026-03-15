import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { homedir, platform } from 'os';
import { join, dirname } from 'path';

interface ClientConfig {
  name: string;
  paths: { darwin: string; linux: string; win32: string };
  detectParentDir: boolean;
}

const HOME = homedir();

const clients: ClientConfig[] = [
  {
    name: 'Claude Code',
    paths: {
      darwin: join(HOME, '.claude.json'),
      linux: join(HOME, '.claude.json'),
      win32: join(HOME, '.claude.json'),
    },
    detectParentDir: false,
  },
  {
    name: 'Claude Desktop',
    paths: {
      darwin: join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
      linux: join(HOME, '.config', 'Claude', 'claude_desktop_config.json'),
      win32: join(process.env.APPDATA || join(HOME, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json'),
    },
    detectParentDir: true,
  },
  {
    name: 'Cursor',
    paths: {
      darwin: join(HOME, '.cursor', 'mcp.json'),
      linux: join(HOME, '.cursor', 'mcp.json'),
      win32: join(HOME, '.cursor', 'mcp.json'),
    },
    detectParentDir: true,
  },
  {
    name: 'Windsurf',
    paths: {
      darwin: join(HOME, '.codeium', 'windsurf', 'mcp_config.json'),
      linux: join(HOME, '.codeium', 'windsurf', 'mcp_config.json'),
      win32: join(HOME, '.codeium', 'windsurf', 'mcp_config.json'),
    },
    detectParentDir: true,
  },
];

function getConfigPath(client: ClientConfig): string {
  const os = platform() as 'darwin' | 'linux' | 'win32';
  return client.paths[os] || client.paths.linux;
}

function isClientInstalled(client: ClientConfig): boolean {
  const configPath = getConfigPath(client);
  if (existsSync(configPath)) return true;
  if (client.detectParentDir && existsSync(dirname(configPath))) return true;
  return false;
}

function buildMcpEntry(apiKey: string) {
  return {
    command: 'npx',
    args: ['-y', '@opentweet/mcp-server'],
    env: {
      OPENTWEET_API_KEY: apiKey,
    },
  };
}

function updateConfigFile(configPath: string, apiKey: string): void {
  let config: Record<string, unknown> = {};

  if (existsSync(configPath)) {
    const raw = readFileSync(configPath, 'utf-8');
    config = JSON.parse(raw);
  } else {
    const dir = dirname(configPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  if (!config.mcpServers || typeof config.mcpServers !== 'object') {
    config.mcpServers = {};
  }

  (config.mcpServers as Record<string, unknown>).opentweet = buildMcpEntry(apiKey);

  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

export function runInstaller(apiKey: string): void {
  console.log('');
  console.log('🔍 Detecting installed AI clients...');
  console.log('');

  let installedCount = 0;

  for (const client of clients) {
    const configPath = getConfigPath(client);

    if (!isClientInstalled(client)) {
      console.log(`  ✗ ${client.name.padEnd(16)} — Not detected`);
      continue;
    }

    try {
      updateConfigFile(configPath, apiKey);
      console.log(`  ✓ ${client.name.padEnd(16)} — Updated ${configPath}`);
      installedCount++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ✗ ${client.name.padEnd(16)} — Error: ${msg}`);
    }
  }

  console.log('');

  if (installedCount === 0) {
    console.log('No AI clients detected. You can manually add this to your client config:');
    console.log('');
    console.log(JSON.stringify({ mcpServers: { opentweet: buildMcpEntry(apiKey) } }, null, 2));
    console.log('');
    console.log('See https://opentweet.io/mcp for setup guides.');
  } else {
    console.log(`Done! Restart your AI client${installedCount > 1 ? 's' : ''} to start using OpenTweet.`);
  }
}
