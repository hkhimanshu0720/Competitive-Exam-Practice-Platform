import { validate } from "class-validator";
import { RegisterDto } from "./register.dto";

describe("RegisterDto", () => {
  it("accepts a valid registration payload", async () => {
    const dto = Object.assign(new RegisterDto(), {
      email: "student@example.test",
      password: "long-enough-password",
      firstName: "Student",
      lastName: "Learner",
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("rejects a whitespace-only first name", async () => {
    const dto = Object.assign(new RegisterDto(), {
      email: "student@example.test",
      password: "long-enough-password",
      firstName: "   ",
    });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === "firstName")).toBe(true);
  });

  it("rejects passwords shorter than the minimum length", async () => {
    const dto = Object.assign(new RegisterDto(), {
      email: "student@example.test",
      password: "short",
      firstName: "Student",
    });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === "password")).toBe(true);
  });
});
