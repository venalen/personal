# site

The top of https://venalen.github.io/personal/. `.github/workflows/pages.yml` publishes this folder with each project in its own folder beside it. Every deploy replaces the whole site, so all projects have to be in that one workflow.

To add a project:

1. Add its build steps to the `build` job, and a line to "Put the site together" that copies its output to `_site/<name>`.
2. Add its folder to both `paths` lists.
3. Link to it from `index.html`, which for now only forwards to the game.

All projects here share one origin, so they share `localStorage` and caches. Prefix keys and cache names with the project's name, and keep each service worker inside its own folder.

`sw.js` removes the service worker left from when the game was at this address. It can go once no device has opened the old version for a while.
