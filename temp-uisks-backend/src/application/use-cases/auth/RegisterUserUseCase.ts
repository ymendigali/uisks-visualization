import { z } from "zod";
import { PasswordHasher, TokenService } from "../../ports/SecurityServices";
import { UserRepository } from "../../ports/UserRepository";
import { AppError } from "../../../shared/http/errors";
import { isValidKzIdentifier } from "../../../shared/validation/kzIdentifiers";
import { AccountView, toAccountView } from "./accountView";

const trimmed = (min = 1) => z.string().trim().min(min);
const optionalText = z.string().trim().max(300).optional().transform((value) => value || null);

// ЭЦП signature made in NCALayer over the registration data. Server-side verification of
// GOST certificates is not connected yet, so a signed account gets status "pending".
const ecpSchema = z
  .object({
    signature: z.string().min(100).max(200_000),
    signedData: z.string().min(1).max(20_000)
  })
  .optional();

const passwordSchema = z
  .string()
  .min(8, "Пароль должен быть не короче 8 символов")
  .max(128)
  .regex(/[A-Za-zА-Яа-яЁё]/, "Пароль должен содержать буквы")
  .regex(/\d/, "Пароль должен содержать цифры");

const common = {
  email: z.string().trim().toLowerCase().email("Некорректный e-mail"),
  password: passwordSchema,
  lastName: trimmed(2),
  firstName: trimmed(2),
  middleName: optionalText,
  phone: z.string().trim().regex(/^\+?[0-9\s()-]{10,20}$/, "Некорректный телефон"),
  consent: z.literal(true, { errorMap: () => ({ message: "Необходимо согласие на обработку персональных данных" }) }),
  ecp: ecpSchema
};

// Spec §5–§6: two account types. The legal-entity form has no first-head IIN by design.
const registerSchema = z.discriminatedUnion("accountType", [
  z.object({ accountType: z.literal("INDIVIDUAL"), ...common }),
  z.object({
    accountType: z.literal("LEGAL_ENTITY"),
    ...common,
    position: trimmed(2),
    organization: z.object({
      bin: z
        .string()
        .trim()
        .refine(isValidKzIdentifier, "Некорректный БИН: 12 цифр с верной контрольной суммой"),
      name: trimmed(2),
      region: trimmed(2),
      city: optionalText,
      street: optionalText,
      house: optionalText,
      postalCode: z.string().trim().regex(/^\d{6}$/, "Почтовый индекс — 6 цифр").optional().or(z.literal("")).transform((v) => v || null),
      phone: z.string().trim().regex(/^\+?[0-9\s()-]{10,20}$/, "Некорректный телефон организации"),
      email: z.string().trim().toLowerCase().email("Некорректный e-mail организации")
    })
  })
]);

export type RegisterUserInput = z.input<typeof registerSchema>;

export class RegisterUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService
  ) {}

  async execute(input: unknown): Promise<{ token: string; role: string; user: AccountView }> {
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Некорректные данные", 400);
    }
    const data = parsed.data;

    if (await this.userRepository.findByEmail(data.email)) {
      throw new AppError("Пользователь с таким e-mail уже зарегистрирован", 409);
    }

    // A known BIN links the representative to the existing organization (no duplicates).
    const organization =
      data.accountType === "LEGAL_ENTITY"
        ? await this.userRepository.upsertOrganization({
            bin: data.organization.bin,
            name: data.organization.name,
            region: data.organization.region,
            city: data.organization.city,
            street: data.organization.street,
            house: data.organization.house,
            postalCode: data.organization.postalCode,
            phone: data.organization.phone,
            email: data.organization.email
          })
        : null;

    const fullName = [data.lastName, data.firstName, data.middleName].filter(Boolean).join(" ");
    const user = await this.userRepository.create({
      email: data.email,
      fullName,
      passwordHash: await this.passwordHasher.hash(data.password),
      // Public registration never grants staff/admin roles.
      role: "viewer",
      accountType: data.accountType,
      organizationId: organization?.id ?? null,
      position: data.accountType === "LEGAL_ENTITY" ? data.position : null,
      phone: data.phone,
      verificationStatus: data.ecp ? "pending" : "unverified",
      verificationMethod: data.ecp ? "ecp" : null,
      ecpSignature: data.ecp?.signature ?? null,
      ecpSignedData: data.ecp?.signedData ?? null
    });

    const token = this.tokenService.sign({ sub: user.id, role: user.role });
    return { token, role: user.role, user: toAccountView(user) };
  }
}
