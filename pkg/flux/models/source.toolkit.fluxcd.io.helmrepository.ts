import FluxModel from '../utils/flux-model';

export default class HelmRepository extends FluxModel {
  get fluxUrl(): string {
    return this.spec?.url || '';
  }

  get fluxRepoType(): string {
    return this.spec?.type || 'default';
  }
}
