# 2026-12-10: Case-insensitive Status and subscribe failure tests

Prompt (summary): Fix the nits from the review of #385. Status is now compared
case-insensitively (trimmed) in subscribe and unsubscribe, matching Fluxline Books;
reactivation is logged as "reactivated"; more tests cover duplicates, a lowercase
`unsubscribed` row, a failing lookup and a failing reactivation PATCH.

Notes:

- A lookup timeout (504) is not covered: the real timeout would slow the suite.
