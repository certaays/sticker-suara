# Sticker Suara Bot (WAHA)

Converts WhatsApp videos into a **Sticker (`.webp`) + Voice Note (`.ogg`)** combo using [WAHA](https://waha.devlike.pro/).

## Usage
Send a video on WhatsApp with the caption:
- `!ss` or `!stickersuara`

## Quick Start (VPS with Docker)
1. Copy `.env.example` to `.env` and optionally set `WAHA_API_KEY`.
2. Start WAHA + Bot:
   ```bash
   docker compose up -d --build
   ```
3. Check WAHA logs to scan the QR code:
   ```bash
   docker logs -f waha
   ```
4. *(Optional)* Proxy `127.0.0.1:3000` with Nginx if you want HTTPS access to the WAHA dashboard.

