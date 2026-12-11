import { validate } from "class-validator";
import { LoginDto } from "./login.dto";

describe("LoginDto", () => {
  it("accepts a valid login payload", async () => {
    const dto = Object.assign(new LoginDto(), { email: "student@example.test", password: "password" });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("rejects an email longer than the supported address limit", async () => {
    const dto = Object.assign(new LoginDto(), {
      email: `${"a".repeat(245)}@example.test`,
      password: "password",
    });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === "email")).toBe(true);
  });
});
