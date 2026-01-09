FROM node:20-alpine

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm

# Copy workspace files
COPY package.json pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/dashboard/package.json packages/dashboard/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/dashboard packages/dashboard

# Build
RUN pnpm --filter @exoshell/shared build
RUN pnpm --filter @exoshell/dashboard build

# Expose port
EXPOSE 3000

# Start
CMD ["pnpm", "--filter", "@exoshell/dashboard", "start"]
