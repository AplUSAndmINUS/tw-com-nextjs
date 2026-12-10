# 2026-12-10: Newsletter unsubscribe marks the row

Prompt (summary): Change `api/unsubscribe` so it no longer deletes the Email
Distribution List row. Set `Status` = `Unsubscribed` and `UnsubscribedAt` instead,
so Fluxline Books can read the opt-out. Same change as fluxline.pro and
theresonantidentity.com.

Notes:

- The PATCH sends one fixed body (timestamp computed once), so the shared client's
  retry is safe.
- `subscribe` is unchanged: it never checks for an existing row, so a returning
  subscriber gets a second row with a blank Status. Flagged on the PR.
