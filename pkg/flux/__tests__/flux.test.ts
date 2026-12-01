import {
  fluxState, parseInventoryEntry, formatRef, verification, fluxControllers, FLUX_TYPES, FluxObject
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
