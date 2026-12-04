# Repository workflow

- Work on dev or feature branches in development checkouts. Preserve existing local modifications.
- Merge tested changes into main and push main before deploying live.
- Deploy from a separate clean release checkout whose HEAD equals the latest origin/main. Use npm run deploy:main with explicit targets as needed; it rejects dirty or unmerged commits.
- Keep normal terminal development checkouts on development branches, not main or detached release commits.
