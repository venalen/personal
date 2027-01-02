FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Nothing to build: Node runs the TypeScript directly.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY migrations/ ./migrations/
COPY src/ ./src/

CMD ["node", "src/index.ts"]
