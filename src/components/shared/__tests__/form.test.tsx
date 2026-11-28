import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { moneyString, requiredText } from "@/lib/validation"
import { TextField, useZodForm } from "../form"

const schema = z.object({ title: requiredText("Title"), amount: moneyString })

function ExampleForm({ onValid }: { onValid: (v: z.output<typeof schema>) => void }) {
  const form = useZodForm(schema, { defaultValues: { title: "", amount: "" } })
  return (
    <form onSubmit={form.handleSubmit(onValid)} noValidate>
      <TextField control={form.control} name="title" label="Title" />
      <TextField control={form.control} name="amount" label="Amount" inputMode="decimal" />
      <button type="submit">Save</button>
    </form>
  )
}

describe("form validation", () => {
  it("shows field errors and does not submit invalid data", async () => {
    const user = userEvent.setup()
    const onValid = vi.fn()
    render(<ExampleForm onValid={onValid} />)

    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(await screen.findByText("Title is required")).toBeInTheDocument()
    expect(screen.getByLabelText("Amount")).toHaveAttribute("aria-invalid", "true")
    expect(onValid).not.toHaveBeenCalled()
  })

  it("submits parsed values, keeping money as a string", async () => {
    const user = userEvent.setup()
    const onValid = vi.fn()
    render(<ExampleForm onValid={onValid} />)

    await user.type(screen.getByLabelText("Title"), "  Diesel refill ")
    await user.type(screen.getByLabelText("Amount"), "1250.50")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await vi.waitFor(() => expect(onValid).toHaveBeenCalled())
    expect(onValid.mock.calls[0]?.[0]).toEqual({ title: "Diesel refill", amount: "1250.50" })
  })
})
