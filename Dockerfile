FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

# Install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy runtime source and prebuilt Rust WebAssembly core
COPY server.js main.js ./
COPY src ./src
COPY public ./public
COPY rust-core/tradingview_rust_core.wasm ./rust-core/tradingview_rust_core.wasm

# Ensure writable data directory and run as non-root user
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 8080

CMD ["node", "server.js"]
