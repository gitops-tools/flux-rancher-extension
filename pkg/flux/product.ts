import { ProductMetadata, ProductChildResourcePage } from '@shell/core/plugin-products-external';
import { HeaderOptions } from '@shell/core/types';
import { STATE, NAME, NAMESPACE, AGE } from '@shell/config/table-headers';

export const FLUX_TYPES = {
  KUSTOMIZATION:  'kustomize.toolkit.fluxcd.io.kustomization',
  HELM_RELEASE:   'helm.toolkit.fluxcd.io.helmrelease',
  GIT_REPOSITORY: 'source.toolkit.fluxcd.io.gitrepository',
  HELM_REPO:      'source.toolkit.fluxcd.io.helmrepository',
  OCI_REPOSITORY: 'source.toolkit.fluxcd.io.ocirepository',
};

const col = (name: string, value: string, extra: Partial<HeaderOptions> = {}): HeaderOptions => ({
  name, labelKey: `flux.table.${ name }`, value, sort: [value], search: [value], ...extra
} as HeaderOptions);

const BASE = [STATE, NAME, NAMESPACE];
const REVISION = col('revision', 'fluxRevision');
const URL = col('url', 'fluxUrl');
const VERIFIED = col('verified', 'fluxVerificationState', {
  formatter: 'FluxVerified', search: false, width: 90
});

/** Read-only: no create/edit/delete, but YAML stays viewable. Models add suspend/resume/reconcile. */
const can = {
  create: false, edit: false, remove: false, yaml: true
};

const page = (type: string, localHeaders: HeaderOptions[]): ProductChildResourcePage => ({
  type,
  can,
  listConfig: { localHeaders: [...BASE, ...localHeaders, AGE] as HeaderOptions[] }
});

export const product: ProductMetadata = {
  name:      'flux',
  labelKey:  'flux.title',
  sideBar:   { weight: 90, icon: { name: 'extension' } },
  // Any Flux controller's CRDs are enough to show the product. Each page hides itself when its own
  // type is absent, so a cluster without (say) helm-controller just has no HelmRelease entry.
  enable:    { ifHaveGroup: /^(.*\.)?toolkit\.fluxcd\.io$/ },
  resources: { store: 'cluster' }
};

export const pages: ProductChildResourcePage[] = [
  page(FLUX_TYPES.KUSTOMIZATION, [col('source', 'fluxSource'), col('path', 'fluxPath'), REVISION]),
  page(FLUX_TYPES.HELM_RELEASE, [col('chart', 'fluxChart'), col('version', 'fluxChartVersion'), col('source', 'fluxSource'), REVISION]),
  page(FLUX_TYPES.GIT_REPOSITORY, [URL, col('ref', 'fluxRef'), REVISION, VERIFIED]),
  page(FLUX_TYPES.HELM_REPO, [URL, col('repoType', 'fluxRepoType')]),
  page(FLUX_TYPES.OCI_REPOSITORY, [URL, col('ref', 'fluxRef'), REVISION, VERIFIED]),
];
