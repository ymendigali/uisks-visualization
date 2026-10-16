import { z } from "zod";
import { PasswordHasher, TokenService } from "../../ports/SecurityServices";
import { UserRepository } from "../../ports/UserRepository";
import { AppError } from "../../../shared/http/errors";
import { AccountView, toAccountView } from "./accountView";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1)
});

export type LoginUserInput = z.infer<typeof loginSchema>;

export class LoginUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService
  ) {}

  async execute(input: unknown): Promise<{ token: string; role: string; user: AccountView }> {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError("Введите e-mail и пароль", 400);
    }
    const user = await this.userRepository.findByEmail(parsed.data.email);
    // Same message for unknown e-mail and wrong password: don't reveal which accounts exist.
    if (!user || !(await this.passwordHasher.compare(parsed.data.password, user.passwordHash))) {
      throw new AppError("Неверный e-mail или пароль", 401);
    }

    const token = this.tokenService.sign({ sub: user.id, role: user.role });
    return { token, role: user.role, user: toAccountView(user) };
  }
}
