// Flux CRs are unstructured from the UI's point of view.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export const FLUX_TYPES = {
  KUSTOMIZATION:  'kustomize.toolkit.fluxcd.io.kustomization',
  HELM_RELEASE:   'helm.toolkit.fluxcd.io.helmrelease',
  GIT_REPOSITORY: 'source.toolkit.fluxcd.io.gitrepository',
  HELM_REPO:      'source.toolkit.fluxcd.io.helmrepository',
  OCI_REPOSITORY: 'source.toolkit.fluxcd.io.ocirepository',
};

export interface FluxCondition {
  type: string;
  status: 'True' | 'False' | 'Unknown';
  reason?: string;
  message?: string;
  lastTransitionTime?: string;
}

export interface FluxObject {
  spec?: { suspend?: boolean; [key: string]: Json };
  status?: { conditions?: FluxCondition[]; [key: string]: Json };
}

export type FluxStateKey = 'ready' | 'reconciling' | 'stalled' | 'failed' | 'suspended' | 'unknown';

export interface FluxStateMeta {
  /** Translation key for the display label */
  labelKey: string;
  /** Shell colour class, e.g. `text-success` */
  color: string;
}

export const FLUX_STATES: Record<FluxStateKey, FluxStateMeta> = {
  ready:       { labelKey: 'flux.state.ready', color: 'text-success' },
  reconciling: { labelKey: 'flux.state.reconciling', color: 'text-info' },
  stalled:     { labelKey: 'flux.state.stalled', color: 'text-error' },
  failed:      { labelKey: 'flux.state.failed', color: 'text-error' },
  suspended:   { labelKey: 'flux.state.suspended', color: 'text-warning' },
  unknown:     { labelKey: 'flux.state.unknown', color: 'text-muted' }
};

export function findCondition(obj: FluxObject, type: string): FluxCondition | undefined {
  return obj?.status?.conditions?.find((c) => c.type === type);
}

/**
 * Derive a single display state from a Flux object.
 *
 * Precedence: suspended > stalled > ready > reconciling > failed > unknown.
 * Flux reports "in progress" as Ready=Unknown (or False) plus Reconciling=True, so Reconciling
 * must be checked before treating Ready=False as a failure.
 */
export function fluxState(obj: FluxObject): FluxStateKey {
  if (obj?.spec?.suspend === true) {
    return 'suspended';
  }

  if (findCondition(obj, 'Stalled')?.status === 'True') {
    return 'stalled';
  }

  const ready = findCondition(obj, 'Ready');

  if (ready?.status === 'True') {
    return 'ready';
  }

  if (findCondition(obj, 'Reconciling')?.status === 'True') {
    return 'reconciling';
  }

  if (ready?.status === 'False') {
    return 'failed';
  }

  return 'unknown';
}

export interface InventoryEntry {
  namespace: string;
  name: string;
  group: string;
  kind: string;
  version?: string;
  /** Unique across the inventory (names alone are not), for use as a table row key. */
  key: string;
}

/**
 * Parse a Kustomization inventory entry id of the form `<namespace>_<name>_<group>_<kind>`.
 * Namespace is empty for cluster-scoped objects and group is empty for core types.
 *
 * Flux encodes `:` in object names as `__` (e.g. RBAC `system:controller:foo`), so the name can
 * itself contain underscores. Namespace, group and kind cannot, so the name is whatever sits
 * between the first part and the last two.
 */
export function parseInventoryEntry(entry: { id: string; v?: string }): InventoryEntry | null {
  const parts = (entry?.id || '').split('_');

  if (parts.length < 4) {
    return null;
  }

  const namespace = parts[0];
  const group = parts[parts.length - 2];
  const kind = parts[parts.length - 1];
  const name = parts.slice(1, -2).join('_').replace(/__/g, ':');

  return {
    namespace, name, group, kind, version: entry.v, key: entry.id
  };
}

/** Format a Flux source reference as `Kind/name` (or `Kind/namespace/name` when cross-namespace). */
export function formatRef(ref?: { kind?: string; name?: string; namespace?: string }, ownNamespace?: string): string {
  if (!ref?.name) {
    return '';
  }

  const ns = ref.namespace && ref.namespace !== ownNamespace ? `${ ref.namespace }/` : '';

  return `${ ref.kind || 'Source' }/${ ns }${ ref.name }`;
}

export type VerificationState = 'verified' | 'failed' | 'none';

export interface Verification {
  state: VerificationState;
  /** Message from the SourceVerified condition, e.g. "verified signature of revision ..." */
  message: string;
  /** `spec.verify.provider` (OCIRepository) or `spec.verify.mode` (GitRepository) */
  method: string;
  /** Flux's fingerprint of the verification outcome, when reported */
  fingerprint: string;
}

/**
 * Summarise source verification for a GitRepository or OCIRepository.
 *
 * Flux reports the outcome as the `SourceVerified` condition and does not store the signature
 * itself, so the condition message is the most detail available. `none` covers both "verification
 * not configured" and "configured but not evaluated yet".
 */
export function verification(obj: FluxObject): Verification {
  const verify = obj?.spec?.verify;
  const cond = findCondition(obj, 'SourceVerified');
  const base = {
    message:     cond?.message || '',
    method:      verify?.provider || verify?.mode || '',
    fingerprint: obj?.status?.sourceVerificationFingerprint || ''
  };

  if (!verify || !cond) {
    return { ...base, state: 'none' };
  }

  if (cond.status === 'True') {
    return { ...base, state: 'verified' };
  }

  return { ...base, state: cond.status === 'False' ? 'failed' : 'none' };
}

export interface FluxController {
  /** Controller name as Flux documents it, e.g. `source-controller`. Not translated. */
  name: string;
  /** Resource types this controller's CRDs provide. */
  types: string[];
  /** Types the current user can list on this cluster. */
  available: string[];
  /** Every one of the controller's types is available. */
  installed: boolean;
}

/** The Flux controllers this extension covers, and the resource types each one owns. */
export const FLUX_CONTROLLERS: { name: string; types: string[] }[] = [
  { name: 'source-controller', types: [FLUX_TYPES.GIT_REPOSITORY, FLUX_TYPES.HELM_REPO, FLUX_TYPES.OCI_REPOSITORY] },
  { name: 'kustomize-controller', types: [FLUX_TYPES.KUSTOMIZATION] },
  { name: 'helm-controller', types: [FLUX_TYPES.HELM_RELEASE] },
];

/**
 * Work out which Flux controllers are usable on the current cluster.
 *
 * A type is "available" when the user can list it. That is the only signal the UI has: a missing CRD
 * and a missing permission both leave the type out of the user's schemas, so the two cannot be told
 * apart here.
 */
export function fluxControllers(canList: (type: string) => boolean): FluxController[] {
  return FLUX_CONTROLLERS.map(({ name, types }) => {
    const available = types.filter((t) => canList(t));

    return {
      name, types, available, installed: available.length === types.length
    };
  });
}
