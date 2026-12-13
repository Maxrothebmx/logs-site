# Logs website

Public site plus a hidden order page at `/o/kx7r2m9q/` (the URL behind the counter QR code).
Orders post to `/api/order`, which emails them with the receipt photo attached using [Resend](https://resend.com).

## Run locally

    npm install
    RESEND_API_KEY=re_xxx ORDER_EMAIL_TO=you@example.com npm start

## Deploy on Render

Render reads `render.yaml`. Set `RESEND_API_KEY` and `ORDER_EMAIL_TO` in the service's Environment tab.
Render's free plan blocks outbound SMTP, which is why email goes through Resend's HTTPS API.

## Changing the hidden order URL

Rename the `public/o/kx7r2m9q` folder, update `public/robots.txt` if needed, and print a new QR code.
