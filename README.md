# Flux UI Extension for Rancher

A Rancher UI extension that shows [Flux CD](https://fluxcd.io) resources in the cluster explorer.
It is read-only, apart from three actions on every Flux resource: **Reconcile now**, **Suspend** and **Resume**.

## What it does

A **Flux** entry appears in the cluster explorer side menu. It has one list page for each of these kinds:

| Kind | Resource type | Columns (besides State, Name, Namespace, Age) |
|---|---|---|
| Kustomization | `kustomize.toolkit.fluxcd.io.kustomization` | Source, Path, Revision |
| HelmRelease | `helm.toolkit.fluxcd.io.helmrelease` | Chart, Chart Version, Source, Revision |
| GitRepository | `source.toolkit.fluxcd.io.gitrepository` | URL, Reference, Revision |
| HelmRepository | `source.toolkit.fluxcd.io.helmrepository` | URL, Type |
| OCIRepository | `source.toolkit.fluxcd.io.ocirepository` | URL, Reference, Revision |

- **State** is derived from `spec.suspend` and `status.conditions` and shown as Ready, Reconciling, Stalled, Failed, Suspended or Unknown. The rules are in `pkg/flux/utils/flux.ts`.
- **Detail pages** show the masthead, a Details tab (source, revision, interval and so on), and the usual Conditions, Events and Labels & Annotations tabs. Kustomizations also get an **Inventory** tab listing the objects they applied.
- **Actions**
  - *Reconcile now* sets the `reconcile.fluxcd.io/requestedAt` annotation, the same mechanism as `flux reconcile`.
  - *Suspend* and *Resume* patch `spec.suspend`.
  - All three use a JSON merge patch and are only enabled if you have `update` permission on the resource. They are also available as bulk actions.
- **Read-only:** create, edit and delete are disabled. YAML stays viewable.
- **Visibility:** the Flux product only appears on clusters where the Kustomization CRD exists. On a cluster without Flux, the menu entry is hidden. There is no "install Flux" screen.

![OCI Repositories](./oci-repositories.png)

## Requirements

- Rancher **2.15 or later**. The extension uses the experimental Product Registration API, and `package.json` pins `catalog.cattle.io/rancher-version: ">= 2.15.0-0"`.
- Flux installed on the cluster you browse. Flux is not part of the Rancher chart catalog. See the [Flux install docs](https://fluxcd.io/flux/installation/).
- Node 24 or later (see `.nvmrc`) and Yarn 1.

## Layout

```
pkg/flux/
  index.ts          registers the product (importTypes + addProduct)
  product.ts        product, pages and table columns
  models/           one model per Flux kind (extend utils/flux-model.ts)
  detail/           one detail page per kind (all render components/FluxDetail.vue)
  components/       FluxDetail.vue
  utils/            flux.ts (pure state logic), flux-model.ts (actions), i18n.ts
  l10n/en-us.yaml   translations, every key prefixed `flux.`
  __tests__/        unit tests
```

Filenames in `models/` and `detail/` must match the resource type exactly. A mismatch fails silently and the default page is shown.

## Develop

```bash
yarn install
yarn test        # unit tests
yarn lint
```

Run the extension in the dev server against a running Rancher:

```bash
API=https://<your-rancher-host> yarn dev
```

Then open https://localhost:8005 and sign in. The extension is loaded from source with hot reload.

## Build the extension package

```bash
yarn build-pkg flux
```

This writes the built extension to `dist-pkg/flux-<version>/`. It includes `package.json` and the `flux-<version>.umd.min.js` bundles.

To check the built bundle before deploying it, serve it locally:

```bash
yarn serve-pkgs
```

## Deploy into a cluster

There are two routes. Use **Developer Load** for quick testing and the **container image** route for a real install.

### Option 1: Developer Load (testing only)

Rancher loads the extension straight from a URL in your browser. Nothing is installed in the cluster, and the extension disappears when you reload the browser or log out.

1. Run `yarn serve-pkgs`. It prints the URL of the served package, something like `http://127.0.0.1:4500/flux-0.1.0/flux-0.1.0.umd.min.js`.
2. In Rancher, open **Extensions** from the user menu or side menu.
3. Open the **⋮** menu at the top right and choose **Developer Load**.
4. Paste the URL. Tick **Persist extension by creating custom resource** if you want it to survive a reload.
5. Reload the page. **Flux** appears in the cluster explorer on clusters that have Flux installed.

Developer Load needs the built bundle to be reachable from your browser. Rancher must also be able to load scripts from that origin, so a plain `http://` URL can be blocked when Rancher is served over HTTPS.

### Option 2: Container image + extension catalog (real install)

Each extension is published as a small container image that serves the built files. Rancher installs it from a catalog.

1. The publish script's final image step runs `git rev-parse HEAD`, so the repository needs at least one commit, or it stops with `fatal: Needed a single revision`. Commit first. Alternatively, run the script anyway: it stages everything in `tmp/container` before it fails, and you can build from there with `cd tmp/container && docker build -f package/Dockerfile -t <registry>/<org>/ui-extension-flux:0.1.0 .`.

2. Build the image, and push it with `-p`:

   ```bash
   yarn publish-pkgs -c -r <registry> -o <org> -p
   ```

   This builds `<registry>/<org>/ui-extension-flux:0.1.0`. Add `-i <prefix>` to change the `ui-extension-` prefix. Add `-l` to build with Podman. Run `yarn publish-pkgs -h` for all flags.

   For a local kind cluster, skip the push and load the image into the cluster instead:

   ```bash
   yarn publish-pkgs -c -r local -o dev
   kind load docker-image local/dev/ui-extension-flux:0.1.0 --name <cluster>
   ```

3. In Rancher, open **Extensions** and then **⋮ → Manage Extension Catalogs → Import Extension Catalog**.
4. Enter the image reference, for example `<registry>/<org>/ui-extension-flux`. Add a pull secret if the registry is private. Click **Load**.
5. Back on the **Extensions** page, open the **Available** tab, find **flux** and click **Install**.
6. Reload the browser when Rancher asks. The **Flux** entry now shows on any cluster with the Flux CRDs.

To roll out a new version, bump `version` in `pkg/flux/package.json`, then rebuild and push the image. Then use **Update** on the Extensions page.

### Option 3: GitHub Actions (automated)

The scaffold includes workflows in `.github/workflows/` (`build-extension-charts.yml`, `build-extension-catalog.yml`). They publish the extension as a Helm chart repo on GitHub Pages when you tag a release. You can then add the repo URL as a catalog on the Extensions page. See the [publishing docs](https://extensions.rancher.io/extensions/next/publishing).

## Permissions

- The nav entries and list pages rely on the user's schema: if a user cannot list a Flux type, that type does not appear.
- Reconcile, Suspend and Resume need `update` on the resource.
- A standard user can see only the namespaces and clusters their role grants. Test with a non-admin account.

## Known limitations

- There is no dependency graph and no create/edit form. Use the YAML view or Flux itself to change resources.
- Dev-time helper docs for the extension API live in `.rancher-extension-docs/`, and `AGENTS.md` has the project rules.

## License

[Apache License 2.0](LICENSE).
