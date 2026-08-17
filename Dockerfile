FROM eclipse-temurin:21-jdk

WORKDIR /app
COPY server/execution/requirements-pty.txt /tmp/requirements-pty.txt
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      curl \
      ca-certificates \
      python3 \
      python3-pytest \
      python3-coverage \
      python3-venv \
      gcc \
      g++ \
      clang \
      make \
      coreutils \
      util-linux \
    && python3 -m venv /opt/pty-venv \
    && /opt/pty-venv/bin/pip install --no-cache-dir -r /tmp/requirements-pty.txt \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && npm install -g corepack@latest \
    && rm -rf /var/lib/apt/lists/* /tmp/requirements-pty.txt

COPY . .
RUN corepack pnpm install && corepack pnpm run build

ENV NODE_ENV=production
ENV PYTHON_BIN=/opt/pty-venv/bin/python
CMD ["node", "dist/index.js"]
