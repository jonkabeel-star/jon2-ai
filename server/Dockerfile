# Build from repository root:
#   docker build -f server/Dockerfile -t jon2-video-api .
# Run the API and each worker as separate long-running services from this image.
FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

# FFmpeg/ffprobe are required by the render pipeline. Build tools allow native
# Node dependencies (argon2) to install on the Debian runtime image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY server/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund

COPY server/ ./
COPY video-studio.html /app/public/video-studio.html
COPY video-studio.js /app/public/video-studio.js

EXPOSE 3000
CMD ["node", "server.js"]
