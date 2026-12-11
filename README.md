# PulseWorks AI

A secure, collaborative workspace dashboard built with React, TypeScript, Vite, and Zod.

## Getting started

1. Copy `.env.example` to `.env.local` and set values for your environment. During development, the app defaults to the API on the same local hostname (`localhost` or `127.0.0.1`) when `VITE_API_BASE_URL` is unset; set it to an empty value to use the local demo without authentication.
2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.
4. Create a production build with `npm run build`.

The workspace includes Overview, Tasks, Analytics, and Settings pages. Navigation is reflected in the URL hash, so workspace pages can be bookmarked and browser back/forward navigation works.

## Tasks API

Set `VITE_API_BASE_URL` in `.env.local` to connect to the live workspace. With an API URL configured, users must register or sign in before entering the workspace; task requests use the HttpOnly session cookie and never expose the JWT to JavaScript. HTTPS is required except for localhost development. Do not put API keys or other credentials in the URL. The client rejects redirects, validates the JSON response with Zod, and limits the response to 500 tasks. If the task API is unavailable or returns invalid data after sign-in, the app displays the error and keeps sample tasks available. In development, the API defaults to port `3000` on the same hostname as the frontend (`localhost` or `127.0.0.1`); set `VITE_API_BASE_URL` to an empty value to use local demo mode. Production deployments should configure the API URL explicitly.

The endpoint must return a JSON array with this shape:

```json
[
  {
    "id": "PW-2048",
    "title": "Finalize Q3 product roadmap",
    "description": "Align milestones with the product and engineering teams.",
    "assignee": "Olivia Rhye",
    "priority": "High",
    "dueDate": "2026-11-29",
    "status": "In progress"
  }
]
```

Allowed assignees are Olivia Rhye, Phoenix Baker, Lana Steiner, Demi Wilkinson, and Candice Wu. Priority must be `Low`, `Medium`, or `High`; status must be `To do`, `In progress`, or `In review`. The task creation form validates a strict schema in the browser, then creates tasks through `POST /tasks` when the API is configured; without an API it continues to add sample tasks locally. Image attachments require the API. The system banner refreshes its last-checked time every 30 seconds.

## Backend API

The Express and MongoDB API is in `pulseworks-backend/`.

1. Copy `pulseworks-backend/.env.example` to `pulseworks-backend/.env`, set `MONGODB_URI`, and replace `AUTH_JWT_SECRET` with at least 32 random characters. Set `OPENAI_API_KEY` on the backend to enable AI task summaries (`OPENAI_MODEL` defaults to `gpt-4o-mini`); set `CLOUDINARY_URL` to enable image uploads.
2. From `pulseworks-backend/`, run `npm install` and `npm run dev`.
3. The frontend defaults to the local API in development. If you configure `VITE_API_BASE_URL` explicitly, use the same local hostname as the frontend (for example, `http://localhost:3000/api` or `http://127.0.0.1:3000/api`).

Registration and login are available when the local development API is running or `VITE_API_BASE_URL` is configured. Registration creates a `Member` account; passwords are stored as scrypt hashes. Login sets a signed, one-hour JWT in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production), and logout clears it. The API never returns the password hash or JWT to browser JavaScript. The cookie is sent only to the API; keep the frontend and API on HTTPS in production and configure `CORS_ORIGINS` to the exact frontend origin.

The API uses Helmet security headers, credentialed CORS limited to the exact origins in `CORS_ORIGINS` (default: `http://localhost:5173`), limits JSON request bodies to 10 KB, validates and trims allowlisted fields, and returns sanitized public objects. Task creation accepts an optional raster image attachment up to 5 MB; the backend uploads it to Cloudinary over HTTPS and stores the returned secure URL in MongoDB. Configure `CLOUDINARY_URL` only in the backend environment to enable attachments; without it, task creation without an attachment still works, while an attachment request returns a configuration error. The API enforces these roles on the server:

- `Member`: read, create, and update shared workspace tasks.
- `Admin`: all member task permissions, task deletion, and all user-management routes.

## Ask questions on attachment documents

The Documents page accepts PDF, DOCX, and TXT files up to 10 MB. The backend extracts text, splits it into overlapping chunks, creates `text-embedding-3-small` embeddings through OpenAI, and stores vectors in the configured Pinecone index. MongoDB stores document ownership, filename, status, and chunk text. Each document uses a private Pinecone namespace derived from the authenticated account and document ID, so retrieval cannot cross document or account boundaries. Questions use semantic Pinecone retrieval, then OpenAI answers only from the matching excerpts and returns source snippets.

Configure `PINECONE_API_KEY`, `PINECONE_INDEX_HOST`, `OPENAI_API_KEY`, and optionally `OPENAI_EMBEDDING_MODEL` in `pulseworks-backend/.env`. The Pinecone index dimension must match the embedding model (1,536 for `text-embedding-3-small`). Keep all credentials server-side. Document uploads are limited to 10 requests per account per 15 minutes and questions to 30 requests per account per 15 minutes.

To establish the first administrator, register the first account and promote it directly in MongoDB, for example with `db.users.updateOne({ email: "admin@example.com" }, { $set: { role: "Admin" } })` in `mongosh`. Public registration cannot select a role. Admins can create accounts with `POST /api/users`; user-management requests require an Admin session.

## Live activity and workspace chat

When signed in with the backend configured, the Activity page connects to Socket.IO at `/api/socket.io` using the existing HttpOnly session cookie. The socket handshake validates the same signed session and active account as the REST API; unauthenticated clients cannot join the workspace room. Task creation, updates, deletion, and chat messages publish live activity. Activity history is limited to the latest 100 entries and chat history to the latest 50 messages. Messages are persisted in MongoDB, limited to 1,000 characters, and rate-limited to 30 per connection every 10 seconds. `GET /api/workspace/activity` and `GET /api/workspace/messages` are authenticated history endpoints. Configure `CORS_ORIGINS` to include the exact frontend origin for both the API and Socket.IO connection.

Routes:

- `POST` `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`; `GET` `/api/auth/me`
- Authenticated `GET` `/api/workspace/activity`, `/api/workspace/messages`; Socket.IO message event `workspace:message:send`
- Authenticated `GET`, `POST` `/api/tasks`; `GET`, `PUT`, `PATCH` `/api/tasks/:id`; Admin-only `DELETE` `/api/tasks/:id`
- Admin-only `GET`, `POST` `/api/users`; `GET`, `PUT`, `PATCH`, `DELETE` `/api/users/:id`
- Authenticated `POST` `/api/ai/summarize-task` (10 requests per account per 15 minutes)
- Authenticated `GET`, `POST` `/api/documents`; `DELETE` `/api/documents/:id`; authenticated `POST` `/api/documents/:id/questions`
- `GET` `/api/health`

Task responses match the frontend task format. Task assignees, priorities, and statuses are restricted to the values used by the workspace UI. AI task summaries are requested from the task form and proxied server-side to OpenAI; task title and description are sent to the configured provider only when a member requests a summary. Keep `OPENAI_API_KEY` server-side and never add it to frontend environment variables. The rate limiter is process-local; use shared rate-limit storage when running multiple backend instances. Without an API URL configured, the frontend remains in its local sample-data demo mode and AI summaries are unavailable.
