# Unified Atomo Admin

The unified admin runs inside the existing Atomo Express server. It does not start or contact the separate Blog Publisher or News Publisher services.

## Admin routes

- `/admin/login` — server-verified admin login
- `/admin` — unified dashboard
- Bookings — read-only view of existing pre-bookings and captured payments
- Blog Publisher — create and delete blog entries
- News Publisher — create and delete news entries

The existing public `/api/blogs`, `/api/news`, and booking/payment routes remain in place.

## Required environment

Configure these variables in the server's protected environment (not in Git):

- `ADMIN_USERNAME`
- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET` — a random secret of at least 32 characters

Example secret generation (run on the server; store the output in the protected environment file):

```bash
openssl rand -base64 48
```

Do not commit admin credentials or session secrets. The admin uses an HttpOnly, SameSite=Strict signed session cookie. HTTPS is required for secure production use.

## Local content migration

On the server, after pulling this branch and while the original publisher repository is available locally:

```bash
npm run migrate:publishers
```

The migration copies the existing Blog Publisher JSON and uploaded images, plus News Publisher JSON and uploaded images, into the website's local content directories. It does not delete or modify the source publisher repository. Existing destination image files are not overwritten.

The migration source paths can be overridden with `BLOG_PUBLISHER_SOURCE` and `NEWS_PUBLISHER_SOURCE`.

## Run

```bash
npm run start:all
```

This builds the CSS and starts the single Atomo Express application. It does not start any publisher server.

## Content storage

- Blog list: `public/data/blogs-list.json`
- Blog details: `public/data/blogs/`
- Blog images: `public/uploads/blogs/`
- News: `news/pub_news.json`
- News images: `public/uploads/news/`
- Bookings: existing `PREBOOKING_DB_PATH` SQLite database (unchanged)
