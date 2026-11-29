import { z } from "zod"

import { emailAddress } from "@/lib/validation"

export const password = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use 72 characters or fewer")
  .regex(/[a-zA-Z]/, "Include at least one letter")
  .regex(/[0-9]/, "Include at least one number")

export const signInSchema = z.object({
  email: emailAddress,
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
})

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
  email: emailAddress,
  password,
  next: z.string().optional(),
})

export const forgotPasswordSchema = z.object({ email: emailAddress })

export const newPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { message: "Passwords don't match", path: ["confirmPassword"] })

export type SignInInput = z.input<typeof signInSchema>
export type SignUpInput = z.input<typeof signUpSchema>
