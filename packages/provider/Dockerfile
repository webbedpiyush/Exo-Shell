FROM node:20-alpine

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm

# Copy workspace files
COPY package.json pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/provider/package.json packages/provider/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/provider packages/provider

# Build
RUN pnpm --filter @exoshell/shared build
RUN pnpm --filter @exoshell/provider build

# Expose port
EXPOSE 3001

# Start
CMD ["node", "packages/provider/dist/server.js"]
