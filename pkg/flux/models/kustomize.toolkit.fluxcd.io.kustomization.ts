import FluxModel from '../utils/flux-model';

export default class Kustomization extends FluxModel {
  get fluxPath(): string {
    return this.spec?.path || './';
  }
}
