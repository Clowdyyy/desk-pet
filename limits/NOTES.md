# Claude usage source (checked 2026-12-16)

`GET https://api.anthropic.com/api/oauth/usage`
Headers: `Authorization: Bearer <claudeAiOauth.accessToken from ~/.claude/.credentials.json>`, `anthropic-beta: oauth-2025-04-20`.
Response (relevant part, values masked):
```
{"five_hour": {"utilization": 53.0, "resets_at": "2026-12-16T12:40:00.227...+00:00", ...},
 "seven_day": {"utilization": 92.0, "resets_at": "2026-12-16T19:00:00.227...+00:00", ...}, ...}
```
`utilization` is percent used (0-100). `resets_at` is ISO 8601; treat naive as UTC. Either window can be null.
Read-only, no model request, does not consume quota. The token is never written or logged; expired token -> claude: null (Claude Code refreshes it itself).
