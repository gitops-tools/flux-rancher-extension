import FluxModel from '../utils/flux-model';
import { verification, Verification, FluxObject } from '../utils/flux';

export default class GitRepository extends FluxModel {
  get fluxUrl(): string {
    return this.spec?.url || '';
  }

  get fluxRef(): string {
    const ref = this.spec?.ref || {};

    return ref.commit || ref.semver || ref.tag || ref.branch || '';
  }

  get fluxVerification(): Verification {
    return verification(this as unknown as FluxObject);
  }

  /** Plain string so the column can sort on it. */
  get fluxVerificationState(): string {
    return this.fluxVerification.state;
  }
}
