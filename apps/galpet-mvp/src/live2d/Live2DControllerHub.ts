import type { Live2DController, Live2DPerformancePlan } from './Live2DController'

type Live2DControllerHubOptions = {
  onPerform?: (plan: Live2DPerformancePlan) => void
}

export class Live2DControllerHub implements Live2DController {
  private lastPlan: Live2DPerformancePlan | undefined
  private readonly controllers = new Set<Live2DController>()
  private readonly onPerform: ((plan: Live2DPerformancePlan) => void) | undefined

  constructor(options: Live2DControllerHubOptions = {}) {
    this.onPerform = options.onPerform
  }

  attach(controller: Live2DController): () => void {
    this.controllers.add(controller)
    if (this.lastPlan) {
      const replayPlan = this.lastPlan
      void this.performOnController(controller, replayPlan).then((performed) => {
        if (performed && this.lastPlan === replayPlan) {
          this.notifyPerformed(replayPlan)
        }
      })
    }

    return () => {
      this.controllers.delete(controller)
    }
  }

  async perform(plan: Live2DPerformancePlan): Promise<void> {
    this.lastPlan = plan
    const controllers = [...this.controllers]
    if (controllers.length === 0) {
      this.notifyPerformed(plan)
      return
    }

    const results = await Promise.all(controllers.map((controller) => this.performOnController(controller, plan)))
    if (results.some(Boolean)) {
      this.notifyPerformed(plan)
    }
  }

  getLastPlan(): Live2DPerformancePlan | undefined {
    return this.lastPlan
  }

  private notifyPerformed(plan: Live2DPerformancePlan): void {
    this.onPerform?.({ ...plan })
  }

  private async performOnController(controller: Live2DController, plan: Live2DPerformancePlan): Promise<boolean> {
    try {
      await controller.perform(plan)
      return true
    } catch {
      return false
    }
  }
}
