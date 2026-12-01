import { HealthController } from "./health.controller";

describe("HealthController", () => {
  it("returns a healthy service status", () => {
    const controller = new HealthController();
    const result = controller.check();

    expect(result.status).toBe("ok");
    expect(result.service).toBe("exam-platform-api");
    expect(result.timestamp).toBeDefined();
  });
});
