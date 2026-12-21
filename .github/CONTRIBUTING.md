# Contributing

The simplest way of contributing is to create
[a new issue](https://github.com/MauriceNino/dashdot/issues) using the
corresponding templates for feature-requests and bug-reports.

If you are able to, you can also create a
[pull request](https://github.com/MauriceNino/dashdot/pulls) to add the wanted
features or fix the found bug yourself. Any contribution is highly appreciated!

## Setup

To start working on this project, run the following series of commands:

```bash
git clone https://github.com/MauriceNino/dashdot &&\
  cd dashdot &&\
  yarn &&\
  yarn build
```

After that, you might need to restart Visual Studio Code, because otherwise there
can be some errors with Typescript.

When you are done with all that, you can start Dashdot in one of these ways:

| Command                     | Where  | What                                                  |
| --------------------------- | ------ | ----------------------------------------------------- |
| `yarn dev`                  | local  | hot reload, single process                            |
| `yarn dev:hardened`         | local  | hot reload, agent + web server                        |
| `yarn prod`                 | local  | production build, single process                      |
| `yarn prod:hardened`        | local  | production build, agent + web server                  |
| `yarn dev:docker`           | Docker | hot reload, single container                          |
| `yarn dev:docker:hardened`  | Docker | hot reload, agent + unprivileged web server container |
| `yarn prod:docker`          | Docker | production image, single container                    |
| `yarn prod:docker:hardened` | Docker | production image, agent + hardened web server         |

The hot reload modes serve the view on port 3000 and the server on port 3001, the production modes
serve both on port 3001. `DASHDOT_ROLE` (`single`, `agent` or `web`) sets
what a server process runs. Locally, the agent's socket is `tmp/agent.sock`, unless `DASHDOT_AGENT_SOCKET`
is set. `yarn dev:agent` and `yarn dev:web` in `apps/server` run only the agent or only the web server
with hot reload, with the socket in `/run/dashdot` (as in the Docker setup).

## Git

Please use `main` as the base branch for your work.

Please use [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, `chore:` ...)
for your commit messages - release notes are generated from them.

## Releasing

Versions follow [SemVer](https://semver.org). There is no version-bump commit and no changelog file:
the version is taken from the tag and the release notes are generated from commit messages.

1. Make sure `main` is green.
2. Tag the commit on `main` and push the tag:

   ```bash
   git tag v1.2.3
   git push origin v1.2.3
   ```

   Use a suffix such as `v1.3.0-rc.1` for a pre-release.

3. The **Deploy** workflow builds and pushes the Docker images, creates the GitHub Release and updates the docs.
   Pre-releases skip the `latest` image tags and the docs.

Every push to `main` publishes the `dev` images (`mauricenino/dashdot:dev`, `nvidia-dev`), and every push to another
branch publishes images tagged with the branch name. Pull requests only run the checks (the **Test** workflow, which **Deploy** also runs first).
