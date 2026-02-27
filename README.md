# Digital Footprint Score Web App

A full-stack web app that estimates a **Digital Footprint Score (0–100)** from an email address or username.

## Features

- Input: email or username
- Calculates a score and risk tier:
  - **0-20:** Minimal footprint
  - **21-50:** Moderate footprint
  - **51-80:** High footprint
  - **81-100:** Very high footprint
- Shows signal breakdown:
  - public social/profile presence checks
  - breach checks (via Have I Been Pwned API when configured)
  - metadata indicators (e.g., disposable email domain, public Gravatar endpoint)
- Loading state and error handling in the UI

## Tech Stack

- **Backend:** Node.js HTTP server (no external dependencies)
- **Frontend:** Vanilla HTML/CSS/JavaScript

## Project Structure

```
.
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── .env.example
├── package.json
├── README.md
└── server.js
```

## Local Installation

1. Ensure Node.js 18+ is installed.

2. Install dependencies (none required, but this validates npm setup):

```bash
npm install
```

3. Configure environment variables:

```bash
cp .env.example .env
```

4. Export variables from `.env` (because this project intentionally avoids dotenv):

```bash
set -a && source .env && set +a
```

5. Run the server:

```bash
npm start
```

6. Open the app:

- `http://localhost:3000`

## API Endpoint

### `POST /api/check-footprint`

Request body:

```json
{
  "input": "jane.doe@example.com"
}
```

Response includes score, risk level, and signal breakdown in JSON.

## Safe External API Usage

- Keep API secrets in environment variables, **never** hard-code keys in frontend code.
- `HIBP_API_KEY` is only read server-side.
- If key is missing, the app safely skips breach checks and returns a note.
- Add rate-limiting and caching in production to avoid abuse and API limits.

## Deployment Options

### Render / Heroku / Railway

- Create a new web service from this repository.
- Build command: `npm install`
- Start command: `npm start`
- Add env vars: `HIBP_API_KEY`, `PORT` (if required by platform)

### Vercel / Netlify

- Use a Node hosting target (or adapt `server.js` to a serverless function).
- Add environment variable `HIBP_API_KEY` in project settings.

## Notes

- Some sites may block automated requests or return false negatives.
- Breach checks require a valid Have I Been Pwned API key.
- This is an estimation tool, not a formal forensic or legal assessment.
