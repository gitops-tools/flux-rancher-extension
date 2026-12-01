import { IPlugin } from '@shell/core/types';
import extension from '../index';
import packageJson from '../package.json';

/**
 * Stands in for the dashboard's extension manager.
 *
 * Any method your index.ts calls - addProduct, addRoutes, addPanel, addTableColumn, ... - is
 * answered with a jest mock the first time it is read, so this keeps working as you register
 * more things. Assert against them with `expect(plugin.addProduct).toHaveBeenCalledWith(...)`.
 */
const mockPlugin = (): IPlugin => {
  const mocks: Record<string | symbol, unknown> = {};

  return new Proxy({} as Record<string | symbol, unknown>, {
    get(target, prop) {
      if (prop in target) {
        return target[prop];
      }

      mocks[prop] = mocks[prop] || jest.fn();

      return mocks[prop];
    }
  }) as unknown as IPlugin;
};

describe('extension entry point', () => {
  it('should expose the package.json metadata to the dashboard', () => {
    const plugin = mockPlugin();

    extension(plugin);

    expect(plugin.metadata).toStrictEqual(packageJson);
  });
});

describe('product registration', () => {
  it('registers the flux product with the overview and five resource pages', () => {
    const plugin = mockPlugin();

    extension(plugin);

    expect(plugin.addProduct).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'flux' }),
      expect.arrayContaining([expect.objectContaining({ type: 'kustomize.toolkit.fluxcd.io.kustomization' })])
    );
    expect((plugin.addProduct as jest.Mock).mock.calls[0][1]).toHaveLength(6);
  });

  it('registers an Overview page ahead of the resource pages', () => {
    const plugin = mockPlugin();

    extension(plugin);

    const pages = (plugin.addProduct as jest.Mock).mock.calls[0][1];

    expect(pages[0]).toMatchObject({ name: 'overview', labelKey: 'flux.overview.heading' });
    expect(pages[0].sideMenu.weight).toBeGreaterThan(pages[1].sideMenu?.weight ?? 0);
  });

  it('does not gate the product on a CRD, so the Overview can explain what is missing', () => {
    const plugin = mockPlugin();

    extension(plugin);

    expect((plugin.addProduct as jest.Mock).mock.calls[0][0].enable).toBeUndefined();
  });
});
