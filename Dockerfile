FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --omit=dev --prefer-offline --no-audit

# Copy built dist
COPY dist/ ./dist/

# Expose port
EXPOSE 3002

# Run as non-root user
USER node

CMD ["node", "dist/http-server.js"]
