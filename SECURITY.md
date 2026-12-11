# Security

## Reporting a vulnerability

Report security problems privately, never in a public issue: use **Report a vulnerability** on the
repository's **Security** tab, which opens a private advisory that only the maintainers can see. If the button
is missing, open an issue that asks for a private contact, without any details. Say what you found, how to
reproduce it and what it affects. We fix it on a private branch and credit you if you wish.

Dictora handles health records. Test with the fictional demo data only, never with a real person's data.

Fixes go to the default branch; there are no maintained release branches.

## Secrets

- No key lives in git, in logs or in the browser. Keys are used on the server only and come from `.env` (see
  `.env.example`) or the host's environment variables.
- `npm run secrets:check` scans every tracked file, and every new file that git would add, for key-shaped
  strings and for the revoked Round 2 speech key, by its hash. It prints only the file, the line and the
  pattern, never the value. CI runs it on every push and pull request.
- If a key leaks, revoke it at the provider first, then remove it from the repo.
