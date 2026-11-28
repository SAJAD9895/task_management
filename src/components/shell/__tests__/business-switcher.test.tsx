import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { SidebarProvider } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { BusinessSwitcher } from "../business-switcher"
import type { ShellBusiness } from "../types"

// Test fixtures only — application code never ships sample businesses.
const businesses: ShellBusiness[] = [
  { id: "b1", name: "Sunrise Traders", logoUrl: null, role: "owner" },
  { id: "b2", name: "Harbor Foods", logoUrl: null, role: "auditor" },
]

function renderSwitcher(props: Partial<React.ComponentProps<typeof BusinessSwitcher>> = {}) {
  return render(
    <TooltipProvider>
      <SidebarProvider>
        <BusinessSwitcher businesses={businesses} activeBusinessId="b1" {...props} />
      </SidebarProvider>
    </TooltipProvider>,
  )
}

describe("BusinessSwitcher", () => {
  it("shows the active business and the user's role in it", () => {
    renderSwitcher()
    const trigger = screen.getByRole("button", { name: /current business: sunrise traders/i })
    expect(trigger).toHaveTextContent("Owner")
  })

  it("lists every membership and switches on select", async () => {
    const user = userEvent.setup()
    const onSwitch = vi.fn()
    renderSwitcher({ onSwitch })

    await user.click(screen.getByRole("button", { name: /switch business/i }))
    expect(await screen.findByRole("menuitem", { name: /harbor foods/i })).toBeInTheDocument()

    await user.click(screen.getByRole("menuitem", { name: /harbor foods/i }))
    expect(onSwitch).toHaveBeenCalledWith("b2")
  })

  it("does not re-switch to the already active business", async () => {
    const user = userEvent.setup()
    const onSwitch = vi.fn()
    renderSwitcher({ onSwitch })

    await user.click(screen.getByRole("button", { name: /switch business/i }))
    await user.click(await screen.findByRole("menuitem", { name: /sunrise traders/i }))
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it("offers to create a business when the user has none", () => {
    renderSwitcher({ businesses: [], activeBusinessId: null })
    expect(screen.getByRole("link", { name: /no business yet/i })).toHaveAttribute("href", "/businesses/new")
  })
})
