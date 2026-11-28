<<<<<<< HEAD
# PulseWorks AI

A secure, collaborative workspace dashboard built with React, TypeScript, Vite, and Zod.

## Getting started

1. Copy `.env.example` to `.env.local` and set values for your environment.
2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.
4. Create a production build with `npm run build`.

The workspace includes Overview, Tasks, Analytics, and Settings pages. Navigation is reflected in the URL hash, so workspace pages can be bookmarked and browser back/forward navigation works.

## Tasks API

Set `VITE_API_BASE_URL` in `.env.local` to enable live task data. PulseWorks makes a credential-free `GET {base URL}/tasks` request on startup; HTTPS is required except for localhost development. Do not put API keys or other credentials in the URL. The client rejects redirects, validates the JSON response with Zod, and limits the response to 500 tasks. If the API is unavailable or returns invalid data, the app displays the error and keeps the sample tasks available.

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

Allowed assignees are Olivia Rhye, Phoenix Baker, Lana Steiner, Demi Wilkinson, and Candice Wu. Priority must be `Low`, `Medium`, or `High`; status must be `To do`, `In progress`, or `In review`. The task creation form validates a strict schema in the browser before adding a task locally. The system banner refreshes its last-checked time every 30 seconds.
=======
# PulseWorks AI

A secure, collaborative workspace dashboard built with React, TypeScript, Vite, and Zod.

## Getting started

1. Copy `.env.example` to `.env.local` and set values for your environment.
2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.
4. Create a production build with `npm run build`.

The task creation form validates a strict schema in the browser before adding a task to the dashboard. The system banner refreshes its last-checked time every 30 seconds.
>>>>>>> 2e61635d5235209e70c9cd891433b996a7a129b5
