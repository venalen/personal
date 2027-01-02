FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Nothing to install or build: no runtime dependencies, and Node runs the TypeScript directly.
COPY package.json ./
COPY migrations/ ./migrations/
COPY src/ ./src/

CMD ["node", "src/index.ts"]
