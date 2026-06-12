import type { Live2DController, Live2DPerformancePlan } from './Live2DController'

type FallbackLive2DControllerOptions = {
  onPerform?: (plan: Live2DPerformancePlan) => void
}

export class FallbackLive2DController implements Live2DController {
  private lastPlan: Live2DPerformancePlan | undefined
  private readonly onPerform: ((plan: Live2DPerformancePlan) => void) | undefined

  constructor(options: FallbackLive2DControllerOptions = {}) {
    this.onPerform = options.onPerform
  }

  async perform(plan: Live2DPerformancePlan): Promise<void> {
    this.lastPlan = plan
    this.onPerform?.({ ...plan })
  }

  getLastPlan(): Live2DPerformancePlan | undefined {
    return this.lastPlan
  }
}
