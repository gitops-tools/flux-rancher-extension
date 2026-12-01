import {
  fluxState, parseInventoryEntry, formatRef, verification, fluxControllers, FLUX_TYPES, imageTag, parseFluxVersions, FluxObject
} from '../utils/flux';

const obj = (conds: [string, string][], suspend?: boolean): FluxObject => ({
  spec:   { suspend },
  status: { conditions: conds.map(([type, status]) => ({ type, status: status as 'True' | 'False' | 'Unknown' })) }
});

describe('fluxState', () => {
  it.each([
    ['suspended wins over everything', obj([['Ready', 'True']], true), 'suspended'],
    ['stalled', obj([['Ready', 'False'], ['Stalled', 'True']]), 'stalled'],
    ['ready', obj([['Ready', 'True']]), 'ready'],
    ['reconciling with Ready=Unknown', obj([['Ready', 'Unknown'], ['Reconciling', 'True']]), 'reconciling'],
    ['reconciling with Ready=False is not failed', obj([['Ready', 'False'], ['Reconciling', 'True']]), 'reconciling'],
    ['failed', obj([['Ready', 'False']]), 'failed'],
    ['no conditions yet', {}, 'unknown'],
  ])('%s', (_, input, expected) => {
    expect(fluxState(input)).toBe(expected);
  });
});

describe('parseInventoryEntry', () => {
  it('parses namespaced and core entries', () => {
    expect(parseInventoryEntry({ id: 'default_web_apps_Deployment', v: 'v1' })).toStrictEqual({
      namespace: 'default', name: 'web', group: 'apps', kind: 'Deployment', version: 'v1', key: 'default_web_apps_Deployment'
    });
    expect(parseInventoryEntry({ id: 'default_cfg__ConfigMap' })?.group).toBe('');
  });

  it('parses cluster-scoped entries', () => {
    expect(parseInventoryEntry({ id: '_ns1__Namespace' })?.namespace).toBe('');
  });

  it('decodes `__` in names back to `:`', () => {
    expect(parseInventoryEntry({ id: '_system__controller__foo_rbac.authorization.k8s.io_ClusterRole' })).toMatchObject({
      namespace: '', name: 'system:controller:foo', group: 'rbac.authorization.k8s.io', kind: 'ClusterRole'
    });
  });

  it('gives same-named objects distinct keys', () => {
    const a = parseInventoryEntry({ id: 'default_app_apps_Deployment' });
    const b = parseInventoryEntry({ id: 'default_app__Service' });

    expect(a?.name).toBe(b?.name);
    expect(a?.key).not.toBe(b?.key);
  });

  it('rejects malformed ids', () => {
    expect(parseInventoryEntry({ id: 'garbage' })).toBeNull();
  });
});

describe('formatRef', () => {
  it('omits the namespace when it matches the owner', () => {
    expect(formatRef({
      kind: 'GitRepository', name: 'repo', namespace: 'flux-system'
    }, 'flux-system')).toBe('GitRepository/repo');
  });

  it('includes a cross-namespace reference', () => {
    expect(formatRef({
      kind: 'GitRepository', name: 'repo', namespace: 'other'
    }, 'flux-system')).toBe('GitRepository/other/repo');
  });

  it('returns empty for a missing ref', () => {
    expect(formatRef(undefined)).toBe('');
  });
});

describe('verification', () => {
  const src = (verify: unknown, conds: [string, string, string?][], extra = {}): FluxObject => ({
    spec:   { verify },
    status: {
      ...extra,
      conditions: conds.map(([type, status, message]) => ({
        type, status: status as 'True' | 'False' | 'Unknown', message
      }))
    }
  });

  it('is verified when configured and SourceVerified is True', () => {
    const v = verification(src({ provider: 'cosign' }, [['SourceVerified', 'True', 'verified signature of revision latest@sha256:abc']], { sourceVerificationFingerprint: 'sha256:f' }));

    expect(v).toStrictEqual({
      state: 'verified', message: 'verified signature of revision latest@sha256:abc', method: 'cosign', fingerprint: 'sha256:f'
    });
  });

  it('uses the Git verification mode as the method', () => {
    expect(verification(src({ mode: 'HEAD' }, [['SourceVerified', 'True']])).method).toBe('HEAD');
  });

  it('is failed when SourceVerified is False', () => {
    expect(verification(src({ provider: 'cosign' }, [['SourceVerified', 'False', 'no matching signatures']])).state).toBe('failed');
  });

  it('is none when verification is not configured, even with a stale condition', () => {
    expect(verification(src(undefined, [['SourceVerified', 'True']])).state).toBe('none');
  });

  it('is none when configured but not yet evaluated', () => {
    expect(verification(src({ provider: 'cosign' }, [['Ready', 'True']])).state).toBe('none');
  });
});

describe('fluxControllers', () => {
  const only = (...types: string[]) => (type: string) => types.includes(type);

  it('reports every controller installed when all types are listable', () => {
    expect(fluxControllers(() => true).every((c) => c.installed)).toBe(true);
  });

  it('reports nothing installed when no type is listable', () => {
    const out = fluxControllers(() => false);

    expect(out.some((c) => c.installed || c.available.length)).toBe(false);
  });

  it('handles a helm-only install', () => {
    const out = fluxControllers(only(FLUX_TYPES.HELM_RELEASE, FLUX_TYPES.HELM_REPO, FLUX_TYPES.GIT_REPOSITORY, FLUX_TYPES.OCI_REPOSITORY));
    const byName = Object.fromEntries(out.map((c) => [c.name, c]));

    expect(byName['helm-controller'].installed).toBe(true);
    expect(byName['source-controller'].installed).toBe(true);
    expect(byName['kustomize-controller'].installed).toBe(false);
  });

  it('marks a controller partial when only some of its types are listable', () => {
    const source = fluxControllers(only(FLUX_TYPES.GIT_REPOSITORY)).find((c) => c.name === 'source-controller');

    expect(source?.installed).toBe(false);
    expect(source?.available).toStrictEqual([FLUX_TYPES.GIT_REPOSITORY]);
  });
});

describe('imageTag', () => {
  it.each([
    ['ghcr.io/fluxcd/source-controller:v1.10.1', 'v1.10.1'],
    ['ghcr.io/fluxcd/source-controller:v1.10.1@sha256:abc', 'v1.10.1'],
    ['localhost:5000/fluxcd/source-controller', ''],
    ['localhost:5000/fluxcd/source-controller:v2', 'v2'],
    ['ghcr.io/fluxcd/source-controller@sha256:abc', ''],
    ['', ''],
  ])('%s -> %s', (image, expected) => {
    expect(imageTag(image)).toBe(expected);
  });
});

describe('parseFluxVersions', () => {
  const deployment = (name: string, release: string, ...images: string[]) => ({
    metadata: { name, labels: { 'app.kubernetes.io/part-of': 'flux', 'app.kubernetes.io/version': release } },
    spec:     { template: { spec: { containers: images.map((image) => ({ image })) } } }
  });
  const crd = (release: string) => ({ metadata: { labels: { 'app.kubernetes.io/part-of': 'flux', 'app.kubernetes.io/version': release } } });

  it('reads the release from the labels and each controller version from its image', () => {
    const out = parseFluxVersions([
      deployment('source-controller', 'v2.10.0', 'ghcr.io/fluxcd/source-controller:v1.10.1'),
      deployment('helm-controller', 'v2.10.0', 'ghcr.io/fluxcd/helm-controller:v1.7.1'),
    ]);

    expect(out.release).toStrictEqual(['v2.10.0']);
    expect(out.controllers).toStrictEqual([
      { name: 'helm-controller', version: 'v1.7.1' },
      { name: 'source-controller', version: 'v1.10.1' },
    ]);
  });

  it('uses the controller container, not a sidecar listed first', () => {
    const out = parseFluxVersions([deployment('source-controller', 'v2.10.0', 'example.com/proxy:9', 'ghcr.io/fluxcd/source-controller:v1.10.1')]);

    expect(out.controllers[0].version).toBe('v1.10.1');
  });

  it('ignores objects that are not part of Flux, even if the list was not filtered', () => {
    const certManager = {
      metadata: { name: 'cert-manager', labels: { 'app.kubernetes.io/version': 'v1.21.3' } },
      spec:     { template: { spec: { containers: [{ image: 'quay.io/jetstack/cert-manager-controller:v1.21.3' }] } } }
    };
    const out = parseFluxVersions([certManager, deployment('source-controller', 'v2.10.0', 'ghcr.io/fluxcd/source-controller:v1.10.1')]);

    expect(out.release).toStrictEqual(['v2.10.0']);
    expect(out.controllers.map((c) => c.name)).toStrictEqual(['source-controller']);
    expect(parseFluxVersions([certManager], [{ metadata: { labels: { 'app.kubernetes.io/version': 'v9' } } }]).release).toStrictEqual([]);
  });

  it('reports both releases while an upgrade is part-way through', () => {
    const out = parseFluxVersions([
      deployment('a-controller', 'v2.10.0', 'x/a-controller:v1'),
      deployment('b-controller', 'v2.9.0', 'x/b-controller:v1'),
    ]);

    expect(out.release).toStrictEqual(['v2.10.0', 'v2.9.0']);
  });

  it('falls back to the CRD labels when Deployments are not readable', () => {
    const out = parseFluxVersions([], [crd('v2.10.0'), crd('v2.10.0')]);

    expect(out).toStrictEqual({ release: ['v2.10.0'], controllers: [] });
  });

  it('is empty when nothing is readable', () => {
    expect(parseFluxVersions()).toStrictEqual({ release: [], controllers: [] });
  });

  it('leaves the version blank for an image pinned by digest only', () => {
    expect(parseFluxVersions([deployment('x-controller', 'v2', 'x/x-controller@sha256:abc')]).controllers[0].version).toBe('');
  });
});
