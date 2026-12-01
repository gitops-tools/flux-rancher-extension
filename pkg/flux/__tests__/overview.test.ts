import { mount, flushPromises } from '@vue/test-utils';
import FluxOverview from '../pages/FluxOverview.vue';
import { FLUX_TYPES } from '../utils/flux';

const mountPage = () => mount(FluxOverview, {
  global: {
    stubs: {
      'router-link': { props: ['to'], template: '<a class="rl"><slot /></a>' },
      BadgeState:    { props: ['label'], template: '<span class="badge">{{ label }}</span>' },
      Banner:        { template: '<div class="banner"><slot /></div>' }
    }
  }
});

jest.mock('vuex', () => ({ useStore: jest.fn() }));
jest.mock('vue-router', () => ({ useRoute: () => ({ params: { cluster: 'local' } }) }));

const { useStore } = jest.requireMock('vuex');

const dispatch = jest.fn();

const setStore = (listable: string[] | 'throw', objects: Record<string, unknown[]> = {}) => {
  dispatch.mockReset();
  dispatch.mockImplementation(async(_: string, { type }: { type: string }) => objects[type] || []);
  useStore.mockReturnValue({
    dispatch,
    getters: {
      'i18n/t':          (key: string) => key,
      'cluster/canList': (type: string) => {
        if (listable === 'throw') {
          throw new Error("Schemas aren't loaded yet");
        }

        return listable.includes(type);
      }
    }
  });
};

describe('Overview page', () => {
  it('titles the page "Flux" when no version is known', () => {
    setStore([]);

    const title = mountPage().find('h1').text();

    expect(title).toContain('flux.title');
    expect(title).not.toContain('flux.overview.heading');
  });

  it('shows the not-available state when no Flux type is listable', () => {
    setStore([]);
    const w = mountPage();

    expect(w.find('[data-testid="flux-not-available"]').exists()).toBe(true);
    expect(w.find('.controllers').exists()).toBe(false);
  });

  it('treats unloaded schemas as not available rather than throwing', () => {
    setStore('throw');

    expect(mountPage().find('[data-testid="flux-not-available"]').exists()).toBe(true);
  });

  it('lists controllers with no warning when everything is available', () => {
    const all = Object.values(FLUX_TYPES);

    setStore(all);
    const w = mountPage();

    expect(w.find('[data-testid="flux-not-available"]').exists()).toBe(false);
    expect(w.find('[data-testid="flux-partial"]').exists()).toBe(false);
    expect(w.findAll('.rl')).toHaveLength(all.length);
  });

  it('warns about missing controllers on a partial install and links only available types', () => {
    const some = [FLUX_TYPES.GIT_REPOSITORY, FLUX_TYPES.HELM_REPO, FLUX_TYPES.OCI_REPOSITORY];

    setStore(some);
    const w = mountPage();

    expect(w.find('[data-testid="flux-partial"]').text()).toContain('flux.overview.partial');
    expect(w.findAll('.rl')).toHaveLength(3);
  });

  describe('versions', () => {
    const all = Object.values(FLUX_TYPES).concat(['apps.deployment', 'apiextensions.k8s.io.customresourcedefinition']);
    const deployment = {
      metadata: { name: 'source-controller', labels: { 'app.kubernetes.io/part-of': 'flux', 'app.kubernetes.io/version': 'v2.10.0' } },
      spec:     { template: { spec: { containers: [{ image: 'ghcr.io/fluxcd/source-controller:v1.10.1' }] } } }
    };

    it('makes the release the page title', async() => {
      setStore(all, { 'apps.deployment': [deployment] });
      const w = mountPage();

      await flushPromises();

      const title = w.find('h1').text();

      expect(title).toContain('flux.overview.versions.release');
      expect(title).not.toContain('flux.overview.heading');
    });

    it('explains the release in a tooltip on the title', async() => {
      setStore(all, { 'apps.deployment': [deployment] });
      const w = mountPage();

      await flushPromises();

      expect(w.find('h1').attributes('title')).toContain('flux.overview.versions.releaseTitle');
    });

    it('has no release tooltip while the title is plain "Flux"', () => {
      setStore([]);

      expect(mountPage().find('h1').attributes('title')).toBeUndefined();
    });

    it('shows each controller version beside its controller', async() => {
      setStore(all, { 'apps.deployment': [deployment] });
      const w = mountPage();

      await flushPromises();

      expect(w.find('[data-testid="flux-controller-source-controller"] [data-testid="flux-version-source-controller"]').text()).toBe('v1.10.1');
      expect(w.find('[data-testid="flux-versions-unavailable"]').exists()).toBe(false);
    });

    it('selects by label and neither loads into the store nor watches', async() => {
      setStore(all, { 'apps.deployment': [deployment] });
      mountPage();
      await flushPromises();

      expect(dispatch).toHaveBeenCalledWith('cluster/findMatching', {
        type: 'apps.deployment', selector: 'app.kubernetes.io/part-of=flux', opt: { load: false, watch: false }
      });
    });

    it('says so when the user cannot read Deployments or CRDs', async() => {
      setStore(Object.values(FLUX_TYPES));
      const w = mountPage();

      await flushPromises();

      expect(dispatch).not.toHaveBeenCalled();
      expect(w.find('[data-testid="flux-versions-unavailable"]').text()).toContain('flux.overview.versions.unavailable');
    });

    it('survives a failed request', async() => {
      setStore(all);
      dispatch.mockRejectedValue(new Error('boom'));
      const w = mountPage();

      await flushPromises();

      expect(w.find('[data-testid="flux-versions-unavailable"]').text()).toContain('flux.overview.versions.unavailable');
    });
  });
});
