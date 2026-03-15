#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MCP_DIR="$(dirname "$SCRIPT_DIR")"
cd "$MCP_DIR"

VERSION=$(node -p "require('./package.json').version")
OUTPUT="opentweet-${VERSION}.mcpb"

echo "Building OpenTweet Desktop Extension v${VERSION}..."

# 1. Clean and rebuild
echo "  Compiling TypeScript..."
rm -rf dist
npm run build

# 2. Clean install production deps only
echo "  Installing production dependencies..."
rm -rf node_modules
npm ci --production 2>/dev/null || npm install --production

# 3. Create staging directory
STAGING=$(mktemp -d)
mkdir -p "$STAGING/server"

# 4. Copy manifest and assets
echo "  Staging files..."
cp manifest.json "$STAGING/"
cp EXTENSION_README.md "$STAGING/README.md"
[ -f icon.png ] && cp icon.png "$STAGING/"

# 5. Copy server files
cp -r dist "$STAGING/server/dist"
cp -r node_modules "$STAGING/server/node_modules"
cp package.json "$STAGING/server/"

# 6. Create .mcpb (zip)
echo "  Creating $OUTPUT..."
cd "$STAGING"
zip -rq "$MCP_DIR/$OUTPUT" . -x "*.DS_Store" -x "__MACOSX/*"
cd "$MCP_DIR"

# 7. Cleanup staging
rm -rf "$STAGING"

# 8. Reinstall all deps (including dev)
echo "  Restoring dev dependencies..."
npm install --silent 2>/dev/null || npm install

SIZE=$(du -h "$OUTPUT" | cut -f1)
echo ""
echo "Built: $OUTPUT ($SIZE)"
echo "Install by double-clicking in Claude Desktop or dragging into Settings."
