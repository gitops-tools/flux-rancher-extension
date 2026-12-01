import { ProductMetadata, ProductChildResourcePage, ProductChildCustomPage, ProductChildPage } from '@shell/core/plugin-products-external';
import { HeaderOptions } from '@shell/core/types';
import { STATE, NAME, NAMESPACE, AGE } from '@shell/config/table-headers';
import { FLUX_TYPES } from './utils/flux';

export { FLUX_TYPES };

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
  // Always visible: the Overview page explains what is and is not available. Each resource page
  // still hides itself when its own type is absent.
  resources: { store: 'cluster' }
};

export const overview: ProductChildCustomPage = {
  name:      'overview',
  labelKey:  'flux.overview.heading',
  component: () => import('./pages/FluxOverview.vue'),
  sideMenu:  { weight: 100 }
};

export const pages: ProductChildPage[] = [
  overview,
  page(FLUX_TYPES.KUSTOMIZATION, [col('source', 'fluxSource'), col('path', 'fluxPath'), REVISION]),
  page(FLUX_TYPES.HELM_RELEASE, [col('chart', 'fluxChart'), col('version', 'fluxChartVersion'), col('source', 'fluxSource'), REVISION]),
  page(FLUX_TYPES.GIT_REPOSITORY, [URL, col('ref', 'fluxRef'), REVISION, VERIFIED]),
  page(FLUX_TYPES.HELM_REPO, [URL, col('repoType', 'fluxRepoType')]),
  page(FLUX_TYPES.OCI_REPOSITORY, [URL, col('ref', 'fluxRef'), REVISION, VERIFIED]),
];
