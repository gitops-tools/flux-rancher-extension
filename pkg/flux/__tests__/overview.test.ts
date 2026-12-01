import { mount } from '@vue/test-utils';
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

const setStore = (listable: string[] | 'throw') => {
  useStore.mockReturnValue({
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
});
