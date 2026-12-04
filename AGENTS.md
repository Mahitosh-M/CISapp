# Repository workflow

- Work on dev or feature branches in development checkouts. Preserve existing local modifications.
- Merge tested changes into main and push main before deploying live.
- Deploy from a separate clean release checkout whose HEAD equals the latest origin/main. Use npm run deploy:main with explicit targets as needed; it rejects dirty or unmerged commits.
- Keep normal terminal development checkouts on development branches, not main or detached release commits.

- The two working branches are dev (test features) and main (live users). Use dev for new development.
- Before merging any new changes into main, present the tested changes and obtain the user's explicit permission. Earlier deployment authorization does not approve a future merge.
- main must match the published live release. Never force-push, reset or deploy dev to production.
