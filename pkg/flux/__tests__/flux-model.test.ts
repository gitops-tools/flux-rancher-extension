import FluxModel, { REQUESTED_AT } from '../utils/flux-model';
import Kustomization from '../models/kustomize.toolkit.fluxcd.io.kustomization';
import HelmRelease from '../models/helm.toolkit.fluxcd.io.helmrelease';
import GitRepository from '../models/source.toolkit.fluxcd.io.gitrepository';
import OCIRepository from '../models/source.toolkit.fluxcd.io.ocirepository';
import HelmRepository from '../models/source.toolkit.fluxcd.io.helmrepository';

// Stand-in for shell's untyped Steve model: just the members FluxModel touches.
jest.mock('@shell/plugins/steve/steve-class', () => ({
  __esModule: true,
  default:    class {
    get _availableActions() {
      return [{ action: 'goToEditYaml' }];
    }

    t(key: string) {
      return key;
    }

    patch = jest.fn().mockResolvedValue({});
  }
}));

type Data = Record<string, unknown>;

/** Build a model instance with the given resource data assigned onto it. */
function make<T extends FluxModel>(Model: new () => T, data: Data): T {
  return Object.assign(new Model(), data);
}

const actions = (m: FluxModel) => m._availableActions.filter((a) => a.action);
const byName = (m: FluxModel, name: string) => m._availableActions.find((a) => a.action === name);
const patchOf = (m: FluxModel) => (m as unknown as { patch: jest.Mock }).patch;

describe('FluxModel actions', () => {
  it.each([
    ['active, can update', false, true, {
      reconcileFlux: true, suspendFlux: true, resumeFlux: false
    }],
    ['suspended, can update', true, true, {
      reconcileFlux: false, suspendFlux: false, resumeFlux: true
    }],
    ['active, read-only', false, false, {
      reconcileFlux: false, suspendFlux: false, resumeFlux: false
    }],
    ['suspended, read-only', true, false, {
      reconcileFlux: false, suspendFlux: false, resumeFlux: false
    }],
  ])('%s', (_, suspend, canUpdate, expected) => {
    const m = make(Kustomization, { spec: { suspend }, links: canUpdate ? { update: '/x' } : {} });

    Object.entries(expected).forEach(([name, enabled]) => {
      expect(byName(m, name)?.enabled).toBe(enabled);
    });
  });

  it('puts the Flux actions first, bulkable, ahead of the inherited ones', () => {
    const m = make(Kustomization, { spec: {}, links: { update: '/x' } });

    expect(actions(m).map((a) => a.action)).toStrictEqual(['reconcileFlux', 'suspendFlux', 'resumeFlux', 'goToEditYaml']);
    expect(actions(m).slice(0, 3).every((a) => a.bulkable)).toBe(true);
  });

  it('suspends with a merge patch on spec.suspend', async() => {
    const m = make(Kustomization, { spec: {} });

    await m.suspendFlux();

    expect(patchOf(m)).toHaveBeenCalledWith(
      { spec: { suspend: true } },
      { headers: { 'content-type': 'application/merge-patch+json' } },
      false,
      true
    );
  });

  it('resumes with a merge patch on spec.suspend', async() => {
    const m = make(Kustomization, { spec: { suspend: true } });

    await m.resumeFlux();

    expect(patchOf(m).mock.calls[0][0]).toStrictEqual({ spec: { suspend: false } });
  });

  it('reconciles by bumping the requestedAt annotation', async() => {
    const m = make(Kustomization, { spec: {} });

    await m.reconcileFlux();

    const [body, opts] = patchOf(m).mock.calls[0];
    const stamp = body.metadata.annotations[REQUESTED_AT];

    expect(new Date(stamp).toISOString()).toBe(stamp);
    expect(opts.headers['content-type']).toBe('application/merge-patch+json');
  });
});

describe('FluxModel state', () => {
  it('derives state and colour from conditions', () => {
    const m = make(Kustomization, {
      spec:   {},
      status: {
        conditions: [{
          type: 'Ready', status: 'True', message: 'applied'
        }]
      }
    });

    expect(m.state).toBe('ready');
    expect(m.stateColor).toBe('text-success');
    expect(m.stateSimpleColor).toBe('success');
    expect(m.stateDescription).toBe('applied');
  });
});

describe('Kustomization', () => {
  it('defaults the path to ./', () => {
    expect(make(Kustomization, { spec: {} }).fluxPath).toBe('./');
    expect(make(Kustomization, { spec: { path: './apps' } }).fluxPath).toBe('./apps');
  });

  it('shows the source and revision', () => {
    const m = make(Kustomization, {
      metadata: { namespace: 'flux-system' },
      spec:     { sourceRef: { kind: 'GitRepository', name: 'repo' } },
      status:   { lastAppliedRevision: 'main@sha1:abc' }
    });

    expect(m.fluxSource).toBe('GitRepository/repo');
    expect(m.fluxRevision).toBe('main@sha1:abc');
  });
});

describe('HelmRelease', () => {
  it('reads chart and source from an inline chart spec', () => {
    const m = make(HelmRelease, {
      metadata: { namespace: 'apps' },
      spec:     {
        chart: {
          spec: {
            chart:     'nginx',
            version:   '1.x',
            sourceRef: {
              kind: 'HelmRepository', name: 'bitnami', namespace: 'flux-system'
            }
          }
        }
      },
      status: {}
    });

    expect(m.fluxChart).toBe('nginx');
    expect(m.fluxSource).toBe('HelmRepository/flux-system/bitnami');
    expect(m.fluxChartVersion).toBe('1.x');
  });

  it('reads chart and source from a chartRef', () => {
    const m = make(HelmRelease, {
      metadata: { namespace: 'apps' },
      spec:     { chartRef: { kind: 'OCIRepository', name: 'podinfo' } },
      status:   {}
    });

    expect(m.fluxChart).toBe('podinfo');
    expect(m.fluxSource).toBe('OCIRepository/podinfo');
  });

  it('prefers the released chart version, and does not reuse it as the revision', () => {
    const m = make(HelmRelease, { spec: {}, status: { history: [{ chartVersion: '1.2.3' }] } });

    expect(m.fluxChartVersion).toBe('1.2.3');
    expect(m.fluxRevision).toBe('');
    expect(make(HelmRelease, { spec: {}, status: { lastAppliedRevision: 'r1' } }).fluxRevision).toBe('r1');
  });
});

describe('source models', () => {
  it('GitRepository picks the most specific ref', () => {
    expect(make(GitRepository, { spec: { ref: { branch: 'main', tag: 'v1' } } }).fluxRef).toBe('v1');
    expect(make(GitRepository, { spec: { ref: { branch: 'main', commit: 'abc' } } }).fluxRef).toBe('abc');
    expect(make(GitRepository, { spec: {} }).fluxRef).toBe('');
  });

  it('OCIRepository picks the most specific ref', () => {
    expect(make(OCIRepository, { spec: { ref: { tag: 'latest', digest: 'sha256:1' } } }).fluxRef).toBe('sha256:1');
    expect(make(OCIRepository, { spec: { ref: { tag: 'latest' } } }).fluxRef).toBe('latest');
  });

  it('exposes verification as a sortable state string', () => {
    const verified = {
      spec:   { verify: { provider: 'cosign' } },
      status: { conditions: [{ type: 'SourceVerified', status: 'True' }] }
    };

    expect(make(OCIRepository, verified).fluxVerificationState).toBe('verified');
    expect(make(GitRepository, { spec: {} }).fluxVerificationState).toBe('none');
  });

  it('HelmRepository reports url and type, defaulting the type', () => {
    expect(make(HelmRepository, { spec: { url: 'https://x' } })).toMatchObject({ fluxUrl: 'https://x', fluxRepoType: 'default' });
    expect(make(HelmRepository, { spec: { type: 'oci' } }).fluxRepoType).toBe('oci');
  });
});
