// Single Vercel serverless entry point for the whole API.
//
// All backend logic (models, routes, middleware) lives in ONE place:
// backend/server.js. That same Express app is used for local development
// (`npm run dev` -> backend/server.js listens on port 5000) and here on
// Vercel, where the exported app acts as the serverless handler.
// This replaces the previous per-resource api/*.js copies that duplicated
// schemas and connection logic and drifted from backend/server.js.
module.exports = require('../backend/server');
