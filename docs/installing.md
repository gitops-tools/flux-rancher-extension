# Installing the Flux UI Extension into a Rancher cluster

This guide covers installing the Flux extension into a running Rancher. For what the extension does, see the [README](../README.md).

## Before you start

| Requirement | Detail |
|---|---|
| Rancher | **2.15 or later**. The extension uses the experimental Product Registration API. |
| Admin access | Installing an extension needs the Rancher admin role (or equivalent global permissions). |
| Flux | Installed on each cluster you want to browse. The **Flux** menu entry only appears on clusters where the Kustomization CRD exists. See the [Flux install docs](https://fluxcd.io/flux/installation/). |
| Registry | A container registry Rancher can pull from (routes 2 and 3 only). |
| Build tools | Node 24+ (see `.nvmrc`) and Yarn 1 (routes 1 and 2). Route 2 also needs Docker or Podman, `helm`, `jq` and `yq`. |

## Choose an install route

| Route | Use it for | Persists | Needs a registry |
|---|---|---|---|
| [1. Developer Load](#route-1-developer-load-testing) | Trying a local build | Only if you tick persist | No |
| [2. Container image + catalog](#route-2-container-image-and-extension-catalog) | A real install, built by hand | Yes | Yes (or a kind cluster) |
| [3. GitHub Actions](#route-3-github-actions-release-pipeline) | Publishing tagged releases (`git tag v0.1.10`) | Yes | Yes (ghcr.io by default) |

All routes start by building the package:

```bash
yarn install
yarn build-pkg flux
```

The output goes to `dist-pkg/flux-<version>/`. The version comes from `pkg/flux/package.json`.

## Route 1: Developer Load (testing)

Rancher loads the bundle from a URL in your browser. Nothing is installed in the cluster.

1. Serve the built package:
   ```bash
   yarn serve-pkgs
   ```
   It prints a URL such as `http://127.0.0.1:4500/flux-<version>/flux-<version>.umd.min.js`.
2. In Rancher, open **Extensions** from the user menu or side menu.
3. Open the **⋮** menu (top right) and choose **Developer Load**.
4. Paste the URL. Tick **Persist extension by creating custom resource** if you want it to survive a reload.
5. Reload the browser.

If Rancher is served over HTTPS, the browser may block a plain `http://` script URL (mixed content). Serve the bundle over HTTPS or use route 2.

## Route 2: Container image and extension catalog

Each extension is packaged as a small container image that serves the built files. Rancher installs it from an extension catalog that points at that image.

### 1. Build the container image

#### What the image contains

`yarn publish-image` (which runs `publish-pkgs -c -n`) builds the extension, packages it as a Helm chart, then builds an image from the Dockerfile that ships with `@rancher/shell` (`node_modules/@rancher/shell/scripts/extension/helm/package/Dockerfile`). The image is:

- based on `registry.suse.com/bci/bci-base` with nginx installed,
- the built extension files and a Helm `index.yaml` copied into `/home/plugin-server/plugin-contents`,
- run as a non-root user, with nginx as the entrypoint.

You do not write a Dockerfile yourself.

#### Prerequisites

The script checks for these on your `PATH` and stops if one is missing:

- `node`, `yarn`, `git`, `jq`, `yq` and `helm`
- `docker` (running), or `podman` if you pass `-l`

You must also have run `yarn install`, and run the command from the repository root.

#### Build

The script runs `git rev-parse HEAD`, so the repository needs at least one commit. If you do not pass `-o`, the registry organisation is inferred from the `origin` git remote, so set a remote or pass `-o`.

```bash
yarn publish-image -r <registry> -o <org>
```

| Flag | Meaning |
|---|---|
| `-c` | Build a container image instead of publishing to GitHub Pages. Already set by `yarn publish-image`. |
| `-n` | Skip the chart re-check step, which errors on Linux. Already set by `yarn publish-image`. See [publish-pkgs-tar-error.md](publish-pkgs-tar-error.md). |
| `-r <registry>` | Registry host, for example `ghcr.io`. Omit for Docker Hub. |
| `-o <org>` | Registry organisation or user. |
| `-i <prefix>` | Image name prefix. Default `ui-extension-`. |
| `-l` | Build with Podman instead of Docker. |
| `-p` | Push the image after building. |
| `-f` | Rebuild even if the chart already exists. |
| `-v` | Verbose output. |

The image is named `<registry>/<org>/ui-extension-flux:<version>`. The version is the `version` in `pkg/flux/package.json`, and the name comes from the package directory. For example, with `-r ghcr.io -o my-org` and version 0.1.2 you get `ghcr.io/my-org/ui-extension-flux:0.1.2`.

Check the result:

```bash
docker images | grep ui-extension-flux
docker run --rm -p 8080:8080 <registry>/<org>/ui-extension-flux:<version>
```

Then open `http://localhost:8080/plugin/` in a browser or use `curl` to confirm the files are served. (Check the port in the nginx config if this does not respond.)

The script creates `tmp/`, `assets/` and `charts/` folders in the repository while it runs. Do not commit `tmp/`.

#### Build from the staged files (if the script fails late)

If the script stops at the final image step, it has already staged everything in `tmp/container`. You can build from there:

```bash
cd tmp/container
docker build -f package/Dockerfile -t <registry>/<org>/ui-extension-flux:<version> .
```

#### Multi-architecture images

The script builds for your machine's architecture only. If your cluster nodes use a different architecture (for example, you build on an arm64 laptop and run amd64 nodes), build with buildx from the staged files:

```bash
cd tmp/container
docker buildx build --platform linux/amd64,linux/arm64 \
  -f package/Dockerfile \
  -t <registry>/<org>/ui-extension-flux:<version> --push .
```

### 2. Push the image

Either add `-p` to the build command, or push it yourself:

```bash
docker login <registry>
docker push <registry>/<org>/ui-extension-flux:<version>
```

The script will not overwrite a tag that already exists in the registry. Bump `version` for each release.

For the registry to work with Rancher, the image must be pullable from the cluster. For a private registry you will add a pull secret when importing the catalog.

**Local kind cluster:** skip the push and load the image into the cluster instead.

```bash
yarn publish-image -r local -o dev
kind load docker-image local/dev/ui-extension-flux:<version> --name <cluster>
```

### 3. Import the catalog in Rancher

1. Open **Extensions**, then **⋮ → Manage Extension Catalogs → Import Extension Catalog**.
2. Enter the image reference without the tag, for example `<registry>/<org>/ui-extension-flux`.
3. For a private registry, choose or create an image pull secret.
4. Click **Load**.

### 4. Install the extension

1. On the **Extensions** page, open the **Available** tab.
2. Find **flux** and click **Install**. Pick the version.
3. Reload the browser when Rancher asks.

### Upgrading

1. Bump `version` in `pkg/flux/package.json`.
2. Rebuild and push the image (a new tag).
3. On the **Extensions** page, open **Installed** and click **Update**, then reload the browser.

## Route 3: GitHub Actions release pipeline

### Tag a release (`publish-image.yml`)

Pushing a tag that starts with `v` builds the extension image and pushes it to GitHub Container Registry:

```bash
# 1. Bump "version" in package.json and pkg/flux/package.json, commit, push
# 2. Tag and push
git tag v0.1.10
git push origin v0.1.10
```

The workflow:

1. Checks that the tag matches the version in `package.json` and every `pkg/*/package.json`. If not, it stops before building anything. `v0.1.10` with `0.1.9` in `package.json` fails.
2. Installs dependencies from `yarn.lock`, then runs lint and the unit tests.
3. Builds the image and pushes `ghcr.io/<owner>/ui-extension-flux:<version>` (owner lower-cased), for example `ghcr.io/gitops-tools/ui-extension-flux:0.1.10`. It uses the built-in `GITHUB_TOKEN`, so no secrets need setting up.

Then import it in Rancher as in [route 2, step 3](#3-import-the-catalog-in-rancher), using `ghcr.io/<owner>/ui-extension-flux` without the tag.

Things to know:
- **The package starts private, even though the repository is public.** A package inherits the repository's access permissions, not its visibility, and a new ghcr.io package is private by default. After the first push, open the package's settings on GitHub and set its visibility to **Public**. Until then Rancher cannot pull it without an image pull secret. A package linked to the repository by a workflow push may also show the repository's README. GitHub does not let you make a public package private again.
- **One shot per version:** the publish script refuses to overwrite a tag that already exists in the registry. To re-publish, bump the version and tag again.
- **amd64 only:** the image is built for the runner's architecture (amd64). Nodes on another architecture need a multi-architecture build (see [above](#multi-architecture-images)).
- **Don't also publish a GitHub release for the same tag.** The Rancher workflows below run on a published *release*, and expect tags named `<package>-<version>` such as `flux-0.1.10`. They would fail on `v0.1.10`.

### Rancher's release workflows

Two other workflows in `.github/workflows/` run when you publish a GitHub release (or trigger them manually):

- `build-extension-catalog.yml` builds the extension catalog image and pushes it to `ghcr.io`.
- `build-extension-charts.yml` publishes the extension as a Helm chart repository on the `gh-pages` branch.

To use them:

1. Make sure GitHub Pages is enabled for the `gh-pages` branch, and that Actions can write packages and contents.
2. Bump `version` in `pkg/flux/package.json`, commit, and publish a release tagged `flux-<version>`.
3. Once the workflows finish, import the catalog in Rancher as in [route 2, step 3](#3-import-the-catalog-in-rancher). Use the `ghcr.io/<owner>/...` image the workflow produced. Check the workflow run output for the exact name. If the package is private, add a pull secret.

Full details are in the [publishing docs](https://extensions.rancher.io/extensions/next/publishing).

## Verify the install

1. Open a cluster that has Flux installed in the cluster explorer.
2. A **Flux** entry should appear in the side menu, with pages for Kustomizations, HelmReleases, GitRepositories, HelmRepositories and OCIRepositories.
3. Open a resource and check that **Reconcile now**, **Suspend** and **Resume** are available.

If **Flux** is missing on a cluster, check that the Flux CRDs exist there (`kubectl get crd kustomizations.kustomize.toolkit.fluxcd.io`). The entry is hidden by design when they are absent.

## Permissions

- A user only sees the Flux types they can list.
- Reconcile, Suspend and Resume need `update` on the resource.
- Test with a non-admin account to confirm the experience for standard users.

## Uninstalling

On the **Extensions** page, open **Installed**, click **⋮** on **flux** and choose **Uninstall**, then reload the browser. To remove the catalog too, go to **⋮ → Manage Extension Catalogs** and delete it.

## Troubleshooting

| Symptom | Check |
|---|---|
| Extension not listed under **Available** | The catalog failed to load. Check the image reference and pull secret, and that the `ui-plugin-operator` pods in `cattle-ui-plugin-system` are healthy. |
| Installed but nothing shows | Reload the browser. Confirm Rancher is 2.15+ and the cluster has Flux CRDs. |
| Extension fails to load after an upgrade | Hard-refresh the browser to clear cached bundles. |
| Developer Load blocked | Mixed content. Serve the bundle over HTTPS. |
| `tar: Error is not recoverable` or `md5: command not found` from `publish-pkgs` | Use `yarn publish-image` (passes `-n`). See [publish-pkgs-tar-error.md](publish-pkgs-tar-error.md). |
| `fatal: Needed a single revision` from `publish-pkgs` | The repo has no commits yet. Commit first. |

For anything else, see the [troubleshooting guide](https://extensions.rancher.io/extensions/next/troubleshooting).
