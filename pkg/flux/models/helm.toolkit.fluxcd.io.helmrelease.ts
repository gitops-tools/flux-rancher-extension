import FluxModel from '../utils/flux-model';
import { formatRef } from '../utils/flux';

export default class HelmRelease extends FluxModel {
  get fluxChart(): string {
    return this.spec?.chart?.spec?.chart || this.spec?.chartRef?.name || '';
  }

  get fluxChartVersion(): string {
    return this.status?.history?.[0]?.chartVersion || this.spec?.chart?.spec?.version || '';
  }

  get fluxSource(): string {
    const ref = this.spec?.chart?.spec?.sourceRef || this.spec?.chartRef;

    return formatRef(ref, this.metadata?.namespace);
  }

  get fluxRevision(): string {
    return this.status?.lastAppliedRevision || this.status?.history?.[0]?.chartVersion || '';
  }
}
