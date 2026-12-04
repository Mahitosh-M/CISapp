# Development and live releases

Make changes on dev or feature branches. Keep terminal development checkouts on those branches. Do not reset or overwrite local development work to match a deployment.

Live cisapp-236ab deployments must use the exact clean origin/main commit. Merge and push tested development changes into main first, then deploy from a separate clean release worktree. npm run deploy:main verifies that HEAD equals the latest origin/main and rejects dirty or unmerged code before building or deploying. It defaults to Hosting; explicit targets can be passed after --.

The package version and Vite/Node/Firebase CLI version describe package or tooling versions. They do not identify the deployed Git commit. Check git branch --show-current and git log -1 --oneline in the development checkout; check origin/main for the live source.
