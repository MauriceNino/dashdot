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

When you are done with all that, you can start a dev server using `docker-compose`
with:

```bash
yarn dev
```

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
