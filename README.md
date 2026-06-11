# ClaimIt — Payment Claim Tracker

Glassmorphism payment-claim tracker for contractors. EN / BM toggle, retention tracking,
overdue aging, project grouping, PDF claim certificates.

## Stack

- Pure HTML / CSS / vanilla JS (no build step)
- Chart.js via CDN
- Data persisted to `localStorage` (will migrate to Supabase)

## Local dev

```bash
python3 -m http.server 4200
# open http://localhost:4200
```

## Features

- Dashboard with outstanding hero, donut chart, overdue aging buckets
- Claims table with search, project filter, status filter
- Auto-grouped Projects view
- Print-friendly payment claim certificate (PDF via browser)
- Company settings (name, reg no, address, default retention %)
- Full EN / BM (Bahasa Malaysia) translation
- Responsive desktop + mobile with bottom nav and bottom-sheet modals
