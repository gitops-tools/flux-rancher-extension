# Flux UI Extension for Rancher

A Rancher UI extension that shows [Flux CD](https://fluxcd.io) resources in the cluster explorer.
It is read-only, apart from three actions on every Flux resource: **Reconcile now**, **Suspend** and **Resume**.

![Flux Overview](/docs/images/flux-overview.png "Rancher plugin Flux overview")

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
  - *Reconcile now* and *Suspend* are disabled on a suspended resource, and *Resume* is disabled on an active one. To force a reconcile of a suspended resource, resume it first.
  - All three use a JSON merge patch and are only enabled if you have `update` permission on the resource. They are also available as bulk actions.
- **Read-only:** create, edit and delete are disabled. YAML stays viewable.
- **Overview page:** the **Flux** menu entry is shown on every cluster and opens an Overview page. It lists the source, kustomize and helm controllers and which of their resource types you can list, with links to each list page. If none are available it shows an empty state with a link to the Flux install guide. If only some are, it adds a notice naming the missing ones. A missing CRD and a missing permission look the same to the UI, so the empty state mentions both.
- **Versions:** the Overview shows the Flux release (for example `v2.10.0`) as the page title ("Flux v2.10.0", or plain "Flux" when it cannot be read) and each controller's own version (the image tag) beside its name. They are read from the `app.kubernetes.io/part-of=flux` Deployments, and the release falls back to the Flux CRD labels. If the user cannot read Deployments or CRDs it says the information is unavailable. Two release versions are listed together while an upgrade is part-way through.
- **Resource pages:** each list page is hidden when its own CRD is missing or you cannot list it.

![OCI Repositories](/docs/images/oci-repositories.png "Rancher plugin displaying an OCI Repository")

## Requirements

- Rancher **2.15 or later**. The extension uses the experimental Product Registration API, and `package.json` pins `catalog.cattle.io/rancher-version: ">= 2.15.0-0"`.
- Flux installed on the cluster you browse. Flux is not part of the Rancher chart catalog. See the [Flux install docs](https://fluxcd.io/flux/installation/).
- Node 24 or later (see `.nvmrc`) and Yarn 1.

## Layout

```
pkg/flux/
  index.ts          registers the product (importTypes + addProduct)
  pages/            FluxOverview.vue, the landing page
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

## Install into a cluster

See [docs/installing.md](docs/installing.md) for Developer Load, building and pushing the container image, importing the extension catalog, and the GitHub Actions release route.

## Permissions

- The nav entries and list pages rely on the user's schema: if a user cannot list a Flux type, that type does not appear.
- Reconcile, Suspend and Resume need `update` on the resource.
- A standard user can see only the namespaces and clusters their role grants. Test with a non-admin account.

## Known limitations

- There is no dependency graph and no create/edit form. Use the YAML view or Flux itself to change resources.
- Dev-time helper docs for the extension API live in `.rancher-extension-docs/`, and `AGENTS.md` has the project rules.

## License

[Apache License 2.0](LICENSE).
