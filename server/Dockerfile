FROM node:22-bookworm-slim

WORKDIR /app

# Install Python 3 + CPU PyTorch + Ultralytics for local YOLO11s civic inference
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    libgl1 \
    libglib2.0-0 \
  && pip3 install --no-cache-dir --break-system-packages \
    --extra-index-url https://download.pytorch.org/whl/cpu \
    torch torchvision ultralytics pillow \
  && rm -rf /var/lib/apt/lists/*

ENV PYTHON_BIN=python3

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p /app/data /app/uploads

EXPOSE 5000
CMD ["node", "index.js"]
