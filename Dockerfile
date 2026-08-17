FROM node:22-bookworm-slim

WORKDIR /app
COPY server/execution/requirements-pty.txt /tmp/requirements-pty.txt
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pytest python3-coverage python3-venv gcc g++ clang make ca-certificates \
    && python3 -m venv /opt/pty-venv \
    && /opt/pty-venv/bin/pip install --no-cache-dir -r /tmp/requirements-pty.txt \
    && rm -rf /var/lib/apt/lists/* /tmp/requirements-pty.txt

COPY . .
RUN npm install -g corepack@latest && corepack pnpm install && corepack pnpm run build

ENV NODE_ENV=production
ENV PYTHON_BIN=/opt/pty-venv/bin/python
CMD ["node", "dist/index.js"]
