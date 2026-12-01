import SteveModel from '@shell/plugins/steve/steve-class';
import { insertAt } from '@shell/utils/array';
import {
  fluxState, findCondition, FLUX_STATES, FluxStateKey, FluxObject, formatRef, Json
} from './flux';

export const REQUESTED_AT = 'reconcile.fluxcd.io/requestedAt';
const MERGE_PATCH = { headers: { 'content-type': 'application/merge-patch+json' } };

/** The members of shell's (untyped JS) SteveModel that Flux models rely on. */
interface SteveLike {
  spec?: Json;
  status?: Json;
  metadata?: Json;
  links?: Record<string, string>;
  t(key: string, args?: Record<string, unknown>): string;
  patch(data: Json, opt?: Json, merge?: boolean, alertOnError?: boolean): Promise<Json>;
}

const Base = SteveModel as unknown as new () => SteveLike;

/**
 * Shared behaviour for every Flux custom resource: derived state, and the suspend / resume /
 * reconcile actions. Kind-specific models only add the getters their list columns need.
 */
export default class FluxModel extends Base {
  /**
   * Our detail pages render their own masthead (components/FluxDetail.vue). Without this the shell
   * adds its legacy masthead above it and the title shows twice. Only applies to the detail view.
   */
  get fullDetailPageOverride(): boolean {
    return true;
  }

  get fluxState(): FluxStateKey {
    return fluxState(this as unknown as FluxObject);
  }

  get isSuspended(): boolean {
    return this.spec?.suspend === true;
  }

  get state(): string {
    return this.fluxState;
  }

  get stateDisplay(): string {
    return this.t(FLUX_STATES[this.fluxState].labelKey);
  }

  get stateColor(): string {
    return FLUX_STATES[this.fluxState].color;
  }

  get stateSimpleColor(): string {
    return this.stateColor.replace('text-', '');
  }

  get stateDescription(): string {
    return findCondition(this as unknown as FluxObject, 'Ready')?.message || '';
  }

  get fluxInterval(): string {
    return this.spec?.interval || '';
  }

  get readyTransitionTime(): string {
    return findCondition(this as unknown as FluxObject, 'Ready')?.lastTransitionTime || '';
  }

  /** Kind-specific models override these. */
  get fluxRevision(): string {
    return this.status?.lastAppliedRevision || this.status?.artifact?.revision || '';
  }

  get fluxSource(): string {
    return formatRef(this.spec?.sourceRef, this.metadata?.namespace);
  }

  get _availableActions(): Json[] {
    // @ts-expect-error SteveModel is untyped JS; the getter exists at runtime
    const out = super._availableActions;
    const canUpdate = !!this.links?.update;

    insertAt(out, 0, {
      action:   'reconcileFlux',
      label:    this.t('flux.action.reconcile'),
      icon:     'icon icon-refresh',
      bulkable: true,
      enabled:  canUpdate && !this.isSuspended
    });
    insertAt(out, 1, {
      action:   'suspendFlux',
      label:    this.t('flux.action.suspend'),
      icon:     'icon icon-pause',
      bulkable: true,
      enabled:  canUpdate && !this.isSuspended
    });
    insertAt(out, 2, {
      action:   'resumeFlux',
      label:    this.t('flux.action.resume'),
      icon:     'icon icon-play',
      bulkable: true,
      enabled:  canUpdate && this.isSuspended
    });
    insertAt(out, 3, { divider: true });

    return out;
  }

  suspendFlux() {
    return this.patch({ spec: { suspend: true } }, { ...MERGE_PATCH }, false, true);
  }

  resumeFlux() {
    return this.patch({ spec: { suspend: false } }, { ...MERGE_PATCH }, false, true);
  }

  /** Same mechanism as `flux reconcile`: bump the requestedAt annotation. */
  reconcileFlux() {
    const data = { metadata: { annotations: { [REQUESTED_AT]: new Date().toISOString() } } };

    return this.patch(data, { ...MERGE_PATCH }, false, true);
  }
}
