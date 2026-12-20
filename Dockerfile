# Production multi-stage Dockerfile for Outpost offline server

# ============================================================
# Stage 1: Build the Go backend binary
# ============================================================
FROM golang:1.26-alpine AS builder

# Install git (needed for Go modules)
RUN apk add --no-cache git

WORKDIR /src

# Copy go module files
COPY backend/go.mod backend/go.sum ./

# Download dependencies
RUN go mod download

# Copy backend source (cmd + internal + engine)
COPY backend/cmd ./cmd/
COPY backend/internal ./internal/

# Build the Go binary (cross-compiled for Linux, CGO disabled for container-friendliness)
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o outpost ./cmd/outpost/

# ============================================================
# Stage 2: Build Node.js assets (console + site)
# ============================================================
FROM node:22-alpine AS node-builder

WORKDIR /src

# Install pnpm
RUN npm install -g pnpm@10.33.0

# Copy root workspace files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Copy all workspace packages
COPY apps/ ./apps/
COPY packages/ ./packages/

# Install dependencies with frozen lockfile
RUN pnpm install --frozen-lockfile

# Build console
RUN pnpm --filter @outpost/console build

# Build site
RUN pnpm --filter @outpost/site build

# ============================================================
# Stage 3: Final production image
# ============================================================
FROM alpine:3.20

# Install ca-certificates for HTTPS, and tzdata for time zones
RUN apk add --no-cache \
    ca-certificates \
    tzdata

# Copy Go binary from builder
COPY --from=builder /src/outpost /usr/local/bin/outpost

# Copy console static output from node-builder
COPY --from=node-builder /src/apps/console/dist ./outpost/dist/console

# Copy site static output from node-builder
COPY --from=node-builder /src/apps/site/dist ./outpost/dist/site

# Set working directory
WORKDIR /outpost

# Expose the port the server will listen on (default 8080)
EXPOSE 8080

# Environment variables (set at runtime):
# - ADDR: address to listen on (default :8080)
# - DB: path to SQLite database
# - DATA_DIR: path to data directory
# - SITE_DIST: path to site distribution
# - CONSOLE_DIST: path to console distribution

# Default entrypoint
ENTRYPOINT ["outpost"]

# Default command with listen address and dist paths
CMD ["-addr", ":8080", "-site-dist", "/outpost/dist/site", "-console-dist", "/outpost/dist/console"]