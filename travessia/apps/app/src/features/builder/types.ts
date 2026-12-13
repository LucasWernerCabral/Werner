import type { PlanPatch, StepId } from '@travessia/shared';
import type { PlanView } from '../../data/repository';

export interface StepProps {
  view: PlanView;
  update: (patch: PlanPatch) => Promise<PlanView | undefined>;
  saving: boolean;
  goTo: (step: StepId) => void;
}
