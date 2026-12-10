# 2026-12-10: Returning subscribers are reactivated

Prompt (summary): TW.com should act the same as fluxline.pro and theresonantidentity.com.
After the unsubscribe change (PR #384) a returning subscriber would get a second row
next to their old Unsubscribed row. Subscribe now looks for the email first: if rows
exist it clears `Status` and `UnsubscribedAt` on any unsubscribed one and adds nothing;
otherwise it creates the row as before.

Notes:

- The list-item POST still passes `maxRetries: 0`. The lookup (GET) and the reactivating
  PATCH (fixed body) are safe to retry.
- Two existing subscribe tests stub the new lookup; two new tests cover reactivation and
  an already-subscribed reader.
